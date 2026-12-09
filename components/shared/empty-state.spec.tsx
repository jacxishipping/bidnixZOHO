import { fireEvent, render, screen } from '@testing-library/react';

import { EmptyState } from './empty-state';

describe('EmptyState', () => {
  it('renders the title and optional description', () => {
    const { rerender } = render(<EmptyState title="No vehicles" />);

    expect(screen.getByRole('heading', { name: 'No vehicles' })).toBeInTheDocument();
    expect(screen.queryByText('Add your first vehicle')).not.toBeInTheDocument();

    rerender(<EmptyState title="No vehicles" description="Add your first vehicle" />);
    expect(screen.getByText('Add your first vehicle')).toBeInTheDocument();
  });

  it('invokes the action callback', () => {
    const onClick = jest.fn();
    render(<EmptyState title="No bids" action={{ label: 'Place a bid', onClick }} />);

    fireEvent.click(screen.getByRole('button', { name: 'Place a bid' }));

    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('renders a link action when an href is given', () => {
    render(
      <EmptyState title="No auctions" action={{ label: 'Browse auctions', href: '/auctions' }} />,
    );

    expect(screen.getByRole('link', { name: 'Browse auctions' })).toHaveAttribute(
      'href',
      '/auctions',
    );
  });
});
