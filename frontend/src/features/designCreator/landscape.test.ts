import { expect, it } from 'vitest';
import { Box3, Mesh, Raycaster, Vector3, type Group } from 'three';
import type { SiteZone } from '@/types';
import { rectangleAt } from '../pickPlace/geometry';
import { parkPlacementDraft, placementDraftProperties } from '../pickPlace/generatedPlacement';
import { parkPlanningFacts } from '../pickPlace/parkPlanningFacts';
import { buildGlbPark } from '../projectExport/glbParks';
import { glbProjector } from '../projectExport/glbGeometry';
import { defaults, readBrief, validDesign, type ParkPlan } from './design';
import { designModel, disposeModel } from './geometry';
import { bedCurve, defaultLandscape, panelOutline, hedges, paths, waterFeatures } from './landscape';
import { bronze } from './parkArt';
import { approach, waterColour } from './landscapeGeometry';

const original = defaults.park as ParkPlan;
const garden: ParkPlan = {
  ...original,
  trees: 0,
  benches: 0,
  path: 'curved',
  centre: 'pond',
  landscape: { ...defaultLandscape, hedge: 'border' },
};
function finish(group: Group, colour: string) {
  const mesh = group.children.find(
    (o) => o instanceof Mesh && '#' + o.material.color.getHexString() === colour,
  );
  if (!(mesh instanceof Mesh)) throw new Error('Missing finish ' + colour);
  return mesh;
}

it('maps a formal garden brief onto a bounded recipe without altering earlier parks', () => {
  const { design, issues } = readBrief(
    original,
    '88 × 32 m Versailles parterre, 24 boxed citrus trees, reflecting pool, crossing paths, no benches and no planting beds',
  );
  expect(issues).toEqual([]);
  expect(design).toMatchObject({
    width: 88,
    depth: 32,
    centre: 'pool',
    path: 'cross',
    landscape: { hedge: 'scroll', treeForm: 'boxed', palette: 'formal' },
    trees: 24,
    beds: false,
    benches: 0,
  });
  expect(validDesign(design)).toBe(true);
  expect(
    readBrief(original, 'winding pathways, freeform planting beds, topiary and a pond').design,
  ).toMatchObject({ path: 'curved', centre: 'pond', beds: true, landscape: { hedge: 'topiary' } });
  expect(original.landscape).toBeUndefined();
  expect(validDesign({ ...original, centre: 'pond' })).toBe(false);
  expect(validDesign({ ...original, path: 'curved' })).toBe(false);
  for (const bad of [
    { outline: [1, 2] },
    { outline: Array(8).fill(101) },
    { hedgeHeight: 24 },
    { hedgeHeight: 151 },
    { hedge: 'wire' },
    { mesh: 'url' },
  ])
    expect(validDesign({ ...garden, landscape: { ...defaultLandscape, ...bad } })).toBe(false);
});

it('unlinks and mirrors individual beds in plan coordinates without changing the initial silhouettes', () => {
  const profile = defaultLandscape.outline;
  const shapes = [0, 1, 2, 3].flatMap((i) => panelOutline(profile, i));
  expect(validDesign({ ...garden, landscape: { ...defaultLandscape, outline: shapes } })).toBe(true);
  for (let i = 0; i < 4; i++) expect(panelOutline(panelOutline(shapes, i), i)).toEqual(profile);
  const changed = [...shapes];
  changed[0] = 30;
  const before = designModel(garden),
    after = designModel({ ...garden, landscape: { ...garden.landscape!, outline: changed } });
  const positions = (m: Group) => finish(m, '#506531').geometry.attributes.position.array;
  const a = positions(before),
    b = positions(after);
  expect(a.slice(0, a.length / 4)).not.toEqual(b.slice(0, b.length / 4));
  expect(a.slice(a.length / 4)).toEqual(b.slice(b.length / 4));
  disposeModel(before);
  disposeModel(after);
});

it('keeps a continuous walk between each gate and the water apron, with real surfaces underfoot', () => {
  const group = designModel(garden);
  group.updateMatrixWorld();
  const path = finish(group, garden.colour);
  for (const sign of [-1, 1])
    for (const turn of [false, true]) {
      const half = (turn ? garden.depth : garden.width) / 2;
      expect(approach(half, 1.5, half)).toBeCloseTo(0);
      for (let i = 1; i < 30; i++) {
        const a = sign * (4 + ((half - 4) * i) / 30);
        const b = approach(half, (half - 6) * 0.125, a);
        const ray = new Raycaster(new Vector3(turn ? b : a, 7, turn ? a : b), new Vector3(0, -1, 0));
        expect(ray.intersectObjects(group.children)[0].object).toBe(path);
      }
    }
  const hit = new Raycaster(new Vector3(0, 8, 0), new Vector3(0, -1, 0)).intersectObjects(group.children)[0];
  expect(hit.object).toBe(finish(group, waterColour));
  expect(hit.point.y).toBeCloseTo(0.223, 3);
  disposeModel(group);
});

