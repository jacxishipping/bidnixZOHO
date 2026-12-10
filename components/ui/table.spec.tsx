import { render, screen } from '@testing-library/react';
import { Table } from './table';

type Row = { name: string; price: number };

const columns = [
  { header: 'Name', accessor: 'name' as const },
  {
    header: 'Price',
    accessor: 'price' as const,
    cell: (row: Row) => `$${row.price.toFixed(2)}`,
  },
];

describe('Table', () => {
  it('renders a header per column', () => {
    render(<Table<Row> data={[]} columns={columns} />);

    expect(screen.getByRole('columnheader', { name: 'Name' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'Price' })).toBeInTheDocument();
  });

  it('renders accessor values and custom cells', () => {
    render(
      <Table<Row>
        data={[
          { name: 'Alpha', price: 10 },
          { name: 'Beta', price: 25.5 },
        ]}
        columns={columns}
      />,
    );

    expect(screen.getByText('Alpha')).toBeInTheDocument();
    expect(screen.getByText('$10.00')).toBeInTheDocument();
    expect(screen.getByText('Beta')).toBeInTheDocument();
    expect(screen.getByText('$25.50')).toBeInTheDocument();
  });

  it('stringifies accessor values when no cell renderer is given', () => {
    render(<Table<Row> data={[{ name: 'Alpha', price: 10 }]} columns={columns} />);

    expect(screen.getByRole('cell', { name: 'Alpha' })).toBeInTheDocument();
  });

  it('renders only the header for empty data', () => {
    render(<Table<Row> data={[]} columns={columns} />);

    expect(screen.getAllByRole('columnheader')).toHaveLength(2);
    expect(screen.queryAllByRole('row')).toHaveLength(1);
  });
});
