"use client";

import { useState, type FormEvent } from "react";
import { PreparationSaveDialog } from "@/app/(workspace)/offset/components/offset-continue-confirmation";
import type { StandaloneRequirementKind } from "@/types/order";

export type RequirementSaved = (completed: boolean) => void;

export function useRequirementSave({ kind, validate, persist, onClose, onSaved }: {
  kind: StandaloneRequirementKind;
  validate: (complete: boolean) => string;
  persist: (complete: boolean) => string | void | Promise<string | void>;
  onClose: () => void;
  onSaved?: RequirementSaved;
}) {
  const [popup, setPopup] = useState<"confirm" | { message: string } | null>(null);
  const finish = async (complete: boolean) => {
    const result = validate(complete) || persist(complete);
    const error = await result;
    if (error) return error;
    onClose();
    onSaved?.(complete);
  };
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (popup) return;
    const complete = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "continue";
    if (complete) {
      const error = validate(true);
      setPopup(error ? { message: `Please complete all required ${kind} information before continuing. ${error}` } : "confirm");
      return;
    }
    const error = await finish(false);
    if (error) setPopup({ message: error });
  };
  const dialog = popup && <PreparationSaveDialog
    message={popup === "confirm" ? `Have you completed all ${kind} information correctly? Once submitted, this record will be locked and can no longer be edited.` : popup.message}
    confirmLabel="Continue"
    onCancel={() => setPopup(null)}
    onConfirm={popup === "confirm" ? () => { void finish(true).then((error) => { if (error) setPopup({ message: error }); }); } : undefined}
  />;
  return { handleSubmit, dialog };
}
