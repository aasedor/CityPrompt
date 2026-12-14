import { describe, it, expect } from 'vitest';
import { frameFor, origin, panFocus, pickSite, projectSite, tilt } from './axonCamera';
import { places, overviewCamera } from './places';
import { rad } from './sphere';

describe('Bow River parallel projection', () => {
  it('foreshortens all three axes equally from the starting corner', () => {
    const frame = frameFor(overviewCamera, origin, 2);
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
