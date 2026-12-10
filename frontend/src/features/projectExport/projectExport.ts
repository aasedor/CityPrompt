import type { SiteZone } from '@/types';
import { parsePersistedCenterline } from '@/utils/roadGeometry';
import { bridgeGroundApproachesForZone } from '@/components/viewer/globe/bridgeGroundApproaches';
import { roadBridgeSection } from '@/components/viewer/globe/roadBridgeAccess';
import type { StudyZone } from '@/features/referenceLayers/zoningStudy';
import { CALGARY_3TM, NAD83_CSRS_UTM_11N, UTM_11N, localProjector, projectTM, type TransverseMercator } from './projection';
import { createZip } from './zip';
import { DEFAULT_PLAN_SCALE, EXPORT_FILES, EXPORT_FORMATS, EXPORT_GRIDS, type ExportFormat, type ExportGrid } from './exportOptions';
import { PLAN_DRAWING_STYLE as STYLE, resolveProjectPlanLayout, type ProjectPlanLayout } from './projectPlanLayout';
import { writeProjectPlanPdf } from './projectPlanPdf';

/** CAD/GIS export of the student's own drawing. It never contains Google
 * Photorealistic 3D Tiles content or heights sampled from it (Map Tiles policy). */
export { EXPORT_GRIDS, type ExportGrid } from './exportOptions';

export const EXPORT_LAYERS = {
  SITE_BOUNDARY: { color: 1, svg: '#d97706', label: 'Site boundary' },
  BUILDINGS: { color: 5, svg: '#475569', label: 'Building footprints' },
  STREETS: { color: 8, svg: '#6b7280', label: 'Streets and paths (edges)' },
  STREET_CENTRELINES: { color: 2, svg: '#a16207', label: 'Street centrelines' },
  PARKS: { color: 3, svg: '#4d7c0f', label: 'Parks and open space' },
  GROUND_SURFACES: { color: 4, svg: '#0891b2', label: 'Ground surfaces' },
  PARKING: { color: 9, svg: '#9ca3af', label: 'Parking' },
  WATER: { color: 150, svg: '#0284c7', label: 'Water' },
  LAND_USE_STUDY: { color: 6, svg: '#a855f7', label: 'Land use study' },
  LABELS: { color: 7, svg: '#111827', label: 'Labels' },
} as const;
export type ExportLayer = keyof typeof EXPORT_LAYERS;

const ZONE_LAYER: Record<SiteZone['zone_type'], ExportLayer> = {
  site_boundary: 'SITE_BOUNDARY', building: 'BUILDINGS', residential: 'BUILDINGS', road: 'STREETS',
  green_space: 'PARKS', parking: 'PARKING', water: 'WATER', development_area: 'GROUND_SURFACES',
};

export interface ExportShape { layer: ExportLayer; kind: 'ring' | 'line'; points: number[][]; label?: string; properties: Record<string, unknown> }
export interface ExportInput {
  projectName: string;
  zones: SiteZone[];
  studyZones?: StudyZone[];
  studyTitle?: string;
  grid: ExportGrid;
  scale?: number;
  origin?: [number, number];
  exportedAt?: Date;
}

type SceneExport = { bytes: Uint8Array; notes?: string[] };

const validPoint = (p: unknown): p is number[] => Array.isArray(p) && p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1])
  && Math.abs(Number(p[0])) <= 180 && Math.abs(Number(p[1])) <= 90;
function openRing(points: number[][]): number[][] {
  const clean = points.filter(validPoint).map(p => [p[0], p[1]]);
  if (clean.length > 1 && clean[0][0] === clean[clean.length - 1][0] && clean[0][1] === clean[clean.length - 1][1]) clean.pop();
  return clean;
}
function zoneLabel(zone: SiteZone): string | undefined {
  const props = zone.properties ?? {};
  const name = typeof zone.name === 'string' && zone.name.trim() ? zone.name.trim() : '';
  const label = typeof props.label === 'string' ? props.label.trim() : '';
  return name || label || undefined;
}
const PUBLIC_PROPERTIES = ['height', 'floors', 'floor_height', 'width', 'lane_count', 'development_type', 'development_archetype_id',
  'development_selected_variant_id', 'road_archetype_id', 'road_selected_variant_id', 'green_space_archetype_id', 'ground_surface_material',
  'bridge_approach_road_class', 'bridge_ground_approaches', 'bridge_deck_height_m', 'bridge_bank_offsets_m'] as const;

