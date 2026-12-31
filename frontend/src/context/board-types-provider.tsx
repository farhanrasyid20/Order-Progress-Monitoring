"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useAuth } from "@/context/auth-provider";
import { api, csrf } from "@/lib/api/client";

export const boardCategories = ["Single Wall", "Double Wall", "Duplex/Paperboard"] as const;
export type BoardCategory = (typeof boardCategories)[number];
export type BoardTypeStatus = "Active" | "Inactive";
export type BoardType = {
  id: string;
  name: string;
  category: BoardCategory;
  fluteType: string;
  status: BoardTypeStatus;
};
export type BoardTypeDraft = Pick<BoardType, "name" | "category" | "fluteType">;

const BoardTypesContext = createContext<{
  boardTypes: BoardType[];
  activeBoardTypes: BoardType[];
  canManageBoardTypes: boolean;
  error: string | null;
  saveBoardType: (draft: BoardTypeDraft, id?: string) => Promise<void>;
  deactivateBoardType: (id: string) => Promise<void>;
} | null>(null);

export function BoardTypesProvider({ children }: { children: ReactNode }) {
  const { user, ready } = useAuth();
  const [boardTypes, setBoardTypes] = useState<BoardType[]>([]);
  const [error, setError] = useState<string | null>(null);
  const canManageBoardTypes = user?.role === "Superadmin";

  useEffect(() => {
    let active = true;
    if (ready && user) api<{ data: { boardTypes: BoardType[] } }>("/board-types")
      .then((response) => { if (active) { setBoardTypes(response.data.boardTypes); setError(null); } })
      .catch(() => { if (active) { setBoardTypes([]); setError("Board types could not be loaded from the server."); } });
    return () => { active = false; };
  }, [ready, user]);

  const value = useMemo(() => ({
    boardTypes,
    activeBoardTypes: boardTypes.filter((boardType) => boardType.status === "Active"),
    canManageBoardTypes,
    error,
    saveBoardType: async (draft: BoardTypeDraft, id?: string) => {
      if (!canManageBoardTypes) throw new Error("Forbidden");
      const normalized = { ...draft, name: draft.name.trim(), fluteType: draft.fluteType.trim() };
      await csrf();
      const response = await api<{ data: { boardType: BoardType } }>(id ? `/board-types/${encodeURIComponent(id)}` : "/board-types", {
        method: id ? "PUT" : "POST", body: JSON.stringify(normalized),
      });
      setBoardTypes((current) => id ? current.map((boardType) => boardType.id === id ? response.data.boardType : boardType) : [response.data.boardType, ...current]);
    },
    deactivateBoardType: async (id: string) => {
      if (!canManageBoardTypes) throw new Error("Forbidden");
      await csrf();
      const response = await api<{ data: { boardType: BoardType } }>(`/board-types/${encodeURIComponent(id)}`, { method: "DELETE" });
      setBoardTypes((current) => current.map((boardType) =>
        boardType.id === id ? response.data.boardType : boardType,
      ));
    },
  }), [boardTypes, canManageBoardTypes, error]);

  return <BoardTypesContext.Provider value={value}>{children}</BoardTypesContext.Provider>;
}

export function useBoardTypes() {
  const context = useContext(BoardTypesContext);
  if (!context) throw new Error("useBoardTypes must be used within BoardTypesProvider");
  return context;
}

export function getBoardTypeLayers(category?: BoardCategory) {
  if (category === "Single Wall") return ["liner1", "fluting1", "liner2"] as const;
  if (category === "Double Wall") return ["liner1", "fluting1", "middleLiner", "fluting2", "liner3"] as const;
  if (category === "Duplex/Paperboard") return ["paperboardType", "paperboardGsm"] as const;
  return [] as const;
}

export const boardLayerLabels = {
  liner1: "Liner 1",
  fluting1: "Fluting 1",
  liner2: "Liner 2",
  middleLiner: "Middle Liner",
  fluting2: "Fluting 2",
  liner3: "Liner 3",
  paperboardType: "Paperboard Type",
  paperboardGsm: "Grammage (GSM)",
} as const;
