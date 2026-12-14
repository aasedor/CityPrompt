import type { Building, SiteZone } from '@/types';
import { nativeBuildingUrl } from './nativeBuildingContract';
import { hasCivicDestinationIdentity } from './civicDestinations';

/** Saved trial identities retain ownership even when their catalogue is absent
 * or their exact revision is unavailable. Never reveal their planned massing. */
export function isLocalTeachingBuilding(zone: Pick<SiteZone, 'properties'>): boolean {
  const id = zone.properties?.pick_place_asset;
  return typeof id === 'string' && id.startsWith('local_teaching_');
}

function buildingIdsForZones(zones: SiteZone[]): Set<string> {
  return new Set(zones.flatMap(zone => [zone.building_id, ...(zone.building_ids ?? [])])
    .filter((id): id is string => typeof id === 'string' && id.length > 0));
}

function isLibraryPlacement(building: Pick<Building, 'specifications'>): boolean {
  const binding = building.specifications?.user_generated_model;
  return typeof binding === 'object' && binding !== null
    && 'catalogue_entry' in binding && binding.catalogue_entry === false;
}

export function nativeBuildingRoutes<T extends Pick<Building, 'id' | 'specifications'>>(zones: SiteZone[], buildings: T[]) {
  const reviewZones = zones.filter(zone => ['building', 'residential', 'development_area'].includes(zone.zone_type)
    && (Boolean(nativeBuildingUrl(zone)) || isLocalTeachingBuilding(zone) || hasCivicDestinationIdentity(zone)));
  const buildingIds = buildingIdsForZones(reviewZones);
  const activeBuildingIds = buildingIdsForZones(zones);
  return { reviewZones, buildingIds,
    unavailableZones: reviewZones.filter(zone => !nativeBuildingUrl(zone)),
    // Project history retains earlier placed revisions so they can be restored.
    otherBuildings: buildings.filter(building => !buildingIds.has(building.id)
      && (activeBuildingIds.has(building.id) || !isLibraryPlacement(building))) };
}
