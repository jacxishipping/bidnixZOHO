import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import { useGet } from '@/hooks/useApi';
import { delete as deleteRequest, patch, post } from '@/lib/api';
import { useToast } from '@/components/ui/toast-provider';
import { useAuthStore } from '@/store/auth-store';
import type { AppRole, PaginatedResponse } from '@/shared/types';
import type { UserEntry } from './settings-shared';
import { UsersTab } from './users-tab';

jest.mock('@/hooks/useApi', () => ({ useGet: jest.fn() }));
jest.mock('@/lib/api', () => ({ delete: jest.fn(), patch: jest.fn(), post: jest.fn() }));
jest.mock('@/components/ui/toast-provider', () => ({ useToast: jest.fn() }));
jest.mock('@/store/auth-store', () => ({ useAuthStore: jest.fn() }));

const USERS_URL = '/users?limit=8&offset=0';

const users: UserEntry[] = [
  {
    id: 'user-1',
    name: 'Admin User',
    email: 'admin@example.com',
    role: 'admin',
    emailVerifiedAt: '2025-02-01T00:00:00.000Z',
    createdAt: '2025-01-01T00:00:00.000Z',
    activeSessionCount: 2,
    lastSessionAt: null,
  },
  {
    id: 'user-2',
    name: 'Pending Dealer',
    email: 'dealer@example.com',
    role: 'dealer',
    emailVerifiedAt: null,
    createdAt: '2025-01-05T00:00:00.000Z',
    activeSessionCount: 0,
    lastSessionAt: null,
  },
];

const showToast = jest.fn();
let usersPage: PaginatedResponse<UserEntry>;
let responseCache: Map<string, { data: unknown; loading: boolean; error: string | null }>;

function mockSignedInUser(role: AppRole = 'admin', id = 'user-1') {
  (useAuthStore as unknown as jest.Mock).mockImplementation(
    (selector: (state: { user: { id: string; role: AppRole } }) => unknown) =>
      selector({ user: { id, role } }),
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  usersPage = { data: users, total: users.length, limit: 8, offset: 0 };
  responseCache = new Map();
  mockSignedInUser();
  (useToast as jest.Mock).mockReturnValue({ showToast });
  (useGet as jest.Mock).mockImplementation((url: string) => {
    if (!responseCache.has(url)) {
      responseCache.set(url, { data: usersPage, loading: false, error: null });
    }
    return responseCache.get(url);
  });
  (post as jest.Mock).mockResolvedValue({
    ...users[1],
    id: 'user-3',
    name: 'New Person',
    email: 'new@example.com',
    role: 'broker',
  });
  (patch as jest.Mock).mockImplementation((url: string, body: Record<string, unknown>) =>
    Promise.resolve(
      url.endsWith('/verify')
        ? { ...users[1], emailVerifiedAt: '2025-03-01T00:00:00.000Z' }
        : { ...users[1], ...body },
    ),
  );
  (deleteRequest as jest.Mock).mockResolvedValue({ message: 'deleted' });
});

