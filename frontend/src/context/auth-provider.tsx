"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, csrf } from "@/lib/api/client";
import type { ManagedUser } from "@/app/(system)/users/components/user-table";

const AuthContext = createContext<{
  user: ManagedUser | null;
  ready: boolean;
  login: (identity: string, password: string, remember: boolean) => Promise<boolean>;
  logout: () => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string, confirmNewPassword: string) => Promise<void>;
  clearUser: () => void;
} | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<ManagedUser | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    api<{ data: { user: ManagedUser } }>("/auth/me")
      .then((response) => { if (active) setUser(response.data.user); })
      .catch(() => { if (active) setUser(null); })
      .finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);
  const login = async (identity: string, password: string, remember: boolean) => {
    try {
      await csrf();
      const response = await api<{ data: { user: ManagedUser } }>("/auth/login", {
        method: "POST", body: JSON.stringify({ identity, password, remember }),
      });
      setUser(response.data.user);
      return true;
    } catch { return false; }
  };
  const logout = async () => {
    await csrf();
    await api("/auth/logout", { method: "POST" });
    setUser(null);
  };
  const changePassword = async (currentPassword: string, newPassword: string, confirmNewPassword: string) => {
    await csrf();
    const response = await api<{ data: { user: ManagedUser } }>("/auth/change-password", {
      method: "POST", body: JSON.stringify({ currentPassword, newPassword, confirmNewPassword }),
    });
    setUser(response.data.user);
  };
  return <AuthContext.Provider value={{ user, ready, login, logout, changePassword, clearUser: () => setUser(null) }}>{children}</AuthContext.Provider>;
}
export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
