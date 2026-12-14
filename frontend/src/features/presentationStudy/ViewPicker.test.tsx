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
function launch(views: Saved360[] = [], reason = '') {
  const data = {
    views,
    design: 'current',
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
const submit = 'Generate 360° · 0 credits';
it('starts with a map, requires a camera and confirms both free styles before capture', () => {
  const data = launch();
  click(submit);
  expect(data.generate).not.toHaveBeenCalled();
  fireEvent.keyDown(screen.getByRole('application'), { key: 'Enter' });
  fireEvent.change(screen.getByLabelText('Camera height in metres'), { target: { value: '17.5' } });
  click('Isometric');
  expect(data.generate).not.toHaveBeenCalled();
  click(submit);
  expect(data.generate).toHaveBeenCalledWith(
    source,
    expect.objectContaining({ latitude: expect.closeTo(51, 5) }),
    'isometric',
    17.5,
    expect.any(Number),
    expect.any(Number),
  );
});
it('reopens the newest view, flags changes and keeps the camera locked on regeneration', () => {
  const data = launch([latest, { ...latest, id: 'first', longitude: -114.0402 }]);
  expect(screen.getByText(/Design updated/)).toBeTruthy();
  click('Open 360°');
  expect(data.open).toHaveBeenCalledWith(latest);
  expect(data.generate).not.toHaveBeenCalled();
  click('Regenerate view');
  click(submit);
  expect(data.generate).toHaveBeenCalledWith(source, latest, 'isometric', 35, 360, 122);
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
it('deletes a saved view only after confirmation and reports a failed delete', async () => {
  const data = launch([latest]);
  const remove = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(true);
  Object.assign(data, { remove, removing: false });
  click('Delete view');
  expect(remove).not.toHaveBeenCalled();
  click('Keep view');
  expect(screen.queryByRole('group', { name: 'Confirm delete' })).toBeNull();
  click('Delete view');
  click('Yes, delete');
  expect(remove).toHaveBeenCalledWith(latest);
  expect(await screen.findByRole('alert')).toBeTruthy();
  click('Yes, delete');
  expect(remove).toHaveBeenCalledTimes(2);
  await vi.waitFor(() => expect(screen.queryByRole('group', { name: 'Confirm delete' })).toBeNull());
});
it('offers no delete to viewers', () => {
  const data = { views: [latest], design: 'current', open: vi.fn(), generate: vi.fn(), setLive: vi.fn() } as unknown as Views360;
  render(<ViewPicker source={source} title="My project" data={data} onClose={vi.fn()} reason="" canEdit={false} />);
  expect(screen.queryByRole('button', { name: 'Delete view' })).toBeNull();
});
