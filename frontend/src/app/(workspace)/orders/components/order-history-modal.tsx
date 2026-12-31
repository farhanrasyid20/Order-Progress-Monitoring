"use client";

import { useEffect, useId, useState } from "react";
import { useWorkflowOrders } from "@/context/workflow-provider";
import { useBoardTypes } from "@/context/board-types-provider";
import { IncomingPreparationDetails } from "./incoming-preparation-details";
import type { PreparationWorkflowUpdate } from "@/types/order";
import { DrawingEditModal } from "@/app/(workspace)/design-drawing/components/drawing-edit-modal";
import { AddProjectModal } from "./add-project-modal";
import { IssueFormModal } from "@/components/workspace/issue-log/issue-form-modal";
import { isActiveProject } from "@/lib/workflow/shared/active-project";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { QcRevisionHistory } from "@/components/finish-closing/qc-check/qc-revision-history";
import { drawingDisplayName, drawingHref } from "@/lib/workflow/workspace/incoming-design/drawing-link";
import type { Order, ProcessHistoryRecord, ProjectFormDraft } from "@/types/order";
import {
  getProjectFieldValue,
  isFieldVisible,
  getProjectFormConfig,
} from "./project-form-config";

export type OrderHistoryModalProps = {
  order: Order;
  highlightDrawingEdit?: boolean;
  onClose: () => void;
  onCancel: (order: Order) => void;
  onUpdatePreparation: (orderNo: string, values: PreparationWorkflowUpdate) => string | void | Promise<string | void>;
};

function displayHistoryTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function historyActivity(record: ProcessHistoryRecord) {
  if (record.process === "new_project") return "New project created";
  if (record.process === "version_up") return "Version up created";
  if (record.process === "incoming_preparation") return "Preparation updated";
  if (record.process === "drawing_submitted") return "Drawing link submitted";
  if (record.process === "design_decision") return "Design decision updated";
  if (record.process === "project_cancelled") return "Project cancelled";
  if (record.process === "offset_printing_routed") return "Automatic routing to Press / Printing";
  if (record.process === "Proses Desain" || record.process === "Design Process") {
    return "Moved to Design Process";
  }

  return record.process;
}

function historyChange(record: ProcessHistoryRecord) {
  if (record.changeSummary) return record.changeSummary;
  if (record.process === "new_project") return "Initial project data created.";
  if (record.remark) return record.remark;
  if (record.status) return `Status: ${record.status}`;

  return "-";
}

function historyRemark(record: ProcessHistoryRecord) {
  if (record.changeSummary) return record.remark || "-";
  if (record.process === "new_project") return record.remark || "-";

  return "-";
}

