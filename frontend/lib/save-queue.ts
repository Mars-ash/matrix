/**
 * Every write to a trial report goes through this queue, one request at a time, so
 * a change never overtakes the one it depends on. A change stays here until the
 * server confirms it. It lives in memory only: closing the page loses it, which is
 * why the page warns first.
 */
import { ApiError } from "./api-client";
import { getAuthToken } from "./auth-storage";

export interface SaveOptions {
  signal?: AbortSignal;
  keepalive?: boolean;
}

export interface SaveTask {
  /** Shown to the user if the save fails. */
  label: string;
  /** Report ID first, then any finding, entry or photo ID. */
  entities: string[];
  run: (options: SaveOptions) => Promise<unknown>;
  /** A newer task with the same key replaces this one. */
  key?: string;
  /** Wait this long after the last change (for typing). */
  delayMs?: number;
  creates?: string;
  removes?: string;
  onDone?: (result: unknown) => void;
  timeoutMs?: number;
  /** Holds a copy of the report: once refused, a later edit makes it wrong to resend. */
  outdatedByEdits?: boolean;
}

export type ReportStatus = "idle" | "saving" | "saved" | "error";

export interface Failure {
  label: string;
  message: string;
}

export interface Problems {
  /** Report changes the server refused; still held, can be retried. */
  failed: Failure[];
  /** Other saves that failed; the server still has the old value. */
  reported: Failure[];
  /** A change is waiting for the network or the rate limit. */
  waiting: boolean;
}

interface Item extends SaveTask {
  readyAt: number;
  attempts: number;
  serverErrors: number;
  /** An earlier attempt may have reached the server. */
  maybeApplied: boolean;
  /** Login that made the change; it is never sent under another one. */
  token: string | null;
  message?: string;
}

const MAX_SERVER_ERRORS = 5;
const TIMEOUT_MS = 30_000;
const NOTHING: Problems = { failed: [], reported: [], waiting: false };

let pending: Item[] = [];
let failed: Item[] = [];
let reported: (Failure & { seq: number })[] = [];
let running: Item | null = null;
let saved = new Set<string>();
let pausedUntil = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let sequence = 0;
let generation = 0;
let snapshot = NOTHING;
const listeners = new Set<() => void>();

const active = () => (running ? [running, ...pending] : pending);
const isWaiting = () => active().some((i) => i.attempts > 0);
const touches = (id: string) => (item: Item) => item.entities.includes(id);
/** The report a task changes. A duplicate only reads its source, listed second. */
const changes = (reportId: string) => (item: Item) => item.entities[0] === reportId;

function emit() {
  snapshot = {
    failed: failed.map((i) => ({ label: i.label, message: i.message ?? "" })),
    reported: reported.map(({ label, message }) => ({ label, message })),
    waiting: isWaiting(),
  };
  listeners.forEach((listener) => listener());
}

function isNetworkError(err: unknown): boolean {
  const name = (err as { name?: string } | null)?.name;
  return err instanceof TypeError || name === "AbortError" || name === "TimeoutError";
}

function describe(err: unknown): string {
  if (isNetworkError(err)) return "Tidak ada sambungan ke server";
  return (err as Error | null)?.message || "Gagal menyimpan";
}

/** The first task allowed to run now. An action (no delay) never overtakes earlier edits. */
function pickNext(now: number): Item | undefined {
  let heldBack = false;
  for (const item of pending) {
    if (!item.delayMs) return heldBack ? undefined : item;
    if (item.readyAt <= now) return item;
    heldBack = true;
  }
  return undefined;
}

function pump() {
  if (timer) clearTimeout(timer);
  timer = undefined;
  if (running || pending.length === 0) return;

  const now = Date.now();
  if (now < pausedUntil) {
    timer = setTimeout(pump, pausedUntil - now);
    return;
  }

  const next = pickNext(now);
  if (!next) {
    const soonest = Math.min(...pending.filter((i) => i.readyAt > now).map((i) => i.readyAt));
    timer = setTimeout(pump, soonest - now);
    return;
  }

  pending.splice(pending.indexOf(next), 1);
  if (next.token !== getAuthToken()) {
    emit();
    pump();
    return;
  }
  void execute(next);
}

async function execute(item: Item) {
  const started = generation;
  running = item;
  emit();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), item.timeoutMs ?? TIMEOUT_MS);
  let result: unknown;
  let error: unknown;
  let ok = false;
  try {
    result = await item.run({ signal: controller.signal });
    ok = true;
  } catch (err) {
    error = err;
  } finally {
    clearTimeout(timeout);
  }
  if (started !== generation) return;

  running = null;
  if (ok) succeed(item, result);
  else fail(item, error);
  emit();
  pump();
}

