import type { SiteZone } from '@/types';
import type { ReferenceLayer } from '@/features/referenceLayers/api';
import { zoningBounds, zoningCoverageProblem, type ZoningLabel } from '@/features/referenceLayers/zoningLabels';
import { selectionDistrict } from '@/features/pickPlace/selectionDistrict';
import { assetForZone } from '@/features/pickPlace/catalogue';
import { buildingPlanningFacts } from '@/features/pickPlace/buildingPlanningFacts';
import { parkPlanningFacts } from '@/features/pickPlace/parkPlanningFacts';
import { streetPlanningFacts } from '@/features/pickPlace/streetPlanningFacts';
import type { PlanningSummary } from '@/features/pickPlace/PlanningInformation';
import { neighborhoodParkLayoutForZone } from '@/components/viewer/globe/neighborhoodParkLayout';
import { isParkTrio, parkTrioLayout } from '@/components/viewer/globe/parkTrioLayout';
import type { ParkAccessSnapshot } from '@/components/viewer/globe/parkAccessConnections';
import type { PlanningSelection, ScheduleFact } from './studentReportsApi';

// Keep the compact selection facts. The report calculates quantities itself,
// including linked buildings, compiled homes and clipped/overlapping areas.
const labels = new Set([
  'Use', 'Size', 'Building type', 'Catalogue category', 'Design reference',
  'Type and drawn area', 'Drawn park area', 'Amenities', 'Planned amenities', 'Walking connections', 'Authored access points',
  'Calgary district examples', 'Land-use screening', 'Study district screening', 'District source',
  'Road classification', 'Design type', 'Right-of-way', 'Section width', 'Route length', 'Drawn placement area',
  'Street features', 'Base section',
]);

function scheduleFacts(summary: PlanningSummary, road: boolean): ScheduleFact[] {
  const facts: ScheduleFact[] = [];
  for (const { label, value } of [...summary.facts, ...summary.details]) {
    if (label === 'Use and yield') facts.push({ label: 'Use', value: value.split(' · ')[0] });
    else if (labels.has(label) && value && (road || label !== 'Drawn placement area')) {
      facts.push({ label, value: value.slice(0, 1000) });
    }
  }
  return facts;
}

/** Capture once at report creation. Never look up a historical report's facts in today's editor. */
export function reportSelections(
  zones: SiteZone[], cityDistricts: ZoningLabel[], layers: ReferenceLayer[], access?: ParkAccessSnapshot,
): PlanningSelection[] {
  const approaches = new Map(access?.parks.map(park => [park.parkZoneId, park]));
  const rows: PlanningSelection[] = [];
  for (const zone of zones) {
    const { id, updated_at, zone_type: kind, coordinates, properties } = zone;
    if (!updated_at || coordinates.length < 3 || (kind === 'development_area' && properties?.ground_surface_material)
      || properties?._plan_role === 'framework_height'
      || properties?._layer_role === 'reference' || properties?.is_reference
      || !['building', 'residential', 'development_area', 'green_space', 'road'].includes(kind)) continue;
    let summary: PlanningSummary;
    let trafficSection: number | undefined;
    if (kind === 'road') {
      const street = streetPlanningFacts(zone);
      summary = street.summary;
      // Only the section fingerprint crosses the wire. The API reads the saved count or signal inputs.
      trafficSection = street.traffic?.section;
    } else {
      const calgary = !zoningCoverageProblem(zoningBounds(coordinates));
      const district = calgary ? selectionDistrict(coordinates, cityDistricts, layers) : undefined;
      const asset = assetForZone(zone);
      if (kind === 'green_space') {
        const origin = { lng: coordinates[0][0], lat: coordinates[0][1] };
        summary = parkPlanningFacts({
          zone, zones, asset, calgary, district, access: approaches.get(id),
          neighbourhood: asset?.id === 'neighbourhood_park' ? neighborhoodParkLayoutForZone(zone, origin) : null,
          trio: isParkTrio(zone) ? parkTrioLayout(zone, origin) : null,
        });
      } else {
        summary = buildingPlanningFacts(zone, asset, district, calgary);
      }
    }
    const facts = scheduleFacts(summary, kind === 'road');
    if (facts.length) rows.push({ zone_id: id, updated_at, facts, ...(trafficSection != null ? { traffic_section: trafficSection } : {}) });
  }
  return rows;
}
