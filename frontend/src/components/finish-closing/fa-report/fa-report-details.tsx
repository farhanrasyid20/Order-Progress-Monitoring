"use client";

import { useState } from "react";
import type { FaAttachment, Order } from "@/types/order";
import { DetailGrid } from "../../shared/workflow/details/requirement-details";
import { Button } from "@/components/ui/button";
import { canReactivateFaReport, downloadFaAttachment, legacyFaReportInput } from "@/lib/workflow/finish-closing/fa-report/fa-report";
import { loadProjectFaFiles } from "@/lib/api/closing-files";
import { openAttachmentBlob, openPrivateAttachment } from "@/lib/api/attachment-preview";
import { AttachmentRow } from "@/components/ui/attachment-group";

export function FaReportDetails({ order, onReactivate }: { order: Order; onReactivate?: (expectedUpdatedAt: string) => string | Promise<string> }) {
  const [error, setError] = useState("");
  const report = order.faReport;
  const open = async (file: FaAttachment, preview: boolean) => {
    setError("");
    const tab = preview && !file.assetId ? window.open("", "_blank") : null;
    try {
      if (file.assetId) await openPrivateAttachment(`/projects/${encodeURIComponent(order.id)}/fa-files/${encodeURIComponent(file.assetId)}`, file.name, preview);
      else {
        const saved = (await loadProjectFaFiles(order.id, report)).find((item) => item.id === file.id);
        if (!saved) throw new Error("File not found.");
        if (!preview) downloadFaAttachment(saved);
        else {
          const bytes = Uint8Array.from(atob(saved.base64), (character) => character.charCodeAt(0));
          await openAttachmentBlob(new Blob([bytes], { type: saved.mimeType }), saved.name, true, tab);
        }
      }
    } catch { tab?.close(); setError("The saved file could not be opened."); }
  };
  const latest = legacyFaReportInput(order);
  return <section className="requirement-detail-section" aria-label="FA Report - Latest Input">
    <h3>FA Report - Latest Input</h3>
    {report ? <>
      <DetailGrid fields={[
        ["IIB Part Code", report.iibPartCode], ["Number FA", report.numberFa], ["Customer", order.mainData.custName || order.customer],
        ["Submission Date", report.submissionDate], ["Submission Status", report.submissionStatus], ["PIC", report.pic],
        ["Return Status", report.returnStatus], ...(report.returnStatus === "Returned" ? [["Return Date", report.returnDate] as [string, string | null]] : []),
        ["PIC Customer", report.picCustomer], ["Notes", report.notes], ["Recorded At", report.recordedAt], ["Updated By", report.updatedBy],
      ]} />
      <h4>FA Report Files ({report.attachments.length})</h4>
      {report.attachments.map((file) => <AttachmentRow key={file.id}
        item={{ ...file, status: "Current" }} onPreview={() => void open(file, true)} onDownload={() => void open(file, false)} />)}
      {onReactivate && canReactivateFaReport(order) ? <Button type="button" onClick={() => { void Promise.resolve(onReactivate(order.updatedAt)).then(setError); }}>Reactivate FA Report</Button> : null}
      {error ? <p className="project-form-error" role="alert">{error}</p> : null}
    </> : latest ? <DetailGrid fields={[
      ["PIC", latest.pic], ["FA Report Number", latest.numberFa],
      ["Notes", latest.notes], ["Recorded At", latest.recordedAt], ["Updated By", latest.updatedBy],
    ]} /> : <div className="material-details-empty" role="status"><p>No FA report input has been recorded.</p></div>}
  </section>;
}
