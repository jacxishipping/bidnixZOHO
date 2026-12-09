import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import ProfilePage from './page';

type QueryState<T> = { data: T | null; loading: boolean; error: string | null };

type PatchState = {
  loading: boolean;
  error: string | null;
  errorInfo: { fieldErrors: Record<string, string[]> } | null;
};

type ProfileUser = {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'dealer' | 'broker' | 'customer';
  emailVerifiedAt: string | null;
  mfaEnabledAt: string | null;
  createdAt: string;
  updatedAt: string;
};

type ProfilePayload = {
  user: ProfileUser;
  dealerProfile?: { ownedDealers: Array<{ id: string; name: string }> } | null;
  brokerProfile?: { brokerCode: string; dealer: { name: string } } | null;
  customerProfile?: { customerCode: string | null; dealer: { name: string } } | null;
};

type SessionPayload = {
  id: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  lastUsedAt: string;
  ipAddress: string | null;
  userAgent: string | null;
};

const SESSION_KEY = 'bidnix:session-id';

const mockUseGet = jest.fn();
const mockUsePatch = jest.fn();
const mockExecute = jest.fn();
const mockDelete = jest.fn();
const mockPost = jest.fn();
const mockSetUser = jest.fn();
const mockLogout = jest.fn();

let profileState: QueryState<ProfilePayload>;
let sessionsState: QueryState<SessionPayload[]>;
let patchState: PatchState;

jest.mock('qrcode.react', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    QRCodeSVG: ({ value }: { value: string }) =>
      React.createElement('div', { 'data-testid': 'qr-code', 'data-value': value }),
  };
});

jest.mock('@/components/layout/app-shell', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    AppShell: ({ children }: { children: React.ReactNode }) =>
      React.createElement(React.Fragment, null, children),
  };
});

jest.mock('@/components/shared/page-skeleton', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    PageSkeleton: () => React.createElement('div', { 'data-testid': 'page-skeleton' }),
  };
});

jest.mock('@/hooks/useApi', () => ({
  useGet: (url: string) => mockUseGet(url),
  usePatch: (url: string) => mockUsePatch(url),
}));

jest.mock('@/lib/api', () => ({
  delete: (...args: unknown[]) => mockDelete(...args),
  post: (...args: unknown[]) => mockPost(...args),
  SESSION_ID_STORAGE_KEY: 'bidnix:session-id',
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: (
    selector: (state: { setUser: typeof mockSetUser; logout: typeof mockLogout }) => unknown,
  ) => selector({ setUser: mockSetUser, logout: mockLogout }),
}));

const baseUser: ProfileUser = {
  id: 'u1',
  name: 'Alice Admin',
  email: 'alice@example.com',
  role: 'admin',
  emailVerifiedAt: '2026-01-01T00:00:00.000Z',
  mfaEnabledAt: null,
  createdAt: '2025-01-01T00:00:00.000Z',
  updatedAt: '2025-06-01T00:00:00.000Z',
};

const adminProfile: ProfilePayload = { user: baseUser };

const dealerProfile: ProfilePayload = {
  user: { ...baseUser, role: 'dealer' },
  dealerProfile: {
    ownedDealers: [
      { id: 'd1', name: 'North Lot' },
      { id: 'd2', name: 'South Lot' },
    ],
  },
};

const brokerProfile: ProfilePayload = {
  user: { ...baseUser, role: 'broker', emailVerifiedAt: null },
  brokerProfile: { brokerCode: 'BRK-1', dealer: { name: 'North Lot' } },
};

const customerProfile: ProfilePayload = {
  user: { ...baseUser, role: 'customer' },
  customerProfile: { customerCode: null, dealer: { name: 'North Lot' } },
};

const currentSession: SessionPayload = {
  id: 's1',
  createdAt: '2026-01-01T10:00:00.000Z',
  expiresAt: '2026-02-01T10:00:00.000Z',
  revokedAt: null,
  lastUsedAt: '2026-01-02T10:00:00.000Z',
  ipAddress: '10.0.0.1',
  userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120.0.0.0',
};

const otherSession: SessionPayload = {
  id: 's2',
  createdAt: '2026-01-01T11:00:00.000Z',
  expiresAt: '2026-02-01T11:00:00.000Z',
  revokedAt: null,
  lastUsedAt: '2026-01-02T11:00:00.000Z',
  ipAddress: '10.0.0.2',
  userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15',
};

