import { describe, it, expect } from 'vitest';
import { frameFor, origin, panFocus, pickSite, projectSite, tilt } from './axonCamera';
import { district } from './district';
import { places, overviewCamera } from './places';
import { lens, rad } from './sphere';

describe('Bow River parallel projection', () => {
  it('can cancel the standalone study before it downloads any district meshes', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(district(document.createElement('canvas'), controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });
  it('foreshortens all three axes equally on a diagonal bearing', () => {
    const frame = frameFor({ ...overviewCamera, yaw: 225 }, origin, 2);
    const a = frame.yaw * rad;
    const east = Math.hypot(Math.cos(a), Math.sin(a) * Math.sin(tilt));
    const north = Math.hypot(Math.sin(a), Math.cos(a) * Math.sin(tilt));
    expect(frame.yaw).toBe(225);
    expect(east).toBeCloseTo(north, 8);
    expect(east).toBeCloseTo(Math.cos(tilt), 8);
  });
  it('keeps a constant scale through depth and tracks plan anchors through pan', () => {
    const frame = frameFor(overviewCamera, origin, 2);
    const translate = (x: number, y: number) => projectSite({ ...frame, x, y }, 'Grand Central');
    const a = translate(20, 20),
      b = translate(200, 200);
    const c = translate(70, 20),
      d = translate(250, 200);
    expect(c.x - a.x).toBeCloseTo(d.x - b.x, 8);
    expect(c.y - a.y).toBeCloseTo(d.y - b.y, 8);
    const target = projectSite(frame, 'Grand Central');
    const focus = panFocus(origin, frame, 0.02, -0.03);
    const shifted = projectSite(frameFor(overviewCamera, focus, 2), 'Grand Central');
    expect(shifted.x - target.x).toBeCloseTo(0.02, 7);
    expect(shifted.y - target.y).toBeCloseTo(-0.03, 7);
  });
  for (const aspect of [0.46, 1, 2, 3]) {
    it(
      'keeps the same bearing as Documentary and a steady scale through a full turn at aspect ' + aspect,
      () => {
        [overviewCamera, ...places].forEach((camera, index) => {
          const focus = { ...origin, index };
          const start = frameFor(camera, focus, aspect);
          for (let yaw = 0; yaw < 360; yaw += 5) {
            const frame = frameFor({ ...camera, yaw }, focus, aspect);
            expect(frame.yaw).toBe(yaw);
            expect(frame.width).toBeCloseTo(start.width, 6);
            const closer = frameFor({ ...camera, yaw, fov: 44 }, focus, aspect);
            expect(closer.x).toBeCloseTo(frame.x, 6);
            expect(closer.y).toBeCloseTo(frame.y, 6);
          }
        });
      },
    );
    it(
      'makes the central landmark follow the drag and matches the Documentary zoom at aspect ' + aspect,
      () => {
        const start = frameFor(overviewCamera, origin, aspect);
        const point = (yaw: number, pitch: number) =>
          projectSite(frameFor({ ...overviewCamera, yaw, pitch }, origin, aspect), 'Overview');
        const { yaw, pitch, fov } = overviewCamera;
        expect(point(yaw - 5, pitch).x).toBeGreaterThan(0.51);
        expect(point(yaw + 5, pitch).x).toBeLessThan(0.49);
        expect(point(yaw, pitch - 4).y).toBeLessThan(0.49);
        expect(point(yaw, pitch + 4).y).toBeGreaterThan(0.51);
        const zoom = frameFor({ ...overviewCamera, fov: fov * 0.82 }, origin, aspect);
        expect(zoom.width / start.width).toBeCloseTo(
          lens(fov * 0.82, aspect, 1)[0] / lens(fov, aspect, 1)[0],
        );
        expect(zoom.x).toBeCloseTo(start.x);
        expect(zoom.y).toBeCloseTo(start.y);
      },
    );
    it('keeps all nine destinations selectable at aspect ' + aspect, () => {
      places.forEach((place, i) => {
        const f = frameFor(place, { ...origin, index: i + 1 }, aspect);
        const p = projectSite(f, place.name);
        expect(
          [p.x, p.y].every((n) => n > 0 && n < 1),
          place.name,
        ).toBe(true);
        expect(pickSite(f, p.x, p.y)?.name).toBe(place.name);
      });
    });
  }
});
