import { fireEvent, render, screen } from '@testing-library/react';

import { OverflowMenu } from './overflow-menu';

describe('OverflowMenu', () => {
  const items = [
    { label: 'Edit', onClick: jest.fn() },
    { label: 'Delete', onClick: jest.fn(), destructive: true },
  ];

  beforeEach(() => {
    items.forEach((item) => item.onClick.mockClear());
  });

  const openMenu = () => fireEvent.click(screen.getByRole('button', { name: 'More actions' }));

  it('keeps the menu closed until the trigger is clicked', () => {
    render(<OverflowMenu items={items} />);

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'More actions' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('opens the menu and runs an item action, then closes', () => {
    render(<OverflowMenu items={items} />);
    openMenu();

    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.getAllByRole('menuitem')).toHaveLength(2);

    fireEvent.click(screen.getByRole('menuitem', { name: 'Edit' }));

    expect(items[0].onClick).toHaveBeenCalledTimes(1);
    expect(items[1].onClick).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('closes on Escape', () => {
    render(<OverflowMenu items={items} />);
    openMenu();

    fireEvent.keyDown(document, { key: 'Escape' });

    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('closes when clicking outside but stays open for inside clicks', () => {
    render(<OverflowMenu items={items} />);
    openMenu();

    fireEvent.mouseDown(screen.getByRole('menu'));
    expect(screen.getByRole('menu')).toBeInTheDocument();

    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
