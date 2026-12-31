import { canEditClosingStage } from "@/lib/workflow/finish-closing/fa-report/fa-report";
import type { FaReturnStatus, Order, WorkflowStage } from "@/types/order";

const closingStages = ["quality-control", "fa-report", "submit-sample", "sample-completed"] as const;
export type ClosingQueueStage = typeof closingStages[number];
type ProjectProcessStatus = "active" | "completed";

export function isClosingQueueStage(stage: WorkflowStage): stage is ClosingQueueStage {
  return closingStages.some((closingStage) => closingStage === stage);
}

function reachedSampleDecision(order: Order) {
  return ["sample-completed", "order-production"].includes(order.stage) ||
    order.processHistory.some((event) =>
      ["Sample Decision", "Sample Completed", "Order / Production", "sample_decision"].includes(event.process));
}

/** Active work takes precedence when a revision brings a project back to a process. */
export function closingProcessStatus(order: Order, stage: Exclude<ClosingQueueStage, "fa-report">): ProjectProcessStatus | undefined {
  if (canEditClosingStage(order, stage)) return "active";

  const history = order.processHistory;
  if (stage === "quality-control") {
    const passedQc = ["fa-report", "submit-sample"].includes(order.stage) || reachedSampleDecision(order) ||
      Boolean(order.finishing || order.faReport) ||
      history.some((event) => ["FA Report", "Ready to Submit", "Submit Sample"].includes(event.process));
    return passedQc ? "completed" : undefined;
  }

  if (stage === "submit-sample") {
    const submitted = order.finishing?.sampleSubmitted || Boolean(order.sampleSubmissions?.length) ||
      history.some((event) => event.process === "sample_submitted" && event.status === "submitted") ||
      reachedSampleDecision(order);
    return submitted ? "completed" : undefined;
  }

  const decided = order.stage === "order-production" ||
    (order.stage === "completed" && order.workflow.currentStatus === "completed" &&
      (reachedSampleDecision(order) || Boolean(order.finishing?.faCompleted && order.finishing?.sampleSubmitted))) ||
    history.some((event) =>
      (event.process === "sample_decision" && ["approve", "revision", "cancel"].includes(event.status)) ||
      event.process === "Order / Production");
  return decided ? "completed" : undefined;
}

/** Filter projection only. Reactivated reports retain their persisted Return Status. */
export function closingFaReturnStatus(order: Order): FaReturnStatus | undefined {
  if (canEditClosingStage(order, "fa-report")) return "Pending";
  const status = order.faReport?.returnStatus;
  return status === "Returned" || status === "Not return" ? status : undefined;
}

/** Includes active and historical records without creating new project rows. */
export function closingTableOrders(orders: readonly Order[], stage: ClosingQueueStage): Order[] {
  const uniqueOrders = new Map(orders.map((order) => [order.id, order]));
  return [...uniqueOrders.values()].filter((order) =>
    stage === "fa-report" ? closingFaReturnStatus(order) !== undefined : closingProcessStatus(order, stage) !== undefined);
}
