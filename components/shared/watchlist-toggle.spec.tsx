import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WatchlistToggle } from './watchlist-toggle';

describe('WatchlistToggle', () => {
  it('offers to add the lot when not watching', () => {
    render(
      <WatchlistToggle
        lotNumber="12345678"
        platform="copart"
        isWatching={false}
        onToggle={jest.fn()}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Add lot 12345678 (copart) to watchlist' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button').querySelector('svg')).toHaveAttribute('fill', 'none');
  });

  it('offers to remove the lot when watching', () => {
    render(
      <WatchlistToggle lotNumber="12345678" platform="copart" isWatching onToggle={jest.fn()} />,
    );

    expect(
      screen.getByRole('button', { name: 'Remove lot 12345678 (copart) from watchlist' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button').querySelector('svg')).toHaveAttribute('fill', 'currentColor');
  });

  it('calls onToggle when clicked', async () => {
    const user = userEvent.setup();
    const onToggle = jest.fn();

    render(
      <WatchlistToggle lotNumber="1" platform="copart" isWatching={false} onToggle={onToggle} />,
    );

    await user.click(screen.getByRole('button'));

    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('merges a custom className', () => {
    render(
      <WatchlistToggle
        lotNumber="1"
        platform="copart"
        isWatching={false}
        onToggle={jest.fn()}
        className="custom-class"
      />,
    );

    expect(screen.getByRole('button')).toHaveClass('custom-class', 'h-9', 'w-9');
  });
});
