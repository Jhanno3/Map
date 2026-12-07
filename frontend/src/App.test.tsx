import { render, screen } from '@testing-library/react';

import { App } from '@/App';

describe('App', () => {
  it('renders the planner page title', () => {
    render(<App />);

    expect(
      screen.getByRole('heading', { name: 'Weather-Aware Truck Routing' }),
    ).toBeInTheDocument();
  });
});
