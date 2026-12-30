/**
 * Recovers report text and photos that exist only in a browser (N1, #1).
 *
 *   MATRIX_TOKEN=... node scripts/recover-drafts.mjs compare trial-drafts.json https://host/api/backend
 *   # open review.json, set "apply": true on each difference you have checked
 *   MATRIX_TOKEN=... node scripts/recover-drafts.mjs apply trial-drafts.json https://host/api/backend
 *
 * "compare" changes nothing. These files hold customer data: keep them private.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const SECTIONS = ["problems", "causes", "correctiveActions"];
const HEADER = ["customer", "jobNo", "picName", "approvedByName"];
const FIELDS = ["text", "targetDate", "pic", "status"];

const clean = (value) => String(value ?? "").trim();
const sameName = (a, b) => clean(a.name).toLowerCase() === clean(b.name).toLowerCase();
const hasContent = (e) => clean(e.text) !== "" || (e.photos ?? []).some(isLocal);
const isLocal = (photo) => String(photo.previewUrl ?? "").startsWith("data:");

/** The newest copy of each report the browser holds for one J.O. */
function draftsFor(exported, jo) {
  const local = exported.local ? JSON.parse(exported.local) : {};
  const keys = [jo.id, jo.joNumber];
  const all = [
    ...(exported.rows ?? []).filter((r) => keys.includes(r.key)).flatMap((r) => r.sessions),
    ...keys.flatMap((k) => local[k] ?? []),
  ];
  const newest = new Map();
  for (const s of all) {
    const seen = newest.get(s.id);
    if (!seen || String(s.updatedAt) > String(seen.updatedAt)) newest.set(s.id, s);
  }
  return [...newest.values()];
}

/** Pair by ID first, then by position among what is left. No record is used twice. */
function pair(drafts, records) {
  const free = new Set(records);
  const found = new Map();
  for (const same of [(d, r) => d.id === r.id, (d, r) => d.order === r.order]) {
    for (const draft of drafts) {
      if (found.has(draft)) continue;
      const match = [...free].find((r) => same(draft, r));
      if (match) {
        found.set(draft, match);
        free.delete(match);
      }
    }
  }
  return found;
}

/** Browser photos the server entry does not have, matched by ID and then by name. */
function missingPhotos(draft, record) {
  const names = (record?.photos ?? []).map((p) => p.name);
  return (draft.photos ?? []).filter((photo) => {
    if (!isLocal(photo) || (record?.photos ?? []).some((p) => p.id === photo.id)) return false;
    const i = names.indexOf(photo.name);
    if (i === -1) return true;
    names.splice(i, 1);
    return false;
  });
}

const newEntry = (e) => ({
  id: e.id,
  values: Object.fromEntries(FIELDS.filter((f) => clean(e[f])).map((f) => [f, e[f]])),
  photos: (e.photos ?? []).filter(isLocal).map((p) => p.id),
});

function compareReport(draft, record, where, items) {
  const add = (item) => items.push({ apply: false, ...where, ...item });

  for (const field of HEADER) {
    if (clean(draft[field]) && clean(draft[field]) !== clean(record[field])) {
      add({ kind: "header", reportId: record.id, field, server: record[field] ?? "", browser: draft[field] });
    }
  }

  const findings = pair(draft.findings ?? [], record.findings ?? []);
  for (const finding of draft.findings ?? []) {
    const known = findings.get(finding);
    const at = { temuan: finding.order };
    if (!known) {
      if (SECTIONS.some((s) => (finding[s] ?? []).some(hasContent))) {
        const sections = Object.fromEntries(SECTIONS.map((s) => [s, (finding[s] ?? []).map(newEntry)]));
        const preview = SECTIONS.flatMap((s) => (finding[s] ?? []).map((e) => clean(e.text))).filter(Boolean);
        add({ kind: "finding", ...at, reportId: record.id, findingId: finding.id, sections, browser: preview });
      }
      continue;
    }
    for (const section of SECTIONS) {
      const entries = pair(finding[section] ?? [], known[section] ?? []);
      for (const entry of finding[section] ?? []) {
        const match = entries.get(entry);
        const row = { ...at, section, row: entry.order };
        if (!match) {
          if (hasContent(entry)) {
            add({ kind: "entry", ...row, findingId: known.id, entry: newEntry(entry), browser: entry.text });
          }
          continue;
        }
        for (const field of FIELDS) {
          const browser = clean(entry[field]);
          const current = clean(match[field]);
          if (!browser || browser === current) continue;
          const cut = field === "text" && browser.startsWith(current);
          add({
            kind: "field", ...row, entryId: match.id, field, server: match[field] ?? "", browser: entry[field],
            ...(cut ? { note: "server text is cut off" } : {}),
          });
        }
        for (const photo of missingPhotos(entry, match)) {
          add({ kind: "photo", ...row, entryId: match.id, photoId: photo.id, browser: photo.name });
        }
      }
    }
  }
}

/** @returns {Array<Record<string, any>>} */
export function compare(projects, exported) {
  const items = [];
  for (const jo of projects.flatMap((p) => p.jos ?? [])) {
    const records = jo.trialSessions ?? [];
    for (const draft of draftsFor(exported, jo)) {
      const where = { jo: jo.joNumber, report: draft.name };
      const byName = records.filter((r) => sameName(r, draft));
      const record = records.find((r) => r.id === draft.id) ?? (byName.length === 1 ? byName[0] : undefined);
      if (!record) {
        // Not guessed: it may have been deleted on purpose, or be one of several copies.
        items.push({ ...where, kind: byName.length ? "ambiguous-report" : "report-not-on-server", draftId: draft.id });
        continue;
      }
      if (byName.length > 1) where.warning = "more than one report on the server has this name";
      compareReport(draft, record, where, items);
    }
  }
  return items;
}

