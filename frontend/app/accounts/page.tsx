"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AppShell } from "@/components/app-shell";
import { EmptyState } from "@/components/empty-state";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { RowActionsMenu } from "@/components/row-actions-menu";
import { AccountFormDialog, ResetPasswordDialog } from "@/components/customer-account-dialogs";
import { api } from "@/lib/api-client";
import { useAuth } from "@/lib/auth";
import { useAppState } from "@/lib/store";
import { useIsMobile } from "@/lib/use-is-mobile";
import { DEFAULT_CUSTOMERS, type CustomerAccount } from "@/lib/types";

const BREADCRUMBS = [{ label: "Dashboard", href: "/" }, { label: "Akun Customer" }];

function normalize(name: string): string {
  return name.trim().toLowerCase();
}

/** Distinct, non-empty names, compared case-insensitively, sorted for the dropdown. */
function uniqueNames(names: string[]): string[] {
  const byKey = new Map<string, string>();
  for (const raw of names) {
    const name = raw?.trim();
    if (!name || name === "-") continue;
    if (!byKey.has(normalize(name))) byKey.set(normalize(name), name);
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

type DialogState =
  | { kind: "create" }
  | { kind: "edit"; account: CustomerAccount }
  | { kind: "reset"; account: CustomerAccount }
  | { kind: "deactivate"; account: CustomerAccount }
  | null;

export default function CustomerAccountsPage() {
  const { isController, isLoading: isAuthLoading } = useAuth();
  const { projects } = useAppState();
  const isMobile = useIsMobile();

  const [accounts, setAccounts] = useState<CustomerAccount[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [partnerCustomers, setPartnerCustomers] = useState<string[]>([]);
  const [dialog, setDialog] = useState<DialogState>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  // State is only set once the request settles, so this is safe to start from an effect.
  const load = useCallback(() => {
    api
      .getCustomerAccounts()
      .then((list) => {
        setAccounts(list);
        setLoadError(null);
      })
      .catch((err: Error) => setLoadError(err.message || "Gagal memuat akun customer."));
  }, []);

  useEffect(() => {
    if (!isController) return;
    load();
    api
      .getPartners("customer", "active")
      .then((data) => setPartnerCustomers(data.map((p) => p.name)))
      .catch(() => setPartnerCustomers([]));
  }, [isController, load]);

  // Customers from the customer list plus any already used on a project.
  const customerOptions = useMemo(
    () =>
      uniqueNames([
        ...(partnerCustomers.length > 0 ? partnerCustomers : DEFAULT_CUSTOMERS),
        ...projects.filter((p) => !p.isSystem).map((p) => p.customer),
      ]),
    [partnerCustomers, projects]
  );

  const countProjects = useCallback(
    (customerName: string) =>
      projects.filter((p) => !p.isSystem && normalize(p.customer) === normalize(customerName)).length,
    [projects]
  );

  const upsert = (account: CustomerAccount) =>
    setAccounts((prev) => {
      const list = prev ?? [];
      const exists = list.some((a) => a.id === account.id);
      const next = exists ? list.map((a) => (a.id === account.id ? account : a)) : [...list, account];
      return next.sort((a, b) => a.name.localeCompare(b.name));
    });

  const setActive = async (account: CustomerAccount, isActive: boolean) => {
    setBusyId(account.id);
    setActionError(null);
    try {
      const res = await api.updateCustomerAccount(account.id, { isActive });
      upsert(res.data);
      setDialog(null);
    } catch (err) {
      setActionError((err as Error).message || "Gagal mengubah status akun.");
    } finally {
      setBusyId(null);
    }
  };

  if (isAuthLoading) {
    return <AppShell breadcrumbs={BREADCRUMBS}>{null}</AppShell>;
  }

  if (!isController) {
    return (
      <AppShell breadcrumbs={BREADCRUMBS}>
        <EmptyState title="Halaman ini khusus admin" description="Hanya controller yang bisa mengelola akun customer." />
      </AppShell>
    );
  }

  const actionsFor = (account: CustomerAccount) => [
    { label: "Edit", onSelect: () => setDialog({ kind: "edit", account }) },
    { label: "Reset password", onSelect: () => setDialog({ kind: "reset", account }) },
    account.isActive
      ? { label: "Nonaktifkan", danger: true, onSelect: () => setDialog({ kind: "deactivate", account }) }
      : { label: "Aktifkan lagi", onSelect: () => setActive(account, true) },
  ];

  const projectCell = (account: CustomerAccount) =>
    account.projectCount === 0 ? (
      <span className="account-hint is-warning" title="Nama customer akun ini tidak cocok dengan project mana pun.">
        0 · tidak ada yang cocok
      </span>
    ) : (
      <span>{account.projectCount} project</span>
    );

  const statusPill = (account: CustomerAccount) => (
    <span className={`account-status ${account.isActive ? "is-active" : ""}`}>{account.isActive ? "Aktif" : "Nonaktif"}</span>
  );

  const renderList = (list: CustomerAccount[]) =>
    isMobile ? (
      <div className="account-card-list">
        {list.map((account) => (
          <article key={account.id} className={`account-card ${account.isActive ? "" : "is-inactive"}`} aria-label={account.name}>
            <div className="account-card-head">
              <div style={{ minWidth: 0 }}>
                <div className="account-card-name">{account.name}</div>
                <div className="credentials-input" style={{ fontSize: 12, color: "var(--color-text-secondary)" }}>
                  {account.username}
                </div>
              </div>
              {statusPill(account)}
              <RowActionsMenu label={`Aksi akun ${account.name}`} actions={actionsFor(account)} />
            </div>
            <div className="account-card-meta">
              <span>{account.customerName}</span>
              {projectCell(account)}
            </div>
          </article>
        ))}
      </div>
    ) : (
      <div className="table-scroll">
        <table className="control-table account-table">
          <thead>
            <tr>
              <th>Nama</th>
              <th>Username</th>
              <th>Customer</th>
              <th>Project</th>
              <th>Status</th>
              <th>
                <span className="sr-only">Aksi</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {list.map((account) => (
              <tr key={account.id} className={account.isActive ? "" : "is-inactive"} aria-busy={busyId === account.id}>
                <td>
                  <div style={{ fontWeight: 600 }}>{account.name}</div>
                  {account.email && <div style={{ fontSize: 11, color: "var(--color-text-muted)" }}>{account.email}</div>}
                </td>
                <td className="credentials-input">{account.username}</td>
                <td>{account.customerName}</td>
                <td>{projectCell(account)}</td>
                <td>{statusPill(account)}</td>
                <td style={{ textAlign: "right" }}>
                  <RowActionsMenu label={`Aksi akun ${account.name}`} actions={actionsFor(account)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );

  return (
    <AppShell breadcrumbs={BREADCRUMBS}>
      <div className="dashboard-header">
        <div>
          <h1 style={{ margin: 0 }}>Akun Customer</h1>
          <p style={{ fontSize: 12, color: "var(--color-text-muted)", marginTop: 4, maxWidth: 560 }}>
            Customer hanya melihat project atas nama customer-nya: progress, status proses per part, dan trial report yang
            sudah di-publish. Catatan problem, log aktivitas, foto, tracker, dan supplier tidak ditampilkan.
          </p>
        </div>
        <div className="dashboard-controls">
          <button type="button" className="btn btn-primary" onClick={() => setDialog({ kind: "create" })}>
            + Tambah Akun
          </button>
        </div>
      </div>

      {actionError && (
        <p className="error-text" role="alert" style={{ marginBottom: 12 }}>
          {actionError}
        </p>
      )}

      {loadError ? (
        <EmptyState
          title="Akun customer belum bisa dimuat"
          description={loadError}
          action={
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setLoadError(null);
                setAccounts(null);
                load();
              }}
            >
              Coba lagi
            </button>
          }
        />
      ) : accounts === null ? (
        <p style={{ fontSize: 12, color: "var(--color-text-muted)" }}>Memuat...</p>
      ) : accounts.length === 0 ? (
        <EmptyState
          title="Belum ada akun customer"
          description="Buat akun supaya customer bisa memantau progress project-nya sendiri."
        />
      ) : (
        renderList(accounts)
      )}

      {(dialog?.kind === "create" || dialog?.kind === "edit") && (
        <AccountFormDialog
          account={dialog.kind === "edit" ? dialog.account : undefined}
          customerOptions={customerOptions}
          countProjects={countProjects}
          onClose={() => setDialog(null)}
          onSaved={upsert}
        />
      )}

      {dialog?.kind === "reset" && <ResetPasswordDialog account={dialog.account} onClose={() => setDialog(null)} />}

      <ConfirmDialog
        open={dialog?.kind === "deactivate"}
        onClose={() => setDialog(null)}
        onConfirm={() => {
          if (dialog?.kind === "deactivate") return setActive(dialog.account, false);
        }}
        loading={dialog?.kind === "deactivate" && busyId === dialog.account.id}
        title="Nonaktifkan akun?"
        message={
          dialog?.kind === "deactivate"
            ? `${dialog.account.name} (${dialog.account.username}) langsung keluar dari MATRIX dan tidak bisa masuk sampai akunnya diaktifkan lagi.`
            : undefined
        }
        confirmText="Nonaktifkan"
      />
    </AppShell>
  );
}
