import type { Order } from "@/types/order";
import { hasActiveDrawing } from "@/lib/workflow/workspace/incoming-design/drawing-availability";
import { isParallelPreparationComplete } from "@/lib/workflow/shared/requirement-queue";
import { evaluateOffsetReadiness } from "@/lib/workflow/workspace/offset/offset-readiness";

export const drawingRequiredEvent = "cots:drawing-required";
export const openIncomingDrawingEvent = "cots:open-incoming-drawing";

export function isDrawingRequired(order: Order): boolean {
  if (order.workflow.drawingAssetId === undefined || hasActiveDrawing(order) ||
      ["cancelled", "completed"].includes(order.workflow.currentStatus)) return false;
  if (order.workflow.preparationType === "offset") {
    return order.stage !== "offset-press" && evaluateOffsetReadiness(order).ready;
  }
  return !["sample-progress", "quality-control", "completed"].includes(order.stage) &&
    isParallelPreparationComplete(order);
}

export function announceDrawingRequired(order: Order) {
  if (isDrawingRequired(order)) window.dispatchEvent(new CustomEvent(drawingRequiredEvent, { detail: { projectId: order.id } }));
}
