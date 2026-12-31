import type { Order } from "@/types/order";
import { formatRecordedAt } from "@/lib/utils/detail-date";
import { DetailGrid } from "../../shared/workflow/details/requirement-details";

function entries(value: unknown, prefix = ""): [string, string][] {
  if (!value || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, item]) => {
    const fieldLabel = key.replace(/([A-Z])/g, " $1").replace(/^./, (letter) => letter.toUpperCase());
    const label = [prefix, fieldLabel].filter(Boolean).join(" / ");
    if (item && typeof item === "object") return entries(item, label);
    return [[label, item == null || item === "" ? "-" : String(item)] as [string, string]];
  });
}

export function QcRevisionHistory({ order }: { order: Order }) {
  if (!order.qcRevisions?.length) return null;
  return <section className="requirement-detail-section" aria-label="Revision history">
    <h3>Revision History</h3>
    {order.qcRevisions.map((revision, index) => {
      const previousFields = entries(revision.previousData);
      return <details className="requirement-detail-version qc-revision-version" key={`${revision.date}-${index}`}>
        <summary>{revision.source === "sample-decision" ? "Sample Decision" : "QC Check"} / {revision.label} / {formatRecordedAt(revision.date)} / {revision.user}</summary>
        <DetailGrid fields={[["Revision Notes", revision.notes]]} />
        <h4>Data Before Revision</h4>
        {previousFields.length ? <DetailGrid fields={previousFields} /> : <div className="material-details-empty" role="status"><p>No previous data recorded.</p></div>}
      </details>;
    })}
  </section>;
}
