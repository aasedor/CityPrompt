import type { SiteZone, SiteZoneProperties } from '@/types';
import { bufferLineToPolygon, parsePersistedCenterline } from '@/utils/roadGeometry';
import { METERS_PER_DEG_LAT, metersPerDegLon } from '../mapEngine/geoUtils';
import { bridgeRampStations } from './bridgeApproachRules';
import { modularBridgeProgramFor } from './modularBridgeProgram';
import { PUBLIC_REALM_GROUND_SURFACE_LIFT_METERS } from './publicRealmDepthPolicy';
import { mappedWalkingPoint, type SourceSpanBridge } from './sourceSpanBridgeProgram';
import { roadBridgeEnd, roadBridgeSection, type ApproachBand, type BridgePort } from './roadBridgeAccess';

type Point = [lateral: number, station: number, height: number];
type Coordinate = [lng: number, lat: number];

// The landing extends beyond the reserved structural interval so an approaching
// path can meet a dry, square edge. It is separate from the City's intermediate
// landings, which are part of the ramp grade calculation.
const CONNECTION_LANDING_M = 1.5;

export function supportsBridgeGroundApproaches(variant: unknown): boolean {
  return Boolean(roadBridgeSection(variant)) || variant === 'tied_arch_shared_bridge_route_v1' || variant === 'swooping_cycle_flyover_route_v1';
}

/** Select the actual source entrance. The tied arch's skewed first riser sits
 * at the low tread polygon. The flyover's raised ribbon retains both ramps
 * and terminates just above grade. A span's nominal deck height is not its toe. */
function sourceToe(bridge: SourceSpanBridge, direction: -1 | 1): [Point, Point] | null {
  if (bridge.trafficKind === 'walk') {
    const partKind = direction === -1 ? 'bridge_left_end' : 'bridge_right_end';
    const tread = bridge.walkingPaths?.filter(path => path.partKind === partKind && path.surfacePolygon)
      .sort((a, b) => a.points[0][2] - b.points[0][2])[0];
    if (!tread?.surfacePolygon) return null;
    const edges = [...tread.surfacePolygon].sort((a, b) => a[0] - b[0]);
    const [left, right] = [edges.slice(0, 2), edges.slice(-2)]
      .map(pair => pair.reduce((a, b) => direction * a[1] > direction * b[1] ? a : b));
    return [left, right];
  }
  const path = bridge.walkingPaths?.[0];
  if (!path || path.points.length < 2) return null;
  const points = direction === -1 ? path.points : [...path.points].reverse();
  // The original flyover's .06 m tip sits under the common .08 m prepared
  // finish. Continue its paved approach to the first exposed ribbon section.
  const grade = PUBLIC_REALM_GROUND_SURFACE_LIFT_METERS;
  const index = points.findIndex(point => point[2] >= grade);
  if (index <= 0) return null;
  const [previous, neighbor] = [points[index - 1], points[index]];
  const t = (grade - previous[2]) / (neighbor[2] - previous[2]);
  const center: Point = [
    previous[0] + (neighbor[0] - previous[0]) * t,
    previous[1] + (neighbor[1] - previous[1]) * t,
    grade,
  ];
  const across = neighbor[0] - previous[0];
  const along = neighbor[1] - previous[1];
  const scale = path.widthM / 2 / Math.hypot(across, along);
  const x = Math.abs(along) * scale;
  const y = across * scale * direction;
  return [[center[0] - x, center[1] - y, center[2]], [center[0] + x, center[1] + y, center[2]]];
}

