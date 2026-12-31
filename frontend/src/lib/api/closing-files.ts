import { apiBlob } from "./client";
import { loadFaFiles } from "../storage/fa-report-storage";
import type { FaAttachmentInput, FaReportRecord } from "@/types/order";

async function base64Of(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function loadProjectFaFiles(projectId: string, report: FaReportRecord | undefined): Promise<FaAttachmentInput[]> {
  if (!report) return [];
  if (!report.attachments.some((file) => file.assetId)) return loadFaFiles(report);
  if (report.attachments.some((file) => !file.assetId)) throw new Error("Incomplete server file list.");
  return Promise.all(report.attachments.map(async (file) => ({
    ...file,
    base64: await base64Of(await apiBlob(`/projects/${encodeURIComponent(projectId)}/fa-files/${encodeURIComponent(file.assetId!)}`)),
  })));
}
