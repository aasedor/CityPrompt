import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import ViewPicker from './ViewPicker';
import type { ExploreSession } from './Explore360';
import type { Saved360 } from './viewRecords';
import type { Views360 } from './useViews360';

vi.mock('@/services/api', () => ({ api: {} }));
vi.mock('./isometricScene', () => ({ createIsometricScene: () => ({ render: vi.fn(), dispose: vi.fn() }) }));
const original = Object.getOwnPropertyDescriptors(HTMLDialogElement.prototype);
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  for (const name of ['showModal', 'close'] as const) {
    if (original[name]) Object.defineProperty(HTMLDialogElement.prototype, name, original[name]);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name);
  }
});
const source = { zones: [], longitude: -114.04, latitude: 51, height: 1040 } as unknown as ExploreSession;
const latest = {
  id: 'second',
  longitude: -114.04,
  latitude: 51,
  altitude: 35,
  style: 'isometric',
  span: 360,
  bearing: 122,
  design: 'old',
  created_at: '2026-12-01',
} as Saved360;
function launch(views: Saved360[] = [], reason = '', enabled = true, context: boolean | 'tiles' = false) {
  const data = {
    views,
    design: 'current',
    quote: context === 'tiles'
      ? { enabled, context: 'wide-tiles-1', credits: 312, edits: 12, latest: null }
      : { enabled, context: context ? 'wide-overhead-1' : undefined, credits: 156, edits: 6, latest: null },
    open: vi.fn(),
    generate: vi.fn(),
    setLive: vi.fn(),
  } as unknown as Views360;
  render(
    <ViewPicker source={source} title="My project" data={data} onClose={vi.fn()} reason={reason} canEdit />,
  );
  return data;
}
function click(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}
const submit = 'Generate 360° · 156 credits';
const confirm = 'Confirm render · 156 credits';
it('starts with a map, requires a camera and confirms the full Documentary price before capture', () => {
  const data = launch();
  click(submit);
  expect(data.generate).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole('application'), { key: 'Enter' });
  const entry = screen.getByLabelText('Camera height in metres') as HTMLInputElement;
  expect(entry.valueAsNumber).toBe(20);
  const slider = screen.getByLabelText('Adjust camera height') as HTMLInputElement;
  expect([slider.min, slider.max]).toEqual(['20', '80']);
  fireEvent.change(entry, { target: { value: '100' } });
  fireEvent.blur(entry);
  expect(entry.valueAsNumber).toBe(80);
  fireEvent.change(entry, { target: { value: '7' } });
  fireEvent.blur(entry);
  expect(entry.valueAsNumber).toBe(20);
  fireEvent.change(slider, { target: { value: '27.5' } });
  expect(screen.queryByText('Isometric')).toBeNull();
  click(submit);
  expect(screen.getByText(/Send 6 proposal views to OpenAI/)).toBeTruthy();
  click('Cancel');
  click(submit);
  expect(data.generate).not.toHaveBeenCalled();
  click(confirm);
  expect(data.generate).toHaveBeenCalledWith(
    source,
    expect.objectContaining({ latitude: expect.closeTo(51, 5) }),
    27.5,
    expect.any(Number),
    expect.any(Number),
  );
});
it('discloses both extra reference views before confirming', () => {
  const data = launch([], '', true, true);
  fireEvent.keyDown(screen.getByRole('application'), { key: 'Enter' });
  click(submit);
  expect(screen.getByText(/wider views and an overhead reference/)).toBeTruthy();
  click('Cancel');
  expect(data.generate).not.toHaveBeenCalled();
});
it('confirms a separate full-scene price and discloses AI on both sides before capture', () => {
  const data = launch([], '', true, 'tiles');
  fireEvent.keyDown(screen.getByRole('application'), { key: 'Enter' });
  click('Generate 360° · 312 credits');
  expect(screen.getByText(/Send 12 views.*both the existing site.*Google 3D tiles.*312 credits/)).toBeTruthy();
  expect(screen.queryByText(/overhead reference|Only the design/)).toBeNull();
  expect(data.generate).not.toHaveBeenCalled();
  click('Confirm render · 312 credits');
  expect(data.generate).toHaveBeenCalledOnce();
});
it('reopens the newest view, flags changes and keeps the camera locked on regeneration', () => {
  const data = launch([latest, { ...latest, id: 'first', longitude: -114.0402 }]);
  expect(screen.getByText(/Design updated/)).toBeTruthy();
  click('Open 360°');
  expect(data.open).toHaveBeenCalledWith(latest);
  expect(data.generate).not.toHaveBeenCalled();
  click('Regenerate view');
  click(submit);
  expect(screen.queryByText('Isometric')).toBeNull();
  expect(data.generate).not.toHaveBeenCalled();
  click(confirm);
  expect(data.generate).toHaveBeenCalledWith(source, latest, 35, 360, 122);
});
it.each([[7, 20], [120, 80]])('preserves a %i m legacy view but limits regeneration to %i m', (altitude, expected) => {
  const view = { ...latest, altitude };
  const data = launch([view]);
  click('Open 360°');
  expect(data.open).toHaveBeenCalledWith(view);
  click('Regenerate view');
  expect((screen.getByLabelText('Camera height in metres') as HTMLInputElement).valueAsNumber).toBe(expected);
  click(submit);
  click(confirm);
  expect(vi.mocked(data.generate).mock.calls[0][2]).toBe(expected);
  expect(view.altitude).toBe(altitude);
});
it('blocks generation when the worker is disabled without falling back to exact captures', () => {
  const data = launch([], '', false);
  fireEvent.keyDown(screen.getByRole('application'), { key: 'Enter' });
  expect(screen.getByText(/currently unavailable/)).toBeTruthy();
  click('Generate 360°');
  expect(data.generate).not.toHaveBeenCalled();
});
it('does not reuse a prior pin when Add new view is pressed or generate during a save', () => {
  const data = launch([latest], 'Wait for the design to save.');
  click('Add new view');
  click(submit);
  expect(data.generate).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole('application'), { key: 'Enter' });
  expect(screen.getByText('Wait for the design to save.')).toBeTruthy();
  click(submit);
  expect(data.generate).not.toHaveBeenCalled();
});
