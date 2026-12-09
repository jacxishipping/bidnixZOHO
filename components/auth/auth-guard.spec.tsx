import { act, render, screen, waitFor } from '@testing-library/react';

import { AuthGuard } from './auth-guard';

type AuthState = {
  user: { role?: string } | null;
  token: string | null;
  hydrated: boolean;
  sessionChecked: boolean;
  restoreSession: jest.Mock;
  skipPublicSessionRestore: jest.Mock;
};

const mockReplace = jest.fn();
const mockSetState = jest.fn();
const mockRestoreSession = jest.fn();
const mockSkipPublicSessionRestore = jest.fn();
const mockGetDefaultRouteForRole = jest.fn<string, [string?]>();
const mockHasRouteAccess = jest.fn<boolean, [string?, string?]>();

let mockPathname: string | null = '/dashboard';
let mockHasLocalSessionHint = false;
let mockAuthState: AuthState;

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
  usePathname: () => mockPathname,
}));

jest.mock('@/lib/api', () => ({
  AUTH_EXPIRED_EVENT: 'auth:expired',
}));

jest.mock('@/lib/role-access', () => ({
  getDefaultRouteForRole: (role?: string) => mockGetDefaultRouteForRole(role),
  hasRouteAccess: (role?: string, pathname?: string) => mockHasRouteAccess(role, pathname),
}));

jest.mock('@/store/auth-store', () => {
  const useAuthStore = Object.assign(() => mockAuthState, {
    setState: (patch: Record<string, unknown>) => mockSetState(patch),
  });

  return {
    useAuthStore,
    hasLocalSessionHint: () => mockHasLocalSessionHint,
  };
});

function setAuthState(overrides: Partial<AuthState> = {}) {
  mockAuthState = {
    user: { role: 'admin' },
    token: 'token',
    hydrated: true,
    sessionChecked: true,
    restoreSession: mockRestoreSession,
    skipPublicSessionRestore: mockSkipPublicSessionRestore,
    ...overrides,
  };
}

function renderGuard() {
  return render(
    <AuthGuard>
      <p>Protected content</p>
    </AuthGuard>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  mockPathname = '/dashboard';
  mockHasLocalSessionHint = false;
  mockGetDefaultRouteForRole.mockReturnValue('/dashboard');
  mockHasRouteAccess.mockReturnValue(true);
  mockRestoreSession.mockResolvedValue(undefined);
  window.history.replaceState(null, '', '/');
  setAuthState();
});

describe('AuthGuard', () => {
  it('renders children for an authenticated user with route access', () => {
    renderGuard();

    expect(screen.getByText('Protected content')).toBeInTheDocument();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('renders a blank shell and restores the session while it is unchecked', () => {
    setAuthState({ sessionChecked: false });

    const { container } = renderGuard();

    expect(screen.queryByText('Protected content')).not.toBeInTheDocument();
    expect(container.querySelector('.min-h-screen')).toBeInTheDocument();
    expect(mockRestoreSession).toHaveBeenCalledTimes(1);
  });

  it('redirects unauthenticated users to the login route', () => {
    setAuthState({ user: null, token: null });

    renderGuard();

    expect(mockReplace).toHaveBeenCalledWith('/login');
    expect(screen.queryByText('Protected content')).not.toBeInTheDocument();
  });

  it('redirects authenticated users away from the login route', () => {
    mockPathname = '/login';

    renderGuard();

    expect(mockGetDefaultRouteForRole).toHaveBeenCalledWith('admin');
    expect(mockReplace).toHaveBeenCalledWith('/dashboard');
  });

  it('redirects authenticated users without access to the current route', () => {
    mockHasRouteAccess.mockReturnValue(false);

    const { container } = renderGuard();

    expect(mockHasRouteAccess).toHaveBeenCalledWith('admin', '/dashboard');
    expect(mockReplace).toHaveBeenCalledWith('/dashboard');
    expect(container.querySelector('.min-h-screen')).toBeInTheDocument();
    expect(screen.queryByText('Protected content')).not.toBeInTheDocument();
  });

  it('skips session restore on a public route without a local hint before hydration', () => {
    mockPathname = '/vehicle-search/123';
    setAuthState({ user: null, token: null, hydrated: false, sessionChecked: false });

    renderGuard();

    expect(mockSkipPublicSessionRestore).toHaveBeenCalledTimes(1);
    expect(mockRestoreSession).not.toHaveBeenCalled();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(screen.getByText('Protected content')).toBeInTheDocument();
  });

  it('does not restore on a public route without a local hint once hydrated', () => {
    mockPathname = '/vehicle-search';
    setAuthState({ user: null, token: null, sessionChecked: false });

    renderGuard();

    expect(mockSkipPublicSessionRestore).not.toHaveBeenCalled();
    expect(mockRestoreSession).not.toHaveBeenCalled();
  });

  it('restores the session on a public route when a local session hint exists', () => {
    mockPathname = '/vehicle-search';
    mockHasLocalSessionHint = true;
    setAuthState({ sessionChecked: false });

    renderGuard();

    expect(mockSkipPublicSessionRestore).not.toHaveBeenCalled();
    expect(mockRestoreSession).toHaveBeenCalledTimes(1);
  });

  it('logs unexpected session restore failures', async () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockRestoreSession.mockRejectedValueOnce(new Error('network down'));
    setAuthState({ sessionChecked: false });

    renderGuard();

    await waitFor(() =>
      expect(consoleError).toHaveBeenCalledWith(
        'Unexpected restoreSession failure.',
        expect.any(Error),
      ),
    );

    consoleError.mockRestore();
  });

  it('clears the session and redirects to login when auth expires on a protected route', () => {
    window.history.replaceState(null, '', '/dashboard');
    renderGuard();

    act(() => {
      window.dispatchEvent(new Event('auth:expired'));
    });

    expect(mockSetState).toHaveBeenCalledWith({
      user: null,
      token: null,
      hydrated: true,
      sessionChecked: true,
    });
    expect(mockReplace).toHaveBeenCalledWith('/login');
  });

  it('does not redirect when auth expires on a public route', () => {
    window.history.replaceState(null, '', '/vehicle-search');
    renderGuard();

    act(() => {
      window.dispatchEvent(new Event('auth:expired'));
    });

    expect(mockSetState).toHaveBeenCalledTimes(1);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('removes the auth expired listener on unmount', () => {
    const { unmount } = renderGuard();

    unmount();
    act(() => {
      window.dispatchEvent(new Event('auth:expired'));
    });

    expect(mockSetState).not.toHaveBeenCalled();
  });
});
