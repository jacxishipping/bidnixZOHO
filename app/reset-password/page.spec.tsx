import { fireEvent, render, screen } from '@testing-library/react';

import ResetPasswordPage from './page';
import { ApiError } from '@/lib/api';

const mockPost = jest.fn();
const mockGetApiBaseUrl = jest.fn();

let mockSearchParams: URLSearchParams;

jest.mock('next/navigation', () => ({
  useSearchParams: () => mockSearchParams,
}));

jest.mock('@/lib/api', () => {
  const actual = jest.requireActual<typeof import('@/lib/api')>('@/lib/api');

  return {
    ...actual,
    getApiBaseUrl: () => mockGetApiBaseUrl(),
    post: (...args: unknown[]) => mockPost(...args),
  };
});

const apiBaseUrl = 'http://localhost:4000';

const submitForm = (name: string) => {
  const button = screen.getByRole('button', { name });
  const form = button.closest('form');
  if (!form) throw new Error('Missing form');
  fireEvent.submit(form);
};

beforeEach(() => {
  mockPost.mockReset();
  mockGetApiBaseUrl.mockReset();
  mockGetApiBaseUrl.mockReturnValue(apiBaseUrl);
  mockSearchParams = new URLSearchParams();
});

describe('ResetPasswordPage', () => {
  it('requests reset instructions for the account email', async () => {
    mockSearchParams = new URLSearchParams('email=Prefilled%40Example.com');
    mockPost.mockResolvedValue({ message: 'Instructions sent if the account exists.' });
    render(<ResetPasswordPage />);

    expect(screen.getByRole('heading', { name: 'Reset your password' })).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveValue('Prefilled@Example.com');
    expect(screen.getByText(`Backend target: ${apiBaseUrl}`)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Email'), {
      target: { value: '  User@Example.com ' },
    });
    submitForm('Send reset instructions');

    expect(mockPost).toHaveBeenCalledWith('/auth/forgot-password', {
      email: 'user@example.com',
    });
    expect(await screen.findByText('Instructions sent if the account exists.')).toBeInTheDocument();
  });

  it('requires an email before requesting instructions', () => {
    render(<ResetPasswordPage />);

    submitForm('Send reset instructions');

    expect(mockPost).not.toHaveBeenCalled();
    expect(
      screen.getByText('Enter the email address on the account you want to recover.'),
    ).toBeInTheDocument();
  });

  it.each([
    [
      new ApiError('Too many requests', 429),
      'Too many password reset attempts. Wait a minute and try again.',
    ],
    [
      new ApiError('Bad gateway', 500),
      'The password reset service is temporarily unavailable. Try again shortly.',
    ],
    [new ApiError('Account not found', 404), 'Account not found'],
    [
      new Error('Missing NEXT_PUBLIC_API_URL: set it before running the app'),
      'The frontend API URL is not configured. Set NEXT_PUBLIC_API_URL and reload the app.',
    ],
    [
      new Error('Failed to fetch'),
      `Unable to reach the backend at ${apiBaseUrl}. Confirm the backend is running and the API URL is correct.`,
    ],
    ['boom', 'Unable to send reset instructions right now.'],
  ])('maps request errors (%s)', async (error, expected) => {
    mockPost.mockRejectedValue(error);
    render(<ResetPasswordPage />);

    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'user@example.com' } });
    submitForm('Send reset instructions');

    expect(await screen.findByText(expected)).toBeInTheDocument();
  });

  it('resets the password with a token', async () => {
    mockSearchParams = new URLSearchParams('token=tok-1');
    mockPost.mockResolvedValue({ message: 'Password updated.' });
    render(<ResetPasswordPage />);

    expect(screen.getByRole('heading', { name: 'Choose a new password' })).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'new-secret' } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), {
      target: { value: 'new-secret' },
    });
    submitForm('Update password');

    expect(mockPost).toHaveBeenCalledWith('/auth/reset-password', {
      token: 'tok-1',
      newPassword: 'new-secret',
    });
    expect(await screen.findByText('Password updated.')).toBeInTheDocument();
    expect(screen.getByLabelText('New password')).toHaveValue('');
    expect(screen.getByLabelText('Confirm new password')).toHaveValue('');
  });

  it('validates the new password', () => {
    mockSearchParams = new URLSearchParams('token=tok-1');
    render(<ResetPasswordPage />);

    fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'short' } });
    submitForm('Update password');

    expect(mockPost).not.toHaveBeenCalled();
    expect(screen.getByText('Use a password with at least 8 characters.')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('New password'), {
      target: { value: 'long-enough' },
    });
    fireEvent.change(screen.getByLabelText('Confirm new password'), {
      target: { value: 'different' },
    });
    submitForm('Update password');

    expect(mockPost).not.toHaveBeenCalled();
    expect(screen.getByText('New password and confirmation do not match.')).toBeInTheDocument();
  });

  it('reports an expired reset link', async () => {
    mockSearchParams = new URLSearchParams('token=tok-1');
    mockPost.mockRejectedValue(new ApiError('Bad token', 400));
    render(<ResetPasswordPage />);

    fireEvent.change(screen.getByLabelText('New password'), {
      target: { value: 'new-secret' },
    });
    fireEvent.change(screen.getByLabelText('Confirm new password'), {
      target: { value: 'new-secret' },
    });
    submitForm('Update password');

    expect(
      await screen.findByText(
        'This password reset link is invalid or has expired. Request a new link.',
      ),
    ).toBeInTheDocument();
  });

  it('disables submission until the API URL is known', () => {
    mockGetApiBaseUrl.mockReturnValue(null);
    render(<ResetPasswordPage />);

    expect(screen.getByText('Backend target: Not configured')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send reset instructions' })).toBeDisabled();
  });

  it('links back to sign in', () => {
    render(<ResetPasswordPage />);

    expect(screen.getByRole('link', { name: 'sign in' })).toHaveAttribute('href', '/login');
  });
});
