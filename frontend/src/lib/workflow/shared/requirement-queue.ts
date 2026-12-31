import type {
  Order,
  OrderStatusTone,
  MaterialRequestStatus,
  PreparationOrderKind,
  RequirementStatus,
  RequirementUpdateValues,
  StandaloneRequirementKind,
  WorkflowStage,
} from "@/types/order";
import { isToolingStatus, normalizePreparationOrderStatus, offsetPreparationStatusLabel } from "../workspace/offset/offset-preparation-status";
import { normalizeOffsetToolingPrice } from "../workspace/offset/offset-readiness";

const preApprovalStages = new Set([
  "order",
  "design-incoming",
  "design-progress",
  "review-approval",
]);

// Preparation tasks become available once the Incoming Design plan is saved,
// including Material Request / MI before drawing approval.
const beforeIncomingPreparationIsSaved = new Set([
  "order",
  "design-incoming",
]);

const downstreamRequirementStages = new Set<WorkflowStage>([
  "material-request", "sample-progress", "quality-control", "fa-report",
  "submit-sample", "sample-completed", "order-production", "completed",
]);

// Requirement queues show the exact selection saved in their Status dropdown.
// Keep this presentation mapping local to the queues so flat project statuses
// remain compatible with existing dashboard and workflow screens.
const requirementStatusTones: Record<RequirementStatus, OrderStatusTone> = {
  needed: "warning",
  ordered: "info",
  received: "success",
  ready: "info",
  available: "success",
  on_hold: "warning",
  repair: "warning",
  issue: "danger",
  cancelled: "neutral",
};

const materialRequestStatusLabels: Record<MaterialRequestStatus, string> = {
  draft: "Draft",
  requested: "Requested",
  released: "Released",
  received: "Received",
  on_hold: "On Hold",
};

const materialRequestStatusTones: Record<MaterialRequestStatus, OrderStatusTone> = {
  draft: "neutral",
  requested: "info",
  released: "success",
  received: "success",
  on_hold: "warning",
};

/** Read new multi-select data and gracefully understand records persisted by the old prototype. */
export function selectedPreparationOrders(order: Order): PreparationOrderKind[] {
  const legacy = order.workflow.productionOrder === "tooling_and_rubber"
    ? (["tooling", "rubber"] as const)
    : order.workflow.productionOrder
      ? [order.workflow.productionOrder]
      : [];
  const stageFallback = order.stage === "tooling-progress"
    ? (["tooling"] as const)
    : order.stage === "rubber-order-setting"
      ? (["rubber"] as const)
      : [];
  const selections = order.workflow.preparationOrders?.length
    ? order.workflow.preparationOrders
    : legacy.length
      ? legacy
      : stageFallback;

  return [...new Set(selections.filter((kind): kind is PreparationOrderKind =>
    kind === "tooling" || kind === "rubber",
  ))];
}

/** Compatibility export: combined orders no longer create cloned project branches. */
export function isCombinedRequirement(order?: Order) {
  void order;
  return false;
}

export function hasParallelPreparation(order: Order) {
  // By Design requires only MI; By Production can also select Tooling and Rubber.
  return !order.requirementBranch && !order.id.startsWith("standalone-") && order.workflow.preparationType === "converting" &&
    (order.workflow.convertingRoute === "by_design" || order.workflow.convertingRoute === "by_production") && order.workflow.materialRequested;
}

export function isParallelPreparationPending(order: Order) {
  return hasParallelPreparation(order) && order.workflow.currentStatus !== "cancelled" &&
    order.workflow.currentStatus !== "completed" && [
      "design-progress", "review-approval", "converting-design", "converting-production", "tooling-progress",
      "rubber-order-setting", "material-request",
    ].includes(order.stage);
}

