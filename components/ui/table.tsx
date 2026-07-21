import { ReactNode } from 'react';

type Column<T> = {
  header: string;
  accessor: keyof T;
  cell?: (row: T) => ReactNode;
};

type TableProps<T extends Record<string, unknown>> = {
  data: T[];
  columns: Column<T>[];
};

export function Table<T extends Record<string, unknown>>({ data, columns }: TableProps<T>) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[620px] border-separate border-spacing-0 text-left text-sm">
        <thead>
          <tr>
            {columns.map((column) => (
              <th
                key={String(column.accessor)}
                className="border-b border-border px-3 py-3 text-xs font-semibold uppercase tracking-wider text-textSecondary"
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row, index) => (
            <tr key={index} className="hover:bg-background/60">
              {columns.map((column) => (
                <td
                  key={`${index}-${String(column.accessor)}`}
                  className="border-b border-border px-3 py-3 text-textPrimary"
                >
                  {column.cell ? column.cell(row) : String(row[column.accessor])}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
