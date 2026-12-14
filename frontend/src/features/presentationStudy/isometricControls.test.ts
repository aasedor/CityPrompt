import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Mesh, Scene } from 'three';
import { projectFrame, type View } from './isometricCamera';
import { mountIsometric } from './isometricControls';
import type { IsometricSource } from './isometricScene';

const output = vi.hoisted(() => ({
  render: vi.fn(),
  heightAt: vi.fn(() => 2),
  dispose: vi.fn(),
}));
vi.mock('./isometricScene', () => ({ createIsometricScene: () => output }));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function mount() {
  const stage = document.createElement('div');
  Object.defineProperties(stage, { clientWidth: { value: 900 }, clientHeight: { value: 600 } });
  stage.setPointerCapture = vi.fn();
  const scene = new Scene();
  const source = { scene, tiles: null, longitude: -114, latitude: 51, height: 1040 } as IsometricSource;
  const controls = mountIsometric(source, projectFrame([], source), stage, [], vi.fn(), () => {
    throw Error('Unexpected render failure');
  });
  const frame = () => {
    vi.advanceTimersByTime(25);
    return output.render.mock.lastCall![0] as View;
  };
  const pointer = (type: string, x: number, id = 1, button = 0) => {
    const e = new MouseEvent(type, { clientX: x, clientY: 300, button });
    Object.defineProperty(e, 'pointerId', { value: id });
    stage.dispatchEvent(e);
  };
  return { stage, scene, controls, frame, pointer };
}

it('picks the correct depth buffer and keeps the camera and split when switching lenses', () => {
  const { controls, frame, pointer, stage } = mount();
  controls.setCompare(true);
  controls.setSplit(30);
  const start = frame();
  for (const x of [250, 300]) {
    pointer('pointerdown', x, 1, 2);
    expect(output.heightAt).toHaveBeenLastCalledWith(expect.anything(), expect.anything(), x < 270);
    pointer('pointermove', x + 45);
    pointer('pointerup', x + 45);
  }
  stage.dispatchEvent(new WheelEvent('wheel', { clientX: 450, clientY: 300, deltaY: -100 }));
  const moved = frame();
  expect(moved.width).toBeLessThan(start.width);
  expect(moved.bearing).toBeGreaterThan(start.bearing);
  controls.setDocumentary(false);
  expect(frame()).toEqual({ ...moved, documentary: false });
  expect(output.render.mock.lastCall![2]).toBe(true);
  controls.dispose();
});
it('distinguishes a pinch from an orbit and lets the remaining finger pan', () => {
  const { controls, frame, pointer } = mount();
  const start = frame();
  pointer('pointerdown', 350);
  pointer('pointerdown', 550, 2);
  pointer('pointermove', 650, 2);
  const pinched = frame();
  expect(pinched.width).toBeCloseTo((start.width * 2) / 3);
  expect(pinched.bearing).toBe(start.bearing);
  pointer('pointercancel', 650, 2);
  pointer('pointermove', 390);
  expect(frame().x).not.toBe(pinched.x);
  controls.dispose();
});
it('refreshes after late models arrive, avoids idle readbacks and releases pending work on exit', () => {
  const { controls, frame, scene, stage } = mount();
  frame();
  vi.advanceTimersByTime(2400);
  expect(output.render).toHaveBeenCalledTimes(1);
  scene.add(new Mesh());
  vi.advanceTimersByTime(1300);
  expect(output.render).toHaveBeenCalledTimes(2);
  controls.setTilt(60);
  controls.dispose();
  stage.dispatchEvent(new KeyboardEvent('keydown', { key: 'e' }));
  vi.advanceTimersByTime(3000);
  expect(output.render).toHaveBeenCalledTimes(2);
  expect(output.dispose).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
