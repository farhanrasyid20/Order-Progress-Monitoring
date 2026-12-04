import type { OffsetPrintingStatuses } from "@/types/order";

export const offsetPrintingFields = [["printing", "Printing"], ["glue", "Glue"], ["finishing", "Finishing"], ["diecut", "Diecut"]] as const;
export const waitingOffsetPrinting = (): OffsetPrintingStatuses => ({ printing: "Waiting", glue: "Waiting", finishing: "Waiting", diecut: "Waiting" });
export function validOffsetPrintingStatuses(statuses: OffsetPrintingStatuses | undefined): statuses is OffsetPrintingStatuses {
  return Boolean(statuses && offsetPrintingFields.every(([key]) => statuses[key] === "Waiting" || statuses[key] === "Done"));
}
export function offsetPrintingDone(statuses: OffsetPrintingStatuses | undefined) {
  return validOffsetPrintingStatuses(statuses) && offsetPrintingFields.every(([key]) => statuses[key] === "Done");
}
