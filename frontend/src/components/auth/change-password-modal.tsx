"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type InputHTMLAttributes } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useAuth } from "@/context/auth-provider";

export function PasswordInput(props: Omit<InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="password-input-wrapper">
      <input {...props} type={visible ? "text" : "password"} />
      <button type="button" className="password-visibility-toggle"
        aria-label={visible ? "Sembunyikan password" : "Tampilkan password"}
        aria-pressed={visible} onClick={() => setVisible((current) => !current)}>
        <Icon name={visible ? "eye" : "eye-off"} size={18} />
      </button>
    </span>
  );
}

export function ChangePasswordModal({ onClose, required = false, onLogout }: { onClose: () => void; required?: boolean; onLogout?: () => Promise<void> }) {
  const { changePassword } = useAuth();
  const titleId = useId();
  const noticeId = useId();
  const dialogRef = useRef<HTMLElement>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !required && !busy) onClose();
      if (event.key !== "Tab") return;
      const elements = dialogRef.current?.querySelectorAll<HTMLElement>("button, input");
      if (!elements?.length) return;
      const first = elements[0];
      const last = elements[elements.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKey);
    };
  }, [onClose, required, busy]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    if (newPassword !== confirmation) {
      setError("Konfirmasi password harus sama dengan password baru.");
    } else if (newPassword === currentPassword) {
      setError("Password baru harus berbeda dari password lama.");
    } else if (newPassword === "password123") {
      setError("Password baru tidak boleh menggunakan password awal.");
    } else {
      setBusy(true);
      try {
        await changePassword(currentPassword, newPassword, confirmation);
        onClose();
      } catch {
        setError("Password lama salah atau password baru tidak memenuhi ketentuan.");
      } finally { setBusy(false); }
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(event) => {
      if (!required && !busy && event.target === event.currentTarget) onClose();
    }}>
      <section ref={dialogRef} className="modal-dialog change-password-dialog" role="dialog"
        aria-modal="true" aria-labelledby={titleId} aria-describedby={error ? noticeId : undefined}>
        <header className="modal-header">
          <div><h2 id={titleId}>Change Password</h2><p>{required ? "Ganti password awal sebelum melanjutkan." : "Perbarui password akun kamu."}</p></div>
          {!required ? <button type="button" className="modal-close" aria-label="Tutup modal" disabled={busy} onClick={onClose}>
            <Icon name="close" size={18} />
          </button> : null}
        </header>
        <form className="modal-form" onSubmit={handleSubmit}>
          <div className="change-password-fields">
            <label className="modal-field"><span>Current Password</span>
              <PasswordInput autoComplete="current-password" required autoFocus disabled={busy}
                value={currentPassword} onChange={(event) => { setCurrentPassword(event.target.value); setError(""); }} />
            </label>
            <label className="modal-field"><span>New Password</span>
              <PasswordInput autoComplete="new-password" required minLength={8} disabled={busy}
                placeholder="Minimum of 8 characters" value={newPassword}
                onChange={(event) => { setNewPassword(event.target.value); setError(""); }} />
            </label>
            <label className="modal-field"><span>Confirm New Password</span>
              <PasswordInput autoComplete="new-password" required minLength={8} disabled={busy}
                value={confirmation} onChange={(event) => { setConfirmation(event.target.value); setError(""); }} />
            </label>
          </div>
          {error ? <p id={noticeId} className="project-form-error" role="alert">{error}</p> : null}
          <div className="modal-actions">
            {required ? <Button type="button" variant="secondary" disabled={busy} onClick={() => void onLogout?.()}>Sign Out</Button>
              : <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>}
            <Button type="submit" disabled={busy}>{busy ? "Saving..." : "Change Password"}</Button>
          </div>
        </form>
      </section>
    </div>
  );
}
