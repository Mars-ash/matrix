"use client";

import React, { useState } from "react";
import { Dialog } from "./dialog";
import { CustomerCombobox } from "./customer-combobox";
import { ApiError, api } from "@/lib/api-client";
import { generatePassword, MIN_PASSWORD_LENGTH } from "@/lib/password";
import type { CustomerAccount } from "@/lib/types";

type FieldErrors = Partial<Record<"name" | "username" | "email" | "customerName" | "password" | "form", string>>;

/** First message per field from a Laravel 422, plus a general message for anything else. */
function errorsFrom(err: unknown): FieldErrors {
  if (err instanceof ApiError) {
    const errors = (err.data as { errors?: Record<string, string[]> } | null)?.errors;
    if (errors) {
      return Object.fromEntries(Object.entries(errors).map(([field, messages]) => [field, messages[0]]));
    }
    return { form: err.message };
  }
  return { form: "Tidak bisa terhubung ke server. Coba lagi." };
}

function sameCustomer(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Login details to hand to the customer, with a one-tap copy. */
export function CredentialsNotice({ username, password }: { username: string; password: string }) {
  const [copied, setCopied] = useState(false);
  const loginUrl = typeof window !== "undefined" ? window.location.origin : "";
  const text = `Login MATRIX\n${loginUrl ? `Alamat: ${loginUrl}\n` : ""}Username: ${username}\nPassword: ${password}`;

  return (
    <div className="credentials-notice">
      <p style={{ fontSize: 12, color: "var(--color-text-secondary)", margin: 0 }}>
        Kirim info login ini ke customer. Password tidak bisa dilihat lagi setelah dialog ini ditutup.
      </p>
      <dl className="credentials-list">
        <dt>Username</dt>
        <dd>{username}</dd>
        <dt>Password</dt>
        <dd>{password}</dd>
      </dl>
      <button
        type="button"
        className="btn btn-secondary btn-sm"
        onClick={() => {
          navigator.clipboard?.writeText(text).then(
            () => setCopied(true),
            () => setCopied(false)
          );
        }}
      >
        {copied ? "Tersalin ✓" : "Salin info login"}
      </button>
    </div>
  );
}

function PasswordField({
  id,
  value,
  onChange,
  error,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  error?: string;
}) {
  return (
    <div>
      <label className="label" htmlFor={id}>
        Password *
      </label>
      <div style={{ display: "flex", gap: 6 }}>
        <input
          id={id}
          className="input credentials-input"
          type="text"
          autoComplete="new-password"
          spellCheck={false}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={`${id}-hint`}
        />
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => onChange(generatePassword())}>
          Buat acak
        </button>
      </div>
      <p id={`${id}-hint`} style={{ fontSize: 11, color: "var(--color-text-muted)", marginTop: 3 }}>
        Minimal {MIN_PASSWORD_LENGTH} karakter.
      </p>
      {error && <p className="error-text">{error}</p>}
    </div>
  );
}

interface AccountFormDialogProps {
  /** Omit to create a new account. */
  account?: CustomerAccount;
  customerOptions: readonly string[];
  /** How many projects carry this customer name (shown so a mismatch is caught while typing). */
  countProjects: (customerName: string) => number;
  onClose: () => void;
  onSaved: (account: CustomerAccount) => void;
}