export function isParallelPreparationComplete(order: Order) {
  return hasParallelPreparation(order) && Boolean(order.workflow.materialReady) &&
    (order.workflow.convertingRoute === "by_design" || selectedPreparationOrders(order).every((kind) => kind === "tooling"
      ? order.workflow.toolingReady && order.workflow.toolingForwarded
      : order.workflow.rubberReady && order.workflow.rubberForwarded));
}

export function isInRequirementQueue(order: Order, kind: StandaloneRequirementKind) {
  if (
    order.workflow.currentStatus === "cancelled" ||
    (order.requirementBranch && order.requirementBranch !== kind) ||
    beforeIncomingPreparationIsSaved.has(order.stage)
  ) {
    return false;
  }

  return order.workflow.preparationType === "converting" &&
    order.workflow.convertingRoute === "by_production" &&
    selectedPreparationOrders(order).includes(kind) &&
    (hasParallelPreparation(order) ? isParallelPreparationPending(order)
      : !(kind === "tooling" ? order.workflow.toolingForwarded : order.workflow.rubberForwarded));
}

export function hasConvertingRequirementCompletion(order: Order, kind: StandaloneRequirementKind) {
  if (order.workflow.preparationType !== "converting" || order.workflow.currentStatus === "cancelled" ||
      (order.requirementBranch && order.requirementBranch !== kind)) return false;
  const records = kind === "tooling" ? order.toolingOrders : order.rubberOrders;
  const latest = records.at(-1);
  if (!latest || (latest.status !== "received" && latest.status !== "available" && latest.status !== "ready")) return false;
  if (latest.continued !== undefined) return latest.continued;
  const latestActivity = order.processHistory.findLast((event) =>
    event.process === `${kind}_requirement` && (!event.source || event.source === kind));
  const label = kind === "tooling" ? "Tooling" : "Rubber";
  if (latestActivity?.changeSummary === `${label} order #${latest.sequence} completed.` &&
      latestActivity.status === latest.status &&
      records.filter((record) => record.sequence === latest.sequence).length === 1) return true;
  // Multiple legacy inputs cannot be matched reliably to the project-level flags.
  if (records.length !== 1) return false;
  const forwarded = kind === "tooling"
    ? order.workflow.toolingReady && order.workflow.toolingForwarded
    : order.workflow.rubberReady && order.workflow.rubberForwarded;
  if (forwarded) return true;
  // The legacy manual Add action recorded the ready order and immediate MI handoff together.
  const [created, handoff] = order.processHistory;
  return order.id.startsWith(`standalone-${kind}-`) &&
    created?.process === `standalone_${kind}_order` && created.status === latest.status &&
    handoff?.process === "Request Material / Create MI" &&
    !order.processHistory.some((event) => event.process === `${kind}_requirement`);
}

export function isInConvertingRequirementHistory(order: Order, kind: StandaloneRequirementKind) {
  return order.workflow.preparationType === "converting" &&
    order.workflow.convertingRoute === "by_production" &&
    !beforeIncomingPreparationIsSaved.has(order.stage) &&
    (!order.requirementBranch || order.requirementBranch === kind) &&
    (kind === "tooling" ? order.toolingOrders : order.rubberOrders).length > 0;
}

export const convertingRequirementLockedMessage = "This record has already been completed and can no longer be edited.";

export function convertingRequirementEditError(order: Order, kind: StandaloneRequirementKind, planning = false) {
  if (order.workflow.currentStatus === "cancelled") return "This project was cancelled.";
  if (hasConvertingRequirementCompletion(order, kind)) return convertingRequirementLockedMessage;
  if (order.stage === "completed" || order.workflow.currentStatus === "completed") return "This project has already been closed.";
  if (planning && order.stage === "order" && order.workflow.preparationType === "converting" &&
      order.workflow.convertingRoute === "by_production" && !order.requirementBranch) return "";
  const records = kind === "tooling" ? order.toolingOrders : order.rubberOrders;
  const latest = records.at(-1);
  const isRepeatDraft = latest?.continued === false && records.length > 1 &&
    records.slice(0, -1).every((record) => record.sequence < latest.sequence);
  if (isRepeatDraft && canAddRepeatRequirement(order, kind)) return "";
  const forwarded = kind === "tooling" ? order.workflow.toolingForwarded : order.workflow.rubberForwarded;
  if (isInRequirementQueue(order, kind) &&
      (!downstreamRequirementStages.has(order.stage) || isParallelPreparationPending(order)) && !forwarded) return "";
  return "This order cannot be edited at its current stage.";
}

