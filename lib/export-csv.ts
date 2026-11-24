/**
 * Export data rows to a downloadable CSV file.
 */
export function exportToCsv<T extends object>(
  filename: string,
  data: T[],
  columns: { key: keyof T; label: string }[],
) {
  if (data.length === 0) return;

  const header = columns.map((col) => escapeCell(col.label)).join(',');
  const rows = data.map((row) =>
    columns
      .map((col) => {
        const value = row[col.key];
        if (value == null) return '';
        return escapeCell(String(value));
      })
      .join(','),
  );

  const csv = [header, ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.download = `${filename}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function escapeCell(value: string): string {
  // Neutralize spreadsheet formula injection (CSV/DDE injection).
  const safeValue = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (
    safeValue.includes(',') ||
    safeValue.includes('"') ||
    safeValue.includes('\n') ||
    safeValue.includes('\r')
  ) {
    return `"${safeValue.replace(/"/g, '""')}"`;
  }
  return safeValue;
}