function succeed(item: Item, result: unknown) {
  saved.add(item.entities[0]);
  if (item.removes) failed = failed.filter((f) => !touches(item.removes!)(f));
  try {
    item.onDone?.(result);
  } catch (err) {
    console.error("Could not apply a saved change:", err);
  }
}

function fail(item: Item, err: unknown) {
  // 0 = no network, 408 = our own timeout. Anything unexpected counts as a server error.
  const name = (err as { name?: string } | null)?.name;
  const status =
    err instanceof ApiError
      ? err.status
      : name === "AbortError" || name === "TimeoutError"
        ? 408
        : isNetworkError(err)
          ? 0
          : 500;
  if (status === 404 && item.removes && item.maybeApplied) return succeed(item, undefined);

  // Only being offline or rate limited is retried without limit.
  if (status >= 500 || status === 408) item.serverErrors += 1;
  if (status === 0 || status === 408 || status >= 500) item.maybeApplied = true;
  const newer = item.key ? pending.find((p) => p.key === item.key) : undefined;
  const transient = status === 0 || status === 408 || status === 429 || status >= 500;

  if (transient && item.serverErrors < MAX_SERVER_ERRORS) {
    item.attempts += 1;
    const retryAfter = err instanceof ApiError ? err.retryAfter : undefined;
    pausedUntil = Date.now() + (retryAfter ? retryAfter * 1000 : Math.min(30_000, 1000 * 2 ** item.attempts));
    if (newer) {
      newer.attempts = item.attempts;
    } else {
      item.readyAt = 0;
      pending.unshift(item);
    }
  } else if (!newer) {
    failed.push({ ...item, message: describe(err) });
  }
}

export const saveQueue = {
  save(task: SaveTask) {
    if (task.removes) {
      const neverCreated = failed.some((f) => f.creates === task.removes);
      failed = failed.filter((f) => !touches(task.removes!)(f));
      pending = pending.filter((p) => !(p.key && touches(task.removes!)(p)));
      if (neverCreated) {
        emit();
        pump();
        return;
      }
    }

    const readyAt = Date.now() + (task.delayMs ?? 0);
    const token = getAuthToken();
    if (task.delayMs) failed = failed.filter((f) => !(f.outdatedByEdits && touches(task.entities[0])(f)));
    if (task.key) {
      failed = failed.filter((f) => f.key !== task.key);
      const older = pending.find((p) => p.key === task.key);
      if (older) {
        Object.assign(older, task, { readyAt, token });
        emit();
        pump();
        return;
      }
    }

    if (!task.delayMs) pending.forEach((p) => (p.readyAt = 0));
    pending.push({ ...task, readyAt, token, attempts: 0, serverErrors: 0, maybeApplied: false });
    emit();
    pump();
  },

  /** Send waiting edits now (field left, tab hidden). */
  flush() {
    pending.forEach((p) => (p.readyAt = 0));
    pump();
  },

  /** The network is back: do not sit out the rest of the backoff. */
  wake() {
    pausedUntil = 0;
    this.flush();
  },

  retryFailed() {
    pending = [...failed.map((i) => ({ ...i, attempts: 0, serverErrors: 0, readyAt: 0 })), ...pending];
    failed = [];
    pausedUntil = 0;
    emit();
    pump();
  },

  /** The page is closing: hand waiting edits to the browser to finish. */
  sendOnLeave() {
    const token = getAuthToken();
    // Includes the one in flight: the browser cancels it unless it is sent again with keepalive.
    for (const item of active()) {
      if (item.delayMs && item.token === token) void item.run({ keepalive: true }).catch(() => {});
    }
  },

  report(label: string, err: unknown) {
    console.warn(`Save failed (${label}):`, err);
    reported.push({ seq: ++sequence, label, message: describe(err) });
    emit();
  },

  mark: () => sequence,

  /** Drop reports made before `mark`, once server data has been loaded again. */
  clearReported(mark: number) {
    if (!reported.some((r) => r.seq <= mark)) return;
    reported = reported.filter((r) => r.seq > mark);
    emit();
  },

  status(reportId: string): ReportStatus {
    if (failed.some(changes(reportId))) return "error";
    if (active().some(touches(reportId))) return isWaiting() ? "error" : "saving";
    return saved.has(reportId) ? "saved" : "idle";
  },

  problems: () => snapshot,
  hasFailed: (reportId: string) => failed.some(changes(reportId)),
  hasUnsaved: () => active().length > 0 || failed.length > 0,

  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  },

  /** For tests. */
  reset() {
    generation += 1;
    if (timer) clearTimeout(timer);
    pending = [];
    failed = [];
    reported = [];
    running = null;
    saved = new Set();
    pausedUntil = 0;
    sequence = 0;
    snapshot = NOTHING;
  },
};
