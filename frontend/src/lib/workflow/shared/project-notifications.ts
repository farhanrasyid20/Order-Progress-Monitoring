import { canAccessPath } from "@/lib/auth/auth";
import type { UserRole } from "@/app/(system)/users/components/user-table";
import type { Order, ProcessHistoryRecord, WorkflowStage } from "@/types/order";

export type ProjectNotification = { id: string; title: string; message: string; date: string; href: string };

const stageRoutes: Partial<Record<WorkflowStage, string>> = {
  order: "/orders", "design-incoming": "/orders", "design-progress": "/orders", "review-approval": "/orders",
  "converting-design": "/orders", "converting-production": "/orders", "tooling-progress": "/converting/tooling-progress",
  "rubber-order-setting": "/converting/rubber-order-setting", "material-request": "/converting/material-request",
  "sample-progress": "/converting/sample", "offset-design": "/orders", "offset-prepress": "/offset/prepress",
  "offset-material-request": "/offset/material", "offset-plate": "/offset/plate", "offset-varnish": "/offset/varnish",
  "offset-press": "/offset/press", "quality-control": "/quality-control", "fa-report": "/fa-report",
  "submit-sample": "/submit-sample", "sample-completed": "/after-sample", completed: "/history-archive",
};

const processStages: Record<string, WorkflowStage> = {
  new_project: "order", version_up: "order", project_updated: "order", incoming_preparation: "order",
  tooling_requirement: "tooling-progress", standalone_tooling_order: "tooling-progress",
  rubber_requirement: "rubber-order-setting", standalone_rubber_order: "rubber-order-setting",
  material_request: "material-request", sample_progress: "sample-progress", sample_decision: "sample-completed",
  offset_prepress: "offset-prepress", offset_material: "offset-material-request", offset_tooling: "offset-plate",
  offset_varnish: "offset-varnish", offset_printing_routed: "offset-press",
  "New Project": "order", "Incoming Design": "order", "Progress Drawing": "design-progress",
  "Review Drawing Status": "review-approval", "Order Tooling": "tooling-progress", "Order Rubber": "rubber-order-setting",
  "Request Material / Create MI": "material-request", "Sample Process": "sample-progress", "Prepress": "offset-prepress",
  "Offset Material / Create MI": "offset-material-request", "Tooling / Plate": "offset-plate",
  "Block / Spot Varnish": "offset-varnish", "Press / Printing": "offset-press", "QC Checking": "quality-control",
  "FA Report": "fa-report", "Submit Sample": "submit-sample", "Sample Decision": "sample-completed", "Closed Project": "completed",
};

function routeFor(stage: WorkflowStage | undefined, role: UserRole) {
  if (!stage) return undefined;
  const href = role === "Intern" && stage === "offset-plate" ? "/converting/tooling-progress" : stageRoutes[stage];
  return href && canAccessPath(role, href) ? href : undefined;
}

function eventStage(event: ProcessHistoryRecord): WorkflowStage | undefined {
  return event.stage ?? processStages[event.process];
}

/** Project history is already stored locally; only show events leading to routes this role can open. */
export function projectNotifications(orders: readonly Order[], role: UserRole): ProjectNotification[] {
  const notifications: ProjectNotification[] = [];
  for (const order of orders) {
    for (const [index, event] of order.processHistory.entries()) {
      if (event.process === "qc_revision" || (event.process === "sample_decision" && event.status === "revision")) continue;
      const href = routeFor(eventStage(event), role);
      if (!href || !Number.isFinite(Date.parse(event.date))) continue;
      notifications.push({ id: `${order.id}:event:${index}:${event.date}`, href, date: event.date,
        title: order.no, message: event.changeSummary?.trim() || `${event.process}: ${event.status}` });
    }
    for (const [index, revision] of (order.qcRevisions ?? []).entries()) {
      const href = routeFor(revision.target, role);
      if (!href || !Number.isFinite(Date.parse(revision.date))) continue;
      notifications.push({ id: `${order.id}:revision:${index}:${revision.date}`, href, date: revision.date,
        title: `${order.no} — Revision`, message: `${revision.label}: ${revision.notes.trim() || "Revision requested."}` });
    }
  }
  return notifications.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)).slice(0, 50);
}