/** Collect the authored shapes, in WGS84, by export layer. */
export function collectShapes(zones: SiteZone[], studyZones: StudyZone[] = []): ExportShape[] {
  const shapes: ExportShape[] = [];
  for (const zone of zones) {
    const layer = ZONE_LAYER[zone.zone_type];
    const ring = openRing(zone.coordinates ?? []);
    if (!layer || ring.length < 3) continue;
    const properties: Record<string, unknown> = { id: zone.id, zone_type: zone.zone_type };
    for (const key of PUBLIC_PROPERTIES) if (zone.properties?.[key] !== undefined) properties[key] = zone.properties[key];
    if (zone.is_active_boundary) properties.active_boundary = true;
    shapes.push({ layer, kind: 'ring', points: ring, label: zoneLabel(zone), properties });
    if (zone.zone_type === 'road') {
      const centreline = parsePersistedCenterline(zone.properties?.plan_centerline);
      if (centreline) {
        const ends = roadBridgeSection(zone.properties?.road_selected_variant_id) && bridgeGroundApproachesForZone(zone)?.ends;
        const route = ends ? [ends[0].foot, ...centreline, ends[1].foot] : centreline;
        shapes.push({ layer: 'STREET_CENTRELINES', kind: 'line', points: route.map(p => [p[0], p[1]]), properties: { id: zone.id } });
      }
    }
  }
  for (const study of studyZones) for (const [ringIndex, ring] of study.rings.entries()) {
    const open = openRing(ring);
    if (open.length >= 3) shapes.push({ layer: 'LAND_USE_STUDY', kind: 'ring', points: open,
      label: ringIndex === 0 ? study.custom ? study.label : study.district?.designation ?? study.label : undefined,
      properties: { id: study.id, district: study.district?.designation ?? null, custom: Boolean(study.custom), origin: study.origin, ring: ringIndex } });
  }
  return shapes;
}

export function exportOrigin(zones: SiteZone[]): [number, number] {
  const boundary = zones.find(z => z.zone_type === 'site_boundary' && z.is_active_boundary) ?? zones.find(z => z.zone_type === 'site_boundary');
  const points = openRing((boundary ?? zones[0])?.coordinates ?? []);
  if (!points.length) return [-114.0719, 51.0447];
  const [w, s, e, n] = points.reduce(([w, s, e, n], [x, y]) => [Math.min(w, x), Math.min(s, y), Math.max(e, x), Math.max(n, y)], [Infinity, Infinity, -Infinity, -Infinity]);
  return [(w + e) / 2, (s + n) / 2];
}

export function gridProjector(grid: ExportGrid, origin: [number, number]): (p: number[]) => [number, number] {
  if (grid === 'local') return localProjector(origin, CALGARY_3TM);
  const grids: Record<Exclude<ExportGrid,'local'>, TransverseMercator> = {
    'calgary-3tm': CALGARY_3TM, 'utm-11n': UTM_11N, 'nad83-csrs-utm-11n': NAD83_CSRS_UTM_11N,
  };
  const tm = grids[grid];
  return ([lng, lat]) => projectTM(lng, lat, tm);
}

const centroid = (points: number[][]) => points.reduce(([x, y], p) => [x + p[0] / points.length, y + p[1] / points.length], [0, 0]);
const fmt = (v: number) => (Math.round(v * 1000) / 1000).toFixed(3);

