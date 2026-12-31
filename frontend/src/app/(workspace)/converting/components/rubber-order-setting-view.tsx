"use client";

import { useState } from "react";
import { RubberEditModal } from "./rubber-edit-modal";
import { StandaloneRequirementModal } from "./standalone-requirement-modal";
import { Button } from "@/components/ui/button";
import { WorkflowStageView } from "@/components/shared/workflow/views/workflow-stage-view";
import { buildRubberExportReport } from "@/lib/export/date-range-export";

/** Queue for projects and standalone orders being configured for rubber. */
export function RubberOrderSettingView() {
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [toast, setToast] = useState("");

  return (
    <>
      <WorkflowStageView
        stage="rubber-order-setting"
        title="Order Rubber"
        copy="Manage rubber requirements and setting for projects from Incoming Design."
        summaryLanguage="en"
        pageAction={
          <Button type="button" icon="plus" onClick={() => setIsAddModalOpen(true)}>
            Add Rubber
          </Button>
        }
        icon="box"
        queueTitle="Order Rubber Queue"
        queueCopy="Projects with Rubber planned from Incoming Design"
        dateRangeExport={buildRubberExportReport}
        convertingTableFilter="rubber"
        renderEditModal={({ order, onClose, onPreparationSaved }) => (
          <RubberEditModal order={order} onClose={onClose} onSaved={(completed) => onPreparationSaved?.(completed ? "continue" : "draft")} />
        )}
      />

      {isAddModalOpen ? (
        <StandaloneRequirementModal kind="rubber" onClose={() => setIsAddModalOpen(false)} onSaved={(completed) => {
          setToast(completed ? "Rubber order was completed." : "Rubber draft was saved.");
          window.setTimeout(() => setToast(""), 3200);
        }} />
      ) : null}
      {toast && <div className="toast-message" role="status">{toast}</div>}
    </>
  );
}
