import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProgressiveSection } from './progressive-section';

describe('ProgressiveSection', () => {
  it('renders the primary content and hides the advanced content initially', () => {
    render(
      <ProgressiveSection advancedContent={<p>Advanced settings</p>}>
        <p>Basic settings</p>
      </ProgressiveSection>,
    );

    expect(screen.getByText('Basic settings')).toBeInTheDocument();
    expect(screen.queryByText('Advanced settings')).not.toBeInTheDocument();

    const toggle = screen.getByRole('button', { name: 'Show advanced options' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('reveals and hides the advanced content when toggled', async () => {
    const user = userEvent.setup();

    render(
      <ProgressiveSection advancedContent={<p>Advanced settings</p>}>
        <p>Basic settings</p>
      </ProgressiveSection>,
    );

    const toggle = screen.getByRole('button', { name: 'Show advanced options' });

    await user.click(toggle);

    expect(screen.getByText('Advanced settings')).toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await user.click(toggle);

    expect(screen.queryByText('Advanced settings')).not.toBeInTheDocument();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('supports a custom label', () => {
    render(
      <ProgressiveSection label="More filters" advancedContent={<p>Extra</p>}>
        <p>Base</p>
      </ProgressiveSection>,
    );

    expect(screen.getByRole('button', { name: 'More filters' })).toBeInTheDocument();
  });
});
