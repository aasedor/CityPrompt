import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import toast from 'react-hot-toast';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ERROR_TOAST_MS, ReadableToaster, installReadableErrorToasts, readableErrorOptions } from './readableToasts';

describe('readable error toasts', () => {
  afterEach(() => { act(() => toast.remove()); vi.useRealTimers(); });

  it('gives identical messages one id and keeps caller ids', () => {
    expect(readableErrorOptions('Keep the plot inside the site.')).toEqual({ id: 'error:Keep the plot inside the site.' });
    expect(readableErrorOptions('Same', { id: 'street-route-validation' })).toEqual({ id: 'street-route-validation' });
    expect(readableErrorOptions('Same', { position: 'top-center' })).toEqual({ position: 'top-center', id: 'error:Same' });
  });

  it('keeps an error on screen well past the library default and allows dismissing it', () => {
    vi.useFakeTimers();
    installReadableErrorToasts();
    render(<ReadableToaster />);
    act(() => { toast.error('Keep the whole plot inside your site boundary.'); });
    act(() => { toast.error('Keep the whole plot inside your site boundary.'); });
    expect(screen.getAllByText('Keep the whole plot inside your site boundary.')).toHaveLength(1);
    act(() => { vi.advanceTimersByTime(ERROR_TOAST_MS - 2_000); });
    expect(screen.getByText('Keep the whole plot inside your site boundary.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss message' }));
    act(() => { vi.advanceTimersByTime(2_000); });
    expect(screen.queryByText('Keep the whole plot inside your site boundary.')).not.toBeInTheDocument();
  });
});
