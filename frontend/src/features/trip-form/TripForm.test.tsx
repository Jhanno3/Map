import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';

import { TripForm } from '@/features/trip-form/TripForm';
import { toDateTimeLocal } from '@/lib/format';
import { trip } from '@/test/fixtures';

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>{children}</QueryClientProvider>
);
const load = () => screen.getByRole('spinbutton', { name: 'Load weight in pounds' });

describe('TripForm', () => {
  it('starts from the saved trip, so the form and its routes agree', () => {
    const simulated = { ...trip, clockMode: 'simulated' as const, loadLb: 30_500 };
    render(<TripForm trip={simulated} onSubmit={vi.fn()} submitting={false} />, { wrapper });
    expect(screen.getByRole('combobox', { name: 'Origin' })).toHaveValue(
      trip.places.origin.label.split(',').slice(0, 2).join(','),
    );
    expect(load()).toHaveValue(30_500);
    expect(screen.getByLabelText('Departure')).toHaveValue(
      toDateTimeLocal(new Date(trip.departureMs)),
    );
    expect(screen.getByRole('combobox', { name: 'Truck position source' })).toHaveValue(
      'simulated',
    );
  });

  it('tells the page once it no longer matches the saved trip', async () => {
    const onEdited = vi.fn();
    render(<TripForm trip={trip} onEdited={onEdited} onSubmit={vi.fn()} submitting={false} />, {
      wrapper,
    });
    expect(onEdited).toHaveBeenLastCalledWith(false);
    await userEvent.type(load(), '5');
    expect(onEdited).toHaveBeenLastCalledWith(true);
  });

  it('clears a field’s error as soon as it is corrected, and links the message to it', async () => {
    render(<TripForm onSubmit={vi.fn()} submitting={false} />, { wrapper });
    await userEvent.clear(load());
    await userEvent.click(screen.getByRole('button', { name: 'Plan route' }));

    expect(load()).toHaveAttribute('aria-invalid', 'true');
    const message = document.getElementById(load().getAttribute('aria-describedby')!);
    expect(message).toHaveTextContent(/load/i);

    await userEvent.type(load(), '42000');
    expect(load()).toHaveAttribute('aria-invalid', 'false');
    expect(load()).not.toHaveAttribute('aria-describedby');
  });
});
