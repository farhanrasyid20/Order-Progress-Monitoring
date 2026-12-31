import { hasCancelledConvertingQueueEntry, isInConvertingRequirementHistory, isInRequirementQueue, materialRequestQueueEntries, requirementQueueDisplay } from "@/lib/workflow/shared/requirement-queue";
import { isInOffsetQueue, isOffsetQueueStage } from "@/lib/workflow/workspace/offset/offset-queue";
import type { Order, WorkflowStage } from "@/types/order";
import { isFaUpdateOnly, isFinishing } from "../finish-closing/fa-report/fa-report";

/** Workflow membership before any table visibility or sidebar workload filtering. */
export function workflowQueueOrders(orders: readonly Order[], stage: WorkflowStage): Order[] {
  if (stage === "fa-report" || stage === "submit-sample") return orders.filter((order) => isFinishing(order) || (stage === "fa-report" && isFaUpdateOnly(order)));
  const requirement = stage === "tooling-progress" ? "tooling" : stage === "rubber-order-setting" ? "rubber" : undefined;
  if (requirement) return orders.filter((order) => isInRequirementQueue(order, requirement) || isInConvertingRequirementHistory(order, requirement) || hasCancelledConvertingQueueEntry(order, stage))
    .map((order) => order.workflow.currentStatus === "cancelled" ? order : requirementQueueDisplay(order, requirement));
  if (stage === "material-request") return orders.filter((order) => order.workflow.preparationType === "converting").flatMap((order) => hasCancelledConvertingQueueEntry(order, stage) ? [order] : materialRequestQueueEntries(order));
  if (isOffsetQueueStage(stage)) return orders.filter((order) => isInOffsetQueue(order, stage));
  return orders.filter((order) => order.stage === stage || (stage === "sample-progress" && hasCancelledConvertingQueueEntry(order, stage)));
}
