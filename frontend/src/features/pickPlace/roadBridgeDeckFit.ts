import type { SiteZone, SiteZoneProperties } from '@/types';
import { bridgeGroundApproachFootprint } from '@/components/viewer/globe/bridgeGroundApproaches';
import { roadBridgeBankOffsets } from '@/components/viewer/globe/roadBridgeAccess';
import { preparedSiteContainsZone } from '@/components/viewer/globe/sitePreparationSurface';
import { PUBLIC_REALM_STREET_ROAD_SURFACE_LIFT_METERS } from '@/components/viewer/globe/publicRealmDepthPolicy';

/** Use the highest rigid deck seat that fits both approach widths in the
 * authored parcel. Keep the full span, source module dimensions and grade.
 * The binary search is monotone for a level site. Explicit raised banks use
 * the student's selected deck seat and independent bank match. */
export function fitRoadBridgeDeck(line: number[][], properties: SiteZoneProperties, sourceDeck: number, boundary?: SiteZone | null) {
  if (!boundary || line.length !== 2 || roadBridgeBankOffsets(properties).some(offset => offset > 0)) return sourceDeck;
  const fits = (height: number) => {
    const ring = bridgeGroundApproachFootprint(line, { ...properties, bridge_ground_approaches: true, bridge_deck_height_m: height }, Number(properties.width));
    return ring && preparedSiteContainsZone(boundary, { coordinates: ring } as SiteZone, 0);
  };
  if (fits(sourceDeck)) return sourceDeck;
  let low = PUBLIC_REALM_STREET_ROAD_SURFACE_LIFT_METERS, high = sourceDeck;
  if (!fits(low)) return sourceDeck;
  for (let i = 0; i < 16; i++) {
    const trial = (low + high) / 2;
    if (fits(trial)) low = trial; else high = trial;
  }
  return Math.max(PUBLIC_REALM_STREET_ROAD_SURFACE_LIFT_METERS, Math.floor(low * 100) / 100);
}
