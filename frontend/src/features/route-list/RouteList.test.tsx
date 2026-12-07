import { render, screen } from '@testing-library/react';

import { RouteList } from '@/features/route-list/RouteList';
import { rules, trip } from '@/test/fixtures';

const firstId = trip.routes[0]!.id;

describe('RouteList', () => {
  it('lists every route with no notice when there are 3', () => {
    render(<RouteList trip={trip} rules={rules} activeRouteId={firstId} />);
    expect(screen.getByText('3 route options')).toBeInTheDocument();
    expect(screen.queryByText(/distinct route/)).not.toBeInTheDocument();
  });

  it("shows the server's notice when fewer routes were found", () => {
    const notice = 'Only 2 distinct routes were found between these places.';
    const fewer = { ...trip, routes: trip.routes.slice(0, 2), routeNotice: notice };
    render(<RouteList trip={fewer} rules={rules} activeRouteId={firstId} />);
    expect(screen.getByText(notice)).toBeInTheDocument();
  });

  it('falls back to its own notice when the server sends none', () => {
    const fewer = { ...trip, routes: trip.routes.slice(0, 1) };
    render(<RouteList trip={fewer} rules={rules} activeRouteId={firstId} />);
    expect(
      screen.getByText('Only 1 distinct route(s) exist between these places.'),
    ).toBeInTheDocument();
  });
});
