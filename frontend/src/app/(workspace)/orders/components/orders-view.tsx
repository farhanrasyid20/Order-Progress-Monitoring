"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { TablePagination } from "@/components/ui/table-pagination";
import { useTablePagination } from "@/hooks/use-table-pagination";
import { DateRangeExportControls } from "@/components/ui/date-range-export-controls";
import type { Order } from "@/types/order";
import { OrderCard } from "@/components/shared/workflow/tables/order-card";
import { OrderFilters } from "./order-filters";
import { AddProjectModal } from "./add-project-modal";
import { ImportProjectsModal } from "./import-projects-modal";
import { CancelProjectModal } from "./cancel-project-modal";
import { IncomingOrdersTable } from "./incoming-orders-table";
import { OrderHistoryModal } from "./order-history-modal";
import { useWorkflowOrders } from "@/context/workflow-provider";
import {
  WorkflowFilterCards,
  workflowPhaseForStage,
  type WorkflowPhase,
} from "./workflow-filter-cards";
import {
  matchesProjectVisibility,
  type ProjectVisibility,
} from "@/lib/workflow/shared/active-project";
import { buildIncomingDesignExportReport } from "@/lib/export/date-range-export";
import { openIncomingDrawingEvent } from "@/lib/workflow/shared/drawing-required";

export type OrdersViewProps = {
  initialAddModalOpen?: boolean;
  onAddOrder?: () => void;
  onExport?: () => void;
};

