import { matchesProjectVisibility } from "@/lib/active-project";
import { internToolingQueue } from "@/lib/intern-tooling";
import { workflowQueueOrders } from "@/lib/workflow-queues";
import type { Order, WorkflowStage } from "@/types/order";

const queueStages: Record<string, WorkflowStage> = {
  "/converting/tooling-progress": "tooling-progress",
  "/converting/rubber-order-setting": "rubber-order-setting",
  "/converting/material-request": "material-request",
  "/converting/sample": "sample-progress",
  "/offset/prepress": "offset-prepress",
  "/offset/material": "offset-material-request",
  "/offset/plate": "offset-plate",
  "/offset/varnish": "offset-varnish",
  "/offset/press": "offset-press",
  "/quality-control": "quality-control",
  "/fa-report": "fa-report",
  "/submit-sample": "submit-sample",
  "/after-sample": "sample-completed",
};

/** Count unique projects in each menu before user-applied filters and pagination. */
export function sidebarProjectCounts(orders: readonly Order[], intern: boolean): Record<string, number> {
  const counts: Record<string, number> = { "/orders": orders.filter((order) => matchesProjectVisibility(order, "active")).length };
  for (const [href, stage] of Object.entries(queueStages)) {
    const queue = intern && stage === "tooling-progress" ? internToolingQueue(orders) : workflowQueueOrders(orders, stage);
    counts[href] = new Set(queue.map((order) => order.id)).size;
  }
  return counts;
}
