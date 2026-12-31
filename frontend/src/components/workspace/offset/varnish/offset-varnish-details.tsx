import { DetailGrid } from "../../../shared/workflow/details/requirement-details";
import { OffsetProjectDetails } from "../shared/offset-project-details";
import { defaultOffsetPreparationStatus, offsetPreparationStatusLabel } from "@/lib/workflow/workspace/offset/offset-preparation-status";
import { hasValidOffsetVarnishCompletion } from "@/lib/workflow/workspace/offset/offset-preparation";
import type { Order } from "@/types/order";

const valueOrDash = (value: string | undefined) => value?.trim() || "-";

/** Read-only counterpart of the Varnish editor; no branch may be edited here. */
export function OffsetVarnishDetails({ order }: { order: Order }) {
  const cancelled = order.workflow.currentStatus === "cancelled";
  return <section className="requirement-detail-section" aria-label="Block / Spot Varnish Details">
    <h3>Block / Spot Varnish Details</h3>
    <OffsetProjectDetails order={order} />
    <DetailGrid fields={[
      ["Sample Number", valueOrDash(order.no)], ["MC No. / Code", valueOrDash(order.mainData.mcNo)],
      ["Customer", valueOrDash(order.customer)], ["Description / Component", valueOrDash(order.mainData.component ?? order.product)],
      ["PIC", valueOrDash(order.pic)], ["Target Completion Date", valueOrDash(order.deadline)],
      ["Varnish Type", valueOrDash(order.mainData.varnish)], ["Lamination", valueOrDash(order.mainData.lamination)],
      ["Coating Side", valueOrDash(order.mainData.coatingSide)], ["Varnish Status", cancelled ? "Cancelled" : offsetPreparationStatusLabel(order.offsetVarnish?.status ?? defaultOffsetPreparationStatus), !cancelled && hasValidOffsetVarnishCompletion(order) ? "offset-preparation-status-complete" : undefined],
      ["Remark", valueOrDash(order.offsetVarnish?.remark)],
    ]} />
  </section>;
}
