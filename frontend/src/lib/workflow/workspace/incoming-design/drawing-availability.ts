import type { Order } from "@/types/order";

/** Backend projects expose drawingAssetId, while browser legacy projects retain drawingLink. */
export function hasActiveDrawing(order: Order): boolean {
  if (order.workflow.drawingAvailable !== undefined) return order.workflow.drawingAvailable;
  return order.workflow.drawingAssetId !== undefined
    ? Boolean(order.workflow.drawingAssetId)
    : Boolean(order.workflow.drawingLink);
}
