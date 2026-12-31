"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useWorkflowOrders } from "@/context/workflow-provider";
import { activeOffsetTooling, canAddLegacyOffsetTooling, canContinueOffsetPreparation, offsetPreparationSnapshot, offsetToolingEditAccess, offsetToolingGrammageOptions as grammageOptions, offsetToolingMachineOptions as machineOptions, offsetToolingPriorityOptions as priorityOptions, validateOffsetToolingValues } from "@/lib/workflow/workspace/offset/offset-readiness";
import { defaultOffsetPreparationStatus, isToolingStatus, toolingStatusOptions, toolingFormStatus } from "@/lib/workflow/workspace/offset/offset-preparation-status";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import type { ManualOffsetToolingValues, OffsetPreparationSaveAction, ToolingPreparationStatus, OffsetToolingDraft, OffsetToolingMachine, OffsetToolingPriority, OffsetToolingValues, Order } from "@/types/order";

const emptyValues = (): OffsetToolingValues => ({ mcNo: "", status: defaultOffsetPreparationStatus, grammage: "", priority: "", machine: "", orderDate: "", expectedDate: "", receivedDate: "", supplier: "", invoiceNumber: "", price: "", remark: "" });
type ToolingFormValues = Omit<OffsetToolingValues, "status"> & { status: ToolingPreparationStatus | "" };

