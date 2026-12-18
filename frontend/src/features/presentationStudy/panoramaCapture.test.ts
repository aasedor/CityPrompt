import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
import type { IsometricSource } from './isometricScene';
import { capture360 } from './panoramaCapture';

const engine = vi.hoisted(() => ({ prepare: vi.fn(), render: vi.fn(), dispose: vi.fn() }));
vi.mock('./isometricScene', () => ({ createIsometricScene: () => engine }));
vi.mock('@/services/api', () => ({ api: {} }));

const options = {
  version: 3,
  style: 'documentary',
  source_fov: 104,
  accepted_credits: 156,
  longitude: -114.06,
  latitude: 51.04,
  altitude: 40,
  elevation: 1030,
  span: 120,
  bearing: 40,
  design: '1'.repeat(64),
} as const;
const source = (progress = 1) =>
  ({
    renderer: { domElement: document.body },
    tiles: { loadProgress: progress, getAttributions: () => [{ type: 'string', value: 'Map attribution' }] },
  }) as unknown as IsometricSource;

describe('paid 360° source capture', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    let index = 0;
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      cb(new Blob([new Uint8Array(++index)], { type: 'image/jpeg' }));
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    vi.useRealTimers();
  });

  it.each([undefined, 'wide-tiles-1'] as const)('captures six fixed pairs without overhead for %s', async (context) => {
    const result = capture360(source(), { ...options, context }, new AbortController().signal, vi.fn());
    await vi.runAllTimersAsync();
    const { capture, frames } = await result;
    expect(capture.sizes).toEqual([
      ...Array.from({ length: 12 }, (_, i) => i + 1),
      ...Array(6).fill((1536 * 1536) / 8),
    ]);
    expect(capture.attribution).toBe('Map attribution');
    expect(frames).toHaveLength(18);
    expect(engine.render).toHaveBeenCalledTimes(6);
    const positions = new Set();
    for (const [view, size, compare, moving, config] of engine.render.mock.calls) {
      expect(view.documentary).toBe(true);
      expect(size).toEqual({ width: 1536, height: 1536 });
      expect(compare).toBe(true);
      expect(moving).toBe(false);
      const camera = new PerspectiveCamera();
      expect(config.designMask).toHaveLength((1536 * 1536) / 8);
      config.pose(camera);
      expect(camera.fov).toBe(104);
      positions.add(camera.position.toArray().join(','));
    }
    expect(positions.size).toBe(1);
    expect(engine.dispose).toHaveBeenCalledOnce();
  });

  it('keeps the six poses fixed and appends a north-up context image after the masks', async () => {
    const result = capture360(
      source(), { ...options, context: 'wide-overhead-1' }, new AbortController().signal, vi.fn(),
    );
    await vi.runAllTimersAsync();
    const { capture, frames } = await result;
    expect(capture.sizes).toEqual([
      ...Array.from({ length: 12 }, (_, i) => i + 1),
      ...Array(6).fill((1536 * 1536) / 8),
      13,
    ]);
    expect(frames).toHaveLength(19);
    const shots = engine.render.mock.calls;
    expect(shots).toHaveLength(7);
    const [, size, compare, , config] = shots[6];
    expect(size).toEqual({ width: 1024, height: 1024 });
    expect(compare).toBe(false);
    expect(config.designMask).toBeUndefined();
    const overhead = new PerspectiveCamera();
    const down = new PerspectiveCamera();
    shots[5][4].pose(down);
    config.pose(overhead);
    expect(overhead.fov).toBe(90);
    expect(overhead.position.distanceTo(down.position)).toBeCloseTo(300 - options.altitude);
    expect(overhead.quaternion.angleTo(down.quaternion)).toBeCloseTo(0);
    expect(engine.dispose).toHaveBeenCalledOnce();
  });

  it('aborts before submission if the map never finishes loading', async () => {
    const result = capture360(source(0.5), options, new AbortController().signal, vi.fn());
    const failed = expect(result).rejects.toThrow('No credits were used');
    await vi.runAllTimersAsync();
    await failed;
    expect(engine.render).not.toHaveBeenCalled();
    expect(engine.dispose).toHaveBeenCalledOnce();
  });
});
