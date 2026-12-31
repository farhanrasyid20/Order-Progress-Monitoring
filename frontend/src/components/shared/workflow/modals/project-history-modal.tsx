"use client";

import { OffsetPrepressDetails } from "../../../workspace/offset/prepress/offset-prepress-details";
import { OffsetPrepressPreparationDetails } from "../../../workspace/offset/prepress-preparation/offset-prepress-preparation-details";
import { OffsetProjectDetails } from "../../../workspace/offset/shared/offset-project-details";
import { OffsetVarnishDetails } from "../../../workspace/offset/varnish/offset-varnish-details";

import { useEffect, useId, useState } from "react";
import { useModalFocus } from "@/hooks/use-modal-focus";
import { AddProjectModal } from "@/app/(workspace)/orders/components/add-project-modal";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { englishOffsetLabel } from "@/lib/workflow/workspace/offset/offset-labels";
import { offsetHandoffStatus } from "@/lib/workflow/workspace/offset/offset-handoff-status";
import type { Order, ProcessHistoryRecord, ProjectFormValues, StandaloneRequirementKind, WorkflowStage } from "@/types/order";
import { SampleDecisionDetails } from "../../../finish-closing/sample-decision/sample-decision-details";
import { ReadyToSubmitDetails } from "../../../finish-closing/ready-to-submit/ready-to-submit-details";
import { FaReportDetails } from "../../../finish-closing/fa-report/fa-report-details";
import { QcCheckingDetails } from "../../../finish-closing/qc-check/qc-checking-details";
import { RequirementDetails } from "../details/requirement-details";
import { MaterialRequestDetails } from "../details/material-request-details";
import { SampleProgressDetails } from "../details/sample-progress-details";
import { ArchiveProjectDetails } from "../../../finish-closing/history-archive/archive-project-details";
import { QcRevisionHistory } from "../../../finish-closing/qc-check/qc-revision-history";
import { SampleAttachmentDetails } from "../details/sample-attachment-details";
import type { SampleAttachmentInput } from "@/types/order";

export type ProjectHistoryModalProps = {
  order: Order;
  closingStage?: WorkflowStage;
  covered?: boolean;
  onReactivateFaReport?: (expectedUpdatedAt: string) => string | Promise<string>;
  onClose: () => void;
  onAttachSampleFile?: (attachment: SampleAttachmentInput, expectedUpdatedAt: string) => string | Promise<string>;
  onEditProject?: (values: ProjectFormValues) => string | Promise<string>;
  onEditPreparation?: () => void;
  onToolingDraftSaved?: () => void;
  onPreparationUpdated?: () => void;
  offsetPreparationDetails?: "material" | "tooling" | "varnish" | "printing";
  requirementKind?: StandaloneRequirementKind;
  materialRequest?: boolean;
  sampleProgress?: boolean;
  archiveDetails?: boolean;
  offsetDetails?: boolean;
  /** Keeps Prepress controls available when the persistent Prepress queue shows a later-stage Offset project. */
  showOffsetPrepressPreparation?: boolean;
};

