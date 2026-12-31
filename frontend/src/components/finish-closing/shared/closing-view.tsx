"use client";

import { ClosingStageView } from "./closing-stage-view";
import { WorkflowStageView } from "../../shared/workflow/views/workflow-stage-view";
import { SubmitSampleModal } from "../ready-to-submit/submit-sample-modal";
import { AfterSampleEditModal } from "@/app/(finish-closing)/after-sample/components/after-sample-edit-modal";
import { useAuth } from "@/context/auth-provider";
import { canAccessPath } from "@/lib/auth/auth";

type ClosingStage = "quality-control" | "fa-report" | "submit-sample" | "sample-completed";

export function ClosingView({ initialStage = "quality-control" }: { initialStage?: ClosingStage }) {
  const stage = initialStage;
  const { user } = useAuth();
  const route = { "quality-control": "/quality-control", "fa-report": "/fa-report", "submit-sample": "/submit-sample", "sample-completed": "/after-sample" }[stage];
  const canEdit = Boolean(user && canAccessPath(user.role, route));
  return <>
    {stage === "quality-control" ? <ClosingStageView key={stage} stage={stage} canEdit={canEdit} title="QC Checking" copy="Inspect Converting samples or Offset Press results before preparing the FA Report." queueTitle="QC Checking Queue" queueCopy="Results awaiting quality inspection" nextLabel="FA Report" referenceLabel="QC Number" referencePrefix="QC" icon="shield" language="en" /> : null}
    {stage === "fa-report" ? <ClosingStageView key={stage} stage={stage} canEdit={canEdit} title="FA Report" copy="Complete the First Article report alongside sample submission. Both processes must be complete before Sample Decision." queueTitle="FA Report Queue" queueCopy="Projects in finishing and reactivated FA Reports awaiting an update" nextLabel="Ready to Submit" referenceLabel="FA Report Number" referencePrefix="FA" icon="file" language="en" /> : null}
    {stage === "submit-sample" ? <WorkflowStageView key={stage} stage={stage} detailEditOnly canEditDetail={canEdit} title="Ready to Submit" copy="Record the sample submission date and confirm delivery alongside FA Report. Both processes must be complete before Sample Decision." icon="check" queueTitle="Samples Ready to Submit" queueCopy="Projects in finishing awaiting completion of both processes" summaryLanguage="en" editActionLabel="Submit Sample" renderEditModal={({ order, onClose }) => <SubmitSampleModal order={order} onClose={onClose} />} /> : null}
    {stage === "sample-completed" ? <WorkflowStageView key={stage} stage={stage} detailEditOnly canEditDetail={canEdit} title="Sample Decision" copy="Approve the sample, request revision at the selected processes, or cancel the project." icon="check" queueTitle="Sample Decision Queue" queueCopy="Submitted samples awaiting a decision" summaryLanguage="en" editActionLabel="Record Decision" renderEditModal={({ order, onClose }) => <AfterSampleEditModal order={order} onClose={onClose} />} /> : null}
  </>;
}