/** AutoCAD R12 ASCII DXF (opens in AutoCAD, Rhino, SketchUp import, LibreCAD, QGIS). Metres. */
export function toDxf(shapes: ExportShape[], project: (p: number[]) => [number, number]): string {
  const out: string[] = [];
  const add = (...pairs: (string | number)[]) => { for (const v of pairs) out.push(String(v)); };
  add(0, 'SECTION', 2, 'HEADER', 9, '$ACADVER', 1, 'AC1009', 9, '$INSUNITS', 70, 6, 0, 'ENDSEC');
  const layers = Object.entries(EXPORT_LAYERS);
  add(0, 'SECTION', 2, 'TABLES', 0, 'TABLE', 2, 'LAYER', 70, layers.length);
  for (const [name, def] of layers) add(0, 'LAYER', 2, name, 70, 0, 62, def.color, 6, 'CONTINUOUS');
  add(0, 'ENDTAB', 0, 'ENDSEC', 0, 'SECTION', 2, 'ENTITIES');
  for (const shape of shapes) {
    add(0, 'POLYLINE', 8, shape.layer, 66, 1, 10, '0.0', 20, '0.0', 30, '0.0', 70, shape.kind === 'ring' ? 1 : 0);
    for (const point of shape.points) { const [x, y] = project(point); add(0, 'VERTEX', 8, shape.layer, 10, fmt(x), 20, fmt(y), 30, '0.0'); }
    add(0, 'SEQEND', 8, shape.layer);
    if (shape.label && shape.kind === 'ring') {
      const [x, y] = project(centroid(shape.points));
      add(0, 'TEXT', 8, 'LABELS', 10, fmt(x), 20, fmt(y), 30, '0.0', 40, '2.0', 1, shape.label.replace(/[\r\n]+/g, ' ').slice(0, 250), 72, 1, 11, fmt(x), 21, fmt(y), 31, '0.0');
    }
  }
  add(0, 'ENDSEC', 0, 'EOF');
  return out.join('\r\n') + '\r\n';
}

/** GeoJSON FeatureCollection in WGS84 (RFC 7946), for QGIS/ArcGIS. */
export function toGeoJson(shapes: ExportShape[]): string {
  const studyRings = new Map<unknown, ExportShape[]>();
  for (const shape of shapes) {
    if (shape.layer !== 'LAND_USE_STUDY') continue;
    let group = studyRings.get(shape.properties.id);
    if (!group) studyRings.set(shape.properties.id, group = []);
    group.push(shape);
  }
  const polygon = (shape: ExportShape) => [...shape.points, shape.points[0]].map(([x,y]) => [x,y]);
  return JSON.stringify({
    type: 'FeatureCollection',
    features: shapes.filter(shape=>shape.layer!=='LAND_USE_STUDY'||shape.properties.ring===0).map(shape => ({
      type: 'Feature',
      properties: { layer: shape.layer, ...(shape.label ? { label: shape.label } : {}), ...shape.properties },
      geometry: shape.kind === 'ring'
        ? { type: 'Polygon', coordinates: (studyRings.get(shape.layer==='LAND_USE_STUDY'?shape.properties.id:undefined) ?? [shape]).map(polygon) }
        : { type: 'LineString', coordinates: shape.points.map(([x, y]) => [x, y]) },
    })),
  }, null, 2);
}

