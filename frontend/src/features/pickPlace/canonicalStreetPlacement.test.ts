import { expect, it } from 'vitest';
import type { SiteZone } from '@/types';
import { CANONICAL_CHOICES, resolveCatalogueRoster } from './canonicalCatalogue';
import { canonicalStreetAsset, canonicalStreetForZone, streetDesignUpdate } from './canonicalStreetPlacement';
import { streetAssetForZone, streetCoordinateUpdate } from './streetPlacement';
import { bufferLineToPolygon } from '@/utils/roadGeometry';
import { resolvePilotStreetSectionProfile } from '@/components/viewer/globe/streetSectionProfiles';
import { roundAuthoredStreetRoute } from '@/utils/streetRouteCurves';
import { LEGACY_SECTION_STREET_ASSETS, PATHWAY_ASSETS } from './assetRegistry';
import { bufferPathwayToPolygon } from '@/utils/pathwayFootprint';
import { PUBLIC_REALM_RELEASE_ASSETS } from './publicRealmRelease';

it('uses the rendered section width for every current eligible street variant', () => {
  for (const choice of CANONICAL_CHOICES.filter(c => c.domain === 'street_pathway' && c.placements.every(a => a.kind === 'street'))) {
    for (const variant of choice.option.variants ?? [undefined]) {
      const asset = canonicalStreetAsset({ choice, variant });
      expect(asset.sectionWidth).toBeGreaterThan(0);
      expect(resolvePilotStreetSectionProfile({ properties: asset.properties })?.rowM).toBe(asset.sectionWidth);
      expect(streetAssetForZone({ zone_type: 'road', properties: asset.properties })?.sectionWidth).toBe(asset.sectionWidth);
    }
  }
});

it('does not open fixed street scenery as a route for an older shared variant id', () => {
  for (const id of ['barcelona_passatge', 'bow_river_pathway', 'inglewood_main_street',
    'montreal_plateau_residential_rue', 'road_diet_complete_street']) {
    const variant = `${id}_v0`;
    const zone = { zone_type: 'road' as const, properties: {
      road_archetype_id: id, road_selected_variant_id: variant, pick_place_street_section: variant,
    } };
    expect(canonicalStreetForZone(zone)).toBeUndefined();
  }
});

it('rejects fixed native scenes before they can inherit a procedural section or preset', () => {
  const historical = PUBLIC_REALM_RELEASE_ASSETS.filter(asset => asset.zoneType === 'road');
  const { choices: fixed, unavailable } = resolveCatalogueRoster(historical.map(asset => ({
    domain: 'street', archetype_id: String(asset.properties.road_archetype_id),
    variant_id: asset.model.variantId, placement_id: asset.id,
  })));
  expect(unavailable).toEqual([]);
  expect(fixed).toHaveLength(9);
  for (const choice of fixed) {
    const asset = choice.placements[0];
    const properties = { ...asset.properties, pick_place_street_section: asset.model.variantId };
    expect(() => canonicalStreetAsset({ choice, variant: choice.option.variants![0] })).toThrow(/fixed native/i);
    expect(canonicalStreetForZone({ zone_type: 'road', properties })).toBeUndefined();
    const zone = { id: asset.id, project_id: 'project', color: '#777', sort_order: 0, created_at: '', updated_at: '',
      zone_type: 'road', coordinates: [[-114, 51], [-113.999, 51]], properties } as SiteZone;
    expect(() => streetDesignUpdate(zone, LEGACY_SECTION_STREET_ASSETS[0])).toThrow(/fixed native/i);
  }
});

it('changes width and identity atomically, retaining the exact authored route', () => {
  const line = [[-114, 51], [-113.998, 51]];
  const zone = { id: 'street', project_id: 'project', color: '#777', sort_order: 0, created_at: '', updated_at: '', zone_type: 'road', coordinates: bufferLineToPolygon(line, 16), properties: { plan_centerline: line, terrain_elevation_m: 1100, public_realm_lego: { stale: true } } } as SiteZone;
  const asset = LEGACY_SECTION_STREET_ASSETS.find(a => a.id === 'calgary_collector_street')!;
  const update = streetDesignUpdate(zone, asset);
  expect(update.properties.plan_centerline).toEqual(line);
  expect(update.properties.terrain_elevation_m).toBe(1100);
  expect(update.properties.public_realm_lego).toBeUndefined();
  expect(update.properties.width).toBe(20);
  expect(update.coordinates).toEqual(bufferLineToPolygon(line, 20));
  const moved = streetCoordinateUpdate({ ...zone, ...update }, update.coordinates.map(([x, y]) => [x, y + .0001]));
  expect(moved.properties?.width).toBe(20);
  expect(streetAssetForZone({ ...zone, ...moved })?.sectionWidth).toBe(20);
});

it('refits a curved route when a different fixed street section is selected', () => {
  const controls = [[-114, 51], [-113.999, 51], [-113.999, 51.001]];
  const oldLine = roundAuthoredStreetRoute(controls, 16);
  const asset = LEGACY_SECTION_STREET_ASSETS.find(a => a.id === 'calgary_collector_street')!;
  const zone = { id: 'street', project_id: 'project', color: '#777', sort_order: 0,
    created_at: '', updated_at: '', zone_type: 'road', coordinates: bufferLineToPolygon(oldLine, 16),
    properties: { plan_centerline: oldLine, plan_route_controls: controls } } as SiteZone;
  const update = streetDesignUpdate(zone, asset);
  const expected = roundAuthoredStreetRoute(controls, 20, asset.properties);
  expect(update.properties.plan_route_controls).toEqual(controls);
  expect(update.properties.plan_centerline).toEqual(expected);
  expect(update.coordinates).toEqual(bufferLineToPolygon(expected, 20));
});

it('changes pathway finish without restoring a self-intersecting strip on a hairpin',()=>{
  const sx=111320*Math.cos(51*Math.PI/180);
  const controls=[[0,0],[20,0],[1,1],[20,2]].map(([x,y])=>[-114+x/sx,51+y/111320]);
  const old=PATHWAY_ASSETS[0];
  const zone: SiteZone={id:'path',project_id:'qa',color:'#777',sort_order:0,created_at:'',updated_at:'',
    zone_type:'road',coordinates:bufferPathwayToPolygon(controls,old.sectionWidth),
    properties:{...old.properties,plan_centerline:controls,plan_route_controls:controls}};
  for(const asset of PATHWAY_ASSETS){
    const update=streetDesignUpdate(zone,asset);
    expect(update.coordinates).toEqual(bufferPathwayToPolygon(update.properties.plan_centerline as number[][],asset.sectionWidth));
    expect(update.properties.plan_route_controls).toEqual(controls);
    expect(update.properties.road_selected_variant_id).toBe(asset.model.variantId);
  }
});
