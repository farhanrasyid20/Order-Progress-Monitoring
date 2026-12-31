"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/context/auth-provider";
import { api, csrf } from "@/lib/api/client";
import type { ManagedUser, UserDraft } from "@/app/(system)/users/components/user-table";

type Context = {
  users: ManagedUser[];
  ready: boolean;
  error: string | null;
  saveUser: (draft: UserDraft, id?: string) => Promise<void>;
  deactivateUser: (id: string) => Promise<void>;
  resetPassword: (id: string, newPassword: string, confirmNewPassword: string) => Promise<void>;
};
const UsersContext = createContext<Context | null>(null);

export function UsersProvider({ children }: { children: ReactNode }) {
  const { user, ready: authReady, clearUser } = useAuth();
  const [users, setUsers] = useState<ManagedUser[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (!authReady) return;
    if (user?.role !== "Superadmin") {
      queueMicrotask(() => { if (active) { setUsers([]); setReady(true); } });
      return () => { active = false; };
    }
    api<{ data: { users: ManagedUser[] } }>("/users")
      .then((response) => { if (active) { setUsers(response.data.users); setError(null); } })
      .catch(() => { if (active) { setUsers([]); setError("Users could not be loaded from the server."); } })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, [user?.id, user?.role, authReady]);
  const saveUser = async (draft: UserDraft, id?: string) => {
    await csrf();
    const response = await api<{ data: { user: ManagedUser } }>(id ? `/users/${encodeURIComponent(id)}` : "/users", {
      method: id ? "PUT" : "POST", body: JSON.stringify(draft),
    });
    setUsers((current) => id ? current.map((item) => item.id === id ? response.data.user : item) : [response.data.user, ...current]);
  };
  const deactivateUser = async (id: string) => {
    await csrf();
    const response = await api<{ data: { user: ManagedUser } }>(`/users/${encodeURIComponent(id)}`, { method: "DELETE" });
    setUsers((current) => current.map((item) => item.id === id ? response.data.user : item));
  };
  const resetPassword = async (id: string, newPassword: string, confirmNewPassword: string) => {
    await csrf();
    const response = await api<{ data: { user: ManagedUser } }>(`/users/${encodeURIComponent(id)}/reset-password`, {
      method: "POST", body: JSON.stringify({ newPassword, confirmNewPassword }),
    });
    setUsers((current) => current.map((item) => item.id === id ? response.data.user : item));
    if (id === user?.id) clearUser();
  };
  return <UsersContext.Provider value={{ users, ready, error, saveUser, deactivateUser, resetPassword }}>{children}</UsersContext.Provider>;
}
export function useUsers() {
  const context = useContext(UsersContext);
  if (!context) throw new Error("useUsers must be used within UsersProvider");
  return context;
}
