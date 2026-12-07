import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { RouteCard } from '@/features/route-list/RouteCard';
import { rules, trip } from '@/test/fixtures';

const byLetter = (l: string) => trip.routes.find((r) => r.letter === l)!;

describe('RouteCard', () => {
  it('shows the recommended badge on the recommended route', () => {
    const rec = trip.routes.find((r) => r.isRecommended)!;
    render(<RouteCard route={rec} rules={rules} active onSelect={() => {}} />);
    expect(screen.getByText('RECOMMENDED')).toBeInTheDocument();
    expect(screen.getByRole('button')).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows NO TRAVEL on an ineligible route and its rank otherwise', () => {
    const { unmount } = render(
      <RouteCard route={byLetter('A')} rules={rules} active={false} onSelect={() => {}} />,
    );
    expect(screen.getByText('NO TRAVEL')).toBeInTheDocument();
    unmount();
    render(<RouteCard route={byLetter('B')} rules={rules} active={false} onSelect={() => {}} />);
    expect(screen.getByText('#2')).toBeInTheDocument();
  });

  it('warns about miles without forecast', () => {
    const route = { ...byLetter('B'), unknownMiles: 120 };
    render(<RouteCard route={route} rules={rules} active={false} onSelect={() => {}} />);
    expect(screen.getByText(/120 mi have no forecast yet/)).toBeInTheDocument();
  });

  it('calls onSelect when clicked', async () => {
    const onSelect = vi.fn();
    render(<RouteCard route={byLetter('C')} rules={rules} active={false} onSelect={onSelect} />);
    await userEvent.click(screen.getByRole('button'));
    expect(onSelect).toHaveBeenCalledOnce();
  });
});
