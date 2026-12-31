"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useWorkflowOrders } from "@/context/workflow-provider";
import { useAuth } from "@/context/auth-provider";
import { initialIssues } from "@/data/issues";
import { isActiveProject } from "@/lib/workflow/shared/active-project";
import { issueProjectInfo } from "@/lib/workflow/workspace/issue-log/issue-project";
import type { IssueFormValues, IssueRecord } from "@/types/issue";
import { api, csrf } from "@/lib/api/client";

type IssuesContextValue = {
  issues: IssueRecord[];
  saveIssue: (values: IssueFormValues, issueId?: number) => string | null | Promise<string | null>;
};

const IssuesContext = createContext<IssuesContextValue | null>(null);

/** Shared session state, matching the existing frontend-only order storage. */
export function IssuesProvider({ children }: { children: ReactNode }) {
  const { orders, backendProjectIds } = useWorkflowOrders();
  const { user } = useAuth();
  const [issues, setIssues] = useState<IssueRecord[]>(initialIssues);
  const [backendIssues, setBackendIssues] = useState<IssueRecord[]>([]);
  const backendIds = useMemo(() => new Set(backendProjectIds ?? []), [backendProjectIds]);
  useEffect(() => {
    const exportSessionIssues = () => window.dispatchEvent(new CustomEvent("cots:legacy-export-issues-result", { detail: issues }));
    window.addEventListener("cots:legacy-export-issues", exportSessionIssues);
    return () => window.removeEventListener("cots:legacy-export-issues", exportSessionIssues);
  }, [issues]);
  useEffect(() => {
    if (!backendProjectIds || user?.role !== "Superadmin") return;
    let active = true;
    api<{ data: { issues: IssueRecord[] } }>("/issues")
      .then((response) => { if (active) setBackendIssues(response.data.issues.map((issue) => ({ ...issue, backendId: issue.id, id: -issue.id }))); })
      .catch(() => { if (active) window.alert("Issue Log could not be loaded from the server."); });
    return () => { active = false; };
  }, [backendProjectIds, user?.role]);
  const saveIssue = useCallback((values: IssueFormValues, issueId?: number) => {
    const backendExisting = issueId === undefined ? undefined : backendIssues.find((issue) => issue.id === issueId);
    if (backendIds.has(values.incomingDesignId ?? "") || backendExisting) {
      return (async () => {
        try {
          await csrf();
          const path = backendExisting ? `/issues/${backendExisting.backendId}` : "/issues";
          const response = await api<{ data: { issue: IssueRecord } }>(path, {
            method: backendExisting ? "PUT" : "POST",
            body: JSON.stringify({ ...values, ...(backendExisting ? { expectedUpdatedAt: backendExisting.updatedAt } : {}) }),
          });
          const saved = response.data.issue;
          const mapped = { ...saved, backendId: saved.id, id: -saved.id };
          setBackendIssues((current) => backendExisting
            ? current.map((issue) => issue.id === backendExisting.id ? mapped : issue)
            : [mapped, ...current]);
          return null;
        } catch { return "Issue could not be saved to the server. Reload and try again."; }
      })();
    }
    const existing = issueId === undefined ? undefined : issues.find((issue) => issue.id === issueId);
    if (issueId !== undefined && !existing) return "Issue not found.";
    const project = orders.find((order) => order.id === values.incomingDesignId);
    const keepsExistingProject = existing && existing.incomingDesignId === values.incomingDesignId;
    if ((!existing || existing.incomingDesignId || values.incomingDesignId) && !project) return "Select an available Incoming Design project.";
    if (project && !isActiveProject(project) && !keepsExistingProject) return "This Incoming Design project is no longer active. Select an active project.";
    if (![values.dateFound, values.errorDescription, values.preparedBy, values.foundBy, values.action].every((value) => value.trim())) {
      return "Complete Date Found, Description of Error, Prepared By, Found By, and Action / Correction.";
    }
    const savedValues: IssueFormValues = {
      incomingDesignId: values.incomingDesignId,
      ...(project ? issueProjectInfo(project) : {
        source: values.source,
        partCode: values.partCode,
        productDescription: values.productDescription,
        projectCode: existing?.projectCode ?? "",
      }),
      dateFound: values.dateFound,
      errorDescription: values.errorDescription.trim(),
      category: values.category,
      preparedBy: values.preparedBy.trim(),
      foundBy: values.foundBy.trim(),
      action: values.action.trim(),
      targetDate: values.targetDate,
      status: values.status,
      dateClosed: values.status === "Closed" ? values.dateClosed : "",
      remark: values.remark,
    };
    const date = new Date().toISOString();
    setIssues((current) => {
      if (existing) return current.map((issue) => issue.id === existing.id ? {
        ...issue, ...savedValues,
        history: [...issue.history, { date, user: user?.name ?? "System", summary: `Issue updated. Status: ${issue.status} to ${savedValues.status}.` }],
      } : issue);
      return [{
        ...savedValues,
        id: Math.max(0, ...current.map((issue) => issue.id)) + 1,
        history: [{ date, user: user?.name ?? "System", summary: "Issue created." }],
      }, ...current];
    });
    return null;
  }, [issues, backendIssues, backendIds, orders, user?.name]);
  const value = useMemo(() => ({ issues: [...backendIssues, ...issues], saveIssue }), [backendIssues, issues, saveIssue]);
  return <IssuesContext.Provider value={value}>{children}</IssuesContext.Provider>;
}

export function useIssues() {
  const context = useContext(IssuesContext);
  if (!context) throw new Error("useIssues must be used inside IssuesProvider.");
  return context;
}
