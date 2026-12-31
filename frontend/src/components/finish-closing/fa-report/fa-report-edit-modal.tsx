"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { useModalFocus } from "@/hooks/use-modal-focus";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { downloadFaAttachment, editFaFiles, isFaUpdateOnly, legacyFaReportInput, readFaAttachment } from "@/lib/workflow/finish-closing/fa-report/fa-report";
import { loadProjectFaFiles } from "@/lib/api/closing-files";
import { AttachmentDropzone, AttachmentRow } from "@/components/ui/attachment-group";
import { openAttachmentBlob } from "@/lib/api/attachment-preview";
import type { FaAttachmentInput, FaReportValues, FaReturnStatus, Order } from "@/types/order";
import { useWorkflowOrders } from "../../../context/workflow-provider";

export function FaReportEditModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const titleId = useId();
  useModalFocus(`${titleId}-dialog`);
  const { saveFaReport } = useWorkflowOrders();
  const report = order.faReport;
  const updateOnly = isFaUpdateOnly(order);
  const legacy = legacyFaReportInput(order);
  const [values, setValues] = useState<FaReportValues>(() => ({
    iibPartCode: report?.iibPartCode ?? "", numberFa: report?.numberFa ?? legacy?.numberFa ?? "",
    submissionDate: report?.submissionDate ?? "", submissionStatus: "Submitted",
    pic: report?.pic ?? legacy?.pic ?? "", returnStatus: report?.returnStatus ?? "Pending",
    returnDate: report?.returnDate ?? null, picCustomer: report?.picCustomer ?? "", notes: report?.notes ?? legacy?.notes ?? "",
  }));
  const [files, setFiles] = useState<FaAttachmentInput[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [replaceAll, setReplaceAll] = useState(false);
  const [replaceAllApplied, setReplaceAllApplied] = useState(false);
  useEffect(() => {
    let active = true;
    loadProjectFaFiles(order.id, report).then((saved) => { if (active) setFiles(saved); }).catch(() => {
      if (active) { setLoadFailed(true); setError("Existing FA Report files could not be loaded. Close and reopen the form."); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [report, order.id]);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [busy, onClose]);

  const setField = <K extends keyof FaReportValues>(key: K, value: FaReportValues[K]) => setValues((current) => ({ ...current, [key]: value }));
  const selectFiles = async (selection: File[], mode: "add" | "all" | "replace", id?: string) => {
    if (!selection.length || loading || busy || loadFailed) return;
    setBusy(true); setError("");
    try {
      const incoming = await Promise.all(selection.map(async (file) => ({
        ...await readFaAttachment(file), id: Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16)).join("-"),
      })));
      setFiles(editFaFiles(files, incoming, mode, id));
      setReplaceAllApplied(mode === "all");
      setReplaceAll(false);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The selected files could not be read."); }
    finally { setBusy(false); }
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading || busy || loadFailed) return;
    setBusy(true); setError("");
    try {
      const result = await saveFaReport(order.id, values, files, order.updatedAt, replaceAllApplied ? "replace_all" : undefined);
      if (result) setError(result); else onClose();
    } catch { setError("FA Report could not be saved. Try again."); }
    finally { setBusy(false); }
  };
  const disabled = loading || busy || loadFailed;
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section id={`${titleId}-dialog`} tabIndex={-1} className="modal-dialog modal-dialog-wide" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="modal-header"><div><h2 id={titleId}>Edit FA Report</h2><p>{order.no} / {order.product}</p></div><button type="button" className="modal-close" aria-label="Close FA Report" disabled={busy} onClick={onClose}><Icon name="close" size={18} /></button></header>
      <form className="modal-form" onSubmit={submit}>
        <div className="modal-form-grid">
          <div className="modal-field modal-field-full"><span>FA Report Files *</span>
            <AttachmentDropzone label={replaceAll ? "Replace All Files" : "Add Files"} multiple disabled={disabled}
              hint="Maximum 10 MB per file." onSelect={(selection) => void selectFiles(selection, replaceAll ? "all" : "add")} />
            <Button type="button" variant="secondary" disabled={disabled} onClick={() => setReplaceAll((current) => !current)}>
              {replaceAll ? "Cancel Replace All" : "Replace All Files"}
            </Button>
            {loading ? <p role="status">Loading saved files...</p> : null}
            <div>{files.map((file) => <AttachmentRow key={file.id}
              item={{ ...file, status: file.assetId ? "Saved" : "Ready to upload" }} disabled={disabled}
              onPreview={() => { try {
                const bytes = Uint8Array.from(atob(file.base64), (character) => character.charCodeAt(0));
                void openAttachmentBlob(new Blob([bytes], { type: file.mimeType }), file.name).catch(() => setError("The selected file could not be previewed."));
              } catch { setError("The selected file could not be previewed."); } }}
              onDownload={() => { try { downloadFaAttachment(file); } catch { setError("The selected file could not be downloaded."); } }}
              onReplace={(next) => void selectFiles([next], "replace", file.id)}
              onRemove={() => { setReplaceAllApplied(false); setFiles((current) => current.filter((item) => item.id !== file.id)); }} />)}</div>
          </div>
          <label className="modal-field modal-field-full"><span>File Name</span><textarea readOnly value={files.map((file) => file.name).join("\n")} rows={Math.max(2, Math.min(files.length, 5))} /></label>
          <label className="modal-field"><span>IIB Part Code</span><input disabled={busy} value={values.iibPartCode} onChange={(event) => setField("iibPartCode", event.target.value)} /></label>
          <label className="modal-field"><span>Number FA *</span><input disabled={busy} required value={values.numberFa} onChange={(event) => setField("numberFa", event.target.value)} /></label>
          <label className="modal-field"><span>Customer</span><input readOnly value={order.mainData.custName || order.customer} /></label>
          <label className="modal-field"><span>Submission Date *</span><input type="date" disabled={busy} required value={values.submissionDate} onChange={(event) => setField("submissionDate", event.target.value)} /></label>
          <label className="modal-field"><span>Submission Status</span><select disabled={busy} value={values.submissionStatus} onChange={() => setField("submissionStatus", "Submitted")}><option>Submitted</option></select></label>
          <label className="modal-field"><span>PIC *</span><input disabled={busy} required value={values.pic} onChange={(event) => setField("pic", event.target.value)} /></label>
          <label className="modal-field"><span>Return Status</span><select disabled={busy} value={values.returnStatus} onChange={(event) => { const status = event.target.value as FaReturnStatus; setValues((current) => ({ ...current, returnStatus: status, returnDate: status === "Returned" ? current.returnDate : null })); }}>
            {!updateOnly ? <option>Pending</option> : null}<option>Returned</option><option>Not return</option>
          </select></label>
          {values.returnStatus === "Returned" ? <label className="modal-field"><span>Return Date *</span><input type="date" disabled={busy} required value={values.returnDate ?? ""} onChange={(event) => setField("returnDate", event.target.value || null)} /></label> : null}
          <label className="modal-field"><span>PIC Customer</span><input disabled={busy} value={values.picCustomer} onChange={(event) => setField("picCustomer", event.target.value)} /></label>
          <label className="modal-field modal-field-full"><span>Notes</span><textarea disabled={busy} rows={4} value={values.notes} onChange={(event) => setField("notes", event.target.value)} /></label>
        </div>
        {error ? <p className="project-form-error" role="alert">{error}</p> : null}
        <footer className="modal-actions"><Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button><Button type="submit" icon="arrow" disabled={disabled}>{busy ? "Saving..." : updateOnly ? "Save Update" : "Save & Continue"}</Button></footer>
      </form>
    </section>
  </div>;
}
