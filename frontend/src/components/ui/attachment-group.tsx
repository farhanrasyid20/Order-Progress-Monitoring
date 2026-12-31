"use client";

import { useId, useRef, useState } from "react";
import { Icon } from "./icon";

export type AttachmentItem = { id: string; name: string; size: number; mimeType?: string; status?: string };

export function formatAttachmentSize(size: number) {
  return size < 1024 ? `${size} B` : size < 1024 * 1024 ? `${(size / 1024).toFixed(1)} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;
}

export function AttachmentDropzone({ label, hint, multiple = false, disabled = false, buttonLabel = "Select Files", onSelect }: {
  label: string; hint?: string; multiple?: boolean; disabled?: boolean; buttonLabel?: string; onSelect: (files: File[]) => void;
}) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  return <div className="modal-field attachment-group">
    <span>{label}</span>
    <div className={`attachment-dropzone project-file-picker${dragging ? " is-dragging" : ""}${disabled ? " is-disabled" : ""}`}
      onDragOver={(event) => { event.preventDefault(); if (!disabled) setDragging(true); }}
      onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setDragging(false); }}
      onDrop={(event) => { event.preventDefault(); setDragging(false); if (!disabled) onSelect(Array.from(event.dataTransfer.files).slice(0, multiple ? undefined : 1)); }}>
      <input ref={input} id={id} type="file" multiple={multiple} disabled={disabled}
        onChange={(event) => { onSelect(Array.from(event.target.files ?? [])); event.target.value = ""; }} />
      <button type="button" className="project-file-button" disabled={disabled} onClick={() => input.current?.click()}>
        <Icon name="file" size={15} />{buttonLabel}
      </button>
      <span className="project-file-name">Drag and drop {multiple ? "files" : "a file"} here</span>
    </div>
    {hint ? <small className="file-picker-hint">{hint}</small> : null}
  </div>;
}

export function AttachmentRow({ item, disabled = false, onPreview, onDownload, onReplace, onRemove }: {
  item: AttachmentItem; disabled?: boolean; onPreview?: () => void; onDownload?: () => void;
  onReplace?: (file: File) => void; onRemove?: () => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  return <div className="attachment-row">
    <span className="attachment-row-main" title={item.name}><strong>{item.name}</strong><small>{item.name.split(".").pop()?.toUpperCase() || "FILE"} · {formatAttachmentSize(item.size)} · {item.status ?? "Saved"}</small></span>
    <details className="attachment-actions">
      <summary aria-label={`Actions for ${item.name}`}>Actions</summary>
      <div className="attachment-actions-menu">
        {onPreview ? <button type="button" onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); onPreview(); }}>Preview</button> : null}
        {onDownload ? <button type="button" onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); onDownload(); }}>Download</button> : null}
        {onReplace ? <><input ref={input} className="attachment-replace-input" type="file" disabled={disabled} aria-label={`Replace ${item.name}`}
          onChange={(event) => { const file = event.target.files?.[0]; if (file) onReplace(file); event.target.value = ""; }} />
          <button type="button" disabled={disabled} onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); input.current?.click(); }}>Replace</button></> : null}
        {onRemove ? <button type="button" disabled={disabled} onClick={(event) => { event.currentTarget.closest("details")?.removeAttribute("open"); onRemove(); }}>Remove</button> : null}
      </div>
    </details>
  </div>;
}
