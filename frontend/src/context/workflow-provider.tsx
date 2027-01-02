"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { matchesOrder } from "@/lib/workflow/shared/requirement-branches";
import { sortProjectsByCreation } from "@/lib/workflow/shared/project-order";
import { eligibleVersionUpReference } from "@/lib/workflow/workspace/incoming-design/version-up-reference";
import { canCancelProject } from "@/lib/workflow/shared/active-project";
import { offsetPrintingDone, validOffsetPrintingStatuses, waitingOffsetPrinting } from "@/lib/workflow/workspace/offset/offset-printing";
import { qcRevisionPreviousData, qcRevisionTargets } from "@/lib/workflow/finish-closing/qc-check/qc-revision";
import { validateSampleAttachment } from "@/lib/storage/sample-attachment";
import { canEditClosingStage, canManageFaReport, canReactivateFaReport, faAttachmentMetadata, isFaUpdateOnly, isFinishing, normalizeFaReport, validFaDate, validateFaReport } from "@/lib/workflow/finish-closing/fa-report/fa-report";
import { cleanupFaFiles, loadFaFiles, saveFaFileBatch } from "@/lib/storage/fa-report-storage";
import { orders as initialOrders } from "@/data/orders";
import { api, csrf } from "@/lib/api/client";
import { canUpdateDrawingStatus } from "@/lib/auth/permissions";
import { drawingStatusOptions, getDrawingStatus } from "@/lib/workflow/workspace/incoming-design/drawing-status";
import { canAddRepeatRequirement, convertingRequirementCanContinue, convertingRequirementEditError, convertingRequirementSnapshot, hasConvertingRequirementCompletion, validateConvertingRequirement, isParallelPreparationPending, isParallelPreparationComplete, isInRequirementQueue, materialRequestQueueEntries } from "@/lib/workflow/shared/requirement-queue";
import { announceDrawingRequired } from "@/lib/workflow/shared/drawing-required";
import { defaultOffsetPreparationStatus, isToolingStatus, normalizePreparationOrderStatus } from "@/lib/workflow/workspace/offset/offset-preparation-status";
import {
  appendOffsetPreparationRecords,
  canEditOffsetVarnish,
  createOffsetPreparationPlan,
  hasValidOffsetVarnishCompletion,
  isOffsetVarnishQueueOrder,
  offsetVarnishFingerprint,
  offsetVarnishSnapshot,
  submittedOffsetPreparationKinds,
  validateOffsetVarnishValues,
  varnishSpecification,
  varnishSpecificationFields,
} from "@/lib/workflow/workspace/offset/offset-preparation";
import {
  activeOffsetTooling,
  canAddLegacyOffsetTooling,
  canChangeOffsetPreparationPlan,
  canContinueOffsetPreparation,
  canEditOffsetPreparation,
  canEditOffsetPrinting,
  draftOffsetPlan,
  evaluateOffsetReadiness,
  hasSubmittedOffsetBranch,
  isLegacyOffsetPreparation,
  isOffsetMaterialReady,
  isOffsetPrintingHandoff,
  isOffsetPrepressReady,
  isOffsetToolingReady,
  normalizeOffsetToolingPrice,
  offsetCompletionSteps,
  offsetMaterialName,
  offsetPlanSnapshot,
  offsetPreparationFingerprint,
  offsetPreparationRecord,
  offsetPreparationSnapshot,
  offsetToolingEditAccess,
  lockedOffsetReadinessMasterFields,
  validateOffsetMaterialValues,
  validateOffsetPreparationSubmission,
  validateOffsetPrepressValues,
  validateOffsetToolingValues,
  type OffsetCompletionStep,
} from "@/lib/workflow/workspace/offset/offset-readiness";
import type {
  DesignDecision,
  DrawingStatus,
  ProjectRole,
  DrawingSubmission,
  MaterialRequestValues,
  SampleProgressValues,
  SampleAttachmentInput,
  FaAttachmentInput,
  FaReportValues,
  Order,
  OrderFormValues,
  OrderStatusTone,
  OffsetSpkStatus,
  OffsetSpkValues,
  OffsetPrepressValues,
  OffsetVarnishRecord,
  OffsetVarnishValues,
  OffsetPreparationPlanValues,
  OffsetPreparationSaveAction,
  OffsetPreparationSubmission,
  OffsetToolingValues,
  OffsetPrintingStatuses,
  ManualOffsetToolingValues,
  ManualOffsetToolingRecord,
  ProjectCurrentStage,
  ProjectFormValues,
  ProjectLineage,
  ProjectMainData,
  ProjectWorkflow,
  PreparationOrderKind,
  PreparationWorkflowUpdate,
  RequirementUpdateValues,
  StandaloneRequirementKind,
  StandaloneRequirementOrderValues,
  WorkflowStage,
} from "@/types/order";

type WorkflowStageDetails = {
  process: string;
  status: string;
  tone: OrderStatusTone;
  progress: number;
};

/** Display adapters used by the existing queue screens during the staged migration. */
export const workflowStageDetails: Record<WorkflowStage, WorkflowStageDetails> = {
  order: {
    process: "New Project",
    status: "New",
    tone: "info",
    progress: 0,
  },
  "design-incoming": {
    process: "Incoming Design",
    status: "New",
    tone: "info",
    progress: 15,
  },
  "design-progress": {
    process: "Progress Drawing",
    status: "In Progress",
    tone: "info",
    progress: 28,
  },
  "review-approval": {
    process: "Review Drawing Status",
    status: "Waiting for Design Decision",
    tone: "warning",
    progress: 42,
  },
  "converting-design": {
    process: "Under Design",
    status: "Under Design",
    tone: "info",
    progress: 48,
  },
  "converting-production": {
    process: "Under Production",
    status: "Under Production",
    tone: "info",
    progress: 48,
  },
  "tooling-progress": {
    process: "Order Tooling",
    status: "Waiting for Tooling",
    tone: "info",
    progress: 56,
  },
  "rubber-order-setting": {
    process: "Order Rubber",
    status: "Waiting for Rubber",
    tone: "warning",
    progress: 70,
  },
  "material-request": {
    process: "Request Material / Create MI",
    status: "Waiting for Material Request",
    tone: "warning",
    progress: 74,
  },
  "offset-design": {
    process: "Offset Design",
    status: "Waiting for Offset Design",
    tone: "info",
    progress: 52,
  },
  "offset-prepress": {
    process: "Prepress",
    status: "Waiting for Prepress",
    tone: "info",
    progress: 62,
  },
  "offset-material-request": {
    process: "Offset Material / Create MI",
    status: "Waiting for Offset Material",
    tone: "warning",
    progress: 68,
  },
  "offset-plate": {
    process: "Tooling / Plate",
    status: "Waiting for Plate",
    tone: "info",
    progress: 75,
  },
  "offset-varnish": {
    process: "Block / Spot Varnish",
    status: "Waiting for Varnish Preparation",
    tone: "warning",
    progress: 82,
  },
  "offset-press": {
    process: "Press / Printing",
    status: "Waiting for Press",
    tone: "info",
    progress: 88,
  },
  "sample-progress": {
    process: "Sample Process",
    status: "Sample In Progress",
    tone: "info",
    progress: 85,
  },
  "quality-control": {
    process: "QC Checking",
    status: "Waiting for QC",
    tone: "warning",
    progress: 92,
  },
  "fa-report": {
    process: "FA Report",
    status: "Waiting for FA Report",
    tone: "info",
    progress: 95,
  },
  "submit-sample": {
    process: "Submit Sample",
    status: "Waiting for Sample Submission",
    tone: "info",
    progress: 98,
  },
  "sample-completed": {
    process: "Sample Decision",
    status: "Waiting for Sample Decision",
    tone: "warning",
    progress: 99,
  },
  "order-production": {
    process: "Order / Production",
    status: "In Production",
    tone: "info",
    progress: 100,
  },
  completed: {
    process: "Closed Project",
    status: "Completed",
    tone: "success",
    progress: 100,
  },
};

const nextWorkflowStage: Partial<Record<WorkflowStage, WorkflowStage>> = {
  order: "design-progress",
  "design-incoming": "design-progress",
  "design-progress": "review-approval",
  "converting-design": "material-request",
  "converting-production": "material-request",
  "tooling-progress": "material-request",
  "rubber-order-setting": "material-request",
  "material-request": "sample-progress",
  "sample-progress": "quality-control",
  "quality-control": "fa-report",

  "order-production": "completed",
};

export type WorkflowOrdersContextValue = {
  currentUserRole: ProjectRole;
  backendProjectIds?: string[];
  updateDrawingStatus: (projectId: string, status: DrawingStatus) => void;
  orders: Order[];
  manualOffsetToolingRecords: ManualOffsetToolingRecord[];
  nextProjectCode: string;
  addProject: (values: ProjectFormValues, draftAction?: "save") => string | Promise<string>;
  editProject: (orderNo: string, values: ProjectFormValues, source?: "offset-prepress", draftAction?: "save" | "activate") => string | Promise<string>;
  refreshBackendProjects?: () => Promise<void>;
  createStandaloneRequirementOrder: (
    kind: StandaloneRequirementKind,
    values: StandaloneRequirementOrderValues,
    continueWorkflow: boolean,
  ) => string | Promise<string>;
  completeIncomingPreparation: (
    orderNo: string,
    values: PreparationWorkflowUpdate,
  ) => string | Promise<string>;
  /** Updates the first Incoming Design tooling/rubber detail without changing the workflow stage. */
  updateIncomingRequirementDetails: (
    orderNo: string,
    kind: PreparationOrderKind,
    values: RequirementUpdateValues,
    snapshot?: string,
  ) => string | Promise<string>;
  submitDrawing: (orderNo: string, values: DrawingSubmission) => void | Promise<string>;
  replaceDrawing?: (orderId: string, file: File) => Promise<string>;
  completeDesignDecision: (orderNo: string, decision: DesignDecision) => void;
  cancelIncomingProject: (orderId: string, reason: string) => string | Promise<string>;
  cancelProject: (orderId: string, reason: string) => void;
  updateOrder: (orderNo: string, values: Partial<OrderFormValues>) => void;
  saveToolingRequirement: (
    orderNo: string,
    values: RequirementUpdateValues,
    continueWorkflow: boolean,
    saveMode?: "draft" | "repeat",
    snapshot?: string,
  ) => string | Promise<string>;
  saveRubberRequirement: (
    orderNo: string,
    values: RequirementUpdateValues,
    continueWorkflow: boolean,
    saveMode?: "draft" | "repeat",
    snapshot?: string,
  ) => string | Promise<string>;
  saveMaterialRequest: (
    orderNo: string,
    values: MaterialRequestValues,
    continueWorkflow: boolean,
  ) => void | Promise<string>;
  saveOffsetSpk: (
    orderNo: string,
    values: OffsetSpkValues,
    continueWorkflow: boolean,
  ) => void | Promise<string>;
  saveOffsetPrepress: OffsetPreparationSave<OffsetPrepressValues>;
  saveOffsetMaterial: OffsetPreparationSave<MaterialRequestValues>;
  /** Saves only the submitted Varnish monitoring branch; it never advances the project. */
  saveOffsetVarnish: OffsetPreparationSave<OffsetVarnishValues>;
  completeOffsetPrinting: (projectId: string, notes: string, expectedUpdatedAt: string, statuses: OffsetPrintingStatuses) => string | Promise<string>;
  saveOffsetPrinting: (projectId: string, notes: string, expectedUpdatedAt: string, statuses: OffsetPrintingStatuses) => string | Promise<string>;
  /** Saves only the Offset parallel-preparation plan; it never moves a workflow stage. */
  saveOffsetPreparationPlan: (projectId: string, values: OffsetPreparationPlanValues, expectedSnapshot: string) => Order | string | Promise<Order | string>;
  /** Submits all selected branches together and opens the MI queue. */
  submitOffsetMaterialPreparation: (projectId: string, values: OffsetPreparationSubmission, expectedSnapshot: string) => string | Promise<string>;
  saveOffsetTooling: OffsetPreparationSave<OffsetToolingValues>;
  createOffsetTooling: (orderNo: string, values: OffsetToolingValues) => string;
  updateOffsetTooling: (orderNo: string, toolingId: string, values: OffsetToolingValues, snapshot?: string) => string | Promise<string>;
  createManualOffsetTooling: (values: ManualOffsetToolingValues) => void | Promise<string>;
  updateManualOffsetTooling: (toolingId: string, values: ManualOffsetToolingValues) => void | Promise<string>;
  completeSampleDecision: (orderNo: string, decision: "approve" | "revision" | "cancel", pic: string, notes: string, attachment?: SampleAttachmentInput, expectedUpdatedAt?: string) => string | Promise<string>;
  returnQcRevision: (projectId: string, targets: WorkflowStage | readonly WorkflowStage[], notes: string, expectedUpdatedAt: string) => string | Promise<string>;
  returnSampleRevision: (projectId: string, targets: WorkflowStage | readonly WorkflowStage[], notes: string, expectedUpdatedAt: string, attachment?: SampleAttachmentInput) => string | Promise<string>;
  addArchivedSampleAttachment: (projectId: string, attachment: SampleAttachmentInput, expectedUpdatedAt: string) => string | Promise<string>;
  saveFaReport: (projectId: string, values: FaReportValues, files: FaAttachmentInput[], expectedUpdatedAt: string, attachmentOperation?: "replace_all") => Promise<string>;
  reactivateFaReport: (projectId: string, expectedUpdatedAt: string) => string | Promise<string>;
  submitSample: (orderNo: string, submittedDate: string, expectedUpdatedAt?: string) => Promise<string>;
  advanceOrder: (orderNo: string, values?: Partial<OrderFormValues>, sample?: SampleProgressValues) => void | Promise<string>;
  moveOrderToStage: (
    orderNo: string,
    stage: WorkflowStage,
    values?: Partial<OrderFormValues>,
  ) => void;
};

const WorkflowOrdersContext = createContext<WorkflowOrdersContextValue | null>(null);
const UnifiedWorkflowContext = createContext<WorkflowOrdersContextValue | null>(null);
type OffsetPreparationSave<T> = (projectId: string, values: T, action: OffsetPreparationSaveAction, expectedSnapshot: string) => string | Promise<string>;
type OffsetPreparationChange = (order: Order, timestamp: string) => Order | string;
const offsetPreparationError = (result: Order | string) => typeof result === "string" ? result : "";
const ordersStorageKey = "cots-workflow-orders-v1";
const manualToolingStorageKey = "cots-offset-manual-tooling-v1";
const storageConflict = "Project data changed in another tab. Reload the page before saving.";
const legacyVarnishSubmissionWindowMs = 5_000;
const printingRouteProcess = "offset_printing_routed";
const offsetPreparationHistory = {
  prepress: { label: "Prepress", process: "offset_prepress", stage: "offset-prepress" },
  material: { label: "Material / MI", process: "material_request", stage: "offset-material-request" },
  tooling: { label: "Tooling / Plate", process: "offset_tooling", stage: "offset-plate" },
} as const;

/** Generates Sample Numbers only for projects kept in the local legacy store. */
export function nextOrderCode(currentOrders: readonly Pick<Order, "no">[], now = new Date()) {
  const year = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Jakarta", year: "2-digit" }).format(now);
  const prefix = `S${year}`;
  const highestSequence = currentOrders.reduce((highest, order) => {
    const match = new RegExp(`^${prefix}(\\d{4})$`).exec(order.no.trim());
    const sequence = Number(match?.[1]);
    return Number.isInteger(sequence) ? Math.max(highest, sequence) : highest;
  }, 0);

  if (highestSequence >= 9999) throw new Error(`Annual Sample Number sequence exhausted for ${prefix}.`);
  return `${prefix}${String(highestSequence + 1).padStart(4, "0")}`;
}

function normalizeProjectCode(value: string) {
  return value.trim().toUpperCase();
}

function createVersionUpLineage(
  currentOrders: Order[],
  previousProjectCode: string,
): ProjectLineage {
  const normalizedPreviousCode = normalizeProjectCode(previousProjectCode);
  const sourceProject = currentOrders.find(
    (order) => normalizeProjectCode(order.no) === normalizedPreviousCode,
  );
  const rootProjectNo = sourceProject?.lineage.rootProjectNo ?? normalizedPreviousCode;
  const currentHighestVersion = currentOrders
    .filter(
      (order) =>
        normalizeProjectCode(order.lineage.rootProjectNo) ===
        normalizeProjectCode(rootProjectNo),
    )
    .reduce((highest, order) => Math.max(highest, order.lineage.versionNumber), 0);

  return {
    entryType: "version_up",
    rootProjectNo,
    sourceProjectNo: sourceProject?.no ?? normalizedPreviousCode,
    versionNumber: currentHighestVersion + 1,
  };
}

function projectIdentity(value: string): string {
  return value.trim().replace(/\s+/gu, " ").toLocaleLowerCase();
}

