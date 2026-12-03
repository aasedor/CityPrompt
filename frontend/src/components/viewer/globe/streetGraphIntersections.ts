import {plainCatalogueStreet} from './catalogueJunctionPolicy';
import { readCustomSection } from '@/features/pickPlace/customStreetSection';
import { isFixedNativeScene } from '@/features/pickPlace/fixedNativeScene';
import type { SiteZone } from '@/types';
import { collapseStraightStreetStations, effectiveRoadWidth, extractZoneCenterline, parsePersistedCenterline } from '@/utils/roadGeometry';
import { METERS_PER_DEG_LAT, metersPerDegLon } from '../mapEngine/geoUtils';
import {
  PUBLIC_REALM_STREET_CATALOG_FINGERPRINT,
  PUBLIC_REALM_STREET_FAMILY_VERSION,
} from './streetFamilyCatalog';
import { validateStreetRecipeProperties } from './streetLegoContract';
import manualStreets from '@/data/streetManual.json';
import { publicRealmTrialAsset } from './publicRealmTrial';
import { nativeStreetPilotForZone } from './nativeStreetPilot';
import { isSpecialistStreet } from './specialistStreetProgram';
import { isFlushPedestrianStreet, MIN_STREET_JUNCTION_ANGLE, STREET_JUNCTION_ANGLE_EPSILON } from './streetJunctionPolicy';

interface LocalPoint {
  x: number;
  y: number;
}

interface StreetAxis {
  zoneId: string;
  widthM: number;
  points: LocalPoint[];
  supportedV1: boolean;
  flushPedestrian: boolean;
}

interface NodeCandidate {
  x: number;
  y: number;
  zoneIds: [string, string];
  crossing?: boolean;
}

interface StreetIntersectionBase {
  settingsId?: string;
  id: string;
  longitude: number;
  latitude: number;
  axisABearingRad: number;
  axisBBearingRad: number;
  axisAHalfWidthM: number;
  axisBHalfWidthM: number;
  zoneIds: string[];
  familyId: 'street_four_way_intersection' | 'street_t_intersection';
  familyVersion: typeof PUBLIC_REALM_STREET_FAMILY_VERSION;
  archetypeId: 'protected_intersection';
  variantId: 'protected_intersection_v0';
  appearanceKitId: 'dutch_corner_islands_v1';
  rendererFingerprint: string;
}

export interface FourWayStreetIntersection extends StreetIntersectionBase {
  familyId: 'street_four_way_intersection';
}

/** Directed approaches are authoritative: a T never borrows its absent fourth arm. */
export interface ConnectedStreetIntersection extends StreetIntersectionBase {
  armCount: 3 | 4;
  approachSides: [Array<-1 | 1>, Array<-1 | 1>];
  orthogonal: boolean;
}

export function detectFourWayStreetIntersections(zones: SiteZone[]): FourWayStreetIntersection[] {
  return detectStreetIntersections(zones, false) as FourWayStreetIntersection[];
}

/** Keep actual approach bearings. Surface eligibility is checked independently;
 * a skew T must never acquire a fictitious perpendicular or fourth arm. */
export function detectConnectedStreetIntersections(zones: SiteZone[], preview = false): ConnectedStreetIntersection[] {
  const legacy = detectStreetIntersections(zones, false, preview);
  const tees = detectStreetIntersections(zones, true, preview).filter((node) => node.armCount === 3
    && !legacy.some((existing) => Math.hypot((existing.longitude - node.longitude) * metersPerDegLon(node.latitude),
      (existing.latitude - node.latitude) * METERS_PER_DEG_LAT) < 4));
  return [...legacy, ...tees].sort((a, b) => a.id.localeCompare(b.id));
}

function normalizeAngle(angle: number): number {
  const tau = Math.PI * 2;
  return ((angle % tau) + tau) % tau;
}

function undirectedAngle(angle: number): number {
  const normalized = normalizeAngle(angle);
  return normalized >= Math.PI ? normalized - Math.PI : normalized;
}

