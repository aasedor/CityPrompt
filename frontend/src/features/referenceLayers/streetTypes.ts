import { CALGARY_TRANSPORT_ROOT } from './existingTransport';
import type { ReferenceFeature, ReferenceLayer } from './api';
import { clipSegment, type StreetBounds } from './streetNames';
import type { Position } from './zoningLabels';

/**
 * S3: street typology from the City's Street_Centreline `CTP_CLASS` field
 * (Calgary Transportation Plan class). Groups keep the legend to eight swatches;
 * the click card and inspector show the exact City class.
 */
export const ROAD_CLASSIFICATION_URL = 'https://www.calgary.ca/planning/transportation/road-classification.html';
export const STREET_TYPES_LAYER_ID = 'street-types:ctp-class';
export const CTP_CLASS_FIELD = 'CTP class';
export const STREET_TYPE_RECORD_LIMIT = 600;

export const STREET_TYPE_GROUPS = [
  { id: 'skeletal', label: 'Skeletal Road', color: '#7f1d1d', classes: ['Skeletal Road'] },
  { id: 'arterial', label: 'Arterial', color: '#ea580c', classes: ['Arterial Street', 'Industrial Arterial', 'Local Arterial', 'Urban Boulevard', 'Parkway'] },
  { id: 'collector', label: 'Collector', color: '#ca8a04', classes: ['Primary Collector', 'Collector', 'Neighbourhood Boulevard'] },
  { id: 'activity', label: 'Activity Centre Street', color: '#c026d3', classes: ['Activity Center Street', 'Activity Centre Street'] },
  { id: 'residential', label: 'Residential Street', color: '#2563eb', classes: ['Residential Street'] },
  { id: 'industrial', label: 'Industrial Street', color: '#57534e', classes: ['Industrial Street'] },
  { id: 'lanes', label: 'Lanes', color: '#0d9488', classes: ['Lanes (Alleys)'] },
  { id: 'other', label: 'Other or not classified', color: '#9ca3af', classes: [] as string[] },
] as const;
export type StreetTypeGroup = typeof STREET_TYPE_GROUPS[number];

export function streetTypeGroup(ctpClass: unknown): StreetTypeGroup {
  const value = typeof ctpClass === 'string' ? ctpClass.trim().toLowerCase() : '';
  return STREET_TYPE_GROUPS.find(group => (group.classes as readonly string[]).some(name => name.toLowerCase() === value))
    ?? STREET_TYPE_GROUPS[STREET_TYPE_GROUPS.length - 1];
}

/** Plain-language summaries of the City's road classification page (checked 2026-12-08). Classes it doesn't describe have none. */
export const STREET_TYPE_DEFINITIONS: Record<string, string> = {
  'Skeletal Road': 'Moves vehicles over long distances at high speed, with limited direct access (formerly expressways and freeways).',
  'Arterial Street': 'A fairly direct link between several communities and major destinations; much of the Primary Transit Network.',
  'Industrial Arterial': 'Gives the highest priority to moving heavy trucks efficiently, usually at lower speeds.',
  'Urban Boulevard': 'The backbone of higher-density corridors and activity centres, putting walking, cycling and transit first.',
  'Parkway': 'Designed to fit with natural areas, putting walking and cycling first.',
  'Neighbourhood Boulevard': 'A smaller-scale urban boulevard serving local destinations, putting walking and cycling first.',
};

