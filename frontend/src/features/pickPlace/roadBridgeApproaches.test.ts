import { expect, it, vi } from 'vitest';
import { BoxGeometry, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import type { SiteZone } from '@/types';
import { bridgeGroundApproachesForZone, bridgeGroundApproachHeight } from '@/components/viewer/globe/bridgeGroundApproaches';
import { bridgeGroundApproachMesh } from '@/components/viewer/globe/bridgeGroundApproachMesh';
import { METERS_PER_DEG_LAT, metersPerDegLon } from '@/components/viewer/mapEngine/geoUtils';
import { extractZoneCenterline } from '@/utils/roadGeometry';
import { MODULAR_BRIDGE_ASSETS, PATHWAY_ASSETS } from './assetRegistry';
import { streetDrawingGeometry } from './streetDrawingGeometry';
import { streetRouteProblem } from './streetPlacement';
import { specialistConnectionProblem } from './specialistConnections';
import { bridgeStreetBankOffset, roadBridgeBankProblem } from '@/components/viewer/globe/bridgeBankTerraces';
import { authoredCameraGround } from '@/components/viewer/globe/authoredCameraGround';
import { glbProjector } from '@/features/projectExport/glbGeometry';
import { buildGlbStreet } from '@/features/projectExport/glbStreets';
import { collectShapes } from '@/features/projectExport/projectExport';
import { placementProblem } from './geometry';
import legacy from './fixtures/savedSteelTrussProject.json';

// Original two-control route from the October production save/reopen readback
// for Steel Truss Road Bridge cff3d9b1-c377-4fc4-877f-d2086dc8c827.
const savedLine = [[-113.90963604837157, 51.060636831641936], [-113.90909631958593, 51.060636845494095]];

it('fits the unchanged near-maximum saved span into its original compact parcel and exports the seated structure', async () => {
  // Source and footprint from the screenshot project, relocated for this fixture.
  const asset = MODULAR_BRIDGE_ASSETS.find(item => item.id === legacy.variant)!;
  const props = { ...asset.properties, public_realm_lego: legacy.recipe, plan_centerline: legacy.centerline };
  const original = { id:'saved', project_id: 'design', zone_type:'road', coordinates:legacy.footprint, properties:props,
    color:'#555',sort_order:0,created_at:'',updated_at:'' } satisfies SiteZone;
  expect(bridgeGroundApproachesForZone(original)).toBeNull();
  const site: SiteZone = { ...original, id:'site', zone_type:'site_boundary', coordinates:legacy.site, is_active_boundary:true,
    properties:{community_3d_mask_existing_tiles:true, terrain_elevation_m: 1042} };
  const updated = streetDrawingGeometry(legacy.centerline, props, [site], {skipSnapping:true});
  const restored: SiteZone = { ...original, ...JSON.parse(JSON.stringify(updated)) };
  const deck = Number(restored.properties?.bridge_deck_height_m);
  expect(deck).toBeGreaterThan(.1);
  expect(deck).toBeLessThan(2);
  expect(extractZoneCenterline(restored)).toEqual(legacy.centerline);
  const shapes = collectShapes([restored]);
  expect(shapes.find(s => s.layer === 'STREET_CENTRELINES')?.points).toHaveLength(4);
  expect(shapes[0].properties).toMatchObject({ bridge_deck_height_m: deck, bridge_bank_offsets_m: [0, 0] });
  expect(shapes[0].properties).not.toHaveProperty('terrain_elevation_m');
  expect(placementProblem(restored.coordinates, [site,original], site, original.id,
    { allowStreetIntersections:true, properties:restored.properties })).toBeNull();
  const load = vi.fn(async () => new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicMaterial()));
  const result = await buildGlbStreet(restored, glbProjector([-114,51]), load, []);
  expect(result.reason).toBeUndefined();
  expect(load).toHaveBeenCalledTimes(3);
  expect(result.object?.getObjectByName('Bridge ground approaches')).toBeDefined();
  const assembly = result.object!.children.find(item => item.children.some(mesh => mesh.name === 'bridge_left_end'))!;
  expect(assembly.matrix.elements[13]).toBeCloseTo(deck-5, 8);
  const heights = (result.object!.getObjectByName('Bridge ground approaches') as Mesh).geometry.getAttribute('position');
  const y = Array.from({length:heights.count}, (_, i) => heights.getY(i));
  expect(Math.max(...y)).toBeCloseTo(deck+.15, 4);
});

