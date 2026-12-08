import { describe, expect, it, vi } from 'vitest';
import type { SiteZone } from '@/types';
import { placeAsset, type PlaceAsset } from './catalogue';
import * as catalogue from './catalogue';
import { rectangleAt, rectangleDimensions, resizeRectangleCorner, placementProblem } from './geometry';
import { metersPerDegLon, METERS_PER_DEG_LAT } from '@/components/viewer/mapEngine/geoUtils';

const center=[-114.04677,51.04542];
const zone=(coords:number[][],type='building',id='z')=>({id,zone_type:type,coordinates:coords} as SiteZone);
// Geometry limits are independent of which house is in the current catalogue.
const boundedPlot={minWidth:12,minDepth:16,maxSize:240,properties:{}} as PlaceAsset;
describe('pick and reshape geometry',()=>{
  it('fits a courtyard office beside another office and up to a sidewalk at its native size', () => {
    const office = placeAsset('clay_brick_timber_two_storey_office');
    const properties = catalogue.placementProperties(office);
    const at = (east: number, north: number) => [
      center[0] + east / metersPerDegLon(center[1]), center[1] + north / METERS_PER_DEG_LAT,
    ];
    const street = zone(rectangleAt(at(0, -14.24), 80, 16), 'road', 'street');
    const neighbour = { ...zone(rectangleAt(at(14.44, 0), 14.4, 12.4), 'building', 'neighbour'), properties };
    const plot = rectangleAt(center, office.width, office.depth);
    expect([office.width, office.depth]).toEqual([14.4, 12.4]);
    expect(office.nativeDimensions?.slice(0, 2)).toEqual([14.359999656677246, 12.359999656677246]);
    expect(placementProblem(plot, [street, neighbour], null, undefined, { properties })).toBeNull();
    expect(placementProblem(rectangleAt(at(.5, 0), office.width, office.depth), [neighbour], null,
      undefined, { properties })).toMatch(/overlaps/i);
  });
  it('preserves a locked tower footprint even if a stale corner drag reaches the geometry handler',()=>{
    const asset=placeAsset('claude_trial_brick_podium_condo_tower');
    const coordinates=rectangleAt(center,57.04,47.04,35);
    expect(resizeRectangleCorner(coordinates,0,center,asset)).toEqual(coordinates);
  });
  it('keeps reviewed scale-band plots resizable when editable is omitted',()=>{
    const asset={...boundedPlot,footprintProgram:{...placeAsset('trial_postwar_bungalow').footprintProgram!,editable:undefined}};
    const coordinates=rectangleAt(center,36,24);
    const resized=resizeRectangleCorner(coordinates,0,coordinates[2],asset);
    expect(rectangleDimensions(resized).width).toBeCloseTo(12,3);
    expect(rectangleDimensions(resized).depth).toBeCloseTo(16,3);
  });
  it.each([0,37,90,175])('keeps metre dimensions at latitude 51 at %s degrees',angle=>{
    const d=rectangleDimensions(rectangleAt(center,36,16,angle));
    expect(d.width).toBeCloseTo(36,4);expect(d.depth).toBeCloseTo(16,4);
    expect(d.degrees).toBeCloseTo(angle,4);
  });
  it.each([0,1,2,3])('corner %s keeps its opposite fixed and cannot flatten a house',corner=>{
    const coords=rectangleAt(center,36,16,35),fixed=coords[(corner+2)%4];
    const resized=resizeRectangleCorner(coords,corner,fixed,boundedPlot);
    const d=rectangleDimensions(resized);
    expect(d.width).toBeCloseTo(12,3);expect(d.depth).toBeCloseTo(16,3);
    expect(d.degrees).toBeCloseTo(35,3);
    expect(resized[(corner+2)%4][0]).toBeCloseTo(fixed[0],8);
    expect(resized[(corner+2)%4][1]).toBeCloseTo(fixed[1],8);
  });
  it('requires prepared level ground only for a building with that reviewed placement constraint', () => {
    const fixture = placeAsset('validation_brewery_crystal_brewhouse');
    const properties = catalogue.placementProperties(fixture);
    const assetForZone = catalogue.assetForZone;
    const lookup = vi.spyOn(catalogue, 'assetForZone').mockImplementation((source) =>
      source.properties?.pick_place_model_revision === fixture.model.revision
        ? { ...fixture, preparedLevelOnly: true }
        : assetForZone(source));
    const plot = rectangleAt(center, fixture.width, fixture.depth);
    const boundary = zone(rectangleAt(center, 200, 200), 'site_boundary');
    const prepared = { ...boundary, properties: { community_3d_mask_existing_tiles: true } };
    const natural = { ...prepared, properties: { ...prepared.properties, terrain_strategy: 'landscape' as const } };

    try {
      expect(placementProblem(plot, [], null, undefined, { properties })).toMatch(/prepared level/i);
      expect(placementProblem(plot, [], boundary, undefined, { properties })).toMatch(/Review ground/);
      expect(placementProblem(plot, [], natural, undefined, { properties })).toMatch(/Review ground/);
      expect(placementProblem(plot, [], prepared, undefined, { properties })).toBeNull();
      expect(placementProblem(plot, [], natural)).toBeNull();
    } finally {
      lookup.mockRestore();
    }
  });
  it('prevents crossing a concave boundary even if every corner fits',()=>{
    const c=rectangleAt(center,100,100);
    const inset=rectangleAt(center,10,100);
    const notch=[c[0],c[1],c[2],[inset[2][0],c[2][1]],[inset[2][0],center[1]],[inset[3][0],center[1]],[inset[3][0],c[3][1]],c[3]];
    expect(placementProblem(rectangleAt(center,40,40),[],zone(notch,'site_boundary'))).toMatch(/boundary/);
  });
  it('keeps fixed local park models on prepared level ground', async () => {
    vi.stubEnv('MODE', 'development');
    vi.resetModules();
    try {
      const { LOCAL_NATIVE_PARK_ASSETS } = await import('./assetRegistry');
      const { placementProperties } = await import('./catalogue');
      const { placementProblem } = await import('./geometry');
      const park = LOCAL_NATIVE_PARK_ASSETS.find(asset => asset.label === 'Tanner Springs Park')!;
      const plot = rectangleAt(center, park.width, park.depth);
      const boundary = zone(rectangleAt(center, 200, 200), 'site_boundary');
      const retained = { ...boundary, properties: { community_3d_mask_existing_tiles: false } };
      const prepared = { ...boundary, properties: { community_3d_mask_existing_tiles: true } };
      const options = { properties: placementProperties(park, undefined, plot) };

      expect(placementProblem(plot, [], retained, undefined, options)).toMatch(/park needs a prepared level site.*Review ground/);
      expect(placementProblem(plot, [], null, undefined, options)).toMatch(/Create a site boundary/);
      expect(placementProblem(plot, [], prepared, undefined, options)).toBeNull();
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });
  it('rejects overlaps, allows movement of the same object, and permits clear space',()=>{
    const coords=rectangleAt(center,12,16),boundary=zone(rectangleAt(center,90,93),'site_boundary');
    expect(placementProblem(coords,[zone(coords)],boundary)).toMatch(/overlaps/);
    expect(placementProblem(coords,[zone(coords)],boundary,'z')).toBeNull();
    expect(placementProblem(coords,[],boundary)).toBeNull();
    expect(placementProblem(rectangleAt(center,100,100),[],boundary)).toMatch(/boundary/);
  });
  it('identifies the overlapping neighbour by its saved name or catalogue label',()=>{
    const coords=rectangleAt(center,20,20);
    expect(placementProblem(coords,[{...zone(coords),name:'Corner homes'}])).toContain('overlaps Corner homes');
    const park=placeAsset('native-park:student_garden_square_v1--native-v1');
    expect(placementProblem(coords,[{...zone(coords,'green_space'),properties:{pick_place_asset:park.id}}])).toContain(`overlaps ${park.label}`);
  });
  it('protects streets from park placement while allowing street-to-street junctions', () => {
    const park = rectangleAt(center,52,39,90);
    const road = zone(rectangleAt(center,23,150),'road','main-street');
    expect(placementProblem(park,[road])).toContain('Leave the street and sidewalks clear');
    expect(placementProblem(park,[road],null,undefined,{allowStreetIntersections:true})).toBeNull();
    expect(placementProblem(road.coordinates,[zone(park,'green_space','basketball')],null,'main-street',
      {allowStreetIntersections:true})).toContain('overlaps');
  });
});
