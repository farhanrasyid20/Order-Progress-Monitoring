"use client";

import type { ReactNode } from "react";
import { useAuth } from "./auth-provider";
import { WorkflowOrdersProvider, BackendProjectsProvider } from "@/context/workflow-provider";
import { workflowRoleForUser } from "@/lib/auth/auth";

export function AuthenticatedWorkflowProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  return <WorkflowOrdersProvider currentUserRole={user ? workflowRoleForUser[user.role] : "intern"} currentUserName={user?.name ?? "System"}>
    <BackendProjectsProvider key={user?.id ?? "guest"} enabled={Boolean(user)}>{children}</BackendProjectsProvider>
  </WorkflowOrdersProvider>;
}
