"use client";

import { useEffect, useId, useState } from "react";
import { useWorkflowOrders } from "@/context/workflow-provider";
import { canEditOffsetVarnish, offsetVarnishSnapshot, validateOffsetVarnishValues } from "@/lib/workflow/workspace/offset/offset-preparation";
import { isOffsetPreparationStatus, offsetPreparationStatusOptions, preparationOrderFormStatus } from "@/lib/workflow/workspace/offset/offset-preparation-status";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useOffsetPreparationSave } from "./offset-continue-confirmation";
import type { OffsetPreparationSaveAction, OffsetVarnishValues, Order } from "@/types/order";

const valueOrDash = (value: string | undefined) => value?.trim() || "-";

/** The Varnish queue edits only its branch-owned monitoring values. */
export function OffsetVarnishModal({ order, onClose, onSaved }: { order: Order; onClose: () => void; onSaved?: (action: OffsetPreparationSaveAction) => void }) {
  const titleId = useId();
  const { orders, saveOffsetVarnish } = useWorkflowOrders();
  const [snapshot] = useState(() => offsetVarnishSnapshot(order));
  const [status, setStatus] = useState<OffsetVarnishValues["status"]>(() => preparationOrderFormStatus(order.offsetVarnish?.status));
  const [remark, setRemark] = useState(order.offsetVarnish?.remark ?? "");
  const currentOrder = orders.find((item) => item.id === order.id);
  const canEdit = Boolean(currentOrder && canEditOffsetVarnish(currentOrder));

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  const { handleSubmit, dialog } = useOffsetPreparationSave({
    canEdit,
    validate: (action) => validateOffsetVarnishValues({ status, remark }, action),
    persist: (action) => saveOffsetVarnish(order.id, { status, remark }, action, snapshot),
    onClose,
    onSaved,
  });

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="modal-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="modal-header"><div><h2 id={titleId}>Edit Block / Spot Varnish</h2><p>Update Varnish monitoring for {order.no}.</p></div><button type="button" className="modal-close" aria-label="Close Block / Spot Varnish form" onClick={onClose} autoFocus><Icon name="close" size={18} /></button></header>
      <form className="modal-form" onSubmit={handleSubmit} noValidate>
        <div className="project-form-section-heading"><h3>Project Information</h3></div>
        <div className="modal-form-grid">
          <label className="modal-field"><span>Sample Number</span><input value={valueOrDash(order.no)} disabled /></label>
          <label className="modal-field"><span>MC No. / Code</span><input value={valueOrDash(order.mainData.mcNo)} disabled /></label>
          <label className="modal-field"><span>Customer</span><input value={valueOrDash(order.customer)} disabled /></label>
          <label className="modal-field"><span>Description / Component</span><input value={valueOrDash(order.mainData.component ?? order.product)} disabled /></label>
          <label className="modal-field"><span>PIC</span><input value={valueOrDash(order.pic)} disabled /></label>
          <label className="modal-field"><span>Target Completion Date</span><input value={valueOrDash(order.deadline)} disabled /></label>
        </div>
        <div className="modal-form-grid">
          <label className="modal-field"><span>Varnish Type</span><input value={valueOrDash(order.mainData.varnish)} disabled /></label>
          <label className="modal-field"><span>Lamination</span><input value={valueOrDash(order.mainData.lamination)} disabled /></label>
          <label className="modal-field"><span>Coating Side</span><input value={valueOrDash(order.mainData.coatingSide)} disabled /></label>
          <label className="modal-field"><span>Varnish Status <b className="project-form-required">*</b></span><select value={status} disabled={!canEdit} onChange={(event) => { if (isOffsetPreparationStatus(event.target.value)) setStatus(event.target.value); }}>{!status ? <option value="" disabled>Select Status</option> : null}{offsetPreparationStatusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
          <label className="modal-field modal-field-full"><span>Remark</span><textarea value={remark} disabled={!canEdit} onChange={(event) => { setRemark(event.target.value); }} placeholder="Enter varnish monitoring notes" rows={3} /></label>
        </div>

        <footer className="modal-actions">
          <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="secondary" icon="save" value="draft">Save Draft</Button>
          <Button type="submit" icon="arrow" value="continue">Save &amp; Continue</Button>
        </footer>
      </form>
    {dialog}
    </section>
  </div>;
}
