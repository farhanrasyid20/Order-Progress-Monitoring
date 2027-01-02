import type { Order, ProjectFormDraft } from "@/types/order";

export function eligibleVersionUpReference(source: Order, orders: readonly Order[]): boolean {
  if (source.requirementBranch || ["draft", "cancelled"].includes(source.workflow.currentStatus)) return false;
  if (!source.mainData.custName?.trim() || !source.mainData.partNo?.trim()) return false;
  if (source.workflow.preparationType === "converting" &&
    !["by_design", "by_production"].includes(source.workflow.convertingRoute ?? "")) return false;
  if (!["converting", "offset"].includes(source.workflow.preparationType ?? "")) return false;
  if (source.lineage.entryType === "new") return source.lineage.rootProjectNo === source.no;
  if (!source.sourceProjectId || source.lineage.versionNumber < 1) return false;
  const parent = orders.find((order) => order.id === source.sourceProjectId);
  const root = orders.find((order) => order.no === source.lineage.rootProjectNo);
  return Boolean(parent && root?.lineage.entryType === "new" && parent.lineage.rootProjectNo === source.lineage.rootProjectNo);
}

export function searchVersionUpReferences(orders: readonly Order[], query: string): Order[] {
  const words = query.trim().toLocaleLowerCase().split(/\s+/u).filter(Boolean);
  return orders.filter((source) => eligibleVersionUpReference(source, orders) &&
    words.every((word) => [source.no, source.mainData.partNo, source.mainData.custName, source.mainData.component]
      .some((value) => value?.toLocaleLowerCase().includes(word))));
}

export function versionUpFormValues(source: Order): Pick<ProjectFormDraft,
  "previousProjectCode" | "mainData" | "preparationType" | "convertingRoute" | "drawingLink"> {
  return {
    previousProjectCode: source.no,
    mainData: { ...source.mainData },
    preparationType: source.workflow.preparationType ?? "",
    convertingRoute: source.workflow.convertingRoute ?? "",
    drawingLink: "",
  };
}