beforeEach(() => {
  mockUseGet.mockReset();
  mockUsePatch.mockReset();
  mockExecute.mockReset();
  mockDelete.mockReset();
  mockPost.mockReset();
  mockSetUser.mockReset();
  mockLogout.mockReset();
  localStorage.clear();

  profileState = { data: adminProfile, loading: false, error: null };
  sessionsState = { data: [], loading: false, error: null };
  patchState = { loading: false, error: null, errorInfo: null };

  mockUseGet.mockImplementation((url: string) => {
    if (url === '/profile') {
      return profileState;
    }
    if (url === '/auth/sessions') {
      return sessionsState;
    }
    return { data: null, loading: false, error: null };
  });
  mockUsePatch.mockImplementation(() => ({
    execute: mockExecute,
    loading: patchState.loading,
    error: patchState.error,
    errorInfo: patchState.errorInfo,
  }));
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('ProfilePage', () => {
  it('shows a skeleton while the profile is loading', () => {
    profileState = { data: null, loading: true, error: null };

    render(<ProfilePage />);

    expect(screen.getByTestId('page-skeleton')).toBeInTheDocument();
    expect(screen.getByText('Manage your account details.')).toBeInTheDocument();
  });

  it('shows the API fallback when the profile request fails', () => {
    profileState = { data: null, loading: false, error: 'Profile unavailable' };

    render(<ProfilePage />);

    expect(screen.getByText('Unable to load your profile')).toBeInTheDocument();
    expect(screen.getByText('Profile unavailable')).toBeInTheDocument();
  });

  it('renders account details, summary, and the admin role description', () => {
    render(<ProfilePage />);

    expect(screen.getByDisplayValue('Alice Admin')).toBeInTheDocument();
    expect(screen.getByDisplayValue('alice@example.com')).toBeInTheDocument();
    expect(
      screen.getByText('Manage your account details and security settings.'),
    ).toBeInTheDocument();
    expect(screen.getByText('admin')).toBeInTheDocument();
    expect(screen.getByText('Verified')).toBeInTheDocument();
    expect(screen.getByText('Member Since')).toBeInTheDocument();
    expect(screen.getByText('Last Updated')).toBeInTheDocument();
  });

  it('renders the pending email verification state', () => {
    profileState = { data: brokerProfile, loading: false, error: null };

    render(<ProfilePage />);

    expect(screen.getByText('Pending verification')).toBeInTheDocument();
    expect(
      screen.getByText('Manage your account details and review your assigned broker information.'),
    ).toBeInTheDocument();
  });

  it('describes dealer ownership for single and multiple dealerships', () => {
    profileState = { data: dealerProfile, loading: false, error: null };
    const { unmount } = render(<ProfilePage />);

    expect(
      screen.getByText('Manage your account and the dealerships you own.'),
    ).toBeInTheDocument();
    expect(screen.getByText('You currently own 2 dealerships.')).toBeInTheDocument();
    expect(screen.getByText('Dealership 1')).toBeInTheDocument();
    expect(screen.getByText('Dealership 2')).toBeInTheDocument();
    unmount();

    profileState = {
      data: {
        ...dealerProfile,
        dealerProfile: { ownedDealers: [{ id: 'd1', name: 'North Lot' }] },
      },
      loading: false,
      error: null,
    };
    render(<ProfilePage />);

    expect(screen.getByText('Manage your account and dealership details.')).toBeInTheDocument();
    expect(screen.getByText('You currently own 1 dealership.')).toBeInTheDocument();
  });

  it('renders the customer details with an unassigned code', () => {
    profileState = { data: customerProfile, loading: false, error: null };

    render(<ProfilePage />);

    expect(screen.getByText('Customer Details')).toBeInTheDocument();
    expect(screen.getByText('Not assigned')).toBeInTheDocument();
    expect(
      screen.getByText('Manage your account details and review your customer access information.'),
    ).toBeInTheDocument();
  });

  it('renders broker details and hides the MFA card for ineligible roles', () => {
    profileState = { data: brokerProfile, loading: false, error: null };

    render(<ProfilePage />);

    expect(screen.getByText('Broker Details')).toBeInTheDocument();
    expect(screen.getByText('BRK-1')).toBeInTheDocument();
    expect(screen.queryByText('Multi-Factor Authentication')).not.toBeInTheDocument();
  });

  it('reports no changes when saving an untouched form', () => {
    render(<ProfilePage />);

    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(screen.getByText('No changes to save.')).toBeInTheDocument();
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('blocks a password change when the confirmation differs', () => {
    render(<ProfilePage />);

    fireEvent.change(screen.getByPlaceholderText('New password'), {
      target: { value: 'new-secret' },
    });
    fireEvent.change(screen.getByPlaceholderText('Confirm new password'), {
      target: { value: 'other-secret' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(screen.getByText('New password and confirmation do not match.')).toBeInTheDocument();
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('saves name, email, and dealership changes', async () => {
    profileState = { data: dealerProfile, loading: false, error: null };
    const updatedProfile: ProfilePayload = {
      user: { ...dealerProfile.user, name: 'Alice Updated', email: 'new@example.com' },
      dealerProfile: { ownedDealers: [{ id: 'd1', name: 'North Lot Updated' }] },
    };
    mockExecute.mockResolvedValue(updatedProfile);

    render(<ProfilePage />);

    fireEvent.change(screen.getByDisplayValue('Alice Admin'), {
      target: { value: ' Alice Updated ' },
    });
    fireEvent.change(screen.getByDisplayValue('alice@example.com'), {
      target: { value: 'NEW@example.com' },
    });
    fireEvent.change(screen.getByDisplayValue('North Lot'), {
      target: { value: 'North Lot Updated' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(await screen.findByText(/Check your inbox/)).toBeInTheDocument();
    expect(mockExecute).toHaveBeenCalledWith({
      name: 'Alice Updated',
      email: 'new@example.com',
      ownedDealers: [{ id: 'd1', name: 'North Lot Updated' }],
    });
    expect(mockSetUser).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Alice Updated', email: 'new@example.com' }),
    );
  });

  it('saves a name-only change and reports success', async () => {
    mockExecute.mockResolvedValue({ user: { ...baseUser, name: 'Alice Updated' } });

    render(<ProfilePage />);

    fireEvent.change(screen.getByDisplayValue('Alice Admin'), {
      target: { value: 'Alice Updated' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(await screen.findByText('Profile updated successfully.')).toBeInTheDocument();
    expect(mockExecute).toHaveBeenCalledWith({ name: 'Alice Updated' });
  });

  it('signs the user out after a password change', async () => {
    mockExecute.mockResolvedValue(adminProfile);

    render(<ProfilePage />);

    fireEvent.change(screen.getByPlaceholderText('Current password'), {
      target: { value: 'old-secret' },
    });
    fireEvent.change(screen.getByPlaceholderText('New password'), {
      target: { value: 'new-secret' },
    });
    fireEvent.change(screen.getByPlaceholderText('Confirm new password'), {
      target: { value: 'new-secret' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(
      await screen.findByText('Password updated. Redirecting you to sign in again...'),
    ).toBeInTheDocument();
    expect(mockExecute).toHaveBeenCalledWith({
      currentPassword: 'old-secret',
      newPassword: 'new-secret',
    });
    await waitFor(() => expect(mockLogout).toHaveBeenCalled(), { timeout: 2500 });
  });

  it('shows save errors and field errors from the API', () => {
    patchState = {
      loading: false,
      error: 'Email already in use',
      errorInfo: { fieldErrors: { name: ['Too short'], email: ['Invalid email'] } },
    };

    render(<ProfilePage />);

    expect(screen.getByText('Email already in use')).toBeInTheDocument();
    expect(screen.getByText('Too short')).toBeInTheDocument();
    expect(screen.getByText('Invalid email')).toBeInTheDocument();
  });

  it('starts MFA setup and confirms a six-digit code', async () => {
    mockPost.mockImplementation((url: string) => {
      if (url === '/auth/mfa/setup') {
        return Promise.resolve({ manualKey: 'JBSWY3DPEHPK3PXP', otpauthUrl: 'otpauth://totp/x' });
      }
      if (url === '/auth/mfa/confirm') {
        return Promise.resolve({ recoveryCodes: ['CODE-ONE', 'CODE-TWO'] });
      }
      return Promise.resolve(undefined);
    });

    render(<ProfilePage />);

    fireEvent.click(screen.getByRole('button', { name: 'Set Up MFA' }));

    expect(await screen.findByText('JBSWY3DPEHPK3PXP')).toBeInTheDocument();
    expect(screen.getByTestId('qr-code')).toHaveAttribute('data-value', 'otpauth://totp/x');

    const codeInput = screen.getByPlaceholderText('6-digit authenticator code');
    const confirmButton = screen.getByRole('button', { name: 'Confirm MFA' });
    expect(confirmButton).toBeDisabled();

    fireEvent.change(codeInput, { target: { value: '123' } });
    expect(confirmButton).toBeDisabled();

    fireEvent.change(codeInput, { target: { value: '123456' } });
    expect(confirmButton).toBeEnabled();
    fireEvent.click(confirmButton);

    expect(await screen.findByText('CODE-ONE')).toBeInTheDocument();
    expect(screen.getByText('CODE-TWO')).toBeInTheDocument();
    expect(mockPost).toHaveBeenCalledWith('/auth/mfa/confirm', { code: '123456' });
    expect(screen.getByText(/^Enabled /)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Disable MFA' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'I Have Saved These Codes' }));
    expect(screen.queryByText('CODE-ONE')).not.toBeInTheDocument();
  });

  it('cancels MFA setup', async () => {
    mockPost.mockResolvedValue({ manualKey: 'KEY', otpauthUrl: 'otpauth://totp/x' });

    render(<ProfilePage />);

    fireEvent.click(screen.getByRole('button', { name: 'Set Up MFA' }));
    expect(await screen.findByText('KEY')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByText('KEY')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Set Up MFA' })).toBeInTheDocument();
  });

  it('reports MFA setup and confirmation failures', async () => {
    mockPost.mockRejectedValueOnce(new Error('MFA unavailable'));

    render(<ProfilePage />);
    fireEvent.click(screen.getByRole('button', { name: 'Set Up MFA' }));
    expect(await screen.findByText('MFA unavailable')).toBeInTheDocument();

    mockPost.mockResolvedValueOnce({ manualKey: 'KEY', otpauthUrl: 'otpauth://totp/x' });
    fireEvent.click(screen.getByRole('button', { name: 'Set Up MFA' }));
    await screen.findByText('KEY');

    mockPost.mockRejectedValueOnce(new Error('Invalid code'));
    fireEvent.change(screen.getByPlaceholderText('6-digit authenticator code'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm MFA' }));
    expect(await screen.findByText('Invalid code')).toBeInTheDocument();
  });

  it('disables MFA with the password and authenticator code', async () => {
    profileState = {
      data: { user: { ...baseUser, mfaEnabledAt: '2025-05-01T00:00:00.000Z' } },
      loading: false,
      error: null,
    };
    mockPost.mockResolvedValue(undefined);

    render(<ProfilePage />);

    const disableButton = screen.getByRole('button', { name: 'Disable MFA' });
    expect(disableButton).toBeDisabled();

    const mfaCard = screen
      .getByRole('heading', { name: 'Multi-Factor Authentication' })
      .closest('.rounded-xl') as HTMLElement;

    fireEvent.change(within(mfaCard).getByPlaceholderText('Current password'), {
      target: { value: 'secret' },
    });
    fireEvent.change(screen.getByPlaceholderText('Authenticator or recovery code'), {
      target: { value: 'abc def' },
    });
    expect(screen.getByDisplayValue('ABCDEF')).toBeInTheDocument();
    expect(disableButton).toBeEnabled();

    fireEvent.click(disableButton);

    expect(await screen.findByText('Multi-factor authentication disabled.')).toBeInTheDocument();
    expect(mockPost).toHaveBeenCalledWith('/auth/mfa/disable', {
      code: 'ABCDEF',
      password: 'secret',
    });
    expect(screen.getByRole('button', { name: 'Set Up MFA' })).toBeInTheDocument();
  });

  it('reports an MFA disable failure', async () => {
    profileState = {
      data: { user: { ...baseUser, mfaEnabledAt: '2025-05-01T00:00:00.000Z' } },
      loading: false,
      error: null,
    };
    mockPost.mockRejectedValue(new Error('Wrong password'));

    render(<ProfilePage />);

    const mfaCard = screen
      .getByRole('heading', { name: 'Multi-Factor Authentication' })
      .closest('.rounded-xl') as HTMLElement;

    fireEvent.change(within(mfaCard).getByPlaceholderText('Current password'), {
      target: { value: 'secret' },
    });
    fireEvent.change(screen.getByPlaceholderText('Authenticator or recovery code'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Disable MFA' }));

    expect(await screen.findByText('Wrong password')).toBeInTheDocument();
  });

  it('renders session loading, error, and empty states', () => {
    sessionsState = { data: null, loading: true, error: null };
    const { unmount } = render(<ProfilePage />);
    expect(screen.getByText('Loading sessions...')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign Out Everywhere' })).toBeDisabled();
    unmount();

    sessionsState = { data: null, loading: false, error: 'Sessions down' };
    const second = render(<ProfilePage />);
    expect(screen.getByText('Sessions down')).toBeInTheDocument();
    second.unmount();

    sessionsState = { data: [], loading: false, error: null };
    render(<ProfilePage />);
    expect(screen.getByText('No active sessions found.')).toBeInTheDocument();
  });

  it('labels sessions by browser, OS, device type, and IP', async () => {
    localStorage.setItem(SESSION_KEY, 's1');
    sessionsState = { data: [currentSession, otherSession], loading: false, error: null };

    render(<ProfilePage />);

    expect(await screen.findByText('Current session')).toBeInTheDocument();
    expect(screen.getByText('Safari on macOS')).toBeInTheDocument();
    expect(screen.getByText('Desktop device • IP 10.0.0.1')).toBeInTheDocument();
    expect(screen.getByText('Desktop device • IP 10.0.0.2')).toBeInTheDocument();
    expect(screen.getAllByText(/^Started /)).toHaveLength(2);
    expect(screen.getAllByText(/^Last used /)).toHaveLength(2);
    expect(screen.getAllByText(/^Expires /)).toHaveLength(2);
    expect(screen.getByText(/User agent: Mozilla\/5.0 \(Windows/)).toBeInTheDocument();
    expect(screen.getByText(/This browser can sign out all other sessions/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign Out' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Revoke' })).toBeInTheDocument();
  });

  it('handles sessions without an IP or user agent', async () => {
    sessionsState = {
      data: [{ ...otherSession, ipAddress: null, userAgent: null }],
      loading: false,
      error: null,
    };

    render(<ProfilePage />);

    const [deviceLabel] = await screen.findAllByText('Unknown device');
    const card = deviceLabel.closest('.rounded-xl') as HTMLElement;
    expect(within(card).getAllByText('Unknown device')).toHaveLength(2);
    expect(within(card).queryByText(/IP /)).not.toBeInTheDocument();
    expect(within(card).queryByText(/User agent:/)).not.toBeInTheDocument();
  });

  it('revokes another session', async () => {
    mockDelete.mockResolvedValue(undefined);
    sessionsState = { data: [otherSession], loading: false, error: null };

    render(<ProfilePage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Revoke' }));

    expect(await screen.findByText('Session revoked successfully.')).toBeInTheDocument();
    expect(mockDelete).toHaveBeenCalledWith('/auth/sessions/s2');
    expect(screen.queryByText(/Session ID: s2/)).not.toBeInTheDocument();
  });

  it('signs out the current session and redirects', async () => {
    localStorage.setItem(SESSION_KEY, 's1');
    mockDelete.mockResolvedValue(undefined);
    sessionsState = { data: [currentSession], loading: false, error: null };

    render(<ProfilePage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Sign Out' }));

    expect(
      await screen.findByText('Current session revoked. Redirecting to sign in again...'),
    ).toBeInTheDocument();
    expect(mockDelete).toHaveBeenCalledWith('/auth/sessions/s1');
    await waitFor(() => expect(mockLogout).toHaveBeenCalled(), { timeout: 2500 });
  });

  it('reports a session revoke failure', async () => {
    mockDelete.mockRejectedValue(new Error('Revoke failed'));
    sessionsState = { data: [otherSession], loading: false, error: null };

    render(<ProfilePage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Revoke' }));

    expect(await screen.findByText('Revoke failed')).toBeInTheDocument();
  });

  it('signs out everywhere and clears the session list', async () => {
    mockPost.mockResolvedValue(undefined);
    sessionsState = { data: [currentSession, otherSession], loading: false, error: null };

    render(<ProfilePage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Sign Out Everywhere' }));

    expect(
      await screen.findByText('All sessions revoked. Redirecting to sign in again...'),
    ).toBeInTheDocument();
    expect(mockPost).toHaveBeenCalledWith('/auth/logout-all', {});
    expect(screen.getByText('No active sessions found.')).toBeInTheDocument();
    await waitFor(() => expect(mockLogout).toHaveBeenCalled(), { timeout: 2500 });
  });

  it('reports a sign-out-everywhere failure', async () => {
    mockPost.mockRejectedValue(new Error('Logout failed'));
    sessionsState = { data: [otherSession], loading: false, error: null };

    render(<ProfilePage />);

    fireEvent.click(await screen.findByRole('button', { name: 'Sign Out Everywhere' }));

    expect(await screen.findByText('Logout failed')).toBeInTheDocument();
  });
});
