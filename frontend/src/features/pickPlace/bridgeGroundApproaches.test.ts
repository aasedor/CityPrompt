import { afterAll, expect, it, vi } from 'vitest';
import { Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import type { SiteZone, SiteZoneProperties } from '@/types';
import { bufferLineToPolygon, extractCenterline, extractZoneCenterline } from '@/utils/roadGeometry';
import { metersPerDegLon, METERS_PER_DEG_LAT } from '@/components/viewer/mapEngine/geoUtils';

vi.stubEnv('DEV', false);
vi.stubEnv('MODE', 'production');
const { bridgeRampStations } = await import('@/components/viewer/globe/bridgeApproachRules');
const { bridgeGroundApproachHeight, bridgeGroundApproachesForZone } = await import('@/components/viewer/globe/bridgeGroundApproaches');
const { bridgeGroundApproachMesh } = await import('@/components/viewer/globe/bridgeGroundApproachMesh');
const { MODULAR_BRIDGE_ASSETS, PATHWAY_ASSETS } = await import('./assetRegistry');
const { streetDrawingGeometry } = await import('./streetDrawingGeometry');
const { specialistConnectionProblem } = await import('./specialistConnections');
const { streetCoordinateUpdate, streetRouteProblem } = await import('./streetPlacement');
afterAll(() => vi.unstubAllEnvs());

const origin = [-114, 51];
const eastScale = metersPerDegLon(origin[1]);
const at = (east: number, north = 0) => [origin[0] + east / eastScale, origin[1] + north / METERS_PER_DEG_LAT];
const zone = (id: string, result: { coordinates: number[][]; properties: SiteZoneProperties }) => ({
  id, zone_type: 'road', ...result,
}) as unknown as SiteZone;

it.each([[3.32, 45.12], [7, 95.88], [.75, 9], [.76, 10.44]])(
  'provides Calgary runs and landings for %s metres of rise', (rise, length) => {
    const stations = bridgeRampStations(rise, 0);
    expect(stations[stations.length - 1].distanceM).toBeCloseTo(length, 9);
    expect(stations[stations.length - 1].heightM).toBeCloseTo(0, 9);
    stations.slice(1).forEach((next, index) => {
      const previous = stations[index];
      const run = next.distanceM - previous.distanceM;
      expect(run).toBeLessThanOrEqual(9 + 1e-9);
      expect((previous.heightM - next.heightM) / run).toBeCloseTo(index % 2 ? .01 : 1 / 12, 9);
      if (index % 2) expect(run).toBeCloseTo(1.5, 9);
    });
    const raisedBank = bridgeRampStations(rise, rise / 2);
    expect(raisedBank[raisedBank.length - 1].distanceM).toBeLessThan(length);
    expect(bridgeRampStations(rise, rise)).toEqual([{ distanceM: 0, heightM: rise }]);
  },
);

it.each([
  ['tied_arch_shared_bridge_route_v1', 65, .1941176470588235],
  ['swooping_cycle_flyover_route_v1', 350, .08],
] as const)('saves %s with two true source access points and recoverable route controls', (id, length, toe) => {
  const bridge = MODULAR_BRIDGE_ASSETS.find(asset => asset.id === id)!;
  const line = [at(0), at(length)];
  const drawn = streetDrawingGeometry(line, bridge.properties, [], { skipSnapping: true });
  const saved = zone(id, JSON.parse(JSON.stringify(drawn)));
  const restored = bridgeGroundApproachesForZone(saved)!;
  expect(restored.ends).toHaveLength(2);
  expect(restored.ends[0].corners[0][2]).toBeCloseTo(toe);
  expect(restored.ends[1].corners[0][2]).toBeCloseTo(toe);
  expect(restored.ends[0].foot[0]).toBeLessThan(line[0][0]);
  expect(restored.ends[1].foot[0]).toBeGreaterThan(line[1][0]);
  expect(extractZoneCenterline(saved)).toEqual(line);
  expect(extractCenterline(saved.coordinates)).toHaveLength(4);
  expect(streetRouteProblem(saved.coordinates, bridge.sectionWidth, undefined, saved.properties)).toBeNull();
  expect(bridgeGroundApproachesForZone({ properties: { ...drawn.properties, bridge_ground_approaches: undefined } })).toBeNull();

  const centroid = { lng: (line[0][0] + line[1][0]) / 2, lat: origin[1] };
  const geometry = bridgeGroundApproachMesh(saved, centroid)!;
  const material = new MeshBasicMaterial();
  const mesh = new Mesh(geometry, material);
  for (const { corners } of restored.ends) {
    const [a, b, c, d] = corners;
    const [lng, lat] = restored.toCoordinate((a[0] + b[0]) / 2, (a[1] + b[1] + c[1] + d[1]) / 4);
    const ray = new Raycaster(new Vector3((lng - centroid.lng) * eastScale, (lat - centroid.lat) * METERS_PER_DEG_LAT, 1),
      new Vector3(0, 0, -1));
    const rendered = ray.intersectObject(mesh)[0]?.point.z;
    expect(rendered).toBeCloseTo((a[2] + c[2]) / 2, 6);
    expect(bridgeGroundApproachHeight(saved, lng, lat)).toBeCloseTo(rendered, 6);
  }
  geometry.dispose();
  material.dispose();

  const path = PATHWAY_ASSETS.find(asset => asset.id === 'concrete_neighbourhood_walk_v1')!;
  for (const { direction, foot, footStation } of restored.ends) {
    const { lateral } = restored.project(foot);
    const approach = streetDrawingGeometry([
      restored.toCoordinate(lateral, footStation + direction * 10),
      restored.toCoordinate(lateral, footStation + direction),
    ], path.properties, [saved]);
    const approachLine = extractZoneCenterline(approach);
    expect(approachLine[approachLine.length - 1]).toEqual(foot);
    expect(specialistConnectionProblem(zone('path', approach), [saved])).toBeNull();
  }
  const transverse = streetDrawingGeometry([at(length / 2, -40), at(length / 2, 40)], path.properties, [saved]);
  expect(specialistConnectionProblem(zone('crossing', transverse), [saved])).toMatch(/ground-level/);

  // Endpoint controls arrive as a four-corner strip; a whole-zone move
  // arrives as the full saved strip. Neither should promote the approach ends
  // to structural anchors.
  const resizedLine = [line[0], at(length + 1)];
  const edited = streetCoordinateUpdate(saved, bufferLineToPolygon(resizedLine, bridge.sectionWidth));
  expect(edited.properties?.plan_route_controls).toEqual(resizedLine);
  expect(edited.coordinates).toHaveLength(saved.coordinates.length);
  const shifted = streetCoordinateUpdate(saved, saved.coordinates.map(([x, y]) => [x + 2 / eastScale, y]));
  expect(shifted.coordinates).toHaveLength(saved.coordinates.length);
  expect((shifted.properties?.plan_route_controls as number[][])[0][0]).toBeCloseTo(at(2)[0], 10);
});
