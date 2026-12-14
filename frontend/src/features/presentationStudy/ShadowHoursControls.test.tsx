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
    shadowMinutes: new Float32Array([135]), daylightMinutes: 360, windowMinutes: 360, sampleCount: 72, calculationMs: 20,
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

it('shows five-minute midpoint sampling and makes a date change require Calculate', () => {
  const calculate = vi.fn().mockResolvedValue(run.grid);
  const props = { areas: [area], settings, updateSettings: vi.fn(), onRun: vi.fn(), calculate,
    design: 'saved design', cell: null, onInspect: vi.fn() };
  const { rerender } = render(<ShadowHoursControls {...props} run={run} />);
  expect(screen.getByText(/72 midpoint samples.*5-minute intervals/)).toBeVisible();

  const changed = { ...settings, time: { ...settings.time, date: '2027-12-21' } };
  rerender(<ShadowHoursControls {...props} settings={changed} run={run} />);
  expect(screen.getByText('Settings changed – recalculate')).toBeVisible();
  expect(screen.getByText(/midpoint of each 5-minute interval/)).toBeVisible();
  expect(calculate).not.toHaveBeenCalled();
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

it('saves a baseline only on request and compares a recalculated proposal after remount', () => {
  const comparisonKey = 'test:shadow-controls:student-one:project-one';
  const savedGrid = { ...run.grid, groundSource: 'design-datum' };
  const baselineRun = { ...run, grid: savedGrid };
  const props = { areas: [area], settings, updateSettings: vi.fn(), onRun: vi.fn(),
    cell: { column: 0, row: 0 }, onInspect: vi.fn(), comparisonKey };
  try {
    const first = render(<ShadowHoursControls {...props} run={baselineRun} design={run.design} />);
    expect(window.localStorage.getItem(comparisonKey)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Save baseline in this browser' }));
    expect(screen.getByText(/Saved baseline.*Site boundary/)).toBeVisible();
    first.unmount();

    const changedGrid = { ...savedGrid, shadowMinutes: new Float32Array([180]) };
    const changed = { ...run, design: 'edited design', grid: changedGrid };
    const second = render(<ShadowHoursControls {...props} run={changed} design={changed.design} />);
    expect(screen.getByText(/Average shadow change.*\+45 min/)).toBeVisible();
    expect(screen.getByText(/Area above 0 h.*1 m² → 1 m²/)).toBeVisible();
    expect(screen.getByText(/2.25 h → 3 h in shadow/)).toBeVisible();

    const differentDate = { ...settings, time: { ...settings.time, date: '2027-12-21' } };
    second.rerender(<ShadowHoursControls {...props} settings={differentDate} run={changed} design={changed.design} />);
    expect(screen.getByText(/Match the baseline date, study window and area/)).toBeVisible();
    expect(screen.queryByText(/Average shadow change/)).toBeNull();

    second.rerender(<ShadowHoursControls {...props} run={changed} design={changed.design} />);
    fireEvent.click(screen.getByRole('button', { name: 'Update baseline' }));
    expect(screen.queryByText(/Average shadow change/)).toBeNull();
    const latestGrid = { ...savedGrid, shadowMinutes: new Float32Array([150]) };
    const latest = { ...run, design: 'latest design', grid: latestGrid };
    second.rerender(<ShadowHoursControls {...props} run={latest} design={latest.design} />);
    expect(screen.getByText(/3 h → 2.5 h in shadow/)).toBeVisible();
  } finally {
    window.localStorage.removeItem(comparisonKey);
  }
});
