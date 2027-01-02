"use client";

import { useEffect, useId, useState } from "react";
import { AttachmentDropzone, formatAttachmentSize } from "@/components/ui/attachment-group";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { api, csrf } from "@/lib/api/client";
import { buildImportTemplate, type ImportTemplateSchema } from "@/lib/workflow/workspace/incoming-design/import-template";

type ImportSchema = ImportTemplateSchema;
type PreviewRow = { row: number; mcNo: string; customer: string; partNo: string; component: string; preparationType: string; convertingRoute: string; status: "valid" | "invalid" | "duplicate"; errors: string[] };
type Preview = { hash: string; rows: PreviewRow[]; summary: { total: number; valid: number; invalid: number; duplicate: number } };

function requestError(error: unknown, fallback: string) {
  const details = (error as { details?: Record<string, string[]> })?.details;
  return details ? Object.values(details).flat().join("; ") : error instanceof Error ? error.message : fallback;
}

export function ImportProjectsModal({ onClose, onImported }: { onClose: () => void; onImported: () => Promise<void> }) {
  const titleId = useId();
  const [schema, setSchema] = useState<ImportSchema | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    api<{ data: ImportSchema }>("/projects/import/schema")
      .then((response) => { if (active) setSchema(response.data); })
      .catch(() => { if (active) setError("Import template could not be loaded."); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    const close = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [busy, onClose]);

  const choose = (selection: File[]) => {
    const selected = selection[0];
    if (!selected) return;
    setFile(selected); setPreview(null); setConfirmed(false); setError("");
  };
  const downloadTemplate = async () => {
    if (!schema) return;
    setBusy(true); setError("");
    try {
      const buffer = await buildImportTemplate(schema);
      const url = URL.createObjectURL(new Blob([new Uint8Array(buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const link = document.createElement("a"); link.href = url; link.download = "COTS_Import_Projects_Template.xlsx";
      document.body.appendChild(link); link.click(); link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch { setError("Template could not be generated."); }
    finally { setBusy(false); }
  };
  const previewFile = async () => {
    if (!file) return;
    setBusy(true); setError(""); setPreview(null); setConfirmed(false);
    try {
      if (!file.name.toLowerCase().endsWith(".xlsx") || (schema && file.size > schema.maxBytes)) throw new Error("Choose an .xlsx file within the size limit.");
      await csrf();
      const body = new FormData(); body.append("file", file);
      const response = await api<{ data: Preview }>("/projects/import/preview", { method: "POST", body });
      setPreview(response.data);
    } catch (cause) { setError(requestError(cause, "Preview failed.")); }
    finally { setBusy(false); }
  };
  const importValid = async () => {
    if (!file || !preview || !confirmed) return;
    const rows = preview.rows.filter((row) => row.status === "valid").map((row) => row.row);
    if (!rows.length) return;
    setBusy(true); setError("");
    let imported = false;
    try {
      await csrf();
      const body = new FormData(); body.append("file", file); body.append("confirmed", "1");
      rows.forEach((row, index) => body.append(`rows[${index}]`, String(row)));
      await api("/projects/import", { method: "POST", body });
      imported = true;
      await onImported(); onClose();
    } catch (cause) { setError(imported ? "Projects were imported, but the list could not refresh. Reload this page." : requestError(cause, "Import failed. Preview again, then retry.")); }
    finally { setBusy(false); }
  };

  return <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="modal-dialog import-projects-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="modal-header"><div><h2 id={titleId}>Import Projects</h2><p>Upload one Excel workbook. Each row becomes a Draft project after confirmation.</p></div>
        <button type="button" className="modal-close" aria-label="Close import" disabled={busy} onClick={onClose}><Icon name="close" size={18} /></button></header>
      <div className="modal-form import-projects-form"><div className="import-projects-body">
        <Button type="button" variant="secondary" disabled={!schema || busy} onClick={() => void downloadTemplate()}>Download Template</Button>
        <AttachmentDropzone label="Excel file" hint=".xlsx only, maximum 2 MB and 200 project rows." buttonLabel="Select File" disabled={busy} onSelect={choose} />
        {file ? <p className="import-file-meta" role="status"><strong>{file.name}</strong><span>{formatAttachmentSize(file.size)}</span></p> : null}
        {preview ? <>
          <div className="import-preview-summary" role="status"><span>Total Rows <strong>{preview.summary.total}</strong></span><span>Valid Rows <strong>{preview.summary.valid}</strong></span><span>Invalid Rows <strong>{preview.summary.invalid}</strong></span><span>Duplicate Rows <strong>{preview.summary.duplicate}</strong></span></div>
          <div className="table-wrap import-preview-scroll"><table className="data-table"><thead><tr><th>Excel Row</th><th>MC No</th><th>Customer Name</th><th>PartNo</th><th>Component</th><th>Preparation Type</th><th>Converting Method</th><th>Status</th><th>Errors</th></tr></thead>
            <tbody>{preview.rows.map((row) => <tr key={row.row}><td>{row.row}</td><td>{row.mcNo}</td><td>{row.customer}</td><td>{row.partNo}</td><td>{row.component}</td><td>{row.preparationType || "—"}</td><td>{row.convertingRoute === "by_design" ? "By Design" : row.convertingRoute === "by_production" ? "By Production" : "—"}</td><td><span className={`badge ${row.status === "valid" ? "badge-success" : row.status === "duplicate" ? "badge-warning" : "badge-danger"}`}>{row.status[0].toUpperCase() + row.status.slice(1)}</span></td><td>{row.errors.join("; ") || "—"}</td></tr>)}</tbody></table></div>
          {preview.summary.valid > 0 ? <label className="import-confirmation"><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} /><span>Confirm import of {preview.summary.valid} valid row(s). Invalid and duplicate rows will be skipped.</span></label> : null}
        </> : null}
        {error ? <p className="project-form-error" role="alert">{error}</p> : null}
      </div>
      <footer className="modal-actions import-projects-actions"><Button type="button" variant="secondary" disabled={busy} onClick={onClose}>Cancel</Button>
        <Button type="button" variant={preview ? "secondary" : "primary"} disabled={!file || busy} onClick={() => void previewFile()}>{preview ? "Refresh Preview" : "Preview Data"}</Button>
        {preview ? <Button type="button" disabled={!confirmed || !preview.summary.valid || busy} onClick={() => void importValid()}>Import Valid Rows</Button> : null}</footer></div>
    </section>
  </div>;
}
