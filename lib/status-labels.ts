export type StatusEntry = { label: string; tone: string };

export const BID_STATUS_LABELS: Record<string, StatusEntry> = {
  pending: { label: 'Pending', tone: 'warning' },
  submitted: { label: 'Submitted', tone: 'highlight' },
  outbid: { label: 'Outbid', tone: 'warning' },
  won: { label: 'Won', tone: 'success' },
  lost: { label: 'Lost', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'muted' },
};

export const INVOICE_STATUS_LABELS: Record<string, StatusEntry> = {
  draft: { label: 'Draft', tone: 'muted' },
  issued: { label: 'Issued', tone: 'highlight' },
  partially_paid: { label: 'Partial', tone: 'warning' },
  paid: { label: 'Paid', tone: 'success' },
  overdue: { label: 'Overdue', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'muted' },
};

export const PAYMENT_STATUS_LABELS: Record<string, StatusEntry> = {
  pending: { label: 'Pending', tone: 'warning' },
  posted: { label: 'Posted', tone: 'success' },
  failed: { label: 'Failed', tone: 'danger' },
  reversed: { label: 'Reversed', tone: 'muted' },
};

export const VEHICLE_STATUS_LABELS: Record<string, StatusEntry> = {
  watching: { label: 'Watching', tone: 'highlight' },
  bidding: { label: 'Bidding', tone: 'warning' },
  won: { label: 'Won', tone: 'success' },
  lost: { label: 'Lost', tone: 'danger' },
};
