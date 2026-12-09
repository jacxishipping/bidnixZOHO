import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { getDefaultRouteForRole } from '@/lib/role-access';

import { AppShell } from './app-shell';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockShowToast = jest.fn();
const mockPost = jest.fn();
const mockSetUser = jest.fn();
let mockUser: Record<string, unknown> | undefined;

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
}));

jest.mock('@/lib/api', () => ({
  post: (...args: unknown[]) => mockPost(...args),
  SESSION_ID_STORAGE_KEY: 'sessionId',
}));

jest.mock('@/components/ui/toast-provider', () => ({
  useToast: () => ({ showToast: mockShowToast }),
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (selector: (state: Record<string, unknown>) => unknown) =>
    selector({ user: mockUser, setUser: mockSetUser }),
}));

jest.mock('@/components/layout/sidebar', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    Sidebar: ({ mobileOpen, onMobileClose }: { mobileOpen: boolean; onMobileClose: () => void }) =>
      React.createElement(
        'div',
        { 'data-testid': 'sidebar' },
        `mobile:${String(mobileOpen)}`,
        React.createElement('button', { type: 'button', onClick: onMobileClose }, 'close sidebar'),
      ),
  };
});

jest.mock('@/components/layout/top-header', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    TopHeader: ({ onMenuClick }: { onMenuClick: () => void }) =>
      React.createElement('button', { type: 'button', onClick: onMenuClick }, 'toggle menu'),
  };
});

function renderShell(children: React.ReactNode = <p>Workspace content</p>) {
  return render(<AppShell>{children}</AppShell>);
}

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  mockUser = { id: 'user-1', email: 'admin@example.com', role: 'admin' };
  jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
    callback(0);
    return 0;
  });
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('AppShell', () => {
  it('renders its children without an impersonation banner for a normal session', () => {
    renderShell();

    expect(screen.getByText('Workspace content')).toBeInTheDocument();
    expect(screen.queryByText('Support impersonation active')).not.toBeInTheDocument();
  });

  it('opens and closes the mobile sidebar from the header and the sidebar itself', () => {
    renderShell();
    expect(screen.getByTestId('sidebar')).toHaveTextContent('mobile:false');

    fireEvent.click(screen.getByRole('button', { name: 'toggle menu' }));
    expect(screen.getByTestId('sidebar')).toHaveTextContent('mobile:true');

    fireEvent.click(screen.getByRole('button', { name: 'toggle menu' }));
    expect(screen.getByTestId('sidebar')).toHaveTextContent('mobile:false');

    fireEvent.click(screen.getByRole('button', { name: 'toggle menu' }));
    fireEvent.click(screen.getByRole('button', { name: 'close sidebar' }));
    expect(screen.getByTestId('sidebar')).toHaveTextContent('mobile:false');
  });

  it('describes the impersonation session and returns to the admin session', async () => {
    mockUser = {
      id: 'user-2',
      email: 'dealer@example.com',
      role: 'dealer',
      impersonatedBy: { email: 'support@example.com' },
      supportReason: 'Ticket 42',
    };
    mockPost.mockResolvedValue({ user: { role: 'dealer' }, session: { id: 'session-9' } });
    const setItem = jest.spyOn(Storage.prototype, 'setItem');

    renderShell();

    expect(screen.getByText('Support impersonation active')).toBeInTheDocument();
    expect(screen.getByText('dealer@example.com')).toBeInTheDocument();
    expect(screen.getByText('support@example.com')).toBeInTheDocument();
    expect(screen.getByText('Reason: Ticket 42')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Return to admin/ }));

    await waitFor(() => expect(mockSetUser).toHaveBeenCalledWith({ role: 'dealer' }));
    expect(mockPost).toHaveBeenCalledWith('/auth/stop-impersonation', {});
    expect(setItem).toHaveBeenCalledWith('sessionId', 'session-9');
    expect(mockShowToast).toHaveBeenCalledWith({
      title: 'Returned to admin session',
      description: 'Support impersonation ended for dealer@example.com.',
      variant: 'success',
    });
    expect(mockReplace).toHaveBeenCalledWith(getDefaultRouteForRole('dealer'));
  });

  it('disables the return button while the impersonation is being stopped', async () => {
    mockUser = { email: 'dealer@example.com', role: 'dealer', impersonatedBy: { email: 'a@b.c' } };
    let resolvePost: (value: unknown) => void = () => {};
    mockPost.mockReturnValue(
      new Promise((resolve) => {
        resolvePost = resolve;
      }),
    );

    renderShell();
    fireEvent.click(screen.getByRole('button', { name: /Return to admin/ }));

    const pendingButton = screen.getByRole('button', { name: /Restoring admin/ });
    expect(pendingButton).toBeDisabled();

    resolvePost({ user: { role: 'dealer' }, session: { id: 'session-10' } });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /Return to admin/ })).toBeEnabled(),
    );
  });

  it('reports the failure message when stopping impersonation fails', async () => {
    mockUser = { email: 'dealer@example.com', role: 'dealer', impersonatedBy: { email: 'a@b.c' } };
    mockPost.mockRejectedValue(new Error('Session expired'));

    renderShell();
    fireEvent.click(screen.getByRole('button', { name: /Return to admin/ }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Unable to stop impersonation',
        description: 'Session expired',
        variant: 'error',
      }),
    );
    expect(mockSetUser).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /Return to admin/ })).toBeEnabled();
  });

  it('falls back to a generic message for non-error failures', async () => {
    mockUser = { email: 'dealer@example.com', role: 'dealer', impersonatedBy: { email: 'a@b.c' } };
    mockPost.mockRejectedValue('boom');

    renderShell();
    fireEvent.click(screen.getByRole('button', { name: /Return to admin/ }));

    await waitFor(() =>
      expect(mockShowToast).toHaveBeenCalledWith({
        title: 'Unable to stop impersonation',
        description: 'Support session could not be ended.',
        variant: 'error',
      }),
    );
  });

  it('toggles the keyboard shortcut help with "?"', () => {
    renderShell();

    fireEvent.keyDown(window, { key: '?' });
    expect(screen.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeInTheDocument();

    fireEvent.keyDown(window, { key: '?' });
    expect(screen.queryByRole('dialog', { name: 'Keyboard shortcuts' })).not.toBeInTheDocument();
  });

  it('navigates with the role shortcuts', () => {
    renderShell();

    fireEvent.keyDown(window, { key: 'g' });
    fireEvent.keyDown(window, { key: 'd' });
    expect(mockPush).toHaveBeenCalledWith('/dealers');

    fireEvent.keyDown(window, { key: 'g' });
    fireEvent.keyDown(window, { key: 'b' });
    expect(mockPush).toHaveBeenCalledWith('/bids');
  });

  it('limits the role shortcuts to the routes the role can reach', () => {
    mockUser = { email: 'customer@example.com', role: 'customer' };
    renderShell();

    fireEvent.keyDown(window, { key: '?' });

    expect(screen.queryByText('Go to Dealers')).not.toBeInTheDocument();
    expect(screen.queryByText('Go to Bids')).not.toBeInTheDocument();
    expect(screen.getByText('Go to Notifications')).toBeInTheDocument();

    fireEvent.keyDown(window, { key: 'g' });
    fireEvent.keyDown(window, { key: 'd' });
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('focuses the global search with "/"', () => {
    render(
      <AppShell>
        <input id="global-search" aria-label="Global search" />
      </AppShell>,
    );
    const input = screen.getByLabelText('Global search');

    fireEvent.keyDown(window, { key: '/' });

    expect(input).toHaveFocus();
  });
});
