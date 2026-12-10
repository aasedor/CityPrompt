import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import ShadowHoursControls from './ShadowHoursControls';
import { readShadowSettings } from './shadowStudySettings';
import type { ShadowArea, ShadowHoursRun } from './shadowStudySettings';

const settings = readShadowSettings(null);
const area: ShadowArea = { id: 'site', label: 'Site boundary', coordinates: [[0, 0], [1, 0], [1, 1], [0, 1]] };
const run: ShadowHoursRun = {
  settings, area, design: 'saved design',
  grid: {
    minEast: 0, minNorth: 0, columns: 1, rows: 1, cellSize: 1,
    shadowMinutes: new Float32Array([135]), daylightMinutes: 360, windowMinutes: 360, sampleCount: 24, calculationMs: 20,
  },
};

it('clears the inspection when the design changes after a calculation', () => {
  const props = { areas: [area], settings, updateSettings: vi.fn(), run, onRun: vi.fn(), cell: { column: 0, row: 0 }, onInspect: vi.fn() };
  const { rerender } = render(<ShadowHoursControls {...props} design="saved design" />);
  expect(screen.getByText('3.75 h sun · 2.25 h shadow')).toBeVisible();
  rerender(<ShadowHoursControls {...props} design="edited design" />);
  expect(screen.getByText('Design changed – recalculate')).toBeVisible();
  expect(screen.queryByText('3.75 h sun · 2.25 h shadow')).toBeNull();
});

it('cancels a running calculation without publishing an incomplete heat map', async () => {
  const onRun = vi.fn();
  const calculate = vi.fn((_request, signal: AbortSignal): Promise<never> => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true });
  }));
  render(<ShadowHoursControls areas={[area]} settings={settings} updateSettings={vi.fn()}
    run={null} onRun={onRun} design="saved design" calculate={calculate} cell={null} onInspect={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  await waitFor(() => expect(screen.getByText('Calculation cancelled.')).toBeVisible());
  expect(calculate.mock.calls[0][1].aborted).toBe(true);
  expect(onRun).not.toHaveBeenCalled();
});
