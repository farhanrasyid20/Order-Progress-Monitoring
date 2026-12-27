"use client";

import { useState } from "react";
import type { Order } from "@/types/order";
import { DetailGrid } from "../../shared/workflow/details/requirement-details";
import { Button } from "@/components/ui/button";
import { canReactivateFaReport, downloadFaAttachment, legacyFaReportInput } from "@/lib/workflow/finish-closing/fa-report/fa-report";
import { loadFaFiles } from "@/lib/storage/fa-report-storage";

export function FaReportDetails({ order, onReactivate }: { order: Order; onReactivate?: (expectedUpdatedAt: string) => string }) {
  const [error, setError] = useState("");
  const report = order.faReport;
  const download = async (id: string) => {
    setError("");
    try {
      const file = (await loadFaFiles(report)).find((item) => item.id === id);
      if (!file) throw new Error("File not found.");
      downloadFaAttachment(file);
    } catch { setError("The saved file could not be downloaded."); }
  };
  const latest = legacyFaReportInput(order);
  return <section className="requirement-detail-section" aria-label="FA Report - Latest Input">
    <h3>FA Report - Latest Input</h3>
    {report ? <>
      <DetailGrid fields={[
        ["File Name", report.attachments.map((file) => file.name).join(", ")],
        ["IIB Part Code", report.iibPartCode], ["Number FA", report.numberFa], ["Customer", order.mainData.custName || order.customer],
        ["Submission Date", report.submissionDate], ["Submission Status", report.submissionStatus], ["PIC", report.pic],
        ["Return Status", report.returnStatus], ...(report.returnStatus === "Returned" ? [["Return Date", report.returnDate] as [string, string | null]] : []),
        ["PIC Customer", report.picCustomer], ["Notes", report.notes], ["Recorded At", report.recordedAt], ["Updated By", report.updatedBy],
      ]} />
      {report.attachments.map((file) => <div key={file.id}><Button type="button" variant="ghost" onClick={() => void download(file.id)}>Download {file.name}</Button></div>)}
      {onReactivate && canReactivateFaReport(order) ? <Button type="button" onClick={() => setError(onReactivate(order.updatedAt))}>Reactivate FA Report</Button> : null}
      {error ? <p className="project-form-error" role="alert">{error}</p> : null}
    </> : latest ? <DetailGrid fields={[
      ["PIC", latest.pic], ["FA Report Number", latest.numberFa],
      ["Notes", latest.notes], ["Recorded At", latest.recordedAt], ["Updated By", latest.updatedBy],
    ]} /> : <div className="material-details-empty" role="status"><p>No FA report input has been recorded.</p></div>}
  </section>;
}