function angleDistance(a: number, b: number): number {
  const delta = Math.abs(normalizeAngle(a) - normalizeAngle(b));
  return Math.min(delta, Math.PI * 2 - delta);
}

function undirectedAngleDistance(a: number, b: number): number {
  const delta = Math.abs(undirectedAngle(a) - undirectedAngle(b));
  return Math.min(delta, Math.PI - delta);
}

function closestPointOnSegment(point: LocalPoint, start: LocalPoint, end: LocalPoint) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared > 0
    ? Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared))
    : 0;
  const x = start.x + dx * t;
  const y = start.y + dy * t;
  return { x, y, t, distance: Math.hypot(point.x - x, point.y - y) };
}

function segmentIntersection(
  a0: LocalPoint,
  a1: LocalPoint,
  b0: LocalPoint,
  b1: LocalPoint,
): LocalPoint | null {
  const adx = a1.x - a0.x;
  const ady = a1.y - a0.y;
  const bdx = b1.x - b0.x;
  const bdy = b1.y - b0.y;
  const denominator = adx * bdy - ady * bdx;
  if (Math.abs(denominator) < 1e-7) return null;
  const qx = b0.x - a0.x;
  const qy = b0.y - a0.y;
  const ta = (qx * bdy - qy * bdx) / denominator;
  const tb = (qx * ady - qy * adx) / denominator;
  // A sub-metre endpoint gap still lies inside the paved join. Intersect the
  // actual approach axes instead of averaging projections off both axes.
  const toleranceA = 1 / Math.hypot(adx, ady);
  const toleranceB = 1 / Math.hypot(bdx, bdy);
  if (ta < -toleranceA || ta > 1 + toleranceA || tb < -toleranceB || tb > 1 + toleranceB) return null;
  return { x: a0.x + adx * ta, y: a0.y + ady * ta };
}

