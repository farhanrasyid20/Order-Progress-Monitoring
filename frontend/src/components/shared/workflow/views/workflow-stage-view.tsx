"use client";

import { useMemo, useState, type ReactNode } from "react";
import { OrderCard } from "@/components/shared/workflow/tables/order-card";
import { OrderTable } from "@/components/shared/workflow/tables/order-table";
import { ProcessSummary } from "@/components/shared/workflow/summaries/process-summary";
import { RequirementStatusSummary } from "@/components/shared/workflow/summaries/requirement-status-summary";
import { RecordFilterCards, type RecordFilterOption } from "@/components/shared/workflow/filters/record-filter-cards";
import { ProjectHistoryModal } from "@/components/shared/workflow/modals/project-history-modal";
import { TablePagination } from "@/components/ui/table-pagination";
import { useTablePagination } from "@/hooks/use-table-pagination";
import { DateRangeExportControls } from "@/components/ui/date-range-export-controls";
import { useWorkflowOrders } from "@/context/workflow-provider";
import { convertingRequirementEditError, hasConvertingRequirementCompletion } from "@/lib/workflow/shared/requirement-queue";
import { workflowQueueOrders } from "@/lib/workflow/shared/workflow-queues";
import { canEditClosingStage } from "@/lib/workflow/finish-closing/fa-report/fa-report";
import { closingFaReturnStatus, closingProcessStatus, closingTableOrders, isClosingQueueStage, type ClosingQueueStage } from "@/lib/workflow/finish-closing/shared/closing-queue";
import { buildClosingExportReport } from "@/lib/export/closing-export";
import { PreparationSaveDialog } from "@/app/(workspace)/offset/components/offset-continue-confirmation";
import { isOffsetQueueCompleted, isOffsetQueueStage } from "@/lib/workflow/workspace/offset/offset-queue";
import { canEditOffsetVarnish, hasValidOffsetVarnishCompletion } from "@/lib/workflow/workspace/offset/offset-preparation";
import { canEditOffsetPrinting, canRequestOffsetPreparationEdit } from "@/lib/workflow/workspace/offset/offset-readiness";
import { normalizePreparationOrderStatus, offsetPreparationStatusOptions, toolingStatusOptions, offsetToolingQueueStatus } from "@/lib/workflow/workspace/offset/offset-preparation-status";
import type { DateRangeExportReport } from "@/lib/export/date-range-export";
import type { IconName } from "@/components/ui/icon";
import { OrderFilters } from "@/app/(workspace)/orders/components/order-filters";
import { QueueTableFilters, type QueueFilterControl } from "@/components/shared/workflow/filters/queue-table-filters";
import type { OffsetPreparationSaveAction, Order, WorkflowStage } from "@/types/order";

export type WorkflowEditModalRenderProps = {
  order: Order;
  onClose: () => void;
  onToolingSaved?: (action: OffsetPreparationSaveAction) => void;
  onPreparationSaved?: (action: OffsetPreparationSaveAction) => void;
};

type ConvertingTableFilterKind = "tooling" | "rubber" | "material" | "sample" | "offset-tooling";
type QueueStatusPresentation = "tooling" | "rubber" | "material" | "offset-prepress" | "offset-material" | "offset-tooling" | "varnish";

export type QueueTableFilter = {
  key: string;
  label: string;
  valuesFor: (orders: readonly Order[]) => readonly string[];
  preserveOrder?: boolean;
  labelForOption?: (option: string) => string;
  defaultValue?: string;
  allowAll?: boolean;
  matches: (order: Order, value: string) => boolean;
};

export type QueueTableFilterConfig = {
  searchPlaceholder: string;
  matchesSearch: (order: Order, normalizedQuery: string) => boolean;
  filters: readonly QueueTableFilter[];
};