it('changes actual hedge and planting vertices as the outline and height change', () => {
  const outline = [25, 100, 25, 100, 25, 100, 25, 100];
  const curve = bedCurve(outline);
  expect(curve).toHaveLength(64);
  for (const [i, [x, z]] of curve.entries()) {
    if (i % 8 === 0) expect(Math.hypot(x, z)).toBeCloseTo(outline[i / 8] / 100);
  }
  for (const hedge of ['scroll', 'border'] as const) {
    const a = designModel({ ...garden, landscape: { ...defaultLandscape, hedge } });
    const b = designModel({
      ...garden,
      landscape: { ...defaultLandscape, hedge, outline, hedgeHeight: 120 },
    });
    expect(new Box3().setFromObject(finish(b, '#466a36')).max.y).toBeCloseTo(1.2);
    expect(finish(a, '#506531').geometry.attributes.position.array).not.toEqual(
      finish(b, '#506531').geometry.attributes.position.array,
    );
    disposeModel(a);
    disposeModel(b);
  }
});

it('fits every water and hedge option on compact and long plots with finite, batched geometry', () => {
  for (const [i, hedge] of hedges.entries())
    for (const [j, centre] of waterFeatures.entries()) {
      const plan: ParkPlan = {
        ...garden,
        width: i === 1 ? 90 : 24,
        depth: i === 2 ? 90 : 24,
        pathWidth: 4,
        trees: 24,
        benches: 8,
        centre,
        path: paths[j],
        colour: '#486e32',
        landscape: { ...defaultLandscape, hedge, treeForm: (['boxed', 'conical', 'natural'] as const)[j] },
      };
      const group = designModel(plan);
      expect(group.children.length).toBeLessThan(40);
      const bounds = new Box3().setFromObject(group);
      expect(bounds.min.x).toBeCloseTo(-plan.width / 2);
      expect(bounds.max.x).toBeCloseTo(plan.width / 2);
      expect(bounds.min.z).toBeCloseTo(-plan.depth / 2);
      expect(bounds.max.z).toBeCloseTo(plan.depth / 2);
      for (const mesh of group.children as Mesh[]) {
        for (const attr of Object.values(mesh.geometry.attributes))
          expect(attr.array.every(Number.isFinite)).toBe(true);
      }
      disposeModel(group);
    }
});

it('preserves the same physical details in a saved placement, planning summary and project GLB', async () => {
  const origin: [number, number] = [-114, 51];
  const zone = JSON.parse(
    JSON.stringify({
      zone_type: 'green_space',
      coordinates: rectangleAt(origin, 42, 36, 35),
      properties: placementDraftProperties(parkPlacementDraft(garden), 1035),
    }),
  ) as SiteZone;
  expect(parkPlanningFacts({ zone }).facts).toContainEqual({
    label: 'Amenities',
    value: expect.stringMatching(/pond.*curved paths.*55 cm border hedges/),
  });
  const result = await buildGlbPark(zone, glbProjector(origin), async () => {
    throw Error('unexpected fallback');
  });
  expect(result.reason).toBeUndefined();
  const model = designModel(garden);
  for (const colour of [waterColour, garden.colour, '#466a36', '#506531']) {
    const vertices = finish(model, colour).geometry.attributes.position.array;
    expect(finish(result.object!.children[0] as Group, colour).geometry.attributes.position.array).toEqual(
      vertices,
    );
  }
  disposeModel(model);
  disposeModel(result.object as Group);
});

it('honours a goat in place of the photographed memorial, including after save and GLB export', async () => {
  const text = 'A park like Central Memorial Park with a goat statue in the middle';
  const { design } = readBrief(original, text);
  if (design.kind !== 'park') throw Error('Expected park');
  expect(design.centre).toBe('goat statue');
  expect(validDesign(design)).toBe(true);
  expect(readBrief(original, 'A garden without a goat statue').design).not.toMatchObject({
    centre: 'goat statue',
  });
  const origin: [number, number] = [-114, 51];
  const zone = JSON.parse(
    JSON.stringify({
      zone_type: 'green_space',
      coordinates: rectangleAt(origin, design.width, design.depth, 0),
      properties: placementDraftProperties(parkPlacementDraft(design), 1035),
    }),
  ) as SiteZone;
  expect(parkPlanningFacts({ zone }).facts).toContainEqual({
    label: 'Amenities',
    value: expect.stringContaining('goat statue'),
  });
  const result = await buildGlbPark(zone, glbProjector(origin), async () => {
    throw Error('Unexpected fallback');
  });
  expect(result.reason).toBeUndefined();
  const saved = finish(result.object!.children[0] as Group, bronze);
  const bounds = new Box3().setFromObject(saved);
  expect(bounds.min.x).toBeLessThan(0);
  expect(bounds.max.x).toBeGreaterThan(0);
  expect(bounds.min.y).toBeGreaterThan(1);
  expect(bounds.max.y).toBeGreaterThan(3);
  const preview = designModel(design);
  expect(saved.geometry.attributes.position.array).toEqual(
    finish(preview, bronze).geometry.attributes.position.array,
  );
  disposeModel(result.object as Group);
  disposeModel(preview);
});
