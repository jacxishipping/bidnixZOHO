import { fireEvent, render, screen } from '@testing-library/react';

import { OnboardingChecklist } from './onboarding-checklist';

const DISMISSED_KEY = 'jx-onboarding-dismissed';
const CHECKED_KEY = 'jx-onboarding-checked';

beforeEach(() => {
  localStorage.clear();
  jest.restoreAllMocks();
});

describe('OnboardingChecklist', () => {
  it('renders nothing for non-admin users', () => {
    const { container } = render(<OnboardingChecklist isAdmin={false} />);

    expect(container).toBeEmptyDOMElement();
  });

  it('renders nothing once dismissed', () => {
    localStorage.setItem(DISMISSED_KEY, 'true');

    const { container } = render(<OnboardingChecklist isAdmin />);

    expect(container).toBeEmptyDOMElement();
  });

  it('renders every step for an admin who has not dismissed it', () => {
    render(<OnboardingChecklist isAdmin />);

    expect(screen.getByText('Getting Started')).toBeInTheDocument();
    expect(screen.getByText('0 of 5 steps completed')).toBeInTheDocument();
    expect(screen.getAllByRole('button')).toHaveLength(6);
  });

  it('restores completed steps from storage', () => {
    localStorage.setItem(CHECKED_KEY, JSON.stringify([true, false, true, false, false]));

    render(<OnboardingChecklist isAdmin />);

    expect(screen.getByText('2 of 5 steps completed')).toBeInTheDocument();
  });

  it('falls back to unchecked steps when stored state is malformed', () => {
    const consoleWarn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    localStorage.setItem(CHECKED_KEY, '{not json');

    render(<OnboardingChecklist isAdmin />);

    expect(screen.getByText('0 of 5 steps completed')).toBeInTheDocument();
    expect(consoleWarn).toHaveBeenCalledWith(
      'Failed to parse onboarding checklist state, using defaults',
    );
  });

  it('toggles a step and persists the new state', () => {
    render(<OnboardingChecklist isAdmin />);

    fireEvent.click(screen.getByRole('button', { name: 'Add first dealer' }));

    expect(screen.getByText('1 of 5 steps completed')).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem(CHECKED_KEY) ?? '[]')).toEqual([
      true,
      false,
      false,
      false,
      false,
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Add first dealer' }));

    expect(screen.getByText('0 of 5 steps completed')).toBeInTheDocument();
  });

  it('dismisses the checklist and remembers it', () => {
    render(<OnboardingChecklist isAdmin />);

    fireEvent.click(screen.getByRole('button', { name: 'Dismiss onboarding' }));

    expect(screen.queryByText('Getting Started')).not.toBeInTheDocument();
    expect(localStorage.getItem(DISMISSED_KEY)).toBe('true');
  });
});
