import { render, screen } from '@testing-library/react';

import { StepProgress } from './step-progress';

describe('StepProgress', () => {
  const steps = ['Account', 'Payment', 'Shipping', 'Review'];

  it('labels each step as completed, current or pending', () => {
    render(<StepProgress steps={steps} currentStep={2} />);

    expect(screen.getByLabelText('Account (completed)')).toBeInTheDocument();
    expect(screen.getByLabelText('Payment (completed)')).toBeInTheDocument();
    expect(screen.getByLabelText('Shipping (current)')).toBeInTheDocument();
    expect(screen.getByLabelText('Review (pending)')).toBeInTheDocument();
  });

  it('renders one list item per step and a connector between them', () => {
    const { container } = render(<StepProgress steps={steps} currentStep={0} />);

    expect(screen.getAllByRole('listitem')).toHaveLength(steps.length);
    expect(container.querySelectorAll('[aria-hidden="true"]')).toHaveLength(steps.length - 1);
  });

  it('marks every step completed when past the end', () => {
    render(<StepProgress steps={steps} currentStep={steps.length} />);

    steps.forEach((step) => {
      expect(screen.getByLabelText(`${step} (completed)`)).toBeInTheDocument();
    });
    expect(screen.queryByLabelText(/\(current\)/)).not.toBeInTheDocument();
  });

  it('marks every step pending before the first step', () => {
    render(<StepProgress steps={steps} currentStep={-1} />);

    steps.forEach((step) => {
      expect(screen.getByLabelText(`${step} (pending)`)).toBeInTheDocument();
    });
  });
});