export function ToolingStatusField({ value, disabled, onChange }: { value: ToolingFormValues["status"]; disabled?: boolean; onChange: (status: ToolingPreparationStatus) => void }) {
  return <label className="modal-field"><span>Status</span><select value={value} disabled={disabled} onChange={(event) => {
    if (isToolingStatus(event.target.value)) onChange(event.target.value);
  }}>{!value && <option value="" disabled>Select Status</option>}{toolingStatusOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>;
}

const toolingDates = [["orderDate", "Order Date"], ["expectedDate", "Expected Date"]] as const;
type ToolingDates = Pick<OffsetToolingValues, (typeof toolingDates)[number][0]>;

export function ToolingDateFields({ values, saved, required, disabled, onChange }: {
  values: ToolingDates;
  saved?: ToolingDates;
  required?: boolean;
  disabled?: boolean;
  onChange: (key: keyof ToolingDates, value: string) => void;
}) {
  return toolingDates.map(([key, label]) => (
    <label className="modal-field" key={key}>
      <span>{label}{required && <b className="project-form-required"> *</b>}</span>
      <input type="date" value={values[key] ?? ""} required={required} readOnly={Boolean(saved?.[key])} disabled={disabled}
        onChange={(event) => onChange(key, event.target.value)} />
    </label>
  ));
}

function ModalFrame({ title, copy, children, onClose, wide = true }: { title: string; copy: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const titleId = useId();
  useEffect(() => { const close = (event: KeyboardEvent) => event.key === "Escape" && onClose(); window.addEventListener("keydown", close); return () => window.removeEventListener("keydown", close); }, [onClose]);
  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => event.target === event.currentTarget && onClose()}><section className={`modal-dialog${wide ? " modal-dialog-wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby={titleId}><header className="modal-header"><div><h2 id={titleId}>{title}</h2><p>{copy}</p></div><button type="button" className="modal-close" aria-label={`Close ${title}`} onClick={onClose} autoFocus><Icon name="close" size={18} /></button></header>{children}</section></div>;
}

type ManualMetadata = Omit<ManualOffsetToolingValues, keyof OffsetToolingValues>;
function ToolingFields({ values, savedDates, onChange, project, manual, metadata, onMetadataChange, showPriority = false }: { values: ToolingFormValues; savedDates?: ToolingDates; onChange: <K extends keyof OffsetToolingValues>(key: K, value: OffsetToolingValues[K]) => void; project?: Order; manual?: boolean; metadata?: ManualMetadata; onMetadataChange?: (key: keyof ManualMetadata, value: string) => void; showPriority?: boolean }) {
  const projectValue = (key: keyof ManualMetadata) => !project ? metadata?.[key] ?? "" : key === "customer" ? project.mainData.custName || project.customer : key === "description" ? project.mainData.component || project.product : key === "material" ? project.mainData.boardQua || project.material : key === "imposition" ? project.mainData.imposition ?? "" : project.pic === "-" ? "" : project.pic;
  const metaField = (key: keyof ManualMetadata, label: string) => <label className="modal-field"><span>{label}</span><input value={projectValue(key)} disabled={!manual} onChange={(event) => onMetadataChange?.(key, event.target.value)} /></label>;
  return <div className="modal-form-grid">
    <label className="modal-field"><span>MC No. / Code</span><input value={values.mcNo} onChange={(event) => onChange("mcNo", event.target.value)} /></label>
    {metaField("customer", "Customer")}{metaField("description", "Description")}{metaField("material", "Material")}{metaField("imposition", "Imposition / UP")}
    <label className="modal-field"><span>Gramatur</span>{!savedDates && !manual ? <input value={project?.mainData.grammage ?? ""} readOnly /> : <select value={values.grammage} onChange={(event) => onChange("grammage", event.target.value)}><option value="">Select grammage...</option>{grammageOptions.map((option) => <option key={option}>{option}</option>)}</select>}</label>
    {showPriority ? <label className="modal-field"><span>Priority</span><select value={values.priority} onChange={(event) => onChange("priority", event.target.value as OffsetToolingPriority | "")}><option value="">Select priority...</option>{priorityOptions.map((option) => <option key={option}>{option}</option>)}</select></label> : null}{metaField("pic", "Order By / PIC")}
    <label className="modal-field"><span>Machine</span><select value={values.machine} onChange={(event) => onChange("machine", event.target.value as OffsetToolingMachine | "")}><option value="">Select machine...</option>{machineOptions.map((option) => <option key={option}>{option}</option>)}</select></label>
    <ToolingStatusField value={values.status} onChange={(status) => { onChange("status", status); if (status === "ready") { onChange("orderDate", ""); onChange("expectedDate", ""); onChange("receivedDate", ""); } else if (values.status === "ready" && savedDates) { onChange("orderDate", savedDates.orderDate); onChange("expectedDate", savedDates.expectedDate); } }} />
    <ToolingDateFields values={values} saved={savedDates} required={!savedDates && values.status !== "ready"} disabled={values.status === "ready"} onChange={onChange} />
    <label className="modal-field"><span>Received Date</span><input type="date" value={values.receivedDate} disabled={values.status === "ready"} onChange={(event) => onChange("receivedDate", event.target.value)} /></label>
    <label className="modal-field"><span>Supplier / Vendor</span><input value={values.supplier} onChange={(event) => onChange("supplier", event.target.value)} /></label><label className="modal-field"><span>Invoice Number</span><input value={values.invoiceNumber} onChange={(event) => onChange("invoiceNumber", event.target.value)} /></label><label className="modal-field"><span>Price</span><input value={values.price} onChange={(event) => onChange("price", event.target.value)} /></label>
    <label className="modal-field modal-field-full"><span>Remark</span><textarea value={values.remark} onChange={(event) => onChange("remark", event.target.value)} rows={3} /></label>
  </div>;
}

export function OffsetToolingAddModal({ onClose }: { onClose: () => void }) {
  const { orders, createOffsetTooling } = useWorkflowOrders();
  const [projectId, setProjectId] = useState("");
  const [values, setValues] = useState(emptyValues);
  const [saveError, setSaveError] = useState("");
  const eligible = orders.filter(canAddLegacyOffsetTooling);
  const project = eligible.find((order) => order.id === projectId);
  const update = <K extends keyof OffsetToolingValues>(key: K, value: OffsetToolingValues[K]) => setValues((current) => ({ ...current, [key]: value }));
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const error = project ? validateOffsetToolingValues(values, "add") || createOffsetTooling(project.id, values)
      : projectId ? "This project is no longer eligible for initial Tooling / Plate setup. Reload the page before saving."
      : "Select an active Offset project.";
    if (error) setSaveError(error);
    else onClose();
  };
  return <ModalFrame title="Add Tooling" copy="Create tooling for one active Offset project." onClose={onClose}>
    <form className="modal-form" onSubmit={save} noValidate>
      <div className="modal-form-grid"><label className="modal-field modal-field-full"><span>Select Active Project</span><select value={projectId} onChange={(event) => { const id = event.target.value; const selected = eligible.find((order) => order.id === id); setProjectId(id); setValues((current) => ({ ...current, mcNo: selected?.mainData.mcNo || selected?.no || "", grammage: selected?.mainData.grammage || "" })); }} required><option value="">Select Offset project...</option>{eligible.map((order) => <option key={order.id} value={order.id}>{order.no} - {order.customer} - {order.product}</option>)}</select></label></div>
      <ToolingFields values={values} onChange={update} project={project} />
      <footer className="modal-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" icon="save">Save Tooling</Button></footer>
    </form>
    {saveError && <OffsetToolingErrorDialog message={saveError} onClose={() => setSaveError("")} />}
  </ModalFrame>;
}

/** Reuses the existing wide Add Tooling shell for a Prepress-only draft. */
export function OffsetToolingDraftModal({ order, mode, draftValues, onSaveDraft, onClose }: { order: Order; mode: "add" | "edit"; draftValues?: OffsetToolingDraft; onSaveDraft: (values: OffsetToolingValues) => string | Promise<string>; onClose: () => void }) {
  const [values, setValues] = useState<ToolingFormValues>(() => ({
    ...emptyValues(), mcNo: order.mainData.mcNo || order.no, grammage: order.mainData.grammage || "", ...draftValues,
    status: toolingFormStatus(draftValues?.status),
  }));
  const update = <K extends keyof OffsetToolingValues>(key: K, value: OffsetToolingValues[K]) => setValues((current) => ({ ...current, [key]: value }));
  const [saveError, setSaveError] = useState("");
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const error = validateOffsetToolingValues(values, mode === "edit" ? "draft" : "add", draftValues);
    if (error || !values.status) setSaveError(error || "Select a Tooling Status.");
    else {
      const result = onSaveDraft({ ...values, status: values.status });
      if (result instanceof Promise) void result.then(setSaveError);
      else setSaveError(result);
    }
  };

  return <ModalFrame title={mode === "edit" ? "Edit Tooling" : "Add Tooling"} copy={`Save a Tooling draft for ${order.no}. It will not create an order until Update Preparation.`} onClose={onClose}>
    <form className="modal-form" onSubmit={save} noValidate>
      <ToolingFields values={values} savedDates={draftValues} onChange={update} project={order} showPriority={mode === "edit"} />
      <footer className="modal-actions"><Button type="button" variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" icon="save">{mode === "edit" ? "Update" : "Save Tooling Draft"}</Button></footer>
    </form>
    {saveError && <OffsetToolingErrorDialog message={saveError} onClose={() => setSaveError("")} />}
  </ModalFrame>;
}

const incompleteToolingMessage = "Please complete all required tooling information before continuing.";

function ToolingContinueDialog({ title, message, reason, onDismiss, onContinue, onSaved, dismissOnBackdrop = false }: {
  title?: string;
  message: string;
  reason?: string;
  onDismiss: () => void;
  onContinue?: () => string | Promise<string>;
  onSaved?: () => void;
  dismissOnBackdrop?: boolean;
}) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [error, setError] = useState("");
  const confirming = Boolean(onContinue);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (element.open) element.close();
    element.showModal();
    return () => { if (element.open) element.close(); };
  }, []);

  function dismiss() {
    dialog.current?.close();
    onDismiss();
  }

  function confirm() {
    if (!dialog.current?.open || !onContinue) return;
    const result = onContinue();
    const finish = (saveError: string) => {
      if (saveError) { setError(saveError); return; }
      dismiss(); onSaved?.();
    };
    if (result instanceof Promise) void result.then(finish);
    else finish(result);
  }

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
    <header className="modal-header"><h2 id={titleId}>{title ?? (confirming ? "Confirm submission" : "Tooling / Plate")}</h2></header>
    <div className="modal-form">
      <p id={`${titleId}-message`}>{message}</p>
      {reason && <p>{reason}</p>}
      {confirming && <p>Once submitted, this record will be locked and can no longer be edited.</p>}
      {error && <p className="project-save-error" role="alert">{error}</p>}
      <footer className="modal-actions">
        <Button type="button" variant={confirming ? "secondary" : "primary"} autoFocus onClick={dismiss}>{confirming ? "Cancel" : "OK"}</Button>
        {confirming && <Button type="button" onClick={confirm}>Continue</Button>}
      </footer>
    </div>
  </dialog>;
}

export function OffsetToolingErrorDialog({ message, onClose }: { message: string; onClose: () => void }) {
  return <ToolingContinueDialog message={message} onDismiss={onClose} />;
}

export function OffsetPreparationLockedDialog({ reason, onClose }: { reason: string; onClose: () => void }) {
  return <ToolingContinueDialog dismissOnBackdrop title="Record Locked" message={reason} onDismiss={onClose} />;
}

/** Updates only an existing project-owned Offset tooling order. */
export function OffsetToolingEditModal({ order, onClose, onSaved }: { order: Order; onClose: () => void; onSaved?: (action: OffsetPreparationSaveAction) => void }) {
  const { orders, saveOffsetTooling } = useWorkflowOrders();
  const currentOrder = orders.find((item) => item.id === order.id) ?? order;
  const [snapshot] = useState(() => offsetPreparationSnapshot(order, "tooling"));
  const [popup, setPopup] = useState<{ message: string; reason?: string; confirm?: boolean } | null>(null);
  const access = offsetToolingEditAccess(currentOrder);
  const canEdit = access.kind === "edit";
  const record = activeOffsetTooling(order);
  const [values, setValues] = useState<ToolingFormValues>(() => record
    ? { mcNo: record.mcNo ?? "", status: toolingFormStatus(record.status), grammage: record.grammage ?? "", priority: record.priority ?? "", machine: record.machine ?? "", orderDate: record.orderDate ?? "", expectedDate: record.expectedDate ?? "", receivedDate: record.receivedDate ?? "", supplier: record.supplier ?? "", invoiceNumber: record.invoiceNumber ?? "", price: record.price ?? "", remark: record.remark ?? "" }
    : { ...emptyValues(), mcNo: order.no, grammage: order.mainData.grammage || "" });
  const completeStatus = values.status === "received";
  const continueError = () => validateOffsetToolingValues(values, "continue", record);
  const update = <K extends keyof OffsetToolingValues>(key: K, value: OffsetToolingValues[K]) => setValues((current) => ({ ...current, [key]: value }));

  const persist = (action: OffsetPreparationSaveAction) => {
    const validationError = validateOffsetToolingValues(values, action, record);
    if (validationError || !values.status) return validationError || "Select a Tooling Status.";
    return saveOffsetTooling(order.id, { ...values, status: values.status }, action, snapshot);
  };

  const finishSave = (action: OffsetPreparationSaveAction) => {
    onClose();
    onSaved?.(action);
  };

  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (popup) return;
    if (access.kind === "locked") {
      setPopup({ message: access.reason });
      return;
    }
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "continue" ? "continue" : "draft";
    if (action === "continue") {
      const error = continueError();
      if (error) setPopup({ message: incompleteToolingMessage, reason: error });
      else if (!canContinueOffsetPreparation(currentOrder, "tooling")) {
        setPopup({ message: "This Tooling / Plate record has no submitted preparation branch. Use Save Draft to save changes." });
      } else setPopup({ message: "Have you completed all tooling information correctly?", confirm: true });
      return;
    }
    const result = persist("draft");
    const finish = (error: string) => { if (error) setPopup({ message: error }); else finishSave("draft"); };
    if (result instanceof Promise) void result.then(finish);
    else finish(result);
  };
  const revising = order.qcRevisionTarget === "offset-plate" || Boolean(order.qcRevisionTargets?.includes("offset-plate"));
  const specificationSelect = <K extends "grammage" | "priority" | "machine">(label: string, key: K, options: readonly string[]) => <label className="modal-field"><span>{label}</span><select value={values[key]} disabled={!canEdit || (!revising && Boolean(record?.[key]?.trim()))} onChange={(event) => update(key, event.target.value as OffsetToolingValues[K])}><option value="">Select {label.toLowerCase()}...</option>{values[key].trim() && !options.includes(values[key]) && <option value={values[key]}>{values[key]}</option>}{options.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>;
  const readOnlyField = (label: string, value: string) => <label className="modal-field"><span>{label}</span><input value={value} disabled /></label>;

  return <ModalFrame title="Update Tooling" copy={`Update the saved tooling order for ${order.no}.`} onClose={onClose} wide={false}>
    <form className="modal-form" onSubmit={save} noValidate>
      <div className="modal-form-grid">
        <label className="modal-field"><span>MC No. / Code</span><input value={values.mcNo} disabled={!canEdit || (!revising && Boolean(record?.mcNo?.trim()))} onChange={(event) => update("mcNo", event.target.value)} /></label>
        {readOnlyField("Customer", order.mainData.custName || order.customer)}
        {readOnlyField("Description", order.mainData.component || order.product)}
        {readOnlyField("Material", order.mainData.boardQua || order.material)}
        {readOnlyField("Imposition / UP", order.mainData.imposition ?? "")}
        {specificationSelect("Gramatur", "grammage", grammageOptions)}
        {specificationSelect("Priority", "priority", priorityOptions)}
        {readOnlyField("Order By / PIC", order.pic === "-" ? "" : order.pic)}
        {specificationSelect("Machine", "machine", machineOptions)}
        <ToolingDateFields values={values} saved={revising ? undefined : record} disabled={!canEdit || values.status === "ready"} onChange={update} />
        <ToolingStatusField value={values.status} disabled={!canEdit} onChange={(status) => { update("status", status); if (status === "ready") { update("orderDate", ""); update("expectedDate", ""); update("receivedDate", ""); } else if (values.status === "ready" && record && !revising) { update("orderDate", record.orderDate); update("expectedDate", record.expectedDate); update("receivedDate", record.receivedDate); } }} />
        <label className="modal-field"><span>Received Date {completeStatus ? "*" : ""}</span><input type="date" value={values.receivedDate} disabled={!canEdit || values.status === "ready"} onChange={(event) => update("receivedDate", event.target.value)} /></label>
        <label className="modal-field"><span>Supplier / Vendor {completeStatus ? "*" : ""}</span><input value={values.supplier} disabled={!canEdit} onChange={(event) => update("supplier", event.target.value)} placeholder="Enter supplier or vendor name" /></label>
        <label className="modal-field"><span>Invoice Number {completeStatus ? "*" : ""}</span><input value={values.invoiceNumber} disabled={!canEdit} onChange={(event) => update("invoiceNumber", event.target.value)} placeholder="Enter invoice number" /></label>
        <label className="modal-field"><span>Price {completeStatus ? "*" : ""}</span><input value={values.price} disabled={!canEdit} onChange={(event) => update("price", event.target.value)} placeholder="Amount in IDR" /></label>
        <label className="modal-field modal-field-full"><span>Remark</span><textarea value={values.remark} disabled={!canEdit} onChange={(event) => update("remark", event.target.value)} placeholder="Enter receiving notes, damage details, or reorder instructions" rows={3} /></label>
      </div>
      <footer className="modal-actions">
        <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
        <Button type="submit" value="draft" variant="secondary" icon="save">Save Draft</Button>
        <Button type="submit" value="continue" icon="arrow">Save &amp; Continue</Button>
      </footer>
    </form>
    {popup && <ToolingContinueDialog message={popup.message} reason={popup.reason} onDismiss={() => setPopup(null)}
      onContinue={popup.confirm ? () => persist("continue") : undefined} onSaved={() => finishSave("continue")} />}
  </ModalFrame>;
}
