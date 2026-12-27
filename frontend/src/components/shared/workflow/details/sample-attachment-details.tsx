"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { FilePicker } from "@/components/ui/file-picker";
import { formatRecordedAt } from "@/lib/utils/detail-date";
import { readSampleAttachment } from "@/lib/storage/sample-attachment";
import type { Order, SampleAttachment, SampleAttachmentInput } from "@/types/order";

export function SampleAttachmentLink({ attachment }: { attachment: SampleAttachment }) {
  return <a className="drawing-link" href={`data:application/octet-stream;base64,${attachment.base64}`} download={attachment.name}>{attachment.name}</a>;
}

export function SampleAttachmentDetails({ order, onAttach }: {
  order: Order;
  onAttach?: (attachment: SampleAttachmentInput, expectedUpdatedAt: string) => string;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const attachment = order.sampleAttachment;
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!file || !onAttach || saving) return;
    setSaving(true);
    try {
      const input = await readSampleAttachment(file);
      const result = onAttach(input, order.updatedAt);
      if (result) setError(result); else { setFile(null); setError(""); }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The selected file could not be read.");
    } finally { setSaving(false); }
  };
  return <section className="requirement-detail-section" aria-label="Sample decision file">
    <h3>Sample Decision File</h3>
    {attachment ? <dl className="incoming-detail-grid">
      <div><dt>File</dt><dd><SampleAttachmentLink attachment={attachment} /></dd></div>
      <div><dt>Uploaded By</dt><dd>{attachment.uploadedBy}</dd></div>
      <div><dt>Uploaded At</dt><dd>{formatRecordedAt(attachment.uploadedAt)}</dd></div>
    </dl> : onAttach ? <form onSubmit={save} className="sample-attachment-form">
      <FilePicker label="Upload File" hint="Optional · one file · maximum 1 MB" file={file} disabled={saving}
        onChange={(selected) => { setFile(selected); setError(""); }} />
      {error ? <p className="project-form-error" role="alert">{error}</p> : null}
      <Button type="submit" disabled={!file || saving}>{saving ? "Saving..." : "Save File"}</Button>
    </form> : <div className="material-details-empty" role="status"><p>No sample file has been uploaded.</p></div>}
  </section>;
}
