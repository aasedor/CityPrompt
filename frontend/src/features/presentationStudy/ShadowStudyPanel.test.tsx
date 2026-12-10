import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import ShadowStudyPanel from './ShadowStudyPanel';
import { downloadStudyPng } from './studyPng';
import type { EditorFrame } from '@/components/viewer/globe/direct3dCapture';

vi.mock('./studyPng', () => ({ downloadStudyPng: vi.fn(async () => {}) }));

const coordinates = { latitude: 51.044444444, longitude: -114.07111111 };
const time = { date: '2027-12-21', hour: 16 };
const frame = { imageUrl: 'data:image/png;base64,aW1hZ2U=' } as EditorFrame;

it('labels time in Alberta Time, steps by five minutes, and marks sunrise and sunset', () => {
  const onChange = vi.fn();
  render(<ShadowStudyPanel time={time} onChange={onChange} {...coordinates} />);
  expect(screen.getByRole('heading', { name: 'Shadows from your design' })).toBeVisible();
  const range = screen.getByRole('slider', { name: 'Alberta Time' });
  expect(range).toHaveAttribute('step', '5');
  expect(range).toHaveAttribute('aria-valuetext', '16:00 Alberta Time');
  expect(screen.getByText(/Sunrise 09:37/)).toBeVisible();
  expect(screen.getByText(/Sunset 17:32/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Next 5 minutes' }));
  expect(onChange).toHaveBeenCalledWith({ date: time.date, hour: 16.083333333333332 });
  fireEvent.change(range, { target: { value: '1080' } });
  expect(onChange).toHaveBeenLastCalledWith({ date: time.date, hour: 18 });
});

it('shows the horizon message at 18:00 and stamps the single and 4-up PNG', async () => {
  const capture = vi.fn(async (times: { date: string; hour: number }[] | null) => times?.map(() => frame) ?? [frame]);
  render(<ShadowStudyPanel time={{ ...time, hour: 18 }} onChange={vi.fn()} capture={capture} {...coordinates} />);
  expect(screen.getByText('The sun is below the horizon.')).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Download PNG' }));
  await waitFor(() => expect(downloadStudyPng).toHaveBeenCalledWith(
    [{ imageUrl: frame.imageUrl, label: expect.stringContaining('18:00 Alberta Time') }],
    expect.stringContaining('.png'),
    expect.objectContaining({ stamp: 'Shadows from your design only', legend: expect.stringContaining('Shadows at a time') }),
  ));
  fireEvent.click(screen.getByRole('button', { name: 'Download 4-up' }));
  await waitFor(() => expect(capture).toHaveBeenLastCalledWith(
    [10, 12, 14, 16].map(hour => ({ date: time.date, hour })), expect.any(AbortSignal),
  ));
});
