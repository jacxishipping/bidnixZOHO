import { act, render, screen } from '@testing-library/react';
import { useEffect } from 'react';

import { ToastProvider, useToast } from './toast-provider';

let toastApi: ReturnType<typeof useToast>;

function Harness() {
  const api = useToast();
  useEffect(() => {
    toastApi = api;
  }, [api]);
  return null;
}

function renderProvider() {
  return render(
    <ToastProvider>
      <Harness />
    </ToastProvider>,
  );
}

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

describe('ToastProvider', () => {
  it('requires a provider', () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => render(<Harness />)).toThrow('useToast must be used within ToastProvider');

    consoleError.mockRestore();
  });

  it('shows a toast with its description and auto-dismisses it after four seconds', () => {
    renderProvider();

    act(() => {
      toastApi.showToast({ title: 'Vehicle saved', description: 'Lot 123', variant: 'success' });
    });

    expect(screen.getByText('Vehicle saved')).toBeInTheDocument();
    expect(screen.getByText('Lot 123')).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(3999);
    });
    expect(screen.getByText('Vehicle saved')).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.queryByText('Vehicle saved')).not.toBeInTheDocument();
  });

  it('keeps pending toasts until they are finished', () => {
    renderProvider();
    let finish: () => void = () => {};

    act(() => {
      finish = toastApi.showPendingToast('Publishing bid', 'Sending to Copart');
    });

    act(() => {
      jest.advanceTimersByTime(60_000);
    });
    expect(screen.getByText('Publishing bid')).toBeInTheDocument();

    act(() => {
      finish();
    });
    expect(screen.queryByText('Publishing bid')).not.toBeInTheDocument();
  });

  it('dismisses a specific toast by id, leaving the others', () => {
    renderProvider();
    let firstId = '';
    let secondId = '';

    act(() => {
      firstId = toastApi.showToast({ title: 'First', variant: 'info' });
      secondId = toastApi.showToast({ title: 'Second', variant: 'error' });
    });
    expect(firstId).not.toEqual(secondId);

    act(() => {
      toastApi.dismissToast(firstId);
    });
    expect(screen.queryByText('First')).not.toBeInTheDocument();
    expect(screen.getByText('Second')).toBeInTheDocument();

    act(() => {
      toastApi.dismissToast(secondId);
    });
    expect(screen.queryByText('Second')).not.toBeInTheDocument();
  });

  it('removes a toast from its dismiss button', () => {
    renderProvider();

    act(() => {
      toastApi.showToast({ title: 'Saved', variant: 'success' });
      toastApi.showToast({ title: 'Saved again', variant: 'success' });
    });

    const [dismissFirst] = screen.getAllByRole('button', { name: 'Dismiss notification' });
    act(() => {
      dismissFirst.click();
    });

    expect(screen.getAllByText(/^Saved/)).toHaveLength(1);
    expect(screen.queryByText('Saved')).not.toBeInTheDocument();
    expect(screen.getByText('Saved again')).toBeInTheDocument();
  });

  it('runs the undo action and closes the toast', () => {
    renderProvider();
    const onUndo = jest.fn();

    act(() => {
      toastApi.undoToast({ title: 'Bid cancelled', onUndo });
    });

    act(() => {
      screen.getByRole('button', { name: 'Undo action' }).click();
    });

    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Bid cancelled')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Undo action' })).not.toBeInTheDocument();
  });

  it('auto-dismisses undo toasts after the requested duration', () => {
    renderProvider();

    act(() => {
      toastApi.undoToast({ title: 'Deleted', onUndo: jest.fn(), duration: 10_000 });
    });
    expect(screen.getByText('Deleted')).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(9_999);
    });
    expect(screen.getByText('Deleted')).toBeInTheDocument();

    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(screen.queryByText('Deleted')).not.toBeInTheDocument();
  });
});
