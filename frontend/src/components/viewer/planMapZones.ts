import { ZONE_TYPE_CONFIG, type SiteZone } from '@/types';
import {
  BUILDING_AESTHETIC_OPTIONS_V2,
  GREEN_SPACE_AESTHETIC_OPTIONS_V2,
  PLAZA_AESTHETIC_OPTIONS_V2,
  ROADWAY_AESTHETIC_OPTIONS_V2,
} from './aestheticCatalog';

/** Shared palette for plan polygons and legend swatches. */
export const PLAN_MAP_CATEGORIES = {
  site_boundary: { label: 'Site boundary', color: '#E35719' },
  building: { label: 'Buildings', color: '#B252A3' },
  road: { label: 'Streets and paths', color: '#475569' },
  green_space: { label: 'Parks and plazas', color: '#009E73' },
  parking: { label: 'Parking', color: '#F7D94C' },
  water: { label: 'Water', color: '#0074C8' },
  development_area: { label: 'Ground surfaces', color: '#8A5B39' },
} as const;

export type PlanMapCategory = keyof typeof PLAN_MAP_CATEGORIES;

export function planMapCategory(zone: SiteZone): PlanMapCategory {
  if (zone.zone_type === 'residential') return 'building';
  const props = zone.properties;
  if (zone.zone_type === 'parking' && (props?.plaza_subcategory || props?.plaza_archetype_id || props?.plaza_aesthetic)) {
    return 'green_space';
  }
  return zone.zone_type;
}

const archetypeLabels = new Map([
  ...BUILDING_AESTHETIC_OPTIONS_V2,
  ...ROADWAY_AESTHETIC_OPTIONS_V2,
  ...GREEN_SPACE_AESTHETIC_OPTIONS_V2,
  ...PLAZA_AESTHETIC_OPTIONS_V2,
].map(option => [option.id, option.label]));

export function automaticPlanMapLabel(zone: SiteZone): string {
  const props = zone.properties || {};
  for (const prefix of ['development', 'green_space', 'road', 'plaza'] as const) {
    const archetype = props[`${prefix}_subcategory`] || props[`${prefix}_archetype_id`] || props[`${prefix}_aesthetic`];
    const label = typeof archetype === 'string' ? archetypeLabels.get(archetype) : undefined;
    if (label) return label;
  }
  return zone.name || ZONE_TYPE_CONFIG[zone.zone_type]?.label || zone.zone_type;
}

export function planMapZoneFeatures(zones: SiteZone[], overrideZoneId?: string, overrideCoords?: number[][]): GeoJSON.Feature<GeoJSON.Polygon>[] {
  return zones.flatMap<GeoJSON.Feature<GeoJSON.Polygon>>(zone => {
    const coords = zone.id === overrideZoneId && overrideCoords ? overrideCoords : zone.coordinates;
    if (!coords || coords.length < 3) return [];
    const ring = [...coords];
    const first = ring[0];
    const last = ring[ring.length - 1];
    if (first[0] !== last[0] || first[1] !== last[1]) ring.push(first);

    const category = planMapCategory(zone);
    const props = zone.properties;
    const customLabel = typeof props?.map_label === 'string' ? props.map_label.trim() : '';
    const height = typeof props?.height === 'number' ? props.height : undefined;
    return [{
      type: 'Feature',
      properties: {
        id: String(props?._road_parent_id ?? zone.id),
        color: PLAN_MAP_CATEGORIES[category].color,
        label: props?.map_label_hidden === true ? '' : customLabel || automaticPlanMapLabel(zone),
        plan_category: category,
        zone_type: zone.zone_type,
        ...(height != null && { height }),
      },
      geometry: { type: 'Polygon', coordinates: [ring] },
    }];
  });
}
