import { expect, it } from 'vitest';
import { Box3, Mesh, Raycaster, Vector3 } from 'three';
import type { SiteZone } from '@/types';
import { rectangleAt } from '../pickPlace/geometry';
import { parkPlacementDraft, placementDraftProperties } from '../pickPlace/generatedPlacement';
import { buildingPlanningFacts } from '../pickPlace/buildingPlanningFacts';
import { parkPlanningFacts } from '../pickPlace/parkPlanningFacts';
import { buildGlbPark } from '../projectExport/glbParks';
import { glbProjector } from '../projectExport/glbGeometry';
import {
  defaults,
  heightOf,
  layouts,
  readBrief,
  validDesign,
  buildingEnvelope,
  detailedCopy,
  type ParkPlan,
  type BuildingPlan,
} from './design';
import { designModel, disposeModel } from './geometry';
const building = defaults.building as BuildingPlan;
const park = defaults.park as ParkPlan;

it('keeps the requested envelope separate from setbacks and partial floor uses', () => {
  const result = readBrief(
    building,
    'A 5-storey apartment building, 34 m wide and 20 m deep. Cedar and charcoal cladding, planted terraces stepping back on the upper two floors, tall corner windows and small street-level shops.',
  );
  expect(result.issues).toEqual([]);
  expect(result.design).toMatchObject({ storeys: 5, width: 34, depth: 20 });
  expect(result.specified).toEqual({ storeys: true, width: true, depth: true });
  expect(
    readBrief(building, '8 levels, including two floors of shops and a three-storey podium').design,
  ).toMatchObject({ storeys: 8 });
  expect(readBrief(building, 'Step back the top two levels. Width of 26 metres.').specified).toEqual({
    width: true,
    depth: false,
    storeys: false,
  });
  expect(readBrief(building, '20 m deep, 30 m wide').design).toMatchObject({ width: 30, depth: 20 });
  expect(readBrief(building, '20 ft wide').issues).toContain('Use metres for the footprint.');
});

it('adapts a tall reference to the requested height without copying its floor count', () => {
  for (const brief of [
    'Please build this building, but only have it 10 stories tall.',
    'Like a 57-storey hotel but only ten floors',
    'a ten-storey building',
  ]) {
    const result = readBrief(building, brief);
    expect(result.issues).toEqual([]);
    expect(result.design).toMatchObject({ storeys: 10 });
  }
});

it('recognizes a student apartment brief and respects explicit ground-floor retail', () => {
  const brief =
    'I want a four-storey apartment building for students, 32 by 16 m. ' +
    'Use light brick like my photo, recessed balconies, a flat roof with a wood overhang and the main entrance on the right.';
  const result = readBrief(building, brief);
  expect(result.design).toMatchObject({
    use: 'residential',
    storeys: 4,
    width: 32,
    depth: 16,
    roof: 'flat',
    entry: 'right',
    balconies: true,
    cladding: 'brick',
    balconyStyle: 'recessed',
    eaves: 'timber',
    colour: '#c9b6a0',
  });
  expect(result.changed).toContain('use');
  expect(readBrief(result.design, 'Apartments above a coffee shop').design).toMatchObject({
    use: 'mixed use',
  });
  expect(readBrief(result.design, 'Apartments with shared workshops').design).toMatchObject({
    use: 'residential',
  });
});