function displayDate(value: string) {
  if (!value) return "-";

  const parsedDate = new Date(`${value}T00:00:00`);

  if (Number.isNaN(parsedDate.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(parsedDate);
}

function createStandaloneRequirementMainData(
  code: string,
  values: StandaloneRequirementOrderValues,
): ProjectMainData {
  return {
    mcNo: code,
    component: values.product.trim(),
    custName: values.customer.trim(),
    partNo: values.partNo.trim(),
    partNo2: "",
    set: "",
    sub: "",
    singDoub: "",
    width: "",
    length: "",
    dieCutSht: "",
    boardQua: values.material.trim(),
    corFlut: "",
    creaseL: "",
    creaseW: "",
    slotting: "",
    remark: values.description.trim(),
    iSizeL: "",
    iSizeW: "",
    iSizeH: "",
    printing: "",
    colours: "",
    dispFlag: "",
    unit: "",
    manfJoin1: "",
    manfJoin2: "",
    weight: "",
    assembly: "",
    colour2: "",
    colour3: "",
    colour4: "",
    colour5: "",
    finishing: "",
    fgWeight: "",
  };
}

function standaloneRequirementStage(kind: StandaloneRequirementKind): WorkflowStage {
  return kind === "tooling" ? "tooling-progress" : "rubber-order-setting";
}

function currentStageForQueue(stage: WorkflowStage): ProjectCurrentStage {
  if (stage === "order" || stage === "design-incoming") return "order";
  if (stage === "design-progress") return "drawing";
  if (
    stage === "review-approval" ||
    stage === "converting-design" ||
    stage === "converting-production" ||
    stage === "tooling-progress" ||
    stage === "rubber-order-setting" ||
    stage === "material-request" ||
    stage === "offset-design" ||
    stage === "offset-prepress" ||
    stage === "offset-material-request" ||
    stage === "offset-plate" ||
    stage === "offset-varnish" ||
    stage === "offset-press"
  ) {
    return "preparation";
  }
  if (stage === "sample-progress") return "sample";
  if (stage === "completed") return "completed";
  return "closing";
}

function currentStatusForQueue(stage: WorkflowStage, status: string): ProjectWorkflow["currentStatus"] {
  if (stage === "order" || stage === "design-incoming") return "new";
  if (stage === "completed") return "completed";
  if (/waiting|menunggu/i.test(status)) return "waiting";
  return "in_progress";
}

function mergeMainData(order: Order, values: Partial<OrderFormValues>): ProjectMainData {
  return {
    ...order.mainData,
    custName: values.customer ?? order.mainData.custName,
    component: values.product ?? order.mainData.component,
    remark: values.description ?? order.mainData.remark,
    boardQua: values.material ?? order.mainData.boardQua,
  };
}

const boardMaterialKeys = [
  "liner1", "fluting1", "liner2", "middleLiner", "fluting2", "liner3", "paperboardType", "paperboardGsm",
] as const;

/** Material entries are normalized again at persistence time, including imported form values. */
function normalizeBoardMaterialCapitalization(mainData: ProjectMainData): ProjectMainData {
  return {
    ...mainData,
    ...Object.fromEntries(boardMaterialKeys.map((key) => [
      key,
      (mainData[key] ?? "").replace(/^\s*([a-z])/, (_, letter: string) => letter.toUpperCase()),
    ])),
  } as ProjectMainData;
}

const orderFormFields = ["customer", "product", "description", "material", "priority", "pic", "projectDate", "deadline"] as const;

function applyOrderValues(order: Order, values: Partial<OrderFormValues>): Order {
  const acceptedValues = Object.fromEntries(
    orderFormFields.filter((field) => Object.hasOwn(values, field)).map((field) => [field, values[field]]),
  );
  const materialLocked = acceptedValues.material !== undefined && lockedOffsetReadinessMasterFields(order).includes("boardQua");
  const mainData = mergeMainData(order, acceptedValues);
  if (materialLocked) mainData.boardQua = order.mainData.boardQua;
  return {
    ...order,
    ...acceptedValues,
    ...(materialLocked ? { material: order.material } : {}),
    mainData,
    updatedAt: new Date().toISOString(),
  };
}

/** Offset handoffs must not turn a process note into the project master remark. */
function applyOffsetHandoffValues(order: Order, values: Partial<OrderFormValues>): Order {
  return {
    ...order,
    pic: values.pic ?? order.pic,
    deadline: values.deadline ?? order.deadline,
    workflow: {
      ...order.workflow,
      offsetHandoffRemark: values.description?.trim() ?? "",
    },
    updatedAt: new Date().toISOString(),
  };
}

function hasOrderValues(values: Partial<OrderFormValues>) {
  return Object.values(values).some((value) => value !== undefined && value !== "");
}

function appendHistory(
  order: Order,
  entry: Pick<Order["processHistory"][number], "process" | "status" | "user" | "changeSummary" | "remark" | "stage" | "pic" | "deadline" | "source">,
  updatedAt = new Date().toISOString(),
): Order {
  return {
    ...order,
    processHistory: [
      ...order.processHistory,
      {
        ...entry,
        source: entry.source ?? order.requirementBranch,
        date: updatedAt,
      },
    ],
    updatedAt,
  };
}

function hasVerifiedOffsetVarnishSubmission(order: Order, plan: NonNullable<Order["offsetPreparationPlan"]>) {
  const planUpdatedAt = Date.parse(plan.updatedAt);
  if (!Number.isFinite(planUpdatedAt) || plan.material?.state !== "submitted") return false;
  const hasCorrelatedMaterial = order.offsetPreparationRecords?.some((record) =>
    record.projectId === order.id && record.kind === "material" && record.state === "submitted" &&
    Date.parse(record.createdAt) === planUpdatedAt && record.updatedBy === plan.updatedBy,
  );
  if (!hasCorrelatedMaterial) return false;

  // Legacy Update assigned the same timestamp to the plan and Material record,
  // then appended the parent history event in the same synchronous handler.
  return order.processHistory.some((entry) => {
    const elapsed = Date.parse(entry.date) - planUpdatedAt;
    return entry.process === "offset_preparation_plan" && entry.status === "submitted" &&
      entry.user === plan.updatedBy && entry.user !== "System" &&
      /^Offset Material preparation submitted\b/i.test(entry.changeSummary ?? "") &&
      elapsed >= 0 && elapsed <= legacyVarnishSubmissionWindowMs;
  });
}

/** Restores only a missing Varnish branch with branch-specific submission evidence. */
export function reconcileOffsetVarnishSubmission(order: Order, timestamp: string) {
  const plan = order.offsetPreparationPlan;
  if (
    order.workflow.preparationType !== "offset" ||
    order.workflow.currentStatus === "cancelled" ||
    order.workflow.currentStatus === "completed" ||
    order.stage === "completed" ||
    plan?.projectId !== order.id ||
    (plan.varnish?.state !== "draft" && plan.varnish?.state !== "submitted") ||
    order.offsetPreparationRecords?.some((record) => record.projectId === order.id && record.kind === "varnish")
  ) return order;

  if (!hasVerifiedOffsetVarnishSubmission(order, plan)) return order;

  const wasDraft = plan.varnish.state === "draft";
  const recoveredPlan = wasDraft
    ? { ...plan, varnish: { state: "submitted" as const }, updatedAt: timestamp, updatedBy: "System" }
    : plan;
  const records = appendOffsetPreparationRecords(order.offsetPreparationRecords, { ...recoveredPlan, tooling: undefined }, "System", timestamp);
  if (records.length === (order.offsetPreparationRecords?.length ?? 0)) return order;

  return appendHistory({
    ...order,
    offsetPreparationPlan: recoveredPlan,
    offsetPreparationRecords: records,
    ...(order.offsetVarnish?.completion ? { offsetVarnish: { ...order.offsetVarnish, completion: undefined } } : {}),
  }, {
    process: "offset_varnish",
    stage: "offset-varnish",
    status: "submitted",
    user: "System",
    changeSummary: wasDraft
      ? "Offset Block / Spot Varnish monitoring recovered from a verified prior submission."
      : "Offset Block / Spot Varnish record restored from a submitted preparation.",
    remark: "",
  }, timestamp);
}

function firstStageAfterDesignApproval(order: Order): WorkflowStage {
  if (order.workflow.preparationType === "offset") return "offset-design";

  const hasPreparationOrder = selectedPreparationOrders(order.workflow).length > 0;
  if (!hasPreparationOrder && !order.workflow.materialRequested) {
    return "sample-progress";
  }

  if (order.workflow.convertingRoute === "by_design") {
    return "converting-design";
  }

  return "converting-production";
}

function nextStageForOrder(order: Order): WorkflowStage | undefined {
  if (order.stage === "review-approval") {
    return firstStageAfterDesignApproval(order);
  }

  return nextWorkflowStage[order.stage];
}

function isReadyToContinueRequirement(status: RequirementUpdateValues["status"]) {
  return status === "received" || status === "available" || status === "ready";
}

function nextSpkNumber(order: Order) {
  const year = new Date().getFullYear();
  const projectSequence = order.offsetSpks.length + 1;
  const projectSuffix = /^S\d{6}$/.test(order.no) ? order.no : order.no.replace(/[^0-9]/g, "").slice(-4) || "0000";

  return `SPK-${year}-${projectSuffix}-${String(projectSequence).padStart(2, "0")}`;
}

function offsetSpkStatusForStage(stage: WorkflowStage): OffsetSpkStatus | null {
  const statuses: Partial<Record<WorkflowStage, OffsetSpkStatus>> = {
    "offset-design": "design_offset",
    "offset-prepress": "prepress",
    "offset-material-request": "material",
    "offset-plate": "plate",
    "offset-varnish": "varnish",
    "offset-press": "press",
    "quality-control": "qc",
  };

  return statuses[stage] ?? null;
}

function incomingPreparationLabel(values: PreparationWorkflowUpdate) {
  const routeLabel =
    values.route === "by_design"
      ? "Preparation: By Design"
      : values.route === "by_production"
        ? "Preparation: By Production"
        : "Preparation: Offset";

  const productionLabels = selectedPreparationOrders(values).map((kind) =>
    kind === "tooling" ? "Preparation: Order Tooling" : "Preparation: Order Rubber",
  );

  return [
    routeLabel,
    values.materialRequested ? "Preparation: Request Material" : null,
    ...productionLabels,
  ]
    .filter(Boolean)
    .join(" -> ");
}

function finalPreparationStatus(values: PreparationWorkflowUpdate) {
  if (values.materialRequested) return "Preparation: Request Material";
  if (values.route === "offset") return "Preparation: Order Tooling / Plate";

  const selected = selectedPreparationOrders(values);
  if (selected.length === 2) return "Preparation: Order Tooling & Rubber";
  if (selected[0] === "tooling") return "Preparation: Order Tooling";
  if (selected[0] === "rubber") return "Preparation: Order Rubber";

  return values.route === "by_design" ? "Preparation: By Design" : "Preparation: By Production";
}

function isCompleteIncomingPreparation(values: PreparationWorkflowUpdate) {
  // Tooling/Rubber and Request Material are independent preparation tasks.
  // A remark is optional; only the selected route is needed to start drawing.
  if (values.route === "offset") return values.offsetNextPreparation === "prepress";
  return Boolean(values.route);
}

function selectedPreparationOrders(
  values: Pick<PreparationWorkflowUpdate, "preparationOrders" | "productionOrder">,
): PreparationOrderKind[] {
  const legacy = values.productionOrder === "tooling_and_rubber"
    ? (["tooling", "rubber"] as const)
    : values.productionOrder
      ? [values.productionOrder]
      : [];
  const candidates = values.preparationOrders ?? legacy;

  return [...new Set(candidates.filter((kind): kind is PreparationOrderKind =>
    kind === "tooling" || kind === "rubber",
  ))];
}

function hasUnforwardedPreparationOrder(order: Order) {
  return selectedPreparationOrders(order.workflow).some((kind) =>
    kind === "tooling" ? !order.workflow.toolingForwarded : !order.workflow.rubberForwarded,
  );
}

function isConvertingRequirementStage(stage: WorkflowStage) {
  return stage === "converting-production" ||
    stage === "tooling-progress" ||
    stage === "rubber-order-setting";
}

function isOffsetWorkflowStage(stage: WorkflowStage) {
  return stage.startsWith("offset-");
}

/** Tooling/Rubber are visible as planning items while a drawing awaits review. */
function isDrawingReviewPendingStage(stage: WorkflowStage) {
  return stage === "design-progress" || stage === "review-approval";
}

function applyIncomingPreparation(
  order: Order,
  values: PreparationWorkflowUpdate,
  currentUserName: string,
): Order {
  const updatedAt = new Date().toISOString();
  const preparationOrders = values.route === "by_production"
    ? selectedPreparationOrders(values)
    : [];
  const productionOrder = preparationOrders[0] ?? null;
  const materialRequested = Boolean(values.materialRequested);
  const normalizedValues = {
    ...values,
    productionOrder,
    preparationOrders,
    materialRequested,
  };

  return {
    ...order,
    status: finalPreparationStatus(normalizedValues),
    tone: "info",
    workflow: {
      ...order.workflow,
      preparationType: values.route === "offset" ? "offset" : "converting",
      convertingRoute: values.route === "offset" ? null : values.route,
      offsetHandoffRemark: values.route === "offset"
        ? values.remark.trim()
        : order.workflow.offsetHandoffRemark,
      preparationOrders,
      productionOrder,
      materialRequested,
    },
    processHistory: [
      ...order.processHistory,
      {
        process: "incoming_preparation",
        status: "updated",
        date: updatedAt,
        user: currentUserName,
        changeSummary: incomingPreparationLabel(normalizedValues),
        remark: values.remark.trim(),
      },
    ],
    updatedAt,
  };
}

function normalizeDrawingLink(value: string) {
  const drawingLink = value.trim();

  if (drawingLink.startsWith("\\\\")) {
    const [server, ...pathSegments] = drawingLink
      .replace(/^\\+/, "")
      .split(/\\+/)
      .filter(Boolean);
    if (!server || pathSegments.length === 0) return null;
    return `file://${[server, ...pathSegments].map(encodeURIComponent).join("/")}`;
  }

  try {
    const url = new URL(drawingLink);

    return url.protocol === "http:" || url.protocol === "https:" || url.protocol === "file:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function drawingFileNameFromSource(value: string) {
  const source = value.trim();
  if (!source) return "";

  try {
    const url = new URL(source);
    const fromUrl = url.pathname.split("/").filter(Boolean).at(-1);
    if (fromUrl) return decodeURIComponent(fromUrl);
  } catch {
    // A UNC path is parsed below.
  }

  return source.split(/[\\/]/).filter(Boolean).at(-1) ?? "";
}

function applyDrawingSubmission(
  order: Order,
  values: DrawingSubmission,
  drawingLink: string,
  currentUserName: string,
): Order {
  const updatedAt = new Date().toISOString();

  return {
    ...applyOrderValues(order, { pic: values.pic, deadline: values.deadline }),
    workflow: {
      ...order.workflow,
      drawingLink,
      drawingNetworkPath: values.drawingNetworkPath ??
        (values.drawingLink.trim().startsWith("\\\\") ? values.drawingLink.trim() : order.workflow.drawingNetworkPath),
      drawingFileName: values.drawingFileName?.trim() ||
        drawingFileNameFromSource(values.drawingNetworkPath ?? values.drawingLink) ||
        order.workflow.drawingFileName,
      designDecision: null,
    },
    processHistory: [
      ...order.processHistory,
      {
        process: "drawing_submitted",
        status: "waiting",
        date: updatedAt,
        user: currentUserName,
        changeSummary: "Drawing link submitted for design decision.",
        remark: values.notes.trim(),
      },
    ],
    updatedAt,
  };
}

function designDecisionLabel(decision: DesignDecision) {
  return decision === "approve"
    ? "Preparation: Design Approve"
    : "Preparation: Design Revision";
}

function applyDesignDecision(order: Order, decision: DesignDecision, currentUserName: string): Order {
  const updatedAt = new Date().toISOString();
  const status = decision === "approve" ? "Approve" : "Revision";

  return {
    ...order,
    status,
    tone: decision === "approve" ? "success" : "warning",
    workflow: {
      ...order.workflow,
      designDecision: decision,
    },
    processHistory: [
      ...order.processHistory,
      {
        process: "design_decision",
        status: decision,
        date: updatedAt,
        user: currentUserName,
        changeSummary: designDecisionLabel(decision),
        remark: "",
      },
    ],
    updatedAt,
  };
}

function withRequirementDetailsStatus(order: Order, kind: StandaloneRequirementKind): Order {
  const hasDetails = (kind === "tooling" ? order.toolingOrders : order.rubberOrders).length > 0;
  const label = kind === "tooling" ? "Tooling" : "Rubber";
  return {
    ...order,
    status: `${label} Details ${hasDetails ? "Added" : "Required"}`,
    tone: hasDetails ? "info" : "warning",
    workflow: {
      ...order.workflow,
      currentStatus: hasDetails ? "in_progress" : "waiting",
    },
  };
}

function moveToStageWithActor(
  order: Order,
  stage: WorkflowStage,
  options: { preserveStatus?: boolean; actor: string; timestamp?: string; event?: { process: string; changeSummary: string } },
): Order {
  if (order.workflow.currentStatus === "cancelled") return order;
  if (stage === "sample-progress" && isParallelPreparationPending(order) && !isParallelPreparationComplete(order)) return order;
  const isOffset = order.workflow.preparationType === "offset";
  if (isOffsetWorkflowStage(stage) && !isOffset) return order;
  // Optional preparation queues are projected from submissions, never from a linear handoff.
  if (stage === "offset-plate" || stage === "offset-varnish") return order;
  if (stage === "offset-material-request" && (order.stage !== "offset-prepress" ||
      !evaluateOffsetReadiness(order).planValid || !hasSubmittedOffsetBranch(order, "material"))) return order;
  if (stage === "offset-press" && (options.event?.process !== printingRouteProcess ||
      !evaluateOffsetReadiness(order).ready)) return order;
  if (isOffset && stage === "quality-control") {
    const handoff = order.processHistory.at(-1);
    if (order.stage !== "offset-press" || !evaluateOffsetReadiness(order).ready || !offsetPrintingDone(order.offsetPrinting?.statuses) || !isOffsetPrintingHandoff(handoff) ||
        handoff?.date !== options.timestamp || handoff?.user !== options.actor) return order;
  }

  const details = workflowStageDetails[stage];
  const updatedAt = options.timestamp ?? new Date().toISOString();
  const status = options.preserveStatus ? order.status : details.status;
  const tone = options.preserveStatus ? order.tone : details.tone;
  const spkStatus = offsetSpkStatusForStage(stage);
  const latestSpkIndex = order.offsetSpks.length - 1;
  const offsetSpks =
    order.workflow.preparationType === "offset" && spkStatus && latestSpkIndex >= 0
      ? order.offsetSpks.map((spk, index) =>
        index === latestSpkIndex ? { ...spk, status: spkStatus } : spk,
      )
      : order.offsetSpks;
  const stageProcess =
    stage === "order"
      ? order.lineage.entryType === "version_up"
        ? `version_up_${order.lineage.versionNumber}`
        : "new_project"
      : details.process;

  return {
    ...order,
    ...details,
    status,
    tone,
    stage,
    offsetSpks,
    ...(stage === "offset-press" ? { offsetPrinting: { statuses: waitingOffsetPrinting(), notes: "", recordedAt: updatedAt, updatedBy: options.actor } } : {}),
    workflow: {
      ...order.workflow,
      currentStage: currentStageForQueue(stage),
      currentProcess: stageProcess,
      currentStatus: currentStatusForQueue(stage, status),
      progress: details.progress,
    },
    ...(stage === "fa-report" && order.stage === "quality-control" ? { finishing: { faCompleted: false, sampleSubmitted: false } } : {}),
    ...(stage === "quality-control" ? { qcRevisionTarget: undefined, qcRevisionTargets: undefined } : {}),
    processHistory: [
      ...order.processHistory,
      {
        process: options.event?.process ?? stageProcess,
        ...(options.event ? { stage } : {}),
        status,
        date: updatedAt,
        user: options.actor,
        changeSummary: options.event?.changeSummary ?? `Moved to ${details.process}.`,
        remark: "",
      },
    ],
    updatedAt,
  };
}

/** Only successful preparation actions can call this transition. */
function routeReadyOffsetToPrinting(order: Order, timestamp: string) {
  const lastRoute = order.processHistory.findLastIndex((entry) => entry.process === printingRouteProcess);
  const lastRevision = order.processHistory.findLastIndex((entry) => entry.process === "qc_revision" || (entry.process === "sample_decision" && entry.status === "revision"));
  if (lastRoute >= 0 && lastRoute > lastRevision) return order;
  return moveToStageWithActor(order, "offset-press", {
    actor: "System",
    timestamp,
    event: { process: printingRouteProcess, changeSummary: "Automatically routed to Press / Printing after all required preparations were continued." },
  });
}

/** Convert browser data created by earlier prototypes into the current workflow shape. */
export function normalizePersistedOrder(order: Order): Order {
  const legacySelections = order.workflow.productionOrder === "tooling_and_rubber"
    ? (["tooling", "rubber"] as PreparationOrderKind[])
    : order.workflow.productionOrder
      ? [order.workflow.productionOrder]
      : [];
  const preparationOrders = [...new Set(
    (order.workflow.preparationOrders ?? legacySelections).filter(
      (kind): kind is PreparationOrderKind => kind === "tooling" || kind === "rubber",
    ),
  )];

  const savedToolingRecords = order.offsetToolingRecords ?? [];
  const toolingPlan = order.offsetPreparationPlan?.tooling;
  const toolingDraft = toolingPlan?.draft;
  const offsetToolingRecords = savedToolingRecords.length
    ? savedToolingRecords.map((record) => ({ ...record, status: normalizePreparationOrderStatus(record.status) }))
    : order.offsetTooling
      ? [{ ...order.offsetTooling, status: normalizePreparationOrderStatus(order.offsetTooling.status), id: `legacy-offset-tooling-${order.id}` }]
      : [];
  const offsetToolingId = offsetToolingRecords.some((record) => record.id === order.offsetToolingId)
    ? order.offsetToolingId
    : offsetToolingRecords[0]?.id;

  return {
    ...order,
    ...(order.faReport ? { faReport: normalizeFaReport(order.faReport) } : {}),
    toolingOrders: (order.toolingOrders ?? []).map((record) => ({ ...record, status: normalizePreparationOrderStatus(record.status) })),
    rubberOrders: (order.rubberOrders ?? []).map((record) => ({ ...record, status: normalizePreparationOrderStatus(record.status) })),
    materialRequests: order.materialRequests ?? [],
    offsetSpks: order.offsetSpks ?? [],
    offsetToolingRecords,
    offsetToolingId,
    ...(order.offsetTooling && { offsetTooling: { ...order.offsetTooling, status: normalizePreparationOrderStatus(order.offsetTooling.status) } }),
    ...(order.offsetPreparationPlan && toolingPlan && toolingDraft && { offsetPreparationPlan: {
      ...order.offsetPreparationPlan, tooling: { ...toolingPlan, draft: { ...toolingDraft, status: normalizePreparationOrderStatus(toolingDraft.status) } },
    } }),
    offsetVarnish: order.offsetVarnish ? {
      ...order.offsetVarnish,
      status: normalizePreparationOrderStatus(order.offsetVarnish.status),
      remark: order.offsetVarnish.remark ?? "",
    } : undefined,
    workflow: {
      ...order.workflow,
      preparationOrders,
      // Old screens still read this value. It is a single display adapter only.
      productionOrder: preparationOrders[0] ?? null,
    },
  };
}

function codePrefixForDate(value: string) {
  const date = new Date(value);
  const safeDate = Number.isNaN(date.getTime()) ? new Date() : date;
  return `${String(safeDate.getFullYear() % 100).padStart(2, "0")}${String(safeDate.getMonth() + 1).padStart(2, "0")}`;
}

/** Migrates only legacy PSR Sample Numbers while retaining each project's stable internal ID. */
export function migrateLegacyProjectCodes(orders: readonly Order[]): Order[] {
  const usedSequences = new Map<string, number>();
  const replacements = new Map<string, string>();
  const isLegacyPsrCode = (value: string) => /^PSR(?:#|\s|$)/i.test(value.trim());

  for (const order of orders) {
    const match = /^(\d{4})(\d{3})$/.exec(order.no.trim());
    if (match) usedSequences.set(match[1], Math.max(usedSequences.get(match[1]) ?? 0, Number(match[2])));
  }

  for (const order of [...orders].sort((left, right) =>
    left.createdAt.localeCompare(right.createdAt) || left.id.localeCompare(right.id),
  )) {
    if (!isLegacyPsrCode(order.no)) continue;
    const prefix = codePrefixForDate(order.createdAt);
    const nextSequence = (usedSequences.get(prefix) ?? 0) + 1;
    if (nextSequence > 999) throw new Error(`Monthly Sample Number sequence exhausted for ${prefix}.`);
    usedSequences.set(prefix, nextSequence);
    replacements.set(normalizeProjectCode(order.no), `${prefix}${String(nextSequence).padStart(3, "0")}`);
  }

  return orders.map((order) => {
    const code = replacements.get(normalizeProjectCode(order.no));
    if (!code) return order;
    const rootProjectNo = replacements.get(normalizeProjectCode(order.lineage.rootProjectNo)) ?? order.lineage.rootProjectNo;
    const sourceProjectNo = order.lineage.sourceProjectNo
      ? replacements.get(normalizeProjectCode(order.lineage.sourceProjectNo)) ?? order.lineage.sourceProjectNo
      : null;
    return {
      ...order,
      no: code,
      mainData: {
        ...order.mainData,
        mcNo: order.mainData.mcNo === order.no ? code : order.mainData.mcNo,
      },
      lineage: {
        ...order.lineage,
        rootProjectNo,
        sourceProjectNo,
      } as ProjectLineage,
    };
  });
}

function normalizePersistedOrders(orders: readonly Order[]) {
  return orders.map(normalizePersistedOrder);
}

function readPersistedOrders(saved: string): Order[] {
  const parsed: unknown = JSON.parse(saved);
  if (!Array.isArray(parsed) || !parsed.every((order) =>
    order && typeof order.id === "string" && typeof order.projectDate === "string" &&
    order.workflow && order.mainData && order.lineage && Array.isArray(order.processHistory),
  )) throw new Error("Invalid saved project data");

  return normalizePersistedOrders(parsed).map((order) =>
    reconcileOffsetVarnishSubmission(order, order.updatedAt),
  );
}

function readFaReferenceOrders(fallback: readonly Order[]) {
  const saved = window.localStorage.getItem(ordersStorageKey);
  return saved === null ? fallback : readPersistedOrders(saved);
}

/**
 * Browser-persisted prototype state. New records use the nested Project model, while the flat
 * display fields keep the existing dashboard and queue UI working unchanged.
 */
export function WorkflowOrdersProvider({ children, currentUserRole = "design", currentUserName = "System" }: { children: ReactNode; currentUserRole?: ProjectRole; currentUserName?: string }) {
  const [orders, publishOrders] = useState<Order[]>(() => normalizePersistedOrders(initialOrders));
  const [manualOffsetToolingRecords, setManualOffsetToolingRecords] = useState<ManualOffsetToolingRecord[]>([]);
  const [storageReady, setStorageReady] = useState(false);
  const latestOrders = useRef(orders);
  const lastStoredOrders = useRef<string | null | undefined>(null);
  const lastStoredManualTooling = useRef<string | null>(null);
  const latestManualTooling = useRef(manualOffsetToolingRecords);
  const designFileUrls = useRef<string[]>([]);
  const commitOrders = useCallback((
    change: (current: Order[]) => Order[] | string,
    label = "Project data",
    projectId?: string,
    projectScope?: (order: Order) => boolean,
  ): string => {
    if (!storageReady) return "Project data is still loading. Try again.";
    const current = latestOrders.current;
    let next: Order[];
    try {
      const stored = window.localStorage.getItem(ordersStorageKey);
      const storageChanged = stored !== lastStoredOrders.current;
      if (storageChanged && stored === null) return storageConflict;
      const persisted = storageChanged && stored !== null ? readPersistedOrders(stored) : current;
      const persistedById = new Map(persisted.map((order) => [order.id, order]));
      const isCurrent = (order: Order) => JSON.stringify(order) === JSON.stringify(persistedById.get(order.id));

      if (storageChanged && projectScope) {
        const scoped = current.filter(projectScope);
        if (scoped.length !== persisted.filter(projectScope).length || !scoped.every(isCurrent)) return storageConflict;
      } else if (storageChanged && projectId) {
        const expected = current.find((order) => matchesOrder(order, projectId));
        if (!expected || !isCurrent(expected)) return storageConflict;
      }

      const changed = change(current);
      if (typeof changed === "string") return changed;
      next = changed;
      const currentById = new Map(current.map((order) => [order.id, order]));
      const updates = new Map(next.filter((order) => currentById.get(order.id) !== order).map((order) => [order.id, order]));
      if (!updates.size) return "";

      // New projects allocate their Sample Number and lineage from the whole list.
      if (storageChanged && [...updates.keys()].some((id) => {
        const expected = currentById.get(id);
        return !expected || !isCurrent(expected);
      })) return storageConflict;

      const merged = storageChanged ? persisted.map((order) => updates.get(order.id) ?? order) : next;
      const serialized = JSON.stringify(merged);
      if (window.localStorage.getItem(ordersStorageKey) !== stored) return storageConflict;
      window.localStorage.setItem(ordersStorageKey, serialized);
      lastStoredOrders.current = storageChanged ? undefined : serialized;
    } catch {
      return label + " could not be saved to browser storage. Your last saved data is unchanged.";
    }

    // Keep remotely changed records on their original form baseline until reload.
    latestOrders.current = next;
    publishOrders(next);
    return "";
  }, [storageReady]);
  const setOrders = useCallback((change: (current: Order[]) => Order[]) => {
    const error = commitOrders(change);
    if (error) window.alert(error);
  }, [commitOrders]);
  const moveToStage = useCallback((order: Order, stage: WorkflowStage, options: { preserveStatus?: boolean } = {}) =>
    moveToStageWithActor(order, stage, { ...options, actor: currentUserName }), [currentUserName]);
  useEffect(() => {
    // Restore browser data after hydration so the server and initial client render agree.
    try {
      const saved = window.localStorage.getItem(ordersStorageKey);
      if (saved !== null) {
        latestOrders.current = readPersistedOrders(saved);
        publishOrders(latestOrders.current);
      }
      lastStoredOrders.current = saved;
      void cleanupFaFiles(() => readFaReferenceOrders(latestOrders.current)).catch(() => { /* Retry on a later open or FA save. */ });
    } catch {
      // Do not mark unreadable data as a writable baseline.
      lastStoredOrders.current = undefined;
    }
    try {
      const savedManualTooling = window.localStorage.getItem(manualToolingStorageKey);
      if (savedManualTooling !== null) {
        const parsed: unknown = JSON.parse(savedManualTooling);
        if (!Array.isArray(parsed) || !parsed.every((record) => record && typeof record.id === "string" && typeof record.mcNo === "string")) {
          throw new Error("Invalid saved manual tooling data");
        }
        latestManualTooling.current = parsed;
        setManualOffsetToolingRecords(parsed);
      }
      lastStoredManualTooling.current = savedManualTooling;
    } catch {
      // Keep unreadable storage intact.
    }
    setStorageReady(true);
  }, []);

  const commitManualTooling = useCallback((change: (current: ManualOffsetToolingRecord[]) => ManualOffsetToolingRecord[]) => {
    if (!storageReady) return false;
    try {
      const next = change(latestManualTooling.current);
      const serialized = JSON.stringify(next);
      if (window.localStorage.getItem(manualToolingStorageKey) !== lastStoredManualTooling.current) {
        window.alert("Manual tooling data changed in another tab. Reload the page before saving.");
        return false;
      }
      window.localStorage.setItem(manualToolingStorageKey, serialized);
      lastStoredManualTooling.current = serialized;
      latestManualTooling.current = next;
      setManualOffsetToolingRecords(next);
      return true;
    } catch {
      window.alert("Manual tooling could not be saved to browser storage. Your last saved data is unchanged.");
      return false;
    }
  }, [storageReady]);

  useEffect(() => () => {
    designFileUrls.current.forEach((url) => URL.revokeObjectURL(url));
    designFileUrls.current = [];
  }, []);

  const updateDrawingStatus = useCallback((projectId: string, status: DrawingStatus) => {
    if (!canUpdateDrawingStatus(currentUserRole) || !drawingStatusOptions.some((option) => option.value === status)) return;
    setOrders((current) => current.map((order) => {
      if (order.id !== projectId || order.workflow.currentStatus === "cancelled" || getDrawingStatus(order) === status) return order;
      return appendHistory({ ...order, workflow: { ...order.workflow, drawingStatus: status } }, {
        process: "drawing_status_updated",
        status,
        user: currentUserName,
        changeSummary: `Drawing status changed to ${drawingStatusOptions.find((option) => option.value === status)?.label}.`,
        remark: `Updated by ${currentUserName}.`,
      });
    }));
  }, [currentUserRole, currentUserName, setOrders]);

  const addProject = useCallback((values: ProjectFormValues, draftAction?: "save") => {
    const drawingLink = values.designFile
      ? URL.createObjectURL(values.designFile)
      : normalizeDrawingLink(values.drawingLink);
    if (values.designFile && drawingLink) {
      designFileUrls.current.push(drawingLink);
    }
    const error = commitOrders((currentOrders) => {
      const createdAt = new Date().toISOString();
      const code = nextOrderCode(currentOrders);
      const source = values.entryType === "version_up"
        ? currentOrders.find((order) => order.no === values.previousProjectCode) : undefined;
      if (values.entryType === "version_up") {
        if (!source || !eligibleVersionUpReference(source, currentOrders)) return "Select an eligible Version Up reference.";
        if (projectIdentity(source.mainData.custName) !== projectIdentity(values.mainData.custName) ||
          projectIdentity(source.mainData.partNo) !== projectIdentity(values.mainData.partNo) ||
          source.workflow.preparationType !== values.preparationType || source.workflow.convertingRoute !== (values.convertingRoute || null))
          return "Customer, PartNo, and preparation route must match the Version Up reference.";
      }
      const lineage: ProjectLineage =
        values.entryType === "version_up"
          ? createVersionUpLineage(currentOrders, values.previousProjectCode)
          : {
            entryType: "new",
            rootProjectNo: code,
            sourceProjectNo: null,
            versionNumber: 0,
          };
      const mainData = {
        ...normalizeBoardMaterialCapitalization(values.mainData),
        mcNo: values.mainData.mcNo.trim() || code,
      };
      // Offset starts in Prepress as soon as its Add Project submission succeeds.
      // Existing persisted projects keep their saved stage and legacy handoff path.
      const isDraft = draftAction === "save";
      const stage = !isDraft && values.preparationType === "offset" ? "offset-prepress" : "order";
      const details = workflowStageDetails[stage];
      const isVersionUp = lineage.entryType === "version_up";
      const process = stage === "order" && isVersionUp
        ? "Version Up"
        : details.process;
      const productionVersion = isVersionUp && values.preparationType === "converting" && values.convertingRoute === "by_production";
      const freshRequirement = (kind: "tooling" | "rubber") => {
        const previous = (kind === "tooling" ? source?.toolingOrders : source?.rubberOrders)?.at(-1);
        return [{ sequence: 1, continued: false, requirementType: previous?.requirementType ?? "",
          status: "ordered" as const, requestedBy: values.pic || "", supplier: previous?.supplier ?? "",
          orderDate: null, expectedDate: null, arrivalDate: null, invoiceNumber: "", price: "", remark: "" }];
      };
      const material = [mainData.boardQua, mainData.corFlut]
        .filter(Boolean)
        .join(" / ");

      return [
        {
          id: `project-${Date.now()}-${code}`,
          sourceProjectId: source?.id,
          lineage,
          mainData,
          workflow: {
            preparationType: values.preparationType || null,
            convertingRoute:
              values.preparationType === "converting" && values.convertingRoute
                ? values.convertingRoute
                : null,
            preparationOrders: productionVersion ? ["tooling", "rubber"] : [],
            productionOrder: productionVersion ? "tooling" : null,
            materialRequested: productionVersion,
            currentStage: currentStageForQueue(stage),
            currentProcess: isDraft ? "manual_project_draft" : stage === "order"
              ? isVersionUp
                ? `version_up_${lineage.versionNumber}`
                : "new_project"
              : details.process,
            currentStatus: isDraft ? "draft" : currentStatusForQueue(stage, details.status),
            drawingLink,
            drawingFileName: values.designFile?.name,
            designDecision: null,
            progress: details.progress,
          },
          toolingOrders: productionVersion ? freshRequirement("tooling") : [],
          rubberOrders: productionVersion ? freshRequirement("rubber") : [],
          materialRequests: [],
          offsetSpks: [],
          processHistory: [
            {
              process: isDraft ? "manual_project_draft" : isVersionUp ? "version_up" : "new_project",
              status: isDraft ? "draft" : isVersionUp ? "version_up" : "new",
              date: createdAt,
              user: currentUserName,
              changeSummary: isDraft ? "Project saved as Draft." : isVersionUp
                ? `Version Up ${lineage.versionNumber} created from ${lineage.sourceProjectNo}.`
                : drawingLink
                  ? values.designFile
                    ? `New project created with design file: ${values.designFile.name}.`
                    : "New project created with a design link."
                  : "New project created.",
              remark: mainData.remark.trim(),
            },
            ...(stage === "offset-prepress" ? [{
              process: details.process,
              status: details.status,
              date: createdAt,
              user: "System",
              changeSummary: "Automatically routed to Prepress after project creation.",
              remark: "",
            }] : []),
          ],
          createdAt,
          updatedAt: createdAt,
          no: code,
          customer: mainData.custName || "-",
          product: mainData.component || "-",
          description: mainData.remark || "-",
          material: material || "-",
          priority: "Medium",
          process: isDraft ? "Manual Draft" : process,
          pic: values.pic || "-",
          projectDate: values.projectDate
            ? displayDate(values.projectDate)
            : new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(createdAt)),
          deadline: displayDate(values.deadline),
          status: isDraft ? "Draft" : isVersionUp && stage === "order" ? "Version Up" : details.status,
          tone: details.tone,
          stage,
          progress: details.progress,
        },
        ...currentOrders,
      ];
    });
    if (error && values.designFile && drawingLink) {
      URL.revokeObjectURL(drawingLink);
      designFileUrls.current.pop();
    }
    return error;
  }, [currentUserName, commitOrders]);

  const createStandaloneRequirementOrder = useCallback(
    (
      kind: StandaloneRequirementKind,
      values: StandaloneRequirementOrderValues,
      continueWorkflow: boolean,
    ) => {
      const error = validateConvertingRequirement(values.requirement, continueWorkflow, kind);
      if (error) return error;
      if (!values.customer.trim() || !values.product.trim()) return "Customer and Product / Component are required.";
      return commitOrders((currentOrders) => {
        const createdAt = new Date().toISOString();
        const code = nextOrderCode(currentOrders);
        const stage = standaloneRequirementStage(kind);
        const details = workflowStageDetails[stage];
        const mainData = createStandaloneRequirementMainData(code, values);
        const status = normalizePreparationOrderStatus(values.requirement.status);
        const nextStage = continueWorkflow && isReadyToContinueRequirement(status) ? nextWorkflowStage[stage] : undefined;
        const requirement = {
          ...values.requirement,
          status,
          sequence: 1,
          continued: Boolean(nextStage),
        };
        const kindLabel = kind === "tooling" ? "Tooling" : "Rubber";
        const pic = values.pic.trim() || values.requirement.requestedBy.trim() || "-";
        const initialOrder: Order = {
          id: `standalone-${kind}-${Date.now()}-${code}`,
          lineage: {
            entryType: "new",
            rootProjectNo: code,
            sourceProjectNo: null,
            versionNumber: 0,
          },
          mainData,
          workflow: {
            preparationType: "converting",
            convertingRoute: "by_production",
            preparationOrders: [kind],
            productionOrder: kind,
            materialRequested: false,
            currentStage: currentStageForQueue(stage),
            currentProcess: details.process,
            currentStatus: currentStatusForQueue(stage, details.status),
            drawingLink: null,
            designDecision: null,
            progress: details.progress,
          },
          toolingOrders: kind === "tooling" ? [requirement] : [],
          rubberOrders: kind === "rubber" ? [requirement] : [],
          materialRequests: [],
          offsetSpks: [],
          processHistory: [
            {
              process: `standalone_${kind}_order`,
              status: requirement.status,
              date: createdAt,
              user: currentUserName,
              changeSummary: `Standalone ${kindLabel.toLowerCase()} order created for ${requirement.requirementType}.`,
              remark: requirement.remark.trim(),
            },
          ],
          createdAt,
          updatedAt: createdAt,
          no: code,
          customer: mainData.custName || "-",
          product: mainData.component || "-",
          description: mainData.remark || "-",
          material: mainData.boardQua || "-",
          priority: values.priority,
          process: details.process,
          pic,
          projectDate: displayDate(values.projectDate),
          deadline: displayDate(values.deadline),
          status: details.status,
          tone: details.tone,
          stage,
          progress: details.progress,
        };
        const completedOrder = nextStage
          ? moveToStage(initialOrder, nextStage)
          : initialOrder;

        return [completedOrder, ...currentOrders];
      }, kind === "tooling" ? "Tooling" : "Rubber");
    },
    [currentUserName, moveToStage, commitOrders],
  );

  const completeIncomingPreparation = useCallback(
    (orderNo: string, values: PreparationWorkflowUpdate) => {
      return commitOrders((currentOrders) => {
        const project = currentOrders.find((order) => matchesOrder(order, orderNo));
        if (values.toolingRequirement?.status === "ready") {
          const validationError = validateConvertingRequirement(values.toolingRequirement, false, "tooling");
          if (validationError) return validationError;
        }
        if (values.rubberRequirement?.status === "ready") {
          const validationError = validateConvertingRequirement(values.rubberRequirement, false, "rubber");
          if (validationError) return validationError;
        }
        if (project?.workflow.preparationType === "converting") {
          if (hasConvertingRequirementCompletion(project, "tooling") || hasConvertingRequirementCompletion(project, "rubber")) {
            return "The preparation plan contains a completed order and cannot be updated.";
          }
          if (project.stage !== "order" || project.workflow.currentStatus === "cancelled" || project.workflow.currentStatus === "completed") {
            return "The preparation plan can no longer be updated at this stage.";
          }
        }
        return currentOrders.map((order) => {
          if (!matchesOrder(order, orderNo)) return order;
          if (
            order.stage !== "order" ||
            order.workflow.currentStatus === "cancelled" ||
            !isCompleteIncomingPreparation(values) || lockedOffsetReadinessMasterFields(order).length > 0 || hasValidOffsetVarnishCompletion(order)
          ) {
            return order;
          }

          const selections = values.route === "by_production"
            ? selectedPreparationOrders(values)
            : [];
          let prepared = applyIncomingPreparation(order, values, currentUserName);
          if (selections.includes("tooling") && values.toolingRequirement) {
            const status = normalizePreparationOrderStatus(values.toolingRequirement.status);
            prepared = appendHistory({
              ...prepared,
              toolingOrders: [...prepared.toolingOrders.filter((record) => record.sequence !== 1), {
                ...values.toolingRequirement,
                status,
                sequence: 1,
                continued: false,
              }],
            }, {
              process: "tooling_requirement",
              status,
              user: currentUserName,
              changeSummary: "Tooling requirement added from Incoming Design.",
              remark: values.toolingRequirement.remark,
            });
          }
          if (selections.includes("rubber") && values.rubberRequirement) {
            const status = normalizePreparationOrderStatus(values.rubberRequirement.status);
            prepared = appendHistory({
              ...prepared,
              rubberOrders: [...prepared.rubberOrders.filter((record) => record.sequence !== 1),
                { ...values.rubberRequirement, status, sequence: 1, continued: false }],
            }, {
              process: "rubber_requirement",
              status,
              user: currentUserName,
              changeSummary: "Rubber requirement added from Incoming Design.",
              remark: values.rubberRequirement.remark,
            });
          }
          return moveToStage(
            prepared,
            values.route === "offset" ? "offset-prepress" : "design-progress",
          );
        });
      }, "Preparation plan", orderNo);
    },
    [currentUserName, moveToStage, commitOrders],
  );

  const updateIncomingRequirementDetails = useCallback(
    (
      orderNo: string,
      kind: PreparationOrderKind,
      values: RequirementUpdateValues,
      snapshot?: string,
    ) => {
      values = { ...values, status: normalizePreparationOrderStatus(values.status) };
      return commitOrders((currentOrders) => {
        const target = currentOrders.find((order) => matchesOrder(order, orderNo));
        if (!target || target.stage === "order") return "This order is no longer available.";
        const error = convertingRequirementEditError(target, kind);
        if (error) return error;
        if (snapshot !== undefined && convertingRequirementSnapshot(target, kind) !== snapshot) return "This order changed. Reopen Details and try again.";
        const validationError = validateConvertingRequirement(values, false, kind);
        if (validationError) return validationError;
        return currentOrders.map((order) => {
          if (order.id !== target.id) return order;

          const currentRecords = kind === "tooling"
            ? order.toolingOrders
            : order.rubberOrders;
          const previous = currentRecords.at(-1);
          const nextRecord = {
            ...values,
            sequence: previous?.sequence ?? currentRecords.length + 1,
            continued: false,
          };
          const nextRecords = previous
            ? [...currentRecords.slice(0, -1), nextRecord]
            : [...currentRecords, nextRecord];
          const label = kind === "tooling" ? "Tooling" : "Rubber";
          const updatedOrder = kind === "tooling"
            ? { ...order, toolingOrders: nextRecords }
            : { ...order, rubberOrders: nextRecords };
          const forwarded = kind === "tooling" ? order.workflow.toolingForwarded : order.workflow.rubberForwarded;
          if (!forwarded && isParallelPreparationPending(order)) {
            const readyKey = kind === "tooling" ? "toolingReady" : "rubberReady";
            updatedOrder.workflow = { ...updatedOrder.workflow, [readyKey]: isReadyToContinueRequirement(values.status) };
          }

          return appendHistory(updatedOrder, {
            process: `${kind}_requirement`,
            status: values.status,
            user: currentUserName,
            changeSummary: `${label} requirement updated from Incoming Design.`,
            remark: values.remark.trim(),
          });
        });
      }, kind === "tooling" ? "Tooling" : "Rubber", orderNo);
    },
    [currentUserName, commitOrders],
  );

  const submitDrawing = useCallback(
    (orderNo: string, values: DrawingSubmission) => {
      const drawingLink = normalizeDrawingLink(values.drawingLink);

      if (!drawingLink) return;

      setOrders((currentOrders) =>
        currentOrders.map((order) => {
          if (
            !matchesOrder(order, orderNo) ||
            order.stage !== "design-progress" ||
            order.workflow.currentStatus === "cancelled"
          ) {
            return order;
          }

          return moveToStage(
            applyDrawingSubmission(order, values, drawingLink, currentUserName),
            "review-approval",
          );
        }),
      );
    },
    [currentUserName, moveToStage, setOrders],
  );

  const completeDesignDecision = useCallback(
    (orderNo: string, decision: DesignDecision) => {
      setOrders((currentOrders) =>
        currentOrders.map((order) => {
          if (
            !matchesOrder(order, orderNo) ||
            order.stage !== "review-approval" ||
            order.workflow.currentStatus === "cancelled" ||
            !order.workflow.drawingLink
          ) {
            return order;
          }

          return moveToStage(
            applyDesignDecision(order, decision, currentUserName),
            decision === "approve"
              ? firstStageAfterDesignApproval(order)
              : "design-progress",
            { preserveStatus: decision === "revision" },
          );
        }),
      );
    },
    [currentUserName, moveToStage, setOrders],
  );

  const cancelIncomingProject = useCallback((orderId: string, reason: string) => {
    const cancellationReason = reason.trim();

    if (!cancellationReason) return "Cancellation reason is required.";

    const selected = latestOrders.current.find((order) => order.id === orderId);
    if (!selected) return "Project could not be found.";
    const projectId = selected.sourceProjectId ?? selected.id;
    const belongsToProject = (order: Order) => order.id === projectId || order.sourceProjectId === projectId;
    return commitOrders((currentOrders) => {
      const project = currentOrders.find((order) => order.id === projectId) ?? selected;
      if (!canCancelProject(project)) return "This project has already been closed.";
      const updatedAt = new Date().toISOString();
      return currentOrders.map((order) => {
        if (!belongsToProject(order) || order.workflow.currentStatus === "cancelled") return order;

        return {
          ...order,
          process: "Cancelled Project",
          status: "Cancelled",
          tone: "danger",
          stage: "completed",
          workflow: {
            ...order.workflow,
            currentStage: "completed",
            currentProcess: "project_cancelled",
            currentStatus: "cancelled",
          },
          processHistory: [
            ...order.processHistory,
            {
              process: "project_cancelled",
              stage: order.stage,
              status: "cancelled",
              date: updatedAt,
              user: currentUserName,
              changeSummary: "Project cancelled.",
              remark: cancellationReason,
            },
          ],
          updatedAt,
        };
      });
    }, "Project cancellation", undefined, belongsToProject);
  }, [currentUserName, commitOrders]);

  const editProject = useCallback((orderNo: string, values: ProjectFormValues, source?: "offset-prepress", draftAction?: "save" | "activate") => {
    const fileUrl = values.designFile ? URL.createObjectURL(values.designFile) : null;
    if (fileUrl) designFileUrls.current.push(fileUrl);
    const error = commitOrders((currentOrders) => {
      const current = currentOrders.find((order) => matchesOrder(order, orderNo));
      if (draftAction && (!current || current.workflow.currentStatus !== "draft" || current.stage !== "order")) return "This project is not a Draft.";
      if (draftAction === "activate" && (!values.preparationType || values.preparationType === "converting" && !values.convertingRoute ||
        current?.lineage.entryType === "new" && !values.mainData.partNo.trim())) return "Complete Preparation Type, Converting Method, and PartNo before activation.";
      if (draftAction && values.mainData.partNo.trim() && currentOrders.some((order) => order.id !== current?.id &&
        order.mainData.custName.trim().toLocaleLowerCase() === values.mainData.custName.trim().toLocaleLowerCase() &&
        order.mainData.partNo.trim().toLocaleLowerCase() === values.mainData.partNo.trim().toLocaleLowerCase()))
        return "A project with this Customer Name and PartNo already exists.";
      if (source === "offset-prepress" && (current?.workflow.preparationType !== "offset" || current.workflow.currentStatus === "cancelled")) {
        return "This Offset project can no longer be edited.";
      }
      if (current && current.stage !== "order" && current.workflow.preparationType !== values.preparationType &&
          (current.workflow.preparationType === "offset" || values.preparationType === "offset")) {
        return "The preparation type cannot be changed after the project has entered its workflow.";
      }
      return currentOrders.map((order) => {
        if (!matchesOrder(order, orderNo) || order.workflow.currentStatus === "cancelled") return order;
        const varnishSubmitted = isOffsetVarnishQueueOrder(order);
        const varnishLocked = varnishSubmitted && !canEditOffsetVarnish(order);
        const lockedMasterFields = lockedOffsetReadinessMasterFields(order);
        const readinessLocked = lockedMasterFields.length > 0;
        const planSubmitted = order.workflow.preparationType === "offset" &&
          (order.offsetPreparationPlan?.material?.state === "submitted" || Boolean(order.offsetPreparationRecords?.length));
        const preparationType = readinessLocked || planSubmitted ? order.workflow.preparationType : values.preparationType;
        const mainData = normalizeBoardMaterialCapitalization(values.mainData);
        if (readinessLocked) {
          Object.assign(mainData, Object.fromEntries(lockedMasterFields.map((field) => [field, order.mainData[field]])));
        }
        if (varnishLocked) {
          for (const field of varnishSpecificationFields) mainData[field] = order.mainData[field];
        }
        const changedVarnishReadiness = varnishSubmitted && (preparationType !== "offset" ||
          JSON.stringify(varnishSpecification(order.mainData)) !== JSON.stringify(varnishSpecification(mainData)));
        const preparationOrders = preparationType === "converting" && values.convertingRoute === "by_production"
          ? order.workflow.preparationOrders ?? []
          : [];
        const edited: Order = {
          ...order,
          mainData,
          ...(changedVarnishReadiness && order.offsetVarnish ? {
            offsetVarnish: {
              ...order.offsetVarnish,
              revision: (order.offsetVarnish.revision ?? 0) + 1,
              completion: undefined,
            },
          } : {}),
          customer: values.mainData.custName || "-",
          product: values.mainData.component || "-",
          description: values.mainData.remark || "-",
          material: lockedMasterFields.includes("boardQua") ? order.material : [mainData.boardQua, mainData.corFlut].filter(Boolean).join(" / ") || "-",
          pic: values.pic || "-",
          projectDate: displayDate(values.projectDate),
          deadline: displayDate(values.deadline),
          workflow: {
            ...order.workflow,
            preparationType,
            convertingRoute: preparationType === "converting" ? values.convertingRoute || null : null,
            preparationOrders,
            productionOrder: preparationOrders[0] ?? null,
            drawingLink: fileUrl ?? order.workflow.drawingLink,
            drawingFileName: values.designFile?.name ?? order.workflow.drawingFileName,
          },
        };
        if (order.workflow.preparationType === "offset") {
          const progress = { ...order.offsetPreparationProgress };
          for (const step of offsetCompletionSteps) {
            if (preparationType !== "offset" || offsetPreparationFingerprint(edited, step) !== offsetPreparationFingerprint(order, step)) {
              progress[step] = { revision: (progress[step]?.revision ?? 0) + 1 };
            }
          }
          if (Object.keys(progress).length) edited.offsetPreparationProgress = progress;
        }
        const activated = draftAction === "activate" ? {
          ...edited,
          stage: (preparationType === "offset" ? "offset-prepress" : "order") as WorkflowStage,
          process: preparationType === "offset" ? "Prepress" : "New Project",
          status: preparationType === "offset" ? "Waiting for Prepress" : "New",
          tone: "info" as const,
          progress: preparationType === "offset" ? 62 : 0,
          workflow: {
            ...edited.workflow,
            currentStage: preparationType === "offset" ? "preparation" as const : "order" as const,
            currentProcess: preparationType === "offset" ? "Prepress" : "new_project",
            currentStatus: preparationType === "offset" ? "waiting" as const : "new" as const,
            progress: preparationType === "offset" ? 62 : 0,
          },
        } : edited;
        const saved = appendHistory(activated, {
          process: draftAction === "activate" ? "draft_activated" : draftAction === "save" ? "draft_saved" : "project_updated",
          status: draftAction === "activate" ? "activated" : draftAction === "save" ? "draft" : "updated",
          user: currentUserName,
          changeSummary: draftAction === "activate" ? "Project Draft activated." : draftAction === "save" ? "Project Draft saved." : source === "offset-prepress"
            ? "Project data edited from Offset Prepress details."
            : "Project data edited from Incoming Design details.",
          remark: values.mainData.remark.trim(),
        });
        return draftAction === "activate" && preparationType === "offset" ? appendHistory(saved, {
          process: "Prepress", status: "Waiting for Prepress", user: "System",
          changeSummary: "Automatically routed to Prepress after project creation.", remark: "",
        }) : saved;
      });
    }, "Project data", orderNo);
    if (error && fileUrl) {
      URL.revokeObjectURL(fileUrl);
      designFileUrls.current.pop();
    }
    return error;
  }, [currentUserName, commitOrders]);

  const updateOrder = useCallback(
    (orderNo: string, values: Partial<OrderFormValues>) => {
      setOrders((currentOrders) =>
        currentOrders.map((order) =>
          matchesOrder(order, orderNo) && order.workflow.currentStatus !== "cancelled"
            ? appendHistory(applyOrderValues(order, values), {
              process: "project_updated",
              status: "updated",
              user: currentUserName,
              changeSummary: "Project information updated.",
              remark: values.description?.trim() ?? "",
            })
            : order,
        ),
      );
    },
    [currentUserName, setOrders],
  );

  const saveConvertingRequirement = useCallback((
    kind: StandaloneRequirementKind,
    orderNo: string,
    values: RequirementUpdateValues,
    continueWorkflow: boolean,
    saveMode: "draft" | "repeat" = "draft",
    snapshot?: string,
  ) => {
    const label = kind === "tooling" ? "Tooling" : "Rubber";
    return commitOrders((orders) => {
      const order = orders.find((item) => matchesOrder(item, orderNo));
      if (!order) return "This order is no longer available.";
      const recordsKey = kind === "tooling" ? "toolingOrders" : "rubberOrders";
      const readyKey = kind === "tooling" ? "toolingReady" : "rubberReady";
      const forwardedKey = kind === "tooling" ? "toolingForwarded" : "rubberForwarded";
      const records = order[recordsKey];
      const previous = records.at(-1);
      const isInitialQueueTask = isInRequirementQueue(order, kind);
      const editError = convertingRequirementEditError(order, kind);
      const repeat = saveMode === "repeat" && Boolean(previous) &&
        (!isInitialQueueTask || Boolean(editError));
      if (repeat) {
        if (!canAddRepeatRequirement(order, kind)) return "A new order cannot be added at this stage.";
      } else if (editError) return editError;
      if (snapshot !== undefined && convertingRequirementSnapshot(order, kind) !== snapshot) return "This order changed. Reopen the form and try again.";
      if (continueWorkflow && !convertingRequirementCanContinue(order)) return "This order cannot continue while drawing review is pending.";
      const error = validateConvertingRequirement(values, continueWorkflow, kind);
      if (error) return error;

      // A later order must not reset or re-run the handoff of an earlier order.
      const continuesInitial = isInitialQueueTask && !repeat && !order.workflow[forwardedKey];
      const isParallel = continuesInitial && isParallelPreparationPending(order);
      const record = {
        ...values,
        sequence: !repeat && previous ? previous.sequence : (previous?.sequence ?? 0) + 1,
        continued: continueWorkflow,
      };
      const updated = appendHistory({
        ...order,
        [recordsKey]: repeat || !previous ? [...records, record] : [...records.slice(0, -1), record],
      }, {
        process: `${kind}_requirement`,
        status: values.status,
        user: currentUserName,
        changeSummary: continueWorkflow ? `${label} order #${record.sequence} completed.` : `${label} order #${record.sequence} draft saved.`,
        remark: values.remark.trim(),
      });

      let next = updated;
      if (isParallel) {
        const prepared = { ...updated, workflow: { ...updated.workflow, [readyKey]: isReadyToContinueRequirement(values.status), [forwardedKey]: continueWorkflow } };
        next = continueWorkflow && isParallelPreparationComplete(prepared) ? moveToStage(prepared, "sample-progress") : prepared;
      } else if (continuesInitial && !isDrawingReviewPendingStage(order.stage)) {
        if (continueWorkflow) {
          const forwarded = { ...updated, workflow: { ...updated.workflow, [readyKey]: true, [forwardedKey]: true } };
          next = !isConvertingRequirementStage(order.stage) ? forwarded
            : order.requirementBranch || forwarded.workflow.materialRequested ? moveToStage(forwarded, "material-request")
            : hasUnforwardedPreparationOrder(forwarded) ? withRequirementDetailsStatus(forwarded, kind)
            : moveToStage(forwarded, "sample-progress");
        } else if (isConvertingRequirementStage(order.stage)) {
          next = withRequirementDetailsStatus(updated, kind);
        }
      }
      return orders.map((item) => item.id === order.id ? next : item);
    }, label, orderNo);
  }, [currentUserName, moveToStage, commitOrders]);

  const saveToolingRequirement = useCallback<WorkflowOrdersContextValue["saveToolingRequirement"]>(
    (...args) => saveConvertingRequirement("tooling", ...args), [saveConvertingRequirement],
  );
  const saveRubberRequirement = useCallback<WorkflowOrdersContextValue["saveRubberRequirement"]>(
    (...args) => saveConvertingRequirement("rubber", ...args), [saveConvertingRequirement],
  );

  const saveMaterialRequest = useCallback(
    (orderNo: string, values: MaterialRequestValues, continueWorkflow: boolean) => {
      setOrders((currentOrders) =>
        currentOrders.map((order) => {
          const isMaterialQueue = Boolean(
            materialRequestQueueEntries(order).some((entry) => entry.id === order.id),
          );
          if (
            !matchesOrder(order, orderNo) ||
            !isMaterialQueue ||
            order.workflow.currentStatus === "cancelled" ||
            (order.workflow.preparationType === "offset" && (!isLegacyOffsetPreparation(order) || !canEditOffsetPreparation(order, "material")))
          ) {
            return order;
          }

          // Offset MI always retains the project master Material. Its form is
          // intentionally read-only, and this guard also protects callers
          // outside the form from overwriting it.
          const savedValues = order.workflow.preparationType === "offset"
            ? {
              ...values,
              material: order.mainData.boardQua || (order.material === "-" ? "" : order.material) || order.materialRequests.at(-1)?.material || "",
              unit: values.unit || "sheet",
            }
            : values;
          if (order.workflow.preparationType === "offset" && validateOffsetMaterialValues(savedValues, "draft")) return order;
          const replacesOffsetRecord = order.workflow.preparationType === "offset" && order.materialRequests.length > 0;
          const record = {
            ...savedValues,
            sequence: replacesOffsetRecord ? order.materialRequests.at(-1)!.sequence : order.materialRequests.length + 1,
          };
          const updated = appendHistory(
            {
              ...order,
              materialRequests: replacesOffsetRecord ? [...order.materialRequests.slice(0, -1), record] : [...order.materialRequests, record],
              workflow: {
                ...order.workflow,
                materialRequested: true,
                materialReady: order.workflow.preparationType === "offset"
                  ? savedValues.status === "released" || savedValues.status === "received"
                  : order.workflow.materialReady,
                materialForwarded: continueWorkflow && savedValues.source
                  ? { ...order.workflow.materialForwarded, [savedValues.source]: true }
                  : order.workflow.materialForwarded,
              },
            },
            {
              source: savedValues.source,
              process: "material_request",
              status: savedValues.status,
              user: currentUserName,
              changeSummary: `Material request ${savedValues.miNumber} updated to ${savedValues.status}.${order.workflow.preparationType !== "offset" && savedValues.offsetNextStep ? ` Next step: ${savedValues.offsetNextStep === "tooling_plate" ? "Tooling / Plate" : "Block / Spot Varnish"}.` : ""}`,
              remark: savedValues.remark.trim(),
            },
          );

          // Legacy Offset MI is a draft-only adapter to its existing queue.
          if (order.workflow.preparationType === "offset") return updated;

          if (isParallelPreparationPending(order)) {
            const ready = savedValues.status === "released" || savedValues.status === "received";
            const prepared = { ...updated, workflow: {
              ...updated.workflow,
              materialReady: ready && (continueWorkflow || Boolean(order.workflow.materialReady)),
            } };
            return isParallelPreparationComplete(prepared) ? moveToStage(prepared, "sample-progress") : prepared;
          }

          const canMoveToNextStage =
            ["converting-design", "converting-production", "material-request", "offset-material-request"].includes(order.stage) ||
            savedValues.status === "released" ||
            savedValues.status === "received";

          const nextStage = continueWorkflow && canMoveToNextStage
            ? (["converting-design", "converting-production"].includes(order.stage)
                ? "sample-progress"
                : order.stage === "material-request" || order.stage === "offset-material-request"
                  ? nextStageForOrder(updated)
                  : undefined)
            : undefined;

          return nextStage ? moveToStage(updated, nextStage) : updated;

        }),
      );
    },
    [currentUserName, moveToStage, setOrders],
  );

  const commitOffsetPreparation = useCallback((projectId: string, label: string, change: OffsetPreparationChange, checkPrinting = false) => {
    let updated: Order | undefined;
    const error = commitOrders((current) => {
      const order = current.find((item) => item.id === projectId);
      if (!order) return "Offset project could not be found.";
      const timestamp = new Date().toISOString();
      const saved = change(order, timestamp);
      if (typeof saved === "string") return saved;
      const next = checkPrinting ? routeReadyOffsetToPrinting(saved, timestamp) : saved;
      updated = next;
      return current.map((item) => item.id === projectId ? next : item);
    }, label, projectId);
    return error || updated || "Offset project could not be found.";
  }, [commitOrders]);

  const saveOffsetStep = useCallback((
    projectId: string,
    step: OffsetCompletionStep,
    action: OffsetPreparationSaveAction,
    expectedSnapshot: string,
    validationError: string,
    ready: boolean,
    apply: (order: Order, timestamp: string) => Order | string,
  ) => {
    const { label, process, stage } = offsetPreparationHistory[step];
    if (validationError) return validationError;
    if (action !== "draft" && action !== "continue") return "Select a save action.";

    return offsetPreparationError(commitOffsetPreparation(projectId, label, (order, timestamp) => {
      if (step === "tooling") {
        const access = offsetToolingEditAccess(order);
        if (access.kind === "locked") return access.reason;
      } else if (!canEditOffsetPreparation(order, step)) return label + " cannot be edited at this stage.";
      if (action === "continue" && !canContinueOffsetPreparation(order, step)) return label + " has no submitted preparation branch.";
      if (offsetPreparationSnapshot(order, step) !== expectedSnapshot) return label + " data changed. Reopen the editor and try again.";

      const next = apply(order, timestamp);
      if (typeof next === "string") return next;
      const fingerprint = offsetPreparationFingerprint(next, step);
      const previous = order.offsetPreparationProgress?.[step];
      const record = offsetPreparationRecord(next, step)!;
      const dataChanged = fingerprint !== offsetPreparationFingerprint(order, step);
      if (action === "draft" && !dataChanged && record.remark === offsetPreparationRecord(order, step)?.remark) return order;

      return appendHistory({
        ...next,
        offsetPreparationProgress: {
          ...order.offsetPreparationProgress,
          [step]: {
            revision: (previous?.revision ?? 0) + 1,
            completion: action === "continue" ? { actor: currentUserName, timestamp, fingerprint } : undefined,
          },
        },
      }, {
        process,
        stage,
        status: "status" in record ? record.status : ready ? "Ready" : "Waiting",
        user: currentUserName,
        changeSummary: label + (action === "continue" ? ": Save & Continue." : step === "material" ? ": Save MI." : ": Save Draft."),
        remark: record.remark,
      }, timestamp);
    }, action === "continue"));
  }, [commitOffsetPreparation, currentUserName]);

  const saveOffsetPrepress = useCallback<OffsetPreparationSave<OffsetPrepressValues>>(
    (projectId, values, action, snapshot) => saveOffsetStep(
      projectId, "prepress", action, snapshot, validateOffsetPrepressValues(values, action), isOffsetPrepressReady(values),
      (order, timestamp) => ({
        ...order,
        offsetPrepress: {
          ...values,
          noJoPnCode: order.mainData.mcNo || order.offsetPrepress?.noJoPnCode || "",
          remark: values.remark.trim(),
          recordedAt: timestamp,
          updatedBy: currentUserName,
        },
      }),
    ),
    [currentUserName, saveOffsetStep],
  );

  const saveOffsetMaterial = useCallback<OffsetPreparationSave<MaterialRequestValues>>(
    (projectId, values, action, snapshot) => saveOffsetStep(
      projectId, "material", action, snapshot, validateOffsetMaterialValues(values, action), isOffsetMaterialReady(values),
      (order) => {
        const previous = order.materialRequests.at(-1);
        return {
          ...order,
          materialRequests: [...order.materialRequests.slice(0, -1), {
            sequence: previous?.sequence ?? 1,
            ...(previous?.offsetNextStep ? { offsetNextStep: previous.offsetNextStep } : {}),
            miNumber: previous?.miNumber ?? "OMI-" + order.no.replace("#", "-") + "-1",
            requestedBy: previous?.requestedBy ?? (order.pic === "-" ? "" : order.pic),
            status: values.status,
            requestDate: values.requestDate,
            material: offsetMaterialName(order),
            quantity: values.quantity.trim(),
            unit: values.unit,
            remark: values.remark.trim(),
          }],
          workflow: { ...order.workflow, materialRequested: true, materialReady: !validateOffsetMaterialValues(values, "continue") },
        };
      },
    ),
    [saveOffsetStep],
  );

  const saveOffsetTooling = useCallback<OffsetPreparationSave<OffsetToolingValues>>(
    (projectId, values, action, snapshot) => {
      const status = values.status;
      if (!isToolingStatus(status)) return "Select a Tooling Status.";
      return saveOffsetStep(
        projectId, "tooling", action, snapshot, "", isOffsetToolingReady(values),
        (order) => {
          const record = activeOffsetTooling(order)!;
          const revising = order.qcRevisionTarget === "offset-plate" || Boolean(order.qcRevisionTargets?.includes("offset-plate"));
          const input = {
            ...values,
            mcNo: !revising && record.mcNo?.trim() ? record.mcNo : values.mcNo,
            grammage: !revising && record.grammage?.trim() ? record.grammage : values.grammage,
            priority: !revising && record.priority ? record.priority : values.priority,
            machine: !revising && record.machine ? record.machine : values.machine,
            orderDate: values.status !== "ready" && !revising && record.orderDate ? record.orderDate : values.orderDate,
            expectedDate: values.status !== "ready" && !revising && record.expectedDate ? record.expectedDate : values.expectedDate,
          };
          const error = validateOffsetToolingValues(input, action, record);
          if (error) return error;
          return {
            ...order,
            offsetToolingRecords: order.offsetToolingRecords?.map((item) => item.id === record.id ? {
              ...record,
              ...input,
              id: record.id,
              recordedAt: record.recordedAt,
              updatedBy: currentUserName,
              price: normalizeOffsetToolingPrice(input.price)!,
              remark: values.remark.trim(),
            } : item),
          };
        },
      );
    },
    [currentUserName, saveOffsetStep],
  );

  const saveOffsetVarnish = useCallback<OffsetPreparationSave<OffsetVarnishValues>>(
    (projectId, values, action, expectedSnapshot) => {
      const validationError = validateOffsetVarnishValues(values, action);
      const status = values.status;
      if (validationError || !status) return validationError;
      if (action !== "draft" && action !== "continue") return "Select a Varnish save action.";

      return offsetPreparationError(commitOffsetPreparation(projectId, "Varnish", (order, timestamp) => {
        if (order.workflow.currentStatus === "cancelled") return "Varnish cannot be edited on a cancelled project.";
        if (hasValidOffsetVarnishCompletion(order)) return "Varnish has been completed and cannot be edited.";
        if (!canEditOffsetVarnish(order)) return "Varnish can only be edited for an active project with submitted Varnish before Printing.";
        if (offsetVarnishSnapshot(order) !== expectedSnapshot) return "Varnish data changed. Reopen the editor and try again.";
        const previous = order.offsetVarnish;
        const remark = values.remark.trim();
        const statusChanged = status !== (previous?.status ?? defaultOffsetPreparationStatus);
        if (action === "draft" && previous && !statusChanged && remark === previous.remark) return order;

        const varnish: OffsetVarnishRecord = {
          status,
          remark,
          updatedAt: timestamp,
          updatedBy: currentUserName,
          revision: (previous?.revision ?? 0) + 1,
          completion: action === "continue"
            ? { actor: currentUserName, timestamp, fingerprint: offsetVarnishFingerprint(order, status) }
            : undefined,
        };
        return appendHistory({ ...order, offsetVarnish: varnish }, {
          process: "offset_varnish",
          stage: "offset-varnish",
          status,
          user: currentUserName,
          changeSummary: action === "continue"
            ? "Offset Block / Spot Varnish: Save & Continue."
            : "Offset Block / Spot Varnish: Save Draft.",
          remark,
        }, timestamp);
      }, action === "continue"));
    },
    [commitOffsetPreparation, currentUserName],
  );

  const savePrinting = useCallback((projectId: string, notes: string, expectedUpdatedAt: string, statuses: OffsetPrintingStatuses, complete: boolean) => {
    if (typeof notes !== "string") return "Enter valid Process Notes.";
    return offsetPreparationError(commitOffsetPreparation(projectId, "Press / Printing", (order, timestamp) => {
      if (order.stage === "offset-press" && !evaluateOffsetReadiness(order).ready) {
        return "Press / Printing requires valid completion for all selected preparations before QC.";
      }
      if (!canEditOffsetPrinting(order)) return "Press / Printing cannot be edited at this stage.";
      if (order.updatedAt !== expectedUpdatedAt) return "Printing data changed. Reopen the editor and try again.";
      if (!validOffsetPrintingStatuses(statuses)) return "Select Waiting or Done for each process.";
      if (complete && !offsetPrintingDone(statuses)) return "Printing, Glue, Finishing, and Diecut must all be Done before continuing to QC.";
      const printing = { statuses: { ...statuses }, notes: notes.trim(), recordedAt: timestamp, updatedBy: currentUserName };
      if (!complete) return { ...order, offsetPrinting: printing, updatedAt: timestamp };
      const values = { description: notes.trim() };
      const handedOff = appendHistory(applyOffsetHandoffValues({ ...order, offsetPrinting: printing }, values), {
        process: "handoff_details_updated", stage: "offset-press", status: "updated", user: currentUserName,
        pic: order.pic, deadline: order.deadline, changeSummary: "Task handoff details updated.", remark: values.description,
      }, timestamp);
      const qc = moveToStageWithActor(handedOff, "quality-control", { actor: currentUserName, timestamp });
      return qc === handedOff ? "Press / Printing completion could not be verified." : qc;
    }));
  }, [commitOffsetPreparation, currentUserName]);

  const completeOffsetPrinting = useCallback((projectId: string, notes: string, expectedUpdatedAt: string, statuses: OffsetPrintingStatuses) => savePrinting(projectId, notes, expectedUpdatedAt, statuses, true), [savePrinting]);
  const saveOffsetPrinting = useCallback((projectId: string, notes: string, expectedUpdatedAt: string, statuses: OffsetPrintingStatuses) => savePrinting(projectId, notes, expectedUpdatedAt, statuses, false), [savePrinting]);

  const saveOffsetPreparationPlan = useCallback(
    (projectId: string, values: OffsetPreparationPlanValues, expectedSnapshot: string) => {
      if (!draftOffsetPlan(values)) return "Use Update to submit the preparation plan.";
      const tooling = values.tooling;
      const draft = tooling?.draft;
      return commitOffsetPreparation(projectId, "Preparation plan", (order, timestamp) => {
        if (!canChangeOffsetPreparationPlan(order)) return "This preparation plan can no longer be changed.";
        if (offsetPlanSnapshot(order) !== expectedSnapshot) return "Preparation plan changed. Reopen Details and try again.";
        const existing = order.offsetPreparationPlan;
        const savedDraft = existing?.tooling?.draft;
        let planValues = values;
        if (tooling && draft && JSON.stringify(draft) !== JSON.stringify(savedDraft)) {
          if (draft.status !== "ready" && ((savedDraft?.orderDate && draft.orderDate !== savedDraft.orderDate) ||
              (savedDraft?.expectedDate && draft.expectedDate !== savedDraft.expectedDate))) return "Saved Tooling dates cannot be changed.";
          const validationError = validateOffsetToolingValues(draft, savedDraft ? "draft" : "add", savedDraft);
          if (validationError) return validationError;
          planValues = { ...values, tooling: { ...tooling, draft: { ...draft, price: normalizeOffsetToolingPrice(draft.price)! } } };
        }
        const plan = createOffsetPreparationPlan(order.id, planValues, currentUserName, timestamp, existing?.tooling);
        if (existing && JSON.stringify({ ...existing, updatedAt: timestamp, updatedBy: currentUserName }) === JSON.stringify(plan)) return order;
        return appendHistory({
          ...order,
          offsetPreparationPlan: plan,
          offsetPreparationRecords: order.offsetPreparationRecords ?? [],
        }, {
          process: "offset_preparation_plan",
          stage: "offset-prepress",
          status: "draft",
          user: currentUserName,
          changeSummary: "Offset preparation plan saved as draft.",
          remark: plan.remark ?? "",
        }, timestamp);
      });
    },
    [commitOffsetPreparation, currentUserName],
  );

  const submitOffsetMaterialPreparation = useCallback(
    (projectId: string, values: OffsetPreparationSubmission, expectedSnapshot: string) => {
      const validationError = validateOffsetPreparationSubmission(values);
      if (validationError) return validationError;
      return offsetPreparationError(commitOffsetPreparation(projectId, "Preparation plan", (order, timestamp) => {
        if (!canChangeOffsetPreparationPlan(order)) return "This preparation plan can no longer be changed.";
        if (offsetPlanSnapshot(order) !== expectedSnapshot) return "Preparation plan changed. Reopen Details and try again.";
        const savedDraft = order.offsetPreparationPlan?.tooling?.draft;
        if (values.rows.includes("tooling") && values.toolingDraft?.status !== "ready" && (
          (savedDraft?.orderDate && values.toolingDraft?.orderDate !== savedDraft.orderDate) ||
          (savedDraft?.expectedDate && values.toolingDraft?.expectedDate !== savedDraft.expectedDate)
        )) return "Saved Tooling dates cannot be changed.";
        const toolingDraft = values.rows.includes("tooling") ? values.toolingDraft : undefined;
        const plan = createOffsetPreparationPlan(order.id, {
          material: { state: "submitted" },
          ...(toolingDraft ? { tooling: { state: "submitted", draft: { ...toolingDraft, price: normalizeOffsetToolingPrice(toolingDraft.price)! } } } : {}),
          ...(values.rows.includes("varnish") ? { varnish: { state: "submitted" } } : {}),
          remark: values.remark,
        }, currentUserName, timestamp, order.offsetPreparationPlan?.tooling);
        const records = appendOffsetPreparationRecords(order.offsetPreparationRecords, plan, currentUserName, timestamp);
        const tooling = plan.tooling?.draft ? {
          ...plan.tooling.draft,
          id: "offset-tooling-" + order.id + "-" + timestamp,
          recordedAt: timestamp,
          updatedBy: currentUserName,
        } : undefined;
        let submitted = appendHistory({
          ...order,
          offsetPreparationPlan: plan,
          offsetPreparationRecords: records,
          ...(plan.varnish && !order.offsetVarnish ? {
            offsetVarnish: { status: defaultOffsetPreparationStatus, remark: "", updatedAt: timestamp, updatedBy: currentUserName },
          } : {}),
          ...(tooling ? {
            offsetToolingRecords: [...(order.offsetToolingRecords ?? []), tooling],
            offsetToolingId: tooling.id,
          } : {}),
        }, {
          process: "offset_preparation_plan",
          stage: "offset-prepress",
          status: "submitted",
          user: currentUserName,
          changeSummary: "Offset Material preparation submitted: " + submittedOffsetPreparationKinds(plan).join(", ") + ".",
          remark: plan.remark ?? "",
        }, timestamp);
        if (tooling) submitted = appendHistory(submitted, {
          process: "offset_tooling",
          stage: "offset-plate",
          status: "submitted",
          user: currentUserName,
          changeSummary: `Offset Tooling / Plate ${tooling.mcNo.trim() || "record"} submitted from Prepress.`,
          remark: plan.remark ?? "",
        }, timestamp);
        if (plan.varnish) submitted = appendHistory(submitted, {
          process: "offset_varnish",
          stage: "offset-varnish",
          status: "submitted",
          user: currentUserName,
          changeSummary: "Offset Block / Spot Varnish monitoring submitted from Prepress.",
          remark: plan.remark ?? "",
        }, timestamp);

        return moveToStage({
          ...submitted,
          workflow: { ...submitted.workflow, offsetHandoffRemark: plan.remark ?? "" },
        }, "offset-material-request");
      }, true));
    },
    [commitOffsetPreparation, currentUserName, moveToStage],
  );

  const createOffsetTooling = useCallback((orderNo: string, values: OffsetToolingValues) => {
    const error = validateOffsetToolingValues(values, "add");
    if (error) return error;
    return commitOrders((currentOrders) => {
      const order = currentOrders.find((item) => matchesOrder(item, orderNo));
      if (!order || !canAddLegacyOffsetTooling(order)) return "Tooling can only be added to an eligible active Offset project.";
      const timestamp = new Date().toISOString();
      const record = {
        ...values,
        price: normalizeOffsetToolingPrice(values.price)!,
        id: `offset-tooling-${Date.now()}-${(order.offsetToolingRecords ?? []).length + 1}`,
        recordedAt: timestamp,
        updatedBy: currentUserName,
      };
      const updated = appendHistory({
        ...order,
        offsetToolingRecords: [...(order.offsetToolingRecords ?? []), record],
        offsetToolingId: record.id,
      }, {
        process: "offset_tooling",
        stage: "offset-plate",
        status: "created",
        user: currentUserName,
        changeSummary: `Offset Tooling / Plate ${values.mcNo.trim() || "record"} created.`,
        remark: values.remark.trim(),
      }, timestamp);
      return currentOrders.map((item) => item.id === order.id ? updated : item);
    }, "Tooling / Plate", orderNo);
  }, [currentUserName, commitOrders]);

  const updateOffsetTooling = useCallback((orderNo: string, toolingId: string, values: OffsetToolingValues, snapshot?: string) => {
    const order = latestOrders.current.find((item) => matchesOrder(item, orderNo));
    if (!order || !isLegacyOffsetPreparation(order) || toolingId !== order.offsetToolingId) {
      return "This legacy Tooling / Plate record cannot be edited.";
    }
    return saveOffsetTooling(order.id, values, "draft", snapshot ?? offsetPreparationSnapshot(order, "tooling"));
  }, [saveOffsetTooling]);

  const createManualOffsetTooling = useCallback((values: ManualOffsetToolingValues) => {
    const status = values.status;
    if (!isToolingStatus(status) || validateOffsetToolingValues(values, "draft")) return;
    commitManualTooling((current) => [
      ...current,
      {
        ...values,
        status,
        id: `offset-manual-tooling-${Date.now()}-${current.length + 1}`,
        recordedAt: new Date().toISOString(),
        updatedBy: currentUserName,
      },
    ]);
  }, [currentUserName, commitManualTooling]);

  const updateManualOffsetTooling = useCallback((toolingId: string, values: ManualOffsetToolingValues) => {
    const status = values.status;
    if (!isToolingStatus(status) || validateOffsetToolingValues(values, "draft")) return;
    const existing = latestManualTooling.current.find((record) => record.id === toolingId);
    if (!existing) return;
    const received = !existing.receivedDate && values.receivedDate;
    const changeSummary = received
      ? `Offset Tooling / Plate ${values.mcNo.trim() || "record"} received on ${values.receivedDate}.`
      : `Offset Tooling / Plate ${values.mcNo.trim() || "record"} updated.`;
    const saved = commitManualTooling((current) => current.map((record) => record.id === toolingId
      ? { ...record, ...values, status, id: toolingId, recordedAt: record.recordedAt, updatedBy: currentUserName }
      : record));
    if (!saved) return;
    setOrders((current) => current.map((order) => order.offsetToolingId === toolingId && order.workflow.currentStatus !== "cancelled"
      ? appendHistory(order, {
        process: "offset_tooling",
        stage: "offset-plate",
        status: received ? "received" : "updated",
        user: currentUserName,
        changeSummary,
        remark: values.remark.trim(),
      })
      : order));
  }, [currentUserName, commitManualTooling, setOrders]);

  const saveOffsetSpk = useCallback(
    (orderNo: string, values: OffsetSpkValues, continueWorkflow: boolean) => {
      if (values.status !== "design_offset" ||
          ![values.fgQuantity, values.paperType, values.grammage, values.planoSize, values.up, values.planoSheets,
            values.colors, values.machine, values.finishing, values.deadline].every((value) => typeof value === "string" && value.trim())) return;
      setOrders((currentOrders) =>
        currentOrders.map((order) => {
          if (
            !matchesOrder(order, orderNo) ||
            order.workflow.preparationType !== "offset" ||
            order.stage !== "offset-design" ||
            order.workflow.currentStatus === "cancelled" || order.workflow.currentStatus === "completed"
          ) {
            return order;
          }

          const updated = appendHistory(
            {
              ...order,
              offsetSpks: [
                ...order.offsetSpks,
                {
                  ...values,
                  id: nextSpkNumber(order),
                  createdAt: new Date().toISOString(),
                },
              ],
            },
            {
              process: "offset_spk",
              status: values.status,
              user: currentUserName,
              changeSummary: `Offset SPK created for ${values.productName}.`,
              remark: values.remark.trim(),
            },
          );
          return continueWorkflow ? moveToStage(updated, "offset-prepress") : updated;
        }),
      );
    },
    [currentUserName, moveToStage, setOrders],
  );

  const attachSampleFile = useCallback((order: Order, attachment: SampleAttachmentInput | undefined, timestamp: string): Order | string => {
    if (!attachment) return order;
    if (!["design", "superadmin"].includes(currentUserRole)) return "Only Design and Superadmin can upload the sample file.";
    if (order.sampleAttachment) return "This project already has a sample file.";
    const error = validateSampleAttachment(attachment);
    if (error) return error;
    return appendHistory({ ...order, sampleAttachment: { ...attachment, name: attachment.name.trim(), uploadedAt: timestamp, uploadedBy: currentUserName } }, {
      process: "sample_attachment_uploaded", stage: order.stage, status: "uploaded", user: currentUserName,
      changeSummary: "Sample file uploaded.", remark: attachment.name.trim(),
    }, timestamp);
  }, [currentUserName, currentUserRole]);

  const returnRevision = useCallback((projectId: string, targets: WorkflowStage | readonly WorkflowStage[], notes: string, expectedUpdatedAt: string, source: "qc" | "sample-decision", attachment?: SampleAttachmentInput) => {
    if (!["superadmin", "qc", "design"].includes(currentUserRole)) return "You cannot request a revision.";
    return commitOrders((current) => {
      const order = current.find((item) => item.id === projectId);
      const expectedStage = source === "qc" ? "quality-control" : "sample-completed";
      if (!order || order.stage !== expectedStage || ["cancelled", "completed"].includes(order.workflow.currentStatus)) return "This project is no longer available for revision.";
      if (order.updatedAt !== expectedUpdatedAt) return "Project data changed. Reopen the form and try again.";
      const requested: readonly WorkflowStage[] = typeof targets === "string" ? [targets] : targets;
      const available = qcRevisionTargets(order);
      const selected = available.filter((item) => requested.includes(item.stage));
      if (!requested.length || selected.length !== new Set(requested).size || selected.length !== requested.length) return "Select valid revision destinations belonging to this project.";
      const timestamp = new Date().toISOString();
      const withAttachment = attachSampleFile(order, attachment, timestamp);
      if (typeof withAttachment === "string") return withAttachment;
      let reopened: Order = { ...withAttachment, qcRevisionTarget: selected[0].stage, qcRevisionTargets: selected.map((item) => item.stage),
        qcRevisions: [...(order.qcRevisions ?? []), ...selected.map((item) => ({ target: item.stage, label: item.label, date: timestamp, user: currentUserName, notes: notes.trim(), previousData: qcRevisionPreviousData(order, item.stage), source }))] };
      for (const { stage: target } of selected) {
      if (target === "tooling-progress" || target === "rubber-order-setting") {
        const tooling = target === "tooling-progress";
        const records = tooling ? reopened.toolingOrders : reopened.rubberOrders;
        const latest = records.at(-1);
        if (!latest) return "The selected order no longer exists.";
        const copy = { ...latest, sequence: latest.sequence + 1, continued: false };
        reopened = { ...reopened, ...(tooling ? { toolingOrders: [...records, copy] } : { rubberOrders: [...records, copy] }),
          workflow: { ...reopened.workflow, ...(tooling ? { toolingReady: false, toolingForwarded: false } : { rubberReady: false, rubberForwarded: false }) } };
      }
      if (target === "material-request") reopened.workflow = { ...reopened.workflow, materialReady: false };
      const offsetStep = target === "offset-prepress" ? "prepress" : target === "offset-material-request" ? "material" : target === "offset-plate" ? "tooling" : null;
      if (offsetStep) reopened.offsetPreparationProgress = { ...reopened.offsetPreparationProgress,
        [offsetStep]: { revision: (reopened.offsetPreparationProgress?.[offsetStep]?.revision ?? 0) + 1 } };
      if (target === "offset-press") reopened.offsetPrinting = { statuses: waitingOffsetPrinting(), notes: "", recordedAt: timestamp, updatedBy: currentUserName };
      if (target === "offset-varnish" && reopened.offsetVarnish) reopened.offsetVarnish = { ...reopened.offsetVarnish, completion: undefined, revision: (reopened.offsetVarnish.revision ?? 0) + 1 };
      }
      const target = selected[0].stage;
      const details = workflowStageDetails[target];
      reopened = { ...reopened, ...details, stage: target, status: "Revision", tone: "warning", updatedAt: timestamp,
        workflow: { ...reopened.workflow, currentStage: currentStageForQueue(target), currentProcess: details.process, currentStatus: "in_progress", progress: details.progress } };
      reopened = appendHistory(reopened, { process: source === "qc" ? "qc_revision" : "sample_decision", stage: expectedStage, status: "revision", user: currentUserName, pic: order.pic,
        changeSummary: `${source === "qc" ? "QC" : "Sample Decision"} requested revision at ${selected.map((item) => item.label).join(", ")}.`, remark: notes.trim() }, timestamp);
      return current.map((item) => item.id === projectId ? reopened : item);
    }, "Revision", projectId);
  }, [attachSampleFile, commitOrders, currentUserName, currentUserRole]);

  const returnQcRevision = useCallback<WorkflowOrdersContextValue["returnQcRevision"]>(
    (projectId, targets, notes, expectedUpdatedAt) => returnRevision(projectId, targets, notes, expectedUpdatedAt, "qc"), [returnRevision],
  );
  const returnSampleRevision = useCallback<WorkflowOrdersContextValue["returnSampleRevision"]>(
    (projectId, targets, notes, expectedUpdatedAt, attachment) => returnRevision(projectId, targets, notes, expectedUpdatedAt, "sample-decision", attachment), [returnRevision],
  );

  const completeSampleDecision = useCallback<WorkflowOrdersContextValue["completeSampleDecision"]>((orderNo, decision, pic, notes, attachment, expectedUpdatedAt) => {
    if (decision === "revision") return "Select at least one revision destination.";
    return commitOrders((current) => {
      const order = current.find((item) => matchesOrder(item, orderNo));
      if (!order || order.stage !== "sample-completed" || ["cancelled", "completed"].includes(order.workflow.currentStatus)) return "This project is no longer available for Sample Decision.";
      if (expectedUpdatedAt !== undefined && order.updatedAt !== expectedUpdatedAt) return "Project data changed. Reopen the form and try again.";
      const timestamp = new Date().toISOString();
      const withAttachment = attachSampleFile(order, attachment, timestamp);
      if (typeof withAttachment === "string") return withAttachment;
      const updated = appendHistory({ ...withAttachment, pic }, {
        process: "sample_decision", pic, status: decision, user: currentUserName,
        changeSummary: "Sample decision: " + decision, remark: notes.trim(),
      }, timestamp);
      if (decision === "cancel") {
        const cancelled: Order = { ...updated, stage: "completed", process: "Cancelled Project", status: "Cancelled", tone: "danger",
          workflow: { ...updated.workflow, currentStage: "completed", currentProcess: "project_cancelled", currentStatus: "cancelled" } };
        return current.map((item) => item.id === order.id ? cancelled : item);
      }
      const completed = moveToStage(updated, "completed");
      return current.map((item) => item.id === order.id ? completed : item);
    }, "Sample Decision", orderNo);
  }, [attachSampleFile, commitOrders, currentUserName, moveToStage]);

  const addArchivedSampleAttachment = useCallback<WorkflowOrdersContextValue["addArchivedSampleAttachment"]>((projectId, attachment, expectedUpdatedAt) =>
    commitOrders((current) => {
      const order = current.find((item) => item.id === projectId);
      if (!order || !(order.stage === "completed" || order.workflow.currentStatus === "completed" || order.workflow.currentStatus === "cancelled") ||
          !order.processHistory.some((item) => item.process === "sample_decision")) return "A sample file can only be added to an archived project with a Sample Decision.";
      if (order.updatedAt !== expectedUpdatedAt) return "Project data changed. Reopen the form and try again.";
      const updated = attachSampleFile(order, attachment, new Date().toISOString());
      if (typeof updated === "string") return updated;
      return current.map((item) => item.id === projectId ? updated : item);
    }, "Sample file", projectId), [attachSampleFile, commitOrders]);

  const reactivateFaReport = useCallback((projectId: string, expectedUpdatedAt: string) => {
    if (!canManageFaReport(currentUserRole)) return "You cannot reactivate FA Reports.";
    return commitOrders((current) => {
      const order = current.find((item) => item.id === projectId);
      if (!order || !canReactivateFaReport(order) || order.updatedAt !== expectedUpdatedAt) return "This FA Report is no longer eligible for reactivation.";
      const updated = appendHistory({ ...order, finishing: { faCompleted: false, sampleSubmitted: false, ...order.finishing, faUpdateOnly: true } }, {
        process: "fa_report_reactivated", stage: "fa-report", status: "updated", user: currentUserName,
        changeSummary: "FA Report reopened for document update.", remark: "",
      });
      return current.map((item) => item.id === projectId ? { ...updated, updatedAt: order.updatedAt } : item);
    }, "FA Report reactivation", projectId);
  }, [commitOrders, currentUserName, currentUserRole]);

  const saveFaReport = useCallback<WorkflowOrdersContextValue["saveFaReport"]>(async (projectId, values, files, expectedUpdatedAt) => {
    if (!canManageFaReport(currentUserRole)) return "You cannot edit FA Reports.";
    const baseline = latestOrders.current.find((item) => item.id === projectId);
    if (!baseline || !canEditClosingStage(baseline, "fa-report") || baseline.updatedAt !== expectedUpdatedAt) return "This FA Report changed or is locked. Reopen the form.";
    const updateOnly = isFaUpdateOnly(baseline);
    const validation = validateFaReport(values, files, updateOnly);
    if (validation) return validation;
    const normalized: FaReportValues = {
      iibPartCode: values.iibPartCode.trim(), numberFa: values.numberFa.trim(), submissionDate: values.submissionDate,
      submissionStatus: values.submissionStatus, pic: values.pic.trim(), returnStatus: values.returnStatus,
      returnDate: values.returnStatus === "Returned" ? values.returnDate : null,
      picCustomer: values.picCustomer.trim(), notes: values.notes.trim(),
    };
    const activeFiles = files.map((file) => ({ ...file }));
    if (baseline.faReport && !updateOnly && normalized.returnStatus === "Pending") {
      const { attachments: previousAttachments, fileBatchId, attachment, recordedAt, updatedBy, ...previousValues } = baseline.faReport;
      // An unchanged Pending save is a no-op, including its history and file batch.
      if (JSON.stringify(previousValues) === JSON.stringify(normalized) && JSON.stringify(previousAttachments) === JSON.stringify(faAttachmentMetadata(activeFiles))) {
        try {
          const saved = await loadFaFiles({ ...previousValues, attachments: previousAttachments, fileBatchId, attachment, recordedAt, updatedBy });
          if (JSON.stringify(saved) === JSON.stringify(activeFiles) && latestOrders.current.find((item) => item.id === projectId) === baseline) return commitOrders((current) => current, "FA Report", projectId);
        } catch { /* A new validated batch can repair a missing previous batch. */ }
      }
    }
    try { return await saveFaFileBatch(activeFiles, (batchId) => commitOrders((current) => {
      const order = current.find((item) => item.id === projectId);
      if (!order || order !== baseline || !canEditClosingStage(order, "fa-report")) return "Project data changed. Reopen the form and try again.";
      const timestamp = new Date().toISOString();
      const faCompleted = normalized.returnStatus !== "Pending";
      const sampleSubmitted = order.finishing?.sampleSubmitted ?? false;
      const updated = appendHistory({ ...order,
        faReport: { ...normalized, attachments: faAttachmentMetadata(activeFiles), fileBatchId: batchId, recordedAt: timestamp, updatedBy: currentUserName },
        finishing: { faCompleted, sampleSubmitted, faUpdateOnly: false },
      }, { process: "fa_report_updated", stage: "fa-report", status: normalized.returnStatus, pic: normalized.pic, user: currentUserName,
        changeSummary: updateOnly ? "Archived FA Report updated." : "FA Report saved.", remark: normalized.notes }, timestamp);
      const next = updateOnly ? { ...updated, updatedAt: order.updatedAt } : faCompleted && sampleSubmitted ? moveToStage(updated, "sample-completed") : updated;
      return current.map((item) => item.id === projectId ? next : item);
    }, "FA Report", projectId), () => readFaReferenceOrders(latestOrders.current)); }
    catch { return "FA Report file storage is unavailable. Please try again."; }
  }, [commitOrders, currentUserName, currentUserRole, moveToStage]);

  const submitSample = useCallback<WorkflowOrdersContextValue["submitSample"]>(async (orderNo, submittedDate, expectedUpdatedAt) => {
    if (!canManageFaReport(currentUserRole)) return "You cannot submit samples.";
    if (!validFaDate(submittedDate)) return "Enter a valid Submission Date.";
    const baseline = latestOrders.current.find((item) => matchesOrder(item, orderNo));
    if (!baseline || !canEditClosingStage(baseline, "submit-sample") || (expectedUpdatedAt && baseline.updatedAt !== expectedUpdatedAt)) return "This sample submission changed or is locked.";
    const faCompleted = baseline.finishing?.faCompleted ?? false;
    if (faCompleted) {
      try {
        const files = await loadFaFiles(baseline.faReport);
        if (!baseline.faReport || baseline.faReport.returnStatus === "Pending" || validateFaReport(baseline.faReport, files, false)) return "A valid completed FA Report is required.";
      } catch { return "FA Report files could not be verified."; }
    }
    return commitOrders((current) => {
      const order = current.find((item) => item.id === baseline.id);
      if (!order || order !== baseline || !canEditClosingStage(order, "submit-sample")) return "Project data changed. Reopen the form and try again.";
      const timestamp = new Date().toISOString();
      const updated = appendHistory({ ...order,
        finishing: { faCompleted, sampleSubmitted: true },
        sampleSubmissions: [...(order.sampleSubmissions ?? []), { submittedDate, recordedAt: timestamp }],
      }, { process: "sample_submitted", stage: "submit-sample", status: "submitted", user: currentUserName,
        changeSummary: "Sample submitted on " + displayDate(submittedDate) + ".", remark: "Submission date: " + submittedDate }, timestamp);
      return current.map((item) => item.id === order.id ? faCompleted ? moveToStage(updated, "sample-completed") : updated : item);
    }, "Sample submission", baseline.id);
  }, [commitOrders, currentUserName, currentUserRole, moveToStage]);

  const advanceOrder = useCallback(
    (orderNo: string, values: Partial<OrderFormValues> = {}, sample?: SampleProgressValues) => {
      setOrders((currentOrders) =>
        currentOrders.map((order) => {
          if (!matchesOrder(order, orderNo) || isFinishing(order) || order.workflow.currentStatus === "completed" || order.workflow.currentStatus === "cancelled" ||
              (order.workflow.preparationType === "offset" &&
                !["quality-control", "order-production"].includes(order.stage))) {
            return order;
          }

          let updatedOrder = hasOrderValues(values)
            ? appendHistory(applyOrderValues(order, values), {
              process: "handoff_details_updated",
              stage: order.stage,
              pic: values.pic ?? order.pic,
              deadline: values.deadline || order.deadline,
              status: "updated",
              user: currentUserName,
              changeSummary: "Task handoff details updated.",
              remark: values.description?.trim() ?? "",
            })
            : applyOrderValues(order, values);
          const nextStage = nextStageForOrder(order);

          if (sample && order.stage === "sample-progress") {
            updatedOrder = appendHistory({
              ...updatedOrder,
              sampleProgress: [...(order.sampleProgress ?? []), {
                ...sample, sequence: (order.sampleProgress?.length ?? 0) + 1,
                recordedAt: new Date().toISOString(),
              }],
            }, {
              process: "sample_progress", status: "completed", user: currentUserName,
              changeSummary: `Sample ${sample.sampleNumber} completed and sent to QC.`,
              remark: sample.notes.trim(),
            });
          }

          return nextStage ? moveToStage(updatedOrder, nextStage) : updatedOrder;
        }),
      );
    },
    [currentUserName, moveToStage, setOrders],
  );

  const moveOrderToStage = useCallback(
    (
      orderNo: string,
      stage: WorkflowStage,
      values: Partial<OrderFormValues> = {},
    ) => {
      if (isOffsetWorkflowStage(stage) || ["fa-report", "submit-sample", "sample-completed"].includes(stage)) return;
      setOrders((currentOrders) =>
        currentOrders.map((order) =>
          matchesOrder(order, orderNo) && !isFinishing(order) && order.workflow.currentStatus !== "completed" && order.workflow.currentStatus !== "cancelled" &&
            order.workflow.preparationType !== "offset"
            ? moveToStage(
              hasOrderValues(values)
                ? appendHistory(applyOrderValues(order, values), {
                  process: "project_details_updated",
                  status: "updated",
                  user: currentUserName,
                  changeSummary: "Project details updated with stage decision.",
                  remark: values.description?.trim() ?? "",
                })
                : applyOrderValues(order, values),
              stage,
            )
            : order,
        ),
      );
    },
    [currentUserName, moveToStage, setOrders],
  );

  const value = useMemo(
    () => ({
      currentUserRole,
      updateDrawingStatus,
      orders,
      manualOffsetToolingRecords,
      nextProjectCode: nextOrderCode(orders),
      addProject,
      editProject,
      createStandaloneRequirementOrder,
      completeIncomingPreparation,
      updateIncomingRequirementDetails,
      submitDrawing,
      completeDesignDecision,
      cancelIncomingProject,
      cancelProject: cancelIncomingProject,
      updateOrder,
      saveToolingRequirement,
      saveRubberRequirement,
      saveMaterialRequest,
      saveOffsetPrepress,
      saveOffsetMaterial,
      saveOffsetVarnish,
      completeOffsetPrinting,
      saveOffsetPrinting,
      saveOffsetPreparationPlan,
      submitOffsetMaterialPreparation,
      saveOffsetTooling,
      createOffsetTooling,
      updateOffsetTooling,
      createManualOffsetTooling,
      updateManualOffsetTooling,
      saveOffsetSpk,
      completeSampleDecision,
      returnQcRevision,
      returnSampleRevision,
      addArchivedSampleAttachment,
      saveFaReport,
      reactivateFaReport,
      submitSample,
      advanceOrder,
      moveOrderToStage,
    }),
    [
      currentUserRole,
      updateDrawingStatus,
      addProject,
      editProject,
      completeSampleDecision,
      returnQcRevision,
      returnSampleRevision,
      addArchivedSampleAttachment,
      saveFaReport,
      reactivateFaReport,
      submitSample,
      advanceOrder,
      cancelIncomingProject,
      completeDesignDecision,
      completeIncomingPreparation,
      createStandaloneRequirementOrder,
      moveOrderToStage,
      orders,
      manualOffsetToolingRecords,
      saveMaterialRequest,
      saveOffsetPrepress,
      saveOffsetMaterial,
      saveOffsetVarnish,
      completeOffsetPrinting,
      saveOffsetPrinting,
      saveOffsetPreparationPlan,
      submitOffsetMaterialPreparation,
      saveOffsetTooling,
      createOffsetTooling,
      updateOffsetTooling,
      createManualOffsetTooling,
      updateManualOffsetTooling,
      saveOffsetSpk,
      saveRubberRequirement,
      saveToolingRequirement,
      submitDrawing,
      updateIncomingRequirementDetails,
      updateOrder,
    ],
  );

  return (
    <WorkflowOrdersContext.Provider value={value}>
      {children}
    </WorkflowOrdersContext.Provider>
  );
}

export function useWorkflowOrders() {
  const unified = useContext(UnifiedWorkflowContext);
  const context = useContext(WorkflowOrdersContext);

  if (!unified && !context) {
    throw new Error("useWorkflowOrders must be used inside WorkflowOrdersProvider.");
  }

  return unified ?? context!;
}

/** Read-only Details can use this when rendered without the application provider. */
export function useOptionalWorkflowOrders() {
  const unified = useContext(UnifiedWorkflowContext);
  const legacy = useContext(WorkflowOrdersContext);
  return unified ?? legacy;
}

/** Combines backend-owned projects with untouched legacy browser projects. */
export function BackendProjectsProvider({ children, enabled }: { children: ReactNode; enabled: boolean }) {
  const legacy = useContext(WorkflowOrdersContext);
  if (!legacy) throw new Error("BackendProjectsProvider requires WorkflowOrdersProvider");
  const [backendOrders, setBackendOrders] = useState<Order[]>([]);
  const [backendManualTooling, setBackendManualTooling] = useState<ManualOffsetToolingRecord[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (!enabled) return () => { active = false; };
    api<{ data: { projects: Order[] } }>("/projects")
      .then((response) => { if (active) { setBackendOrders(response.data.projects); setLoadError(null); } })
      .catch(() => { if (active) setLoadError("Projects could not be loaded from the server."); });
    return () => { active = false; };
  }, [enabled]);
  useEffect(() => {
    let active = true;
    if (!enabled || legacy.currentUserRole === "qc") return () => { active = false; };
    api<{ data: { records: ManualOffsetToolingRecord[] } }>("/offset/manual-tooling")
      .then((response) => { if (active) setBackendManualTooling(response.data.records); })
      .catch(() => { if (active) setLoadError("Manual Offset Tooling could not be loaded from the server."); });
    return () => { active = false; };
  }, [enabled, legacy.currentUserRole]);
  useEffect(() => { if (loadError) window.alert(loadError); }, [loadError]);
  const backendIds = useMemo(() => new Set(backendOrders.map((order) => order.id)), [backendOrders]);
  const backendProjectIds = useMemo(() => [...backendIds], [backendIds]);
  const backendManualIds = useMemo(() => new Set(backendManualTooling.map((row) => row.id)), [backendManualTooling]);
  const isBackend = (id: string) => backendIds.has(id) || backendOrders.some((order) => matchesOrder(order, id));
  const backendProject = (id: string) => backendOrders.find((order) => matchesOrder(order, id));
  const create = async (path: string, payload: object) => {
    try {
      await csrf();
      const values = payload as ProjectFormValues;
      const body = values.designFile ? new FormData() : JSON.stringify(payload);
      if (body instanceof FormData) {
        const { designFile, ...fields } = values;
        body.append("payload", JSON.stringify(fields));
        body.append("designFile", designFile!);
      }
      const response = await api<{ data: { project: Order } }>(path, { method: "POST", body });
      setBackendOrders((current) => [response.data.project, ...current.filter((order) => order.id !== response.data.project.id)]);
      return "";
    } catch { return "Project could not be saved to the server."; }
  };
  const mutateProject = async (id: string, action: string, values: object): Promise<Order | string> => {
    const project = backendOrders.find((order) => matchesOrder(order, id));
    if (!project || project.lockVersion === undefined) return "Project changed. Reload and try again.";
    try {
      await csrf();
      const file = (values as ProjectFormValues).designFile;
      const body = file ? new FormData() : JSON.stringify({ action, lockVersion: project.lockVersion, values });
      if (body instanceof FormData) {
        const { designFile, ...fields } = values as ProjectFormValues;
        body.append("action", action);
        body.append("lockVersion", String(project.lockVersion));
        body.append("values", JSON.stringify(fields));
        body.append("designFile", designFile!);
      }
      const response = await api<{ data: { project: Order } }>(`/projects/${encodeURIComponent(project.id)}/actions`, {
        method: "POST", body,
      });
      setBackendOrders((current) => current.map((order) => order.id === project.id ? response.data.project : order));
      if (["save_requirement", "save_material_request", "offset_prepress", "offset_material", "offset_tooling", "offset_varnish", "offset_plan_submit"].includes(action)) {
        window.setTimeout(() => announceDrawingRequired(response.data.project), 0);
      }
      return response.data.project;
    } catch (error) {
      return error instanceof Error && error.message === "API 409"
        ? "Project data changed. Reopen the form and try again."
        : "Project could not be saved to the server. Reload and try again.";
    }
  };
  const mutate = async (id: string, action: string, values: object): Promise<string> => {
    const result = await mutateProject(id, action, values);
    return typeof result === "string" ? result : "";
  };
  const sampleBlob = (attachment: SampleAttachmentInput) => new Blob([
    Uint8Array.from(atob(attachment.base64), (character) => character.charCodeAt(0)),
  ], { type: attachment.mimeType || "application/octet-stream" });
  const mutateWithSample = async (id: string, action: string, values: object, attachment: SampleAttachmentInput): Promise<string> => {
    const project = backendProject(id);
    if (!project || project.lockVersion === undefined) return "Project changed. Reload and try again.";
    try {
      await csrf();
      const body = new FormData();
      body.append("action", action); body.append("lockVersion", String(project.lockVersion)); body.append("values", JSON.stringify(values));
      body.append("sampleFile", sampleBlob(attachment), attachment.name);
      const response = await api<{ data: { project: Order } }>(`/projects/${encodeURIComponent(project.id)}/actions`, { method: "POST", body });
      setBackendOrders((current) => current.map((order) => order.id === project.id ? response.data.project : order));
      return "";
    } catch (error) {
      return error instanceof Error && error.message === "API 409"
        ? "Project data changed. Reopen the form and try again."
        : "Sample file or decision could not be saved to the server. Reload and try again.";
    }
  };
  const attachArchivedSample = async (id: string, attachment: SampleAttachmentInput, expectedUpdatedAt: string): Promise<string> => {
    const project = backendProject(id);
    if (!project || project.updatedAt !== expectedUpdatedAt || project.lockVersion === undefined) return "Project data changed. Reopen the form and try again.";
    try {
      await csrf();
      const body = new FormData(); body.append("lockVersion", String(project.lockVersion));
      body.append("sampleFile", sampleBlob(attachment), attachment.name);
      const response = await api<{ data: { project: Order } }>(`/projects/${encodeURIComponent(project.id)}/sample-file`, { method: "POST", body });
      setBackendOrders((current) => current.map((order) => order.id === project.id ? response.data.project : order));
      return "";
    } catch (error) {
      return error instanceof Error && error.message === "API 409"
        ? "Project data changed. Reopen the form and try again."
        : "Sample file could not be saved to the server. Reload and try again.";
    }
  };
  const saveBackendFa = async (id: string, values: FaReportValues, files: FaAttachmentInput[], expectedUpdatedAt: string, attachmentOperation?: "replace_all"): Promise<string> => {
    const project = backendProject(id);
    if (!project || project.updatedAt !== expectedUpdatedAt || project.lockVersion === undefined) return "This FA Report changed or is locked. Reopen the form.";
    const validation = validateFaReport(values, files, isFaUpdateOnly(project));
    if (validation) return validation;
    try {
      await csrf();
      const body = new FormData();
      const refs = files.map((file) => ({ id: file.id, ...(file.assetId ? { assetId: file.assetId } : {}) }));
      let uploadIndex = 0;
      files.forEach((file, index) => {
        if (file.assetId) return;
        const bytes = Uint8Array.from(atob(file.base64), (character) => character.charCodeAt(0));
        body.append(`faFiles[${uploadIndex}]`, new Blob([bytes], { type: file.mimeType || "application/octet-stream" }), file.name);
        refs[index] = { ...refs[index], uploadIndex } as (typeof refs)[number];
        uploadIndex += 1;
      });
      body.append("action", "fa_save");
      body.append("lockVersion", String(project.lockVersion));
      body.append("values", JSON.stringify({ report: values, files: refs, attachmentOperation }));
      const response = await api<{ data: { project: Order } }>(`/projects/${encodeURIComponent(project.id)}/actions`, { method: "POST", body });
      setBackendOrders((current) => current.map((order) => order.id === project.id ? response.data.project : order));
      return "";
    } catch { return "FA Report could not be saved to the server. Reload and try again."; }
  };
  const fire = (promise: Promise<string>) => { void promise.then((error) => { if (error) window.alert(error); }); };
  const merged = useMemo(() => sortProjectsByCreation([
    ...backendOrders, ...legacy.orders.filter((order) => !backendIds.has(order.id)),
  ]), [backendOrders, backendIds, legacy.orders]);
  const value = {
    ...legacy,
    orders: merged,
    manualOffsetToolingRecords: [...backendManualTooling, ...legacy.manualOffsetToolingRecords.filter((row) => !backendManualIds.has(row.id))],
    backendProjectIds,
    nextProjectCode: "Assigned on save",
    addProject: (values: ProjectFormValues, draftAction?: "save") => create("/projects", draftAction === "save" ? { ...values, saveMode: "draft" } : values),
    createStandaloneRequirementOrder: (kind: StandaloneRequirementKind, values: StandaloneRequirementOrderValues, continueWorkflow: boolean) => create("/projects/standalone", { kind, ...values, continueWorkflow }),
    editProject: (id: string, values: ProjectFormValues, source?: "offset-prepress", draftAction?: "save" | "activate") => isBackend(id)
      ? mutate(id, draftAction === "save" ? "draft_save" : draftAction === "activate" ? "draft_activate" : "edit", { ...values, source })
      : legacy.editProject(id, values, source, draftAction),
    refreshBackendProjects: async () => {
      const response = await api<{ data: { projects: Order[] } }>("/projects");
      setBackendOrders(response.data.projects);
    },
    completeIncomingPreparation: (id: string, values: PreparationWorkflowUpdate) => isBackend(id) ? mutate(id, "preparation", values) : legacy.completeIncomingPreparation(id, values),
    updateIncomingRequirementDetails: (id: string, kind: PreparationOrderKind, values: RequirementUpdateValues, snapshot?: string) =>
      isBackend(id) ? mutate(id, "incoming_requirement_update", { kind, detail: values, snapshot }) : legacy.updateIncomingRequirementDetails(id, kind, values, snapshot),
    cancelIncomingProject: (id: string, reason: string) => isBackend(id) ? mutate(id, "cancel", { reason }) : legacy.cancelIncomingProject(id, reason),
    cancelProject: (id: string, reason: string) => isBackend(id) ? fire(mutate(id, "cancel", { reason })) : legacy.cancelProject(id, reason),
    updateDrawingStatus: (id: string, status: DrawingStatus) => isBackend(id) ? fire(mutate(id, "drawing_status", { status })) : legacy.updateDrawingStatus(id, status),
    submitDrawing: (id: string, values: DrawingSubmission) => isBackend(id) ? mutate(id, "submit_drawing", values) : legacy.submitDrawing(id, values),
    replaceDrawing: async (id: string, file: File) => {
      const project = backendProject(id);
      if (!project || project.lockVersion === undefined) return "Project changed. Reload and try again.";
      try {
        await csrf();
        const body = new FormData(); body.append("lockVersion", String(project.lockVersion)); body.append("designFile", file);
        const response = await api<{ data: { project: Order } }>(`/projects/${encodeURIComponent(id)}/drawing`, { method: "POST", body });
        setBackendOrders((current) => current.map((order) => order.id === id ? response.data.project : order));
        return "";
      } catch { return "Drawing could not be replaced. Reload and try again."; }
    },
    completeDesignDecision: (id: string, decision: DesignDecision) => isBackend(id) ? fire(mutate(id, "design_decision", { decision })) : legacy.completeDesignDecision(id, decision),
    saveToolingRequirement: (id: string, values: RequirementUpdateValues, continueWorkflow: boolean, saveMode: "draft" | "repeat" = "draft", snapshot?: string) =>
      isBackend(id) ? mutate(id, "save_requirement", { kind: "tooling", detail: values, continueWorkflow, saveMode, snapshot }) : legacy.saveToolingRequirement(id, values, continueWorkflow, saveMode, snapshot),
    saveRubberRequirement: (id: string, values: RequirementUpdateValues, continueWorkflow: boolean, saveMode: "draft" | "repeat" = "draft", snapshot?: string) =>
      isBackend(id) ? mutate(id, "save_requirement", { kind: "rubber", detail: values, continueWorkflow, saveMode, snapshot }) : legacy.saveRubberRequirement(id, values, continueWorkflow, saveMode, snapshot),
    saveMaterialRequest: (id: string, values: MaterialRequestValues, continueWorkflow: boolean) =>
      isBackend(id) ? mutate(id, "save_material_request", { detail: values, continueWorkflow }) : legacy.saveMaterialRequest(id, values, continueWorkflow),
    saveOffsetSpk: (id: string, values: OffsetSpkValues, continueWorkflow: boolean) =>
      isBackend(id) ? mutate(id, "offset_spk", { detail: values, continueWorkflow }) : legacy.saveOffsetSpk(id, values, continueWorkflow),
    createManualOffsetTooling: async (values: ManualOffsetToolingValues) => {
      try {
        await csrf();
        const response = await api<{ data: { record: ManualOffsetToolingRecord } }>("/offset/manual-tooling", { method: "POST", body: JSON.stringify(values) });
        setBackendManualTooling((current) => [...current, response.data.record]);
        return "";
      } catch { return "Manual Offset Tooling could not be saved to the server."; }
    },
    updateManualOffsetTooling: (id: string, values: ManualOffsetToolingValues) => {
      if (legacy.manualOffsetToolingRecords.some((row) => row.id === id)) return legacy.updateManualOffsetTooling(id, values);
      if (!backendManualIds.has(id)) return "Tooling record could not be loaded from the server. Reload and try again.";
      const record = backendManualTooling.find((row) => row.id === id);
      if (!record) return "Tooling record changed. Reload and try again.";
      return (async () => {
        try {
          await csrf();
          const response = await api<{ data: { record: ManualOffsetToolingRecord } }>(`/offset/manual-tooling/${encodeURIComponent(id)}`, {
            method: "PUT", body: JSON.stringify({ ...values, expectedSnapshot: JSON.stringify(record) }),
          });
          setBackendManualTooling((current) => current.map((row) => row.id === id ? response.data.record : row));
          return "";
        } catch { return "Manual Offset Tooling changed or could not be saved. Reload and try again."; }
      })();
    },
    saveOffsetPreparationPlan: (id: string, values: OffsetPreparationPlanValues, expectedSnapshot: string) => {
      if (!isBackend(id)) return legacy.saveOffsetPreparationPlan(id, values, expectedSnapshot);
      const project = backendProject(id);
      return project && offsetPlanSnapshot(project) === expectedSnapshot
        ? mutateProject(id, "offset_plan_draft", { plan: values }) : "Preparation plan changed. Reopen Details and try again.";
    },
    submitOffsetMaterialPreparation: (id: string, values: OffsetPreparationSubmission, expectedSnapshot: string) => {
      if (!isBackend(id)) return legacy.submitOffsetMaterialPreparation(id, values, expectedSnapshot);
      const project = backendProject(id);
      return project && offsetPlanSnapshot(project) === expectedSnapshot
        ? mutate(id, "offset_plan_submit", values) : "Preparation plan changed. Reopen Details and try again.";
    },
    saveOffsetPrepress: (id: string, values: OffsetPrepressValues, action: OffsetPreparationSaveAction, snapshot: string) => {
      if (!isBackend(id)) return legacy.saveOffsetPrepress(id, values, action, snapshot);
      const project = backendProject(id);
      return project && offsetPreparationSnapshot(project, "prepress") === snapshot
        ? mutate(id, "offset_prepress", { detail: values, saveAction: action }) : "Prepress data changed. Reopen the editor and try again.";
    },
    saveOffsetMaterial: (id: string, values: MaterialRequestValues, action: OffsetPreparationSaveAction, snapshot: string) => {
      if (!isBackend(id)) return legacy.saveOffsetMaterial(id, values, action, snapshot);
      const project = backendProject(id);
      return project && offsetPreparationSnapshot(project, "material") === snapshot
        ? mutate(id, "offset_material", { detail: values, saveAction: action }) : "Material data changed. Reopen the editor and try again.";
    },
    saveOffsetTooling: (id: string, values: OffsetToolingValues, action: OffsetPreparationSaveAction, snapshot: string) => {
      if (!isBackend(id)) return legacy.saveOffsetTooling(id, values, action, snapshot);
      const project = backendProject(id);
      return project && offsetPreparationSnapshot(project, "tooling") === snapshot
        ? mutate(id, "offset_tooling", { detail: values, saveAction: action }) : "Tooling data changed. Reopen the editor and try again.";
    },
    saveOffsetVarnish: (id: string, values: OffsetVarnishValues, action: OffsetPreparationSaveAction, snapshot: string) => {
      if (!isBackend(id)) return legacy.saveOffsetVarnish(id, values, action, snapshot);
      const project = backendProject(id);
      return project && offsetVarnishSnapshot(project) === snapshot
        ? mutate(id, "offset_varnish", { detail: values, saveAction: action }) : "Varnish data changed. Reopen the editor and try again.";
    },
    saveOffsetPrinting: (id: string, notes: string, expectedUpdatedAt: string, statuses: OffsetPrintingStatuses) => {
      if (!isBackend(id)) return legacy.saveOffsetPrinting(id, notes, expectedUpdatedAt, statuses);
      return backendProject(id)?.updatedAt === expectedUpdatedAt
        ? mutate(id, "offset_printing", { notes, statuses, complete: false }) : "Printing data changed. Reopen the editor and try again.";
    },
    completeOffsetPrinting: (id: string, notes: string, expectedUpdatedAt: string, statuses: OffsetPrintingStatuses) => {
      if (!isBackend(id)) return legacy.completeOffsetPrinting(id, notes, expectedUpdatedAt, statuses);
      return backendProject(id)?.updatedAt === expectedUpdatedAt
        ? mutate(id, "offset_printing", { notes, statuses, complete: true }) : "Printing data changed. Reopen the editor and try again.";
    },
    createOffsetTooling: (id: string, values: OffsetToolingValues) =>
      isBackend(id) ? "Submit the Tooling branch from Prepress first." : legacy.createOffsetTooling(id, values),
    updateOffsetTooling: (id: string, toolingId: string, values: OffsetToolingValues, snapshot?: string) => {
      if (!isBackend(id)) return legacy.updateOffsetTooling(id, toolingId, values, snapshot);
      const project = backendProject(id);
      return project?.offsetToolingId === toolingId && offsetPreparationSnapshot(project, "tooling") === snapshot
        ? mutate(id, "offset_tooling", { detail: values, saveAction: "draft" }) : "Tooling data changed. Reopen the editor and try again.";
    },
    updateOrder: (id: string, values: Partial<OrderFormValues>) => isBackend(id)
      ? window.alert("This backend workflow action is not available at this stage.") : legacy.updateOrder(id, values),
    moveOrderToStage: (id: string, stage: WorkflowStage, values?: Partial<OrderFormValues>) => isBackend(id)
      ? window.alert("Backend workflow stage changes require a verified server action.") : legacy.moveOrderToStage(id, stage, values),
    completeSampleDecision: (id: string, decision: "approve" | "revision" | "cancel", pic: string, notes: string, attachment?: SampleAttachmentInput, expectedUpdatedAt?: string) =>
      isBackend(id) ? backendProject(id)?.updatedAt === expectedUpdatedAt ?
        attachment ? mutateWithSample(id, "sample_decision", { decision, pic, notes }, attachment) : mutate(id, "sample_decision", { decision, pic, notes })
        : "Project data changed. Reopen the form and try again."
        : legacy.completeSampleDecision(id, decision, pic, notes, attachment, expectedUpdatedAt),
    returnQcRevision: (id: string, targets: WorkflowStage | readonly WorkflowStage[], notes: string, expectedUpdatedAt: string) =>
      isBackend(id) ? backendProject(id)?.updatedAt === expectedUpdatedAt ? mutate(id, "qc_revision", { targets, notes }) : "Project data changed. Reopen the form and try again."
        : legacy.returnQcRevision(id, targets, notes, expectedUpdatedAt),
    returnSampleRevision: (id: string, targets: WorkflowStage | readonly WorkflowStage[], notes: string, expectedUpdatedAt: string, attachment?: SampleAttachmentInput) =>
      isBackend(id) ? backendProject(id)?.updatedAt === expectedUpdatedAt ?
        attachment ? mutateWithSample(id, "sample_revision", { targets, notes }, attachment) : mutate(id, "sample_revision", { targets, notes })
        : "Project data changed. Reopen the form and try again."
        : legacy.returnSampleRevision(id, targets, notes, expectedUpdatedAt, attachment),
    addArchivedSampleAttachment: (id: string, attachment: SampleAttachmentInput, expectedUpdatedAt: string) =>
      isBackend(id) ? attachArchivedSample(id, attachment, expectedUpdatedAt) : legacy.addArchivedSampleAttachment(id, attachment, expectedUpdatedAt),
    saveFaReport: (id: string, values: FaReportValues, files: FaAttachmentInput[], expectedUpdatedAt: string, attachmentOperation?: "replace_all") =>
      isBackend(id) ? saveBackendFa(id, values, files, expectedUpdatedAt, attachmentOperation) : legacy.saveFaReport(id, values, files, expectedUpdatedAt),
    reactivateFaReport: (id: string, expectedUpdatedAt: string) =>
      isBackend(id) ? backendProject(id)?.updatedAt === expectedUpdatedAt ? mutate(id, "fa_reactivate", {}) : "This FA Report is no longer eligible for reactivation."
        : legacy.reactivateFaReport(id, expectedUpdatedAt),
    submitSample: (id: string, submittedDate: string, expectedUpdatedAt?: string) =>
      isBackend(id) ? expectedUpdatedAt && backendProject(id)?.updatedAt !== expectedUpdatedAt ? Promise.resolve("This sample submission changed or is locked.") : mutate(id, "sample_submit", { submittedDate })
        : legacy.submitSample(id, submittedDate, expectedUpdatedAt),
    advanceOrder: (id: string, values: Partial<OrderFormValues> = {}, sample?: SampleProgressValues) => {
      if (!isBackend(id)) return legacy.advanceOrder(id, values, sample);
      const project = backendOrders.find((order) => matchesOrder(order, id));
      return project?.stage === "review-approval" ? mutate(id, "review_advance", values)
        : project?.stage === "sample-progress" && sample ? mutate(id, "complete_sample_progress", { sample })
        : project?.stage === "quality-control" ? mutate(id, "qc_advance", values) : Promise.resolve("This backend workflow action is not available yet.");
    },
  } as WorkflowOrdersContextValue;
  return <UnifiedWorkflowContext.Provider value={value}>{children}</UnifiedWorkflowContext.Provider>;
}
