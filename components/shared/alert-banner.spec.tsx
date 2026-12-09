import { fireEvent, render, screen } from '@testing-library/react';

import { AlertBanner } from './alert-banner';

describe('AlertBanner', () => {
  it('renders an info alert with title and description', () => {
    render(<AlertBanner title="Heads up" description="Something happened" />);

    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Heads up');
    expect(alert).toHaveTextContent('Something happened');
    expect(alert).toHaveClass('bg-blue-50');
  });

  it('applies severity-specific styling', () => {
    const { rerender } = render(<AlertBanner severity="warning" title="Careful" />);
    expect(screen.getByRole('alert')).toHaveClass('bg-amber-50');

    rerender(<AlertBanner severity="critical" title="Broken" />);
    expect(screen.getByRole('alert')).toHaveClass('bg-red-50');
  });

  it('shows a dismiss button only when a handler is provided', () => {
    const onDismiss = jest.fn();
    const { rerender } = render(<AlertBanner title="No dismiss" />);
    expect(screen.queryByRole('button', { name: 'Dismiss alert' })).not.toBeInTheDocument();

    rerender(<AlertBanner title="Dismissable" onDismiss={onDismiss} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss alert' }));

    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});
