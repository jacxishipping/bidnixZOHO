const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const formatUsd = (amount: number) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);

export function renderBidAlertEmail(params: {
  title: string;
  body: string;
  lotNumber?: string | null;
  amount?: number | null;
  statusLabel: string;
  actionUrl?: string;
}): string {
  const safeTitle = escapeHtml(params.title);
  const safeBody = escapeHtml(params.body);
  const safeLot = params.lotNumber ? escapeHtml(params.lotNumber) : null;
  const safeStatus = escapeHtml(params.statusLabel.toUpperCase());
  const safeUrl = params.actionUrl ? escapeHtml(params.actionUrl) : null;

  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#0f1115;font-family:Arial,Helvetica,sans-serif;color:#e5e7eb;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;margin:0 auto;background:#161a22;border:1px solid #262c38;border-radius:12px;overflow:hidden;">
      <tr>
        <td style="padding:20px 24px;border-bottom:1px solid #262c38;">
          <span style="font-size:20px;font-weight:700;color:#ffffff;">JX<span style="color:#d4a017;">bidding</span></span>
          <span style="float:right;font-size:11px;font-weight:700;padding:4px 10px;border-radius:999px;background:#262c38;color:#d4a017;">${safeStatus}</span>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">
          <h2 style="margin:0 0 12px;font-size:18px;color:#ffffff;">${safeTitle}</h2>
          <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#cbd5e1;">${safeBody}</p>
          ${
            safeLot || params.amount != null
              ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="8" style="background:#0f1115;border:1px solid #262c38;border-radius:8px;margin-bottom:20px;font-size:13px;">
                  ${safeLot ? `<tr><td style="color:#94a3b8;">Copart Lot #</td><td style="text-align:right;font-weight:700;color:#ffffff;">${safeLot}</td></tr>` : ''}
                  ${params.amount != null ? `<tr><td style="color:#94a3b8;">Tracked Bid</td><td style="text-align:right;font-weight:700;color:#d4a017;">${formatUsd(params.amount)}</td></tr>` : ''}
                </table>`
              : ''
          }
          ${
            safeUrl
              ? `<a href="${safeUrl}" style="display:inline-block;padding:10px 18px;background:#d4a017;color:#0f1115;text-decoration:none;font-weight:700;font-size:13px;border-radius:8px;">Open in Bidnix</a>`
              : ''
          }
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function renderInvoiceStatementEmail(params: {
  invoiceNumber: string;
  customerName: string;
  lotNumber?: string | null;
  status: string;
  total: number;
  amountPaid: number;
  balanceDue: number;
  dueDateLabel: string;
  invoiceUrl: string;
}): string {
  return `<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#f8fafc;font-family:Arial,Helvetica,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <tr>
        <td style="padding:20px 24px;background:#0f1115;color:#ffffff;">
          <span style="font-size:20px;font-weight:700;">JX<span style="color:#d4a017;">bidding</span></span>
          <span style="float:right;font-size:12px;color:#cbd5e1;">Invoice Statement</span>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">
          <p style="margin:0 0 8px;font-size:14px;color:#475569;">Hello ${escapeHtml(params.customerName)},</p>
          <p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:#334155;">
            Here is your current statement for <strong>${escapeHtml(params.invoiceNumber)}</strong>${params.lotNumber ? ` (Lot #${escapeHtml(params.lotNumber)})` : ''}.
          </p>
          <table role="presentation" width="100%" cellspacing="0" cellpadding="10" style="border:1px solid #e2e8f0;border-radius:8px;font-size:14px;margin-bottom:20px;">
            <tr><td style="color:#64748b;border-bottom:1px solid #f1f5f9;">Status</td><td style="text-align:right;font-weight:600;border-bottom:1px solid #f1f5f9;text-transform:capitalize;">${escapeHtml(params.status.replace(/_/g, ' '))}</td></tr>
            <tr><td style="color:#64748b;border-bottom:1px solid #f1f5f9;">Invoice Total</td><td style="text-align:right;font-weight:600;border-bottom:1px solid #f1f5f9;">${formatUsd(params.total)}</td></tr>
            <tr><td style="color:#64748b;border-bottom:1px solid #f1f5f9;">Amount Paid</td><td style="text-align:right;font-weight:600;border-bottom:1px solid #f1f5f9;">${formatUsd(params.amountPaid)}</td></tr>
            <tr><td style="color:#0f172a;font-weight:700;border-bottom:1px solid #f1f5f9;">Balance Due</td><td style="text-align:right;font-weight:700;color:#b45309;border-bottom:1px solid #f1f5f9;">${formatUsd(params.balanceDue)}</td></tr>
            <tr><td style="color:#64748b;">Due Date</td><td style="text-align:right;font-weight:600;">${escapeHtml(params.dueDateLabel)}</td></tr>
          </table>
          <a href="${escapeHtml(params.invoiceUrl)}" style="display:inline-block;padding:11px 20px;background:#0f1115;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;border-radius:8px;">View / Print Invoice PDF</a>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}
