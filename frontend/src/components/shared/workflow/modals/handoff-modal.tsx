"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { useModalFocus } from "@/hooks/use-modal-focus";
import { useWorkflowOrders } from "../../../../context/workflow-provider";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { Order } from "@/types/order";
import type { WorkflowStage } from "@/types/order";
import { qcRevisionTargets } from "@/lib/workflow/finish-closing/qc-check/qc-revision";

export type HandoffModalProps = {
  order: Order;
  onClose: () => void;
  title: string;
  copy: string;
  nextLabel: string;
  referenceLabel: string;
  referencePrefix: string;
  language?: "id" | "en";
};

/** Reusable completion form for shared QC and closing work queues. */
export function HandoffModal({
  order,
  onClose,
  title,
  copy,
  nextLabel,
  referenceLabel,
  referencePrefix,
  language = "id",
}: HandoffModalProps) {
  const titleId = useId();
  useModalFocus(`${titleId}-dialog`);
  const { advanceOrder, returnQcRevision } = useWorkflowOrders();
  const [pic] = useState(order.pic === "-" ? "" : order.pic);
  const [reference] = useState(`${order.no}-${referencePrefix}`);
  const [notes, setNotes] = useState("");
  const [decision, setDecision] = useState("continue");
  const [revisionTargets, setRevisionTargets] = useState<WorkflowStage[]>([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (order.stage === "quality-control" && decision === "revision") {
      if (!revisionTargets.length) { setError("Please select at least one revision destination."); return; }
      const result = await returnQcRevision(order.id, revisionTargets, notes, order.updatedAt);
      if (result) { setError(result); return; }
      onClose();
      return;
    }
    const result = await advanceOrder(order.id, {
      pic,
      description: `${title}: ${reference}${notes.trim() ? ` - ${notes.trim()}` : ""}`,
    });
    if (result) { setError(result); return; }
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section id={`${titleId}-dialog`} tabIndex={-1} className="modal-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <header className="modal-header">
          <div>
            <h2 id={titleId}>{title}</h2>
            <p>{copy}</p>
          </div>
          <button
            type="button"
            className="modal-close"
            aria-label={language === "en" ? `Close ${title} form` : `Tutup formulir ${title}`}
            onClick={onClose}
            autoFocus
          >
            <Icon name="close" size={18} />
          </button>
        </header>

        <form className="modal-form" onSubmit={handleSubmit}>
          <div className="modal-form-grid">
            {order.stage === "quality-control" ? <>
              <label className="modal-field"><span>QC Decision</span><select value={decision} onChange={(event) => { setDecision(event.target.value); setError(""); }}><option value="continue">Continue to FA Report</option><option value="revision">Revision</option></select></label>
              {decision === "revision" ? <fieldset className="modal-field modal-field-full qc-revision-destinations"><legend>Revision Destinations *</legend><p>Select all processes that need revision.</p>{qcRevisionTargets(order).map((item) => <label key={item.stage}><input type="checkbox" checked={revisionTargets.includes(item.stage)} onChange={(event) => { setRevisionTargets((current) => event.target.checked ? [...current, item.stage] : current.filter((stage) => stage !== item.stage)); setError(""); }} /> <span>{item.label}</span></label>)}</fieldset> : null}
              {decision === "revision" && !qcRevisionTargets(order).length ? <p className="project-form-error" role="alert">Earlier preparation data for this project is incomplete. Revision cannot be routed automatically.</p> : null}
            </> : null}
            <label className="modal-field">
              <span>PIC</span>
              <input value={pic} disabled />
            </label>
            <label className="modal-field">
              <span>{referenceLabel}</span>
              <input value={reference} disabled />
            </label>
            <label className="modal-field modal-field-full">
              <span>{language === "en" ? "Notes" : "Catatan"}</span>
              <textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder={language === "en" ? "Enter inspection results or handoff notes" : "Masukkan hasil pemeriksaan atau catatan handoff"}
                rows={4}
              />
            </label>
          </div>
          {error ? <p className="project-form-error" role="alert">{error}</p> : null}
          <footer className="modal-actions">
            <Button type="button" variant="secondary" onClick={onClose}>
              {language === "en" ? "Cancel" : "Batal"}
            </Button>
            <Button type="submit" icon="arrow">
              {decision === "revision" && order.stage === "quality-control" ? "Send for Revision" : <>{language === "en" ? "Save & Continue to" : "Simpan & Lanjut ke"} {nextLabel}</>}
            </Button>
          </footer>
        </form>
      </section>
    </div>
  );
}
