import { render, screen } from '@testing-library/react';

import { StatusBadge } from './status-badge';

const statusMap = {
  won: { label: 'Won', tone: 'success' },
  lost: { label: 'Lost', tone: 'danger' },
};

describe('StatusBadge', () => {
  it('renders an explicit label and tone', () => {
    render(<StatusBadge label="Pending" tone="warning" />);

    expect(screen.getByText('Pending')).toBeInTheDocument();
  });

  it('resolves the label from the status map', () => {
    render(<StatusBadge status="won" statusMap={statusMap} />);

    expect(screen.getByText('Won')).toHaveClass('text-emerald-700');
  });

  it('falls back to the raw status and a muted tone for unknown entries', () => {
    render(<StatusBadge status="unknown" statusMap={statusMap} />);

    expect(screen.getByText('unknown')).toHaveClass('text-gray-700');
  });
});
