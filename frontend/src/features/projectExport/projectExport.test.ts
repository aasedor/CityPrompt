import { describe, expect, it } from 'vitest';
import type { SiteZone } from '@/types';
import { CALGARY_3TM, NAD83_CSRS_UTM_11N, UTM_11N, projectTM } from './projection';
import { crc32, createZip } from './zip';
import { buildProjectDownload, buildProjectExport, collectShapes, exportOrigin, gridProjector, toDxf, toGeoJson, toSvg } from './projectExport';

// Reference values from pyproj 3.x (WGS84 → tmerc lon_0=-114 k=0.9999, and EPSG:32611).
const REFERENCE: Array<[number, number, [number, number], [number, number]]> = [
  [-114.0571, 51.0453, [-4003.9825, 5656561.1281], [706282.022, 5658983.7594]],
  [-114.071, 50.958, [-4988.0343, 5646850.9709], [705693.8092, 5649239.4487]],
  [-113.9, 51.2, [6988.8461, 5673773.0803], [716566.6172, 5676633.924]],
  [-114.3, 50.85, [-21125.0007, 5634878.0457], [690053.9233, 5636618.3982]],
];

const zone = (id: string, zone_type: SiteZone['zone_type'], coordinates: number[][], properties: SiteZone['properties'] = {}, extra: Partial<SiteZone> = {}): SiteZone =>
  ({ id, project_id: 'p', zone_type, coordinates, color: '#888', sort_order: 0, created_at: '', updated_at: '', properties, ...extra });
const square = (lng: number, lat: number, d: number) => [[lng, lat], [lng + d, lat], [lng + d, lat + d], [lng, lat + d], [lng, lat]];
const ZONES: SiteZone[] = [
  zone('site', 'site_boundary', square(-114.072, 50.957, 0.004), {}, { is_active_boundary: true }),
  zone('b1', 'building', square(-114.071, 50.958, 0.0004), { height: 24, floors: 8 }, { name: 'Tower A' }),
  zone('r1', 'road', square(-114.0715, 50.9575, 0.0002), { plan_centerline: [[-114.0715, 50.9575], [-114.069, 50.9575]], width: 18 }),
  zone('g1', 'development_area', square(-114.070, 50.959, 0.0003), { ground_surface_material: 'asphalt' }),
  zone('bad', 'green_space', [[-114, 51], [999, 51]]),
];

describe('transverse Mercator export grids', () => {
  it('converts WGS84 drawing coordinates to the NAD83(CSRS) datum before UTM projection', () => {
    // PROJ TransformerGroup, inverse of EPSG:1946 then EPSG:2955.
    const [easting,northing] = projectTM(-114.0719,51.0447,NAD83_CSRS_UTM_11N);
    expect(easting).toBeCloseTo(705248.483838165,2);
    expect(northing).toBeCloseTo(5658874.976807386,2);
  });
  it.each(REFERENCE)('projects %f, %f to Calgary 3TM and UTM 11N within 1 cm', (lng, lat, tm3, utm) => {
    const [x, y] = projectTM(lng, lat, CALGARY_3TM);
    expect(Math.abs(x - tm3[0])).toBeLessThan(0.01);
    expect(Math.abs(y - tm3[1])).toBeLessThan(0.01);
    const [ux, uy] = projectTM(lng, lat, UTM_11N);
    expect(Math.abs(ux - utm[0])).toBeLessThan(0.01);
    expect(Math.abs(uy - utm[1])).toBeLessThan(0.01);
  });
  it('local grid puts the site centre at 0,0', () => {
    const origin = exportOrigin(ZONES);
    const [x, y] = gridProjector('local', origin)(origin);
    expect(Math.abs(x)).toBeLessThan(1e-6);
    expect(Math.abs(y)).toBeLessThan(1e-6);
  });
});

describe('zip writer', () => {
  it('computes standard CRC-32', () => {
    expect(crc32(new TextEncoder().encode('hello'))).toBe(0x3610a686);
  });
  it('writes local headers, a central directory and an end record', () => {
    const zip = createZip([{ name: 'a.txt', content: 'abc' }, { name: 'b.txt', content: 'de' }], new Date(2026, 11, 8, 12, 0, 0));
    const view = new DataView(zip.buffer);
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    const end = zip.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    const centralOffset = view.getUint32(end + 16, true);
    expect(view.getUint32(centralOffset, true)).toBe(0x02014b50);
  });
});

