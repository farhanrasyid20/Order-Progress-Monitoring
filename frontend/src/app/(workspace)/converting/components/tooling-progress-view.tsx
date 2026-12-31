"use client";

import { useState } from "react";
import { useAuth } from "@/context/auth-provider";
import { InternToolingView } from "./intern-tooling-view";
import { StandaloneRequirementModal } from "./standalone-requirement-modal";
import { ToolingEditModal } from "./tooling-edit-modal";
import { Button } from "@/components/ui/button";
import { WorkflowStageView } from "@/components/shared/workflow/views/workflow-stage-view";
import { buildToolingExportReport } from "@/lib/export/date-range-export";

/** Queue for approved projects and standalone tooling orders. */
export function ToolingProgressView() {
  const { user } = useAuth();
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [toast, setToast] = useState("");

  if (user?.role === "Intern") return <InternToolingView />;

  return (
    <>
      <WorkflowStageView
        stage="tooling-progress"
        title="Order Tooling"
        copy="Manage tooling requirements for projects from Incoming Design."
        pageAction={
          <Button type="button" icon="plus" onClick={() => setIsAddModalOpen(true)}>
            Add Tooling
          </Button>
        }
        icon="settings"
        queueTitle="Order Tooling Queue"
        summaryLanguage="en"
        queueCopy="Projects with Tooling planned from Incoming Design"
        dateRangeExport={buildToolingExportReport}
        convertingTableFilter="tooling"
        renderEditModal={({ order, onClose, onPreparationSaved }) => (
          <ToolingEditModal order={order} onClose={onClose} onSaved={(completed) => onPreparationSaved?.(completed ? "continue" : "draft")} />
        )}
      />

      {isAddModalOpen ? (
        <StandaloneRequirementModal kind="tooling" onClose={() => setIsAddModalOpen(false)} onSaved={(completed) => {
          setToast(completed ? "Tooling order was completed." : "Tooling draft was saved.");
          window.setTimeout(() => setToast(""), 3200);
        }} />
      ) : null}
      {toast && <div className="toast-message" role="status">{toast}</div>}
    </>
  );
}
