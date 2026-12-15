import '@testing-library/jest-dom/vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { api } from '@/services/api';
import { CreatorProgress } from './CreatorProgress';

vi.mock('@/services/api', () => ({ api: { get: vi.fn() } }));
const get = vi.mocked(api.get);
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.resetAllMocks();
});

it('shows confirmed stages, counts elapsed time and cancels outstanding progress reads', async () => {
  vi.useFakeTimers();
  get
    .mockResolvedValueOnce({ data: { stage: 'research' } })
    .mockResolvedValueOnce({ data: { stage: 'references' } })
    .mockResolvedValueOnce({ data: { stage: 'design' } })
    .mockImplementation(() => new Promise(() => {}));
  const { unmount } = render(<CreatorProgress progressUrl="/progress/1" kind="building" research />);
  const bar = screen.getByRole('progressbar', { name: 'Building creation' });
  expect(bar).toHaveAttribute('aria-valuenow', '0');
  for (const [ms, label] of [
    [900, /Looking up building/],
    [2500, /Reviewing search/],
    [2500, /Designing the building/],
  ] as const) {
    await act(() => vi.advanceTimersByTimeAsync(ms));
    expect(screen.getByRole('status')).toHaveTextContent(label);
  }
  await act(() => vi.advanceTimersByTimeAsync(75000));
  expect(screen.getByText('1:20')).toBeInTheDocument();
  expect(bar).toHaveAttribute('aria-valuenow', '3');
  expect(get).toHaveBeenCalledTimes(4);
  const signal = get.mock.calls[3][1]?.signal;
  unmount();
  expect(signal?.aborted).toBe(true);
  expect(vi.getTimerCount()).toBe(0);
});

it('uses park-specific steps, recovers from polling errors and skips disabled research', async () => {
  vi.useFakeTimers();
  get
    .mockRejectedValueOnce(Error())
    .mockResolvedValueOnce({ data: { stage: 'design' } })
    .mockResolvedValueOnce({ data: { stage: 'finishing' } });
  render(<CreatorProgress progressUrl="/progress/2" kind="park" research={false} fitted />);
  const bar = screen.getByRole('progressbar', { name: 'Park creation' });
  expect(bar).toHaveAttribute('aria-valuemax', '3');
  await act(() => vi.advanceTimersByTimeAsync(950));
  expect(bar).not.toHaveAttribute('aria-valuenow');
  expect(screen.getByText(/updates paused/)).toBeVisible();
  await act(() => vi.advanceTimersByTimeAsync(6000));
  expect(screen.getByRole('status')).toHaveTextContent(/Fitting paths/);
  expect(bar).toHaveAttribute('aria-valuenow', '1');
  await act(() => vi.advanceTimersByTimeAsync(10500));
  expect(screen.getByRole('status')).toHaveTextContent(/Receiving the result/);
  expect(get).toHaveBeenCalledTimes(3);
});
