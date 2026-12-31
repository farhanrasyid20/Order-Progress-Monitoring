"use client";

import { useState } from "react";
import { useUsers } from "@/context/users-provider";
import { Button } from "@/components/ui/button";
import { TablePagination } from "@/components/ui/table-pagination";
import { useTablePagination } from "@/hooks/use-table-pagination";
import { UserFormModal } from "./user-form-modal";
import { DeleteUserModal } from "./delete-user-modal";
import { ResetPasswordModal } from "./reset-password-modal";
import {
  UserTable,
  type ManagedUser,
  type UserDraft,
} from "./user-table";

/** Self-contained User Management screen and its local mock-data interactions. */
export function UsersView() {
  const { users, error, saveUser, deactivateUser, resetPassword } = useUsers();
  const [editingUser, setEditingUser] = useState<ManagedUser | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [deletingUser, setDeletingUser] = useState<ManagedUser | null>(null);
  const [resettingUser, setResettingUser] = useState<ManagedUser | null>(null);
  const pagination = useTablePagination(users);

  const closeForm = () => {
    setIsFormOpen(false);
    setEditingUser(null);
  };

  const openAddForm = () => {
    setEditingUser(null);
    setIsFormOpen(true);
  };

  const openEditForm = (user: ManagedUser) => {
    setEditingUser(user);
    setIsFormOpen(true);
  };

  const handleSaveUser = async (draft: UserDraft) => {
    try {
      await saveUser(draft, editingUser?.id);
      pagination.resetPage();
      closeForm();
    } catch { window.alert("User could not be saved. Check the data and try again."); }
  };

  const activeUserCount = users.filter((user) => user.status === "Active").length;

  return (
    <>
      <div className="page-intro">
        <div>
          <h1>User Management</h1>
          <p>Manage users, roles, and access permissions.</p>
        </div>
        <Button type="button" icon="plus" onClick={openAddForm}>
          Add User
        </Button>
      </div>
      {error ? <p role="alert" className="project-form-error">{error}</p> : null}

      <section className="card users-card" aria-labelledby="users-table-title">
        <div className="section-head">
          <div>
            <h2 id="users-table-title">Workspace Users</h2>
            <p>
              {users.length} users &middot; {activeUserCount} active
            </p>
          </div>
        </div>
        <UserTable users={pagination.pageItems} onEdit={openEditForm} onDelete={setDeletingUser} onResetPassword={setResettingUser} />
        <TablePagination
          page={pagination.page}
          pageCount={pagination.pageCount}
          totalItems={pagination.totalItems}
          pageSize={pagination.pageSize}
          itemLabel="users"
          onPageChange={pagination.goToPage}
        />
      </section>

      {isFormOpen ? (
        <UserFormModal
          user={editingUser}
          onClose={closeForm}
          onSave={handleSaveUser}
        />
      ) : null}
      {deletingUser ? <DeleteUserModal user={deletingUser} onClose={() => setDeletingUser(null)} onConfirm={() => {
        void deactivateUser(deletingUser.id).then(() => {
          setDeletingUser(null);
          pagination.resetPage();
        }).catch(() => window.alert("User could not be deactivated."));
      }} /> : null}
      {resettingUser ? <ResetPasswordModal user={resettingUser} onClose={() => setResettingUser(null)}
        onSave={(password, confirmation) => resetPassword(resettingUser.id, password, confirmation)} /> : null}
    </>
  );
}

export default UsersView;
