import { it, expect } from 'vitest';
import { Mesh, Raycaster, Vector3, Color, type Group } from 'three';
import { designModel, disposeModel } from './geometry';
import { defaults, validDesign, type ParkPlan } from './design';
import { composePark, scaleBoundary, parkDetail } from './hybridPark';
import { onMap, parkTrials } from './hybridSites';
import { clearance } from './parkFrame';
import { parkLayout } from './parkLayout';
import { fittedSite } from './parkSite';
import { parkPlanningFacts } from '../pickPlace/parkPlanningFacts';
import { buildGlbPark } from '../projectExport/glbParks';
import { glbProjector } from '../projectExport/glbGeometry';
import type { SiteZone } from '@/types';

function positions(group: Group) {
  return (group.children as Mesh[]).map((m) => m.geometry.attributes.position.array);
}

it.each(parkTrials)(
  '$style • $shape, reflow and restore',
  async ({ style, vertices }) => {
    const d = composePark(defaults.park as ParkPlan, style);
    expect(validDesign(d)).toBe(true);
    const coords = onMap(vertices);
    let base = 0;
    let anchor: number[] | undefined;
    for (const scale of [1, 0.75, 1.25]) {
      const scaled = scaleBoundary(coords, scale);
      if (typeof scaled === 'string') throw Error(scaled);
      const { coordinates, frame } = scaled;
      if (scale === 1) base = frame.area;
      expect(frame.area / base).toBeCloseTo(scale * scale, 4);
      const fit = parkLayout(d, frame);
      expect(fit.walks.length).toBeGreaterThanOrEqual(2);
      expect(fit.trees.length).toBeGreaterThan(0);
      // Signed distance from each walk centre line to its closest long edge.
      for (const [i, walk] of fit.walks.slice(0, 2).entries()) {
        const span = fit.ring.reduce((a, p) => (Math.abs(p[i]) > Math.abs(a) ? p[i] : a), 0);
        const u = Math.sign(span) * 6;
        const bend = d.path === 'curved' ? Math.min(2.4, frame.clearance * 0.12) : 0;
        const v = Math.sin((Math.PI * u) / Math.abs(span)) * bend;
        const measured = 2 * clearance(i === 0 ? [u, v] : [v, u], walk);
        expect(Math.abs(measured - d.pathWidth)).toBeLessThan(0.025);
      }
      expect(fit.beds.length).toBeGreaterThan(0);
      for (const pos of fit.trees) {
        expect(clearance(pos, fit.ring)).toBeGreaterThanOrEqual(1.499);
        for (const walk of fit.walks) expect(clearance(pos, walk)).toBeLessThan(-1.44);
      }
      for (const [x, z] of fit.seats)
        for (const walk of fit.walks) expect(clearance([x, z], walk)).toBeLessThan(-0.48);
      const zone = JSON.parse(
        JSON.stringify({
          zone_type: 'green_space',
          coordinates,
          properties: { studio_park_outline: true, studio_design: d },
        }),
      ) as SiteZone;
      const reopened = fittedSite(zone, [zone])!;
      expect(reopened.ring).toEqual(frame.ring);
      expect(parkPlanningFacts({ zone }).facts.find((f) => f.label === 'Amenities')?.value).toContain(
        d.pathWidth + ' m',
      );
      let previous = Infinity;
      for (const lod of [0, 1, 2, 3] as const) {
        const model = designModel(d, frame, lod);
        try {
          let worst = 0,
            triangles = 0,
            at = '';
          for (const mesh of model.children as Mesh[]) {
            const g = mesh.geometry,
              v = g.attributes.position;
            expect(g.attributes.color.count).toBe(v.count);
            triangles += g.index!.count / 3;
            for (let i = 0; i < v.count; i++) {
              const distance = clearance([v.getX(i), v.getZ(i)], frame.ring);
              if (Math.min(distance, v.getY(i) + 0.2) < worst)
                at = [v.getX(i), v.getY(i), v.getZ(i), distance].join(',');
              worst = Math.min(worst, distance, v.getY(i) + 0.2);
            }
          }
          expect(
            worst,
            'outside footprint or below base at ' + scale + ' / LOD' + lod + ' ' + at,
          ).toBeGreaterThan(-0.002);
          expect(model.children.length).toBeLessThanOrEqual(3);
          expect(triangles).toBeLessThan(previous);
          previous = triangles;
          if (lod === 0) {
            // Regression for turf bleeding through the path. Each sample on the
            // crossing must hit just one surface at grade, and it must be paving.
            for (const [i, walk] of fit.walks.slice(0, 2).entries()) {
              const span = walk.reduce((a, p) => (Math.abs(p[i]) > Math.abs(a) ? p[i] : a), 0);
              const bend = d.path === 'curved' ? Math.min(2.4, frame.clearance * 0.12) : 0;
              let samples = 0;
              for (let step = 8.87; step < Math.abs(span) - 0.27; step += 1.67) {
                const u = step * Math.sign(span),
                  v = Math.sin((Math.PI * u) / Math.abs(span)) * bend;
                const point: [number, number] = i === 0 ? [u, v] : [v, u];
                if (clearance(point, walk) < 0.2) continue;
                const ray = new Raycaster(
                  new Vector3(point[0] + frame.court[0], 0.032, point[1] + frame.court[1]),
                  new Vector3(0, -1, 0),
                  0,
                  0.025,
                );
                const hits = ray.intersectObjects(model.children);
                expect(hits.length).toBe(1);
                const item = hits[0];
                const colour = (item.object as Mesh).geometry.getAttribute('color');
                expect(new Color().fromBufferAttribute(colour, item.face!.a).getHexString()).toEqual(
                  d.colour.slice(1),
                );
                samples++;
              }
              expect(samples).toBeGreaterThan(0);
            }
            // Compare the actual landmark vertices after removing the parcel translation.
            const feature: number[] = [];
            for (const mesh of model.children as Mesh[]) {
              const v = mesh.geometry.attributes.position;
              for (let i = 0; i < v.count; i++) {
                const x = v.getX(i) - frame.court[0],
                  z = v.getZ(i) - frame.court[1];
                if (v.getY(i) > 0.12 && Math.hypot(x, z) < 4.5) feature.push(x, v.getY(i), z);
              }
            }
            expect(feature.length).toBeGreaterThan(200);
            anchor ??= feature;
            expect(feature.length).toBe(anchor.length);
            const fixed = anchor;
            expect(feature.every((v, i) => Math.abs(v - fixed[i]) < 0.00001)).toBe(true);

            const glb = await buildGlbPark(zone, glbProjector(frame.center), async () => {
              throw Error('unexpected asset');
            });
            const restored = glb.object!.children[0] as Group;
            const expected = positions(model);
            expect(
              positions(restored).every(
                (a, i) => a.length === expected[i].length && a.every((v, j) => v === expected[i][j]),
              ),
            ).toBe(true);
            disposeModel(restored);
          }
        } finally {
          disposeModel(model);
        }
      }
    }
  },
  30000,
);
it('rejects invalid edits and keeps legacy designs separate', () => {
  const d = defaults.park as ParkPlan;
  expect(validDesign({ ...d, hybrid7: 'unknown' })).toBe(false);
  expect(validDesign({ ...composePark(d, 'pond'), hybrid7: 'constructor' })).toBe(false);
  expect(() => designModel(composePark(d, 'pond'))).toThrow(/boundary/);
  expect(
    typeof scaleBoundary(
      onMap([
        [0, 0],
        [24, 0],
        [24, 11],
        [0, 11],
      ]),
      0.75,
    ),
  ).toBe('string');
  expect(
    typeof scaleBoundary(
      onMap([
        [0, 0],
        [180, 0],
        [180, 60],
        [0, 60],
      ]),
      1.25,
    ),
  ).toBe('string');
});

