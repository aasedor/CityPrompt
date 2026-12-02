import type { SiteZoneProperties } from '@/types';

export const CUSTOM_STREET_ID = 'custom_street_section_v1';

export const sectionParts = {
  setback: { label: 'Setback', width: .3, surface: 'ground', color: '#918775' },
  sidewalk: { label: 'Sidewalk', width: 2, surface: 'concrete', color: '#b8b5ac' },
  boulevard: { label: 'Planted boulevard', width: 2, surface: 'grass', color: '#587545' },
  travel_lane: { label: 'Travel lane', width: 3, surface: 'asphalt', color: '#565a5d' },
  cycle_track: { label: 'Cycle track', width: 2, surface: 'green asphalt', color: '#4f8065' },
  parking: { label: 'Parking lane', width: 2.5, surface: 'asphalt', color: '#62666a' },
  buffer: { label: 'Separator', width: 1, surface: 'concrete', color: '#8d987a' },
  median: { label: 'Median', width: 2, surface: 'grass', color: '#71875b' },
  transit_lane: { label: 'Transit lane', width: 3.5, surface: 'asphalt', color: '#565a5d' },
  multi_use_pathway: { label: 'Shared path', width: 3, surface: 'asphalt', color: '#a8a69e' },
} as const;

export type Part = keyof typeof sectionParts;
export interface SectionBand { type: Part; width: number }
export interface CustomSection { version: 1; name: string; rightOfWay: number; bands: SectionBand[] }
export const partTypes = Object.keys(sectionParts) as Part[];

export function sectionWidth(bands: SectionBand[]) {
  return Math.round(bands.reduce((sum, band) => sum + band.width, 0) * 100) / 100;
}

export function readCustomSection(properties?: SiteZoneProperties | null): CustomSection | undefined {
  if (properties?.pick_place_street_section !== CUSTOM_STREET_ID || properties.road_archetype_id !== CUSTOM_STREET_ID
    || properties.road_selected_variant_id !== CUSTOM_STREET_ID) return;
  const section = properties.custom_street_section as Partial<CustomSection> | undefined;
  if (!section || section.version !== 1 || typeof section.name !== 'string' || !section.name.trim()
    || section.name.length > 80 || !Array.isArray(section.bands) || !section.bands.length || section.bands.length > 40
    || !section.bands.every(b => b && partTypes.includes(b.type) && Number.isFinite(b.width) && b.width >= .1 && b.width <= 100)
    || properties.width !== section.rightOfWay || section.rightOfWay !== sectionWidth(section.bands) || section.rightOfWay > 120) return;
  return section as CustomSection;
}

export function customStreetProperties(section: CustomSection): SiteZoneProperties {
  return {
    custom_street_section: section, width: sectionWidth(section.bands),
    road_standard_citation: 'Project-authored cross-section',
    lane_count: section.bands.filter(b => b.type === 'travel_lane' || b.type === 'transit_lane').length,
    road_archetype_id: CUSTOM_STREET_ID, road_selected_variant_id: CUSTOM_STREET_ID,
    pick_place_street_section: CUSTOM_STREET_ID, pick_place_automatic_3d: true,
    community_3d_mask_existing_tiles: true,
  };
}