/** Feature-owned audit detail for every project update from the incoming queue. */
export function OrderHistoryModal({ order, highlightDrawingEdit = false, onClose, onCancel, onUpdatePreparation }: OrderHistoryModalProps) {
  const titleId = useId();
  const [isEditing, setIsEditing] = useState(false);
  const [isEditingDrawing, setIsEditingDrawing] = useState(false);
  const [isAddingIssue, setIsAddingIssue] = useState(false);
  const [issueSaved, setIssueSaved] = useState(false);
  const { editProject } = useWorkflowOrders();
  const { boardTypes } = useBoardTypes();
  const history = [...order.processHistory].reverse();
  const drawingNetworkPath = (order.workflow as typeof order.workflow & { drawingNetworkPath?: string | null }).drawingNetworkPath;
  const savedDrawingHref = drawingHref(order.workflow.drawingLink, drawingNetworkPath);
  const detailValues: ProjectFormDraft = {
    mainData: order.mainData,
    entryType: order.lineage.entryType,
    previousProjectCode: order.lineage.sourceProjectNo ?? "",
    preparationType: order.workflow.preparationType ?? "",
    convertingRoute: order.workflow.convertingRoute ?? "",
    pic: order.pic === "-" ? "" : order.pic,
    projectDate: order.projectDate,
    deadline: order.deadline,
    drawingLink: order.workflow.drawingLink ?? "",
  };
  const projectSections = getProjectFormConfig(detailValues, boardTypes);
  const routeSection = projectSections.find((section) => section.id === "process-route");
  const projectInformationSection = projectSections.find((section) => section.id === "project-information");
  const remainingSections = projectSections.filter(
    (section) => section.id !== "process-route" && section.id !== "project-information",
  );

  const renderDetailField = (field: ReturnType<typeof getProjectFormConfig>[number]["fields"][number]) => {
    const value = getProjectFieldValue(detailValues, field);
    const displayValue = String(value ?? "").trim()
      ? field.options?.find((option) => option.value === value)?.label ?? value
      : "-";

    return (
      <div className={field.fullWidth ? "incoming-detail-full" : undefined} key={field.key}>
        <dt>{field.label}</dt>
        <dd>
          {field.key === "drawingLink" && savedDrawingHref ? (
            <span className="drawing-link-actions">
              <a
                className="drawing-link"
                href={savedDrawingHref}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Icon name="file" size={14} />
                {drawingDisplayName(order.workflow.drawingFileName, drawingNetworkPath)}
              </a>
              {drawingNetworkPath ? <code className="drawing-network-path">{drawingNetworkPath}</code> : null}
            </span>
          ) : displayValue}
        </dd>
      </div>
    );
  };

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isEditing && !isEditingDrawing && !isAddingIssue && document.querySelectorAll('[role="dialog"]').length === 1) onClose();
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose, isEditing, isEditingDrawing, isAddingIssue]);

  useEffect(() => {
    if (!issueSaved) return;
    const timer = window.setTimeout(() => setIssueSaved(false), 3200);
    return () => window.clearTimeout(timer);
  }, [issueSaved]);

  if (isEditingDrawing) {
    return <DrawingEditModal order={order} onClose={() => setIsEditingDrawing(false)} />;
  }

  if (isAddingIssue) {
    return <IssueFormModal projectId={order.id} onClose={() => setIsAddingIssue(false)} onSaved={() => setIssueSaved(true)} />;
  }

  if (isEditing) {
    return <AddProjectModal
      order={order}
      onClose={() => setIsEditing(false)}
      onSubmit={(values, draftAction) => editProject(order.id, values, undefined, draftAction)}
    />;
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="modal-dialog history-dialog incoming-detail-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="modal-header">
          <div>
            <h2 id={titleId}>Project Details &amp; History</h2>
            <p>
              {order.no} · {order.customer} · {order.product}
            </p>
          </div>
          <button
            type="button"
            className="modal-close"
            aria-label="Close project details and history"
            onClick={onClose}
            autoFocus
          >
            <Icon name="close" size={18} />
          </button>
        </header>

        <div className="history-modal-body">
          <div className="history-project-summary">
            <div>
              <span>Current Process</span>
              <strong>{order.process}</strong>
            </div>
            <div>
              <span>Status</span>
              <strong>{order.status}</strong>
            </div>
            <div>
              <span>Last Update</span>
              <strong>{displayHistoryTime(order.updatedAt)}</strong>
            </div>
          </div>

          {order.workflow.currentStatus !== "draft" ? <IncomingPreparationDetails key={order.id} order={order} onCancel={onCancel} onUpdatePreparation={onUpdatePreparation} /> : null}

          {routeSection || projectInformationSection ? (
            <section className="project-form-section">
              <div className="project-form-section-heading">
                <h3>Project Information &amp; Route</h3>
              </div>
              <dl className="incoming-detail-grid">
                <div>
                  <dt>Sample Number</dt>
                  <dd>{order.no}</dd>
                </div>
                {routeSection?.fields.filter((field) => isFieldVisible(field, detailValues)).map(renderDetailField)}
                {projectInformationSection?.fields.filter((field) => isFieldVisible(field, detailValues)).map(renderDetailField)}
              </dl>
            </section>
          ) : null}

          {remainingSections.map((section) => (
            <section className="project-form-section" key={section.id}>
              <div className="project-form-section-heading">
                <h3>{section.title}</h3>
              </div>
              <dl className="incoming-detail-grid">
                {section.fields.filter((field) => isFieldVisible(field, detailValues)).map(renderDetailField)}
              </dl>
            </section>
          ))}

          <div className="project-form-section-heading">
            <h3>Activity History</h3>
          </div>
          <QcRevisionHistory order={order} />
          <div className="table-wrap history-table-wrap">
            <table className="history-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Updated By</th>
                  <th>Activity</th>
                  <th>Changes</th>
                  <th>Remarks</th>
                </tr>
              </thead>
              <tbody>
                {history.map((record, index) => (
                  <tr key={`${record.date}-${record.process}-${index}`}>
                    <td>{displayHistoryTime(record.date)}</td>
                    <td>{record.user || "System"}</td>
                    <td>{historyActivity(record)}</td>
                    <td>{historyChange(record)}</td>
                    <td>{historyRemark(record)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <footer className="modal-actions history-modal-actions">
          {issueSaved ? <div className="toast-message" role="status">Issue saved successfully.</div> : null}
          <Button type="button" icon="plus" variant="secondary" onClick={() => setIsAddingIssue(true)} disabled={!isActiveProject(order)}>
            Add Issue
          </Button>
          {order.stage === "design-progress" && order.workflow.currentStatus !== "cancelled" ? (
            <Button type="button" icon="pen" onClick={() => setIsEditingDrawing(true)}>
              Submit Drawing
            </Button>
          ) : null}
          <Button type="button" icon="pen" className={highlightDrawingEdit ? "drawing-edit-pulse" : undefined} onClick={() => setIsEditing(true)} disabled={order.workflow.currentStatus === "cancelled"}>
            Edit
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </footer>
      </section>
    </div>
  );
}

export default OrderHistoryModal;
