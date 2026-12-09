import { fireEvent, render, screen } from '@testing-library/react';

import { SegmentedTabs } from './segmented-tabs';

const tabs = [
  { id: 'overview', label: 'Overview' },
  { id: 'bids', label: 'Bids', count: 4 },
  { id: 'invoices', label: 'Invoices' },
];

const mockOnChange = jest.fn();

function renderTabs(value = 'overview') {
  return render(
    <SegmentedTabs
      tabs={tabs}
      value={value}
      onChange={mockOnChange}
      ariaLabel="Vehicle sections"
    />,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
});

describe('SegmentedTabs', () => {
  it('renders a labelled tablist with every tab and its count', () => {
    renderTabs();

    expect(screen.getByRole('tablist', { name: 'Vehicle sections' })).toBeInTheDocument();
    expect(screen.getAllByRole('tab')).toHaveLength(3);
    expect(screen.getByRole('tab', { name: 'Bids 4' })).toBeInTheDocument();
  });

  it('marks only the active tab as selected and focusable', () => {
    renderTabs('bids');

    expect(screen.getByRole('tab', { name: 'Bids 4' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Bids 4' })).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('tabindex', '-1');
  });

  it('selects a tab on click', () => {
    renderTabs();

    fireEvent.click(screen.getByRole('tab', { name: 'Invoices' }));

    expect(mockOnChange).toHaveBeenCalledWith('invoices');
  });

  it('moves right with ArrowRight and wraps to the first tab', () => {
    renderTabs('invoices');

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Invoices' }), { key: 'ArrowRight' });

    expect(mockOnChange).toHaveBeenCalledWith('overview');
    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveFocus();
  });

  it('moves left with ArrowLeft and wraps to the last tab', () => {
    renderTabs();

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Overview' }), { key: 'ArrowLeft' });

    expect(mockOnChange).toHaveBeenCalledWith('invoices');
    expect(screen.getByRole('tab', { name: 'Invoices' })).toHaveFocus();
  });

  it('treats ArrowDown and ArrowUp like ArrowRight and ArrowLeft', () => {
    renderTabs();

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Overview' }), { key: 'ArrowDown' });
    expect(mockOnChange).toHaveBeenLastCalledWith('bids');

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Bids 4' }), { key: 'ArrowUp' });
    expect(mockOnChange).toHaveBeenLastCalledWith('overview');
  });

  it('jumps to the first and last tab with Home and End', () => {
    renderTabs('bids');

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Bids 4' }), { key: 'Home' });
    expect(mockOnChange).toHaveBeenLastCalledWith('overview');

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Bids 4' }), { key: 'End' });
    expect(mockOnChange).toHaveBeenLastCalledWith('invoices');
  });

  it('ignores unrelated keys', () => {
    renderTabs();

    fireEvent.keyDown(screen.getByRole('tab', { name: 'Overview' }), { key: 'Enter' });
    fireEvent.keyDown(screen.getByRole('tab', { name: 'Overview' }), { key: 'a' });

    expect(mockOnChange).not.toHaveBeenCalled();
  });
});
