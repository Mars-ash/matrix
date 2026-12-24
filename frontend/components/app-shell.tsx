"use client";
import React, { type ReactNode, useState, useRef, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAppState } from "@/lib/store";
import { useAuth } from "@/lib/auth";
import { useProjectsReload } from "@/lib/projects-reload";
import type { Project } from "@/lib/types";
import { UNASSIGNED_JO_LABEL } from "@/lib/tracker-items";
import { collectPoTrackingRows, getPoTrackingDeadline } from "@/lib/po-tracking";
import { getCalendarDayDiff } from "@/lib/format";
import { ScrollToTop } from "@/components/scroll-to-top";

interface AppShellProps {
  children: ReactNode;
  breadcrumbs?: { label: string; href?: string }[];
}

interface NotifItem {
  id: string;
  label: string;
  joNumber: string;
  type: "h3" | "hday" | "overdue";
  daysText: string;
  category: "subcont" | "po";
  href: string;
  subText: string;
}

function buildNotifications(projects: Project[]): NotifItem[] {
  const results: NotifItem[] = [];
  const today = new Date();

  for (const project of projects) {
    for (const jo of project.jos) {
      const joLabel = project.isSystem || jo.joNumber === "TANPA-JO" ? UNASSIGNED_JO_LABEL : `JO ${jo.joNumber}`;
      for (const cat of jo.categories) {
        for (const item of cat.items) {
          // 1. Subcont notifications
          if (item.isSubcont && item.arrivalTargetDate && item.subcontStatus !== "Done") {
            const diffDays = getCalendarDayDiff(item.arrivalTargetDate, today);

            const supplierLabel = item.subcontSupplier ? ` · ${item.subcontSupplier}` : "";
            const href = `/subcont?item=${item.id}#subcont-item-${item.id}`;

            if (diffDays !== null && diffDays < 0) {
              results.push({
                id: `${item.id}-subcont`,
                label: item.description,
                joNumber: project.isSystem ? UNASSIGNED_JO_LABEL : jo.joNumber,
                type: "overdue",
                daysText: `Overdue ${Math.abs(diffDays)}d`,
                category: "subcont",
                href,
                subText: `${joLabel} · Subcont${supplierLabel}`,
              });
            } else if (diffDays === 0) {
              results.push({
                id: `${item.id}-subcont`,
                label: item.description,
                joNumber: project.isSystem ? UNASSIGNED_JO_LABEL : jo.joNumber,
                type: "hday",
                daysText: "Hari H",
                category: "subcont",
                href,
                subText: `${joLabel} · Subcont${supplierLabel}`,
              });
            } else if (diffDays !== null && diffDays <= 3) {
              results.push({
                id: `${item.id}-subcont`,
                label: item.description,
                joNumber: project.isSystem ? UNASSIGNED_JO_LABEL : jo.joNumber,
                type: "h3",
                daysText: `H-${diffDays}`,
                category: "subcont",
                href,
                subText: `${joLabel} · Subcont${supplierLabel}`,
              });
            }
          }
        }
      }
    }
  }

  // 2. PO / material arrival: the same rows and deadline rule as the PO Tracker,
  // so the bell count matches the tracker's "Mendekati Arrival" + "Overdue" cards.
  for (const row of collectPoTrackingRows(projects)) {
    if (row.status === "Done") continue;
    const deadline = getPoTrackingDeadline(row.targetArrival, row.arrivalStatus, today);
    if (!deadline) continue;
    const joLabel = row.project.isSystem || row.jo.joNumber === "TANPA-JO" ? UNASSIGNED_JO_LABEL : `JO ${row.jo.joNumber}`;
    results.push({
      id: `${row.item.id}-${row.process}`,
      label: row.item.description,
      joNumber: row.project.isSystem ? UNASSIGNED_JO_LABEL : row.jo.joNumber,
      type: deadline.state === "overdue" ? "overdue" : deadline.state === "today" ? "hday" : "h3",
      daysText: deadline.text,
      category: "po",
      href: `/po-tracker?item=${row.item.id}#po-item-${row.item.id}`,
      subText: `${joLabel} · ${row.trackerLabel}${row.supplier ? ` · ${row.supplier}` : ""}`,
    });
  }

  const order = { overdue: 0, hday: 1, h3: 2 };
  results.sort((a, b) => order[a.type] - order[b.type]);
  return results;
}