const escapeXml = (value: string) => value.replace(/[<>&"']/g, c => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!);

/** Plan drawing as layered SVG (Illustrator, Inkscape, Affinity). One group per layer. */
export function toSvg(shapes: ExportShape[], origin: [number, number], title: string): string {
  return svgFromLayout(resolveProjectPlanLayout(shapes,origin,DEFAULT_PLAN_SCALE),title);
}

function svgFromLayout(plan: ProjectPlanLayout, title: string): string {
  const { widthMm: width, heightMm: height, scaleBar: bar, northArrow: arrow } = plan;
  const toPoint = ([x,y]: number[]) => `${fmt(x)},${fmt(y)}`;
  const groups = (Object.keys(EXPORT_LAYERS) as ExportLayer[]).filter(layer => layer !== 'LABELS').map(layer => {
    const items = plan.shapes.filter(shape => shape.layer === layer);
    if (!items.length) return '';
    const def = EXPORT_LAYERS[layer];
    const body = items.map(shape => shape.kind === 'ring'
      ? `<polygon points="${shape.points.map(toPoint).join(' ')}" fill="none" stroke="${def.svg}" stroke-width="${layer === 'SITE_BOUNDARY' ? STYLE.boundaryStrokeMm : STYLE.ringStrokeMm}"/>`
      : `<polyline points="${shape.points.map(toPoint).join(' ')}" fill="none" stroke="${def.svg}" stroke-width="${STYLE.lineStrokeMm}" stroke-dasharray="${STYLE.lineDashMm.join(' ')}"/>`).join('\n    ');
    return `  <g id="${layer}" inkscape:groupmode="layer" inkscape:label="${layer}">\n    ${body}\n  </g>`;
  }).filter(Boolean);
  const labels = plan.labels.map(({ x,y,text }) =>
    `<text x="${fmt(x)}" y="${fmt(y)}" font-family="Arial, sans-serif" font-size="${STYLE.labelSizeMm}" text-anchor="middle">${escapeXml(text)}</text>`);
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="${width}mm" height="${height}mm" viewBox="0 0 ${width} ${height}">
  <title>${escapeXml(title)}</title>
${groups.join('\n')}
  <g id="LABELS" inkscape:groupmode="layer" inkscape:label="LABELS">
    ${labels.join('\n    ')}
  </g>
  <g id="SCALE_AND_NORTH" inkscape:groupmode="layer" inkscape:label="SCALE_AND_NORTH">
    <text x="${plan.title.x}" y="${plan.title.y}" font-family="Arial, sans-serif" font-size="${STYLE.titleSizeMm}">${escapeXml(title)}</text>
    <rect x="${bar.x}" y="${bar.y}" width="${fmt(bar.widthMm)}" height="${STYLE.scaleBarHeightMm}" fill="#111827"/>
    <text x="${bar.x}" y="${bar.textY}" font-family="Arial, sans-serif" font-size="${STYLE.annotationSizeMm}">0</text>
    <text x="${fmt(bar.x + bar.widthMm)}" y="${bar.textY}" font-family="Arial, sans-serif" font-size="${STYLE.annotationSizeMm}" text-anchor="middle">${bar.metres} m</text>
    <text x="${bar.captionX}" y="${bar.textY}" font-family="Arial, sans-serif" font-size="${STYLE.annotationSizeMm}">1:${plan.scale}</text>
    <path d="M${arrow.x} ${arrow.y} l${STYLE.northArrowHalfWidthMm} ${STYLE.northArrowHeightMm} l${-STYLE.northArrowHalfWidthMm} ${STYLE.northArrowNotchMm - STYLE.northArrowHeightMm} l${-STYLE.northArrowHalfWidthMm} ${STYLE.northArrowHeightMm - STYLE.northArrowNotchMm} z" fill="#111827"/>
    <text x="${arrow.x}" y="${arrow.textY}" font-family="Arial, sans-serif" font-size="${STYLE.annotationSizeMm}" text-anchor="middle">N</text>
  </g>
</svg>
`;
}

function exportReadme(input: ExportInput, origin: [number, number], counts: Record<string, number>, formats: ExportFormat[], scene?: SceneExport): string {
  const grid = EXPORT_GRIDS.find(g => g.id === input.grid)!;
  const when = (input.exportedAt ?? new Date()).toISOString();
  return [
    `CityPrompt project export: ${input.projectName}`,
    `Exported: ${when}`,
    '',
    'Files',
    ...formats.map(format => `- ${EXPORT_FILES[format].name}: ${EXPORT_FILES[format].description}.`),
    ...(formats.includes('dxf') ? [`DXF coordinates: ${grid.label}. Plans use z = 0.`] : []),
    ...(formats.includes('geojson') ? ['GIS features use WGS84 longitude/latitude (EPSG:4326) and include saved building heights and floors.'] : []),
    ...(formats.some(format => format === 'svg' || format === 'pdf') ? [`Vector plans are north up at 1:${input.scale ?? DEFAULT_PLAN_SCALE}. Print at actual size.`] : []),
    ...(formats.includes('glb') ? ['3D geometry uses metres, Y up, at the site centre on a flat datum.'] : []),
    '',
    `Site centre (origin for local coordinates): ${origin[1].toFixed(6)}, ${origin[0].toFixed(6)} (lat, lng)`,
    '',
    'Layers: ' + Object.entries(counts).filter(([, n]) => n > 0).map(([layer, n]) => `${layer} (${n})`).join(', '),
    '',
    'Authored data sources',
    '- Site zones, building models and placed details saved in the project.',
    '- Google Photorealistic 3D Tiles are licensed for display in the viewer. The export uses a flat authored datum.',
    ...(input.studyZones?.length ? ['- Proposed studies may reuse outlines from land-use data published under the Open Government Licence - City of Calgary (https://data.calgary.ca/d/u45n-7awa).'] : []),
    ...(scene?.notes?.length ? ['', '3D geometry notes', ...scene.notes.map(note => `- ${note}`)] : []),
    '',
    ...(formats.includes('dxf') && input.grid === 'nad83-csrs-utm-11n' ? ['DXF datum conversion uses EPSG:1946 in reverse before EPSG:2955. EPSG rates the datum operation at 1 m accuracy.'] : []),
  ].join('\n') + '\n';
}

export function buildProjectDownload(input: ExportInput, selected: readonly ExportFormat[], scene?: SceneExport) {
  const formats = EXPORT_FORMATS.filter(format => selected.includes(format));
  if (!formats.length) throw new Error('Choose at least one file format.');
  if (formats.includes('glb') && !scene) throw new Error('The 3D model could not be prepared.');
  const shapes = collectShapes(input.zones, input.studyZones);
  const origin = input.origin ?? exportOrigin(input.zones);
  const counts = Object.fromEntries((Object.keys(EXPORT_LAYERS) as ExportLayer[]).map(layer => [layer, shapes.filter(s => s.layer === layer).length]));
  counts.LABELS = shapes.filter(s => s.label && s.kind === 'ring').length;
  const layout = formats.includes('svg') || formats.includes('pdf')
    ? resolveProjectPlanLayout(shapes, origin, input.scale ?? DEFAULT_PLAN_SCALE) : undefined;
  const title = input.studyTitle ? `${input.projectName} · ${input.studyTitle}` : input.projectName;
  const writers = {
    dxf: () => toDxf(shapes, gridProjector(input.grid, origin)),
    geojson: () => toGeoJson(shapes),
    svg: () => svgFromLayout(layout!, title),
    pdf: () => writeProjectPlanPdf(layout!, title, EXPORT_LAYERS),
    glb: () => scene!.bytes,
  };
  const entries = formats.map(format => ({ name: EXPORT_FILES[format].name, content: writers[format]() }));
  const safe = input.projectName.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'project';
  if (formats.length === 1) {
    const content = entries[0].content;
    const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
    return { bytes, fileName: `${safe}.${formats[0]}`, contentType: EXPORT_FILES[formats[0]].type, counts };
  }
  const readme = { name: 'README.txt', content: exportReadme(input, origin, counts, formats, scene) };
  const bytes = createZip([...entries, readme], input.exportedAt);
  return { bytes, fileName: `${safe}-export.zip`, contentType: 'application/zip', counts };
}

export function buildProjectExport(input: ExportInput, scene?: SceneExport) {
  const formats = EXPORT_FORMATS.filter(format => format !== 'glb' || scene);
  const { bytes: zip, fileName, counts } = buildProjectDownload(input, formats, scene);
  return { zip, fileName, counts };
}
