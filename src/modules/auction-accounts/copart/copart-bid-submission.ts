import type { CopartBidDiagnosticEntry } from '../auction-accounts.service';
import { randomDelay } from './copart-delay';
import {
  clickButtonByText,
  fillBidAmountField,
  readBidSubmissionOutcome,
} from './copart-page-actions';

const COPART_BID_SUBMIT_TEXT_PATTERNS = [
  'place bid',
  'submit bid',
  'continue',
  'review bid',
  'bid now',
];
const COPART_BID_CONFIRM_TEXT_PATTERNS = ['confirm', 'yes', 'submit', 'place bid', 'accept'];

/* eslint-disable @typescript-eslint/no-explicit-any -- Puppeteer page handle */
export async function submitBidOnLotPage(
  page: any,
  amount: number,
  pushDiagnostic?: (
    step: string,
    status: CopartBidDiagnosticEntry['status'],
    message: string,
  ) => void,
): Promise<void> {
  const typed = await fillBidAmountField(page, amount);

  if (!typed) {
    pushDiagnostic?.(
      'bid-fill',
      'error',
      'Could not find a Copart bid amount field on the lot page.',
    );
    throw new Error('Unable to find the Copart bid amount field on the lot page.');
  }
  pushDiagnostic?.(
    'bid-fill',
    'success',
    `Entered $${amount.toLocaleString()} into the Copart bid amount field.`,
  );

  await randomDelay(500, 900);

  const submitted = await clickButtonByText(page, COPART_BID_SUBMIT_TEXT_PATTERNS);

  if (!submitted) {
    pushDiagnostic?.('bid-submit', 'error', 'Could not find a Copart bid submission button.');
    throw new Error('Unable to find the Copart bid submission button.');
  }
  pushDiagnostic?.('bid-submit', 'success', 'Clicked the Copart bid submission button.');

  await randomDelay(900, 1600);
  const confirmed = await clickButtonByText(page, COPART_BID_CONFIRM_TEXT_PATTERNS).catch(
    () => false,
  );
  pushDiagnostic?.(
    'bid-confirm',
    confirmed ? 'success' : 'info',
    confirmed
      ? 'Confirmed the Copart bid in the follow-up prompt.'
      : 'No explicit follow-up confirmation prompt was detected.',
  );
  await randomDelay(2000, 3000);

  const outcome = await readBidSubmissionOutcome(page);
  pushDiagnostic?.(
    'bid-outcome',
    outcome === 'error' ? 'error' : outcome === 'success' ? 'success' : 'info',
    outcome === 'error'
      ? 'Copart displayed an error after bid submission.'
      : outcome === 'success'
        ? 'Copart displayed a success signal after bid submission.'
        : 'Copart did not display an explicit success or error signal after bid submission.',
  );

  if (outcome === 'error') {
    throw new Error(
      'Copart rejected the bid on the lot page. Check the bid amount or account bidding eligibility.',
    );
  }
}