it('keeps explicit choices, leaves unsupported values unchanged and explains them', () => {
  const result = readBrief(
    building,
    'six-storey cedar office, 30 x 20 m, gable, no balconies, right entrance',
  );
  expect(result.design).toMatchObject({
    use: 'office',
    cladding: 'timber',
    storeys: 6,
    width: 30,
    depth: 20,
    roof: 'gable',
    entry: 'right',
    balconies: false,
  });
  const bad = readBrief(building, '21 storeys and 200 x 30 m');
  expect(readBrief(result.design, 'brick with soffits in cedar').design).toMatchObject({
    cladding: 'brick',
    colour: '#a6573e',
    eaves: 'timber',
  });
  expect(readBrief(building, 'plain roof edge and no balconies').design).toMatchObject({
    balconies: false,
    eaves: 'simple',
  });
  expect(readBrief(building, 'cedar overhang').design).toMatchObject({
    eaves: 'timber',
    cladding: 'brick',
    colour: '#a6573e',
  });
  expect(bad.issues).toHaveLength(2);
  expect(readBrief(building, '-5 storeys, 50ft x 40ft').issues).toHaveLength(2);
  expect(readBrief(park, '1.5 trees, -1 benches').issues).toHaveLength(2);
  expect(bad.design).toMatchObject({ width: building.width, storeys: building.storeys, depth: 30 });
  expect(readBrief(park, 'playground, cross paths, 12 trees and 3 benches').design).toMatchObject({
    centre: 'playground',
    trees: 12,
    benches: 3,
    path: 'cross',
  });
  expect(validDesign({ ...park, trees: 9999 })).toBe(false);
  expect(validDesign({ ...building, colour: 'url(image)' })).toBe(false);
  expect(validDesign({ ...building, depth: NaN })).toBe(false);
});

it('batches geometry by finish and keeps the building inside its measured plot', () => {
  for (const roof of ['gable', 'flat', 'terrace'] as const)
    for (const storeys of [1, 5, 8]) {
      const design = { ...building, storeys, roof };
      const group = designModel(design),
        box = new Box3().setFromObject(group),
        size = box.getSize(new Vector3());
      expect(box.min.y).toBeCloseTo(0, 4);
      expect(size.x).toBeCloseTo(design.width);
      expect(size.z).toBeCloseTo(design.depth);
      expect(size.y).toBeCloseTo(heightOf(design), 1);
      expect(group.children.length).toBeLessThan(24);
      if (roof === 'terrace') {
        // The glazing and frame must stop under the opaque roof cap.
        const topFinishes = group.children.filter(
          (part) => new Box3().setFromObject(part).max.y >= size.y - 0.001,
        );
        expect(topFinishes).toHaveLength(1);
      }
      expect(group.children.every((m) => m instanceof Mesh && m.castShadow && m.receiveShadow)).toBe(true);
      disposeModel(group);
    }
});

it('keeps the facade clear of the flat roof in both the preview and export', () => {
  const plan = { ...building, width: 32, depth: 16, storeys: 4, roof: 'flat' } as const;
  const group = designModel(plan);
  // Away from parapets and equipment, only the membrane should be visible from above.
  const y = heightOf(plan) - 0.6;
  const hits = new Raycaster(new Vector3(6, y + 2, 2), new Vector3(0, -1, 0)).intersectObject(group);
  expect(hits.filter((hit) => Math.abs(hit.point.y - y) < 0.001)).toHaveLength(1);
  disposeModel(group);
});

it('builds recessed balconies, real jambs and timber soffits inside the plot and excludes open floors', () => {
  const plan = {
    ...detailedCopy(building),
    storeys: 4,
    width: 32,
    depth: 16,
    cladding: 'brick',
    balconyStyle: 'recessed',
    roof: 'flat',
    eaves: 'timber',
  } as const;
  expect(validDesign({ ...plan, eaves: 'oversized' })).toBe(false);
  expect(validDesign({ ...plan, balconyStyle: 'unlisted' })).toBe(false);
  expect(validDesign({ ...plan, version: 1 })).toBe(false);
  const env = buildingEnvelope(plan);
  expect(env.gfa).toBe(1826.44);
  expect(env.openArea).toBeCloseTo(40.8);
  expect(buildingEnvelope({ ...plan, storeys: 1 }).openArea).toBe(0);
  expect(buildingEnvelope({ ...plan, balconies: false }).openArea).toBe(0);
  const model = designModel(plan);
  const first = (x: number, y: number) =>
    new Raycaster(new Vector3(x, y, 10), new Vector3(0, 0, -1)).intersectObject(model)[0];
  const pitch = env.width / 9;
  const glass = first(-pitch * 3 + 0.36, 5.92);
  const wall = first(-pitch * 2.5, 5.92);
  expect(wall.point.z - glass.point.z).toBeGreaterThan(1.5);
  expect(first(-pitch * 2, 5.92).point.z).toBeCloseTo(wall.point.z - 0.112, 2);
  expect(first(0, 13.55).point.z).toBeGreaterThan(wall.point.z + 0.68);
  expect((wall.object as Mesh).material).toMatchObject({
    name: 'brick cladding',
    map: { isDataTexture: true },
  });
  expect(
    new Box3()
      .setFromObject(model)
      .getSize(new Vector3())
      .toArray()
      .map((n) => n.toFixed(1)),
  ).toEqual(['32.0', '14.4', '16.0']);
  disposeModel(model);
});

