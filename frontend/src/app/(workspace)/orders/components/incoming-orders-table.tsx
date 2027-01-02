"use client";

import { workflowStageDetails } from "@/context/workflow-provider";
import { Icon } from "@/components/ui/icon";
import { evaluateOffsetReadiness } from "@/lib/workflow/workspace/offset/offset-readiness";
import type { Order } from "@/types/order";
import { hasActiveDrawing } from "@/lib/workflow/workspace/incoming-design/drawing-availability";
import { announceDrawingRequired, isDrawingRequired } from "@/lib/workflow/shared/drawing-required";

export type IncomingOrdersTableProps = {
  orders: Order[];
  onShowDetails: (order: Order) => void;
};

type PreparationCheck = {
  label: string;
  state: "complete" | "pending" | "empty" | "cancelled";
};

function workflowStatusLabel(order: Order) {
  if (order.workflow.currentStatus === "cancelled") return "Cancelled";

  if (order.stage === "order") {
    if (order.workflow.currentStatus === "draft") return "Draft";
    return order.lineage.entryType === "version_up"
      ? "Version Up"
      : "New Project";
  }

  return workflowStageDetails[order.stage]?.process ?? order.process;
}

function displayLastUpdate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value || "-";

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

function recordedAtValue(value: string) {
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? Number.NEGATIVE_INFINITY : timestamp;
}

/** Reads the newest non-empty Sample Progress note from this same project. */
export function latestProductionNotes(order: Order): string | null {
  const recordsWithNotes = (order.sampleProgress ?? []).filter((record) => record.notes.trim());
  if (!recordsWithNotes.length) return null;

  return recordsWithNotes
    .reduce((latest, record) =>
      recordedAtValue(record.recordedAt) >= recordedAtValue(latest.recordedAt)
        ? record
        : latest,
    )
    .notes
    .trim();
}

function productionDesignLabel(order: Order) {
  if (order.workflow.preparationType === "offset") return "Offset: Production";
  if (order.workflow.convertingRoute === "by_production") return "Converting: Production";
  if (order.workflow.convertingRoute === "by_design") return "Converting: Design";

  return "-";
}

function stateFor(
  hasDetails: boolean,
  isSelected: boolean,
): PreparationCheck["state"] {
  if (hasDetails) return "complete";
  return isSelected ? "pending" : "empty";
}

export function preparationChecks(order: Order): PreparationCheck[] {
  const isCancelled = order.workflow.currentStatus === "cancelled";
  const forLifecycle = (state: PreparationCheck["state"]) => isCancelled ? "cancelled" as const : state;
  const taskOrders = order.workflow.preparationOrders ?? [];
  const selected = (kind: "tooling" | "rubber") =>
    order.workflow.productionOrder === kind ||
    order.workflow.productionOrder === "tooling_and_rubber" ||
    taskOrders.includes(kind);

  if (order.workflow.preparationType === "offset") {
    const { branches } = evaluateOffsetReadiness(order);
    return [
      {
        label: "Prepress",
        state: forLifecycle(branches.prepress === "ready" ? "complete" : "empty"),
      },
      {
        label: "Material / MI",
        state: forLifecycle(branches.material === "ready" ? "complete" : "empty"),
      },
      ...(branches.tooling !== "not-selected" ? [{
        label: "Tooling / Plate",
        state: forLifecycle(branches.tooling === "ready" ? "complete" : "empty"),
      }] : []),
      ...(branches.varnish !== "not-selected" ? [{
        label: "Block / Spot Varnish",
        state: forLifecycle(branches.varnish === "ready" ? "complete" : "empty"),
      }] : []),
    ];
  }

  const forOwnedTask = (state: PreparationCheck["state"]) => state === "empty" ? state : forLifecycle(state);

  if (order.workflow.convertingRoute === "by_design") {
    return [{
      label: "Req. Material",
      state: forOwnedTask(order.workflow.materialRequested ? "complete" : "empty"),
    }];
  }

  return [
    {
      label: "Tooling",
      state: forOwnedTask(stateFor(
        order.toolingOrders.length > 0,
        selected("tooling"),
      )),
    },
    {
      label: "Rubber",
      state: forOwnedTask(stateFor(
        order.rubberOrders.length > 0,
        selected("rubber"),
      )),
    },
    {
      label: "Req. Material",
      state: forOwnedTask(order.workflow.materialRequested ? "complete" : "empty"),
    },
  ];
}

function PreparationChecklist({ order }: { order: Order }) {
  return (
    <div className={order.workflow.preparationType === "offset" ? "preparation-checklist preparation-checklist-offset" : "preparation-checklist"} aria-label={`Preparation status for ${order.no}`}>
      {preparationChecks(order).map((check) => (
        <span className={`preparation-check preparation-check-${check.state}`} key={check.label} aria-label={check.state === "cancelled" ? `${check.label}: Cancelled` : undefined}>
          {check.state === "complete" ? <Icon name="check" size={12} /> : null}
          {check.state === "pending" ? <Icon name="clock" size={12} /> : null}
          {check.state === "cancelled" ? <Icon name="close" size={12} /> : null}
          {check.state === "empty" ? <span aria-hidden="true">—</span> : null}
          {check.label}
        </span>
      ))}
    </div>
  );
}

export function IncomingOrdersTable({ orders, onShowDetails }: IncomingOrdersTableProps) {
  return <div className="table-wrap">
    <table className="incoming-orders-table">
      <thead><tr>
        <th>Action</th><th>Status</th><th>Preparation Check</th><th>Sample Number</th><th>PartNo</th><th>Production / Design</th>
        <th>Customer &amp; Product</th><th>PIC</th><th>Deadline</th>
      </tr></thead>
      <tbody>{orders.map((order) => {
        const productionNotes = latestProductionNotes(order);

        return <tr key={order.id}>
          <td>
            <button
              type="button"
              className="table-detail-button table-detail-button-compact"
              onClick={() => onShowDetails(order)}
              aria-label={`Open details for ${order.no}`}
              title="Open details"
            >
              <Icon name="eye" size={15} />
              <span className="sr-only">Details</span>
            </button>
          </td>
          <td className="incoming-status-cell">
            <strong>{workflowStatusLabel(order)}</strong>
            {!hasActiveDrawing(order) ? isDrawingRequired(order)
              ? <button type="button" className="incoming-drawing-warning incoming-drawing-warning-button" onClick={() => announceDrawingRequired(order)}>No Drawing</button>
              : <span className="incoming-drawing-warning">No Drawing</span> : null}
            <span>Last update: {displayLastUpdate(order.updatedAt)}</span>
            {productionNotes ? <span className="incoming-production-note" title={productionNotes}>
              Production Notes: {productionNotes}
            </span> : null}
          </td>
          <td><PreparationChecklist order={order} /></td>
          <td><strong className="order-number">{order.no}</strong></td>
          <td>{order.mainData.partNo?.trim() ? order.mainData.partNo : "-"}</td>
          <td>{productionDesignLabel(order)}</td>
          <td><strong>{order.customer}</strong><span>{order.product}</span></td>
          <td>{order.pic}</td><td>{order.deadline}</td>
        </tr>;
      })}</tbody>
    </table>
    {orders.length === 0 ? <div className="empty-state"><div><Icon name="search" /></div><h3>No projects found</h3><p>Try adjusting the workflow or project filters.</p></div> : null}
  </div>;
}

export default IncomingOrdersTable;
