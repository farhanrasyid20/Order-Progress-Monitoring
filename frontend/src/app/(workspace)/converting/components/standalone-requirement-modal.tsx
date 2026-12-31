"use client";

import { useEffect, useId, useState } from "react";
import { toolingFormStatus, toolingStatusOptions } from "@/lib/workflow/workspace/offset/offset-preparation-status";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { useWorkflowOrders } from "@/context/workflow-provider";
import { canRecordConvertingRequirement, convertingRequirementCanContinue, convertingRequirementSnapshot, validateConvertingRequirement } from "@/lib/workflow/shared/requirement-queue";
import { useRequirementSave, type RequirementSaved } from "./requirement-save";
import type {
  ProjectPriority,
  StandaloneRequirementKind,
  Order,
  RequirementUpdateValues,
} from "@/types/order";

export type StandaloneRequirementModalProps = {
  kind: StandaloneRequirementKind;
  onClose: () => void;
  project?: Order;
  initialRequirement?: RequirementUpdateValues;
  onSaveRequirement?: (values: RequirementUpdateValues) => string | void | Promise<string | void>;
  onSaved?: RequirementSaved;
  /** The detail is already persisted in Incoming Design and can be saved directly. */
  saveImmediately?: boolean;
  /** Incoming Design leaves receipt dates to the Tooling/Rubber order menus. */
  hideReceivedDate?: boolean;
};

const toolingTypes = [
  "Auto Peeling",
  "Nikko",
  "Nikko Peeling",
  "Auto Haido",
  "Jinya",
  "TMZ",
  "Pulp Tray",
  "Rotary",
  "Baosika",
  "Manual",
] as const;

const rubberTypes = [
  "Rubber 7MM",
  "Rubber 4MM",
  "Rubber Dupon 3MM",
  "Rubber Varnish 1.7MM",
  "Stencil",
  "Test Run",
  "MC Check",
] as const;

const priorityOptions: readonly ProjectPriority[] = ["High", "Medium", "Low"];
type RequirementEntryMode = "existing" | "manual";

/**
 * Creates a direct Tooling or Rubber requirement while preserving the normal
 * requirement fields used by the stage-specific update modals.
 */
