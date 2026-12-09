import { submitBidOnLotPage } from './copart-bid-submission';
import {
  clickButtonByText,
  fillBidAmountField,
  readBidSubmissionOutcome,
} from './copart-page-actions';

jest.mock('./copart-delay', () => ({
  randomDelay: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('./copart-page-actions', () => ({
  clickButtonByText: jest.fn(),
  fillBidAmountField: jest.fn(),
  readBidSubmissionOutcome: jest.fn(),
}));

const page = {};
const click = jest.mocked(clickButtonByText);
const fill = jest.mocked(fillBidAmountField);
const outcome = jest.mocked(readBidSubmissionOutcome);

describe('submitBidOnLotPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fill.mockResolvedValue(true);
    click.mockResolvedValue(true);
    outcome.mockResolvedValue('success');
  });

  it('fills the amount, submits, confirms and reports each step', async () => {
    const steps: string[] = [];
    const statuses: string[] = [];

    await submitBidOnLotPage(page, 1500, (step, status) => {
      steps.push(step);
      statuses.push(status);
    });

    expect(fill).toHaveBeenCalledWith(page, 1500);
    expect(click).toHaveBeenCalledTimes(2);
    expect(steps).toEqual(['bid-fill', 'bid-submit', 'bid-confirm', 'bid-outcome']);
    expect(statuses).toEqual(['success', 'success', 'success', 'success']);
  });

  it('throws when the bid amount field cannot be filled', async () => {
    fill.mockResolvedValue(false);

    await expect(submitBidOnLotPage(page, 1500)).rejects.toThrow(
      'Unable to find the Copart bid amount field on the lot page.',
    );
    expect(click).not.toHaveBeenCalled();
  });

  it('throws when the submit button cannot be found', async () => {
    click.mockResolvedValue(false);

    await expect(submitBidOnLotPage(page, 1500)).rejects.toThrow(
      'Unable to find the Copart bid submission button.',
    );
    expect(outcome).not.toHaveBeenCalled();
  });

  it('still completes when no confirmation prompt appears', async () => {
    click.mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    outcome.mockResolvedValue('unknown');
    const statuses: string[] = [];

    await expect(
      submitBidOnLotPage(page, 1500, (_step, status) => statuses.push(status)),
    ).resolves.toBeUndefined();
    expect(statuses).toEqual(['success', 'success', 'info', 'info']);
  });

  it('treats a failing confirmation click as no confirmation', async () => {
    click.mockResolvedValueOnce(true).mockRejectedValueOnce(new Error('detached'));
    outcome.mockResolvedValue('unknown');

    await expect(submitBidOnLotPage(page, 1500)).resolves.toBeUndefined();
  });

  it('throws when Copart reports an error after submission', async () => {
    outcome.mockResolvedValue('error');

    await expect(submitBidOnLotPage(page, 1500)).rejects.toThrow(
      'Copart rejected the bid on the lot page.',
    );
  });
});
