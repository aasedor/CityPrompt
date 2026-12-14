import type { SiteZone } from '@/types';
import { getSiteBoundaries } from '@/utils/siteBoundary';
import { shouldMaskCommunityGroundTiles } from '@/features/community3d/community3d';
import { preparedPublicRoadMasks } from './preparedPublicRoads';
import { streetSurfaceMaskZone } from './streetSurfaceMask';
import { preparedSiteContainsZone, shouldMaskReplacementBuildingTiles } from './sitePreparationSurface';

/** Each parcel owns its clipping decision. A prepared parcel clears its whole
 * footprint. A neighbouring parcel retaining its terrain can still have
 * individual replacement buildings, streets and prepared ground finishes. */
export function siteTileMasks(zones: SiteZone[], suppressed: ReadonlySet<string>): SiteZone[] {
  const boundaries = getSiteBoundaries(zones);
  const prepared = boundaries.filter(b => b.properties?.community_3d_mask_existing_tiles !== false);
  const masks = [...prepared, ...preparedPublicRoadMasks(zones)];
  if (prepared.length && prepared.length === boundaries.length) return masks;

  const covered = new Set(masks.map(zone => zone.id));
  for (const zone of zones) {
    if (zone.zone_type === 'site_boundary' || covered.has(zone.id)) continue;
    const parcel = boundaries.find(b => preparedSiteContainsZone(b, zone));
    if (parcel && covered.has(parcel.id)) continue;
    const preference = parcel ? false : null;
    if (shouldMaskReplacementBuildingTiles(zone, Boolean(zone.building_id && suppressed.has(zone.building_id)), preference)
      || shouldMaskCommunityGroundTiles(zone, preference)) {
      masks.push(streetSurfaceMaskZone(zone));
    }
  }
  return masks;
}
