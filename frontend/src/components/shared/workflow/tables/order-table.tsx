"use client";

import { defaultOffsetPreparationStatus, offsetPreparationStatusLabel, offsetToolingStatusLabel } from "@/lib/workflow/workspace/offset/offset-preparation-status";

import { DEFAULT_TABLE_PAGE_SIZE } from "@/hooks/use-table-pagination";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icon";
import { englishOffsetLabel } from "@/lib/workflow/workspace/offset/offset-labels";
import { offsetHandoffStatus } from "@/lib/workflow/workspace/offset/offset-handoff-status";
import { hasValidOffsetVarnishCompletion } from "@/lib/workflow/workspace/offset/offset-preparation";
import { canRequestOffsetPreparationEdit, canEditOffsetPrinting } from "@/lib/workflow/workspace/offset/offset-readiness";
import { hasConvertingRequirementCompletion } from "@/lib/workflow/shared/requirement-queue";
import { isOffsetQueueCompleted } from "@/lib/workflow/workspace/offset/offset-queue";
import type { MaterialRequestStatus, Order, StandaloneRequirementKind } from "@/types/order";

type QueueStatusPresentation = "tooling" | "rubber" | "material" | "offset-prepress" | "offset-material" | "offset-tooling" | "varnish" | "combined-tooling";

const materialStatusLabels: Record<MaterialRequestStatus, string> = {
  draft: "Draft", requested: "Requested", released: "Released", received: "Received", on_hold: "On Hold",
};

export type OrderTableProps = {
  orders: Order[];
  compact?: boolean;
  queueLayout?: boolean;
  editActionLabel?: string;
  requirementKind?: StandaloneRequirementKind;
  /** Renders the selected queue-record status and the preceding handoff remark without badges. */
  statusPresentation?: QueueStatusPresentation;
  offsetPrintingQueue?: boolean;
  combinedTooling?: boolean;
  /** Queue pages can opt into their context-specific PIC field. */
  personLabel?: string;
  personForOrder?: (order: Order) => string;
  onViewOrder?: (order: Order) => void;
  onEditOrder?: (order: Order) => void;
};

function initials(name: string) {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2);
}

function priorityTone(priority: Order["priority"]) {
  if (priority === "High") return "danger";
  if (priority === "Medium") return "warning";
  return "success";
}

function routeLabel(order: Order) {
  if (order.workflow.preparationType === "offset") {
    return "Offset";
  }

  return order.workflow.convertingRoute === "by_production"
    ? "Converting / By Production"
    : "Converting / By Design";
}

function selectedQueueStatus(order: Order, presentation: QueueStatusPresentation) {
  if (presentation === "combined-tooling") return selectedQueueStatus(order, order.workflow.preparationType === "offset" ? "offset-tooling" : "tooling");
  if (presentation === "tooling" || presentation === "rubber") {
    const record = (presentation === "tooling" ? order.toolingOrders : order.rubberOrders).at(-1);
    return record ? offsetPreparationStatusLabel(record.status) : "-";
  }
  if (presentation === "material" || presentation === "offset-material") return materialStatusLabels[order.materialRequests.at(-1)?.status ?? "draft"];
  if (presentation === "offset-tooling") return offsetToolingStatusLabel(order);
  if (presentation === "varnish") return offsetPreparationStatusLabel(order.offsetVarnish?.status ?? defaultOffsetPreparationStatus);
  return "-";
}

function prepressStatusValue(value: string | undefined) {
  return value?.trim() || "-";
}

function prepressStatusSummary(order: Order) {
  const prepress = order.offsetPrepress;
  return [
    ["Proof", prepressStatusValue(prepress?.proofColor)],
    ["Plot", prepressStatusValue(prepress?.plot)],
    ["Plate", prepressStatusValue(prepress?.plate)],
    ["Ink", prepressStatusValue(prepress?.ink)],
  ] as const;
}

function previousStageRemark(order: Order, presentation: QueueStatusPresentation) {
  if (presentation === "combined-tooling") return previousStageRemark(order, order.workflow.preparationType === "offset" ? "offset-tooling" : "tooling");
  if (presentation === "varnish") return order.offsetVarnish?.remark.trim() || "-";
  if (presentation.startsWith("offset-")) {
    if (presentation === "offset-material") {
      return order.workflow.offsetHandoffRemark?.trim() ||
        [...order.processHistory].reverse().find((entry) => entry.process === "offset_prepress")?.remark.trim() || "-";
    }
    if (presentation === "offset-tooling") {
      return order.workflow.offsetHandoffRemark?.trim() ||
        [...order.processHistory].reverse().find((entry) => entry.process === "offset_prepress")?.remark.trim() || "-";
    }
    const previousProcess = "offset_tooling";
    const remark = [...order.processHistory].reverse().find((entry) => entry.process === previousProcess)?.remark.trim();
    return remark || offsetHandoffStatus(order) || "-";
  }

  const preferredProcesses = presentation === "material"
    ? ["tooling_requirement", "rubber_requirement", "incoming_preparation"]
    : ["incoming_preparation"];
  const remark = [...order.processHistory].reverse().find((entry) => preferredProcesses.includes(entry.process) && entry.remark.trim())?.remark.trim();
  return remark || "-";
}