function stableNodeId(longitude: number, latitude: number): string {
  const key = `${longitude.toFixed(7)}:${latitude.toFixed(7)}`;
  let hash = 2166136261;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `street-four-way-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

/** A finite picker draft may preview a junction before the server locks its recipe. */
function isManualStreetDraft(zone: SiteZone, preview: boolean): boolean {
  const props = zone.properties;
  return preview && (zone.id === 'draft-street' || props?.junction_preview_candidate === true)
    && !props?.public_realm_lego
    && manualStreets.some(row => row.variantId === props?.road_selected_variant_id
      && row.variantId === props?.pick_place_street_section
      && row.archetypeId === props?.road_archetype_id
      && row.widthM === effectiveRoadWidth(props));
}

/**
 * Derive graph-owned four-way nodes from the street polygons currently
 * available to the globe. The plan payload does not yet persist graph node
 * IDs, so this bounded adapter accepts both true centerline crossings and the
 * ordered-subtraction form emitted by the planner (opposing local fragments
 * ending at the edge of a continuous main-street band).
 */
function detectStreetIntersections(
  zones: SiteZone[],
  includeThreeArm: boolean,
  preview = false,
): ConnectedStreetIntersection[] {
  const eligibleZones = [...zones].sort((a, b) => a.id.localeCompare(b.id)).filter((zone) => {
    // Callers can pass a whole site (e.g. during edits). Buildings and the
    // boundary must not acquire the default road width and obscure real nodes.
    if (zone.zone_type !== 'road') return false;
    // Canal bank connections and elevated fixed spans do not create asphalt
    // nodes at centreline crossings. Their specialist envelope owns topology.
    if (!isFixedNativeScene(zone.properties) && isSpecialistStreet(zone.properties?.road_selected_variant_id)) return false;
    // Exact surface-only pathways participate in pedestrian T/X joins. Legacy
    // trails remain excluded; a name or width alone cannot enable this path.
    const nativePilot = nativeStreetPilotForZone(zone, preview);
    if (readCustomSection(zone.properties) || plainCatalogueStreet(zone.properties) || nativePilot?.program?.adapter === 'narrow-pathway-v1') return true;
    const native = publicRealmTrialAsset(zone);
    if (native) return native.kind === 'street'
      && !('preserveNativeGround' in native && native.preserveNativeGround) && native.dimensions[0] >= 5;
    const props = zone.properties as Record<string, unknown> | undefined;
    const lego = props?.public_realm_lego && typeof props.public_realm_lego === 'object'
      ? props.public_realm_lego as Record<string, unknown>
      : undefined;
    const semantic = [props?.street_role, props?.road_archetype_id, lego?.archetype_id, lego?.family_id]
      .map((value) => String(value ?? '').toLowerCase().replace(/-/g, '_'))
      .join(' ');
    const manual = validateStreetRecipeProperties(zone.properties);
    const manualDraft = isManualStreetDraft(zone, preview);
    const manualSection = (manual.valid && manual.recipe.selection.componentSetIds?.includes('manual_streets_v1') === true)
      || manualDraft;
    const alley = (props?.road_archetype_id === 'green_alley' && effectiveRoadWidth(zone.properties) === 5)
      || (manualSection && props?.road_archetype_id === 'calgary_alley');
    return effectiveRoadWidth(zone.properties) >= (alley ? 5 : 6)
      && !(nativePilot ? [] : ['trail', 'path', 'roundabout', ...(alley ? [] : ['laneway', 'alley'])])
        .some((token) => semantic.includes(token));
  });
  if (eligibleZones.length < 2) return [];
  const allCoordinates = eligibleZones.flatMap((zone) => zone.coordinates);
  if (allCoordinates.length === 0) return [];
  const originLng = allCoordinates.reduce((sum, point) => sum + point[0], 0) / allCoordinates.length;
  const originLat = allCoordinates.reduce((sum, point) => sum + point[1], 0) / allCoordinates.length;
  const mPerLon = metersPerDegLon(originLat);
  const axes: StreetAxis[] = eligibleZones.flatMap((zone) => {
    const native = publicRealmTrialAsset(zone);
    const nativePilot = nativeStreetPilotForZone(zone, preview);
    // Review-native rectangles use local X for section width and local Y for
    // the route. Generic buffered-road ring pairing follows the opposite
    // edge order and would make a long street's *width* its graph axis.
    // Recover the same dominant physical axis as the server's rotated-
    // rectangle fallback. Native placement validates this exact ring later.
    const ring = zone.coordinates.length === 5 && zone.coordinates[0].every((value, index) =>
      value === zone.coordinates[4][index]) ? zone.coordinates.slice(0, 4) : zone.coordinates;
    const centerline = collapseStraightStreetStations(native?.kind === 'street' && ring.length === 4
      ? [[(ring[0][0] + ring[1][0]) / 2, (ring[0][1] + ring[1][1]) / 2],
        [(ring[2][0] + ring[3][0]) / 2, (ring[2][1] + ring[3][1]) / 2]]
      : extractZoneCenterline(zone));
    if (centerline.length < 2) return [];
    const validation = validateStreetRecipeProperties(zone.properties);
    // The placement preflight runs before the server creates the hash-locked
    // recipe. Only its finite picker selection may anchor a draft junction.
    const manualDraft = isManualStreetDraft(zone, preview);
    // Junction anchoring requires a centerline BOTH sides derive identically.
    // Without a valid persisted plan_centerline this detector walks polygon
    // vertices while the server proof takes the minimum-rotated-rectangle
    // axis — for degenerate planner fragments (e.g. a 4 m roundabout access
    // stub whose centerline the AI planner omitted) the two diverge and the
    // server 409s every claim forever. So: a present-but-invalid centerline
    // never anchors a junction, and a planner-authored street (markers
    // below) must carry a valid one. Hand-drawn streets keep the fallback,
    // which both sides derive the same way for line-sourced geometry.
    const props = zone.properties as Record<string, unknown> | undefined;
    const persistedCenterlineValid = parsePersistedCenterline(props?.plan_centerline) !== null;
    const centerlineAnchorsJunction = persistedCenterlineValid
      || (
        props != null
        && !('plan_centerline' in props)
        && !('_plan_snapshot_id' in props)
        && !('_imported_from' in props)
      );
    return [{
      zoneId: zone.id,
      widthM: native?.dimensions[0] ?? effectiveRoadWidth(zone.properties),
      flushPedestrian: isFlushPedestrianStreet(zone, preview),
      supportedV1: centerlineAnchorsJunction && (plainCatalogueStreet(zone.properties) || readCustomSection(zone.properties) !== undefined || native?.kind === 'street' || nativePilot !== undefined || manualDraft || ((props?.road_archetype_id === 'calgary_collector'
        && props.road_selected_variant_id === 'calgary_collector_v0'
        && effectiveRoadWidth(zone.properties) === 20
        && (props.public_realm_fallback as Record<string, unknown> | undefined)?.state === 'family_pending') || (validation.valid
        && validation.recipe.targetType === 'street_segment'
        && ([
          'street_local_public_realm',
          'street_complete_main_18m',
          'street_complete_main_22m',
        ].includes(validation.recipe.familyId)
        || validation.recipe.selection.componentSetIds?.includes('manual_streets_v1') === true)))),
      points: centerline.map((point) => ({
        x: (point[0] - originLng) * mPerLon,
        y: (point[1] - originLat) * METERS_PER_DEG_LAT,
      })),
    }];
  });
  const candidates: NodeCandidate[] = [];
  for (let firstIndex = 0; firstIndex < axes.length; firstIndex += 1) {
    const first = axes[firstIndex];
    for (let secondIndex = firstIndex + 1; secondIndex < axes.length; secondIndex += 1) {
      const second = axes[secondIndex];
      const connectionTolerance = Math.max(first.widthM, second.widthM) / 2 + 2;
      for (let a = 0; a < first.points.length - 1; a += 1) {
        const a0 = first.points[a];
        const a1 = first.points[a + 1];
        const aBearing = Math.atan2(a1.y - a0.y, a1.x - a0.x);
        for (let b = 0; b < second.points.length - 1; b += 1) {
          const b0 = second.points[b];
          const b1 = second.points[b + 1];
          const bBearing = Math.atan2(b1.y - b0.y, b1.x - b0.x);
          const crossingAngle = undirectedAngleDistance(aBearing, bBearing);
          if (crossingAngle < MIN_STREET_JUNCTION_ANGLE - STREET_JUNCTION_ANGLE_EPSILON) continue;
          const crossing = segmentIntersection(a0, a1, b0, b1);
          if (crossing) {
            candidates.push({ x: crossing.x, y: crossing.y, zoneIds: [first.zoneId, second.zoneId], crossing: true });
            continue;
          }
          for (const endpoint of [a0, a1]) {
            const projection = closestPointOnSegment(endpoint, b0, b1);
            if (projection.distance <= connectionTolerance) {
              candidates.push({ x: projection.x, y: projection.y, zoneIds: [first.zoneId, second.zoneId] });
            }
          }
          for (const endpoint of [b0, b1]) {
            const projection = closestPointOnSegment(endpoint, a0, a1);
            if (projection.distance <= connectionTolerance) {
              candidates.push({ x: projection.x, y: projection.y, zoneIds: [first.zoneId, second.zoneId] });
            }
          }
        }
      }
    }
  }
  const clusters: Array<{ x: number; y: number; count: number; zoneIds: Set<string> }> = [];
  for (const candidate of candidates) {
    // Nearby sampled-curve stations must not drag a real axis intersection
    // away from either centerline or create duplicate nodes beside it.
    if (!candidate.crossing && candidates.some(other => other.crossing
      && other.zoneIds.every(id => candidate.zoneIds.includes(id))
      && Math.hypot(other.x - candidate.x, other.y - candidate.y)
        <= Math.max(...axes.filter(axis => candidate.zoneIds.includes(axis.zoneId)).map(axis => axis.widthM)) )) continue;
    const existing = clusters.find((cluster) => Math.hypot(cluster.x - candidate.x, cluster.y - candidate.y) <= 4);
    if (existing) {
      existing.x = (existing.x * existing.count + candidate.x) / (existing.count + 1);
      existing.y = (existing.y * existing.count + candidate.y) / (existing.count + 1);
      existing.count += 1;
      candidate.zoneIds.forEach((id) => existing.zoneIds.add(id));
    } else {
      clusters.push({
        x: candidate.x,
        y: candidate.y,
        count: 1,
        zoneIds: new Set(candidate.zoneIds),
      });
    }
  }

  return clusters.flatMap((cluster) => {
    const arms: Array<{ bearing: number; widthM: number; zoneId: string }> = [];
    const clusterConnectionTolerance = Math.max(
      2,
      ...axes
        .filter((axis) => cluster.zoneIds.has(axis.zoneId))
        .map((axis) => axis.widthM / 2 + 2),
    );
    const contributingAxes: StreetAxis[] = [];
    const ends: string[] = [];
    for (const axis of axes) {
      // A turn inside the node envelope needs a curved transition; choosing
      // only one adjacent segment here would fabricate a straight through arm.
      const bendsInsideNode = axis.points.some((point, index) => {
        if (index === 0 || index === axis.points.length - 1) return false;
        if (Math.hypot(point.x - cluster.x, point.y - cluster.y) > axis.widthM / 2 + 4) return false;
        const before = axis.points[index - 1], after = axis.points[index + 1];
        const firstBearing = Math.atan2(point.y - before.y, point.x - before.x);
        const secondBearing = Math.atan2(after.y - point.y, after.x - point.x);
        return angleDistance(firstBearing, secondBearing) > Math.PI / 180;
      });
      if (bendsInsideNode && !axes.filter(item => cluster.zoneIds.has(item.zoneId)).every(item => item.flushPedestrian)) return [];
      let best: ReturnType<typeof closestPointOnSegment> & { segmentIndex: number } | null = null;
      for (let index = 0; index < axis.points.length - 1; index += 1) {
        const closest = closestPointOnSegment(cluster, axis.points[index], axis.points[index + 1]);
        if (!best || closest.distance < best.distance) best = { ...closest, segmentIndex: index };
      }
      if (!best || best.distance > Math.max(axis.widthM / 2 + 2, clusterConnectionTolerance)) continue;
      contributingAxes.push(axis);
      const start = axis.points[best.segmentIndex];
      const end = axis.points[best.segmentIndex + 1];
      const bearing = Math.atan2(end.y - start.y, end.x - start.x);
      const length = Math.hypot(end.x - start.x, end.y - start.y);
      // A long approach can still have a crossing close to its end.
      const endpointTolerance = includeThreeArm ? 2 : Math.min(2, length * 0.08);
      const atFirstEnd = best.segmentIndex === 0 && best.t * length < endpointTolerance;
      const atLastEnd = best.segmentIndex === axis.points.length - 2 && (1 - best.t) * length < endpointTolerance;
      if(atFirstEnd || atLastEnd)ends.push(JSON.stringify([axis.zoneId,atFirstEnd?0:1]));
      if (!atLastEnd) arms.push({ bearing, widthM: axis.widthM, zoneId: axis.zoneId });
      if (!atFirstEnd) arms.push({ bearing: normalizeAngle(bearing + Math.PI), widthM: axis.widthM, zoneId: axis.zoneId });
    }
    // Accessible V1 node geometry is an executable-family feature. A legacy,
    // partial, mismatched, or node-family road near the inferred graph node
    // keeps the entire crossing on the Classic path.
    if (contributingAxes.length < 2 || contributingAxes.some((axis) => !axis.supportedV1)) return [];
    const groupedArms: typeof arms = [];
    for (const arm of arms) {
      const existing = groupedArms.find((candidate) => angleDistance(candidate.bearing, arm.bearing) < MIN_STREET_JUNCTION_ANGLE);
      if (existing) {
        existing.widthM = Math.max(existing.widthM, arm.widthM);
      } else {
        groupedArms.push({ ...arm });
      }
    }
    if (groupedArms.length !== 4 && !(includeThreeArm && groupedArms.length === 3)) return [];
    const orientations: Array<{ bearing: number; halfWidthM: number }> = [];
    for (const arm of groupedArms) {
      const orientation = undirectedAngle(arm.bearing);
      const existing = orientations.find((candidate) => (
        undirectedAngleDistance(candidate.bearing, orientation) < MIN_STREET_JUNCTION_ANGLE
      ));
      if (existing) existing.halfWidthM = Math.max(existing.halfWidthM, arm.widthM / 2);
      else orientations.push({ bearing: orientation, halfWidthM: arm.widthM / 2 });
    }
    if (orientations.length !== 2) return [];
    // For a T, axis A is the through street; this makes its closed back edge explicit.
    orientations.sort((a, b) => {
      const count = (bearing: number) => groupedArms.filter((arm) => undirectedAngleDistance(arm.bearing, bearing) < MIN_STREET_JUNCTION_ANGLE).length;
      return count(b.bearing) - count(a.bearing) || a.bearing - b.bearing;
    });
    const axisA = orientations[0];
    const axisB = orientations.find((candidate) => {
      const separation = undirectedAngleDistance(axisA.bearing, candidate.bearing);
      return separation >= MIN_STREET_JUNCTION_ANGLE - STREET_JUNCTION_ANGLE_EPSILON;
    });
    if (!axisB) return [];
    const orthogonal = Math.abs(undirectedAngleDistance(axisA.bearing, axisB.bearing) - Math.PI / 2) <= MIN_STREET_JUNCTION_ANGLE;
    if (groupedArms.length === 3 && arms.some((arm) =>
      Math.min(undirectedAngleDistance(arm.bearing, axisA.bearing), undirectedAngleDistance(arm.bearing, axisB.bearing)) > Math.PI / 180)) return [];
    const approachSides = [axisA, axisB].map((axis) => ([-1, 1] as const).filter((side) => (
      groupedArms.some((arm) => angleDistance(arm.bearing, axis.bearing + (side === -1 ? Math.PI : 0)) < MIN_STREET_JUNCTION_ANGLE)
    ))) as ConnectedStreetIntersection['approachSides'];
    if (approachSides[0].length + approachSides[1].length !== groupedArms.length) return [];
    const longitude = originLng + cluster.x / mPerLon;
    const latitude = originLat + cluster.y / METERS_PER_DEG_LAT;
    return [{
      id: groupedArms.length === 4 ? stableNodeId(longitude, latitude) : stableNodeId(longitude, latitude).replace('four-way', 'three-way'),
      settingsId: groupedArms.length===3 && ends.length===1 && contributingAxes.length===2
        ? JSON.stringify(['T',ends[0],...contributingAxes.map(a=>a.zoneId).sort()]) : undefined,
      armCount: groupedArms.length as 3 | 4,
      approachSides,
      orthogonal,
      longitude,
      latitude,
      axisABearingRad: axisA.bearing,
      axisBBearingRad: axisB.bearing,
      axisAHalfWidthM: axisA.halfWidthM,
      axisBHalfWidthM: axisB.halfWidthM,
      zoneIds: [...new Set(contributingAxes.map((axis) => axis.zoneId))].sort(),
      familyId: groupedArms.length === 4 ? 'street_four_way_intersection' as const : 'street_t_intersection' as const,
      familyVersion: PUBLIC_REALM_STREET_FAMILY_VERSION,
      archetypeId: 'protected_intersection' as const,
      variantId: 'protected_intersection_v0' as const,
      appearanceKitId: 'dutch_corner_islands_v1' as const,
      rendererFingerprint: PUBLIC_REALM_STREET_CATALOG_FINGERPRINT,
    }];
  }).sort((left, right) => left.id.localeCompare(right.id));
}
