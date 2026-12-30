"use client";

import React, { useEffect, useSyncExternalStore } from "react";
import { saveQueue, type Failure } from "@/lib/save-queue";
import { useProjectsReload } from "@/lib/projects-reload";

const SHOWN = 3;

function FailureList({ items }: { items: Failure[] }) {
  return (
    <ul style={{ margin: "4px 0", paddingLeft: 18 }}>
      {items.slice(0, SHOWN).map((f, i) => (
        <li key={i}>
          {f.label} — {f.message}
        </li>
      ))}
      {items.length > SHOWN && <li>dan {items.length - SHOWN} lainnya</li>}
    </ul>
  );
}

/** Says which changes are not saved, and keeps the page from closing on them silently. */
export function SaveStatusBanner() {
  const { failed, reported, waiting } = useSyncExternalStore(
    saveQueue.subscribe,
    saveQueue.problems,
    saveQueue.problems
  );
  const { reload, isReloading } = useProjectsReload();

  useEffect(() => {
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!saveQueue.hasUnsaved()) return;
      saveQueue.flush();
      event.preventDefault();
      event.returnValue = "";
    };
    const onPageHide = () => saveQueue.sendOnLeave();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") saveQueue.flush();
    };
    const onOnline = () => saveQueue.wake();

    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  if (!waiting && failed.length === 0 && reported.length === 0) return null;

  return (
    <div
      role="alert"
      style={{
        position: "fixed",
        left: 16,
        right: 16,
        bottom: "calc(16px + env(safe-area-inset-bottom, 0px))",
        zIndex: 1000,
        maxWidth: 560,
        maxHeight: "40vh",
        overflowY: "auto",
        margin: "0 auto",
        padding: "12px 16px",
        fontSize: 13,
        background: "var(--color-bg-surface, #ffffff)",
        color: "var(--color-text)",
        border: "2px solid #d97706",
        borderRadius: "var(--radius-md)",
        boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
      }}
    >
      <strong>Belum tersimpan</strong>
      {waiting && (
        <div style={{ margin: "4px 0" }}>
          Perubahan ditahan di halaman ini dan akan dikirim lagi otomatis. Jangan tutup halaman.
        </div>
      )}
      {failed.length > 0 && (
        <>
          <FailureList items={failed} />
          <button type="button" className="btn btn-primary" onClick={() => saveQueue.retryFailed()}>
            Coba lagi
          </button>
        </>
      )}
      {reported.length > 0 && (
        <>
          <FailureList items={reported} />
          <button type="button" className="btn btn-primary" disabled={isReloading} onClick={reload}>
            Muat ulang data
          </button>
        </>
      )}
    </div>
  );
}
