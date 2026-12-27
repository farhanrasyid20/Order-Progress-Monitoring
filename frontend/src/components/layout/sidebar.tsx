"use client";

import { useMemo, useState } from "react";
import { useWorkflowOrders } from "@/context/workflow-provider";
import { sidebarProjectCounts } from "@/lib/workflow/shared/sidebar-project-counts";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/context/auth-provider";
import { canAccessPath } from "@/lib/auth/auth";
import { Icon } from "@/components/ui/icon";
import {
  closingNavigationItems,
  isNavigationItemActive,
  systemNavigationItems,
  workflowNavigationGroups,
  workspaceNavigationItems,
} from "@/lib/utils/navigation";

export type SidebarProps = {
  open: boolean;
  visible: boolean;
  onClose: () => void;
  onLogout?: () => void;
};

function NavigationLink({
  item,
  pathname,
  onNavigate,
  nested = false,
  count,
}: {
  item: (typeof workspaceNavigationItems | typeof closingNavigationItems | typeof systemNavigationItems)[number];
  pathname: string;
  onNavigate: () => void;
  nested?: boolean;
  count?: number;
}) {
  const active = isNavigationItemActive(item, pathname);

  return (
    <Link
      className={`nav-item ${nested ? "nav-sub-item" : ""} ${active ? "active" : ""}`.trim()}
      href={item.href}
      onClick={onNavigate}
      aria-current={active ? "page" : undefined}
    >
      <Icon name={item.icon} />
      <span>{item.label}</span>
      {count !== undefined ? <b aria-label={`${count} projects`}>{count}</b> : null}
    </Link>
  );
}

function WorkflowNavigationGroup({
  group,
  pathname,
  onNavigate,
  counts,
}: {
  group: (typeof workflowNavigationGroups)[number];
  counts: Record<string, number>;
  pathname: string;
  onNavigate: () => void;
}) {
  const active = group.items.some((item) => isNavigationItemActive(item, pathname));
  const [expanded, setExpanded] = useState(active);

  return (
    <section className={`nav-flow ${active ? "active" : ""}`.trim()}>
      <button
        type="button"
        className={`nav-flow-toggle ${active ? "active" : ""}`.trim()}
        aria-expanded={expanded}
        aria-controls={`nav-flow-${group.id}`}
        onClick={() => setExpanded((current) => !current)}
      >
        <Icon name={group.icon} />
        <span>{group.label}</span>
        <Icon className="nav-flow-chevron" name="chevron" size={16} />
      </button>

      {expanded ? (
        <div className="nav-flow-items" id={`nav-flow-${group.id}`}>
          {group.items.length > 0 ? (
            group.items.map((item) => (
              <NavigationLink
                key={item.href}
                item={item}
                pathname={pathname}
                count={counts[item.href]}
                onNavigate={onNavigate}
                nested
              />
            ))
          ) : (
            <p className="nav-flow-empty">{group.emptyCopy}</p>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** Persistent navigation for every authenticated application page. */
export function Sidebar({ open, visible, onClose, onLogout }: SidebarProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const { orders } = useWorkflowOrders();
  const counts = useMemo(() => sidebarProjectCounts(orders, user?.role === "Intern"), [orders, user?.role]);
  const allowedItem = (item: { href: string }) => Boolean(user && canAccessPath(user.role, item.href));
  const visibleClosingItems = closingNavigationItems.filter(allowedItem);
  const visibleSystemItems = systemNavigationItems.filter(allowedItem);
  const intern = user?.role === "Intern";
  const internWorkspaceItems = workspaceNavigationItems.filter((item) => ["/dashboard", "/converting/tooling-progress", "/converting/rubber-order-setting"].includes(item.href) && allowedItem(item));
  const visibleWorkflowGroups = workflowNavigationGroups
    .map(group => ({ ...group, items: group.items.filter(allowedItem) }))
    .filter(group => group.items.length > 0);
  const sharedDesignItems = workspaceNavigationItems.filter(
    (item) =>
      allowedItem(item) &&
      item.flow === undefined &&
      ["/dashboard", "/orders", "/issue-log"].includes(item.href),
  );
  const downstreamItems = workspaceNavigationItems.filter(
    (item) => allowedItem(item) && item.flow === undefined && !sharedDesignItems.includes(item),
  );

  return (
    <>
      {open ? <div className="overlay" onClick={onClose} aria-hidden="true" /> : null}
      <aside
        id="main-navigation"
        className={`sidebar ${open ? "sidebar-open" : ""}`}
        aria-hidden={!visible}
        inert={!visible}
      >
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div>
            <strong>DESIGN WORKLOAD</strong>
            <small>SYSTEM</small>
          </div>
          <button
            type="button"
            className="icon-button sidebar-close"
            aria-label="Close navigation"
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </div>

        <nav className="navigation" aria-label="Main navigation">
          <p className="nav-label">WORKSPACE</p>
          {(intern ? internWorkspaceItems : sharedDesignItems).map((item) => (
            <NavigationLink
              key={item.href}
              item={item}
              pathname={pathname}
              count={counts[item.href]}
              onNavigate={onClose}
            />
          ))}

          {!intern && visibleWorkflowGroups.map((group) => (
            <WorkflowNavigationGroup
              key={group.id}
              group={group}
              counts={counts}
              pathname={pathname}
              onNavigate={onClose}
            />
          ))}

          {!intern && downstreamItems.map((item) => (
            <NavigationLink
              key={item.href}
              item={item}
              pathname={pathname}
              count={counts[item.href]}
              onNavigate={onClose}
            />
          ))}

          {visibleClosingItems.length ? <p className="nav-label nav-label-settings">FINISH / CLOSING</p> : null}
          {visibleClosingItems.map((item) => (
            <NavigationLink
              key={item.href}
              item={item}
              pathname={pathname}
              count={counts[item.href]}
              onNavigate={onClose}
            />
          ))}

          {visibleSystemItems.length ? <p className="nav-label nav-label-settings">SYSTEM</p> : null}
          {visibleSystemItems.map((item) => (
            <NavigationLink
              key={item.href}
              item={item}
              pathname={pathname}
              count={counts[item.href]}
              onNavigate={onClose}
            />
          ))}
        </nav>

        <div className="sidebar-footer">
          <Link
            href="/login"
            className="nav-item logout"
            onClick={onLogout}
          >
            <Icon name="logout" />
            <span>Log out</span>
          </Link>
        </div>
      </aside>
    </>
  );
}

export default Sidebar;