/** Shared responsive table for dashboard, orders, and workflow queues. */
export function OrderTable({
  orders,
  compact = false,
  queueLayout = false,
  editActionLabel,
  requirementKind,
  statusPresentation,
  offsetPrintingQueue = false,
  combinedTooling = false,
  personLabel = "Designer",
  personForOrder = (order) => order.pic,
  onViewOrder,
  onEditOrder,
}: OrderTableProps) {
  const visibleOrders = compact ? orders.slice(0, DEFAULT_TABLE_PAGE_SIZE) : orders;
  const hasActions = Boolean(onEditOrder || onViewOrder);
  const queuePerson = (order: Order) => personForOrder(order)?.trim() || "-";
  const editDisabled = (order: Order) => {
    if (order.workflow.currentStatus === "cancelled") return true;
    if (statusPresentation === "offset-tooling" || statusPresentation === "combined-tooling") return false;
    if (statusPresentation === "varnish" || offsetPrintingQueue) return false;
    if (statusPresentation === "offset-prepress") return !canRequestOffsetPreparationEdit(order, "prepress");
    if (statusPresentation === "offset-material") return !canRequestOffsetPreparationEdit(order, "material");
    return order.stage === "offset-press" && order.workflow.preparationType === "offset" && !canEditOffsetPrinting(order);
  };
  const hasPreparationCompletion = (order: Order) => {
    if (order.workflow.currentStatus === "cancelled") return false;
    if (statusPresentation === "combined-tooling") return order.workflow.preparationType === "offset" ? isOffsetQueueCompleted(order, "offset-plate") : hasConvertingRequirementCompletion(order, "tooling");
    if (statusPresentation === "offset-prepress") return isOffsetQueueCompleted(order, "offset-prepress");
    if (statusPresentation === "offset-material") return isOffsetQueueCompleted(order, "offset-material-request");
    if (statusPresentation === "offset-tooling") return isOffsetQueueCompleted(order, "offset-plate");
    if (offsetPrintingQueue) return isOffsetQueueCompleted(order, "offset-press");
    return statusPresentation === "varnish" && hasValidOffsetVarnishCompletion(order);
  };

  const actionCell = (order: Order) => (
    <td>
      <div className="table-actions">
        {onViewOrder ? (
          <button
            type="button"
            className="table-action"
            aria-label={`View details and history for ${order.no}`}
            onClick={() => onViewOrder(order)}
          >
            <Icon name="eye" size={16} />
          </button>
        ) : null}
        {onEditOrder ? (
          <button
            type="button"
            className={editActionLabel && !queueLayout ? "button button-secondary" : "table-action"}
            aria-label={`${editActionLabel ?? "Edit"} ${order.no}`}
            title={editActionLabel ?? "Edit"}
            disabled={editDisabled(order)}
            onClick={() => onEditOrder(order)}
          >
            <Icon name="pen" size={16} />
            {!queueLayout ? editActionLabel : null}
          </button>
        ) : null}
      </div>
    </td>
  );

  if (queueLayout) return (
    <div className="table-wrap">
      <table className="workflow-queue-table">
        <colgroup>
          <col style={{ width: "10%" }} />
          <col style={{ width: "13%" }} />
          <col style={{ width: "14%" }} />
          <col style={{ width: "17%" }} />
          <col style={{ width: "23%" }} />
          <col style={{ width: "12%" }} />
          <col style={{ width: "11%" }} />{combinedTooling ? <col style={{ width: "10%" }} /> : null}
        </colgroup>
        <thead><tr>
          <th scope="col">Action</th><th scope="col">Status</th><th scope="col">Sample Number</th>
          <th scope="col">Current Process</th><th scope="col">Customer &amp; Product</th>
          <th scope="col">{personLabel}</th><th scope="col">Deadline</th>{combinedTooling ? <th scope="col">Process Type</th> : null}
        </tr></thead>
        <tbody>{visibleOrders.map(order => {
          const completionClass = hasPreparationCompletion(order) ? "offset-preparation-status-complete" : undefined;
          return <tr key={`${order.id}-${order.materialRequestSource ?? "project"}`}>
          {actionCell(order)}
          <td className={statusPresentation ? "incoming-status-cell" : undefined}>{order.workflow.currentStatus === "cancelled" ? <Badge tone="danger">Cancelled</Badge>
            : statusPresentation === "offset-prepress" ? <><div className="prepress-status-grid">{prepressStatusSummary(order).map(([label, status]) => <span key={label} className={completionClass}>{label}: {status}</span>)}</div><span className="prepress-status-remark">{order.offsetPrepress?.remark?.trim() || "-"}</span></>
            : statusPresentation ? <><strong className={completionClass}>{selectedQueueStatus(order, statusPresentation)}</strong><span>{previousStageRemark(order, statusPresentation)}</span></>
            : offsetPrintingQueue && completionClass ? <strong className={completionClass}>Completed</strong> : <Badge tone={order.tone}>{offsetHandoffStatus(order)}</Badge>}</td>
          <td><strong className="order-number">{order.no}</strong>{order.requirementBranch ? <span>{order.requirementBranch === "tooling" ? "Tooling" : "Rubber"}</span> : null}</td>
          <td>{englishOffsetLabel(order.process)}</td>
          <td><strong>{order.customer}</strong><span>{order.product}</span></td>
          <td>{queuePerson(order)}</td>
          <td>{order.deadline}</td>{combinedTooling ? <td>{order.workflow.preparationType === "offset" ? "Offset" : "Converting"}</td> : null}
        </tr>; })}</tbody>
      </table>
      {visibleOrders.length === 0 ? <div className="empty-state">
        <div><Icon name="search" /></div><h3>No orders found</h3><p>Try adjusting the search or filters.</p>
      </div> : null}
    </div>
  );

  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Sample Number</th>
            <th>Customer &amp; Product</th>
            {!compact ? <th>Description</th> : null}
            {!compact ? <th>Material</th> : null}
            {!compact ? <th>Route</th> : null}
            <th>Current Process</th>
            <th>Designer</th>
            {requirementKind ? <><th>Invoice Number</th><th>Price</th></> : null}
            <th>Deadline</th>
            {!compact ? <th>Drawing Link</th> : null}
            {!compact ? <th>Priority</th> : null}
            {!compact ? <th>Progress</th> : null}
            <th>Status</th>
            {hasActions ? <th scope="col">Action</th> : null}
          </tr>
        </thead>
        <tbody>
          {visibleOrders.map((order) => (
            <tr key={`${order.id}-${order.materialRequestSource ?? "project"}`}>
              <td>
                <strong className="order-number">{order.no}</strong>
                {order.materialRequestSource ? <span>{order.materialRequestSource === "tooling" ? "Tooling" : "Rubber"}</span> : null}
                {order.mainData.partNo && order.mainData.partNo !== order.no ? (
                  <span>{order.mainData.partNo}</span>
                ) : null}
              </td>
              <td>
                <strong>{order.customer}</strong>
                <span>{order.product}</span>
              </td>
              {!compact ? <td>{order.description}</td> : null}
              {!compact ? <td>{order.material}</td> : null}
              {!compact ? <td>{routeLabel(order)}</td> : null}
              <td>{englishOffsetLabel(order.process)}</td>
              <td>
                <div className="pic">
                  <span>{initials(order.pic)}</span>
                  {order.pic}
                </div>
              </td>
              {requirementKind ? <>
                <td>{(requirementKind === "tooling" ? order.toolingOrders : order.rubberOrders).at(-1)?.invoiceNumber || "-"}</td>
                <td>{(requirementKind === "tooling" ? order.toolingOrders : order.rubberOrders).at(-1)?.price || "-"}</td>
              </> : null}
              <td>{order.deadline}</td>
              {!compact ? (
                <td>
                  {order.workflow.drawingLink ? (
                    <a
                      className="drawing-link"
                      href={order.workflow.drawingLink}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Open Drawing
                    </a>
                  ) : (
                    "-"
                  )}
                </td>
              ) : null}
              {!compact ? (
                <td>
                  <Badge tone={priorityTone(order.priority)}>{order.priority}</Badge>
                </td>
              ) : null}
              {!compact ? (
                <td>
                  <div className="table-progress" aria-label={`${order.progress}% complete`}>
                    <span style={{ width: `${order.progress}%` }} />
                  </div>
                  <small className="table-progress-label">{order.progress}%</small>
                </td>
              ) : null}
              <td>
                <Badge tone={order.tone}>{offsetHandoffStatus(order)}</Badge>
              </td>
              {hasActions ? actionCell(order) : null}
            </tr>
          ))}
        </tbody>
      </table>
      {visibleOrders.length === 0 ? (
        <div className="empty-state">
          <div>
            <Icon name="search" />
          </div>
          <h3>No orders found</h3>
          <p>Try adjusting the search or filters.</p>
        </div>
      ) : null}
    </div>
  );
}
