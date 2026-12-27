"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { downloadFaAttachment, editFaFiles, isFaUpdateOnly, legacyFaReportInput, readFaAttachment } from "@/lib/workflow/finish-closing/fa-report/fa-report";
import { loadFaFiles } from "@/lib/storage/fa-report-storage";
import type { FaAttachmentInput, FaReportValues, FaReturnStatus, Order } from "@/types/order";
import { useWorkflowOrders } from "../../../context/workflow-provider";

function FaFilePicker({ label, multiple = false, disabled, onSelect }: { label: string; multiple?: boolean; disabled: boolean; onSelect: (files: FileList | null) => void }) {
  return <label className="modal-field"><span>{label}</span>
    <span className={`project-file-picker${disabled ? " is-disabled" : ""}`}>
      <input type="file" multiple={multiple} disabled={disabled} onChange={(event) => { onSelect(event.target.files); event.target.value = ""; }} />
      <span className="project-file-button" aria-hidden="true"><Icon name="file" size={15} />{multiple ? "Select files" : "Select file"}</span>
      <span className="project-file-name" aria-hidden="true">No file selected</span>
    </span>
  </label>;
}

export function FaReportEditModal({ order, onClose }: { order: Order; onClose: () => void }) {
  const titleId = useId();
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
  useEffect(() => {
    let active = true;
    loadFaFiles(report).then((saved) => { if (active) setFiles(saved); }).catch(() => {
      if (active) { setLoadFailed(true); setError("Existing FA Report files could not be loaded. Close and reopen the form."); }
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [report]);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [busy, onClose]);

  const setField = <K extends keyof FaReportValues>(key: K, value: FaReportValues[K]) => setValues((current) => ({ ...current, [key]: value }));
  const selectFiles = async (selection: FileList | null, mode: "add" | "all" | "replace", id?: string) => {
    if (!selection?.length || loading || busy || loadFailed) return;
    setBusy(true); setError("");
    try {
      const incoming = await Promise.all(Array.from(selection, async (file) => ({
        ...await readFaAttachment(file), id: Array.from(crypto.getRandomValues(new Uint32Array(4)), (part) => part.toString(16)).join("-"),
      })));
      setFiles(editFaFiles(files, incoming, mode, id));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The selected files could not be read."); }
    finally { setBusy(false); }
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (loading || busy || loadFailed) return;
    setBusy(true); setError("");
    try {
      const result = await saveFaReport(order.id, values, files, order.updatedAt);
      if (result) setError(result); else onClose();
    } catch { setError("FA Report could not be saved. Try again."); }
    finally { setBusy(false); }
  };
  const disabled = loading || busy || loadFailed;
  return <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="modal-dialog modal-dialog-wide" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="modal-header"><div><h2 id={titleId}>Edit FA Report</h2><p>{order.no} / {order.product}</p></div><button type="button" className="modal-close" aria-label="Close FA Report" disabled={busy} onClick={onClose}><Icon name="close" size={18} /></button></header>
      <form className="modal-form" onSubmit={submit}>
        <div className="modal-form-grid">
          <div className="modal-field modal-field-full"><span>FA Report Files *</span>
            <div className="modal-form-grid">
              <FaFilePicker label="Add Files" multiple disabled={disabled} onSelect={(selection) => void selectFiles(selection, "add")} />
              <FaFilePicker label="Replace All Files" multiple disabled={disabled} onSelect={(selection) => void selectFiles(selection, "all")} />
            </div>
            <small className="file-picker-hint">Maximum 10 MB per file.</small>
            {loading ? <p role="status">Loading saved files...</p> : null}
            <div className="modal-form-grid">{files.map((file) => <div className="modal-field" key={file.id}>
              <a className="drawing-link" href="#" onClick={(event) => { event.preventDefault(); try { downloadFaAttachment(file); } catch { setError("The selected file could not be downloaded."); } }}>{file.name}</a>
              <FaFilePicker label={`Replace File — ${file.name}`} disabled={disabled} onSelect={(selection) => void selectFiles(selection, "replace", file.id)} />
              <Button type="button" variant="secondary" disabled={disabled} onClick={() => setFiles((current) => current.filter((item) => item.id !== file.id))}>Remove File</Button>
            </div>)}</div>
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
