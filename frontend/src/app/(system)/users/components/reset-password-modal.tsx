"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { PasswordInput } from "@/components/auth/change-password-modal";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useModalFocus } from "@/hooks/use-modal-focus";
import type { ManagedUser } from "./user-table";

export function ResetPasswordModal({ user, onClose, onSave }: {
  user: ManagedUser;
  onClose: () => void;
  onSave: (newPassword: string, confirmation: string) => Promise<void>;
}) {
  const titleId = useId();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useModalFocus(`${titleId}-dialog`);
  useEffect(() => {
    if (busy) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [busy, onClose]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (password !== confirmation) { setError("Konfirmasi password harus sama dengan password baru."); return; }
    setBusy(true);
    setError("");
    try { await onSave(password, confirmation); onClose(); }
    catch { setError("Reset password gagal. Periksa data dan coba lagi."); }
    finally { setBusy(false); }
  };

  return <div className="modal-backdrop" onMouseDown={(event) => {
    if (!busy && event.target === event.currentTarget) onClose();
  }}>
    <section id={`${titleId}-dialog`} tabIndex={-1} className="modal-dialog change-password-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="modal-header">
        <div><h2 id={titleId}>Reset Password</h2><p>{user.name} / {user.email}</p></div>
        <button type="button" className="modal-close" aria-label="Close reset password" disabled={busy} onClick={onClose}><Icon name="close" size={18} /></button>
      </header>
      <form className="modal-form" onSubmit={submit}>
        <div className="change-password-fields">
          <label className="modal-field"><span>New Password</span><PasswordInput autoFocus required minLength={8} autoComplete="new-password" disabled={busy}
            value={password} onChange={(event) => { setPassword(event.target.value); setError(""); }} /></label>
          <label className="modal-field"><span>Confirm New Password</span><PasswordInput required minLength={8} autoComplete="new-password" disabled={busy}
            value={confirmation} onChange={(event) => { setConfirmation(event.target.value); setError(""); }} /></label>
        </div>
        {error ? <p className="project-form-error" role="alert">{error}</p> : null}
        <footer className="modal-actions"><Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
          <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Reset Password"}</Button></footer>
      </form>
    </section>
  </div>;
}
