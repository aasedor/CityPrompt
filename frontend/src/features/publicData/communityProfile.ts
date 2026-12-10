import type { ReferenceFeature, ReferenceGeometry, ReferenceLayer } from '@/features/referenceLayers/api';
import type { Position, ZoningOverlay } from '../referenceLayers/zoningLabels';

/** S5: computed figures added to the Census community profile rows. */
export const COMMUNITY_AREA_FIELD = 'Community area (km², computed)';
export const COMMUNITY_DENSITY_FIELD = 'Population density (people/km², computed)';
export const COMMUNITY_LAYER_ID = 'public-data:community';
export const COMMUNITY_PROFILES_URL = 'https://www.calgary.ca/communities/profiles.html';
const COMMUNITY_COLORS = ['#0072b2', '#e69f00', '#009e73', '#cc79a7', '#8059bb', '#d55e00', '#57b4cf', '#9d9851'];
export function communityColor(featureIndex: number) { return COMMUNITY_COLORS[featureIndex % COMMUNITY_COLORS.length]; }
export function communityMapAreas(layer: ReferenceLayer): ZoningOverlay {
  return {
    bounds: layer.bounds, loadedAt: layer.created_at,
    districts: layer.feature_collection.features.flatMap(({ geometry }, index) => {
      const polygons = geometry.type === 'MultiPolygon' ? geometry.coordinates : geometry.type === 'Polygon' ? [geometry.coordinates] : [];
      return polygons.map(polygon => {
        const rings = polygon.map(ring => ring.map(([lng, lat]): Position => [lng, lat]));
        return { id: String(index), label: '', anchor: rings[0][0], polygon: rings, color: communityColor(index) };
      });
    }),
  };
}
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

/** Area and density describe the complete source footprint including islands and holes. */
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
  name: string; featureIndex: number; population: number | null; areaKm2: number | null; density: number | null;
  ages: { label: string; count: number | null; percent: number | null }[];
}

export function communitySummary(feature: ReferenceFeature, featureIndex: number): CommunitySummary {
  const properties = feature.properties;
  const population = count(properties[POPULATION_FIELD]);
  const ageCounts = AGE_FIELDS.map(label => ({ label, count: count(properties[label]) }));
  const ageTotal = ageCounts.every(age => age.count !== null) ? ageCounts.reduce((sum, age) => sum + (age.count ?? 0), 0) : null;
  return {
    name: String(properties.Community ?? properties.name ?? '').trim(), featureIndex, population,
    areaKm2: count(properties[COMMUNITY_AREA_FIELD]), density: count(properties[COMMUNITY_DENSITY_FIELD]),
    ages: ageCounts.map(age => ({ ...age, percent: ageTotal && age.count !== null ? Math.round(age.count / ageTotal * 1000) / 10 : null })),
  };
}

export function communitySummaries(layer: ReferenceLayer | undefined): CommunitySummary[] {
  const byName = new Map<string, CommunitySummary>();
  for (const [index, feature] of (layer?.feature_collection.features ?? []).entries()) {
    const summary = communitySummary(feature, index);
    if (summary.name && !byName.has(summary.name)) byName.set(summary.name, summary);
  }
  return [...byName.values()].sort((a, b) => (b.population ?? -1) - (a.population ?? -1));
}
