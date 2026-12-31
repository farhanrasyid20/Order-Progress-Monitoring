"use client";

import { useEffect, useId, useState } from "react";
import { useRouter } from "next/navigation";
import { useWorkflowOrders } from "@/context/workflow-provider";
import { drawingRequiredEvent, isDrawingRequired, openIncomingDrawingEvent } from "@/lib/workflow/shared/drawing-required";
import { Button } from "@/components/ui/button";
import { useModalFocus } from "@/hooks/use-modal-focus";

export function DrawingRequiredAlert() {
  const router = useRouter();
  const dialogId = useId();
  const { orders, currentUserRole } = useWorkflowOrders();
  const [projectId, setProjectId] = useState<string | null>(null);
  const [permissionMessage, setPermissionMessage] = useState(false);
  useEffect(() => {
    const open = (event: Event) => {
      const id = (event as CustomEvent<{ projectId: string }>).detail?.projectId;
      if (id) { setProjectId(id); setPermissionMessage(false); }
    };
    window.addEventListener(drawingRequiredEvent, open);
    return () => window.removeEventListener(drawingRequiredEvent, open);
  }, []);
  const project = orders.find((order) => order.id === projectId);
  useModalFocus(dialogId, Boolean(project && isDrawingRequired(project)));
  useEffect(() => {
    if (!projectId) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setProjectId(null); }
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [projectId]);
  if (!project || !isDrawingRequired(project)) return null;
  const offset = project.workflow.preparationType === "offset";
  const canUpload = ["design", "superadmin"].includes(currentUserRole);
  return <div className="modal-backdrop drawing-required-backdrop" role="presentation">
    <section id={dialogId} className="modal-dialog" role="alertdialog" aria-modal="true" aria-labelledby="drawing-required-title" tabIndex={-1}>
      <header className="modal-header"><div><h2 id="drawing-required-title">Drawing Required</h2>
        <p>{project.no} / {project.product}</p></div></header>
      <div className="modal-form"><p>All preparation requirements have been completed. Please upload a Drawing before proceeding to {offset ? "Press / Printing" : "Sample Progress"}.</p>
        {permissionMessage ? <p role="status">Drawing must be uploaded by an authorized Designer or Superadmin.</p> : null}
        <footer className="modal-actions"><Button type="button" variant="secondary" autoFocus onClick={() => setProjectId(null)}>Later</Button>
          <Button type="button" onClick={() => {
            if (!canUpload) { setPermissionMessage(true); return; }
            setProjectId(null);
            if (window.location.pathname === "/orders") {
              window.dispatchEvent(new CustomEvent(openIncomingDrawingEvent, { detail: { projectId: project.id } }));
            } else router.push(`/orders?drawingProject=${encodeURIComponent(project.id)}`);
          }}>Upload Now</Button></footer>
      </div>
    </section>
  </div>;
}