function closingTableFilters(stage: ClosingQueueStage): QueueTableFilterConfig {
  return {
    searchPlaceholder: "Search Sample Number, customer, product, or PIC...",
    matchesSearch: (order, query) => [
      order.no, order.customer, order.product, order.pic, order.mainData.custName, order.mainData.component,
    ].some((value) => value?.toLowerCase().includes(query)),
    filters: [
      {
        key: "pic", label: "PIC",
        valuesFor: (orders) => orders.map((order) => order.pic.trim()).filter((name) => name !== "-"),
        matches: (order, value) => order.pic.trim() === value,
      },
      {
        key: "preparationType", label: "Preparation Type",
        valuesFor: () => ["Converting", "Offset"],
        matches: (order, value) => order.workflow.preparationType === value.toLowerCase(),
      },
      stage === "fa-report" ? {
        key: "returnStatus", label: "Return Status",
        valuesFor: () => ["Pending", "Returned", "Not return"], preserveOrder: true,
        defaultValue: "Pending", allowAll: true,
        matches: (order, value) => closingFaReturnStatus(order) === value,
      } : {
        key: "projectStatus", label: "Project Status",
        valuesFor: () => ["Active", "Completed"], preserveOrder: true,
        defaultValue: "Active",
        matches: (order, value) => closingProcessStatus(order, stage) === value.toLowerCase(),
      },
    ],
  };
}

const materialStatusOptions: readonly RecordFilterOption[] = [
  { value: "draft", label: "Draft" },
  { value: "requested", label: "Requested" },
  { value: "released", label: "Released" },
  { value: "received", label: "Received" },
  { value: "on_hold", label: "On Hold" },
];
const completedOption = { value: "completed", label: "Completed" };

function valueOrDash(value: string | null | undefined) {
  return value?.trim() || "-";
}

function recordStatusFor(order: Order, kind: ConvertingTableFilterKind) {
  if (order.workflow.currentStatus === "cancelled") return kind === "sample" ? "Cancelled" : "cancelled";
  if (kind === "tooling" || kind === "rubber") {
    const record = (kind === "tooling" ? order.toolingOrders : order.rubberOrders).at(-1);
    return record ? normalizePreparationOrderStatus(record.status) : undefined;
  }
  if (kind === "offset-tooling") return offsetToolingQueueStatus(order);
  if (kind === "material") return order.materialRequests.at(-1)?.status;
  return undefined;
}

function recordPicFor(order: Order, kind: ConvertingTableFilterKind) {
  if (kind === "tooling") return valueOrDash(order.toolingOrders.at(-1)?.requestedBy ?? order.pic);
  if (kind === "offset-tooling") return valueOrDash(order.pic);
  if (kind === "rubber") return valueOrDash(order.rubberOrders.at(-1)?.requestedBy ?? order.pic);
  if (kind === "material") return valueOrDash(order.materialRequests.at(-1)?.requestedBy ?? order.pic);
  return valueOrDash(order.sampleProgress?.at(-1)?.pic ?? order.pic);
}

function filterOptionsFor(kind: ConvertingTableFilterKind) {
  if (kind === "offset-tooling" || kind === "tooling") return [...toolingStatusOptions, completedOption];
  if (kind === "rubber") return [...toolingStatusOptions, completedOption];
  return kind === "material" ? [...materialStatusOptions, { value: "cancelled", label: "Cancelled" }] : offsetPreparationStatusOptions;
}

export type WorkflowStageViewProps = {
  editActionLabel?: string;
  stage: WorkflowStage;
  title: string;
  copy: string;
  pageAction?: ReactNode;
  icon: IconName;
  queueTitle: string;
  queueCopy: string;
  summaryLanguage?: "id" | "en";
  /** Opt-in report source for the four converting date-range exports. */
  dateRangeExport?: (orders: readonly Order[]) => DateRangeExportReport;
  /** Enables only the requested Converting table filters and contextual PIC display. */
  convertingTableFilter?: ConvertingTableFilterKind;
  queueTableFilters?: QueueTableFilterConfig;
  /** Closing queues expose editing through the details modal instead of the table. */
  detailEditOnly?: boolean;
  canEditDetail?: boolean;
  renderEditModal: (props: WorkflowEditModalRenderProps) => ReactNode;
};

/**
 * Shared queue shell only. Each routed feature supplies its own edit modal so
 * workflow-specific forms remain in that feature's component group.
 */