export function StandaloneRequirementModal({
  kind,
  onClose,
  project,
  initialRequirement,
  onSaveRequirement,
  onSaved,
  saveImmediately = false,
  hideReceivedDate = false,
}: StandaloneRequirementModalProps) {
  const titleId = useId();
  const { orders, createStandaloneRequirementOrder, saveToolingRequirement, saveRubberRequirement } = useWorkflowOrders();
  const [projectId, setProjectId] = useState(project?.id ?? "");
  const [entryMode, setEntryMode] = useState<RequirementEntryMode>("existing");
  const selectedProject = project ?? orders.find((order) => order.id === projectId);
  const usesExistingProject = Boolean(project) || entryMode === "existing";
  const eligibleProjects = orders.filter((order) => canRecordConvertingRequirement(order, kind));
  const [projectSnapshot, setProjectSnapshot] = useState<string>();
  const requirementTypes = kind === "tooling" ? toolingTypes : rubberTypes;
  const kindLabel = kind === "tooling" ? "Tooling" : "Rubber";
  const [customer, setCustomer] = useState("");
  const [product, setProduct] = useState("");
  const [partNo, setPartNo] = useState("");
  const [material, setMaterial] = useState("");
  const [priority, setPriority] = useState<ProjectPriority>("Medium");
  const [requestedBy, setRequestedBy] = useState(initialRequirement?.requestedBy ?? (project?.pic === "-" ? "" : project?.pic ?? ""));
  const [deadline, setDeadline] = useState("");
  const [requirementType, setRequirementType] = useState<string>(initialRequirement?.requirementType ?? requirementTypes[0]);
  const [status, setStatus] = useState(() => toolingFormStatus(initialRequirement?.status));
  const [orderDate, setOrderDate] = useState(initialRequirement?.orderDate ?? "");
  const [expectedDate, setExpectedDate] = useState(initialRequirement?.expectedDate ?? "");
  const [arrivalDate, setArrivalDate] = useState(initialRequirement?.arrivalDate ?? "");
  const [supplier, setSupplier] = useState(initialRequirement?.supplier ?? "");
  const [invoiceNumber, setInvoiceNumber] = useState(initialRequirement?.invoiceNumber ?? "");
  const [price, setPrice] = useState(initialRequirement?.price ?? "");
  const [remark, setRemark] = useState(initialRequirement?.remark ?? "");

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  const requiresIncomingDetailDates = Boolean(onSaveRequirement);
  const requirement = status ? {
    requirementType, status, requestedBy: requestedBy.trim(), supplier,
    orderDate: orderDate || null, expectedDate: expectedDate || null, arrivalDate: arrivalDate || null,
    invoiceNumber, price, remark,
  } : null;
  const { handleSubmit, dialog } = useRequirementSave({
    kind,
    validate: (complete) => {
      if (usesExistingProject && (!selectedProject || (!project && !eligibleProjects.some((order) => order.id === selectedProject.id)))) {
        return `Select an active Order ${kindLabel} project.`;
      }
      if (!usesExistingProject && (!customer.trim() || !product.trim())) return "Customer and Product / Component are required.";
      if (requiresIncomingDetailDates && status !== "ready" && (!orderDate || !expectedDate)) {
        return "Order Date and Expected Arrival Date are required for Incoming Design preparation orders.";
      }
      if (complete && selectedProject && !convertingRequirementCanContinue(selectedProject)) return "This order cannot continue while drawing review is pending.";
      return requirement ? validateConvertingRequirement(requirement, complete, kind) : "Select a valid Status.";
    },
    persist: (complete) => {
      if (!requirement) return "Select a valid Status.";
      if (onSaveRequirement) return onSaveRequirement(requirement);
      if (usesExistingProject) {
        if (!selectedProject) return "Select a project.";
        const save = kind === "tooling" ? saveToolingRequirement : saveRubberRequirement;
        return save(selectedProject.id, requirement, complete, "repeat", projectSnapshot);
      }
      return createStandaloneRequirementOrder(kind, {
        customer, product, partNo, material, priority, pic: requestedBy,
        projectDate: orderDate, deadline, description: remark || "-", requirement,
      }, complete);
    },
    onClose,
    onSaved,
  });

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="modal-dialog modal-dialog-wide"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="modal-header">
          <div>
            <h2 id={titleId}>{saveImmediately ? "Edit" : "Add"} {kindLabel}</h2>
            <p>{project
              ? saveImmediately
                ? `Edit ${kindLabel.toLowerCase()} details for this project. Changes save directly without changing its workflow stage.`
                : `Enter ${kindLabel.toLowerCase()} details, then click Update in Incoming Design to submit the project.`
              : usesExistingProject
                ? `Select a sample number to add its ${kindLabel.toLowerCase()} details.`
                : `Enter the order manually when no sample number exists yet. The system will generate a sample number after saving.`}</p>
          </div>
          <button
            type="button"
            className="modal-close"
            aria-label={`Close ${kindLabel.toLowerCase()} form`}
            onClick={onClose}
            autoFocus
          >
            <Icon name="close" size={18} />
          </button>
        </header>

        <form className="modal-form" onSubmit={handleSubmit} noValidate>
          <div className="modal-form-grid">
            {!project ? <label className="modal-field modal-field-full">
              <span>Order Source</span>
              <select
                value={entryMode}
                onChange={(event) => {
                  const nextMode = event.target.value as RequirementEntryMode;
                  setEntryMode(nextMode);
                  if (nextMode === "manual") setProjectId("");
                }}
              >
                <option value="existing">Existing project / sample number</option>
                <option value="manual">No sample number yet (manual entry)</option>
              </select>
            </label> : null}
            {usesExistingProject ? <>
              <label className="modal-field modal-field-full">
                <span>Incoming Design *</span>
                <select value={selectedProject?.id ?? ""} disabled={Boolean(project)} required onChange={(event) => {
                  setProjectId(event.target.value);
                  const selected = orders.find((order) => order.id === event.target.value);
                  setRequestedBy(selected?.pic === "-" ? "" : selected?.pic ?? "");
                  setProjectSnapshot(selected ? convertingRequirementSnapshot(selected, kind) : undefined);
                }}>
                  <option value="">Select Order {kindLabel} project...</option>
                  {(project ? [project] : eligibleProjects).map((order) => <option key={order.id} value={order.id}>{order.no} - {order.customer} - {order.product}</option>)}
                </select>
              </label>
              {!project && !eligibleProjects.length ? <p className="project-form-error">No active or repeat {kindLabel} projects are available. Add the first {kindLabel.toLowerCase()} order from Incoming Design first.</p> : null}
              <label className="modal-field"><span>Sample Number</span><input value={selectedProject?.no ?? ""} readOnly /></label>
            </> : null}
            <label className="modal-field">
              <span>Customer</span>
              <input value={usesExistingProject ? selectedProject?.customer ?? "" : customer} readOnly={usesExistingProject} onChange={(event) => setCustomer(event.target.value)} required />
            </label>
            <label className="modal-field">
              <span>Product / Component</span>
              <input value={usesExistingProject ? selectedProject?.product ?? "" : product} readOnly={usesExistingProject} onChange={(event) => setProduct(event.target.value)} required />
            </label>
            <label className="modal-field">
              <span>{usesExistingProject ? "Part Number / Code" : "Part Number / Reference (optional)"}</span>
              <input value={usesExistingProject ? selectedProject?.mainData.partNo ?? "" : partNo} readOnly={usesExistingProject} onChange={(event) => setPartNo(event.target.value)} />
            </label>
            <label className="modal-field">
              <span>Material</span>
              <input value={usesExistingProject ? selectedProject?.material ?? "" : material} readOnly={usesExistingProject} onChange={(event) => setMaterial(event.target.value)} />
            </label>
            {kind === "tooling" ? <label className="modal-field"><span>Gramatur</span><input value={selectedProject?.mainData.grammage ?? ""} readOnly /></label> : null}
            {kind !== "tooling" ? <label className="modal-field">
              <span>Priority</span>
              <select
                value={usesExistingProject ? selectedProject?.priority ?? "Medium" : priority}
                disabled={usesExistingProject}
                onChange={(event) => setPriority(event.target.value as ProjectPriority)}
              >
                {priorityOptions.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </label> : null}
            <label className="modal-field">
              <span>Order By / PIC</span>
              <input
                value={requestedBy}
                onChange={(event) => setRequestedBy(event.target.value)}
                required
              />
            </label>
            <label className="modal-field">
              <span>{kindLabel} Type</span>
              <select
                value={requirementType}
                onChange={(event) => setRequirementType(event.target.value)}
              >
                {requirementTypes.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>
            <label className="modal-field">
              <span>Status</span>
              <select
                value={status}
                required
                onChange={(event) => {
                  const next = toolingFormStatus(event.target.value);
                  setStatus(next);
                  if (next === "ready") { setOrderDate(""); setExpectedDate(""); setArrivalDate(""); }
                }}
              >
                {!status && <option value="" disabled>Select Status</option>}
                {toolingStatusOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="modal-field">
              <span>Order Date {requiresIncomingDetailDates && status !== "ready" ? <b className="project-form-required">*</b> : null}</span>
              <input type="date" value={orderDate} disabled={status === "ready"} required={requiresIncomingDetailDates && status !== "ready"} onChange={(event) => setOrderDate(event.target.value)} />
            </label>
            <label className="modal-field">
              <span>Expected Arrival Date {requiresIncomingDetailDates && status !== "ready" ? <b className="project-form-required">*</b> : null}</span>
              <input
                type="date"
                value={expectedDate}
                disabled={status === "ready"}
                required={requiresIncomingDetailDates && status !== "ready"}
                onChange={(event) => setExpectedDate(event.target.value)}
              />
            </label>
            {!hideReceivedDate ? <label className="modal-field">
              <span>Received Date</span>
              <input
                type="date"
                value={arrivalDate}
                disabled={status === "ready"}
                onChange={(event) => setArrivalDate(event.target.value)}
              />
            </label> : null}
            <label className="modal-field">
              <span>Deadline</span>
              {usesExistingProject ? <input value={selectedProject?.deadline ?? ""} readOnly /> : <input type="date" value={deadline} onChange={(event) => setDeadline(event.target.value)} />}
            </label>
            <label className="modal-field">
              <span>Supplier / Vendor</span>
              <input value={supplier} onChange={(event) => setSupplier(event.target.value)} />
            </label>
            <label className="modal-field">
              <span>Invoice Number</span>
              <input value={invoiceNumber} onChange={(event) => setInvoiceNumber(event.target.value)} />
            </label>
            <label className="modal-field">
              <span>Price</span>
              <input
                value={price}
                onChange={(event) => setPrice(event.target.value)}
                placeholder={usesExistingProject ? "Amount in IDR" : "Rp / nominal"}
              />
            </label>
            <label className="modal-field modal-field-full">
              <span>Remark</span>
              <textarea
                value={remark}
                onChange={(event) => setRemark(event.target.value)}
                placeholder="Requirement notes, supplier details, or order instructions"
                rows={3}
              />
            </label>
          </div>

          <footer className="modal-actions">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" value="draft" variant="secondary">Save {kindLabel}</Button>
            {!project ? <Button
              type="submit"
              value="continue"
              icon="arrow"
              className={kind === "rubber" ? "rubber-continue-button" : undefined}
            >
              Save & Continue
            </Button> : null}
          </footer>
        </form>
        {dialog}
      </section>
    </div>
  );
}
