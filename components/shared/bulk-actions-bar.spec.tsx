import { fireEvent, render, screen } from '@testing-library/react';

import { BulkActionsBar } from './bulk-actions-bar';

const noop = () => {};

describe('BulkActionsBar', () => {
  it('renders nothing when nothing is selected and there is no export action', () => {
    const { container } = render(
      <BulkActionsBar
        selectedCount={0}
        totalCount={5}
        allSelected={false}
        onSelectAll={noop}
        onDeselectAll={noop}
      />,
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('renders only the export action when nothing is selected', () => {
    const onExport = jest.fn();
    render(
      <BulkActionsBar
        selectedCount={0}
        totalCount={5}
        allSelected={false}
        onSelectAll={noop}
        onDeselectAll={noop}
        onExport={onExport}
      />,
    );

    expect(screen.queryByText(/selected$/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Export CSV/ }));
    expect(onExport).toHaveBeenCalledTimes(1);
  });

  it('selects all when not all are selected and deselects when they are', () => {
    const onSelectAll = jest.fn();
    const onDeselectAll = jest.fn();
    const { rerender } = render(
      <BulkActionsBar
        selectedCount={1}
        totalCount={7}
        allSelected={false}
        onSelectAll={onSelectAll}
        onDeselectAll={onDeselectAll}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Select all (7)' }));
    expect(onSelectAll).toHaveBeenCalledTimes(1);
    expect(onDeselectAll).not.toHaveBeenCalled();

    rerender(
      <BulkActionsBar
        selectedCount={7}
        totalCount={7}
        allSelected
        onSelectAll={onSelectAll}
        onDeselectAll={onDeselectAll}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Deselect all/ }));
    expect(onDeselectAll).toHaveBeenCalledTimes(1);
    expect(onSelectAll).toHaveBeenCalledTimes(1);
  });

  it('shows the selected count and clears the selection', () => {
    const onDeselectAll = jest.fn();
    render(
      <BulkActionsBar
        selectedCount={3}
        totalCount={9}
        allSelected={false}
        onSelectAll={noop}
        onDeselectAll={onDeselectAll}
      />,
    );

    expect(screen.getByText('3 selected')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Clear/ }));
    expect(onDeselectAll).toHaveBeenCalledTimes(1);
  });

  it('runs bulk delete and disables it while deleting', () => {
    const onBulkDelete = jest.fn();
    const { rerender } = render(
      <BulkActionsBar
        selectedCount={2}
        totalCount={4}
        allSelected={false}
        onSelectAll={noop}
        onDeselectAll={noop}
        onBulkDelete={onBulkDelete}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Delete selected/ }));
    expect(onBulkDelete).toHaveBeenCalledTimes(1);

    rerender(
      <BulkActionsBar
        selectedCount={2}
        totalCount={4}
        allSelected={false}
        onSelectAll={noop}
        onDeselectAll={noop}
        onBulkDelete={onBulkDelete}
        deleting
      />,
    );

    expect(screen.getByRole('button', { name: /Delete selected/ })).toBeDisabled();
  });

  it('renders children only while a selection exists', () => {
    const { rerender } = render(
      <BulkActionsBar
        selectedCount={1}
        totalCount={4}
        allSelected={false}
        onSelectAll={noop}
        onDeselectAll={noop}
      >
        <span>Assign owner</span>
      </BulkActionsBar>,
    );

    expect(screen.getByText('Assign owner')).toBeInTheDocument();

    rerender(
      <BulkActionsBar
        selectedCount={0}
        totalCount={4}
        allSelected={false}
        onSelectAll={noop}
        onDeselectAll={noop}
      >
        <span>Assign owner</span>
      </BulkActionsBar>,
    );

    expect(screen.queryByText('Assign owner')).not.toBeInTheDocument();
  });
});
