"use client";

import { useState } from "react";
import { WorkflowStageView } from "@/components/shared/workflow/views/workflow-stage-view";
import { Button } from "@/components/ui/button";
import type { IconName } from "@/components/ui/icon";
import type { WorkflowStage } from "@/types/order";
import { canEditOffsetPrinting, hasCurrentOffsetCompletion, offsetToolingEditAccess } from "@/lib/workflow/workspace/offset/offset-readiness";
import { canEditOffsetVarnish, hasValidOffsetVarnishCompletion } from "@/lib/workflow/workspace/offset/offset-preparation";
import { OffsetStageModal } from "./offset-stage-modal";
import { OffsetPrepressModal } from "./offset-prepress-modal";
import { OffsetToolingAddModal, OffsetToolingEditModal, OffsetPreparationLockedDialog } from "./offset-tooling-management-modals";
import { OffsetVarnishModal } from "./offset-varnish-modal";
import { OffsetCompletedPreparationDialog } from "./offset-continue-confirmation";
import type { QueueTableFilterConfig, WorkflowEditModalRenderProps } from "@/components/shared/workflow/views/workflow-stage-view";

export type OffsetStageViewProps = {
  stage: Extract<
    WorkflowStage,
    "offset-prepress" | "offset-plate" | "offset-varnish" | "offset-press"
  >;
  title: string;
  copy: string;
  queueTitle: string;
  queueCopy: string;
  nextLabel: string;
  icon?: IconName;
  queueTableFilters?: QueueTableFilterConfig;
};

function renderToolingEditor({ order, onClose, onToolingSaved }: WorkflowEditModalRenderProps) {
  const access = offsetToolingEditAccess(order);
  if (access.kind === "locked") return <OffsetPreparationLockedDialog reason={access.reason} onClose={onClose} />;
  return <OffsetToolingEditModal order={order} onClose={onClose} onSaved={onToolingSaved} />;
}

/** Reuses one queue shell while retaining distinct Offset stages and handoffs. */
export function OffsetStageView({
  stage,
  title,
  copy,
  queueTitle,
  queueCopy,
  nextLabel,
  icon = "box",
  queueTableFilters,
}: OffsetStageViewProps) {
  const [isAddToolingOpen, setIsAddToolingOpen] = useState(false);
  return <>
    <WorkflowStageView
      stage={stage}
      title={title}
      copy={copy}
      icon={icon}
      summaryLanguage="en"
      queueTableFilters={queueTableFilters}
      queueTitle={queueTitle}
      queueCopy={queueCopy}
      pageAction={stage === "offset-plate" ? <Button type="button" icon="plus" onClick={() => setIsAddToolingOpen(true)}>Add Tooling</Button> : undefined}
      convertingTableFilter={stage === "offset-plate" ? "offset-tooling" : undefined}
      renderEditModal={stage === "offset-plate" ? renderToolingEditor : ({ order, onClose, onPreparationSaved }) => (
        stage === "offset-prepress"
          ? hasCurrentOffsetCompletion(order, "prepress")
            ? <OffsetCompletedPreparationDialog onClose={onClose} />
            : <OffsetPrepressModal order={order} onClose={onClose} onSaved={onPreparationSaved} />
          : stage === "offset-varnish"
            ? hasValidOffsetVarnishCompletion(order)
              ? <OffsetCompletedPreparationDialog onClose={onClose} />
              : canEditOffsetVarnish(order)
                ? <OffsetVarnishModal order={order} onClose={onClose} onSaved={onPreparationSaved} />
                : <OffsetPreparationLockedDialog reason="Block / Spot Varnish is unavailable for editing because its preparation is not active or its submitted plan is incomplete." onClose={onClose} />
            : canEditOffsetPrinting(order)
              ? <OffsetStageModal order={order} onClose={onClose} title={title} nextLabel={nextLabel} />
              : <OffsetPreparationLockedDialog reason="Press / Printing cannot be edited until all required preparations are complete, or after the project has continued to QC." onClose={onClose} />
      )}
    />
    {isAddToolingOpen ? <OffsetToolingAddModal onClose={() => setIsAddToolingOpen(false)} /> : null}
  </>;
}