export function convertingRequirementCanContinue(order: Order) {
  return (order.stage !== "design-progress" && order.stage !== "review-approval") || isParallelPreparationPending(order);
}

export function convertingRequirementSnapshot(order: Order, kind: StandaloneRequirementKind) {
  return JSON.stringify((kind === "tooling" ? order.toolingOrders : order.rubberOrders).at(-1) ?? null);
}

export function validateConvertingRequirement(values: RequirementUpdateValues, complete: boolean, kind: StandaloneRequirementKind = "rubber") {
  if (!isToolingStatus(values.status)) return "Select a valid Status.";
  if (!values.requirementType.trim() || !values.requestedBy.trim()) return "Requirement Type and Order By / PIC are required.";
  if (values.status === "ready") {
    if (values.orderDate || values.expectedDate || values.arrivalDate) return `Dates must be empty when ${kind === "tooling" ? "Tooling" : "Rubber"} is Ready.`;
    return normalizeOffsetToolingPrice(values.price) === null ? "Enter a valid Price." : "";
  }
  for (const date of [values.orderDate, values.expectedDate, values.arrivalDate]) {
    if (!date) continue;
    const parsed = new Date(date + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
      return "Enter a valid date.";
    }
  }
  if (normalizeOffsetToolingPrice(values.price) === null) return "Enter a valid Price.";
  if (!complete) return "";
  if (values.status !== "received") return "Status must be Received to continue.";
  return [values.arrivalDate, values.supplier, values.invoiceNumber, values.price].every((value) => value?.trim())
    ? "" : "Received Date, Supplier / Vendor, Invoice Number, and Price are required.";
}

const convertingQueueProcesses = {
  "tooling-progress": ["Order Tooling", "Tooling Progress"],
  "rubber-order-setting": ["Order Rubber", "Rubber Order Setting"],
  "material-request": ["Request Material / Create MI", "Material Request / MI", "Material Request"],
  "sample-progress": ["Sample Process", "Sample Progress"],
} as const;

/** Cancelled work stays searchable only in queues that belonged to this project. */
export function hasCancelledConvertingQueueEntry(order: Order, stage: WorkflowStage) {
  if (order.workflow.preparationType !== "converting" || order.workflow.currentStatus !== "cancelled") return false;
  if (!Object.hasOwn(convertingQueueProcesses, stage)) return false;
  const processes: readonly string[] = convertingQueueProcesses[stage as keyof typeof convertingQueueProcesses];
  const kind = stage === "tooling-progress" ? "tooling" : stage === "rubber-order-setting" ? "rubber" : null;
  if (kind && order.requirementBranch && order.requirementBranch !== kind) return false;
  if (order.stage === stage || order.processHistory.some((event) => event.stage === stage || processes.includes(event.process))) return true;
  if (stage === "sample-progress") return Boolean(order.sampleProgress?.length);

  const cancelledFrom = order.processHistory.findLast((event) => event.process === "project_cancelled")?.stage;
  const submitted = cancelledFrom ? !beforeIncomingPreparationIsSaved.has(cancelledFrom)
    : order.processHistory.some((event) => event.process === "incoming_preparation");
  if (stage === "material-request") return order.materialRequests.length > 0 || (submitted && order.workflow.materialRequested);
  if (!kind) return false;
  const records = kind === "tooling" ? order.toolingOrders : order.rubberOrders;
  return records.length > 0 || (submitted && order.workflow.convertingRoute === "by_production" && selectedPreparationOrders(order).includes(kind));
}

