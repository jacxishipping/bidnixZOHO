import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import LoginPage from './page';
import { ApiError } from '@/lib/api';

const mockReplace = jest.fn();
const mockLogin = jest.fn();
const mockPost = jest.fn();
const mockGetApiBaseUrl = jest.fn();
const mockDefaultRoute = jest.fn((role?: string) =>
  role === 'broker' ? '/broker-dashboard' : '/dashboard',
);

let mockUser: { role: string } | undefined;

jest.mock('next/navigation', () => ({
  useRouter: () => ({ replace: mockReplace }),
}));

jest.mock('@/lib/api', () => {
  const actual = jest.requireActual<typeof import('@/lib/api')>('@/lib/api');

  return {
    ApiError: actual.ApiError,
    getApiBaseUrl: () => mockGetApiBaseUrl(),
    post: (...args: unknown[]) => mockPost(...args),
  };
});

jest.mock('@/lib/role-access', () => ({
  getDefaultRouteForRole: (role?: string) => mockDefaultRoute(role),
}));

jest.mock('@/store/auth-store', () => ({
  useAuthStore: Object.assign(
    (selector: (state: { login: typeof mockLogin }) => unknown) => selector({ login: mockLogin }),
    { getState: () => ({ user: mockUser }) },
  ),
}));

beforeEach(() => {
  mockUser = undefined;
  mockReplace.mockReset();
  mockLogin.mockReset();
  mockLogin.mockResolvedValue(undefined);
  mockPost.mockReset();
  mockGetApiBaseUrl.mockReset();
  mockGetApiBaseUrl.mockReturnValue('http://api.test');
  mockDefaultRoute.mockClear();
});

const fillAccount = (email = 'alice@example.com', password = 'secret') => {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: password } });
};

const submitAccount = (email?: string, password?: string) => {
  fillAccount(email, password);
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
};

