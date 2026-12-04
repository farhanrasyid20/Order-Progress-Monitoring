import type { OffsetPreparationStatus, Order, ToolingPreparationStatus } from "@/types/order";

export const defaultOffsetPreparationStatus = "ordered";

export const offsetPreparationStatusOptions = [
  { value: defaultOffsetPreparationStatus, label: "Ordered" },
  { value: "received", label: "Received" },
  { value: "cancelled", label: "Cancelled" },
] as const satisfies readonly { value: OffsetPreparationStatus; label: string }[];
export const toolingStatusOptions = [...offsetPreparationStatusOptions, { value: "ready", label: "Ready" }] as const satisfies readonly { value: ToolingPreparationStatus; label: string }[];
export function isToolingStatus(status: unknown): status is ToolingPreparationStatus {
  return toolingStatusOptions.some((option) => option.value === status);
}
export function toolingFormStatus(status: string | null | undefined): ToolingPreparationStatus | "" {
  const normalized = normalizePreparationOrderStatus(status);
  return isToolingStatus(normalized) ? normalized : "";
}

type PreparationOrderStatus = (typeof offsetPreparationStatusOptions)[number]["value"];

export function isOffsetPreparationStatus(status: unknown): status is PreparationOrderStatus {
  return offsetPreparationStatusOptions.some((option) => option.value === status);
}

export function normalizePreparationOrderStatus<T extends string>(status: T | null | undefined) {
  const key = status?.trim().toLowerCase();
  return !key || key === "not_ordered" || key === "not ordered" || key === "needed" ? defaultOffsetPreparationStatus : status!;
}

export function preparationOrderFormStatus(status: string | null | undefined): PreparationOrderStatus | "" {
  const normalized = normalizePreparationOrderStatus(status);
  return isOffsetPreparationStatus(normalized) ? normalized : "";
}

export function offsetToolingQueueStatus(order: Order) {
  const records = order.offsetToolingRecords;
  const record = records?.find((item) => item.id === order.offsetToolingId) ?? records?.at(-1) ?? order.offsetTooling;
  return record ? normalizePreparationOrderStatus(record.status) : undefined;
}

export function offsetToolingStatusLabel(order: Order) {
  return toolingStatusOptions.find(({ value }) => value === offsetToolingQueueStatus(order))?.label ?? "-";
}

export function offsetPreparationStatusLabel(status: string | null | undefined) {
  const normalized = toolingFormStatus(status);
  return toolingStatusOptions.find((option) => option.value === normalized)?.label ?? "-";
}