it('switches level only beyond the camera tolerance band', () => {
  expect(parkDetail(30, 1)).toBe(0);
  expect(parkDetail(269, 0)).toBe(0);
  expect(parkDetail(301, 0)).toBe(1);
  expect(parkDetail(651, 1)).toBe(1);
  expect(parkDetail(800, 1)).toBe(2);
  expect(parkDetail(1750, 2)).toBe(3);
  expect(parkDetail(1300, 3)).toBe(3);
  expect(parkDetail(181, 3)).toBe(0);
});

it('replans every style on every outline with independent axis changes', () => {
  for (const { vertices } of parkTrials) {
    for (const [w, h] of [
      [0.75, 1],
      [1, 0.75],
      [1.25, 1],
      [1, 1.25],
      [0.75, 1.25],
      [1.25, 0.75],
    ]) {
      const trial = scaleBoundary(onMap(vertices.map(([x, z]) => [x * w, z * h])), 1);
      if (typeof trial === 'string') throw Error(trial);
      for (const { style } of parkTrials) {
        const recipe = composePark(defaults.park as ParkPlan, style);
        const fit = parkLayout(recipe, trial.frame);
        expect(fit.walks.length).toBeGreaterThanOrEqual(2);
        expect(fit.trees.every((p) => clearance(p, fit.ring) > 1.49)).toBe(true);
        expect(fit.seats.every(([x, z]) => clearance([x, z], fit.ring) > 0.999)).toBe(true);
      }
    }
  }
}, 30000);

it('builds distinct geometry from custom landscape fields on the same boundary', () => {
  const trial = scaleBoundary(onMap(parkTrials[0].vertices), 1);
  if (typeof trial === 'string') throw Error(trial);
  const source = composePark(defaults.park as ParkPlan, 'parterre');
  const plan: ParkPlan = {
    ...source,
    hybrid7: 'custom',
    centre: 'rill',
    path: 'curved',
    trees: 11,
    benches: 3,
    landscape: { ...source.landscape!, outline: Array.from({ length: 32 }, (_, i) => 51 + i) },
  };
  const a = designModel(plan, trial.frame);
  const b = designModel({ ...plan, centre: 'pavilion', path: 'loop', trees: 5 }, trial.frame);
  try {
    expect(a.userData.landscape).toBe('custom');
    expect(positions(a).map((p) => p.length)).not.toEqual(positions(b).map((p) => p.length));
  } finally {
    disposeModel(a);
    disposeModel(b);
  }
});
