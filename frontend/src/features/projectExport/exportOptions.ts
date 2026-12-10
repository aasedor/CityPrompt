import { CALGARY_3TM, NAD83_CSRS_UTM_11N, UTM_11N } from './projection';

export type ExportGrid = 'calgary-3tm' | 'utm-11n' | 'nad83-csrs-utm-11n' | 'local';
export const EXPORT_GRIDS: ReadonlyArray<{ id: ExportGrid; label: string }> = [
  { id: 'nad83-csrs-utm-11n', label: NAD83_CSRS_UTM_11N.label },
  { id: 'calgary-3tm', label: CALGARY_3TM.label },
  { id: 'utm-11n', label: UTM_11N.label },
  { id: 'local', label: 'Local metres from the site centre (0,0)' },
];

export const PLAN_SCALES = [250, 500, 1000, 2000, 5000, 10000] as const;
export const DEFAULT_PLAN_SCALE = 1000;

export const EXPORT_FILES = {
  dxf: { label: 'DXF', description: 'CAD drawing', name: 'plan.dxf', type: 'application/dxf' },
  geojson: { label: 'GeoJSON', description: 'GIS features', name: 'design.geojson', type: 'application/geo+json' },
  svg: { label: 'SVG', description: 'Editable vector plan', name: 'plan.svg', type: 'image/svg+xml' },
  pdf: { label: 'PDF', description: 'Print-ready plan', name: 'plan.pdf', type: 'application/pdf' },
  glb: { label: 'GLB', description: '3D model', name: 'design.glb', type: 'model/gltf-binary' },
} as const;
export type ExportFormat = keyof typeof EXPORT_FILES;
export const EXPORT_FORMATS = Object.keys(EXPORT_FILES) as ExportFormat[];
