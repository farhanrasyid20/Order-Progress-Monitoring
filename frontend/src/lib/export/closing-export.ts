import { normalizeExportDate, type DateRangeExportReport, type DatedExportRow } from "@/lib/export/date-range-export";
import type { Order, ProcessHistoryRecord } from "@/types/order";
import type { ClosingQueueStage } from "@/lib/workflow/finish-closing/shared/closing-queue";
import { closingFaReturnStatus } from "@/lib/workflow/finish-closing/shared/closing-queue";

export type ClosingExportStage = ClosingQueueStage | "history-archive";

const generalColumns = ["No.", "Sample Number / Project Code", "Customer", "Product", "PIC / Designer", "Preparation Type", "Project Status", "Process Status", "Deadline"];
const extraColumns: Record<ClosingExportStage, string[]> = {
  "quality-control": ["QC Date", "QC Result", "QC Number", "QC PIC", "QC Notes"],
  "fa-report": ["File Name", "IIB Part Code", "Number FA", "Submission Date", "Submission Status", "PIC FA Report", "Return Status", "Return Date", "PIC Customer", "Notes"],
  "submit-sample": ["Submission Date", "Submission Confirmed", "Recorded At", "Updated By"],
  "sample-completed": ["Decision", "Decision Date", "Decision PIC", "Notes", "Decision File"],
  "history-archive": ["Final Status", "Completion Date", "Last Process", "Last Process Date"],
};
const fileStems: Record<ClosingExportStage, string> = {
  "quality-control": "QC_Check", "fa-report": "FA_Report", "submit-sample": "Ready_to_Submit",
  "sample-completed": "Sample_Decision", "history-archive": "History_Archive",
};

function text(value: string | null | undefined) { return value?.trim() ?? ""; }
function latest(order: Order, predicate: (record: ProcessHistoryRecord, index: number) => boolean) {
  return order.processHistory.findLast(predicate);
}
function entered(order: Order, processes: readonly string[]) {
  return latest(order, (record) => processes.includes(record.process));
}
function qcDetails(order: Order) {
  return latest(order, (record, index) => record.process === "handoff_details_updated" &&
    (!record.source || !order.requirementBranch || record.source === order.requirementBranch) &&
    (record.stage === "quality-control" || (!record.stage && order.processHistory[index + 1]?.process === "FA Report")));
}

function processValues(order: Order, stage: ClosingExportStage): { date: string; values: Record<string, string> } {
  if (stage === "quality-control") {
    const detail = qcDetails(order);
    const revision = latest(order, (record) => record.process === "qc_revision" && record.stage === "quality-control");
    const result = detail && (!revision || detail.date > revision.date) ? "Continue to FA Report" : revision ? "Revision" : "";
    const source = result === "Revision" ? revision : detail;
    const match = detail?.remark.match(/^(?:QC Checking|Quality Control):\s*(.*?)(?: - |$)/);
    return { date: normalizeExportDate(source?.date ?? entered(order, ["QC Checking", "Quality Control"])?.date) ?? "", values: {
      "QC Date": normalizeExportDate(source?.date) ?? "", "QC Result": result, "QC Number": text(match?.[1]),
      "QC PIC": text(source?.pic ?? source?.user), "QC Notes": result === "Revision" ? text(revision?.remark) : text(match ? detail?.remark.slice(match[0].length) : detail?.remark),
    } };
  }
  if (stage === "fa-report") {
    const fa = order.faReport;
    const legacy = latest(order, (record) => record.process === "fa_report_updated" || record.process === "FA Report");
    const names = fa?.attachments?.map((file) => file.name).filter(Boolean) ?? [];
    if (!names.length && fa?.attachment?.name) names.push(fa.attachment.name);
    return { date: normalizeExportDate(fa?.submissionDate || legacy?.date) ?? "", values: {
      "File Name": names.join("\n"), "IIB Part Code": text(fa?.iibPartCode), "Number FA": text(fa?.numberFa),
      "Submission Date": text(fa?.submissionDate), "Submission Status": text(fa?.submissionStatus),
      "PIC FA Report": text(fa?.pic), "Return Status": closingFaReturnStatus(order) ?? "", "Return Date": text(fa?.returnDate),
      "PIC Customer": text(fa?.picCustomer), Notes: text(fa?.notes),
    } };
  }
  if (stage === "submit-sample") {
    const submission = order.sampleSubmissions?.at(-1);
    const event = latest(order, (record) => record.process === "sample_submitted");
    return { date: normalizeExportDate(submission?.submittedDate || event?.date || entered(order, ["Submit Sample", "Ready to Submit"])?.date) ?? "", values: {
      "Submission Date": text(submission?.submittedDate), "Submission Confirmed": submission || event ? "Yes" : "",
      "Recorded At": text(submission?.recordedAt ?? event?.date), "Updated By": text(event?.user),
    } };
  }
  if (stage === "sample-completed") {
    const event = latest(order, (record) => record.process === "sample_decision" && ["approve", "revision", "cancel"].includes(record.status));
    return { date: normalizeExportDate(event?.date || entered(order, ["Sample Decision", "Sample Completed"])?.date) ?? "", values: {
      Decision: text(event?.status), "Decision Date": normalizeExportDate(event?.date) ?? "", "Decision PIC": text(event?.pic),
      Notes: text(event?.remark), "Decision File": text(order.sampleAttachment?.name),
    } };
  }
  const closed = latest(order, (record) => record.process === "Closed Project" || record.process === "sample_decision" && record.status === "cancel");
  const last = order.processHistory.at(-1);
  return { date: normalizeExportDate(closed?.date ?? order.updatedAt) ?? "", values: {
    "Final Status": order.workflow.currentStatus === "cancelled" ? "Cancelled" : "Completed",
    "Completion Date": normalizeExportDate(closed?.date ?? order.updatedAt) ?? "", "Last Process": text(last?.process), "Last Process Date": normalizeExportDate(last?.date) ?? "",
  } };
}

/** Receives the same filtered, unpaginated orders shown by its table. */
export function buildClosingExportReport(orders: readonly Order[], stage: ClosingExportStage): DateRangeExportReport {
  const seen = new Set<string>();
  const rows: DatedExportRow[] = [];
  orders.forEach((order) => {
    if (seen.has(order.id)) return;
    seen.add(order.id);
    const process = processValues(order, stage);
    rows.push({ id: order.id, date: process.date, values: {
      "No.": String(rows.length + 1), "Sample Number / Project Code": text(order.no), Customer: text(order.customer),
      Product: text(order.product), "PIC / Designer": text(order.pic),
      "Preparation Type": order.workflow.preparationType === "offset" ? "Offset" : "Converting",
      "Project Status": order.workflow.currentStatus === "cancelled" ? "Cancelled" : order.workflow.currentStatus === "completed" ? "Completed" : "Active",
      "Process Status": text(order.status), Deadline: text(order.deadline), ...process.values,
    } });
  });
  return { fileStem: fileStems[stage], columns: [...generalColumns, ...extraColumns[stage]], rows };
}
