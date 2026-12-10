import type { SiteZone, SiteZoneProperties } from '@/types';
import { bridgeGroundApproachesForZone } from './bridgeGroundApproaches';
import { roadBridgeSection } from './roadBridgeAccess';
import { sharedSiteGroundContains, type SharedGroundPoint } from './sharedSiteGround';
import { terraceOffset } from './terraceDefinition';

const contains = (zone: Pick<SiteZone, 'coordinates'>, point: number[]) =>
  sharedSiteGroundContains(zone.coordinates as SharedGroundPoint[], point[0], point[1], .02);
type Layout = NonNullable<ReturnType<typeof bridgeGroundApproachesForZone>>;
type End = Layout['ends'][number];

/** A raised bank is an actual proposed terrace whose face meets the landing.
 * A landscape extending underneath the uphill run would bury the approach. */
function landingTerrace(layout: Layout, end: End, zones: SiteZone[]) {
  const road = end.ports.find(port => port.kind === 'road');
  if (!road || end.bankM <= 0) return undefined;
  return zones.find(zone => zone.zone_type === 'green_space' && terraceOffset(zone) === end.bankM
    && [-road.width / 2, road.width / 2].every(x => contains(zone, layout.toCoordinate(x, end.footStation)))
    && zone.coordinates.every(point => end.direction * layout.project(point).station >= end.landingStart - .02));
}

/** Find a real bank at the foot for each candidate authored height. This
 * calculation uses plan polygons and proposed height offsets exclusively. */
export function matchBridgeBankOffsets(line: number[][], props: SiteZoneProperties, zones: SiteZone[]): [number, number] {
  const offsets: [number, number] = [0, 0];
  const heights = new Set(zones.filter(z => z.zone_type === 'green_space').map(terraceOffset));
  for (const offset of heights) {
    if (offset === null || offset <= 0) continue;
    const layout = bridgeGroundApproachesForZone({ properties: { ...props, plan_centerline: line,
      bridge_ground_approaches: true, bridge_bank_offsets_m: [offset, offset] } });
    layout?.ends.forEach((end, i) => { if (landingTerrace(layout, end, zones)) offsets[i] = offset; });
  }
  return offsets;
}

export function roadBridgeBankProblem(props: SiteZoneProperties | undefined, zones: SiteZone[]): string | null {
  if (!props || !roadBridgeSection(props.road_selected_variant_id) || props.bridge_ground_approaches !== true) return null;
  const layout = bridgeGroundApproachesForZone({ properties: props });
  const missing = layout?.ends.find(end => end.bankM > 0 && !landingTerrace(layout, end, zones));
  return missing ? `The ${missing.direction < 0 ? 'start' : 'end'} landing needs a proposed green-space terrace at ${missing.bankM} m. Move its edge to the ramp foot, or use the site height (0 m).` : null;
}

export function bridgeLandingTerraces(bridge: Pick<SiteZone, 'properties'>, zones: SiteZone[]) {
  if (!roadBridgeSection(bridge.properties?.road_selected_variant_id)) return [];
  const layout = bridgeGroundApproachesForZone(bridge);
  return layout?.ends.flatMap(end => landingTerrace(layout, end, zones) ?? []) ?? [];
}

/** A connecting street on a raised bank must be supported along its entire
 * footprint. Never give a neighbouring street a height from a renderer pick. */
export function connectedBankTerrace(line: number[][], coordinates: number[][], zones: SiteZone[]): SiteZone | null | undefined {
  for (const bridge of zones) {
    if (!roadBridgeSection(bridge.properties?.road_selected_variant_id)) continue;
    const layout = bridgeGroundApproachesForZone(bridge);
    if (!layout) continue;
    for (const end of layout.ends) {
      if (!end.bankM || ![line[0], line[line.length - 1]].some(point => point && end.ports.some(port => {
        const p = layout.project(point);
        return Math.hypot(p.station - end.footStation, p.lateral - port.lateral) <= .02;
      }))) continue;
      const terrace = landingTerrace(layout, end, zones);
      return terrace && coordinates.every(point => contains(terrace, point)) ? terrace : null;
    }
  }
  return undefined;
}

export function bridgeStreetBankOffset(zone: Pick<SiteZone, 'properties' | 'coordinates'>, zones: SiteZone[]) {
  const id = zone.properties?.bridge_bank_terrace_id;
  if (typeof id !== 'string') return null;
  const bank = zones.find(target => target.id === id && target.zone_type === 'green_space');
  return bank && zone.coordinates.every(point => contains(bank, point)) ? terraceOffset(bank) : null;
}