function NotificationBell() {
  const { projects } = useAppState();
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"po" | "subcont">("po");
  const ref = useRef<HTMLDivElement>(null);
  const notifications = buildNotifications(projects);

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, []);

  const poNotifications = notifications.filter((n) => n.category === "po");
  const subcontNotifications = notifications.filter((n) => n.category === "subcont");
  const activeList = activeTab === "po" ? poNotifications : subcontNotifications;

  const typeColor = {
    overdue: "var(--color-status-problem)",
    hday: "var(--color-status-in-progress)",
    h3: "var(--color-status-in-progress)",
  };

  const overdueCount = notifications.filter((n) => n.type === "overdue").length;
  const bellLabel =
    notifications.length === 0
      ? "Notifikasi"
      : `Notifikasi: ${notifications.length} deadline${overdueCount > 0 ? `, ${overdueCount} overdue` : ""}`;

  return (
    <div ref={ref} style={{ position: "relative" }}>
      <button
        onClick={() => setOpen(!open)}
        style={{
          background: "none",
          border: "none",
          cursor: "pointer",
          padding: "6px",
          borderRadius: 6,
          color: notifications.length > 0 ? "var(--color-text)" : "var(--color-text-muted)",
          position: "relative",
          display: "flex",
          alignItems: "center",
        }}
        title={bellLabel}
        aria-label={bellLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
          <path d="M10 2a5 5 0 0 0-5 5c0 4-2 5-2 5h14s-2-1-2-5a5 5 0 0 0-5-5" />
          <path d="M8.5 17a1.5 1.5 0 0 0 3 0" />
        </svg>
        {notifications.length > 0 && (
          <span
            className={`notif-count ${overdueCount > 0 ? "has-overdue" : ""}`}
            aria-hidden="true"
          >
            {notifications.length > 99 ? "99+" : notifications.length}
          </span>
        )}
      </button>

      {open && (
        <div className="notif-popover">
          <div
            style={{
              padding: "8px 12px",
              borderBottom: "1px solid var(--color-border)",
              fontSize: 13,
              fontWeight: 600,
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span>Notifikasi</span>
              {notifications.length > 0 && (
                <span style={{ fontWeight: 500, color: "var(--color-text-muted)", fontSize: 11 }}>
                  ({notifications.length})
                </span>
              )}
            </div>

            {/* Switch Button PO / Subcont */}
            <div
              style={{
                display: "inline-flex",
                background: "var(--color-bg)",
                padding: 2,
                borderRadius: "var(--radius-sm, 6px)",
                border: "1px solid var(--color-border)",
              }}
            >
              <button
                type="button"
                onClick={() => setActiveTab("po")}
                style={{
                  padding: "3px 8px",
                  fontSize: 11,
                  fontWeight: activeTab === "po" ? 700 : 500,
                  color: activeTab === "po" ? "var(--color-text)" : "var(--color-text-muted)",
                  backgroundColor: activeTab === "po" ? "var(--color-bg-raised)" : "transparent",
                  border: "none",
                  borderRadius: 4,
                  cursor: "pointer",
                  boxShadow: activeTab === "po" ? "0 1px 2px rgba(0,0,0,0.12)" : "none",
                  transition: "all 120ms ease",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                PO
                {poNotifications.length > 0 && (
                  <span
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      backgroundColor: "color-mix(in srgb, var(--color-status-problem) 18%, transparent)",
                      color: "var(--color-status-problem)",
                      padding: "0 4px",
                      borderRadius: 8,
                      minWidth: 14,
                      textAlign: "center",
                    }}
                  >
                    {poNotifications.length}
                  </span>
                )}
              </button>

              <button
                type="button"
                onClick={() => setActiveTab("subcont")}
                style={{
                  padding: "3px 8px",
                  fontSize: 11,
                  fontWeight: activeTab === "subcont" ? 700 : 500,
                  color: activeTab === "subcont" ? "var(--color-text)" : "var(--color-text-muted)",
                  backgroundColor: activeTab === "subcont" ? "var(--color-bg-raised)" : "transparent",
                  border: "none",
                  borderRadius: 4,
                  cursor: "pointer",
                  boxShadow: activeTab === "subcont" ? "0 1px 2px rgba(0,0,0,0.12)" : "none",
                  transition: "all 120ms ease",
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                SC
                {subcontNotifications.length > 0 && (
                  <span
                    style={{
                      fontSize: 9,
                      fontWeight: 700,
                      backgroundColor: "color-mix(in srgb, var(--color-status-problem) 18%, transparent)",
                      color: "var(--color-status-problem)",
                      padding: "0 4px",
                      borderRadius: 8,
                      minWidth: 14,
                      textAlign: "center",
                    }}
                  >
                    {subcontNotifications.length}
                  </span>
                )}
              </button>
            </div>
          </div>

          {activeList.length === 0 ? (
            <div style={{ padding: "28px 14px", textAlign: "center", fontSize: 12, color: "var(--color-text-muted)" }}>
              {activeTab === "po" ? "Tidak ada deadline PO mendekati" : "Tidak ada deadline SC mendekati"}
            </div>
          ) : (
            activeList.map((n) => (
              <Link
                key={n.id}
                href={n.href}
                onClick={() => setOpen(false)}
                style={{
                  padding: "10px 14px",
                  borderBottom: "1px solid var(--color-border-subtle, var(--color-border))",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  textDecoration: "none",
                  color: "inherit",
                  transition: "background 80ms ease",
                  cursor: "pointer",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = "var(--color-bg-hover)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = "transparent";
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: "var(--color-text)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {n.label}
                  </div>
                  <div
                    style={{
                      fontSize: 11,
                      color: "var(--color-text-muted)",
                      display: "flex",
                      alignItems: "center",
                      gap: 5,
                      marginTop: 3,
                    }}
                  >
                    {n.category === "subcont" ? (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, color: "var(--color-accent)" }}>
                        <rect x="2" y="7" width="20" height="14" rx="2" ry="2" />
                        <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16" />
                      </svg>
                    ) : (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, color: "var(--color-text-muted)" }}>
                        <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                        <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                        <line x1="12" y1="22.08" x2="12" y2="12" />
                      </svg>
                    )}
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {n.subText}
                    </span>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 700,
                      color: typeColor[n.type],
                      backgroundColor: `color-mix(in srgb, ${typeColor[n.type]} 14%, transparent)`,
                      padding: "2px 8px",
                      borderRadius: 4,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {n.daysText}
                  </span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: "var(--color-text-muted)", opacity: 0.6 }}>
                    <polyline points="9 18 15 12 9 6" />
                  </svg>
                </div>
              </Link>
            ))
          )}

          {/* Popover Footer link */}
          <div
            style={{
              padding: "8px 12px",
              borderTop: "1px solid var(--color-border)",
              backgroundColor: "var(--color-bg)",
              display: "flex",
              justifyContent: "flex-end",
              alignItems: "center",
            }}
          >
            <Link
              href={activeTab === "po" ? "/po-tracker" : "/subcont"}
              onClick={() => setOpen(false)}
              style={{
                fontSize: 11,
                color: "var(--color-accent)",
                textDecoration: "none",
                fontWeight: 600,
              }}
            >
              {activeTab === "po" ? "Buka PO Tracker →" : "Buka SC Tracker →"}
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

function LoadErrorBanner() {
  const { projects, loadError } = useAppState();
  const { reload, isReloading } = useProjectsReload();
  if (!loadError) return null;

  const hasCachedData = projects.length > 0;

  return (
    <div className="load-error-banner" role="alert">
      <div className="load-error-banner-text">
        <strong>Gagal memuat data dari server.</strong>{" "}
        {hasCachedData
          ? "Yang tampil sekarang data terakhir yang tersimpan di perangkat ini, jadi bisa saja belum yang terbaru."
          : "Cek koneksi jaringan atau pastikan server MATRIX sedang menyala."}
      </div>
      <button type="button" className="btn btn-secondary btn-sm" onClick={reload} disabled={isReloading}>
        {isReloading ? "Memuat..." : "Coba lagi"}
      </button>
    </div>
  );
}

const NAV_LINK_STYLE = {
  color: "var(--color-text)",
  textDecoration: "none",
  fontSize: 13,
  fontWeight: 600,
  whiteSpace: "nowrap",
} as const;

export function AppShell({ children, breadcrumbs }: AppShellProps) {
  const { user, logout, isLoading, isController, isCustomer } = useAuth();
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (!isLoading && !isSigningOut && !user) {
      router.push("/login");
    }
  }, [isLoading, isSigningOut, user, router]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    const handleResize = () => {
      if (window.innerWidth > 768) setMobileMenuOpen(false);
    };
    document.addEventListener("keydown", handleKey);
    window.addEventListener("resize", handleResize);
    return () => {
      document.removeEventListener("keydown", handleKey);
      window.removeEventListener("resize", handleResize);
    };
  }, [mobileMenuOpen]);

  const accountLabel =
    user?.name ||
    (user?.role === "controller"
      ? "Staff Engineering"
      : user?.role === "viewer"
      ? "Viewer"
      : "");

  const handleLogout = () => {
    setMobileMenuOpen(false);
    setIsSigningOut(true);
    logout();
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: "100vh" }} suppressHydrationWarning>
      {/* Top Header */}
      <header className="top-header">
        <div className="top-header-left">
          <Link href="/" className="header-brand">
            <span className="header-brand-title">MATRIX</span>
          </Link>

          {!isCustomer && (
            <nav className="top-nav" style={{ display: "flex", gap: 12 }}>
              <Link href="/po-tracker" style={NAV_LINK_STYLE}>
                PO Tracker
              </Link>
              <Link href="/subcont" style={NAV_LINK_STYLE}>
                SC Tracker
              </Link>
              {isController && (
                <Link href="/accounts" style={NAV_LINK_STYLE} aria-label="Akun Customer">
                  <span className="nav-label-full">Akun Customer</span>
                  <span className="nav-label-short" aria-hidden="true">
                    Akun
                  </span>
                </Link>
              )}
            </nav>
          )}
        </div>

        <div className="top-header-right">
          {/* Deadlines come from PO/SC tracking, which is internal. */}
          {!isCustomer && <NotificationBell />}

          <div className="header-account-desktop">
            <div className="header-user-badge" style={{ textAlign: "right" }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--color-text)" }}>
                {accountLabel}
              </div>
              {isCustomer && user?.customerName && (
                <div style={{ fontSize: 11, color: "var(--color-text-muted)" }}>
                  {user.customerName}
                </div>
              )}
            </div>
            <button
              type="button"
              className="header-logout-desktop"
              disabled={isSigningOut}
              onClick={handleLogout}
              title="Keluar"
              style={{
                background: "none",
                border: "none",
                color: "var(--color-text-muted)",
                fontSize: 12,
                cursor: isSigningOut ? "default" : "pointer",
                padding: "4px 6px",
                borderRadius: 4,
                opacity: isSigningOut ? 0.6 : 1,
              }}
              onMouseEnter={(e) => {
                if (!isSigningOut) e.currentTarget.style.color = "var(--color-status-problem)";
              }}
              onMouseLeave={(e) => (e.currentTarget.style.color = "var(--color-text-muted)")}
            >
              {isSigningOut ? "Keluar..." : "Keluar"}
            </button>
          </div>

          <button
            type="button"
            className="mobile-menu-btn"
            aria-label={mobileMenuOpen ? "Tutup menu navigasi" : "Buka menu navigasi"}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-drawer"
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            {mobileMenuOpen ? (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            ) : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="3" y1="6" x2="21" y2="6" />
                <line x1="3" y1="12" x2="21" y2="12" />
                <line x1="3" y1="18" x2="21" y2="18" />
              </svg>
            )}
          </button>
        </div>
      </header>

      {/* Mobile slide-down drawer */}
      {mobileMenuOpen && (
        <>
          <div
            className="mobile-drawer-backdrop"
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div id="mobile-nav-drawer" className="mobile-drawer" role="dialog" aria-label="Menu navigasi">
            {!isCustomer && (
              <nav className="mobile-drawer-nav">
                <Link
                  href="/po-tracker"
                  className="mobile-drawer-link"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  PO Tracker
                </Link>
                <Link
                  href="/subcont"
                  className="mobile-drawer-link"
                  onClick={() => setMobileMenuOpen(false)}
                >
                  SC Tracker
                </Link>
                {isController && (
                  <Link
                    href="/accounts"
                    className="mobile-drawer-link"
                    onClick={() => setMobileMenuOpen(false)}
                  >
                    Akun Customer
                  </Link>
                )}
              </nav>
            )}
            <div className="mobile-drawer-footer">
              <div className="mobile-drawer-user">
                <div className="mobile-drawer-user-name">{accountLabel}</div>
                {isCustomer && user?.customerName && (
                  <div className="mobile-drawer-user-sub">{user.customerName}</div>
                )}
              </div>
              <button
                type="button"
                className="mobile-drawer-logout-btn"
                disabled={isSigningOut}
                onClick={handleLogout}
                title="Keluar"
                aria-label="Keluar"
              >
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
              </button>
            </div>
          </div>
        </>
      )}

      {/* Main */}
      <main className="main-content">
        <LoadErrorBanner />
        {breadcrumbs && breadcrumbs.length > 1 && (
          <nav className="breadcrumbs" aria-label="Breadcrumb">
            {breadcrumbs.map((crumb, i) => (
              <React.Fragment key={i}>
                {i > 0 && <span className="separator">/</span>}
                {crumb.href ? (
                  <Link href={crumb.href}>{crumb.label}</Link>
                ) : (
                  <span style={{ color: "var(--color-text)" }}>{crumb.label}</span>
                )}
              </React.Fragment>
            ))}
          </nav>
        )}
        {children}
      </main>
      <ScrollToTop />
    </div>
  );
}