describe('project export', () => {
  it('collects authored shapes by layer, skips invalid geometry and adds street centrelines', () => {
    const shapes = collectShapes(ZONES);
    expect(shapes.map(s => s.layer).sort()).toEqual(['BUILDINGS', 'GROUND_SURFACES', 'SITE_BOUNDARY', 'STREETS', 'STREET_CENTRELINES']);
    const building = shapes.find(s => s.layer === 'BUILDINGS')!;
    expect(building.points).toHaveLength(4); // closing point removed
    expect(building.label).toBe('Tower A');
    expect(building.properties).toMatchObject({ height: 24, floors: 8 });
  });
  it('writes an R12 DXF with every layer defined and metre coordinates on the chosen grid', () => {
    const shapes = collectShapes(ZONES);
    const dxf = toDxf(shapes, gridProjector('calgary-3tm', exportOrigin(ZONES)));
    expect(dxf).toContain('AC1009');
    for (const layer of ['SITE_BOUNDARY', 'BUILDINGS', 'STREETS', 'STREET_CENTRELINES', 'LAND_USE_STUDY', 'LABELS']) expect(dxf).toContain(`\r\n${layer}\r\n`);
    expect(dxf.match(/\r\nPOLYLINE\r\n/g)).toHaveLength(shapes.length);
    expect(dxf).toContain('\r\nTower A\r\n');
    const [x, y] = projectTM(-114.071, 50.958, CALGARY_3TM);
    expect(dxf).toContain(x.toFixed(3));
    expect(dxf).toContain(y.toFixed(3));
    expect(dxf.trimEnd().endsWith('EOF')).toBe(true);
  });
  it('writes closed WGS84 polygons and centreline strings to GeoJSON', () => {
    const geo = JSON.parse(toGeoJson(collectShapes(ZONES)));
    const polygon = geo.features.find((f: { properties: { layer: string } }) => f.properties.layer === 'BUILDINGS');
    const ring = polygon.geometry.coordinates[0];
    expect(ring[0]).toEqual(ring[ring.length - 1]);
    expect(geo.features.some((f: { geometry: { type: string } }) => f.geometry.type === 'LineString')).toBe(true);
  });
  it('writes a layered SVG with a scale bar and escaped labels', () => {
    const svg = toSvg(collectShapes([...ZONES, zone('b2', 'building', square(-114.0705, 50.958, 0.0002), {}, { name: 'Café & <Shop>' })]), exportOrigin(ZONES), 'Test');
    expect(svg).toContain('<g id="BUILDINGS"');
    expect(svg).toContain('id="SCALE_AND_NORTH"');
    expect(svg).toContain('Café &amp; &lt;Shop&gt;');
    expect(svg).not.toContain('NaN');
  });
  it('downloads one file directly and packages only the requested files for a combination', () => {
    const input = { projectName: 'Group 3', zones: ZONES, grid: 'local' as const };
    const geo = buildProjectDownload(input, ['geojson']);
    expect(geo.fileName).toBe('Group-3.geojson');
    expect(geo.contentType).toBe('application/geo+json');
    expect(JSON.parse(new TextDecoder().decode(geo.bytes)).type).toBe('FeatureCollection');
    const pdf = buildProjectDownload(input, ['pdf']);
    expect(new TextDecoder().decode(pdf.bytes.slice(0, 5))).toBe('%PDF-');
    const mix = new TextDecoder().decode(buildProjectDownload(input, ['pdf', 'svg']).bytes);
    expect(mix).toContain('plan.pdf');
    expect(mix).toContain('plan.svg');
    expect(mix).toContain('README.txt');
    for (const other of ['plan.dxf', 'design.geojson', 'design.glb']) expect(mix).not.toContain(other);
    expect(() => buildProjectDownload(input, [])).toThrow(/format/i);
    expect(() => buildProjectDownload(input, ['glb'])).toThrow(/3D/);
  });
  it('packages the files with a readme that states what is excluded', () => {
    const result = buildProjectExport({ projectName: 'Anderson Test / Group 3', zones: ZONES, grid: 'calgary-3tm', exportedAt: new Date(2026, 11, 8) });
    expect(result.fileName).toBe('Anderson-Test-Group-3-export.zip');
    const text = new TextDecoder().decode(result.zip);
    for (const name of ['plan.dxf', 'design.geojson', 'plan.svg', 'plan.pdf', 'README.txt']) expect(text).toContain(name);
    expect(text).toContain('Google Photorealistic 3D Tiles');
    expect(result.counts.BUILDINGS).toBe(1);
  });
});
