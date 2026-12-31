import { Icon, type IconName } from "@/components/ui/icon";
import { normalizePreparationOrderStatus, offsetPreparationStatusOptions } from "@/lib/workflow/workspace/offset/offset-preparation-status";
import type { Order, StandaloneRequirementKind } from "@/types/order";

export function RequirementStatusSummary({ orders, kind, icon }: {
  orders: Order[];
  kind: StandaloneRequirementKind;
  icon: IconName;
}) {
  return (
    <div className="summary-grid requirement-status-summary">
      {offsetPreparationStatusOptions.map(({ value, label }) => (
        <article className="summary-card" key={value}>
          <div className={`summary-icon ${value === "ordered" ? "blue" : "green"}`}>
            <Icon name={icon} />
          </div>
          <div className="summary-label">{label}</div>
          <strong className="summary-value">
            {orders.filter((order) => {
              const record = (kind === "tooling" ? order.toolingOrders : order.rubberOrders).at(-1);
              return record && normalizePreparationOrderStatus(record.status) === value;
            }).length}
          </strong>
          <span className="summary-meta">{kind === "tooling" ? "Tooling" : "Rubber"} orders</span>
        </article>
      ))}
    </div>
  );
}
