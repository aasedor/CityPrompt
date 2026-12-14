import { expect, it, vi } from 'vitest';

vi.mock('@/services/api', () => ({ api: {} }));
const { serverDetail } = await import('./useViews360');

it('shows the server explanation only for expected refusals', () => {
  const refusal = (status: number, detail: unknown) => ({ response: { status, data: { detail } } });
  expect(serverDetail(refusal(409, 'This project has reached its 360° storage limit.'))).toBe(
    'This project has reached its 360° storage limit.',
  );
  expect(serverDetail(refusal(500, 'Traceback …'))).toBeUndefined();
  expect(serverDetail(refusal(409, { private: true }))).toBeUndefined();
  expect(serverDetail(new Error('offline'))).toBeUndefined();
});
