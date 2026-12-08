import { render, screen } from '@testing-library/react';

import { HeatScaleLegend } from '@/features/map/HeatScaleLegend';
import { rules } from '@/test/fixtures';

describe('HeatScaleLegend', () => {
  it('shows the wind scale in mph with marks at the risk thresholds', () => {
    render(<HeatScaleLegend rules={rules} variable="wind" />);
    const legend = screen.getByRole('img');
    expect(legend).toHaveAccessibleName(
      'Wind in mph, from 0 to 65 or more. Moderate from 25, High from 35, Severe from 45, No Travel from 55.',
    );
    expect(legend).toHaveTextContent('Wind (mph)');
  });

  it('formats rain in inches per hour', () => {
    render(<HeatScaleLegend rules={rules} variable="rain" />);
    expect(screen.getByRole('img')).toHaveAccessibleName(
      'Rain in in/hr, from 0 to 1.5 or more. Moderate from 0.1, High from 0.25, Severe from 0.5, No Travel from 1.0.',
    );
  });
});