function displayHistoryTime(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function historyActivity(record: ProcessHistoryRecord) {
  if (record.process === "handoff_details_updated" && record.stage === "offset-prepress") return "Prepress completed";
  const labels: Record<string, string> = {
    new_project: "New project created",
    version_up: "Version up created",
    incoming_preparation: "Preparation updated",
    drawing_submitted: "Drawing link submitted",
    design_decision: "Design decision updated",
    tooling_requirement: "Tooling requirement updated",
    rubber_requirement: "Rubber requirement updated",
    standalone_tooling_order: "Standalone tooling order created",
    standalone_rubber_order: "Standalone rubber order created",
    material_request: "Material request / MI updated",
    sample_progress: "Sample progress updated",
    fa_files_uploaded: "FA Report Files Uploaded",
    fa_file_added: "FA Report File Added",
    fa_file_replaced: "FA Report File Replaced",
    fa_files_replaced: "FA Report Files Replaced",
    fa_file_removed: "FA Report File Removed",
    offset_spk: "Offset SPK created",
    offset_prepress: "Offset Prepress details updated",
    offset_tooling: "Offset Tooling / Plate details updated",
    offset_tooling_selected: "Offset Tooling / Plate selected",
    offset_printing_routed: "Automatic routing to Press / Printing",
    handoff_details_updated: "Handoff details updated",
    project_details_updated: "Project decision details updated",
    project_updated: "Project information updated",
    project_cancelled: "Project cancelled",
    "Design Process": "Moved to Design Process",
  };

  return labels[record.process] ?? record.process;
}

function historyChange(record: ProcessHistoryRecord) {
  if (record.process === "handoff_details_updated" && record.stage === "offset-prepress") return "Move to Material Request / MI.";
  if (record.changeSummary) return record.changeSummary;
  if (record.process === "new_project") return "Initial project data created.";
  if (record.remark) return record.remark;
  if (record.status) return `Status: ${record.status}`;

  return "-";
}

/** Shared audit detail for records after they move beyond Incoming Design. */
export function ProjectHistoryModal({ order, closingStage, covered = false, onReactivateFaReport, onClose, onAttachSampleFile, onEditProject, onEditPreparation, onToolingDraftSaved, onPreparationUpdated, offsetPreparationDetails, requirementKind, materialRequest = false, sampleProgress = false, archiveDetails = false, offsetDetails = false, showOffsetPrepressPreparation = false }: ProjectHistoryModalProps) {
  const titleId = useId();
  const [isEditingProject, setIsEditingProject] = useState(false);
  useModalFocus(`${titleId}-dialog`, !covered && !isEditingProject);
  const qcDetails = (closingStage ?? order.stage) === "quality-control" && !archiveDetails && !requirementKind && !materialRequest && !sampleProgress && !offsetDetails;
  const faDetails = (closingStage ?? order.stage) === "fa-report" && !archiveDetails && !requirementKind && !materialRequest && !sampleProgress && !offsetDetails;
  const readyDetails = (closingStage ?? order.stage) === "submit-sample" && !archiveDetails && !requirementKind && !materialRequest && !sampleProgress && !offsetDetails;
  const decisionDetails = (closingStage ?? order.stage) === "sample-completed" && !archiveDetails && !requirementKind && !materialRequest && !sampleProgress && !offsetDetails;
  const prepressDetails = Boolean(offsetDetails && (order.stage === "offset-prepress" || showOffsetPrepressPreparation));
  const offsetMaterialDetails = order.workflow.preparationType === "offset" &&
    (offsetPreparationDetails === "material" || (order.stage === "offset-material-request" && (offsetDetails || materialRequest)));
  const offsetPlateDetails = Boolean(offsetDetails && (order.stage === "offset-plate" || offsetPreparationDetails === "tooling"));
  const offsetVarnishDetails = Boolean(offsetDetails && (offsetPreparationDetails === "varnish" || (!offsetPreparationDetails && order.stage === "offset-varnish")));
  const offsetPressDetails = Boolean(offsetDetails && (offsetPreparationDetails === "printing" || order.stage === "offset-press"));
  const offsetQcDetails = order.workflow.preparationType === "offset" && order.stage === "quality-control" && !archiveDetails;
  const offsetFaDetails = order.workflow.preparationType === "offset" && (closingStage ?? order.stage) === "fa-report" && !archiveDetails;
  const offsetReadyDetails = order.workflow.preparationType === "offset" && (closingStage ?? order.stage) === "submit-sample" && !archiveDetails;
  const offsetDecisionDetails = order.workflow.preparationType === "offset" && order.stage === "sample-completed" && !archiveDetails;
  const offsetArchiveDetails = archiveDetails && order.workflow.preparationType === "offset";
  const standardOffsetDetails = prepressDetails || offsetMaterialDetails || offsetPlateDetails || offsetVarnishDetails || offsetPressDetails || offsetQcDetails || offsetFaDetails || offsetReadyDetails || offsetDecisionDetails || offsetArchiveDetails;
  const history = [...order.processHistory].reverse();

  useEffect(() => {
    if (isEditingProject || covered) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isEditingProject, covered, onClose]);

  if (isEditingProject && onEditProject) {
    return <AddProjectModal order={order} onClose={() => setIsEditingProject(false)} onSubmit={onEditProject} />;
  }

  return (
    <div
      className="modal-backdrop"
      aria-hidden={covered}
      inert={covered}
      role="presentation"
      onMouseDown={(event) => {
        if (!covered && event.target === event.currentTarget) onClose();
      }}
    >
      <section
        id={`${titleId}-dialog`}
        tabIndex={-1}
        className={`modal-dialog history-dialog${requirementKind || materialRequest || sampleProgress || archiveDetails || offsetDetails || standardOffsetDetails || faDetails || readyDetails || order.stage === "quality-control" || order.stage === "fa-report" || order.stage === "submit-sample" || order.stage === "sample-completed" ? " incoming-detail-dialog" : ""}${offsetDetails && !standardOffsetDetails ? " archive-detail-dialog" : ""}${offsetDetails && !standardOffsetDetails ? " offset-detail-dialog" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className="modal-header">
          <div>
            <h2 id={titleId}>{decisionDetails ? "Sample Decision Details & History" : readyDetails ? "Ready to Submit Details & History" : faDetails ? "FA Report Details & History" : qcDetails ? "QC Checking Details & History" : prepressDetails ? "Offset Prepress Details & History" : sampleProgress ? "Sample Progress Details & History" : materialRequest ? "Material Request / MI Details & History" : requirementKind ? `${requirementKind === "tooling" ? "Tooling" : "Rubber"} Details & History` : "Project Details & History"}</h2>
            <p>{order.no} / {order.customer} / {order.product}{order.requirementBranch ? ` / ${order.requirementBranch === "tooling" ? "Tooling" : "Rubber"}` : ""}</p>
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
              <strong>{englishOffsetLabel(order.process)}</strong>
            </div>
            <div>
              <span>Status</span>
              <strong>{offsetHandoffStatus(order)}</strong>
            </div>
            <div>
              <span>Last Update</span>
              <strong>{displayHistoryTime(order.updatedAt)}</strong>
            </div>
          </div>

          {prepressDetails ? <OffsetPrepressPreparationDetails order={order} onSubmitted={onPreparationUpdated} onToolingDraftSaved={onToolingDraftSaved} /> : null}

          <QcRevisionHistory order={order} />
          {(archiveDetails || decisionDetails) && !order.sampleAttachment ? <SampleAttachmentDetails order={order} onAttach={archiveDetails ? onAttachSampleFile : undefined} /> : null}

          {qcDetails || faDetails || readyDetails || decisionDetails ? <>
            <SampleProgressDetails order={order} fullProjectInformation />
            <QcCheckingDetails order={order} />
            {faDetails || readyDetails || decisionDetails ? <FaReportDetails order={order} /> : null}
            {readyDetails || decisionDetails ? <ReadyToSubmitDetails order={order} /> : null}
            {decisionDetails ? <SampleDecisionDetails order={order} /> : null}
          </> : <>
          {order.workflow.preparationType === "offset" && !standardOffsetDetails && !archiveDetails && !offsetDetails && !requirementKind && !materialRequest && !sampleProgress ? <OffsetProjectDetails order={order} /> : null}
          {offsetVarnishDetails ? <OffsetVarnishDetails order={order} /> : standardOffsetDetails ? <OffsetPrepressDetails order={order} highlightPreparation={showOffsetPrepressPreparation ? "prepress" : offsetPreparationDetails === "material" ? "material" : undefined} fullProjectInformation={archiveDetails} showMaterialRequest={offsetMaterialDetails || offsetPlateDetails} showPlate={offsetPlateDetails} showPress={offsetPressDetails || offsetQcDetails || offsetFaDetails || offsetReadyDetails || offsetDecisionDetails || offsetArchiveDetails} /> : offsetDetails ? <ArchiveProjectDetails order={order} offsetOnly /> : null}
          {requirementKind ? <RequirementDetails order={order} kind={requirementKind} /> : null}
          {materialRequest && !offsetDetails && !offsetMaterialDetails ? <MaterialRequestDetails order={order} /> : null}
          {(archiveDetails && order.workflow.preparationType !== "offset") || sampleProgress || (order.requirementBranch && !archiveDetails && !offsetDetails && !requirementKind && !materialRequest) ? <SampleProgressDetails order={order} fullProjectInformation={archiveDetails} /> : null}

          {archiveDetails || order.stage === "fa-report" || order.stage === "submit-sample" || order.stage === "sample-completed" ? <QcCheckingDetails order={order} /> : null}
          {archiveDetails || order.stage === "submit-sample" || order.stage === "sample-completed" ? <FaReportDetails order={order} onReactivate={archiveDetails ? onReactivateFaReport : undefined} /> : null}
          {archiveDetails || order.stage === "sample-completed" ? <ReadyToSubmitDetails order={order} /> : null}
          {archiveDetails ? <SampleDecisionDetails order={order} /> : null}
          </>}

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
                    <td>{englishOffsetLabel(historyActivity(record))}</td>
                    <td>{englishOffsetLabel(historyChange(record))}</td>
                    <td>{record.remark || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <footer className="modal-actions history-modal-actions">
          {onEditProject ? <Button type="button" icon="pen" onClick={() => setIsEditingProject(true)}>Edit</Button>
            : onEditPreparation ? <Button type="button" icon="pen" onClick={onEditPreparation}>Edit</Button> : null}
          <Button type="button" variant="secondary" onClick={onClose}>
            Close
          </Button>
        </footer>
      </section>
    </div>
  );
}
