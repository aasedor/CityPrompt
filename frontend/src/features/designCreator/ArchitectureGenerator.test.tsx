import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import ArchitectureGenerator, { architectureBrief } from './ArchitectureGenerator';
import { api } from '@/services/api';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('preserves exact locks, including a zero entrance, and does not coerce blank measurements', () => {
  const data = new FormData();
  data.set('width', '6.096');
  data.set('depth', '');
  data.set('entry', '0');
  data.set('storeys', '4');
  expect(architectureBrief('photograph', data)).toMatchObject({
    description: '',
    locks: { width: 6.096, entry: 0, storeys: 4 },
  });
  expect(architectureBrief('photograph', data).locks).not.toHaveProperty('depth');
});

it('submits only after showing a quote, keeps the same project, and offers cancellation', async () => {
  vi.spyOn(api, 'get').mockResolvedValue({ data: { jobs: [], modes: { standard: 380 } } });
  const post = vi.spyOn(api, 'post').mockResolvedValue({ data: { id: 'job', stage: 'queued' } });
  render(<ArchitectureGenerator projectId="test" onClose={vi.fn()} onPlace={vi.fn()} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Description' }));
  expect(post).not.toHaveBeenCalled();
  fireEvent.change(screen.getByRole('textbox', { name: 'Describe your building' }), {
    target: { value: 'Brick townhouse' },
  });
  fireEvent.click(screen.getByRole('button', { name: /up to 380/ }));
  await waitFor(() => expect(post).toHaveBeenCalledTimes(1));
  const [url, body] = post.mock.calls[0];
  expect(url).toBe('/api/v1/architecture/test/jobs');
  expect(post.mock.calls[0][2]?.headers?.['Content-Type']).toBe('multipart/form-data');
  expect((body as FormData).get('quote')).toBe('380');
  expect(JSON.parse(String((body as FormData).get('brief')))).toMatchObject({
    description: 'Brick townhouse',
    mode: 'description',
  });
  expect(await screen.findByRole('button', { name: 'Cancel' })).toBeEnabled();
});

it('can reopen history and place the saved model when generation is turned off', async () => {
  const model = { id: 'id', name: 'Brownstone' };
  const place = vi.fn();
  vi.spyOn(api, 'get').mockResolvedValue({
    data: { jobs: [{ id: 'k', stage: 'ready', model, charged: 22 }], modes: {} },
  });
  render(<ArchitectureGenerator projectId="test" onClose={vi.fn()} onPlace={place} />);
  fireEvent.click(await screen.findByText('Place building'));
  expect(place).toHaveBeenCalledWith(model);
  expect(screen.queryByText('Generate · up to 380 credits')).toBeNull();
});

it('quotes the shared admin allowance and disables only unaffordable tiers before submission', async () => {
  const budget = { available: 10985, pending: 0, remaining: 240, limit: 1000, overrun: false, resets: '2027-01-01T00:00:00Z' };
  vi.spyOn(api, 'get').mockResolvedValue({ data: { jobs: [], modes: { quick: 120, standard: 380 }, budget } });
  const post = vi.spyOn(api, 'post');
  render(<ArchitectureGenerator projectId="test" onClose={vi.fn()} onPlace={vi.fn()} />);
  expect(await screen.findByRole('button', { name: /up to 380/ })).toBeDisabled();
  expect(screen.getByText(/240 of 1,000 credits remaining/)).toBeVisible();
  fireEvent.change(screen.getByRole('combobox', { name: 'Quality' }), { target: { value: 'quick' } });
  expect(screen.getByRole('button', { name: /up to 120/ })).toBeEnabled();
  expect(post).not.toHaveBeenCalled();
});

it.each([
  [{ pending: 40 }, /pending/i],
  [{ overrun: true }, /review/i],
  [{ available: 50 }, /account needs/i],
])('blocks a new request and keeps history available when funding changes', async (change, message) => {
  const budget = { available: 400, pending: 0, remaining: 1000, limit: 1000, overrun: false, resets: '2027-01-01T00:00:00Z', ...change };
  const jobs = [{ id: 'existing', stage: 'ready', model: { name: 'Test house' } }];
  vi.spyOn(api, 'get').mockResolvedValue({ data: { jobs, modes: { standard: 380 }, budget } });
  render(<ArchitectureGenerator projectId="test" onClose={vi.fn()} onPlace={vi.fn()} />);
  expect(await screen.findByRole('button', { name: /up to 380/ })).toBeDisabled();
  expect(screen.getByRole('alert')).toHaveTextContent(message);
  expect(screen.getByRole('button', { name: 'Place building' })).toBeEnabled();
});
