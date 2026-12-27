import { isInOffsetQueue } from "../../workspace/offset/offset-queue";
import { selectedPreparationOrders } from "../../shared/requirement-queue";
import { evaluateOffsetReadiness } from "../../workspace/offset/offset-readiness";
import type { Order, WorkflowStage } from "@/types/order";

export type QcRevisionTarget = { stage: WorkflowStage; label: string };

/** Offer only production steps belonging to this project's actual route. */
export function qcRevisionTargets(order: Order): QcRevisionTarget[] {
  if (order.workflow.preparationType === "offset") {
    // A verified submitted plan is needed to route the reopened work back to Printing.
    if (!evaluateOffsetReadiness(order).planValid) return [];
    const candidates = [
      { stage: "offset-prepress", label: "Prepress" },
      { stage: "offset-material-request", label: "Material / MI" },
      { stage: "offset-plate", label: "Tooling / Plate" },
      { stage: "offset-varnish", label: "Block / Spot Varnish" },
      { stage: "offset-press", label: "Press / Printing" },
    ] as const;
    return candidates.filter(({ stage }) => isInOffsetQueue(order, stage));
  }
  const targets: QcRevisionTarget[] = [];
  const selected = selectedPreparationOrders(order);
  if (order.workflow.convertingRoute === "by_production" && selected.includes("tooling") && order.toolingOrders.length) targets.push({ stage: "tooling-progress", label: "Order Tooling" });
  if (order.workflow.convertingRoute === "by_production" && selected.includes("rubber") && order.rubberOrders.length) targets.push({ stage: "rubber-order-setting", label: "Order Rubber" });
  if (order.workflow.materialRequested || order.materialRequests.length) targets.push({ stage: "material-request", label: "Material Request / MI" });
  targets.push({ stage: "sample-progress", label: "Sample Progress" });
  return targets;
}

export function qcRevisionPreviousData(order: Order, stage: WorkflowStage): unknown {
  switch (stage) {
    case "tooling-progress": return order.toolingOrders.at(-1) ?? null;
    case "rubber-order-setting": return order.rubberOrders.at(-1) ?? null;
    case "material-request":
    case "offset-material-request": return order.materialRequests.at(-1) ?? null;
    case "sample-progress": return order.sampleProgress?.at(-1) ?? null;
    case "offset-prepress": return order.offsetPrepress ?? null;
    case "offset-plate": return order.offsetToolingRecords?.find((item) => item.id === order.offsetToolingId) ?? order.offsetTooling ?? null;
    case "offset-varnish": return { ...order.offsetVarnish, specification: { varnish: order.mainData.varnish, lamination: order.mainData.lamination, coatingSide: order.mainData.coatingSide } };
    case "offset-press": return order.offsetPrinting ?? order.processHistory.findLast((item) => item.stage === "offset-press" && item.process === "handoff_details_updated") ?? null;
    default: return null;
  }
}
