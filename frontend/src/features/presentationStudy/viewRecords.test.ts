import { describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import type { SiteZone } from '@/types';
import { frameIndex, latestPins, pinNumber, unpack, designKey, type Saved360 } from './viewRecords';
import { pinFrame, worldPin, localPin, look } from './panoramaCapture';

vi.mock('@/services/api', () => ({ api: {} }));
const pin = { longitude: -114.12, latitude: 51.022 };
const frame = pinFrame(pin, 1030, 300);
const view = (id: string, lon = pin.longitude) => ({ ...pin, id, longitude: lon }) as Saved360;
describe('project viewpoint history', () => {
  it('keeps only the latest version on the map, with stable numbers and earlier versions in the tray', () => {
    const all = [view('v2'), view('other', -114.13), view('v1')];
    expect(latestPins(all).map((item) => item.id)).toEqual(['v2', 'other']);
    expect(all.map((item) => pinNumber(all, item))).toEqual([1, 2, 1]);
    expect(all).toHaveLength(3);
  });
  it('tracks geometry, detail revisions and models, ignoring tickets and unrelated project timestamps', () => {
    const site = { id: 's', coordinates: [[0, 1]], properties: { b: 1, a: 2 } } as unknown as SiteZone;
    const buildings = [
      { id: 'a', project_id: 'p', model_url: '/a.glb?asset_ticket=old', created_at: 'today' },
    ];
    const first = designKey([site], buildings, 1);
    expect(
      designKey(
        [{ ...site, updated_at: 'later', properties: { a: 2, b: 1 } } as unknown as SiteZone],
        [{ ...buildings[0], model_url: '/a.glb?asset_ticket=new' }],
        1,
      ),
    ).toBe(first);
    expect(designKey([{ ...site, coordinates: [[0, 2]] }], buildings, 1)).not.toBe(first);
    expect(designKey([site], buildings, 2)).not.toBe(first);
    expect(designKey([site], [{ ...buildings[0], model_url: '/b.glb' }], 1)).not.toBe(first);
  });
  it('maps every pin back to the same ground point after zoom and pan', () => {
    for (const [x, y] of [
      [0, 0],
      [120, -170],
      [-450, 250],
    ]) {
      const at = localPin(frame, worldPin(frame, x, y), 1030);
      expect(at.x).toBeCloseTo(x, 4);
      expect(at.y).toBeCloseTo(y, 4);
    }
  });
});
describe('panorama geometry and comparison', () => {
  it('locks all six axes and common borders to one eye, including the poles and wrap', () => {
    const corners = new Map<string, number>();
    const eye = frame.centre.clone().addScaledVector(frame.up, 120);
    const axes = [
      frame.north,
      frame.east,
      frame.north.clone().negate(),
      frame.east.clone().negate(),
      frame.up,
      frame.up.clone().negate(),
    ];
    for (let i = 0; i < 6; i++) {
      const cam = new PerspectiveCamera();
      look(cam, frame, 120, i);
      expect(cam.position.distanceTo(eye)).toBeLessThan(1e-6);
      expect(cam.getWorldDirection(new Vector3()).dot(axes[i])).toBeCloseTo(1, 7);
      for (const x of [-1, 1])
        for (const y of [-1, 1]) {
          const key = new Vector3(x, y, 0)
            .unproject(cam)
            .sub(eye)
            .normalize()
            .toArray()
            .map((n) => n.toFixed(5))
            .join(',');
          corners.set(key, 1 + (corners.get(key) ?? 0));
        }
    }
    expect(corners.size).toBe(8);
    expect([...corners.values()].every((count) => count === 3)).toBe(true);
  });
  it('selects two distinct images at every angle and rejects incomplete packages', () => {
    const indices = new Set<number>();
    for (const style of ['documentary', 'isometric'] as const) {
      const count = style === 'documentary' ? 6 : 24;
      for (let i = 0; i < count; i++) {
        const proposed = frameIndex(style, i, false),
          existing = frameIndex(style, i, true);
        expect(existing).toBe(proposed + 1);
        expect(frameIndex(style, i - count, false)).toBe(proposed);
        indices.add(proposed);
        indices.add(existing);
      }
    }
    expect([...indices]).toEqual(Array.from({ length: 60 }, (_, i) => i + 1));
    const bytes = new Blob([new Uint8Array(122)]);
    expect(unpack(bytes, Array(61).fill(2))).toHaveLength(61);
    expect(() => unpack(bytes, Array(61).fill(1))).toThrow('Incomplete');
    expect(() => unpack(bytes, [122])).toThrow('Incomplete');
    const paid = new Blob([new Uint8Array(26)]);
    expect(unpack(paid, Array(13).fill(2), 2)).toHaveLength(13);
    expect(() => unpack(bytes, Array(61).fill(2), 2)).toThrow('Incomplete');
    expect(() => unpack(paid, Array(13).fill(2), 1)).toThrow('Incomplete');
  });
});
