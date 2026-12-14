import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MapCleanupControls } from './MapCleanupControls';
import { cleanupHidesMore } from './mapCleanup';
import type { MapCleanupBox } from './mapCleanup';

it('keeps picked edits local until applied and can restore the original map fragment', async () => {
  const box: MapCleanupBox = { id: 'one', lng: -114, lat: 51, altitude: 1051,
    width: 4, depth: 4, height: 3, yaw: 0, enabled: true };
  const save = vi.fn().mockResolvedValue(undefined), draft = vi.fn(), pick = vi.fn();
  const props = { boxes: [], draft: box, picking: false, onDraft: draft, onPick: pick,
    onSave: save, onClose: vi.fn() };
  const { rerender } = render(<MapCleanupControls {...props} />);
  expect(save).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText('Box width (m)'), { target: { value: '5' } });
  expect(draft).toHaveBeenLastCalledWith({ ...box, width: 5 });
  fireEvent.click(screen.getByRole('button', { name: 'Apply cleanup' }));
  expect(save).not.toHaveBeenCalled();
  expect(screen.getByRole('alertdialog', { name: 'Confirm map cleanup' })).toHaveTextContent('A version of the project is saved first');
  fireEvent.click(screen.getByRole('button', { name: 'Yes, hide this fragment' }));
  await waitFor(() => expect(save).toHaveBeenCalledWith([box]));
  rerender(<MapCleanupControls {...props} boxes={[box]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Restore fragment 1' }));
  await waitFor(() => expect(save).toHaveBeenLastCalledWith([{ ...box, enabled: false }]));
});

it('lets the operator cancel a pending pick', () => {
  const pick = vi.fn();
  render(<MapCleanupControls boxes={[]} draft={null} picking onDraft={vi.fn()} onPick={pick} onSave={vi.fn()} onClose={vi.fn()} />);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel pick' }));
  expect(pick).toHaveBeenCalledWith(false);
  expect(screen.queryByRole('button', { name: 'Apply cleanup' })).toBeNull();
});

it('refuses an oversized box instead of cutting a large part of the city', () => {
  render(<MapCleanupControls boxes={[]} draft={{ id: 'one', lng: -114, lat: 51,
    altitude: 1051, width: 200, depth: 4, height: 3, yaw: 0, enabled: true }}
    picking={false} onDraft={vi.fn()} onPick={vi.fn()} onSave={vi.fn()} onClose={vi.fn()} />);
  expect((screen.getByRole('button', { name: 'Apply cleanup' }) as HTMLButtonElement).disabled).toBe(true);
});

it('offers an obvious Undo that puts the previous cleanups back', async () => {
  const box: MapCleanupBox = { id: 'one', lng: -114, lat: 51, altitude: 1051, width: 4, depth: 4, height: 3, yaw: 0, enabled: true };
  const save = vi.fn().mockResolvedValue(undefined);
  render(<MapCleanupControls boxes={[]} draft={box} picking={false} onDraft={vi.fn()} onPick={vi.fn()} onSave={save} onClose={vi.fn()} />);
  expect(screen.getByText(/like a clipping box in CAD/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Apply cleanup' }));
  fireEvent.click(screen.getByRole('button', { name: 'Yes, hide this fragment' }));
  const undo = await screen.findByRole('button', { name: 'Undo' });
  fireEvent.click(undo);
  await waitFor(() => expect(save).toHaveBeenLastCalledWith([]));
});

it('asks for an automatic version only when more of the map would be hidden', () => {
  const box: MapCleanupBox = { id: 'one', lng: -114, lat: 51, altitude: 1051, width: 4, depth: 4, height: 3, yaw: 0, enabled: true };
  expect(cleanupHidesMore([], [box])).toBe(true);
  expect(cleanupHidesMore([box], [{ ...box, width: 6 }])).toBe(true);
  expect(cleanupHidesMore([{ ...box, enabled: false }], [box])).toBe(true);
  expect(cleanupHidesMore([box], [{ ...box, enabled: false }])).toBe(false);
  expect(cleanupHidesMore([box], [])).toBe(false);
  expect(cleanupHidesMore([box], [box])).toBe(false);
});

it('keeps the draft and offers Undo only for a saved change, including after a failed Undo', async () => {
  const box: MapCleanupBox = { id: 'one', lng: -114, lat: 51, altitude: 1051, width: 4, depth: 4, height: 3, yaw: 0, enabled: true };
  const save = vi.fn().mockRejectedValueOnce(new Error('Version unavailable')).mockResolvedValueOnce(undefined)
    .mockRejectedValueOnce(new Error('Restore interrupted')).mockResolvedValueOnce(undefined);
  const props = { boxes: [], draft: box, picking: false, onDraft: vi.fn(), onPick: vi.fn(), onSave: save, onClose: vi.fn() };
  const view = render(<MapCleanupControls {...props} />);
  const confirm = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Apply cleanup' }));
    fireEvent.click(screen.getByRole('button', { name: 'Yes, hide this fragment' }));
  };
  confirm();
  await screen.findByText('Version unavailable');
  expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  expect(screen.getByLabelText('Box width (m)')).toHaveValue(4);
  confirm();
  await screen.findByText('Cleanup saved.');
  view.rerender(<MapCleanupControls {...props} boxes={[box]} />);
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await screen.findByText('Restore interrupted');
  fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
  await screen.findByText(/Undone/);
  expect(save.mock.calls.map(([boxes]) => boxes)).toEqual([[box], [box], [], []]);
  expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
});