export function streetTypesLayer(features: unknown[], bounds: StreetBounds, retrieved = new Date().toISOString()): ReferenceLayer {
  const lines: ReferenceFeature[] = [];
  for (const [index, raw] of features.slice(0, STREET_TYPE_RECORD_LIMIT).entries()) {
    if (!raw || typeof raw !== 'object') continue;
    const feature = raw as { properties?: Record<string, unknown>; geometry?: { type?: string; coordinates?: unknown } };
    const properties = feature.properties ?? {};
    if (String(properties.BUILT_STATUS ?? '').toUpperCase() !== 'BUILT') continue;
    const paths = feature.geometry?.type === 'LineString' ? [feature.geometry.coordinates]
      : feature.geometry?.type === 'MultiLineString' && Array.isArray(feature.geometry.coordinates) ? feature.geometry.coordinates : [];
    const clipped: Position[][] = [];
    for (const path of paths) {
      if (!Array.isArray(path) || path.length > 2000) continue;
      for (let i = 1; i < path.length; i += 1) {
        const a = path[i - 1], b = path[i];
        if (![a, b].every(p => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))) continue;
        const segment = clipSegment(a as Position, b as Position, bounds);
        if (segment) clipped.push(segment);
      }
    }
    if (!clipped.length) continue;
    const ctpClass = typeof properties.CTP_CLASS === 'string' && properties.CTP_CLASS.trim() ? properties.CTP_CLASS.trim() : null;
    const name = typeof properties.FULL_NAME === 'string' && properties.FULL_NAME.trim() ? properties.FULL_NAME.trim() : 'Unnamed street';
    lines.push({
      type: 'Feature', id: `street-type:${index}`,
      geometry: { type: 'MultiLineString', coordinates: clipped },
      properties: {
        name, Street: name,
        [CTP_CLASS_FIELD]: ctpClass ?? 'Not classified in the City data',
        'Legend group': streetTypeGroup(ctpClass).label,
        // Raw City value; its codes are shown as published rather than reinterpreted.
        'One way (City value)': typeof properties.ONE_WAY === 'string' && properties.ONE_WAY.trim() ? properties.ONE_WAY.trim() : 'Not recorded',
        ...(ctpClass && STREET_TYPE_DEFINITIONS[ctpClass] ? { 'What this class means': STREET_TYPE_DEFINITIONS[ctpClass] } : {}),
      },
    });
  }
  return {
    id: STREET_TYPES_LAYER_ID, project_id: '', name: 'Street types (CTP class)', source_filename: 'City of Calgary · Street Centreline',
    source_crs: 'EPSG:4326', source_url: ROAD_CLASSIFICATION_URL, description: 'Calgary Transportation Plan road class of each built street.',
    kind: 'reference', feature_collection: { type: 'FeatureCollection', features: lines }, feature_count: lines.length,
    bounds, warnings: [], color: STREET_TYPE_GROUPS[STREET_TYPE_GROUPS.length - 1].color, opacity: 0.9, created_at: retrieved,
  };
}

export function streetTypeColor(feature: ReferenceFeature): string {
  return streetTypeGroup(feature.properties?.[CTP_CLASS_FIELD]).color;
}

export const STREET_TYPE_QUERY_FIELDS = 'FULL_NAME,CTP_CLASS,ONE_WAY,BUILT_STATUS';

export async function fetchStreetTypes(bounds: StreetBounds, signal?: AbortSignal): Promise<ReferenceLayer> {
  const query = new URLSearchParams({ where: "BUILT_STATUS = 'BUILT'", geometry: bounds.join(','), geometryType: 'esriGeometryEnvelope',
    inSR: '4326', outSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: STREET_TYPE_QUERY_FIELDS,
    returnGeometry: 'true', returnZ: 'false', resultRecordCount: String(STREET_TYPE_RECORD_LIMIT), f: 'geojson' });
  const response = await fetch(`${CALGARY_TRANSPORT_ROOT}/Street_Centreline/FeatureServer/0/query?${query}`, { signal });
  if (!response.ok) throw new Error('Street types could not load. Try again.');
  const data = await response.json();
  if (data.error || data.type !== 'FeatureCollection' || !Array.isArray(data.features)) throw new Error('Street types are temporarily unavailable. Try again.');
  if (data.exceededTransferLimit || data.properties?.exceededTransferLimit || data.features.length >= STREET_TYPE_RECORD_LIMIT) throw new Error('Choose a smaller site to see street types.');
  return streetTypesLayer(data.features, bounds);
}