/**
 * A project gets one initial Tooling/Rubber selection from Incoming Design.
 * Once that first detail exists, a later repeat order is deliberately entered
 * from the corresponding converting sidebar by selecting the same Sample Number.
 */
export function canAddRepeatRequirement(order: Order, kind: StandaloneRequirementKind) {
  const records = kind === "tooling" ? order.toolingOrders : order.rubberOrders;

  if (
    order.workflow.currentStatus === "cancelled" ||
    (order.requirementBranch && order.requirementBranch !== kind) ||
    order.workflow.currentStatus === "completed" ||
    order.stage === "completed" ||
    preApprovalStages.has(order.stage)
  ) {
    return false;
  }

  return order.workflow.preparationType === "converting" &&
    order.workflow.convertingRoute === "by_production" &&
    records.length > 0;
}

/** Allows an initial queued task or a later repeat order for its Sample Number. */
export function canRecordConvertingRequirement(order: Order, kind: StandaloneRequirementKind) {
  return isInRequirementQueue(order, kind) || canAddRepeatRequirement(order, kind);
}

/** Retained for old callers. The queue no longer advances a shared cloned branch. */
export function shouldAdvanceRequirementStage(order?: Order) {
  void order;
  return false;
}

/**
 * A material request is one task per project. It may be requested independently
 * for Converting.
 */
function materialRequestQueueDisplay(order: Order): Order {
  const latest = order.materialRequests.at(-1);

  return latest
    ? {
      ...order,
      status: materialRequestStatusLabels[latest.status],
      tone: materialRequestStatusTones[latest.status],
    }
    : order;
}

export function materialRequestQueueEntries(order: Order): Order[] {
  if (order.workflow.currentStatus === "cancelled") return [];

  if (order.workflow.preparationType === "offset") {
    return order.stage === "offset-material-request"
      ? [order]
      : [];
  }

  if (hasParallelPreparation(order)) {
    return isParallelPreparationPending(order) ? [materialRequestQueueDisplay({
      ...order,
      process: "Material Request / MI",
      status: order.workflow.materialReady ? "MI Completed - Waiting for Other Preparation" : "Material Request / MI Pending",
      tone: order.workflow.materialReady ? "success" : "warning",
    })] : [];
  }

  const preparationSaved = !beforeIncomingPreparationIsSaved.has(order.stage);
  const isConverting = order.workflow.preparationType === "converting";
  const isMaterialStage = order.stage === "material-request";

  return isConverting && preparationSaved && (order.workflow.materialRequested || isMaterialStage)
    ? [materialRequestQueueDisplay(order)]
    : [];
}

export function requirementQueueDisplay(order: Order, kind: StandaloneRequirementKind): Order {
  const records = kind === "tooling" ? order.toolingOrders : order.rubberOrders;
  const latest = records.at(-1);
  const hasDetails = records.length > 0;
  const label = kind === "tooling" ? "Tooling" : "Rubber";
  const completed = kind === "tooling"
    ? order.workflow.toolingReady && order.workflow.toolingForwarded
    : order.workflow.rubberReady && order.workflow.rubberForwarded;

  if (latest) {
    return {
      ...order,
      process: kind === "tooling" ? "Order Tooling" : "Order Rubber",
      status: offsetPreparationStatusLabel(latest.status),
      tone: requirementStatusTones[normalizePreparationOrderStatus(latest.status)],
    };
  }

  return {
    ...order,
    process: kind === "tooling" ? "Order Tooling" : "Order Rubber",
    status: completed && isParallelPreparationPending(order)
      ? `${label} Completed - Waiting for Other Preparation`
      : `${label} Details ${hasDetails ? "Added" : "Required"}`,
    tone: completed ? "success" : hasDetails ? "info" : "warning",
  };
}
