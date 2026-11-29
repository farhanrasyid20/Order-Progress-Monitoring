import type {
  Order,
  OrderStatusTone,
  MaterialRequestStatus,
  PreparationOrderKind,
  RequirementStatus,
  StandaloneRequirementKind,
  WorkflowStage,
} from "@/types/order";
import { normalizePreparationOrderStatus, offsetPreparationStatusLabel } from "./offset-preparation-status";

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

// Requirement queues show the exact selection saved in their Status dropdown.
// Keep this presentation mapping local to the queues so flat project statuses
// remain compatible with existing dashboard and workflow screens.
const requirementStatusTones: Record<RequirementStatus, OrderStatusTone> = {
  needed: "warning",
  ordered: "info",
  received: "success",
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
  // The shared plan also supports MI alone; Tooling and Rubber are optional.
  return !order.requirementBranch && !order.id.startsWith("standalone-") && order.workflow.preparationType === "converting" &&
    order.workflow.convertingRoute === "by_production" && order.workflow.materialRequested;
}

export function isParallelPreparationPending(order: Order) {
  return hasParallelPreparation(order) && order.workflow.currentStatus !== "cancelled" &&
    order.workflow.currentStatus !== "completed" && [
      "design-progress", "review-approval", "converting-production", "tooling-progress",
      "rubber-order-setting", "material-request",
    ].includes(order.stage);
}

export function isParallelPreparationComplete(order: Order) {
  return hasParallelPreparation(order) && Boolean(order.workflow.materialReady) &&
    selectedPreparationOrders(order).every((kind) => kind === "tooling"
      ? order.workflow.toolingReady && order.workflow.toolingForwarded
      : order.workflow.rubberReady && order.workflow.rubberForwarded);
}

export function isInRequirementQueue(order: Order, kind: StandaloneRequirementKind) {
  if (
    order.workflow.currentStatus === "cancelled" ||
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
