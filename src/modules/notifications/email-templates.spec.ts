import { renderBidAlertEmail, renderInvoiceStatementEmail } from './email-templates';

describe('renderBidAlertEmail', () => {
  it('escapes user supplied fields and renders the metadata row', () => {
    const html = renderBidAlertEmail({
      title: '<b>Outbid</b>',
      body: 'Someone bid "higher" & you lost',
      lotNumber: '1234<5678>',
      amount: 1234.5,
      statusLabel: 'outbid',
      actionUrl: 'https://app.example.com/lots/1?a=1&b=2',
    });

    expect(html).toContain('&lt;b&gt;Outbid&lt;/b&gt;');
    expect(html).toContain('Someone bid &quot;higher&quot; &amp; you lost');
    expect(html).toContain('Copart Lot #');
    expect(html).toContain('1234&lt;5678&gt;');
    expect(html).toContain('Tracked Bid');
    expect(html).toContain('$1,234.50');
    expect(html).toContain('OUTBID');
    expect(html).toContain('href="https://app.example.com/lots/1?a=1&amp;b=2"');
    expect(html).toContain('Open in Bidnix');
    expect(html).not.toContain('<b>Outbid</b>');
  });

  it('keeps a zero amount but omits the table when nothing is tracked', () => {
    const withZero = renderBidAlertEmail({
      title: 'Bid placed',
      body: 'Your bid was accepted',
      amount: 0,
      statusLabel: 'leading',
    });

    expect(withZero).toContain('Tracked Bid');
    expect(withZero).toContain('$0.00');
    expect(withZero).not.toContain('Copart Lot #');
    expect(withZero).not.toContain('Open in Bidnix');

    const empty = renderBidAlertEmail({
      title: 'Bid placed',
      body: 'Your bid was accepted',
      statusLabel: 'leading',
    });

    expect(empty).not.toContain('Copart Lot #');
    expect(empty).not.toContain('Tracked Bid');
  });
});

describe('renderInvoiceStatementEmail', () => {
  it('escapes fields, humanizes the status and formats money', () => {
    const html = renderInvoiceStatementEmail({
      invoiceNumber: 'INV-<001>',
      customerName: 'Jane & Co',
      lotNumber: '9876',
      status: 'partially_paid',
      total: 2500,
      amountPaid: 500.25,
      balanceDue: 1999.75,
      dueDateLabel: 'Due <today>',
      invoiceUrl: 'https://app.example.com/invoices/1?a=1&b=2',
    });

    expect(html).toContain('Jane &amp; Co');
    expect(html).toContain('INV-&lt;001&gt;');
    expect(html).toContain('(Lot #9876)');
    expect(html).toContain('partially paid');
    expect(html).not.toContain('partially_paid');
    expect(html).toContain('$2,500.00');
    expect(html).toContain('$500.25');
    expect(html).toContain('$1,999.75');
    expect(html).toContain('Due &lt;today&gt;');
    expect(html).toContain('href="https://app.example.com/invoices/1?a=1&amp;b=2"');
  });

  it('omits the lot reference when there is no lot number', () => {
    const html = renderInvoiceStatementEmail({
      invoiceNumber: 'INV-1',
      customerName: 'Customer',
      status: 'paid',
      total: 10,
      amountPaid: 10,
      balanceDue: 0,
      dueDateLabel: 'Paid',
      invoiceUrl: 'https://app.example.com/invoices/1',
    });

    expect(html).not.toContain('Lot #');
    expect(html).toContain('$0.00');
  });
});
