"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import type { OffsetPreparationSaveAction } from "@/types/order";

function OffsetContinueConfirmation({ onCancel, onConfirm, message, title, closeBeforeConfirm, dismissOnBackdrop = false, confirmLabel = "Confirm" }: {
  onCancel: () => void;
  onConfirm?: () => string | void | Promise<string | void>;
  message?: string;
  title?: string;
  closeBeforeConfirm?: boolean;
  dismissOnBackdrop?: boolean;
  confirmLabel?: string;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    // React can replay effects while the native dialog still has its open attribute.
    // Close that state before opening the dialog modally again.
    if (element.open) element.close();
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);
  const dismiss = () => {
    if (!dialog.current?.open) return;
    dialog.current.close();
    onCancel();
  };
  const confirm = () => {
    if (!dialog.current?.open || !onConfirm) return;
    if (closeBeforeConfirm) {
      dismiss();
      onConfirm();
      return;
    }
    const result = onConfirm();
    const finish = (saveError: string | void) => { if (saveError) setError(saveError); else dismiss(); };
    if (result instanceof Promise) void result.then(finish);
    else finish(result);
  };

  return <dialog ref={dialog} role="alertdialog" className="modal-dialog offset-continue-dialog" aria-labelledby={titleId} aria-describedby={`${titleId}-message`}
    onMouseDown={(event) => { if (dismissOnBackdrop) event.stopPropagation(); }}
    onClick={(event) => {
      if (!dismissOnBackdrop || event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) {
        event.stopPropagation();
        dismiss();
      }
    }}
    onKeyDown={(event) => { if (event.key === "Escape") event.stopPropagation(); }}
    onCancel={(event) => { event.preventDefault(); dismiss(); }}>
    <header className="modal-header"><h2 id={titleId}>{title ?? (onConfirm ? "Confirm submission" : "Unable to save")}</h2></header>
    <div className="modal-form">
      <p id={`${titleId}-message`}>{message ?? "Are you sure you want to save and continue? Once submitted, this record will be locked and can no longer be edited."}</p>
      {error && <p className="project-save-error" role="alert">{error}</p>}
      <footer className="modal-actions">
        <Button type="button" variant={onConfirm ? "secondary" : "primary"} autoFocus onClick={dismiss}>{onConfirm ? "Cancel" : "OK"}</Button>
        {onConfirm && <Button type="button" onClick={confirm}>{confirmLabel}</Button>}
      </footer>
    </div>
  </dialog>;
}

export { OffsetContinueConfirmation as PreparationSaveDialog };

export function useOffsetContinueConfirmation(onConfirm: () => string | void | Promise<string | void>) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return {
    requestConfirmation: () => setOpen(true),
    confirmation: open ? <OffsetContinueConfirmation onCancel={close} onConfirm={onConfirm} /> : null,
  };
}

export function OffsetCompletedPreparationDialog({ onClose }: { onClose: () => void }) {
  return <OffsetContinueConfirmation dismissOnBackdrop title="Record Locked" message="This record has already been completed and can no longer be edited." onCancel={onClose} />;
}

export function useOffsetPreparationSave({ canEdit, validate, persist, onClose, onSaved }: {
  canEdit: boolean;
  validate: (action: OffsetPreparationSaveAction) => string;
  persist: (action: OffsetPreparationSaveAction) => string | Promise<string>;
  onClose: () => void;
  onSaved?: (action: OffsetPreparationSaveAction) => void;
}) {
  const [popup, setPopup] = useState<{ message: string } | "confirm" | null>(null);
  const finish = (action: OffsetPreparationSaveAction): string | void | Promise<string | void> => {
    const validation = validate(action);
    if (validation) return validation;
    const complete = (error: string) => {
      if (error) return error;
      onClose();
      onSaved?.(action);
    };
    const result = persist(action);
    return result instanceof Promise ? result.then(complete) : complete(result);
  };
  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (popup) return;
    if (!canEdit) {
      setPopup({ message: "This record can no longer be edited. Reopen Details to check its current status." });
      return;
    }
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "continue" ? "continue" : "draft";
    const invalidInput = event.currentTarget?.querySelector<HTMLInputElement>("input:invalid");
    if (invalidInput) {
      setPopup({ message: validate(action) || invalidInput.validationMessage });
      return;
    }
    if (action === "continue") {
      const error = validate(action);
      setPopup(error ? { message: error } : "confirm");
      return;
    }
    const result = finish(action);
    if (result instanceof Promise) void result.then((error) => { if (error) setPopup({ message: error }); });
    else if (result) setPopup({ message: result });
  };
  return {
    handleSubmit,
    dialog: popup && <OffsetContinueConfirmation onCancel={() => setPopup(null)}
      onConfirm={popup === "confirm" ? () => finish("continue") : undefined}
      message={popup === "confirm" ? undefined : popup.message} />,
  };
}