/** Create or edit a customer account. Mount it only while open so each use starts clean. */
export function AccountFormDialog({ account, customerOptions, countProjects, onClose, onSaved }: AccountFormDialogProps) {
  const isEdit = Boolean(account);
  const [name, setName] = useState(account?.name ?? "");
  const [username, setUsername] = useState(account?.username ?? "");
  const [email, setEmail] = useState(account?.email ?? "");
  const [customerName, setCustomerName] = useState(account?.customerName ?? "");
  const [password, setPassword] = useState(() => (isEdit ? "" : generatePassword()));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ username: string; password: string } | null>(null);

  const projectCount = customerName.trim() ? countProjects(customerName) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const local: FieldErrors = {};
    if (!name.trim()) local.name = "Nama wajib diisi.";
    if (!isEdit && !username.trim()) local.username = "Username wajib diisi.";
    if (!customerName.trim()) {
      local.customerName = "Pilih customer.";
    } else if (customerOptions.length > 0 && !customerOptions.some((c) => sameCustomer(c, customerName))) {
      local.customerName = "Pilih customer dari daftar.";
    }
    if (!isEdit && password.trim().length < MIN_PASSWORD_LENGTH) {
      local.password = `Password minimal ${MIN_PASSWORD_LENGTH} karakter.`;
    }
    if (Object.keys(local).length > 0) {
      setErrors(local);
      return;
    }

    // Store the name exactly as it appears in the list, so it matches the projects.
    const canonicalCustomer = customerOptions.find((c) => sameCustomer(c, customerName)) ?? customerName.trim();

    setSaving(true);
    setErrors({});
    try {
      if (account) {
        const res = await api.updateCustomerAccount(account.id, {
          name: name.trim(),
          email: email.trim(),
          customerName: canonicalCustomer,
        });
        onSaved(res.data);
        onClose();
      } else {
        const res = await api.createCustomerAccount({
          name: name.trim(),
          username: username.trim(),
          email: email.trim() || undefined,
          customerName: canonicalCustomer,
          password: password.trim(),
        });
        onSaved(res.data);
        setCreated({ username: res.data.username, password: password.trim() });
      }
    } catch (err) {
      setErrors(errorsFrom(err));
    } finally {
      setSaving(false);
    }
  };

  if (created) {
    return (
      <Dialog
        open
        onClose={onClose}
        title="Akun customer dibuat"
        footer={
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Selesai
          </button>
        }
      >
        <CredentialsNotice username={created.username} password={created.password} />
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={isEdit ? `Edit Akun — ${account?.username}` : "Tambah Akun Customer"}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Batal
          </button>
          <button type="submit" form="customer-account-form" className="btn btn-primary" disabled={saving}>
            {saving ? "Menyimpan..." : isEdit ? "Simpan" : "Buat Akun"}
          </button>
        </>
      }
    >
      <form id="customer-account-form" onSubmit={submit} noValidate style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {errors.form && (
          <p className="error-text" role="alert" style={{ margin: 0 }}>
            {errors.form}
          </p>
        )}

        <div>
          <label className="label" htmlFor="account-customer">
            Customer *
          </label>
          <CustomerCombobox
            id="account-customer"
            value={customerName}
            options={customerOptions}
            onChange={(v) => {
              setCustomerName(v);
              setErrors((p) => ({ ...p, customerName: undefined }));
            }}
            error={errors.customerName}
          />
          {projectCount !== null && !errors.customerName && (
            <p
              className={projectCount === 0 ? "account-hint is-warning" : "account-hint"}
              style={{ marginTop: 3 }}
            >
              {projectCount === 0
                ? "Belum ada project atas nama customer ini. Akun tetap bisa dibuat; project-nya muncul begitu ditambahkan."
                : `Bisa melihat ${projectCount} project atas nama customer ini.`}
            </p>
          )}
        </div>

        <div>
          <label className="label" htmlFor="account-name">
            Nama *
          </label>
          <input
            id="account-name"
            className="input"
            value={name}
            placeholder="mis. Budi Santoso"
            onChange={(e) => {
              setName(e.target.value);
              setErrors((p) => ({ ...p, name: undefined }));
            }}
          />
          {errors.name && <p className="error-text">{errors.name}</p>}
        </div>

        <div>
          <label className="label" htmlFor="account-username">
            Username *
          </label>
          {isEdit ? (
            <p id="account-username" className="credentials-input" style={{ margin: 0, fontSize: 13 }}>
              {account?.username}
            </p>
          ) : (
            <>
              <input
                id="account-username"
                className="input credentials-input"
                value={username}
                autoComplete="off"
                spellCheck={false}
                placeholder="mis. adm-budi"
                onChange={(e) => {
                  setUsername(e.target.value.replace(/\s/g, ""));
                  setErrors((p) => ({ ...p, username: undefined }));
                }}
              />
              {errors.username && <p className="error-text">{errors.username}</p>}
            </>
          )}
        </div>

        <div>
          <label className="label" htmlFor="account-email">
            Email <span style={{ fontWeight: 400, textTransform: "none" }}>(opsional)</span>
          </label>
          <input
            id="account-email"
            className="input"
            type="email"
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setErrors((p) => ({ ...p, email: undefined }));
            }}
          />
          {errors.email && <p className="error-text">{errors.email}</p>}
        </div>

        {!isEdit && (
          <PasswordField
            id="account-password"
            value={password}
            onChange={(v) => {
              setPassword(v);
              setErrors((p) => ({ ...p, password: undefined }));
            }}
            error={errors.password}
          />
        )}
      </form>
    </Dialog>
  );
}

/** Set a new password for a customer account; existing sessions are ended by the backend. */
export function ResetPasswordDialog({ account, onClose }: { account: CustomerAccount; onClose: () => void }) {
  const [password, setPassword] = useState(() => generatePassword());
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (password.trim().length < MIN_PASSWORD_LENGTH) {
      setError(`Password minimal ${MIN_PASSWORD_LENGTH} karakter.`);
      return;
    }
    setSaving(true);
    setError(undefined);
    try {
      await api.resetCustomerAccountPassword(account.id, password.trim());
      setDone(true);
    } catch (err) {
      const errs = errorsFrom(err);
      setError(errs.password ?? errs.form);
    } finally {
      setSaving(false);
    }
  };

  if (done) {
    return (
      <Dialog
        open
        onClose={onClose}
        title="Password direset"
        footer={
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Selesai
          </button>
        }
      >
        <CredentialsNotice username={account.username} password={password.trim()} />
      </Dialog>
    );
  }

  return (
    <Dialog
      open
      onClose={onClose}
      title={`Reset Password — ${account.username}`}
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={onClose} disabled={saving}>
            Batal
          </button>
          <button type="submit" form="reset-password-form" className="btn btn-primary" disabled={saving}>
            {saving ? "Menyimpan..." : "Reset Password"}
          </button>
        </>
      }
    >
      <form id="reset-password-form" onSubmit={submit} noValidate style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <p style={{ fontSize: 12, color: "var(--color-text-secondary)", margin: 0 }}>
          {account.name} akan keluar dari semua perangkat dan harus masuk lagi dengan password baru.
        </p>
        <PasswordField
          id="reset-password"
          value={password}
          onChange={(v) => {
            setPassword(v);
            setError(undefined);
          }}
          error={error}
        />
      </form>
    </Dialog>
  );
}