const index = (projects) => {
  const reports = new Map();
  const entries = new Map();
  for (const jo of projects.flatMap((p) => p.jos ?? [])) {
    for (const report of jo.trialSessions ?? []) {
      reports.set(report.id, report);
      for (const finding of report.findings ?? []) {
        for (const section of SECTIONS) for (const e of finding[section] ?? []) entries.set(e.id, e);
      }
    }
  }
  return { reports, entries };
};

export async function apply(items, exported, request) {
  const photos = new Map();
  const local = exported.local ? Object.values(JSON.parse(exported.local)) : [];
  for (const sessions of [...(exported.rows ?? []).map((r) => r.sessions), ...local]) {
    for (const f of sessions.flatMap((s) => s.findings ?? [])) {
      for (const e of SECTIONS.flatMap((s) => f[s] ?? [])) {
        for (const p of e.photos ?? []) if (isLocal(p)) photos.set(p.id, p);
      }
    }
  }
  const now = index((await request("GET", "/projects")).data);

  const upload = async (entryId, photoId) => {
    const photo = photos.get(photoId);
    if (!photo) throw new Error(`photo ${photoId} is not in the export`);
    const form = new FormData();
    form.append("id", photo.id);
    form.append("photo", await (await fetch(photo.previewUrl)).blob(), photo.name || "photo.jpg");
    await request("POST", `/trial-entries/${entryId}/photos`, form);
  };
  const create = async (findingId, section, entry) => {
    await request("POST", `/trial-findings/${findingId}/entries`, { id: entry.id, section, ...entry.values });
    for (const id of entry.photos) await upload(entry.id, id);
  };

  const run = {
    async header(i) {
      if (clean(now.reports.get(i.reportId)?.[i.field]) !== clean(i.server)) return "changed on the server, skipped";
      await request("PATCH", `/trial-sessions/${i.reportId}`, { [i.field]: i.browser });
    },
    async field(i) {
      if (clean(now.entries.get(i.entryId)?.[i.field]) !== clean(i.server)) return "changed on the server, skipped";
      await request("PATCH", `/trial-entries/${i.entryId}`, { [i.field]: i.browser });
    },
    entry: (i) => create(i.findingId, i.section, i.entry),
    photo: (i) => upload(i.entryId, i.photoId),
    async finding(i) {
      const first = Object.fromEntries(SECTIONS.map((s) => [s, i.sections[s][0]?.id]));
      await request("POST", `/trial-sessions/${i.reportId}/findings`, { id: i.findingId, entryIds: first });
      for (const section of SECTIONS) {
        const [head, ...rest] = i.sections[section];
        if (head) {
          if (Object.keys(head.values).length) await request("PATCH", `/trial-entries/${head.id}`, head.values);
          for (const id of head.photos) await upload(head.id, id);
        }
        for (const entry of rest) await create(i.findingId, section, entry);
      }
    },
  };

  const results = [];
  for (const [n, item] of items.entries()) {
    if (!item.apply || !run[item.kind]) continue;
    const label = `#${n} ${item.report} (${item.kind})`;
    try {
      results.push(`${label}: ${(await run[item.kind](item)) ?? "saved"}`);
    } catch (err) {
      results.push(`${label}: FAILED ${err.message}`);
    }
  }
  return results;
}

function client(base, token) {
  return async function request(method, path, body) {
    for (;;) {
      const isForm = body instanceof FormData;
      const res = await fetch(`${base.replace(/\/$/, "")}${path}`, {
        method,
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
          ...(body && !isForm ? { "Content-Type": "application/json" } : {}),
        },
        body: isForm ? body : body && JSON.stringify(body),
      });
      if (res.status !== 429) {
        if (!res.ok) throw new Error(`${method} ${path} returned ${res.status}`);
        return res.json();
      }
      await new Promise((r) => setTimeout(r, 1000 * (Number(res.headers.get("Retry-After")) || 30)));
    }
  };
}

async function main([command, draftsFile, base, reviewFile = "review.json"]) {
  const token = process.env.MATRIX_TOKEN;
  if (!["compare", "apply"].includes(command) || !draftsFile || !base || !token) {
    console.log("usage: MATRIX_TOKEN=... node scripts/recover-drafts.mjs compare|apply <drafts.json> <api-url> [review.json]");
    process.exitCode = 1;
    return;
  }
  const exported = JSON.parse(readFileSync(draftsFile, "utf8"));
  const request = client(base, token);
  if (command === "compare") {
    const items = compare((await request("GET", "/projects")).data, exported);
    // "wx": never overwrite a review that a person may have marked up.
    writeFileSync(reviewFile, JSON.stringify(items, null, 2), { flag: "wx" });
    console.log(`${items.length} difference(s) written to ${reviewFile}. Nothing was changed.`);
  } else {
    console.log((await apply(JSON.parse(readFileSync(reviewFile, "utf8")), exported, request)).join("\n"));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main(process.argv.slice(2));
}