describe('LoginPage', () => {
  it('renders the account form by default', async () => {
    render(<LoginPage />);

    expect(screen.getByRole('heading', { name: 'Sign in to Bidnix' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Email Login' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByLabelText('Email')).toBeInTheDocument();
    expect(screen.getByLabelText('Password')).toBeInTheDocument();
    expect(screen.getByLabelText('Authenticator or recovery code')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the public vehicle search' })).toHaveAttribute(
      'href',
      '/vehicle-search',
    );
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
      'href',
      '/reset-password',
    );

    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: 'alice@example.com' },
    });
    expect(screen.getByRole('link', { name: 'Forgot password?' })).toHaveAttribute(
      'href',
      '/reset-password?email=alice%40example.com',
    );

    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in' })).toBeEnabled());
  });

  it('switches to the broker code form and clears errors', () => {
    render(<LoginPage />);

    fireEvent.click(screen.getByRole('tab', { name: 'Broker Code' }));
    expect(screen.getByLabelText('Broker 8-digit code')).toBeInTheDocument();
    expect(screen.queryByLabelText('Email')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Sign in with code' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Broker 8-digit code'), {
      target: { value: '1234' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with code' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid 8-digit broker code.');

    fireEvent.click(screen.getByRole('tab', { name: 'Email Login' }));
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('signs in with an 8-digit broker code', async () => {
    mockUser = { role: 'broker' };
    render(<LoginPage />);

    fireEvent.click(screen.getByRole('tab', { name: 'Broker Code' }));
    fireEvent.change(screen.getByLabelText('Broker 8-digit code'), {
      target: { value: '12ab34-5678' },
    });
    expect(screen.getByLabelText('Broker 8-digit code')).toHaveValue('12345678');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with code' }));

    await waitFor(() => expect(mockLogin).toHaveBeenCalledWith({ brokerCode: '12345678' }));
    expect(mockReplace).toHaveBeenCalledWith('/broker-dashboard');
    expect(mockDefaultRoute).toHaveBeenCalledWith('broker');
  });

  it('signs in with a trimmed email, password and normalized MFA code', async () => {
    render(<LoginPage />);

    fillAccount('  Alice@Example.com  ', 'secret');
    fireEvent.change(screen.getByLabelText('Authenticator or recovery code'), {
      target: { value: ' ab cd ' },
    });
    expect(screen.getByLabelText('Authenticator or recovery code')).toHaveValue('ABCD');
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() =>
      expect(mockLogin).toHaveBeenCalledWith({
        email: 'Alice@Example.com',
        password: 'secret',
        mfaCode: 'ABCD',
      }),
    );
    expect(screen.getByLabelText('Email')).toHaveValue('Alice@Example.com');
    expect(mockReplace).toHaveBeenCalledWith('/dashboard');
  });

  it('omits the MFA code when it is blank', async () => {
    render(<LoginPage />);

    submitAccount('alice@example.com', 'secret');

    await waitFor(() =>
      expect(mockLogin).toHaveBeenCalledWith({
        email: 'alice@example.com',
        password: 'secret',
      }),
    );
  });

  it('requires an email before signing in', () => {
    render(<LoginPage />);

    fireEvent.submit(screen.getByRole('tabpanel'));

    expect(screen.getByRole('alert')).toHaveTextContent('Enter a valid email address.');
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('blocks sign-in when the API base URL is missing', () => {
    mockGetApiBaseUrl.mockReturnValue(null);
    render(<LoginPage />);

    fillAccount();
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled();
    fireEvent.submit(screen.getByRole('tabpanel'));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'The sign-in service is not available right now. Please try again shortly.',
    );
    expect(mockLogin).not.toHaveBeenCalled();
  });

  it('warns about passwords with edge whitespace', () => {
    render(<LoginPage />);

    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: ' secret ' },
    });
    expect(
      screen.getByText('Your password includes leading or trailing spaces.'),
    ).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Password'), {
      target: { value: 'secret' },
    });
    expect(
      screen.queryByText('Your password includes leading or trailing spaces.'),
    ).not.toBeInTheDocument();
  });

  it('shows the signing-in state while the request is pending', () => {
    mockLogin.mockReturnValue(new Promise(() => {}));
    render(<LoginPage />);

    submitAccount();

    expect(screen.getByRole('button', { name: 'Signing in…' })).toBeDisabled();
  });

  const accountFailures: Array<[unknown, string]> = [
    [new ApiError('Invalid credentials', 401), 'Invalid email or password.'],
    [
      new ApiError('This account needs the 8-digit broker code', 401),
      'This account must sign in with an 8-digit access code.',
    ],
    [
      new ApiError('Verify your email before signing in', 403),
      'Verify your email before signing in.',
    ],
    [
      new ApiError('Too many requests', 429),
      'Too many sign-in attempts. Wait a minute and try again.',
    ],
    [
      new ApiError('Internal error', 500),
      'The sign-in service is temporarily unavailable. Try again in a moment.',
    ],
    [new ApiError('Bad request', 400), 'Bad request'],
    [
      new Error('Failed to fetch'),
      'Unable to reach the sign-in service. Please check your connection and try again.',
    ],
    [
      new Error('Missing NEXT_PUBLIC_API_URL'),
      'The sign-in service is not available right now. Please try again shortly.',
    ],
    [new Error('Something odd'), 'Something odd'],
    [null, 'Unable to sign in right now. Please try again.'],
  ];

  it.each(accountFailures)('maps account sign-in failure %#', async (failure, expected) => {
    mockLogin.mockRejectedValue(failure);
    render(<LoginPage />);

    submitAccount();

    expect(await screen.findByRole('alert')).toHaveTextContent(expected);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('maps a broker sign-in failure', async () => {
    mockLogin.mockRejectedValue(new ApiError('Invalid code', 401));
    render(<LoginPage />);

    fireEvent.click(screen.getByRole('tab', { name: 'Broker Code' }));
    fireEvent.change(screen.getByLabelText('Broker 8-digit code'), {
      target: { value: '12345678' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in with code' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Invalid access code. Check the 8-digit code and try again.',
    );
  });

  it('resends the verification email for unverified accounts', async () => {
    mockLogin.mockRejectedValue(new ApiError('Verify your email before signing in', 403));
    mockPost.mockResolvedValue({ message: 'Verification email sent.' });
    render(<LoginPage />);

    submitAccount('  Alice@Example.com  ');
    const resend = await screen.findByRole('button', {
      name: 'Resend verification email',
    });

    fireEvent.click(resend);

    await waitFor(() =>
      expect(mockPost).toHaveBeenCalledWith('/auth/resend-verification', {
        email: 'alice@example.com',
      }),
    );
    expect(await screen.findByText('Verification email sent.')).toBeInTheDocument();
  });

  it('reports a failed verification resend', async () => {
    mockLogin.mockRejectedValue(new ApiError('Verify your email before signing in', 403));
    mockPost.mockRejectedValue(new ApiError('Too many requests', 429));
    render(<LoginPage />);

    submitAccount();
    fireEvent.click(await screen.findByRole('button', { name: 'Resend verification email' }));

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Too many sign-in attempts. Wait a minute and try again.',
      ),
    );
  });
});