function bridgeGroundApproaches(controls: number[][], properties: SiteZoneProperties) {
  if (controls.length !== 2 || !supportsBridgeGroundApproaches(properties.road_selected_variant_id)
    || properties.bridge_ground_approaches !== true) return null;
  const program = modularBridgeProgramFor(properties.road_selected_variant_id);
  if (program?.adapter !== 'source-span-bridge-v1' || !program.bridge.parts) return null;
  const bridge = program.bridge as SourceSpanBridge;
  const [start, end] = controls;
  const eastScale = metersPerDegLon((start[1] + end[1]) / 2);
  const east = (end[0] - start[0]) * eastScale;
  const north = (end[1] - start[1]) * METERS_PER_DEG_LAT;
  const length = Math.hypot(east, north);
  if (!Number.isFinite(length) || length < program.minLengthM - 1e-6 || length > program.maxLengthM + 1e-6) return null;
  const axis = { east: east / length, north: north / length };
  const toCoordinate = (lateral: number, station: number): Coordinate => [
    start[0] + (station * axis.east + lateral * axis.north) / eastScale,
    start[1] + (station * axis.north - lateral * axis.east) / METERS_PER_DEG_LAT,
  ];
  const project = ([lng, lat]: number[]) => {
    const x = (lng - start[0]) * eastScale;
    const y = (lat - start[1]) * METERS_PER_DEG_LAT;
    return { lateral: x * axis.north - y * axis.east, station: x * axis.east + y * axis.north };
  };
  const ends = ([-1, 1] as const).flatMap(direction => {
    const road = roadBridgeEnd(properties, bridge.deckHeightM, direction < 0 ? 0 : length, direction);
    if (road) return [{ ...road, direction, foot: toCoordinate(0, road.footStation) }];
    const toe = sourceToe(bridge, direction);
    if (!toe) return [];
    const partKind = bridge.trafficKind === 'cycle' ? 'bridge_topology'
      : direction === -1 ? 'bridge_left_end' : 'bridge_right_end';
    const [left, right] = toe.map(point => mappedWalkingPoint(bridge, point, length, partKind));
    // These approved sources require a prepared level parcel. The path finish
    // uses this same lift above its prepared datum, regardless of tile height.
    const bankHeightM = PUBLIC_REALM_GROUND_SURFACE_LIFT_METERS;
    const stations = bridgeRampStations(left[2], bankHeightM);
    const corners: Point[] = stations.flatMap(({ distanceM, heightM }) => [
      [left[0], left[1] + direction * distanceM, heightM],
      [right[0], right[1] + direction * distanceM, heightM],
    ]);
    const rampLengthM = stations[stations.length - 1].distanceM;
    const outerRamp = Math.max(direction * left[1], direction * right[1]) + rampLengthM;
    const endOfReserve = direction === -1 ? 0 : length;
    const footStation = direction * (Math.max(direction * endOfReserve, outerRamp) + CONNECTION_LANDING_M);
    const foot = toCoordinate((left[0] + right[0]) / 2, footStation);
    corners.push([left[0], footStation, bankHeightM], [right[0], footStation, bankHeightM]);
    const lengthM = Math.abs(footStation - (left[1] + right[1]) / 2);
    const landingStart = direction * footStation - CONNECTION_LANDING_M;
    const width = right[0] - left[0];
    const ports: BridgePort[] = [{ lateral: (left[0] + right[0]) / 2, width, kind: 'path' }];
    const bands: ApproachBand[] = [{ corners, material: bridge.trafficKind === 'cycle' ? 'road' : 'walk', retain: true, walkable: true }];
    return [{ direction, corners, foot, footStation, landingStart, lengthM, width, ports, bands, bankM: 0 }];
  });
  return ends.length === 2 ? { ends, axis, project, toCoordinate } : null;
}

export function bridgeGroundApproachesForZone(zone: Pick<SiteZone, 'properties'>) {
  if (zone.properties?.bridge_ground_approaches !== true) return null;
  const line = parsePersistedCenterline(zone.properties?.plan_centerline);
  return line ? bridgeGroundApproaches(line, zone.properties) : null;
}

/** Keep the structural span as the inner two buffer stations. Its existing
 * two-control editor and locked GLB placement remain on that same span. */
export function bridgeGroundApproachFootprint(line: number[][], properties: SiteZoneProperties, width: number) {
  const layout = bridgeGroundApproaches(line, properties);
  if (!layout) return null;
  const [start, end] = layout.ends;
  return bufferLineToPolygon([
    layout.toCoordinate(0, start.footStation), ...line, layout.toCoordinate(0, end.footStation),
  ], width);
}

export function bridgeGroundApproachHeight(zone: Pick<SiteZone, 'properties'>, lng: number, lat: number): number | null {
  const layout = bridgeGroundApproachesForZone(zone);
  if (!layout) return null;
  const { lateral, station } = layout.project([lng, lat]);
  for (const { bands, direction } of layout.ends) for (const { corners, walkable } of bands) {
    if (!walkable) continue;
    const t = (lateral - corners[0][0]) / (corners[1][0] - corners[0][0]);
    if (t < 0 || t > 1) continue;
    const stationAt = (index: number) => corners[index][1] + (corners[index + 1][1] - corners[index][1]) * t;
    for (let index = 2; index < corners.length; index += 2) {
      const a = stationAt(index - 2);
      const b = stationAt(index);
      if (Math.abs(b - a) < 1e-9 || (station - a) * direction < -1e-7 || (station - b) * direction > 1e-7) continue;
      const h0 = corners[index - 2][2];
      const h1 = corners[index][2];
      return h0 + (h1 - h0) * (station - a) / (b - a);
    }
  }
  return null;
}
