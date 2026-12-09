import { exportToCsv } from './export-csv';

describe('exportToCsv', () => {
  let createObjectURL: jest.Mock;
  let revokeObjectURL: jest.Mock;
  let click: jest.SpyInstance;

  beforeEach(() => {
    createObjectURL = jest.fn().mockReturnValue('blob:mock-url');
    revokeObjectURL = jest.fn();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function readExportedCsv(): Promise<string> {
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(blob);
    });
  }

  it('does nothing when there are no rows', () => {
    const createElement = jest.spyOn(document, 'createElement');

    exportToCsv('vehicles', [], [{ key: 'lot', label: 'Lot' }]);

    expect(createElement).not.toHaveBeenCalled();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it('writes a header from column labels and one line per row', async () => {
    exportToCsv(
      'vehicles',
      [
        { lot: '74029845', make: 'Toyota', price: 1200 },
        { lot: '74029846', make: 'Honda', price: 900 },
      ],
      [
        { key: 'lot', label: 'Lot' },
        { key: 'make', label: 'Make' },
        { key: 'price', label: 'Price' },
      ],
    );

    expect(await readExportedCsv()).toBe(
      'Lot,Make,Price\n74029845,Toyota,1200\n74029846,Honda,900',
    );
  });

  it('renders nullish cells as empty and quotes cells with separators or quotes', async () => {
    exportToCsv(
      'notes',
      [{ note: null, title: 'Engine, "as is"' }],
      [
        { key: 'note', label: 'Note' },
        { key: 'title', label: 'Title' },
      ],
    );

    expect(await readExportedCsv()).toBe('Note,Title\n,"Engine, ""as is"""');
  });

  it('neutralizes spreadsheet formula injection', async () => {
    exportToCsv(
      'danger',
      [{ value: '=HYPERLINK("http://evil")' }, { value: '+1-800' }, { value: '@cmd' }],
      [{ key: 'value', label: 'Value' }],
    );

    const csv = await readExportedCsv();
    expect(csv).toBe(`Value\n"'=HYPERLINK(""http://evil"")"\n'+1-800\n'@cmd`);
  });

  it('downloads with a dated filename and revokes the object URL', () => {
    exportToCsv('vehicles', [{ lot: '1' }], [{ key: 'lot', label: 'Lot' }]);

    const link = click.mock.instances[0] as HTMLAnchorElement;
    const today = new Date().toISOString().slice(0, 10);
    expect(link.download).toBe(`vehicles-${today}.csv`);
    expect(link.href).toBe('blob:mock-url');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');
  });
});
