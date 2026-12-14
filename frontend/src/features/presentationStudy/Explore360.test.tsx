import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import Explore360, { type ExploreSession } from './Explore360';

const controls = vi.hoisted(() => ({
  setDocumentary: vi.fn(),
  setCompare: vi.fn(),
  setSplit: vi.fn(),
  act: vi.fn(),
  dispose: vi.fn(),
}));
const mount = vi.hoisted(() => vi.fn(() => controls));
vi.mock('./isometricControls', () => ({ mountIsometric: mount }));

const original = Object.getOwnPropertyDescriptors(HTMLDialogElement.prototype);
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  for (const key of ['showModal', 'close'] as const) {
    if (original[key]) Object.defineProperty(HTMLDialogElement.prototype, key, original[key]);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, key);
  }
});
function open() {
  const dropPin = vi.fn(),
    close = vi.fn(),
    saved = vi.fn();
  const source = {
    zones: [],
    longitude: -114,
    latitude: 51,
    height: 1000,
    dropPin,
  } as unknown as ExploreSession;
  render(<Explore360 title="Class project" source={source} onClose={close} onSaved={saved} />);
  return { dropPin, close, saved };
}
it('keeps one viewer, camera and split through style changes', () => {
  open();
  const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
  click('Before / after');
  const divider = screen.getByRole('slider', { name: /Existing share/ });
  fireEvent.change(divider, { target: { value: '31' } });
  click('Isometric');
  expect(controls.setDocumentary).toHaveBeenCalledWith(false);
  click('Documentary');
  expect(controls.setDocumentary).toHaveBeenLastCalledWith(true);
  expect(controls.setCompare).toHaveBeenCalledTimes(1);
  expect(controls.setSplit).toHaveBeenCalledWith(31);
  expect(divider.getAttribute('aria-valuetext')).toBe('31% existing, 69% proposed');
  expect(mount).toHaveBeenCalledTimes(1);
  expect(controls.act).not.toHaveBeenCalled();
  cleanup();
  expect(controls.dispose).toHaveBeenCalledTimes(1);
});
it('hands off to the original pin and saved comparison actions', () => {
  const { dropPin, close, saved } = open();
  fireEvent.click(screen.getByRole('button', { name: 'Saved views' }));
  expect(saved).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button', { name: 'Drop pin' }));
  expect(close).toHaveBeenCalledOnce();
  expect(dropPin).toHaveBeenCalledOnce();
});
