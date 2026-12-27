"use client";

import { WorkflowStageView } from "@/components/shared/workflow/views/workflow-stage-view";
import { OffsetMaterialRequestModal } from "./offset-material-request-modal";
import { OffsetCompletedPreparationDialog } from "./offset-continue-confirmation";
import { hasCurrentOffsetCompletion } from "@/lib/workflow/workspace/offset/offset-readiness";
import { offsetQueueStatusFilter } from "@/lib/workflow/workspace/offset/offset-queue";
import type { QueueTableFilterConfig } from "@/components/shared/workflow/views/workflow-stage-view";

const offsetMaterialFilters: QueueTableFilterConfig = {
  searchPlaceholder: "Search Sample Number, customer, product, material, or MI number...",
  matchesSearch: (order, query) => !query || [order.no, order.customer, order.product, order.material, order.mainData.boardQua, order.materialRequests.at(-1)?.miNumber].some((value) => value?.toLowerCase().includes(query)),
  filters: [
    offsetQueueStatusFilter("offset-material-request", {
      key: "miStatus",
      label: "MI Status",
      labels: { draft: "Draft", requested: "Requested", released: "Released", received: "Received", on_hold: "On Hold", completed: "Completed", cancelled: "Cancelled" },
      statusForRecord: (order) => order.materialRequests.at(-1)?.status ?? "draft",
    }),
    { key: "material", label: "Material", valuesFor: (orders) => orders.map((order) => order.materialRequests.at(-1)?.material || order.material), matches: (order, value) => (order.materialRequests.at(-1)?.material || order.material) === value },
  ],
};

/** Offset's MI queue is separate from the Converting material queue. */
export function OffsetMaterialRequestView() {
  return (
    <WorkflowStageView
      stage="offset-material-request"
      title="Offset Material / Create MI"
      copy="Manage MI records and material readiness independently from other Offset preparation branches."
      icon="box"
      summaryLanguage="en"
      queueTableFilters={offsetMaterialFilters}
      queueTitle="Offset Material Queue"
      queueCopy="Offset projects handed off from Prepress"
      renderEditModal={({ order, onClose, onPreparationSaved }) => hasCurrentOffsetCompletion(order, "material")
        ? <OffsetCompletedPreparationDialog onClose={onClose} />
        : <OffsetMaterialRequestModal order={order} onClose={onClose} onSaved={onPreparationSaved} />}
    />
  );
}
