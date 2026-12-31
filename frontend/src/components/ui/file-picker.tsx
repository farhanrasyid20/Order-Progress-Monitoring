"use client";

import { AttachmentDropzone, AttachmentRow } from "./attachment-group";
import { openAttachmentBlob } from "@/lib/api/attachment-preview";

export function FilePicker({ label, hint, file, disabled = false, onChange }: {
  label: string;
  hint?: string;
  file: File | null;
  disabled?: boolean;
  onChange: (file: File | null) => void;
}) {
  return <div className="attachment-group">
    <AttachmentDropzone label={label} hint={hint} disabled={disabled} onSelect={(files) => onChange(files[0] ?? null)} />
    {file ? <AttachmentRow item={{ id: file.name, name: file.name, size: file.size, mimeType: file.type, status: "Ready to upload" }}
      disabled={disabled} onPreview={() => { void openAttachmentBlob(file, file.name).catch(() => {}); }}
      onReplace={(next) => onChange(next)} onRemove={() => onChange(null)} /> : null}
  </div>;
}
