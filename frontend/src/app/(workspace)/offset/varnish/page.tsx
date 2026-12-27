"use client";

import { OffsetStageView } from "../components/index";
import type { QueueTableFilterConfig } from "@/components/shared/workflow/views/workflow-stage-view";
import { preparationOrderFormStatus } from "@/lib/workflow/workspace/offset/offset-preparation-status";
import { offsetQueueStatusFilter } from "@/lib/workflow/workspace/offset/offset-queue";

const varnishFilters: QueueTableFilterConfig = {
  searchPlaceholder: "Search Sample Number, customer, product, varnish, or coating...",
  matchesSearch: (order, query) => !query || [order.no, order.customer, order.product, order.mainData.varnish, order.mainData.coatingSide].some((value) => value?.toLowerCase().includes(query)),
  filters: [
    { key: "varnish", label: "Varnish", valuesFor: (orders) => orders.map((order) => order.mainData.varnish ?? ""), matches: (order, value) => order.mainData.varnish === value },
    { key: "coatingSide", label: "Coating Side", valuesFor: (orders) => orders.map((order) => order.mainData.coatingSide ?? ""), matches: (order, value) => order.mainData.coatingSide === value },
    offsetQueueStatusFilter("offset-varnish", {
      labels: { ordered: "Ordered", received: "Received", completed: "Completed", cancelled: "Cancelled" },
      statusForRecord: (order) => preparationOrderFormStatus(order.offsetVarnish?.status),
    }),
  ],
};

export default function OffsetVarnishPage() {
  return (
    <OffsetStageView
      stage="offset-varnish"
      title="Block / Spot Varnish"
      copy="Monitor Block / Spot Varnish readiness independently alongside Material and Tooling."
      queueTitle="Block / Spot Varnish Queue"
      queueCopy="Submitted Varnish monitoring requirements for Offset projects"
      nextLabel="Press / Printing"
      queueTableFilters={varnishFilters}
    />
  );
}