describe('UsersTab', () => {
  it('lists users with roles and verification state', () => {
    render(<UsersTab />);

    expect(useGet).toHaveBeenCalledWith(USERS_URL);
    expect(screen.getByText('Admin User')).toBeInTheDocument();
    expect(screen.getByText('Pending Dealer')).toBeInTheDocument();
    expect(screen.getByText('Verified')).toBeInTheDocument();
    expect(screen.getByText('Unverified')).toBeInTheDocument();
    expect(screen.getByText('Email login blocked until verified')).toBeInTheDocument();
    expect(screen.getByText('Showing 1-2 of 2')).toBeInTheDocument();
  });

  it('marks the signed-in row and hides its actions', () => {
    render(<UsersTab />);

    const [, ownRow] = screen.getAllByRole('row');
    expect(within(ownRow).getByText('You')).toBeInTheDocument();
    expect(within(ownRow).queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
    expect(within(ownRow).queryByRole('button', { name: 'Edit' })).not.toBeInTheDocument();
  });

  it('hides the create form for non-admin users', () => {
    mockSignedInUser('dealer', 'user-2');
    render(<UsersTab />);

    expect(screen.queryByText('Create User')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Create User' })).not.toBeInTheDocument();
  });

  it('filters by role and search text', () => {
    render(<UsersTab />);

    fireEvent.change(screen.getByLabelText('Filter by role'), { target: { value: 'dealer' } });
    expect(useGet).toHaveBeenCalledWith('/users?limit=8&offset=0&role=dealer');

    fireEvent.change(screen.getByPlaceholderText('Search by name or email'), {
      target: { value: '  jane ' },
    });
    expect(useGet).toHaveBeenCalledWith('/users?limit=8&offset=0&role=dealer&search=jane');
  });

  it('creates a user and prepends it to the list', async () => {
    render(<UsersTab />);

    fireEvent.change(screen.getByPlaceholderText('Full name'), { target: { value: 'New Person' } });
    fireEvent.change(screen.getByPlaceholderText('Email'), {
      target: { value: 'new@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('Password'), { target: { value: 'password1' } });
    fireEvent.change(screen.getByLabelText('Role'), { target: { value: 'broker' } });
    fireEvent.submit(screen.getByPlaceholderText('Full name').closest('form')!);

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'User created', variant: 'success' }),
      ),
    );
    expect(post).toHaveBeenCalledWith('/users', {
      name: 'New Person',
      email: 'new@example.com',
      password: 'password1',
      role: 'broker',
    });
    expect(screen.getByText('new@example.com')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Full name')).toHaveValue('');
  });

  it('reports a failed user creation', async () => {
    (post as jest.Mock).mockRejectedValue(new Error('Email already registered'));
    render(<UsersTab />);

    fireEvent.change(screen.getByPlaceholderText('Full name'), { target: { value: 'New Person' } });
    fireEvent.change(screen.getByPlaceholderText('Email'), {
      target: { value: 'new@example.com' },
    });
    fireEvent.change(screen.getByPlaceholderText('Password'), { target: { value: 'password1' } });
    fireEvent.submit(screen.getByPlaceholderText('Full name').closest('form')!);

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Create user failed',
          description: 'Email already registered',
          variant: 'error',
        }),
      ),
    );
  });

  it('verifies an unverified user in place', async () => {
    render(<UsersTab />);

    fireEvent.click(screen.getByRole('button', { name: 'Verify' }));

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Account verified', variant: 'success' }),
      ),
    );
    expect(patch).toHaveBeenCalledWith('/users/user-2/verify', {});
    expect(screen.queryByRole('button', { name: 'Verify' })).not.toBeInTheDocument();
    expect(screen.getAllByText('Verified')).toHaveLength(2);
  });

  it('edits a user and explains the verification email when the address changes', async () => {
    render(<UsersTab />);

    fireEvent.click(screen.getAllByRole('button', { name: 'Edit' })[0]);
    const editForm = screen.getByLabelText('Email').closest('form')!;
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'moved@example.com' } });
    fireEvent.click(within(editForm).getByRole('button', { name: 'Save User' }));

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'User updated',
          description: 'Profile updated. A verification email was sent to the new address.',
        }),
      ),
    );
    expect(patch).toHaveBeenCalledWith('/users/user-2', {
      name: 'Pending Dealer',
      email: 'moved@example.com',
      role: 'dealer',
      password: '',
    });
    expect(screen.queryByText('Edit User')).not.toBeInTheDocument();
    expect(screen.getByText('moved@example.com')).toBeInTheDocument();
  });

  it('deletes a user and removes the row', async () => {
    render(<UsersTab />);

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));

    await waitFor(() =>
      expect(showToast).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'User deleted', variant: 'success' }),
      ),
    );
    expect(deleteRequest).toHaveBeenCalledWith('/users/user-2');
    expect(screen.queryByText('dealer@example.com')).not.toBeInTheDocument();
    expect(screen.getByText('Showing 1-1 of 1')).toBeInTheDocument();
  });

  it('shows an empty state and an API fallback error', () => {
    usersPage = { data: [], total: 0, limit: 8, offset: 0 };
    const { rerender } = render(<UsersTab />);
    expect(screen.getByText('No users match the filters.')).toBeInTheDocument();

    responseCache.clear();
    (useGet as jest.Mock).mockReturnValue({
      data: null,
      loading: false,
      error: 'Forbidden',
    });
    rerender(<UsersTab />);
    expect(screen.getByText('Unable to load users')).toBeInTheDocument();
    expect(screen.getByText('Forbidden')).toBeInTheDocument();
  });

  it('pages through the user list', () => {
    usersPage = { data: users, total: 20, limit: 8, offset: 0 };
    render(<UsersTab />);

    const pager = screen.getByText('Page 1 of 3').parentElement!;
    fireEvent.click(within(pager).getAllByRole('button')[1]);

    expect(useGet).toHaveBeenCalledWith('/users?limit=8&offset=8');
    expect(screen.getByText('Page 2 of 3')).toBeInTheDocument();
    expect(screen.getByText('Showing 9-10 of 20')).toBeInTheDocument();
  });
});