/** Design Masuk feature composed from project filters, table, and modal forms. */
export function OrdersView({
  initialAddModalOpen = false,
  onAddOrder,
  onExport,
}: OrdersViewProps) {
  const {
    orders,
    addProject,
    refreshBackendProjects,
    cancelIncomingProject,
    completeIncomingPreparation,
  } = useWorkflowOrders();
  const [query, setQuery] = useState("");
  const [preparationType, setPreparationType] = useState("");
  const [pic, setPic] = useState("");
  const [projectVisibility, setProjectVisibility] = useState<ProjectVisibility>("active");
  const [workflowPhase, setWorkflowPhase] = useState<WorkflowPhase | "">("");
  const [isAddModalOpen, setIsAddModalOpen] = useState(initialAddModalOpen);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [cancellingOrder, setCancellingOrder] = useState<Order | null>(null);
  const [detailOrder, setDetailOrder] = useState<Order | null>(null);
  const [pendingHistoryOrderNo, setPendingHistoryOrderNo] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState("");
  const [highlightDrawingEdit, setHighlightDrawingEdit] = useState(false);

  useEffect(() => {
    const open = (event: Event) => {
      const id = (event as CustomEvent<{ projectId: string }>).detail?.projectId;
      const order = orders.find((candidate) => candidate.id === id);
      if (!order) return;
      setDetailOrder(order);
      setPendingHistoryOrderNo(null);
      setHighlightDrawingEdit(true);
      window.setTimeout(() => setHighlightDrawingEdit(false), 2700);
    };
    window.addEventListener(openIncomingDrawingEvent, open);
    return () => window.removeEventListener(openIncomingDrawingEvent, open);
  }, [orders]);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("drawingProject");
    if (!id) return;
    const order = orders.find((candidate) => candidate.id === id);
    if (!order) return;
    const openTimer = window.setTimeout(() => {
      setDetailOrder(order);
      setPendingHistoryOrderNo(null);
      setHighlightDrawingEdit(true);
      const params = new URLSearchParams(window.location.search);
      params.delete("drawingProject");
      window.history.replaceState(null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}${window.location.hash}`);
    }, 0);
    const pulseTimer = window.setTimeout(() => setHighlightDrawingEdit(false), 2700);
    return () => { window.clearTimeout(openTimer); window.clearTimeout(pulseTimer); };
  }, [orders]);

  useEffect(() => {
    if (!initialAddModalOpen) {
      return;
    }

    const searchParams = new URLSearchParams(window.location.search);

    if (searchParams.get("create") !== "1") {
      return;
    }

    searchParams.delete("create");
    const query = searchParams.toString();
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`,
    );
  }, [initialAddModalOpen]);

  const scopedOrders = useMemo(
    () => orders.filter((order) => matchesProjectVisibility(order, projectVisibility)),
    [orders, projectVisibility],
  );
  const people = useMemo(
    () => Array.from(new Set(scopedOrders.map((order) => order.pic))),
    [scopedOrders],
  );
  const filteredOrders = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();

    return scopedOrders.filter((order) => {
      const matchesQuery = `${order.no} ${order.mainData.partNo ?? ""} ${order.customer} ${order.product} ${order.pic} ${order.description}`
        .toLowerCase()
        .includes(normalizedQuery);

      return (
        matchesQuery &&
        (!workflowPhase || workflowPhaseForStage(order.stage) === workflowPhase) &&
        (!preparationType || order.workflow.preparationType === preparationType) &&
        (!pic || order.pic === pic)
      );
    });
  }, [pic, preparationType, query, scopedOrders, workflowPhase]);

  const pagination = useTablePagination(filteredOrders, 50);
  const incomingExportReport = useMemo(
    () => {
      const orders = filteredOrders;
      return buildIncomingDesignExportReport(orders);
    },
    [filteredOrders],
  );
  const updatedHistoryOrder = pendingHistoryOrderNo
    ? orders.find((order) => order.id === pendingHistoryOrderNo) ?? null
    : null;
  const visibleDetailOrder = detailOrder
    ? orders.find((order) => order.id === detailOrder.id) ?? null
    : updatedHistoryOrder;

  const resetPage = pagination.resetPage;
  const clearFilters = () => {
    setQuery("");
    setPreparationType("");
    setPic("");
    setProjectVisibility("all");
    setWorkflowPhase("");
    resetPage();
  };
  const projectListTitle = {
    all: "All Projects",
    active: "Active Projects",
    completed: "Completed Projects",
    cancelled: "Cancelled Projects",
  }[projectVisibility];

  return (
    <>
      <div className="page-intro">
        <div>
          <h1>Incoming Design</h1>
          <p>Manage design requests, drawing links, and design decisions.</p>
        </div>
        <div className="modal-actions">
        <button type="button" className="button button-secondary" onClick={() => setIsImportModalOpen(true)}><Icon name="file" size={16} /> Import Excel</button>
        <a
          className="button button-primary"
          href="/orders?create=1"
          onClick={onAddOrder}
        >
          <Icon name="plus" size={16} />
          Add Project
        </a>
        </div>
      </div>

      <OrderFilters
        query={query}
        preparationType={preparationType}
        pic={pic}
        people={people}
        onQueryChange={(value) => {
          setQuery(value);
          resetPage();
        }}
        onPreparationTypeChange={(value) => {
          setPreparationType(value);
          resetPage();
        }}
        onPicChange={(value) => {
          setPic(value);
          resetPage();
        }}
        projectVisibility={projectVisibility}
        onProjectVisibilityChange={(value) => {
          setProjectVisibility(value);
          setWorkflowPhase("");
          resetPage();
        }}
        onClear={clearFilters}
        showReset={false}
      />

      <WorkflowFilterCards
        orders={scopedOrders}
        selectedPhase={workflowPhase}
        onAll={clearFilters}
        onPhaseChange={(phase) => {
          setWorkflowPhase(phase);
          resetPage();
        }}
      />

      <OrderCard
        title={projectListTitle}
        subtitle={`${filteredOrders.length} projects found`}
        action={<DateRangeExportControls report={incomingExportReport} onExported={onExport} />}
      >
        <IncomingOrdersTable
          orders={pagination.pageItems}
          onShowDetails={(order) => {
            setPendingHistoryOrderNo(null);
            setDetailOrder(order);
          }}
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

      {isAddModalOpen ? (
        <AddProjectModal
          onClose={() => setIsAddModalOpen(false)}
          onSubmit={async (values, draftAction) => {
            const error = await addProject(values, draftAction === "save" ? "save" : undefined);
            if (error) return error;
            setIsAddModalOpen(false);
            resetPage();
            setToastMessage(draftAction === "save" ? "Project saved as Draft." : "Project added successfully.");
            window.setTimeout(() => setToastMessage(""), 3200);
          }}
        />
      ) : null}
      {isImportModalOpen ? <ImportProjectsModal onClose={() => setIsImportModalOpen(false)} onImported={async () => {
        if (refreshBackendProjects) await refreshBackendProjects();
        resetPage(); setToastMessage("Projects imported as Draft.");
        window.setTimeout(() => setToastMessage(""), 3200);
      }} /> : null}

      {cancellingOrder ? (
        <CancelProjectModal
          onClose={() => {
            setDetailOrder(cancellingOrder);
            setCancellingOrder(null);
          }}
          onConfirm={async (reason) => {
            const error = await cancelIncomingProject(cancellingOrder.id, reason);
            if (error) return error;
            setCancellingOrder(null);
            resetPage();
            setPendingHistoryOrderNo(cancellingOrder.id);
            setToastMessage(`Project ${cancellingOrder.no} was cancelled.`);
            window.setTimeout(() => setToastMessage(""), 3200);
          }}
        />
      ) : null}

      {visibleDetailOrder ? (
        <OrderHistoryModal
          order={visibleDetailOrder}
          highlightDrawingEdit={highlightDrawingEdit}
          onCancel={(order) => {
            setPendingHistoryOrderNo(null);
            setDetailOrder(null);
            setCancellingOrder(order);
          }}
          onUpdatePreparation={async (orderNo, values) => {
            const error = await completeIncomingPreparation(orderNo, values);
            if (error) return error;
            resetPage();
            setPendingHistoryOrderNo(orderNo);

            const preparationOrders = values.preparationOrders ??
              (values.productionOrder === "tooling" || values.productionOrder === "rubber"
                ? [values.productionOrder]
                : []);
            const destination = values.route === "offset"
              ? "Prepress"
              : values.materialRequested
                ? "Material Request / MI"
                : preparationOrders.length
                ? preparationOrders
                    .map((kind) => (kind === "tooling" ? "Order Tooling" : "Order Rubber"))
                    .join(" and ")
                : "Incoming Design (Drawing)";

            setToastMessage(
              `Preparation for ${visibleDetailOrder.no} was updated and moved to ${destination}.`,
            );

            window.setTimeout(() => setToastMessage(""), 3200);
          }}
          onClose={() => {
            setDetailOrder(null);
            setPendingHistoryOrderNo(null);
          }}
        />
      ) : null}

      {toastMessage ? (
        <div className="toast-message" role="status">
          {toastMessage}
        </div>
      ) : null}
    </>
  );
}

export default OrdersView;
