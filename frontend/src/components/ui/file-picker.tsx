"use client";

import { useId } from "react";
import { Icon } from "./icon";

export function FilePicker({ label, hint, file, disabled = false, onChange }: {
  label: string;
  hint?: string;
  file: File | null;
  disabled?: boolean;
  onChange: (file: File | null) => void;
}) {
  const inputId = useId();
  const hintId = `${inputId}-hint`;
  return <label className="modal-field" htmlFor={inputId}>
    <span>{label}</span>
    <span className={`project-file-picker${disabled ? " is-disabled" : ""}`}>
      <input id={inputId} type="file" disabled={disabled} aria-describedby={hint ? hintId : undefined}
        onChange={(event) => onChange(event.target.files?.[0] ?? null)} />
      <span className="project-file-button" aria-hidden="true"><Icon name="file" size={15} />Select file</span>
      <span className={`project-file-name${file ? " is-selected" : ""}`} title={file?.name} aria-hidden="true">
        {file?.name ?? "No file selected"}
      </span>
    </span>
    {hint ? <small className="file-picker-hint" id={hintId}>{hint}</small> : null}
  </label>;
}
