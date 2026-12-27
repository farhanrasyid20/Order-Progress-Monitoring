import { UsersProvider } from "@/context/users-provider";
import type { Metadata } from "next";
import AppFrame from "@/components/layout/app-frame";
import { IssuesProvider } from "@/context/issue-provider";
import { AuthProvider } from "@/context/auth-provider";
import { AuthenticatedWorkflowProvider } from "@/context/authenticated-workflow-provider";
import { BoardTypesProvider } from "@/context/board-types-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: "COTS — Customer Order Tracking System",
  description: "Live monitoring for design, preparation, sample, and closing orders",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body>
        <UsersProvider>
          <AuthProvider>
            <BoardTypesProvider>
              <AuthenticatedWorkflowProvider>
                <IssuesProvider>
                  <AppFrame>{children}</AppFrame>
                </IssuesProvider>
              </AuthenticatedWorkflowProvider>
            </BoardTypesProvider>
          </AuthProvider>
        </UsersProvider>
      </body>
    </html>
  );
}
