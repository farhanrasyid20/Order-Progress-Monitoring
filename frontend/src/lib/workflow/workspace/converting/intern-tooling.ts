import { hasCancelledConvertingQueueEntry, hasConvertingRequirementCompletion, isInConvertingRequirementHistory, isInRequirementQueue, requirementQueueDisplay } from "@/lib/workflow/shared/requirement-queue";
import { isInOffsetQueue, isOffsetQueueCompleted } from "@/lib/workflow/workspace/offset/offset-queue";
import { normalizePreparationOrderStatus, offsetToolingQueueStatus } from "@/lib/workflow/workspace/offset/offset-preparation-status";
import { buildToolingExportReport, normalizeExportDate, type DateRangeExportReport, type DatedExportRow } from "@/lib/export/date-range-export";
import { activeOffsetTooling } from "@/lib/workflow/workspace/offset/offset-readiness";
import { offsetPreparationStatusLabel } from "@/lib/workflow/workspace/offset/offset-preparation-status";
import type { Order } from "@/types/order";

export function internToolingQueue(orders: readonly Order[]): Order[] {
  return orders.flatMap((order) => {
    if (order.workflow.preparationType === "offset") return isInOffsetQueue(order, "offset-plate") ? [order] : [];
    if (isInRequirementQueue(order, "tooling") || isInConvertingRequirementHistory(order, "tooling") || hasCancelledConvertingQueueEntry(order, "tooling-progress")) {
      return [order.workflow.currentStatus === "cancelled" ? order : requirementQueueDisplay(order, "tooling")];
    }
    return [];
  });
}

export function internToolingPic(order: Order) {
  const pic = order.workflow.preparationType === "offset" ? order.pic : order.toolingOrders.at(-1)?.requestedBy ?? order.pic;
  return pic?.trim() || "-";
}

export function internToolingCompleted(order: Order) {
  return order.workflow.preparationType === "offset" ? isOffsetQueueCompleted(order, "offset-plate") : hasConvertingRequirementCompletion(order, "tooling");
}

export function internToolingStatus(order: Order) {
  if (order.workflow.currentStatus === "cancelled") return "cancelled";
  if (order.workflow.preparationType === "offset") return offsetToolingQueueStatus(order);
  const status = order.toolingOrders.at(-1)?.status;
  return status ? normalizePreparationOrderStatus(status) : undefined;
}

export function filterInternTooling(orders: readonly Order[], query: string, pic: string, process: string, status: string) {
  const search = query.trim().toLowerCase();
  return orders.filter((order) => (!process || order.workflow.preparationType === process) &&
    (!pic || internToolingPic(order) === pic) &&
    (!status || (status === "completed" ? internToolingCompleted(order) : internToolingStatus(order) === status)) &&
    (!search || [order.no, order.customer, order.product, order.mainData.component].some((value) => value?.toLowerCase().includes(search))));
}

export function internToolingExport(orders: readonly Order[]): DateRangeExportReport {
  const converting = buildToolingExportReport(orders.filter((order) => order.workflow.preparationType === "converting"));
  const rows: DatedExportRow[] = converting.rows.map((row) => ({ ...row, values: { ...row.values, "Process Type": "Converting" } }));
  for (const order of orders) {
    if (order.workflow.preparationType !== "offset" || !isInOffsetQueue(order, "offset-plate")) continue;
    const record = activeOffsetTooling(order);
    if (!record) continue;
    const date = normalizeExportDate(record.orderDate) ?? "";
    rows.push({ id: order.id + "-offset-tooling-" + (record.id ?? "legacy"), date, values: {
      "Process Type": "Offset", "Sample Number": order.no || "-", Customer: order.customer || "-",
      "Product / Component": order.mainData.component || order.product || "-", "Tooling Type": "-",
      "Status Tooling": offsetPreparationStatusLabel(record.status), "Order Date": date || "-",
      "Expected Arrival Date": record.expectedDate || "-", "Received Date": record.receivedDate || "-",
      Supplier: record.supplier || "-", "Order By / PIC": order.pic || "-", Price: record.price || "-",
      "Invoice Number": record.invoiceNumber || "-", Remark: record.remark || "-",
      "Project Deadline": order.deadline || "-", "Project Status": order.status || "-",
    } });
  }
  return { fileStem: converting.fileStem, columns: ["Process Type", ...converting.columns], rows };
}
