import { act, render, screen } from '@testing-library/react';

import LandingPage from './page';

const mockScrollTo = jest.fn();
let mockReducedMotion = false;

jest.mock('@/components/landing/landing.css', () => ({}));

jest.mock('framer-motion', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  const motion = new Proxy(
    {},
    {
      get: (_target, tag) => {
        if (typeof tag !== 'string') return undefined;

        const MotionComponent = ({
          children,
          ...props
        }: { children?: React.ReactNode } & Record<string, unknown>) => {
          const rest = { ...props };
          delete rest.initial;
          delete rest.animate;
          delete rest.exit;
          delete rest.variants;
          delete rest.transition;

          return React.createElement(tag, rest, children);
        };

        return MotionComponent;
      },
    },
  );

  return {
    motion,
    AnimatePresence: ({ children }: { children: React.ReactNode }) => children,
    useReducedMotion: () => mockReducedMotion,
  };
});

jest.mock('next/link', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  const Link = ({
    href,
    children,
    onClick,
  }: {
    href: string;
    children: React.ReactNode;
    onClick?: () => void;
  }) => React.createElement('a', { href, onClick }, children);

  return { __esModule: true, default: Link };
});

jest.mock('@/components/landing/sections/HeroSection', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    HeroSection: ({ onOpenEcosystem }: { onOpenEcosystem?: () => void }) =>
      React.createElement(
        'div',
        { 'data-testid': 'hero-section' },
        React.createElement(
          'button',
          { type: 'button', onClick: onOpenEcosystem },
          'Open ecosystem',
        ),
      ),
  };
});

jest.mock('@/components/landing/sections/HowItWorksSection', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    HowItWorksSection: () => React.createElement('div', { 'data-testid': 'workflow-section' }),
  };
});

jest.mock('@/components/landing/sections/EcosystemSection', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    EcosystemSection: () => React.createElement('div', { 'data-testid': 'ecosystem-section' }),
  };
});

jest.mock('@/components/landing/sections/SecuritySection', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    SecuritySection: () => React.createElement('div', { 'data-testid': 'security-section' }),
  };
});

jest.mock('@/components/landing/sections/ComplianceSection', () => {
  const React = jest.requireActual<typeof import('react')>('react');

  return {
    ComplianceSection: () => React.createElement('div', { 'data-testid': 'compliance-section' }),
  };
});

beforeEach(() => {
  mockReducedMotion = false;
  mockScrollTo.mockReset();

  Object.defineProperty(window, 'scrollTo', { value: mockScrollTo, writable: true });
  window.history.replaceState(null, '', '/');
});

describe('LandingPage', () => {
  it('renders the overview panel by default', () => {
    render(<LandingPage />);

    expect(screen.getByRole('tab', { name: 'Overview' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('hero-section')).toBeInTheDocument();
    expect(screen.queryByTestId('workflow-section')).not.toBeInTheDocument();
    expect(screen.getByRole('tabpanel')).toHaveAttribute('aria-labelledby', 'tab-overview');
  });

  it('switches panels and updates the hash when a tab is selected', () => {
    render(<LandingPage />);

    act(() => {
      screen.getByRole('tab', { name: 'Workflow' }).click();
    });

    expect(screen.getByTestId('workflow-section')).toBeInTheDocument();
    expect(screen.queryByTestId('hero-section')).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Workflow' })).toHaveAttribute('aria-selected', 'true');
    expect(window.location.hash).toBe('#workflow');
    expect(mockScrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'auto' });
  });

  it('clears the hash when returning to the overview tab', () => {
    render(<LandingPage />);

    act(() => {
      screen.getByRole('tab', { name: 'Workflow' }).click();
    });
    act(() => {
      screen.getByRole('tab', { name: 'Overview' }).click();
    });

    expect(window.location.hash).toBe('');
    expect(screen.getByTestId('hero-section')).toBeInTheDocument();
  });

  it('selects the tab matching the initial hash', () => {
    window.history.replaceState(null, '', '#ecosystem');

    render(<LandingPage />);

    expect(screen.getByTestId('ecosystem-section')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Apps' })).toHaveAttribute('aria-selected', 'true');
  });

  it('follows hashchange events', () => {
    render(<LandingPage />);

    act(() => {
      window.history.replaceState(null, '', '#security');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    expect(screen.getByTestId('security-section')).toBeInTheDocument();
    expect(screen.getByTestId('compliance-section')).toBeInTheDocument();
  });

  it('ignores unknown hashes', () => {
    render(<LandingPage />);

    act(() => {
      window.history.replaceState(null, '', '#nope');
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });

    expect(screen.getByTestId('hero-section')).toBeInTheDocument();
  });

  it('opens the ecosystem panel from the hero call to action', () => {
    render(<LandingPage />);

    act(() => {
      screen.getByRole('button', { name: 'Open ecosystem' }).click();
    });

    expect(screen.getByTestId('ecosystem-section')).toBeInTheDocument();
    expect(window.location.hash).toBe('#ecosystem');
  });

  it('navigates from the mobile menu and closes it', () => {
    render(<LandingPage />);

    act(() => {
      screen.getByRole('button', { name: 'Open navigation menu' }).click();
    });

    expect(screen.getAllByRole('link', { name: 'Launch console' })).toHaveLength(2);

    act(() => {
      screen.getByRole('button', { name: 'Security' }).click();
    });

    expect(screen.getByTestId('security-section')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open navigation menu' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Security' })).not.toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Security' })).toHaveAttribute('aria-selected', 'true');
  });

  it('removes the hashchange listener on unmount', () => {
    const removeSpy = jest.spyOn(window, 'removeEventListener');
    const { unmount } = render(<LandingPage />);

    unmount();

    expect(removeSpy).toHaveBeenCalledWith('hashchange', expect.any(Function));
    removeSpy.mockRestore();
  });
});