it('preserves v1 models and upgrades only a copy', () => {
  const old = {
    version: 1,
    kind: 'building',
    name: 'Saved',
    width: 26,
    depth: 18,
    colour: '#b48b6b',
    roof: 'flat',
    use: 'residential',
    entry: 'right',
    storeys: 5,
    balconies: true,
  } as const;
  expect(validDesign(old)).toBe(true);
  expect(buildingEnvelope(old).gfa).toBe(2068.4);
  const copy = detailedCopy(old);
  expect(copy.version).toBe(2);
  expect(buildingEnvelope(copy).gfa).toBe(buildingEnvelope(old).gfa);
  expect(readBrief(copy, 'Timber siding, no balconies, simple eaves').design).toMatchObject({
    cladding: 'timber',
    balconies: false,
    eaves: 'simple',
  });
  const legacy = designModel(old);
  expect(
    legacy.children.every((child) => !(child as Mesh & { material: { map: unknown } }).material.map),
  ).toBe(true);
  disposeModel(legacy);
});

it('preserves custom design facts without inferring dwelling counts', () => {
  const zone: SiteZone = {
    id: 'b',
    project_id: 'project',
    name: 'Building',
    created_at: '',
    updated_at: '',
    sort_order: 1,
    color: '#a46852',
    zone_type: 'building',
    coordinates: rectangleAt([-114, 51], 26, 18),
    properties: { studio_design: building, floor_count: 5, height: heightOf(building) },
  };
  expect(buildingPlanningFacts(zone).facts).toContainEqual({ label: 'Use', value: 'Mixed use' });
  expect(buildingPlanningFacts(zone).facts).toContainEqual({
    label: 'Estimated gross floor area',
    value: expect.stringMatching(/^2,068/),
  });
  expect(buildingPlanningFacts(zone).facts).not.toContainEqual(
    expect.objectContaining({ label: 'Housing yield' }),
  );
});

it('preserves all park programmes through placement, serialization, the schedule and GLB export', async () => {
  const origin: [number, number] = [-114, 51];
  for (const centre of layouts) {
    const plan = { ...park, centre, width: 24, depth: 24, trees: 24, benches: 8, pathWidth: 4 };
    const draft = parkPlacementDraft(plan);
    const zone = JSON.parse(
      JSON.stringify({
        zone_type: 'green_space',
        coordinates: rectangleAt(origin, 24, 24, 35),
        properties: placementDraftProperties(draft, 1035),
      }),
    ) as SiteZone;
    expect(parkPlanningFacts({ zone }).facts).toContainEqual({
      label: 'Amenities',
      value: expect.stringContaining(centre),
    });
    const result = await buildGlbPark(zone, glbProjector(origin), async () => {
      throw Error('must not fetch a replacement');
    });
    expect(result.reason).toBeUndefined();
    expect(result.object!.rotation.y).toBeCloseTo((35 * Math.PI) / 180, 3);
    const group = designModel(plan),
      size = new Box3().setFromObject(group).getSize(new Vector3());
    expect(size.x).toBeCloseTo(24);
    expect(size.z).toBeCloseTo(24);
    expect(size.y).toBeGreaterThan(4);
    disposeModel(group);
  }
});
