import type { FaAttachmentInput, FaReportRecord, FaReportValues, Order, ProjectRole, SampleAttachmentInput, WorkflowStage } from "@/types/order";
import { readSampleAttachment, validateSampleAttachment } from "../../../storage/sample-attachment";

export const FA_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

export function validateFaAttachment(file: SampleAttachmentInput) {
  return validateSampleAttachment(file, FA_ATTACHMENT_MAX_BYTES);
}

export function readFaAttachment(file: File) {
  return readSampleAttachment(file, FA_ATTACHMENT_MAX_BYTES);
}

export function downloadFaAttachment(file: SampleAttachmentInput) {
  const decoded = atob(file.base64);
  const bytes = new Uint8Array(decoded.length);
  for (let index = 0; index < decoded.length; index++) bytes[index] = decoded.charCodeAt(index);
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = file.name;
  try { link.click(); }
  finally { window.setTimeout(() => URL.revokeObjectURL(url), 30_000); }
}

export function canManageFaReport(role: ProjectRole) {
  return role === "qc" || role === "superadmin";
}

export function isFinishing(order: Order) {
  return ["fa-report", "submit-sample"].includes(order.stage) && !["completed", "cancelled"].includes(order.workflow.currentStatus);
}

export function isFaUpdateOnly(order: Order) {
  return order.stage === "completed" && order.workflow.currentStatus === "completed" && order.finishing?.faUpdateOnly === true && order.faReport?.returnStatus === "Not return";
}

export function canReactivateFaReport(order: Order) {
  return order.stage === "completed" && order.workflow.currentStatus === "completed" && order.faReport?.returnStatus === "Not return" && !order.finishing?.faUpdateOnly;
}

export function canEditClosingStage(order: Order, stage: WorkflowStage) {
  if (stage === "fa-report") return isFaUpdateOnly(order) || (isFinishing(order) && !order.finishing?.faCompleted);
  if (stage === "submit-sample") return isFinishing(order) && !order.finishing?.sampleSubmitted;
  return order.stage === stage && !["completed", "cancelled"].includes(order.workflow.currentStatus);
}

export function validFaDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function validateFaReport(values: FaReportValues, files: readonly FaAttachmentInput[], updateOnly: boolean) {
  if (!values || !Array.isArray(files) || ![values.iibPartCode, values.numberFa, values.pic, values.picCustomer, values.notes].every((value) => typeof value === "string")) return "Enter valid FA Report information.";
  if (values.submissionStatus !== "Submitted" || !["Pending", "Returned", "Not return"].includes(values.returnStatus)) return "Select valid submission and return statuses.";
  if (updateOnly && values.returnStatus !== "Returned") return "Select Returned to complete the FA Report update.";
  if (!values.numberFa.trim() || !values.pic.trim() || !validFaDate(values.submissionDate)) return "Complete Number FA, Submission Date and PIC.";
  if (values.returnStatus === "Returned" && !validFaDate(values.returnDate)) return "Enter a valid Return Date.";
  if (!files.length) return "Add at least one FA Report file.";
  const ids = new Set<string>();
  const names = new Set<string>();
  for (const file of files) {
    const error = validateFaAttachment(file);
    if (error) return error;
    if (typeof file.id !== "string" || !file.id || ids.has(file.id) || names.has(file.name)) return "Resolve duplicate file names using Replace File.";
    ids.add(file.id);
    names.add(file.name);
  }
  return "";
}

export function faAttachmentMetadata(files: readonly FaAttachmentInput[]) {
  return files.map(({ id, name, size, mimeType }) => ({ id, name, size, mimeType }));
}

/** Add is idempotent for the same file. A conflicting name needs explicit replacement. */
export function addFaFiles(existing: readonly FaAttachmentInput[], incoming: readonly FaAttachmentInput[]): FaAttachmentInput[] {
  const result = [...existing];
  for (const file of incoming) {
    const same = result.find((item) => item.name === file.name);
    if (same) {
      if (same.base64 === file.base64) continue;
      throw new Error(`A different file named ${file.name} already exists. Use Replace File or Replace All Files.`);
    }
    result.push(file);
  }
  return result;
}

export function editFaFiles(existing: readonly FaAttachmentInput[], incoming: readonly FaAttachmentInput[], mode: "add" | "all" | "replace", id?: string) {
  if (mode === "add") return addFaFiles(existing, incoming);
  if (mode === "all") {
    return addFaFiles([], incoming.map((file) => existing.find((previous) => previous.name === file.name && previous.base64 === file.base64) ?? file));
  }
  if (!id || incoming.length !== 1 || !existing.some((file) => file.id === id)) throw new Error("Select one file to replace.");
  const replacement = { ...incoming[0], id };
  if (existing.some((file) => file.id !== id && file.name === replacement.name)) throw new Error("This file name is already in the attachment list.");
  return existing.map((file) => file.id === id ? replacement : file);
}

export function normalizeFaReport(report: FaReportRecord | undefined): FaReportRecord | undefined {
  if (!report) return undefined;
  if (Array.isArray(report.attachments)) return report;
  const file = report.attachment;
  return { ...report, attachments: file && !validateFaAttachment(file) ? faAttachmentMetadata([{ ...file, id: "legacy-fa-file" }]) : [] };
}

export function legacyFaReportInput(order: Order) {
  const latest = order.processHistory.filter((record, index, history) =>
    record.process === "handoff_details_updated" &&
    (!record.source || !order.requirementBranch || record.source === order.requirementBranch) &&
    (record.stage === "fa-report" || (!record.stage && ["Ready to Submit", "Submit Sample"].includes(history[index + 1]?.process)))
  ).at(-1);
  const reference = latest?.remark.match(/^FA Report:\s*(.*?)(?: - |$)/);
  return latest ? { numberFa: reference?.[1] ?? "", pic: latest.pic ?? "", notes: reference ? latest.remark.slice(reference[0].length) : latest.remark, recordedAt: latest.date, updatedBy: latest.user } : undefined;
}
