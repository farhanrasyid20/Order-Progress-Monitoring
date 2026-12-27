import { offsetPrintingFields, waitingOffsetPrinting } from "@/lib/workflow/workspace/offset/offset-printing";
import { ProjectInformation } from "../../../shared/workflow/details/project-information";
import type { Order } from "@/types/order";
import { MaterialRequestRecordDetails } from "../../../shared/workflow/details/material-request-details";
import { DetailGrid } from "../../../shared/workflow/details/requirement-details";
import { OffsetToolingDetails } from "../tooling/offset-tooling-details";
import { isOffsetQueueCompleted } from "@/lib/workflow/workspace/offset/offset-queue";

export function OffsetPrepressDetails({ order, showMaterialRequest = false, showPlate = false, showVarnish = false, showPress = false, fullProjectInformation = false, highlightPreparation }: { order: Order; showMaterialRequest?: boolean; showPlate?: boolean; showVarnish?: boolean; showPress?: boolean; fullProjectInformation?: boolean; highlightPreparation?: "prepress" | "material" }) {
  const latest = order.processHistory.filter((record, index, history) =>
    record.process === "handoff_details_updated" &&
    (record.stage === "offset-prepress" || (!record.stage &&
      ["Material Request / MI", "Offset Material / Create MI", "Offset Material Request"].includes(history[index + 1]?.process)))
  ).at(-1);

  const latestVarnish = order.processHistory.filter((record, index, history) =>
    record.process === "handoff_details_updated" &&
    (record.stage === "offset-varnish" || (!record.stage && ["Press / Cetak", "Press / Printing"].includes(history[index + 1]?.process)))
  ).at(-1);

  const latestPress = order.processHistory.filter((record, index, history) =>
    record.process === "handoff_details_updated" &&
    (record.stage === "offset-press" || (!record.stage && ["QC Checking", "Quality Control"].includes(history[index + 1]?.process)))
  ).at(-1);

  const latestMaterial = order.materialRequests.filter(record => record.source === order.materialRequestSource).at(-1);
  const prepressClass = highlightPreparation === "prepress" && isOffsetQueueCompleted(order, "offset-prepress") ? "offset-preparation-status-complete" : undefined;
  const materialCompleted = highlightPreparation === "material" && isOffsetQueueCompleted(order, "offset-material-request");
  const cancelled = order.workflow.currentStatus === "cancelled";

  return <>
    <ProjectInformation order={order} full={fullProjectInformation} />
    <section className="requirement-detail-section" aria-label="Prepress Details">
      <h3>Prepress Details</h3>
      {order.offsetPrepress ? <DetailGrid fields={[
        ["MC No. / Code", order.mainData.mcNo || order.offsetPrepress.noJoPnCode],
        ["ID Plate", order.offsetPrepress.idPlate],
        ["Plate Type", order.offsetPrepress.plateType],
        ["FG Qty", order.offsetPrepress.fgQuantity],
        ["Proof Color", cancelled ? "Cancelled" : order.offsetPrepress.proofColor, prepressClass],
        ["Plot", cancelled ? "Cancelled" : order.offsetPrepress.plot, prepressClass],
        ["Plate", cancelled ? "Cancelled" : order.offsetPrepress.plate, prepressClass],
        ["Ink", cancelled ? "Cancelled" : order.offsetPrepress.ink, prepressClass],
        ["Remark", order.offsetPrepress.remark],
        ["Recorded At", order.offsetPrepress.recordedAt],
        ["Updated By", order.offsetPrepress.updatedBy],
      ]} /> : <div className="material-details-empty" role="status"><p>No prepress details have been recorded.</p></div>}
    </section>
    <section className="requirement-detail-section" aria-label="Prepress - Latest Input">
      <h3>Prepress - Latest Input</h3>
      {latest ? <DetailGrid fields={[
        ["PIC", latest.pic], ["Target Completion Date", latest.deadline],
        ["Process Notes", latest.remark], ["Recorded At", latest.date], ["Updated By", latest.user],
      ]} /> : <div className="material-details-empty" role="status"><p>No prepress input has been recorded.</p></div>}
    </section>
    {showMaterialRequest || showPlate || showVarnish || showPress ? <section className="requirement-detail-section" aria-label="Material Request / MI Details - Latest Input">
      <h3>Material Request / MI Details - Latest Input</h3>
      {latestMaterial ? <MaterialRequestRecordDetails record={latestMaterial} completed={materialCompleted} cancelled={cancelled} /> : <div className="material-details-empty" role="status"><p>No material request details have been recorded.</p></div>}
    </section> : null}
    {showPlate || showVarnish || showPress ? <section className="requirement-detail-section" aria-label="Tooling / Plate Details">
      <h3>Tooling / Plate Details</h3>
      <OffsetToolingDetails order={order} />
    </section> : null}
    {showVarnish || showPress ? <section className="requirement-detail-section" aria-label="Block / Spot Varnish - Latest Input">
      <h3>Block / Spot Varnish - Latest Input</h3>
      {latestVarnish ? <DetailGrid fields={[
        ["PIC", latestVarnish.pic], ["Target Completion Date", latestVarnish.deadline],
        ["Process Notes", latestVarnish.remark], ["Recorded At", latestVarnish.date], ["Updated By", latestVarnish.user],
      ]} /> : <div className="material-details-empty" role="status"><p>No block / spot varnish input has been recorded.</p></div>}
    </section> : null}
    {showPress ? <section className="requirement-detail-section" aria-label="Press / Printing - Latest Input">
      <h3>Press / Printing - Latest Input</h3>
      {order.offsetPrinting ? <DetailGrid fields={[
        ...offsetPrintingFields.map(([key, label]): [string, string] => [label, order.offsetPrinting?.statuses[key] ?? waitingOffsetPrinting()[key]]),
        ["Process Notes", order.offsetPrinting.notes], ["Recorded At", order.offsetPrinting.recordedAt], ["Updated By", order.offsetPrinting.updatedBy],
      ]} /> : latestPress ? <DetailGrid fields={[
        ["PIC", latestPress.pic], ["Target Completion Date", latestPress.deadline],
        ["Process Notes", latestPress.remark], ["Recorded At", latestPress.date], ["Updated By", latestPress.user],
      ]} /> : <div className="material-details-empty" role="status"><p>No press / printing input has been recorded.</p></div>}
    </section> : null}
  </>;
}
