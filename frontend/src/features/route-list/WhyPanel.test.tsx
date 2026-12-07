import { render, screen } from '@testing-library/react';

import { WhyPanel } from '@/features/route-list/WhyPanel';
import { trip } from '@/test/fixtures';

describe('WhyPanel', () => {
  it('explains the recommendation and highlights the deciding criterion', () => {
    render(<WhyPanel recommendation={trip.recommendation} />);
    expect(screen.getByRole('heading', { name: 'Why route C' })).toBeInTheDocument();
    expect(screen.getByText('Fewest Severe miles')).toHaveClass('text-accent');
    expect(screen.getByText('Fewest High miles')).not.toHaveClass('text-accent');
  });

  it('shows the safe-place advice when every route is blocked (FR-020)', () => {
    render(
      <WhyPanel
        recommendation={{
          routeId: null,
          letter: null,
          criterion: null,
          explanation: 'Every route crosses No Travel conditions.',
          blocked: true,
          advice: 'Do not travel. Find a safe place to stay until the weather improves.',
        }}
      />,
    );
    expect(screen.getByRole('alert')).toHaveTextContent(/Find a safe place to stay/);
  });
});
