import type { ReferenceGeometry, ReferenceLayer } from '@/features/referenceLayers/api';

/** S5: computed figures added to the Census community profile rows. */
export const COMMUNITY_AREA_FIELD = 'Community area (km², computed)';
export const COMMUNITY_DENSITY_FIELD = 'Population density (people/km², computed)';
export const COMMUNITY_EXTENT_FIELD = 'Map extent';
const POPULATION_FIELD = 'Population in private households';
const AGE_FIELDS = ['Age 0–14', 'Age 15–64', 'Age 65–84', 'Age 85+'] as const;
const EARTH_RADIUS_M = 6_378_137;

/** Area of one ring on a sphere (same method as common GIS libraries), in m². */
function ringAreaM2(ring: readonly (readonly number[])[]): number {
  let total = 0;
  for (let i = 0; i < ring.length - 1; i += 1) {
    const [lng1, lat1] = ring[i], [lng2, lat2] = ring[i + 1];
    total += (lng2 - lng1) * Math.PI / 180 * (2 + Math.sin(lat1 * Math.PI / 180) + Math.sin(lat2 * Math.PI / 180));
  }
  return Math.abs(total * EARTH_RADIUS_M * EARTH_RADIUS_M / 2);
}

/** Area of a polygon or multipolygon, outer rings minus holes, in km². Null for other geometry. */
export function polygonAreaKm2(shape: ReferenceGeometry): number | null {
  const polygons = shape.type === 'Polygon' ? [shape.coordinates] : shape.type === 'MultiPolygon' ? shape.coordinates : null;
  if (!polygons) return null;
  const m2 = polygons.reduce((sum, rings) => sum + rings.reduce((area, ring, index) => area + (index === 0 ? 1 : -1) * ringAreaM2(ring), 0), 0);
  return m2 / 1_000_000;
}

function count(value: unknown): number | null {
  const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(number) && number >= 0 ? number : null;
}

/**
 * Adds the community's whole area and population density. The area comes from
 * the full source polygon, before it is clipped to the map window, so density
 * describes the whole community.
 */
export function withCommunityDensity(properties: Record<string, string | number | boolean>, fullShape: ReferenceGeometry) {
  const area = polygonAreaKm2(fullShape), population = count(properties[POPULATION_FIELD]);
  if (area === null || area <= 0) return properties;
  return {
    ...properties,
    [COMMUNITY_AREA_FIELD]: Math.round(area * 100) / 100,
    ...(population !== null ? { [COMMUNITY_DENSITY_FIELD]: Math.round(population / area) } : {}),
  };
}

export interface CommunitySummary {
  name: string; population: number | null; areaKm2: number | null; density: number | null;
  extent: string | null;
  ages: { label: string; count: number | null; percent: number | null }[];
}

export function communitySummaries(layer: ReferenceLayer | undefined): CommunitySummary[] {
  if (!layer) return [];
  const byName = new Map<string, CommunitySummary>();
  for (const feature of layer.feature_collection.features) {
    const properties = feature.properties ?? {};
    const name = String(properties.Community ?? properties.name ?? '').trim();
    if (!name || byName.has(name)) continue;
    const population = count(properties[POPULATION_FIELD]);
    const ageCounts = AGE_FIELDS.map(label => ({ label, count: count(properties[label]) }));
    const ageTotal = ageCounts.every(age => age.count !== null) ? ageCounts.reduce((sum, age) => sum + (age.count ?? 0), 0) : null;
    const extent = properties[COMMUNITY_EXTENT_FIELD];
    byName.set(name, {
      name, population,
      areaKm2: count(properties[COMMUNITY_AREA_FIELD]),
      density: count(properties[COMMUNITY_DENSITY_FIELD]),
      extent: typeof extent === 'string' ? extent : null,
      ages: ageCounts.map(age => ({ ...age, percent: ageTotal && age.count !== null ? Math.round(age.count / ageTotal * 1000) / 10 : null })),
    });
  }
  return [...byName.values()].sort((a, b) => (b.population ?? -1) - (a.population ?? -1));
}
