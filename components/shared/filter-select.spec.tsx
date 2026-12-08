import { render, screen } from '@testing-library/react';

import { FilterSelect } from './filter-select';

describe('FilterSelect', () => {
  it('labels the select for assistive technology', () => {
    render(
      <FilterSelect label="Status" defaultValue="all">
        <option value="all">All</option>
        <option value="open">Open</option>
      </FilterSelect>,
    );

    const select = screen.getByRole('combobox', { name: 'Status' });

    expect(select).toHaveValue('all');
    expect(screen.getByRole('option', { name: 'Open' })).toBeInTheDocument();
  });
});
