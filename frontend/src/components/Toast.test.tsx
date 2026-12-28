import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ToastProvider, useToast } from './Toast';

function TestToastTrigger({ message, variant }: { message: string; variant?: 'success' | 'error' | 'info' }) {
  const { toast } = useToast();
  return <button onClick={() => toast(message, variant)}>Show Toast</button>;
}

describe('ToastProvider', () => {
  it('offers one thing to do about the message', async () => {
    const user = userEvent.setup();
    const undo = vi.fn();
    const Trigger = () => {
      const { toast } = useToast();
      return <button onClick={() => toast('Taken off the list', 'success', { label: 'Undo', onClick: undo })}>Remove</button>;
    };
    render(<ToastProvider><Trigger /></ToastProvider>);
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(undo).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Taken off the list')).not.toBeInTheDocument();
  });

  it('renders a toast when toast() is called', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <TestToastTrigger message="Hello world" variant="success" />
      </ToastProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Show Toast' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Hello world');
  });

  it('dismisses toast when dismiss button is clicked', async () => {
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <TestToastTrigger message="Dismiss me" variant="error" />
      </ToastProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Show Toast' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  it('auto-dismisses toast after 4 seconds', () => {
    vi.useFakeTimers();

    render(
      <ToastProvider>
        <TestToastTrigger message="Auto gone" variant="error" />
      </ToastProvider>,
    );

    act(() => {
      screen.getByRole('button', { name: 'Show Toast' }).click();
    });

    // Alert should be visible immediately after click
    expect(screen.getByRole('alert')).toBeInTheDocument();

    // Advance past the 4s auto-dismiss window
    act(() => { vi.advanceTimersByTime(4100); });

    expect(screen.queryByRole('alert')).not.toBeInTheDocument();

    vi.useRealTimers();
  });
});