it.each([
  ['steel_truss_road_bridge_route_v1', 5, 8, savedLine],
  ['stone_arch_road_bridge_route_v1', 11, 7.2, [[-114, 51], [-114, 51 + 103 / METERS_PER_DEG_LAT]]],
] as const)('fits the road and both footways to unequal banks on %s', (id, deck, walk, input) => {
  const asset = MODULAR_BRIDGE_ASSETS.find(item => item.id === id)!;
  const line = input.map(p => [...p]);
  const drawn = streetDrawingGeometry(line, { ...asset.properties, bridge_bank_offsets_m: [0, deck - .1] }, []);
  const saved = { ...JSON.parse(JSON.stringify(drawn)), zone_type: 'road', id } as SiteZone;
  const layout = bridgeGroundApproachesForZone(saved);
  expect(layout).toBeTruthy();
  const [start, end] = layout!.ends;
  const atBank = (x: number, outward: number) => layout!.toCoordinate(x, end.footStation + outward);
  const bank: SiteZone = { ...saved, id: 'bank', zone_type: 'green_space', coordinates: [atBank(-14, 0), atBank(14, 0), atBank(14, 70), atBank(-14, 70)],
    properties: { proposed_terrace: { version: 1, offsetM: deck - .1 } } };
  expect(roadBridgeBankProblem(saved.properties, [])).toMatch(/end landing/i);
  expect(roadBridgeBankProblem(saved.properties, [bank])).toBeNull();
  const detected = streetDrawingGeometry(line, asset.properties, [bank]);
  expect(detected.properties.bridge_bank_offsets_m).toEqual([0, deck - .1]);
  expect(detected.coordinates).toEqual(drawn.coordinates);
  const boundary: SiteZone = { ...saved, id: 'site', zone_type: 'site_boundary', is_active_boundary: true,
    coordinates: [atBank(-350, -600), atBank(350, -600), atBank(350, 120), atBank(-350, 120)],
    properties: { community_3d_mask_existing_tiles: true, terrain_elevation_m: 782 } };
  const landingBank = { ...bank, coordinates: [atBank(-14, -.5), atBank(14, -.5), atBank(14, 70), atBank(-14, 70)] };
  expect(placementProblem(saved.coordinates, [boundary, landingBank], boundary, saved.id,
    { allowStreetIntersections: true, properties: saved.properties })).toBeNull();
  const intruding = { ...landingBank, id: 'intruding', name: 'Other park', coordinates:
    [atBank(-14, -10), atBank(14, -10), atBank(14, -4), atBank(-14, -4)] };
  expect(placementProblem(saved.coordinates, [boundary, landingBank, intruding], boundary, saved.id,
    { allowStreetIntersections: true, properties: saved.properties })).toContain('Other park');
  expect(start.lengthM).toBeGreaterThan((deck - .1) / .08);
  expect(end.lengthM).toBeLessThan(6);
  expect(saved.coordinates).toHaveLength(8);
  expect(extractZoneCenterline(saved)).toEqual(line);
  expect(streetRouteProblem(saved.coordinates, asset.sectionWidth, undefined, saved.properties)).toBeNull();
  const midpoint = (line[0][0] + line[1][0]) / 2;
  const latitude = (line[0][1] + line[1][1]) / 2;
  const mesh = new Mesh(bridgeGroundApproachMesh(saved, { lng: midpoint, lat: latitude })!, new MeshBasicMaterial());
  for (const [index, side] of layout!.ends.entries()) {
    const footing = index ? deck - .1 : 0;
    const anchor = layout!.project(line[index]).station;
    for (const x of [-walk, 0, walk]) {
      const surface = (s: number) => {
        const [lng, lat] = layout!.toCoordinate(x || .5, s); // sample asphalt between lane stripes
        const camera = bridgeGroundApproachHeight(saved, lng, lat);
        const ray = new Raycaster(new Vector3((lng - midpoint) * metersPerDegLon(latitude),
          (lat - latitude) * METERS_PER_DEG_LAT, deck + 4), new Vector3(0, 0, -1));
        const z = ray.intersectObject(mesh)[0]?.point.z;
        expect(z).toBeCloseTo(camera!, 3);
        return camera;
      };
      expect(surface(anchor + side.direction * .002)).toBeCloseTo(deck + (x ? .15 : 0), 2);
      expect(surface(side.footStation - side.direction * .002)).toBeCloseTo(footing + (x ? .08 : .1), 2);
      surface((side.footStation + anchor) / 2);
      const path = PATHWAY_ASSETS.find(item => item.id === 'concrete_neighbourhood_walk_v1')!;
      const incoming = x ? path.properties : { road_archetype_id: 'calgary_local', width: 16, lane_count: 2, pick_place_street_section: 'calgary_local' };
      const connection = streetDrawingGeometry([layout!.toCoordinate(x, side.footStation + side.direction * 40),
        layout!.toCoordinate(x, side.footStation + side.direction)], incoming, [saved, bank]);
      const route = extractZoneCenterline(connection);
      const foot = layout!.project(route[route.length - 1]);
      expect(foot.station).toBeCloseTo(side.footStation, 4);
      expect(specialistConnectionProblem({ ...connection, zone_type: 'road', id: 'connector' }, [saved])).toBeNull();
      if (index) expect(bridgeStreetBankOffset(connection, [bank])).toBeCloseTo(footing, 6);
      const approachMidpoint = layout!.toCoordinate(x || .5, (side.footStation + anchor) / 2);
      const approachGround = bridgeGroundApproachHeight(saved, ...approachMidpoint)!;
      expect(authoredCameraGround([saved, bank, boundary], ...approachMidpoint, 4200, 782 + approachGround))
        .toBeCloseTo(782 + approachGround, 4);
      const deckPoint = layout!.toCoordinate(x || .5, (layout!.project(line[0]).station + layout!.project(line[1]).station) / 2);
      expect(authoredCameraGround([saved, bank, boundary], ...deckPoint, 782, 782 + deck + (x ? .15 : 0)))
        .toBeCloseTo(782 + deck + (x ? .15 : 0), 4);
    }
  }
  mesh.geometry.dispose();
  mesh.material.dispose();
});
