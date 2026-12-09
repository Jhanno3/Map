import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';

import { LocationInput } from '@/features/trip-form/LocationInput';

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);

describe('LocationInput', () => {
  it('suggests places and only sets a value once one is picked (FR-001)', async () => {
    const onChange = vi.fn();
    render(<LocationInput label="Origin" value={null} onChange={onChange} />, { wrapper });
    await userEvent.type(screen.getByRole('combobox', { name: 'Origin' }), 'chic');
    const option = await screen.findByRole(
      'button',
      { name: /Chicago, Illinois/ },
      { timeout: 2000 },
    );
    expect(onChange).not.toHaveBeenCalled();
    await userEvent.click(option);
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ label: expect.stringMatching(/^Chicago/) }),
    );
    expect(screen.getByRole('combobox')).toHaveValue('Chicago, Illinois');
  });

  it('clears the chosen value when the text is edited, and shows errors', async () => {
    const onChange = vi.fn();
    render(
      <LocationInput
        label="Origin"
        value={{ label: 'Dallas, Texas, United States', lat: 1, lon: 2 }}
        onChange={onChange}
        error="Choose an origin"
      />,
      { wrapper },
    );
    await userEvent.type(screen.getByRole('combobox'), 'x');
    expect(onChange).toHaveBeenCalledWith(null);
    expect(screen.getByText('Choose an origin')).toBeInTheDocument();
  });

  it('hides the old suggestions at once when the text is cleared or changed', async () => {
    render(<LocationInput label="Origin" value={null} onChange={vi.fn()} />, { wrapper });
    const input = screen.getByRole('combobox', { name: 'Origin' });
    await userEvent.type(input, 'chic');
    await screen.findByRole('button', { name: /Chicago, Illinois/ }, { timeout: 2000 });

    await userEvent.clear(input);
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    expect(input).toHaveAttribute('aria-expanded', 'false');

    // A new text: nothing until its own results arrive (the old list never lingers).
    await userEvent.type(input, 'den');
    expect(screen.queryByRole('button', { name: /Chicago, Illinois/ })).not.toBeInTheDocument();
  });
});
