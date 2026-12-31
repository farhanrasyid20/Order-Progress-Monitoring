import { formatRecordedAt } from "@/lib/utils/detail-date";
import { selectedPreparationOrders } from "@/lib/workflow/shared/requirement-queue";
import { OffsetProjectDetails } from "../../../workspace/offset/shared/offset-project-details";
import { offsetPreparationStatusLabel } from "@/lib/workflow/workspace/offset/offset-preparation-status";
import type { Order, RequirementRecord, StandaloneRequirementKind } from "@/types/order";

export function DetailGrid({ fields }: { fields: [string, string | null | undefined, string?][] }) {
  return <dl className="incoming-detail-grid">
    {fields.map(([label, value, valueClassName]) => <div key={label}>
      <dt>{label}</dt><dd className={valueClassName}>{label === "Recorded At" ? formatRecordedAt(value) : value?.trim() || "-"}</dd>
    </div>)}
  </dl>;
}

function RecordDetails({ record, kind, cancelled = false }: { record: RequirementRecord; kind: StandaloneRequirementKind; cancelled?: boolean }) {
  return <DetailGrid fields={[
    [kind === "tooling" ? "Tooling Type" : "Requirement Type", record.requirementType],
    ["Status", cancelled ? "Cancelled" : offsetPreparationStatusLabel(record.status)],
    ["Order By / PIC", record.requestedBy],
    ["Order Date", record.orderDate],
    ["Expected Arrival Date", record.expectedDate],
    ["Received Date", record.arrivalDate],
    ["Supplier / Vendor", record.supplier],
    ["Invoice Number", record.invoiceNumber],
    ["Price (IDR)", record.price],
    ["Remark", record.remark],
  ]} />;
}

export function RequirementDetails({ order, kind, showProject = true, showPrevious = true }: { order: Order; kind: StandaloneRequirementKind; showProject?: boolean; showPrevious?: boolean }) {
  const records = kind === "tooling" ? order.toolingOrders : order.rubberOrders;
  const latest = records.at(-1);
  const label = kind === "tooling" ? "Tooling" : "Rubber";
  const preparationLabel = selectedPreparationOrders(order)
    .map((preparationKind) => preparationKind === "tooling" ? "Order Tooling" : "Order Rubber")
    .join(" + ") || "-";

  return <>
    {showProject && order.workflow.preparationType === "offset" ? <OffsetProjectDetails order={order} /> : null}
    {showProject && order.workflow.preparationType !== "offset" ? <section className="requirement-detail-section" aria-label="Project information">
      <h3>Project Information</h3>
      <DetailGrid fields={[
        ["Sample Number", order.no], ["Customer", order.customer],
        ["Product / Component", order.product], ["Material", order.material],
        ["Description", order.description], ["Designer / PIC", order.pic],
        ["Project Date", order.projectDate], ["Deadline", order.deadline],
        ["Preparation", preparationLabel],
        ["Forwarded to Material Request / MI", (kind === "tooling" ? order.workflow.toolingForwarded : order.workflow.rubberForwarded) ? "Yes" : "No"],
      ]} />
      {order.workflow.drawingLink ? <a className="drawing-link" href={order.workflow.drawingAssetId ? `${order.workflow.drawingLink}?preview=1` : order.workflow.drawingLink} target="_blank" rel="noopener noreferrer">Open Drawing</a> : null}
    </section> : null}
    <section className="requirement-detail-section" aria-label={`${label} input details`}>
      <h3>{label} Details — Latest Input</h3>
      {latest ? <RecordDetails record={latest} kind={kind} cancelled={order.workflow.currentStatus === "cancelled"} /> : (
        <div className="material-details-empty" role="status">
          <p>No {label.toLowerCase()} details have been recorded.</p>
        </div>
      )}
    </section>
    {showPrevious && records.length > 1 ? <section className="requirement-detail-section">
      <h3>Previous {label} Inputs</h3>
      {records.slice(0, -1).reverse().map((record) => <details key={record.sequence} className="requirement-detail-version">
        <summary>Input #{record.sequence} / {record.requirementType} / {offsetPreparationStatusLabel(record.status)}</summary>
        <RecordDetails record={record} kind={kind} />
      </details>)}
    </section> : null}
  </>;
}
