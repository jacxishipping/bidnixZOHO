'use client';

import { FormEvent, useEffect, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Loader2,
  Pencil,
  Shield,
  Trash2,
  UserPlus,
} from 'lucide-react';
import { ApiFallback } from '@/components/shared/api-fallback';
import { FilterSelect } from '@/components/shared/filter-select';
import { PageSkeleton } from '@/components/shared/page-skeleton';
import { StatusBadge } from '@/components/shared/status-badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/toast-provider';
import { useGet } from '@/hooks/useApi';
import { delete as deleteRequest, patch as patchRequest, post } from '@/lib/api';
import { getTotalPages, PaginatedResponse } from '@/lib/pagination';
import { useAuthStore } from '@/store/auth-store';
import type { AppRole } from '@/shared/types';
import { DEFAULT_PAGE_SIZE } from './settings-shared';
import type { UserEntry } from './settings-shared';

export function UsersTab() {
  const { showToast } = useToast();
  const currentUser = useAuthStore((state) => state.user);

  const [userRoleFilter, setUserRoleFilter] = useState<'all' | AppRole>('all');
  const [userSearch, setUserSearch] = useState('');
  const [usersPage, setUsersPage] = useState(1);
  const [usersPageSize, setUsersPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [users, setUsers] = useState<UserEntry[]>([]);
  const [usersTotal, setUsersTotal] = useState(0);
  const [createUserForm, setCreateUserForm] = useState({
    name: '',
    email: '',
    password: '',
    role: 'dealer' as AppRole,
  });
  const [creatingUser, setCreatingUser] = useState(false);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [verifyingUserId, setVerifyingUserId] = useState<string | null>(null);
  const [editingUser, setEditingUser] = useState<UserEntry | null>(null);
  const [userEditForm, setUserEditForm] = useState({
    name: '',
    email: '',
    role: 'customer' as AppRole,
    password: '',
  });
  const [savingUserId, setSavingUserId] = useState<string | null>(null);

  const usersOffset = (usersPage - 1) * usersPageSize;
  const usersParams = new URLSearchParams({
    limit: String(usersPageSize),
    offset: String(usersOffset),
  });
  if (userRoleFilter !== 'all') usersParams.set('role', userRoleFilter);
  if (userSearch.trim()) usersParams.set('search', userSearch.trim());
  const {
    data: usersResponse,
    loading: usersLoading,
    error: usersError,
  } = useGet<PaginatedResponse<UserEntry>>(`/users?${usersParams.toString()}`);

  useEffect(() => {
    if (usersResponse) {
      setUsers(usersResponse.data ?? []);
      setUsersTotal(usersResponse.total);
    }
  }, [usersResponse]);

  const usersTotalPages = getTotalPages(usersTotal, usersPageSize);

  const onCreateUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setCreatingUser(true);
    try {
      const created = await post<UserEntry, typeof createUserForm>('/users', createUserForm);
      setUsers((prev) => [created, ...prev]);
      setUsersTotal((prev) => prev + 1);
      setCreateUserForm({ name: '', email: '', password: '', role: 'dealer' });
      showToast({
        title: 'User created',
        description: `${created.name} added as ${created.role}.`,
        variant: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create user.';
      showToast({ title: 'Create user failed', description: msg, variant: 'error' });
    } finally {
      setCreatingUser(false);
    }
  };

  const onDeleteUser = async (userId: string) => {
    setDeletingUserId(userId);
    try {
      await deleteRequest<{ message: string }>(`/users/${userId}`);
      setUsers((prev) => prev.filter((u) => u.id !== userId));
      setUsersTotal((prev) => prev - 1);
      showToast({ title: 'User deleted', variant: 'success' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to delete user.';
      showToast({ title: 'Delete failed', description: msg, variant: 'error' });
    } finally {
      setDeletingUserId(null);
    }
  };

  const onVerifyUser = async (userId: string) => {
    setVerifyingUserId(userId);
    try {
      const verifiedUser = await patchRequest<UserEntry, Record<string, never>>(
        `/users/${userId}/verify`,
        {},
      );
      setUsers((prev) =>
        prev.map((user) => (user.id === userId ? { ...user, ...verifiedUser } : user)),
      );
      showToast({
        title: 'Account verified',
        description: `${verifiedUser.name} can now sign in with email and password.`,
        variant: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to verify user.';
      showToast({ title: 'Verify failed', description: msg, variant: 'error' });
    } finally {
      setVerifyingUserId(null);
    }
  };

  const openUserEditor = (user: UserEntry) => {
    setEditingUser(user);
    setUserEditForm({ name: user.name, email: user.email, role: user.role, password: '' });
  };

  const onUpdateUser = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingUser) return;

    setSavingUserId(editingUser.id);
    try {
      const updatedUser = await patchRequest<UserEntry, typeof userEditForm>(
        `/users/${editingUser.id}`,
        userEditForm,
      );
      setUsers((previous) =>
        previous.map((user) => (user.id === updatedUser.id ? { ...user, ...updatedUser } : user)),
      );
      setEditingUser(null);
      showToast({
        title: 'User updated',
        description:
          userEditForm.email.trim().toLowerCase() !== editingUser.email.toLowerCase()
            ? 'Profile updated. A verification email was sent to the new address.'
            : userEditForm.password
              ? 'Profile updated and active sessions revoked.'
              : 'Profile updated.',
        variant: 'success',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to update user.';
      showToast({ title: 'Update failed', description: msg, variant: 'error' });
    } finally {
      setSavingUserId(null);
    }
  };

  const roleOptions: AppRole[] = ['admin', 'dealer', 'broker', 'customer'];
  const roleBadgeTone: Record<AppRole, 'success' | 'danger' | 'warning' | 'muted' | 'highlight'> = {
    admin: 'danger',
    dealer: 'highlight',
    broker: 'success',
    customer: 'muted',
  };

  return (
    <>
      {currentUser?.role === 'admin' ? (
        <Card className="space-y-4 p-4 sm:p-6">
          <div className="flex items-center gap-2">
            <UserPlus size={18} className="text-gold" />
            <h2 className="text-base font-semibold">Create User</h2>
          </div>
          <form className="grid gap-3 md:grid-cols-2 xl:grid-cols-4" onSubmit={onCreateUser}>
            <Input
              placeholder="Full name"
              value={createUserForm.name}
              onChange={(e) => setCreateUserForm((p) => ({ ...p, name: e.target.value }))}
              required
            />
            <Input
              placeholder="Email"
              type="email"
              value={createUserForm.email}
              onChange={(e) => setCreateUserForm((p) => ({ ...p, email: e.target.value }))}
              required
            />
            <Input
              placeholder="Password"
              type="password"
              value={createUserForm.password}
              onChange={(e) => setCreateUserForm((p) => ({ ...p, password: e.target.value }))}
              required
              minLength={8}
            />
            <FilterSelect
              label="Role"
              value={createUserForm.role}
              onChange={(e) =>
                setCreateUserForm((p) => ({ ...p, role: e.target.value as AppRole }))
              }
            >
              {roleOptions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </FilterSelect>
            <div className="md:col-span-2 xl:col-span-4">
              <Button type="submit" disabled={creatingUser}>
                {creatingUser ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <UserPlus className="mr-2 h-4 w-4" />
                )}
                {creatingUser ? 'Creating...' : 'Create User'}
              </Button>
            </div>
          </form>
        </Card>
      ) : null}

      <Card className="space-y-4 p-4 sm:p-6">
        <div className="flex items-center gap-2">
          <Shield size={18} className="text-gold" />
          <h2 className="text-base font-semibold">All Users</h2>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <Input
            placeholder="Search by name or email"
            value={userSearch}
            onChange={(e) => {
              setUserSearch(e.target.value);
              setUsersPage(1);
            }}
          />
          <FilterSelect
            label="Filter by role"
            value={userRoleFilter}
            onChange={(e) => {
              setUserRoleFilter(e.target.value as 'all' | AppRole);
              setUsersPage(1);
            }}
          >
            <option value="all">All roles</option>
            {roleOptions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </FilterSelect>
        </div>

        {usersLoading ? <PageSkeleton cards={1} rows={5} /> : null}
        {usersError && !usersLoading ? (
          <ApiFallback title="Unable to load users" message={usersError} />
        ) : null}

        {!usersLoading && !usersError ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[700px] border-separate border-spacing-0 text-left text-sm">
              <thead>
                <tr>
                  {['Name', 'Email', 'Role', 'Verification', 'Created', 'Actions'].map((h) => (
                    <th
                      key={h}
                      className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary"
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {users.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-textSecondary">
                      No users match the filters.
                    </td>
                  </tr>
                ) : (
                  users.map((user) => (
                    <tr key={user.id} className="transition-colors hover:bg-background/70">
                      <td className="border-b border-border px-3 py-3 font-medium text-textPrimary">
                        {user.name}
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {user.email}
                      </td>
                      <td className="border-b border-border px-3 py-3">
                        <StatusBadge label={user.role} tone={roleBadgeTone[user.role]} />
                      </td>
                      <td className="border-b border-border px-3 py-3">
                        <div className="flex flex-col gap-1">
                          <StatusBadge
                            label={user.emailVerifiedAt ? 'Verified' : 'Unverified'}
                            tone={user.emailVerifiedAt ? 'success' : 'warning'}
                          />
                          <span className="text-xs text-textSecondary">
                            {user.emailVerifiedAt
                              ? new Date(user.emailVerifiedAt).toLocaleDateString('en-US', {
                                  month: 'short',
                                  day: 'numeric',
                                  year: 'numeric',
                                })
                              : 'Email login blocked until verified'}
                          </span>
                        </div>
                      </td>
                      <td className="border-b border-border px-3 py-3 text-textSecondary">
                        {new Date(user.createdAt).toLocaleDateString('en-US', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </td>
                      <td className="border-b border-border px-3 py-3">
                        {currentUser?.role === 'admin' && user.id !== currentUser.id ? (
                          <div className="flex flex-wrap gap-2">
                            {!user.emailVerifiedAt ? (
                              <Button
                                variant="outline"
                                className="h-8 gap-2 px-2"
                                onClick={() => onVerifyUser(user.id)}
                                disabled={verifyingUserId === user.id}
                              >
                                {verifyingUserId === user.id ? (
                                  <Loader2 size={14} className="animate-spin" />
                                ) : (
                                  <CheckCircle2 size={14} />
                                )}
                                {verifyingUserId === user.id ? 'Verifying...' : 'Verify'}
                              </Button>
                            ) : null}
                            <Button
                              variant="outline"
                              className="h-8 gap-2 px-2"
                              onClick={() => openUserEditor(user)}
                            >
                              <Pencil size={14} />
                              Edit
                            </Button>
                            <Button
                              variant="ghost"
                              className="h-8 gap-2 px-2 text-red-600 hover:text-red-700"
                              onClick={() => onDeleteUser(user.id)}
                              disabled={deletingUserId === user.id}
                            >
                              {deletingUserId === user.id ? (
                                <Loader2 size={14} className="animate-spin" />
                              ) : (
                                <Trash2 size={14} />
                              )}
                              Delete
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-textSecondary">
                            {user.id === currentUser?.id ? 'You' : '—'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        ) : null}

        {editingUser ? (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
            <Card className="w-full max-w-lg p-5 shadow-xl">
              <div className="mb-5 flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-lg font-semibold text-textPrimary">Edit User</h3>
                  <p className="text-sm text-textSecondary">
                    Update personal details, role, or password for {editingUser.name}.
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={() => setEditingUser(null)}>
                  Cancel
                </Button>
              </div>
              <form className="space-y-4" onSubmit={onUpdateUser}>
                <Input
                  aria-label="Full name"
                  value={userEditForm.name}
                  onChange={(event) =>
                    setUserEditForm((current) => ({ ...current, name: event.target.value }))
                  }
                  required
                />
                <Input
                  aria-label="Email"
                  type="email"
                  value={userEditForm.email}
                  onChange={(event) =>
                    setUserEditForm((current) => ({ ...current, email: event.target.value }))
                  }
                  required
                />
                <FilterSelect
                  label="Role"
                  value={userEditForm.role}
                  onChange={(event) =>
                    setUserEditForm((current) => ({
                      ...current,
                      role: event.target.value as AppRole,
                    }))
                  }
                >
                  {roleOptions.map((role) => (
                    <option key={role} value={role}>
                      {role}
                    </option>
                  ))}
                </FilterSelect>
                <Input
                  aria-label="New password"
                  type="password"
                  placeholder="New password (leave blank to keep current)"
                  value={userEditForm.password}
                  onChange={(event) =>
                    setUserEditForm((current) => ({
                      ...current,
                      password: event.target.value,
                    }))
                  }
                  minLength={userEditForm.password ? 8 : undefined}
                />
                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="outline" onClick={() => setEditingUser(null)}>
                    Cancel
                  </Button>
                  <Button type="submit" disabled={savingUserId === editingUser.id}>
                    {savingUserId === editingUser.id ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : null}
                    Save User
                  </Button>
                </div>
              </form>
            </Card>
          </div>
        ) : null}

        {!usersLoading && !usersError && users.length > 0 ? (
          <div className="flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-textSecondary">
              Showing {usersOffset + 1}-{usersOffset + users.length} of {usersTotal}
            </p>
            <div className="flex items-center gap-2">
              <FilterSelect
                label="Rows per page"
                value={String(usersPageSize)}
                onChange={(e) => {
                  setUsersPageSize(Number(e.target.value));
                  setUsersPage(1);
                }}
                className="w-28"
              >
                {[5, 8, 10, 20, 50].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </FilterSelect>
              <Button
                variant="outline"
                className="h-9 px-3"
                onClick={() => setUsersPage((p) => Math.max(1, p - 1))}
                disabled={usersPage === 1}
              >
                <ChevronLeft size={16} />
              </Button>
              <span className="text-sm text-textSecondary">
                Page {usersPage} of {usersTotalPages}
              </span>
              <Button
                variant="outline"
                className="h-9 px-3"
                onClick={() => setUsersPage((p) => Math.min(usersTotalPages, p + 1))}
                disabled={usersPage === usersTotalPages}
              >
                <ChevronRight size={16} />
              </Button>
            </div>
          </div>
        ) : null}
      </Card>
    </>
  );
}
