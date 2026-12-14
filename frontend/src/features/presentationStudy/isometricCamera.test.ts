import { describe, expect, it } from 'vitest';
import { OrthographicCamera, PerspectiveCamera, Vector3 } from 'three';
import type { SiteZone } from '@/types';
import {
  groundAt,
  initialView,
  ISO_TILT,
  move,
  orbit,
  projectFrame,
  setCamera,
  wheelFactor,
  zoom,
} from './isometricCamera';

const home = { longitude: -114.05, latitude: 51.04, height: 1040 };
const zone = (x: number, id: string) =>
  ({
    id,
    zone_type: 'site_boundary',
    coordinates: [
      [x, 51.04],
      [x + 0.001, 51.04],
      [x + 0.001, 51.041],
    ],
    is_active_boundary: id === 'first',
    properties: { site_boundary_role: id === 'second' ? 'additional' : undefined },
  }) as SiteZone;
const frame = projectFrame([zone(-114.05, 'first'), zone(-114.045, 'second'), zone(-119, 'inactive')], home);
const size = { width: 1440, height: 900 };

it('frames the current parcels including additional sites, ignoring inactive historic boundaries', () => {
  expect(frame.extent).toBeGreaterThan(350);
  expect(frame.extent).toBeLessThan(390);
  const empty = projectFrame([], home);
  expect(initialView(empty, size).width).toBeGreaterThan(0);
  expect(frame.centre.distanceTo(empty.centre)).toBeGreaterThan(200);
});
it('normalizes the wheel like the editor and boosts small trackpad deltas', () => {
  expect(wheelFactor(100, 0)).toBeCloseTo(wheelFactor(25, 0));
  expect(wheelFactor(3, 1)).toBeCloseTo(wheelFactor(120, 0));
  expect(wheelFactor(-100, 0) * wheelFactor(100, 0)).toBeCloseTo(1);
});
it('projects all three local axes at equal scale in isometric', () => {
  const camera = new OrthographicCamera();
  setCamera(camera, { ...initialView(frame, size), documentary: false }, frame, size);
  const origin = frame.centre.clone().project(camera);
  const projected = [frame.east, frame.north, frame.up].map((axis) => {
    const d = frame.centre.clone().addScaledVector(axis, 10).project(camera).sub(origin);
    return Math.hypot(d.x * size.width, d.y * size.height);
  });
  expect(Math.max(...projected) - Math.min(...projected)).toBeLessThan(1e-5);
});
describe.each([true, false])('Documentary projection %s', (documentary) => {
  const view = { ...initialView(frame, size), documentary };
  const p = { x: 840, y: 360 };
  it('orbits in CityPrompt directions, keeping the selected point on a roof under the pointer', () => {
    const camera = documentary ? new PerspectiveCamera() : new OrthographicCamera();
    const point = groundAt(view, size, p, 38);
    const next = orbit(view, size, p, 90, 30, 38);
    expect(next.bearing - view.bearing).toBeCloseTo(36);
    expect(next.tilt).toBeCloseTo(ISO_TILT + 12);
    setCamera(camera, next, frame, size);
    const actual = new Vector3(point.x, point.y, 38).applyMatrix4(frame.groundToWorld).project(camera);
    expect(((1 + actual.x) * size.width) / 2).toBeCloseTo(p.x);
    expect(((1 - actual.y) * size.height) / 2).toBeCloseTo(p.y);
  });
  it('retains the ground anchor through panning and zoom', () => {
    const a = groundAt(view, size, p);
    const b = groundAt(zoom(view, size, p, 0.61, 5000), size, p);
    const c = groundAt(move(view, size, p, { x: 40, y: 50 }), size, { x: 40, y: 50 });
    for (const test of [b, c]) {
      expect(test.x).toBeCloseTo(a.x);
      expect(test.y).toBeCloseTo(a.y);
    }
  });
});
