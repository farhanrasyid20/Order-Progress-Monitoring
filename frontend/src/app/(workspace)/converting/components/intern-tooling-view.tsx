"use client";

import { useMemo, useState } from "react";
import { useWorkflowOrders } from "@/context/workflow-provider";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { DateRangeExportControls } from "@/components/ui/date-range-export-controls";
import { TablePagination } from "@/components/ui/table-pagination";
import { useTablePagination } from "@/hooks/use-table-pagination";
import { OrderCard } from "@/components/shared/workflow/tables/order-card";
import { OrderTable } from "@/components/shared/workflow/tables/order-table";
import { ProjectHistoryModal } from "@/components/shared/workflow/modals/project-history-modal";
import { RecordFilterCards } from "@/components/shared/workflow/filters/record-filter-cards";
import { OrderFilters } from "@/app/(workspace)/orders/components/order-filters";
import { OffsetPreparationLockedDialog, OffsetToolingAddModal, OffsetToolingEditModal } from "@/app/(workspace)/offset/components/offset-tooling-management-modals";
import { PreparationSaveDialog } from "@/app/(workspace)/offset/components/offset-continue-confirmation";
import { offsetToolingEditAccess } from "@/lib/workflow/workspace/offset/offset-readiness";
import { convertingRequirementEditError } from "@/lib/workflow/shared/requirement-queue";
import { toolingStatusOptions } from "@/lib/workflow/workspace/offset/offset-preparation-status";
import { filterInternTooling, internToolingCompleted, internToolingExport, internToolingPic, internToolingQueue, internToolingStatus } from "@/lib/workflow/workspace/converting/intern-tooling";
import { StandaloneRequirementModal } from "./standalone-requirement-modal";
import { ToolingEditModal } from "./tooling-edit-modal";
import type { Order } from "@/types/order";

const statusOptions = [...toolingStatusOptions, { value: "completed", label: "Completed" }];

export function InternToolingView() {
  const { orders } = useWorkflowOrders();
  const [query, setQuery] = useState("");
  const [pic, setPic] = useState("");
  const [process, setProcess] = useState("");
  const [status, setStatus] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [add, setAdd] = useState<"select" | "converting" | "offset" | null>(null);
  const queue = useMemo(() => internToolingQueue(orders), [orders]);
  const filtered = useMemo(() => filterInternTooling(queue, query, pic, process, status), [queue, query, pic, process, status]);
  const people = useMemo(() => [...new Set(queue.map(internToolingPic))].sort(), [queue]);
  const pagination = useTablePagination(filtered);
  const exportReport = useMemo(() => internToolingExport(filtered), [filtered]);
  const detail = orders.find((order) => order.id === detailId);
  const edit = orders.find((order) => order.id === editId);
  const offset = detail?.workflow.preparationType === "offset";
  const editError = edit && edit.workflow.preparationType !== "offset" ? convertingRequirementEditError(edit, "tooling") : "";
  const offsetAccess = edit?.workflow.preparationType === "offset" ? offsetToolingEditAccess(edit) : undefined;
  const closeEdit = () => setEditId(null);
  const setFilter = (setter: (value: string) => void) => (value: string) => { setter(value); pagination.resetPage(); };
  const showEdit = (order: Order) => { setDetailId(null); setEditId(order.id); };

  return <>
    <div className="page-intro"><div><h1>Order Tooling</h1><p>Manage tooling requirements for Converting and Offset projects.</p></div><Button type="button" icon="plus" onClick={() => setAdd("select")}>Add Tooling</Button></div>
    <OrderFilters query={query} pic={pic} people={people} preparationType={process} preparationTypeLabel="Process Type" onQueryChange={setFilter(setQuery)} onPicChange={setFilter(setPic)} onPreparationTypeChange={setFilter(setProcess)} onClear={() => { setQuery(""); setPic(""); setProcess(""); setStatus(""); pagination.resetPage(); }} showReset={false} />
    <RecordFilterCards title="Tooling Status" description="Filter records by their saved status." options={statusOptions} selectedValue={status} totalCount={queue.length} countForValue={(value) => queue.filter((order) => value === "completed" ? internToolingCompleted(order) : internToolingStatus(order) === value).length} onChange={setFilter(setStatus)} />
    <OrderCard title="Order Tooling Queue" subtitle="Converting and Offset tooling in one list" action={<DateRangeExportControls report={exportReport} />}>
      <OrderTable orders={pagination.pageItems} queueLayout combinedTooling statusPresentation="combined-tooling" personLabel="PIC" personForOrder={internToolingPic} onViewOrder={(order) => setDetailId(order.id)} onEditOrder={showEdit} />
      <TablePagination page={pagination.page} pageCount={pagination.pageCount} totalItems={pagination.totalItems} pageSize={pagination.pageSize} itemLabel="projects" onPageChange={pagination.goToPage} />
    </OrderCard>
    {detail ? <ProjectHistoryModal order={detail} onClose={() => setDetailId(null)} offsetDetails={offset} offsetPreparationDetails={offset ? "tooling" : undefined} requirementKind={offset ? undefined : "tooling"} onEditPreparation={detail.workflow.currentStatus === "cancelled" ? undefined : () => showEdit(detail)} /> : null}
    {editError ? <PreparationSaveDialog dismissOnBackdrop title="Record Locked" message={editError} onCancel={closeEdit} /> : edit && offsetAccess?.kind === "locked" ? <OffsetPreparationLockedDialog reason={offsetAccess.reason} onClose={closeEdit} /> : edit?.workflow.preparationType === "offset" ? <OffsetToolingEditModal order={edit} onClose={closeEdit} /> : edit ? <ToolingEditModal order={edit} onClose={closeEdit} /> : null}
    {add === "select" ? <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setAdd(null); }}><section className="modal-dialog" role="dialog" aria-modal="true" aria-labelledby="tooling-process-title"><header className="modal-header"><h2 id="tooling-process-title">Choose Process Type</h2><button type="button" className="modal-close" aria-label="Close" onClick={() => setAdd(null)}><Icon name="close" size={18} /></button></header><div className="modal-form"><p>Select the process for the new tooling order.</p><footer className="modal-actions"><Button type="button" variant="secondary" onClick={() => setAdd("converting")}>Converting</Button><Button type="button" onClick={() => setAdd("offset")}>Offset</Button></footer></div></section></div> : null}
    {add === "converting" ? <StandaloneRequirementModal kind="tooling" onClose={() => setAdd(null)} /> : add === "offset" ? <OffsetToolingAddModal onClose={() => setAdd(null)} /> : null}
  </>;
}
