import { it, expect } from 'vitest';
import { bufferLineToPolygon } from '@/utils/roadGeometry';
import { PATHWAY_ASSETS } from '../pickPlace/assetRegistry';
import type { SiteZone } from '@/types';
import { buildGlbPark } from '../projectExport/glbParks';
import { glbProjector } from '../projectExport/glbGeometry';
import { parkPlanningFacts } from '../pickPlace/parkPlanningFacts';
import { designModel, disposeModel } from './geometry';
import type { Group, Mesh } from 'three';
import { fittedSite } from './parkSite';
import { parkLayout } from './parkLayout';
import { clearance } from './parkFrame';
import { composePark } from './hybridPark';
import { defaults, type ParkPlan } from './design';
import { defaultLandscape } from './landscape';
const ll = ([x, z]: number[]) => [-114 + x / (111320 * Math.cos((51 * Math.PI) / 180)), 51 - z / 111320];
function zone(
  id: string,
  zone_type: SiteZone['zone_type'],
  points: number[][],
  properties: SiteZone['properties'] = {},
): SiteZone {
  return {
    id,
    zone_type,
    coordinates: points.map(ll),
    properties,
    project_id: 'test',
    color: '#fff',
    sort_order: 0,
    created_at: '',
    updated_at: '',
  };
}
const park = zone(
  'garden',
  'green_space',
  [
    [-40, -25],
    [40, -25],
    [40, 25],
    [-40, 25],
  ],
  { studio_park_outline: true },
);
const site = {
  ...zone(
    'site',
    'site_boundary',
    [
      [-90, -80],
      [90, -80],
      [90, 80],
      [-90, 80],
    ],
    { terrain_elevation_m: 1000 },
  ),
  is_active_boundary: true,
};
const design: ParkPlan = {
  ...(defaults.park as ParkPlan),
  centre: 'pool',
  path: 'cross',
  landscape: { ...defaultLandscape, hedge: 'scroll' },
};
const asset = PATHWAY_ASSETS[0];
function pathAt(x: number) {
  const line = [
    [x, -60],
    [x, -29],
  ].map(ll);
  return {
    ...zone('link', 'road', [], { ...asset.properties, plan_centerline: line }),
    coordinates: bufferLineToPolygon(line, asset.sectionWidth),
  };
}
const plan = (...extra: SiteZone[]) => parkLayout(design, fittedSite(park, [site, park, ...extra])!);
it('connects an off-axis path to a garden walk, preserves clearances and follows an edit', () => {
  const first = plan(pathAt(-17));
  expect(first.links).toHaveLength(1);
  expect(first.entries[0][0]).toBeCloseTo(-17, 2);
  expect(first.entries[0][1]).toBeCloseTo(-25, 2);
  expect(plan(pathAt(22)).entries[0][0]).toBeCloseTo(22, 2);
  expect(plan().links).toHaveLength(0);
  for (const t of first.trees) expect(clearance(t, first.links[0])).toBeLessThan(-1.4);
  for (const b of first.beds) expect(b.sx > 0 || b.sz > 0 || b.left > 17 || b.right < 17).toBe(true);
});
it('recomputes the same walk in the reopened park, report and exported mesh', async () => {
  const zone: SiteZone = JSON.parse(
    JSON.stringify({ ...park, properties: { ...park.properties, studio_design: design } }),
  );
  const zones = [zone, site, pathAt(-17)];
  const parcel = fittedSite(zone, zones)!;
  const reopened = designModel(design, parcel);
  const exported = await buildGlbPark(
    zone,
    glbProjector(parcel.center),
    async () => {
      throw Error('unexpected asset');
    },
    zones,
  );
  const positions = (g: Group) =>
    g.children.flatMap((m) => Array.from((m as Mesh).geometry.attributes.position.array));
  expect(positions(exported.object!.children[0] as Group)).toEqual(positions(reopened));
  expect(parkPlanningFacts({ zone, zones }).facts).toContainEqual({
    label: 'Pedestrian connections',
    value: '1',
  });
  disposeModel(reopened);
  disposeModel(exported.object as Group);
});
it('leaves blocked approaches unlinked without preventing placement', () => {
  const building = zone('block', 'building', [
    [-22, -29],
    [-12, -29],
    [-12, -26],
    [-22, -26],
  ]);
  expect(plan(pathAt(-17), building).links).toHaveLength(0);
  expect(plan(pathAt(55)).links).toHaveLength(0);
});
it('uses the facing sidewalk instead of cutting across a vehicle lane', () => {
  const line = [
    [-65, 31],
    [65, 31],
  ].map(ll);
  const road = {
    ...zone('road', 'road', [], {
      road_archetype_id: 'narrow_residential_street',
      width: 10,
      plan_centerline: line,
    }),
    coordinates: bufferLineToPolygon(line, 10),
  };
  const p = fittedSite(park, [site, park, road])!;
  expect(p.site?.approaches[0]?.kind).toBe('sidewalk');
  expect(p.site?.approaches[0].arrival[1]).toBeLessThan(29);
  expect(parkLayout(design, p).entries.length).toBeGreaterThan(0);
});

it('keeps a nearby approach open in a drawn Hybrid memorial park', () => {
  const d = composePark(design, 'memorial');
  const frame = fittedSite(park, [site, park, pathAt(-17)])!;
  const fit = parkLayout(d, frame);
  expect(fit.entries).toHaveLength(1);
  expect(fit.links.length).toBe(1);
  for (const t of fit.trees) expect(clearance(t, fit.links[0])).toBeLessThan(-1.4);
  for (const [x, z] of fit.seats) expect(clearance([x, z], fit.links[0])).toBeLessThan(-0.94);
});
