"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  createCsv,
  exportFileName,
  filterRowsByDateRange,
  normalizeExportDate,
  type DateRangeExportReport,
} from "@/lib/export/date-range-export";

export type DateRangeExportControlsProps = {
  report: DateRangeExportReport;
  onExported?: () => void;
  format?: "csv" | "xlsx";
  optionalDates?: boolean;
};

/** Compact date-range controls that export a report without depending on table state. */
export function DateRangeExportControls({
  report,
  onExported,
  format = "csv",
  optionalDates = false,
}: DateRangeExportControlsProps) {
  const [openDate, setOpenDate] = useState("");
  const [closeDate, setCloseDate] = useState("");
  const [message, setMessage] = useState("");

  const handleExport = async () => {
    const result = optionalDates ? (() => {
      const start = openDate ? normalizeExportDate(openDate) : null;
      const end = closeDate ? normalizeExportDate(closeDate) : null;
      if (openDate && !start || closeDate && !end) return { rows: [], error: "Open Month and Close Month must be valid dates." };
      if (start && end && start > end) return { rows: [], error: "Open Month cannot be later than Close Month." };
      return { rows: report.rows.filter((row) => {
        if (!start && !end) return true;
        const date = normalizeExportDate(row.date);
        return Boolean(date && (!start || date >= start) && (!end || date <= end));
      }) };
    })() : filterRowsByDateRange(report.rows, openDate, closeDate);

    if (result.error) {
      setMessage(result.error);
      return;
    }

    if (result.rows.length === 0) {
      setMessage(openDate || closeDate ? "No records found for the selected date range." : "No records found for the selected filters.");
      return;
    }

    if (format === "xlsx") {
      try {
        const ExcelJS = (await import("exceljs")).default;
        const workbook = new ExcelJS.Workbook();
        const sheet = workbook.addWorksheet("Export");
        sheet.columns = report.columns.map((column) => ({ header: column, key: column, width: result.rows.reduce(
          (width, row) => Math.min(48, Math.max(width, (row.values[column] ?? "").split("\n")[0].length + 2)),
          Math.max(16, column.length + 4),
        ) }));
        sheet.getRow(1).font = { bold: true };
        sheet.getRow(1).alignment = { vertical: "middle", wrapText: true };
        sheet.views = [{ state: "frozen", ySplit: 1 }];
        for (const [index, row] of result.rows.entries()) {
          const values: Record<string, string> = {};
          for (const column of report.columns) {
            const value = column === "No." ? String(index + 1) : row.values[column] ?? "";
            values[column] = /^[\s\u0000-\u001f]*[=+\-@]/.test(value) ? `'${value}` : value;
          }
          const excelRow = sheet.addRow(values);
          excelRow.alignment = { vertical: "top", wrapText: true };
          const lines = report.columns.reduce((max, column, columnIndex) => {
            const width = sheet.getColumn(columnIndex + 1).width ?? 16;
            return Math.max(max, ...values[column].split("\n").map((line) => Math.ceil(line.length / Math.max(1, width - 2)) || 1));
          }, 1);
          excelRow.height = Math.min(96, Math.max(18, lines * 15));
        }
        const buffer = await workbook.xlsx.writeBuffer();
        const blob = new Blob([new Uint8Array(buffer)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        const today = new Date();
        const localDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
        link.href = url;
        link.download = `${report.fileStem}_${localDate}.xlsx`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
        setMessage(`${result.rows.length} record${result.rows.length === 1 ? "" : "s"} exported.`);
        onExported?.();
      } catch {
        setMessage("Excel export failed. Please try again.");
      }
      return;
    }

    const blob = new Blob([`\uFEFF${createCsv(report.columns, result.rows)}`], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = exportFileName(report, openDate, closeDate);
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);

    setMessage(`${result.rows.length} record${result.rows.length === 1 ? "" : "s"} exported.`);
    onExported?.();
  };

  return (
    <div className="date-range-export" aria-label="Export date range">
      <label className="date-range-export-field">
        <span>Open Month</span>
        <input
          type="date"
          value={openDate}
          onChange={(event) => setOpenDate(event.target.value)}
          aria-label="Open Month"
        />
      </label>
      <label className="date-range-export-field">
        <span>Close Month</span>
        <input
          type="date"
          value={closeDate}
          onChange={(event) => setCloseDate(event.target.value)}
          aria-label="Close Month"
        />
      </label>
      <Button type="button" variant="secondary" icon="download" onClick={handleExport}>
        Export
      </Button>
      {message ? <span className="date-range-export-message" role="status">{message}</span> : null}
    </div>
  );
}

export default DateRangeExportControls;
