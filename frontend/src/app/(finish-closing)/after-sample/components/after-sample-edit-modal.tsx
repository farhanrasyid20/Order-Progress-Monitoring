"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { useModalFocus } from "@/hooks/use-modal-focus";
import { useWorkflowOrders } from "@/context/workflow-provider";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { Order, WorkflowStage } from "@/types/order";
import { qcRevisionTargets } from "@/lib/workflow/finish-closing/qc-check/qc-revision";
import { readSampleAttachment } from "@/lib/storage/sample-attachment";
import { SampleAttachmentLink } from "@/components/shared/workflow/details/sample-attachment-details";
import { FilePicker } from "@/components/ui/file-picker";

export type AfterSampleEditModalProps = {
  order: Order;
  onClose: () => void;
};

/** Feature-owned decision form for a project with a completed sample. */
export function AfterSampleEditModal({
  order,
  onClose,
}: AfterSampleEditModalProps) {
  const titleId = useId();
  useModalFocus(`${titleId}-dialog`);
  const { completeSampleDecision, returnSampleRevision, currentUserRole } = useWorkflowOrders();
  const [pic] = useState(order.pic);
  const [decision, setDecision] = useState("Sample Approve / Continue to Production");
  const [notes, setNotes] = useState("");
  const [revisionTargets, setRevisionTargets] = useState<WorkflowStage[]>([]);
  const [error, setError] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const canUpload = currentUserRole === "design" || currentUserRole === "superadmin";

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose, saving]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;
    if (decision === "Revision" && !revisionTargets.length) { setError("Please select at least one revision destination."); return; }
    setSaving(true);
    try {
      const attachment = file ? await readSampleAttachment(file) : undefined;
      const result = await (decision === "Revision"
        ? returnSampleRevision(order.id, revisionTargets, notes, order.updatedAt, attachment)
        : completeSampleDecision(order.id, decision === "Sample Approve / Continue to Production" ? "approve" : "cancel", pic, notes, attachment, order.updatedAt));
      if (result) setError(result); else onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The selected file could not be read.");
    } finally { setSaving(false); }
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (!saving && event.target === event.currentTarget) onClose();
      }}
    >
      <section
        id={`${titleId}-dialog`}
        tabIndex={-1}
        className="modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="modal-header">
          <div>
            <h2 id={titleId}>After Sample / Decision</h2>
            <p>Choose the next step for sample {order.no}. Approved samples are marked Completed and moved to History &amp; Archive.</p>
          </div>
          <button
            type="button"
            className="modal-close"
            aria-label="Close sample decision form"
            onClick={onClose}
            disabled={saving}
            autoFocus
          >
            <Icon name="close" size={18} />
          </button>
        </header>

        <form className="modal-form" onSubmit={handleSubmit}>
          <div className="modal-form-grid">
            <label className="modal-field">
              <span>PIC</span>
              <input value={pic} disabled />
            </label>
            <label className="modal-field">
              <span>Decision</span>
              <select value={decision} onChange={(event) => setDecision(event.target.value)}>
                <option>Sample Approve / Continue to Production</option>
                <option>Revision</option>
                <option>Cancel</option>
              </select>
            </label>
            {decision === "Revision" ? <fieldset className="modal-field modal-field-full qc-revision-destinations">
              <legend>Revision Destinations *</legend>
              <p>Select all processes that need revision.</p>
              {qcRevisionTargets(order).map((item) => <label key={item.stage}>
                <input type="checkbox" checked={revisionTargets.includes(item.stage)} onChange={(event) => {
                  const checked = event.target.checked;
                  setRevisionTargets((current) => checked ? [...current, item.stage] : current.filter((stage) => stage !== item.stage));
                  setError("");
                }} /> <span>{item.label}</span>
              </label>)}
              {!qcRevisionTargets(order).length ? <p className="project-form-error" role="alert">Earlier preparation data for this project is incomplete. Revision cannot be routed automatically.</p> : null}
            </fieldset> : null}
            <div className="modal-field-full">
              {order.sampleAttachment ? <div className="modal-field"><span>Sample Decision File</span><SampleAttachmentLink attachment={order.sampleAttachment} /></div>
                : canUpload ? <FilePicker label="Sample Decision File" hint="Optional · one file · maximum 1 MB" file={file} disabled={saving}
                  onChange={(selected) => { setFile(selected); setError(""); }} />
                  : <div className="modal-field"><span>Sample Decision File</span><span>No file uploaded. Only Design and Superadmin can upload.</span></div>}
            </div>
            <label className="modal-field modal-field-full">
              <span>Notes</span>
              <textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Enter the reason for approval, revision, or cancellation"
                rows={3}
              />
            </label>
          </div>
          {error ? <p className="project-form-error" role="alert">{error}</p> : null}
          <footer className="modal-actions">
            <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
              Back
            </Button>
            <Button type="submit" icon="check" disabled={saving}>
              {saving ? "Saving..." : "Save Decision"}
            </Button>
          </footer>
        </form>
      </section>
    </div>
  );
}