export function WorkflowStageView({
  stage,
  title,
  copy,
  pageAction,
  icon,
  queueTitle,
  queueCopy,
  summaryLanguage,
  dateRangeExport,
  convertingTableFilter,
  queueTableFilters,
  detailEditOnly = false,
  canEditDetail = false,
  renderEditModal,
  editActionLabel,
}: WorkflowStageViewProps) {
  const { orders, editProject } = useWorkflowOrders();
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [historyOrder, setHistoryOrder] = useState<Order | null>(null);
  const [toastMessage, setToastMessage] = useState("");
  const [query, setQuery] = useState("");
  const [pic, setPic] = useState("");
  const [recordStatus, setRecordStatus] = useState("");
  const [queueFilterValues, setQueueFilterValues] = useState<Record<string, string>>({});
  const closingStage = isClosingQueueStage(stage) ? stage : undefined;
  const tableFilters = useMemo(() => queueTableFilters ?? (closingStage ? closingTableFilters(closingStage) : undefined),
    [queueTableFilters, closingStage]);
  const offsetQueueStage = isOffsetQueueStage(stage) ? stage : undefined;
  const convertingRequirement = stage === "tooling-progress" ? "tooling" : stage === "rubber-order-setting" ? "rubber" : undefined;
  const queueOrders = useMemo(
    () => closingStage ? closingTableOrders(orders, closingStage) : workflowQueueOrders(orders, stage),
    [orders, stage, closingStage],
  );
  const completedOrderIds = useMemo(() => new Set(offsetQueueStage
    ? queueOrders.filter((order) => isOffsetQueueCompleted(order, offsetQueueStage)).map((order) => order.id)
    : convertingRequirement
      ? queueOrders.filter((order) => hasConvertingRequirementCompletion(order, convertingRequirement)).map((order) => order.id)
      : []), [convertingRequirement, offsetQueueStage, queueOrders]);
  const picOptions = useMemo(
    () => convertingTableFilter
      ? Array.from(new Set(queueOrders.map((order) => recordPicFor(order, convertingTableFilter))))
      : [],
    [convertingTableFilter, queueOrders],
  );
  const queueFilterControls = useMemo<QueueFilterControl[]>(() => tableFilters
    ? tableFilters.filters.map((filter) => {
      const options = [...new Set(filter.valuesFor(queueOrders).filter(Boolean))];
      return { key: filter.key, label: filter.label, options: filter.preserveOrder ? options : options.sort(), labelForOption: filter.labelForOption,
        defaultValue: filter.defaultValue, allowAll: filter.allowAll };
    })
    : [], [queueOrders, tableFilters]);
  const filteredQueueOrders = useMemo(() => {
    const completedOnly = recordStatus === completedOption.value;
    const visibleQueue = completedOnly ? queueOrders.filter((order) => completedOrderIds.has(order.id)) : queueOrders;
    if (tableFilters) {
      const normalizedQuery = query.trim().toLowerCase();
      return visibleQueue.filter((order) => tableFilters.matchesSearch(order, normalizedQuery) && tableFilters.filters.every((filter) => {
        const value = queueFilterValues[filter.key] ?? filter.defaultValue ?? "";
        return !value || filter.matches(order, value);
      }));
    }
    if (!convertingTableFilter) return visibleQueue;

    const normalizedQuery = query.trim().toLowerCase();
    return visibleQueue.filter((order) => {
      const matchesQuery = `${order.no} ${order.customer} ${order.product} ${order.mainData.component ?? ""}`
        .toLowerCase()
        .includes(normalizedQuery);
      const matchesPic = !pic || recordPicFor(order, convertingTableFilter) === pic;
      const matchesStatus = !recordStatus || completedOnly ||
        recordStatusFor(order, convertingTableFilter) === recordStatus;

      return matchesQuery && matchesPic && matchesStatus;
    });
  }, [completedOrderIds, convertingTableFilter, pic, query, queueFilterValues, queueOrders, tableFilters, recordStatus]);
  const pagination = useTablePagination(filteredQueueOrders);
  const exportReport = useMemo(
    () => {
      const orders = filteredQueueOrders;
      return closingStage ? buildClosingExportReport(orders, closingStage) : dateRangeExport ? dateRangeExport(orders) : null;
    },
    [closingStage, dateRangeExport, filteredQueueOrders],
  );
  const resetPage = pagination.resetPage;
  const hasRecordFilterCards = Boolean(convertingTableFilter && convertingTableFilter !== "sample");
  const historyDetailsStage = stage === "offset-material-request" ? "material" : stage === "offset-plate" ? "tooling" : stage === "offset-varnish" ? "varnish" : stage === "offset-press" ? "printing" : undefined;
  const displayedHistoryOrder = (offsetQueueStage || convertingRequirement || detailEditOnly) && historyOrder ? orders.find((order) => order.id === historyOrder.id) ?? historyOrder : historyOrder;
  const canEditClosingOrder = Boolean(detailEditOnly && canEditDetail && displayedHistoryOrder &&
    orders.some((order) => order.id === displayedHistoryOrder.id && canEditClosingStage(order, stage)));
  const canRequestPreparationEdit = displayedHistoryOrder && displayedHistoryOrder.workflow.currentStatus !== "cancelled" && (convertingRequirement || stage === "offset-plate" ||
    (stage === "offset-material-request" && canRequestOffsetPreparationEdit(displayedHistoryOrder, "material")) ||
    (stage === "offset-varnish" && (canEditOffsetVarnish(displayedHistoryOrder) || hasValidOffsetVarnishCompletion(displayedHistoryOrder))) ||
    (stage === "offset-press" && canEditOffsetPrinting(displayedHistoryOrder)));
  const preparationLabel = convertingRequirement === "tooling" ? "Tooling" : convertingRequirement === "rubber" ? "Rubber"
    : stage === "offset-prepress" ? "Prepress" : stage === "offset-material-request" ? "Material / MI" : stage === "offset-varnish" ? "Block / Spot Varnish" : undefined;
  const editError = convertingRequirement && editingOrder
    ? convertingRequirementEditError(editingOrder, convertingRequirement) : "";
  const statusPresentation: QueueStatusPresentation | undefined = stage === "tooling-progress"
    ? "tooling"
    : stage === "rubber-order-setting"
      ? "rubber"
      : stage === "material-request"
        ? "material"
        : stage === "offset-prepress"
          ? "offset-prepress"
        : stage === "offset-material-request"
          ? "offset-material"
          : stage === "offset-plate"
            ? "offset-tooling"
            : stage === "offset-varnish"
              ? "varnish"
            : undefined;
  const clearTableFilters = () => {
    setQuery("");
    setPic("");
    setRecordStatus("");
    setQueueFilterValues({});
    resetPage();
  };

  return (
    <>
      <div className="page-intro">
        <div>
          <h1>{title}</h1>
          <p>{copy}</p>
        </div>
        {pageAction}
      </div>

      {tableFilters ? <QueueTableFilters query={query} searchPlaceholder={tableFilters.searchPlaceholder} controls={queueFilterControls} values={queueFilterValues} onQueryChange={(value) => { setQuery(value); resetPage(); }} onValueChange={(key, value) => { setQueueFilterValues((current) => ({ ...current, [key]: value })); resetPage(); }} /> : convertingTableFilter ? (
        <OrderFilters
          query={query}
          preparationType=""
          pic={pic}
          people={picOptions}
          onQueryChange={(value) => {
            setQuery(value);
            resetPage();
          }}
          onPreparationTypeChange={() => {}}
          onPicChange={(value) => {
            setPic(value);
            resetPage();
          }}
          onClear={clearTableFilters}
          showPreparationType={false}
          showReset={false}
          status={convertingTableFilter === "sample" ? recordStatus : undefined}
          statuses={convertingTableFilter === "sample" ? ["Cancelled"] : undefined}
          onStatusChange={convertingTableFilter === "sample" ? (value) => { setRecordStatus(value); resetPage(); } : undefined}
          searchPlaceholder="Search Sample Number, customer, or product..."
        />
      ) : <ProcessSummary icon={icon} language={summaryLanguage} />}

      {hasRecordFilterCards ? (
        <RecordFilterCards
          title={hasRecordFilterCards ? `${convertingTableFilter === "material" ? "Material Request" : convertingTableFilter === "rubber" ? "Rubber" : "Tooling"} Status` : "Completion Status"}
          description={hasRecordFilterCards ? "Filter records by their saved status." : "Filter records by completion in this menu."}
          options={hasRecordFilterCards && convertingTableFilter ? filterOptionsFor(convertingTableFilter) : [completedOption]}
          selectedValue={recordStatus}
          totalCount={queueOrders.length}
          countForValue={(value) => value === completedOption.value ? completedOrderIds.size
            : convertingTableFilter ? queueOrders.filter((order) => recordStatusFor(order, convertingTableFilter) === value).length : 0}
          onChange={(value) => {
            setRecordStatus(value);
            resetPage();
          }}
        />
      ) : stage === "tooling-progress" || stage === "rubber-order-setting" ? (
        <RequirementStatusSummary orders={queueOrders} kind={stage === "tooling-progress" ? "tooling" : "rubber"} icon={icon} />
      ) : null}

      <OrderCard
        title={queueTitle}
        subtitle={queueCopy}
        action={exportReport ? <DateRangeExportControls report={exportReport} format={closingStage ? "xlsx" : "csv"} optionalDates={Boolean(closingStage)} /> : undefined}
      >
        <OrderTable
          orders={pagination.pageItems}
          queueLayout={[
            "tooling-progress", "rubber-order-setting", "material-request", "sample-progress",
            "offset-prepress", "offset-material-request", "offset-plate", "offset-varnish", "offset-press",
            "quality-control", "fa-report", "submit-sample", "sample-completed",
          ].includes(stage)}
          requirementKind={stage === "tooling-progress" ? "tooling" : stage === "rubber-order-setting" ? "rubber" : undefined}
          statusPresentation={statusPresentation}
          offsetPrintingQueue={stage === "offset-press"}
          personLabel={convertingTableFilter ? "PIC" : undefined}
          personForOrder={convertingTableFilter ? (order) => recordPicFor(order, convertingTableFilter) : undefined}
          onViewOrder={setHistoryOrder}
          onEditOrder={detailEditOnly ? undefined : setEditingOrder}
          editActionLabel={editActionLabel}
        />
        <TablePagination
          page={pagination.page}
          pageCount={pagination.pageCount}
          totalItems={pagination.totalItems}
          pageSize={pagination.pageSize}
          itemLabel="projects"
          onPageChange={pagination.goToPage}
        />
      </OrderCard>

      {displayedHistoryOrder ? (
        <ProjectHistoryModal order={displayedHistoryOrder} {...(detailEditOnly ? { covered: Boolean(editingOrder) } : {})} closingStage={detailEditOnly ? stage : undefined} onClose={() => setHistoryOrder(null)} onEditProject={stage === "offset-prepress" && displayedHistoryOrder.workflow.currentStatus !== "cancelled"
          ? (values) => editProject(displayedHistoryOrder.id, values, "offset-prepress") : undefined} onEditPreparation={canEditClosingOrder ? () => {
          const current = orders.find((order) => order.id === displayedHistoryOrder.id);
          if (!current || !canEditClosingStage(current, stage)) return;
          setEditingOrder(current);
        } : canRequestPreparationEdit ? () => {
          if (stage === "offset-varnish" || stage === "offset-press") setHistoryOrder(null);
          setEditingOrder(displayedHistoryOrder);
        } : undefined} onToolingDraftSaved={stage === "offset-prepress" ? () => {
          setToastMessage(`Tooling / Plate draft for ${displayedHistoryOrder.no} was saved.`);
          window.setTimeout(() => setToastMessage(""), 3200);
        } : undefined} onPreparationUpdated={stage === "offset-prepress" ? () => {
          setToastMessage(`Preparation for ${displayedHistoryOrder.no} was updated and moved to Material Request / MI.`);
          window.setTimeout(() => setToastMessage(""), 3200);
        } : undefined} offsetDetails={stage.startsWith("offset-")} showOffsetPrepressPreparation={stage === "offset-prepress"} offsetPreparationDetails={historyDetailsStage} requirementKind={stage === "tooling-progress" ? "tooling" : stage === "rubber-order-setting" ? "rubber" : undefined} materialRequest={stage === "material-request" || stage === "offset-material-request"} sampleProgress={stage === "sample-progress"} />
      ) : null}
      {editError ? <PreparationSaveDialog dismissOnBackdrop title="Record Locked" message={editError} onCancel={() => setEditingOrder(null)} /> : editingOrder && <div className={detailEditOnly && historyOrder ? "stacked-modal-front" : undefined}>{renderEditModal({
        order: editingOrder,
        onClose: () => setEditingOrder(null),
        onPreparationSaved: preparationLabel ? (action) => {
          setToastMessage(`${preparationLabel} for ${editingOrder.no} was ${action === "continue" ? "completed" : "saved"}.`);
          window.setTimeout(() => setToastMessage(""), 3200);
        } : undefined,
        onToolingSaved: stage === "offset-plate" ? (action) => {
          setToastMessage(action === "continue" ? `Tooling / Plate for ${editingOrder.no} was completed.` : `Tooling / Plate draft for ${editingOrder.no} was saved.`);
          window.setTimeout(() => setToastMessage(""), 3200);
        } : undefined,
      })}</div>}
      {toastMessage ? <div className="toast-message" role="status">{toastMessage}</div> : null}
    </>
  );
}
