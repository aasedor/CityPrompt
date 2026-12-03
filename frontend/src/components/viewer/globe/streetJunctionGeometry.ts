import { cornersFor, type CornerReturn, type CornerSettings, type XY } from './streetCornerReturn';
import * as THREE from 'three';
import polygonClipping from 'polygon-clipping';
import type { SiteZone } from '@/types';
import { collapseStraightStreetStations, extractZoneCenterline, effectiveRoadWidth } from '@/utils/roadGeometry';
import { METERS_PER_DEG_LAT, metersPerDegLon } from '../mapEngine/geoUtils';
import type { ConnectedStreetIntersection } from './streetGraphIntersections';
import { resolvePilotStreetSectionProfile } from './streetSectionProfiles';
import { getStreetNetworkGroundMeta } from './streetNetworkGroundTexture';
import { nativeStreetPilotForZone } from './nativeStreetPilot';
import { isFlushPedestrianStreet, MIN_STREET_JUNCTION_SINE, STREET_JUNCTION_ANGLE_EPSILON } from './streetJunctionPolicy';
import {
  PUBLIC_REALM_STREET_ROAD_SURFACE_LIFT_METERS as ROAD_Z,
  PUBLIC_REALM_STREET_SIDEWALK_SURFACE_LIFT_METERS as WALK_Z,
} from './publicRealmDepthPolicy';

export interface JunctionRect { minX: number; maxX: number; minY: number; maxY: number }
export interface JunctionSection { low: number; high: number; raised: boolean; roadZ: number; edgeZ: number }
export interface StreetJunctionLayout {
  cornerDesign?: { preferred: number; settings?: CornerSettings };
  bearing: number;
  /** x = u + shear*v, y = v in the A-aligned frame. Widths on B are
   * divided by sin(angle), preserving their physical perpendicular width. */
  shear?: number;
  surfaceZoneId?: string;
  uvFrame?: { bearing: number; u: number; v: number };
  rowA: number;
  rowB: number;
  roadA: number;
  roadB: number;
  sidesB: Array<-1 | 1>;
  bounds: JunctionRect[];
  /** Landing strips can reach an existing sidewalk beyond the rebuilt mesh. */
  crossingClearance?: XY[][];
  /** Actual carriageway bounds in node-local y (A) and x (B), including
   * asymmetric sections and reversed source centerlines. */
  sections?: [JunctionSection, JunctionSection];
  /** A pedestrian approach stays paved, without a zebra/curb-ramp crossing
   * across its own promenade. Motor approaches retain their crossings. */
  pedestrianAxes?: [boolean, boolean];
  cycleBands?: Array<Array<{ low: number; high: number; color?: string }>>;
  medianBands?: Array<{ low: number; high: number } | undefined>;
  walkingBands?: Array<Array<{ low: number; high: number }>>;
  /** Exact corridor union clipped to the junction, in the sheared node frame.
   * Flush pedestrian bends keep their real outline instead of a straight box. */
  surfaceFootprint?: number[][][][];
  surfaceLiftM?: number;
}

/** A section join bounded by each approach’s available length. Reviewed network atlases retain
 * their existing ground ownership; this helper never silently replaces them. */
export function resolveStreetJunctionLayout(node: ConnectedStreetIntersection, zones: SiteZone[]): StreetJunctionLayout | null {
  if (node.approachSides[0].length !== 2) return null;
  const angleB = node.axisBBearingRad - node.axisABearingRad;
  const sine = Math.abs(Math.sin(angleB));
  if (sine < MIN_STREET_JUNCTION_SINE - STREET_JUNCTION_ANGLE_EPSILON) return null;
  const shear = node.orthogonal ? 0 : Math.cos(angleB) / Math.sin(angleB);
  const connected = zones.filter((zone) => node.zoneIds.includes(zone.id));
  if (connected.length !== node.zoneIds.length || connected.some((zone) => getStreetNetworkGroundMeta(zone))) return null;
  const flushBend = connected.every(zone => isFlushPedestrianStreet(zone, true))
    && connected.some(zone => {
      const route = collapseStraightStreetStations(extractZoneCenterline(zone));
      return route.slice(1,-1).some(point => Math.hypot(
        (point[0]-node.longitude)*metersPerDegLon(node.latitude),
        (point[1]-node.latitude)*METERS_PER_DEG_LAT) <= effectiveRoadWidth(zone.properties)/2+4);
    });
  if (flushBend) return resolveFlushPedestrianJunction(node, connected, shear, sine);
  const roads = [0, 0];
  const cycleBands: NonNullable<StreetJunctionLayout["cycleBands"]> = [[],[]];
  const medianBands: NonNullable<StreetJunctionLayout["medianBands"]> = [];
  const walkingBands: NonNullable<StreetJunctionLayout["walkingBands"]> = [[], []];
  const pedestrianAxes = [false, false];
  const sections: Array<JunctionSection | undefined> = [undefined, undefined];
  let surfaceZoneId: string | undefined;
  let uvFrame: StreetJunctionLayout['uvFrame'];
  const reaches = [[0, 0], [0, 0]];
  for (const zone of connected) {
    const profile = resolvePilotStreetSectionProfile(zone);
    const route = collapseStraightStreetStations(extractZoneCenterline(zone));
    if (!profile || route.length < 2) return null;
    // Only the segment entering this node owns the join. A bend farther down
    // the route must not disable an otherwise valid junction.
    const distance = (a: number[], b: number[]) => {
      const ax = (a[0] - node.longitude) * metersPerDegLon(node.latitude), ay = (a[1] - node.latitude) * METERS_PER_DEG_LAT;
      const dx = (b[0] - a[0]) * metersPerDegLon(node.latitude), dy = (b[1] - a[1]) * METERS_PER_DEG_LAT;
      const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1)));
      return Math.hypot(ax + t * dx, ay + t * dy);
    };
    const line = route.slice(1).map((p, i) => [route[i], p]).sort((a, b) => distance(a[0], a[1]) - distance(b[0], b[1]))[0];
    if (!node.orthogonal && distance(line[0], line[1]) > .25) {
      // A terminating approach may stop just short of the through axis. Its
      // infinite axis must still pass through this exact node; lateral offsets
      // are not repaired by widening this tolerance.
      const ax = (line[0][0] - node.longitude) * metersPerDegLon(node.latitude);
      const ay = (line[0][1] - node.latitude) * METERS_PER_DEG_LAT;
      const dx = (line[1][0] - line[0][0]) * metersPerDegLon(node.latitude);
      const dy = (line[1][1] - line[0][1]) * METERS_PER_DEG_LAT;
      if (distance(line[0], line[1]) > 1.01 || Math.abs(ax * dy - ay * dx) / Math.hypot(dx, dy) > .02) return null;
    }
    const first = line[0]; const last = line[line.length - 1];
    const angle = Math.atan2((last[1] - first[1]) * METERS_PER_DEG_LAT, (last[0] - first[0]) * metersPerDegLon(node.latitude));
    const axis = Math.abs(Math.sin(angle - node.axisABearingRad)) <= Math.abs(Math.sin(angle - node.axisBBearingRad)) ? 0 : 1;
    const expected = axis === 0 ? node.axisABearingRad : node.axisBBearingRad;
    if (axis === 0 && surfaceZoneId === undefined) {
      surfaceZoneId = zone.id;
      const dx = (node.longitude - first[0]) * metersPerDegLon(node.latitude);
      const dy = (node.latitude - first[1]) * METERS_PER_DEG_LAT;
      uvFrame = { bearing: angle, u: dx * Math.cos(angle) + dy * Math.sin(angle), v: -dx * Math.sin(angle) + dy * Math.cos(angle) };
    }
    for (let i = 0; i < line.length - 1; i += 1) {
      const a = line[i]; const b = line[i + 1];
      const segmentAngle = Math.atan2((b[1] - a[1]) * METERS_PER_DEG_LAT, (b[0] - a[0]) * metersPerDegLon(node.latitude));
      if (Math.acos(Math.min(1, Math.abs(Math.cos(segmentAngle - expected)))) > Math.PI / 180) return null;
    }
    for (const point of line) {
      const along = (point[0] - node.longitude) * metersPerDegLon(node.latitude) * Math.cos(expected)
        + (point[1] - node.latitude) * METERS_PER_DEG_LAT * Math.sin(expected);
      reaches[axis][along < 0 ? 0 : 1] = Math.max(reaches[axis][along < 0 ? 0 : 1], Math.abs(along));
    }
    if (Math.acos(Math.min(1, Math.abs(Math.cos(angle - expected)))) > Math.PI / 180) return null;
    const scale = (profile.metricWidthLocked ? profile.targetRowM ?? profile.rowM : effectiveRoadWidth(zone.properties)) / profile.rowM;
    const nativePilot = nativeStreetPilotForZone(zone, true);
    const carFreeSection = !profile.bands.some(band=>['motor','parking','cycle'].includes(band.kind))
      && profile.bands.some(band=>['path','sidewalk','cycle'].includes(band.kind));
    const pedestrianPilot = carFreeSection || nativePilot?.program?.adapter === 'narrow-pathway-v1'
      || ['student_market_street_v1', 'student_planted_shared_lane_v1',
        'student_separated_walking_cycling_greenway_v1'].includes(nativePilot?.id ?? '');
    const protectedApproach = profile.bands.some(b=>b.kind==='cycle') &&
      profile.bands.some(b=>b.kind==='motor') && profile.bands.some(b=>b.kind==='buffer' || b.label.toLowerCase()==='separator');
    const drive = protectedApproach ? profile.bands.filter(band=>band.kind==='motor') : profile.bands.filter((band) => ['motor', 'parking', 'cycle'].includes(band.kind));
    if (pedestrianPilot && drive.length === 0) {
      const paths=profile.bands.filter(band=>band.kind==='path');
      drive.push(...(paths.length ? paths : profile.bands.filter(band=>band.kind==='sidewalk')));
    }
    if (!drive.length) return null;
    pedestrianAxes[axis] = pedestrianPilot;
    // The B axis runs across the node; its normal points towards negative X.
    const direction = axis === 0 ? Math.sign(Math.cos(angle - node.axisABearingRad))
      : -Math.sign(Math.sin(angle - node.axisABearingRad));
    // Native profiles also classify furniture zones as sidewalk. Only a clear
    // walking band supplies a pedestrian alignment at the corner.
    const lateralScale = scale * direction / (axis === 1 ? sine : 1);
    walkingBands[axis] = profile.bands.filter(band => (band.kind === 'sidewalk' || band.kind === 'path') && !/furniture/i.test(band.label))
      .map(band => {
        const ends = [band.startM * lateralScale, band.endM * lateralScale];
        return { low: Math.min(...ends), high: Math.max(...ends) };
      });
    if (protectedApproach) {
      const nativeCycle = nativePilot?.program?.palette.cycle;
      const color = nativeCycle && '#' + new THREE.Color().setRGB(nativeCycle[0], nativeCycle[1], nativeCycle[2]).getHexString();
      cycleBands[axis] = profile.bands.filter(band => band.kind === 'cycle').map(band => {
        const ends = [band.startM * lateralScale, band.endM * lateralScale];
        return { low: Math.min(...ends), high: Math.max(...ends), color: color ?? band.color };
      });
    }
    const median = profile.bands.find(band => band.kind === 'median' && band.startM < 0 && band.endM > 0);
    if (median) {
      const ends = [median.startM * lateralScale, median.endM * lateralScale];
      medianBands[axis] = { low: Math.min(...ends), high: Math.max(...ends) };
    }
    const offsets = drive.flatMap((band) => [band.startM * scale * direction / (axis === 1 ? sine : 1), band.endM * scale * direction / (axis === 1 ? sine : 1)]);
    const low = Math.min(...offsets); const high = Math.max(...offsets);
    // A car-free separated greenway has a real off-centre cycle track. Keep
    // that band in place; only motor sections require a central carriageway.
    if (high <= low || (!pedestrianPilot && (low >= 0 || high <= 0))) return null;
    const nativeLevel = nativePilot?.program?.baseLiftM;
    const section = { low, high, raised: profile.renderCurbs, roadZ: nativeLevel ?? drive[0].liftM,
      edgeZ: nativeLevel ?? (profile.renderCurbs ? WALK_Z : (profile.bands.find((band) => band.kind === 'shoulder')?.liftM ?? drive[0].liftM)) };
    const previous = sections[axis];
    // Opposing fragments must agree; a change in width needs a transition.
    if (previous && (Math.abs(previous.low - low) > 0.05 || Math.abs(previous.high - high) > 0.05
      || previous.raised !== section.raised || previous.roadZ !== section.roadZ)) return null;
    sections[axis] = section;
    roads[axis] = Math.max(Math.abs(low), high);
  }
  const rowA = node.axisAHalfWidthM; const rowB = node.axisBHalfWidthM / sine;
  if (!sections[0] || !sections[1]) return null;
  // Ramp generation below checks each actual footprint against the available right of way.
  if (node.approachSides.some((sides, axis) => sides.some((side) =>
    reaches[axis][side === -1 ? 0 : 1] < (axis === 0 ? rowB + 4 + Math.abs(shear) * rowA : (rowA + 4) / sine + rowB * Math.abs(Math.cos(angleB))) - 0.01))) return null;
  const orientation = Math.sin(node.axisBBearingRad - node.axisABearingRad) >= 0 ? 1 : -1;
  const savedCorners=connected.find(z=>z.id===surfaceZoneId)?.properties?.junction_corner_settings as Record<string,CornerSettings> | undefined;
  const sidesB = node.approachSides[1].map((side) => side * orientation as -1 | 1);
  const layout: StreetJunctionLayout = {
    bearing: node.axisABearingRad, shear, surfaceZoneId, uvFrame, rowA, rowB, roadA: roads[0], roadB: roads[1], sidesB,
    sections: sections as [JunctionSection, JunctionSection],
    walkingBands, medianBands, cycleBands,
    cornerDesign: { preferred: connected.some(z=>String(z.properties?.road_archetype_id).includes('arterial')) ? 6 : 3,
      settings: savedCorners?.[node.settingsId ?? node.id] ?? savedCorners?.[node.id] },
    pedestrianAxes: pedestrianAxes as [boolean, boolean],
    bounds: [
      { minX: -rowB - 4, maxX: rowB + 4, minY: -rowA, maxY: rowA },
      { minX: -rowB, maxX: rowB, minY: sidesB.includes(-1) ? -rowA - 4 : 0, maxY: sidesB.includes(1) ? rowA + 4 : 0 },
    ],
  };
  const returns = cornersFor(layout);
  layout.crossingClearance = [];
  for (const axis of [0, 1] as const) for (const side of axis === 0 ? [-1, 1] : sidesB) {
    if (layout.pedestrianAxes?.[axis]) continue;
    const crossing = approachCrossing(layout, axis, side, returns);
    if (!crossing) continue;
    const { center, halfWidth, point } = crossing;
    const row = axis === 0 ? rowA : rowB;
    layout.crossingClearance.push([point(center - halfWidth, -row), point(center + halfWidth, -row),
      point(center + halfWidth, row), point(center - halfWidth, row)]);
  }
  return layout;
}

/** Join actual car-free corridor polygons. The same bounds clip old surfaces
 * and furniture; the union restores every paved part, with no invented fourth
 * arm, widened parcel or straightened saved route. */
function resolveFlushPedestrianJunction(node: ConnectedStreetIntersection, zones: SiteZone[], shear: number, sine: number): StreetJunctionLayout | null {
  const bearing = node.axisABearingRad, cos = Math.cos(bearing), sin = Math.sin(bearing);
  const local = (point: number[]): [number, number] => {
    const x = (point[0] - node.longitude) * metersPerDegLon(node.latitude);
    const y = (point[1] - node.latitude) * METERS_PER_DEG_LAT;
    const v = -x * sin + y * cos;
    return [x * cos + y * sin - shear * v, v];
  };
  const rowA = node.axisAHalfWidthM, rowB = node.axisBHalfWidthM / sine;
  const orientation = Math.sin(node.axisBBearingRad - bearing) >= 0 ? 1 : -1;
  const sidesB = node.approachSides[1].map(side => side * orientation as -1 | 1);
  const bounds = [
    { minX: -rowB - 4, maxX: rowB + 4, minY: -rowA, maxY: rowA },
    { minX: -rowB, maxX: rowB, minY: sidesB.includes(-1) ? -rowA - 4 : 0, maxY: sidesB.includes(1) ? rowA + 4 : 0 },
  ];
  const corridors = zones.map(zone => [zone.coordinates.map(local)] as polygonClipping.Polygon);
  const boxes = bounds.map(r => [[[r.minX,r.minY],[r.maxX,r.minY],[r.maxX,r.maxY],[r.minX,r.maxY],[r.minX,r.minY]]] as polygonClipping.Polygon);
  const surfaceFootprint = polygonClipping.intersection(polygonClipping.union(corridors[0], ...corridors.slice(1)),
    polygonClipping.union(boxes[0], ...boxes.slice(1)));
  if (!surfaceFootprint.length) return null;
  const levels = zones.map(zone => nativeStreetPilotForZone(zone,true)?.program?.baseLiftM
    ?? resolvePilotStreetSectionProfile(zone)!.bands.find(band => band.kind === 'path' || band.kind === 'sidewalk')!.liftM);
  if (Math.max(...levels)-Math.min(...levels) > .005) return null;
  const surfaceLiftM = Math.max(...levels);
  return { bearing, shear, rowA, rowB, roadA: rowA, roadB: rowB, sidesB, bounds,
    surfaceZoneId: zones[0].id, pedestrianAxes: [true,true], surfaceFootprint, surfaceLiftM,
    sections: [{low:-rowA,high:rowA,raised:false,roadZ:surfaceLiftM,edgeZ:surfaceLiftM},
      {low:-rowB,high:rowB,raised:false,roadZ:surfaceLiftM,edgeZ:surfaceLiftM}] };
}

function inside(x: number, y: number, rect: JunctionRect): boolean {
  return x > rect.minX && x < rect.maxX && y > rect.minY && y < rect.maxY;
}

/** Cell decomposition gives non-overlapping pavement and sidewalk, including
 * one continuous sidewalk behind the closed side of a T. No fourth stub. */
export function buildStreetJunctionSurface(layout: StreetJunctionLayout): { pavement: THREE.BufferGeometry; sidewalks: THREE.BufferGeometry; curbs: THREE.BufferGeometry } {
  if (layout.sections) {
    const { pavement, sidewalks, curbs, ...markings } = buildSectionJunctionGeometry(layout);
    Object.values(markings).forEach(geometry => geometry.dispose());
    return { pavement, sidewalks, curbs };
  }
  const { rowA, rowB, roadA, roadB, sidesB, bounds, bearing } = layout;
  const xs = [...new Set([-rowB - 4, -rowB, -roadB, 0, roadB, rowB, rowB + 4])].sort((a, b) => a - b);
  const ys = [...new Set([-rowA - 4, -rowA, -roadA, 0, roadA, rowA, rowA + 4])].sort((a, b) => a - b);
  const positions: number[][] = [[], [], []];
  const roadAt = (x: number, y: number) => Math.abs(y) < roadA || (Math.abs(x) < roadB && (y > 0 ? sidesB.includes(1) : sidesB.includes(-1)));
  const cos = Math.cos(bearing); const sin = Math.sin(bearing);
  for (let i = 0; i < xs.length - 1; i += 1) for (let j = 0; j < ys.length - 1; j += 1) {
    const x = (xs[i] + xs[i + 1]) / 2; const y = (ys[j] + ys[j + 1]) / 2;
    if (!bounds.some((rect) => inside(x, y, rect))) continue;
    const isRoad = roadAt(x, y);
    if (!isRoad) {
      const edges = [
        [xs[i], ys[j], xs[i + 1], ys[j], x, ys[j] - 0.001],
        [xs[i + 1], ys[j], xs[i + 1], ys[j + 1], xs[i + 1] + 0.001, y],
        [xs[i + 1], ys[j + 1], xs[i], ys[j + 1], x, ys[j + 1] + 0.001],
        [xs[i], ys[j + 1], xs[i], ys[j], xs[i] - 0.001, y],
      ];
      for (const [ax, ay, bx, by, probeX, probeY] of edges) {
        if (!bounds.some((rect) => inside(probeX, probeY, rect)) || !roadAt(probeX, probeY)) continue;
        for (const [px, py, pz] of [[ax, ay, ROAD_Z], [bx, by, ROAD_Z], [bx, by, WALK_Z], [ax, ay, ROAD_Z], [bx, by, WALK_Z], [ax, ay, WALK_Z]]) {
          positions[2].push(px * cos - py * sin, px * sin + py * cos, pz);
        }
      }
    }
    const target = positions[isRoad ? 0 : 1]; const z = isRoad ? ROAD_Z : WALK_Z;
    for (const [px, py] of [[xs[i], ys[j]], [xs[i + 1], ys[j]], [xs[i + 1], ys[j + 1]], [xs[i], ys[j]], [xs[i + 1], ys[j + 1]], [xs[i], ys[j + 1]]]) {
      target.push(px * cos - py * sin, px * sin + py * cos, z);
    }
  }
  const geometry = (values: number[]) => {
    const result = new THREE.BufferGeometry();
    result.setAttribute('position', new THREE.Float32BufferAttribute(values, 3));
    const uv: number[] = [];
    const frame = layout.uvFrame ?? { bearing: 0, u: 0, v: 0 };
    for (let i = 0; i < values.length; i += 3) {
      uv.push(values[i] * Math.cos(frame.bearing) + values[i + 1] * Math.sin(frame.bearing) + frame.u,
        -values[i] * Math.sin(frame.bearing) + values[i + 1] * Math.cos(frame.bearing) + frame.v);
    }
    result.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    result.computeVertexNormals(); result.computeBoundingSphere();
    return result;
  };
  const rampOpenings: JunctionRect[] = [];
  for (const side of [-1, 1]) for (const curbSide of [-1, 1]) {
    const center = side * (roadB + 2.9);
    const y0 = curbSide * roadA; const y1 = curbSide * (roadA + 1.8);
    rampOpenings.push({ minX: center - 0.9, maxX: center + 0.9, minY: Math.min(y0, y1) - 0.001, maxY: Math.max(y0, y1) });
  }
  for (const side of sidesB) for (const curbSide of [-1, 1]) {
    const center = side * (roadA + 2.9);
    const x0 = curbSide * roadB; const x1 = curbSide * (roadB + 1.8);
    rampOpenings.push({ minY: center - 0.9, maxY: center + 0.9, minX: Math.min(x0, x1) - 0.001, maxX: Math.max(x0, x1) });
  }
  const withOpenings = (values: number[]) => {
    const source = geometry(values);
    const result = clipStreetGeometryOutsideJunction(source, { ...layout, bounds: rampOpenings });
    source.dispose();
    return result;
  };
  return { pavement: geometry(positions[0]), sidewalks: withOpenings(positions[1]), curbs: withOpenings(positions[2]) };
}

/** Keep a direct walking alignment where the whole crossing and both
 * landings fit. At sharper skews, prefer a shorter crossing of the roadway. */
function approachCrossing(layout: StreetJunctionLayout, axis: 0 | 1, side: number, returns: CornerReturn[]) {
  const section = layout.sections![axis], cross = layout.sections![1 - axis];
  const shear = layout.shear ?? 0, scale = Math.hypot(1, shear);
  const metresAlong = axis === 0 ? 1 : 1 / scale;
  const metresAcross = axis === 0 ? 1 : scale;
  const outer = (axis === 0 ? layout.rowB : layout.rowA) + 4;
  const row = axis === 0 ? layout.rowA : layout.rowB;
  const edge = side < 0 ? cross.low : cross.high;
  const landing = layout.walkingBands?.[1 - axis]
    .filter(band => side < 0 ? band.high <= edge + .001 : band.low >= edge - .001)
    .sort((left, right) => side * (left.low - right.low))[0];
  const halfWidth = landing ? Math.min(1.5 * metresAlong, (landing.high - landing.low) / 2) : 1.44 * metresAlong;
  const preferred = landing ? (landing.low + landing.high) / 2 : edge + side * 2.9;
  const trackEdges = (layout.cycleBands?.[1 - axis] ?? []).map(band => side < 0 ? band.low : band.high);
  const clearance = Math.max(side * edge, ...trackEdges.map(end => side * end));
  const crossExtents = axis === 0 ? [0, ...layout.sidesB.map(leg => leg < 0 ? section.low : section.high)]
    : [section.low, section.high];
  const obstructions: XY[] = crossExtents.map(across => [side * clearance, across]);
  for (const corner of returns.filter(item => (axis === 0 ? item.sx : item.sy) === side)) {
    obstructions.push(...corner.arc.map(([x, y]): XY => axis === 0 ? [x, y] : [y, x]));
  }
  const rampDepth = section.raised ? 1.8 * metresAcross : 0;
  const acrossLimits = [Math.max(-row, section.low - rampDepth), Math.min(row, section.high + rampDepth)];
  const normalSlope = axis === 0 ? shear : shear / (scale * scale);
  const crossingBetween = (near: number, far: number, slope: number) => {
    if (near > far + 1e-6) return null;
    return {
      center: side * Math.min(far, Math.max(near, side * preferred)),
      halfWidth, metresAlong, metresAcross,
      point: (along: number, across: number): XY =>
        axis === 0 ? [along - slope * across, across] : [across, along - slope * across],
    };
  };
  let shortestFit: ReturnType<typeof crossingBetween> = null;
  for (const fraction of [1, .75, .5, .25, 0]) {
    const slope = normalSlope * fraction;
    const shifts = acrossLimits.map(across => side * slope * across);
    const inside = Math.max(...obstructions.map(([along, across]) => side * (along + slope * across))) + halfWidth;
    const outside = outer + Math.min(...shifts) - halfWidth;
    // Give walking alignment priority up to 30 degrees off perpendicular.
    // A pedestrian-only route depends on its clear bands at any drawn angle.
    const followsPedestrianRoute = layout.pedestrianAxes?.[1 - axis];
    const walkingSkew = Math.abs(shear) * (1 - fraction);
    if (landing && (followsPedestrianRoute || walkingSkew <= 1 / Math.sqrt(3) + 1e-6)) {
      const bandStart = side < 0 ? -landing.high : landing.low;
      const bandEnd = side < 0 ? -landing.low : landing.high;
      const aligned = crossingBetween(
        Math.max(inside, bandStart + halfWidth + Math.max(...shifts)),
        Math.min(outside, bandEnd - halfWidth + Math.min(...shifts)),
        slope,
      );
      if (aligned) return aligned;
    }
    shortestFit ??= crossingBetween(inside + .04, outside - .04, slope);
  }
  return shortestFit;
}

/** One connected surface, crossings and real openings for metric catalogue
 * streets. Flush shared surfaces do not acquire fictitious raised sidewalks. */
export function buildSectionJunctionGeometry(layout: StreetJunctionLayout) {
  if (layout.surfaceFootprint) {
    const positions: number[] = [];
    for (const polygon of layout.surfaceFootprint) {
      const rings = polygon.map(ring => ring.slice(0,-1).map(([x,y]) => new THREE.Vector2(x,y)));
      const vertices = rings.flat();
      for (const face of THREE.ShapeUtils.triangulateShape(rings[0], rings.slice(1))) {
        const [a,b,c] = face.map(i => vertices[i]);
        const area = (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
        if (Math.abs(area)<1e-6) continue;
        const order = area < 0 ? [a,c,b] : [a,b,c];
        for (const p of order) {
          const x = p.x + (layout.shear ?? 0)*p.y;
          positions.push(x*Math.cos(layout.bearing)-p.y*Math.sin(layout.bearing),
            x*Math.sin(layout.bearing)+p.y*Math.cos(layout.bearing),layout.surfaceLiftM!);
        }
      }
    }
    const make = (values: number[]) => {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position',new THREE.Float32BufferAttribute(values,3));
      geometry.setAttribute('uv',new THREE.Float32BufferAttribute(values.flatMap((_,i)=>i%3===0?[values[i],values[i+1]]:[]),2));
      geometry.computeVertexNormals(); geometry.computeBoundingSphere(); return geometry;
    };
    return { cycleCrossings:make([]),cycleMarkings:make([]),pavement:make([]),sidewalks:make([]),curbs:make([]),crosswalks:make([]),curbRamps:make([]),tactilePads:make([]),promenadePaving:make(positions) };
  }
  const [a, b] = layout.sections!;
  const { rowA, rowB, sidesB, bounds, bearing } = layout;
  const xs = [...new Set([-rowB - 4, -rowB, b.low, 0, b.high, rowB, rowB + 4])].sort((x, y) => x - y);
  const ys = [...new Set([-rowA - 4, -rowA, a.low, 0, a.high, rowA, rowA + 4])].sort((x, y) => x - y);
  const cycleColors: number[] = [];
  const data = { cycleCrossings: [] as number[], cycleMarkings: [] as number[], pavement: [] as number[], sidewalks: [] as number[], promenadePaving: [] as number[], curbs: [] as number[],
    crosswalks: [] as number[], curbRamps: [] as number[], tactilePads: [] as number[] };
  const inBounds = (x: number, y: number) => bounds.some((r) => inside(x, y, r));
  const roadAt = (x: number, y: number) => (y > a.low && y < a.high)
    || (x > b.low && x < b.high && sidesB.includes(y > 0 ? 1 : -1));
  const skewed = Math.abs(layout.shear ?? 0) > .01;
  const blendB = (x: number, y: number) => {
    const side = y < 0 ? -1 : 1;
    const edge = side < 0 ? -a.low : a.high;
    if (!skewed) return Math.min(1, Math.max(0, (Math.abs(y) - edge) / (rowA + 4 - edge)));
    if (!sidesB.includes(side)) return 0;
    const grade = Math.min(1, Math.max(0, (Math.abs(y) - edge) / Math.max(1, rowA - edge)));
    const collar = Math.min(1, Math.max(0, (rowB + 4 - Math.abs(x)) / 4));
    return grade * collar;
  };
  const roadZ = (x: number, y: number) => a.roadZ + (b.roadZ - a.roadZ) * blendB(x, y);
  const walkZ = (x: number, y: number) => {
    const blend = skewed ? blendB(x, y) : Math.min(1, Math.max(0, (Math.abs(y) - rowA) / 4));
    return a.edgeZ + (b.edgeZ - a.edgeZ) * blend;
  };
  const cos = Math.cos(bearing); const sin = Math.sin(bearing);
  const quad = (target: number[], points: number[][]) => {
    // All horizontal/sloped tops face up, independently of approach direction.
    const cross = (points[1][0] - points[0][0]) * (points[2][1] - points[0][1])
      - (points[1][1] - points[0][1]) * (points[2][0] - points[0][0]);
    const order = cross < 0 ? [0, 2, 1, 0, 3, 2] : [0, 1, 2, 0, 2, 3];
    for (const i of order) {
      const [u, y, z] = points[i], x = u + (layout.shear ?? 0) * y;
      target.push(x * cos - y * sin, x * sin + y * cos, z);
    }
  };
  const rectangle = (target: number[], x0: number, y0: number, x1: number, y1: number, z: (x: number, y: number) => number) =>
    quad(target, [[x0, y0, z(x0, y0)], [x1, y0, z(x1, y0)], [x1, y1, z(x1, y1)], [x0, y1, z(x0, y1)]]);
  const returns = cornersFor(layout);
  for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < ys.length - 1; j++) {
    const x = (xs[i] + xs[i + 1]) / 2; const y = (ys[j] + ys[j + 1]) / 2;
    if (!inBounds(x, y)) continue;
    const road = roadAt(x, y);
    const [pedestrianA, pedestrianB] = layout.pedestrianAxes ?? [false, false];
    const promenade = pedestrianA && pedestrianB
      || (pedestrianA && (x < b.low || x > b.high))
      || (pedestrianB && x > -rowB && x < rowB && sidesB.includes(y > 0 ? 1 : -1)
        && (y < a.low || y > a.high));
    const corner = !road && returns.find(c => c.radius>.001 &&
      Math.abs((c.sx>0?xs[i]:xs[i+1])-c.x)<.00001 && Math.abs((c.sy>0?ys[j]:ys[j+1])-c.y)<.00001);
    if (corner) {
      const c=corner, farX=c.sx>0?xs[i+1]:xs[i], farY=c.sy>0?ys[j+1]:ys[j];
      const surface=(target:number[],points:number[][],height:typeof roadZ)=>
        quad(target,points.map(([u,v])=>[u,v,height(u,v)]));
      for(let k=1;k<c.arc.length;k++){
        const p=c.arc[k-1],q=c.arc[k];
        surface(data.pavement,[[p[0],c.y],p,q,[q[0],c.y]],roadZ);
        surface(data.sidewalks,[p,[p[0],farY],[q[0],farY],q],walkZ);
        quad(data.curbs,[[...p,roadZ(...p)],[...q,roadZ(...q)],[...q,walkZ(...q)],[...p,walkZ(...p)]]);
      }
      const tip=c.arc[0], end=c.arc[c.arc.length-1];
      rectangle(data.sidewalks,tip[0],c.y,farX,farY,walkZ);
      for(const [p,q] of [[tip,[farX,c.y]],[end,[c.x,farY]]] as const)
        quad(data.curbs,[[...p,roadZ(...p)],[...q,roadZ(...q)],[...q,walkZ(...q)],[...p,walkZ(...p)]]);
      continue;
    }
    rectangle(promenade ? data.promenadePaving : road ? data.pavement : data.sidewalks,
      xs[i], ys[j], xs[i + 1], ys[j + 1], road ? roadZ : walkZ);
    if (road) continue;
    const edges = [[xs[i], ys[j], xs[i + 1], ys[j], x, ys[j] - 0.001],
      [xs[i + 1], ys[j], xs[i + 1], ys[j + 1], xs[i + 1] + 0.001, y],
      [xs[i + 1], ys[j + 1], xs[i], ys[j + 1], x, ys[j + 1] + 0.001],
      [xs[i], ys[j + 1], xs[i], ys[j], xs[i] - 0.001, y]];
    for (const [x0, y0, x1, y1, px, py] of edges) {
      if (!inBounds(px, py) || !roadAt(px, py)) continue;
      quad(data.curbs, [[x0, y0, roadZ(x0, y0)], [x1, y1, roadZ(x1, y1)],
        [x1, y1, walkZ(x1, y1)], [x0, y0, walkZ(x0, y0)]]);
    }
  }
  const openings: XY[][] = [];
  for (const axis of [0, 1] as const) for (const side of axis === 0 ? [-1, 1] : sidesB) {
    if (layout.pedestrianAxes?.[axis]) continue;
    const cross = axis === 0 ? b : a; const section = axis === 0 ? a : b;
    const crossing = approachCrossing(layout, axis, side, returns);
    if (!crossing) continue;
    const { center, halfWidth, metresAlong, metresAcross, point } = crossing;
    const unshifted = (along: number, across: number): XY => axis === 0 ? [along, across] : [across, along];
    // Each bar runs with vehicle travel. Repeat bars from curb to curb,
    // leaving the same margin at each end, even on a skewed approach.
    const median = layout.medianBands?.[axis];
    const spans = median ? [[section.low, median.low], [median.high, section.high]] : [[section.low, section.high]];
    if (median) {
      // Bring the approach median to the junction with a flush paved crossing
      // between its raised ends. Stop at the cross street's carriageway.
      const inner = side < 0 ? cross.low : cross.high;
      const outer = side * ((axis === 0 ? rowB : rowA) + 4);
      const near = center - side * halfWidth, far = center + side * halfWidth;
      const occupied = [
        [unshifted(inner, median.low), point(near, median.low), point(near, median.high), unshifted(inner, median.high)],
        [point(near, median.low), point(far, median.low), point(far, median.high), point(near, median.high)],
        [point(far, median.low), unshifted(outer, median.low), unshifted(outer, median.high), point(far, median.high)],
      ];
      for (const [index, corners] of occupied.entries()) {
        const lowEdgeLength = (corners[1][axis] - corners[0][axis]) * side;
        const highEdgeLength = (corners[2][axis] - corners[3][axis]) * side;
        if (Math.min(lowEdgeLength, highEdgeLength) <= .001) continue;
        const flush = index === 1;
        quad(flush ? data.curbRamps : data.sidewalks, corners.map(([x,y]) =>
          [x, y, flush ? roadZ(x,y) + .002 : walkZ(x,y)]));
      }
    }
    for (const [start, end] of spans) {
      const count = Math.max(1, Math.round((end - start) / metresAcross / .85));
      const pitch = (end - start) / count;
      for (let stripe = 0; stripe < count; stripe++) {
        const lo = start + pitch * (stripe + .25), hi = lo + pitch / 2;
        const p = [point(center - halfWidth, lo), point(center + halfWidth, lo),
          point(center + halfWidth, hi), point(center - halfWidth, hi)];
        quad(data.crosswalks, p.map(([x, y]) => [x, y, roadZ(x, y) + 0.006]));
      }
    }
    for (const band of layout.cycleBands?.[axis] ?? []) {
      // Continue the pedestrian crossing over a separated track at the same
      // station. The bike crossing at the side street is marked independently.
      const count = Math.max(1, Math.round((band.high - band.low) / metresAcross / .85));
      const pitch = (band.high - band.low) / count;
      for (let stripe = 0; stripe < count; stripe++) {
        const lo = band.low + pitch * (stripe + .25), hi = lo + pitch / 2;
        const p = [point(center - halfWidth, lo), point(center + halfWidth, lo),
          point(center + halfWidth, hi), point(center - halfWidth, hi)];
        if (p.every(([x, y]) => !roadAt(x, y)))
          quad(data.cycleMarkings, p.map(([x, y]) => [x, y, walkZ(x, y) + .014]));
      }
    }
    for (const curbSide of [-1, 1]) {
      const edge = curbSide < 0 ? section.low : section.high;
      const depth = 1.8 * metresAcross;
      const back = edge + curbSide * depth;
      const rampHalf = Math.min(.9 * metresAlong, halfWidth);
      const p = [point(center - rampHalf, edge), point(center + rampHalf, edge), point(center + rampHalf, back), point(center - rampHalf, back)];
      // Ramps are only needed at a real raised edge and must fit the owned ROW.
      const [mx, my] = point(center, edge); const [bx, by] = point(center, back);
      if (walkZ(bx, by) - roadZ(mx, my) < 0.05
        || p.slice(2).some(([x, y]) => !inBounds(x, y) || roadAt(x, y))) continue;
      const toe = edge - curbSide * .001, left = center - rampHalf - .001, right = center + rampHalf + .001;
      openings.push([point(left, toe), point(right, toe), point(right, back), point(left, back)]);
      quad(data.curbRamps, p.map(([x, y], index) => [x, y, index < 2 ? roadZ(x, y) : walkZ(x, y)]));
      // Side cheeks close the cut sidewalk, without a vertical lip at the toe.
      for (const index of [0, 1]) {
        const [x0, y0] = p[index]; const [x1, y1] = p[index === 0 ? 3 : 2];
        quad(data.curbRamps, [[x0, y0, roadZ(x0, y0)], [x1, y1, walkZ(x1, y1)],
          [x1, y1, walkZ(x1, y1)], [x0, y0, walkZ(x0, y0)]]);
      }
      // Detectable warning follows the ramp slope instead of floating above it.
      const padHalf = Math.min(.62 * metresAlong, rampHalf);
      const padToe = edge + curbSide * .12 * metresAcross, padBack = edge + curbSide * .66 * metresAcross;
      const pad = [[center - padHalf, padToe], [center + padHalf, padToe], [center + padHalf, padBack], [center - padHalf, padBack]];
      quad(data.tactilePads, pad.map(([along, across]) => {
        const [x, y] = point(along, across);
        const t = Math.abs(across - edge) / depth;
        const [tx, ty] = point(along, edge); const [ux, uy] = point(along, back);
        return [x, y, roadZ(tx, ty) * (1 - t) + walkZ(ux, uy) * t + 0.006];
      }));
    }
  }
  const cycleCuts: JunctionRect[] = [];
  const crossingColor = new THREE.Color('#598e80');
  const scale = Math.hypot(1, layout.shear ?? 0);
  layout.cycleBands?.forEach((bands, axis) => {
    const half = axis === 0 ? rowB : rowA, cross = axis === 0 ? b : a;
    const metresAlong = axis === 0 ? 1 : 1 / scale;
    const metresAcross = axis === 0 ? 1 : scale;
    for (const band of bands) {
      const crosses = axis === 0 ? sidesB.includes(band.low + band.high < 0 ? -1 : 1) : sidesB.length === 2;
      const start = axis === 1 && !sidesB.includes(-1) ? cross.high : -half - 4;
      const end = axis === 1 && !sidesB.includes(1) ? cross.low : half + 4;
      const transition = 1.5 * metresAlong;
      const steps = crosses ? [cross.low - transition, cross.low, cross.high, cross.high + transition] : [];
      const stations = [start, ...steps.filter(station => station > start && station < end), end];
      const trackColor = new THREE.Color(band.color ?? '#985b43');
      const bikePoint = (station: number, offset: number, lift = .008) => {
        const [x, y] = axis === 0 ? [station, offset] : [offset, station];
        const inConflict = crosses && station >= cross.low && station <= cross.high;
        return [x, y, (inConflict ? roadZ(x, y) : walkZ(x, y)) + lift];
      };
      for (let i = 0; i < stations.length - 1; i++) {
        const from = stations[i], to = stations[i+1], mid = (from + to) / 2;
        const color = crosses && mid > cross.low && mid < cross.high ? crossingColor : trackColor;
        quad(data.cycleCrossings, [bikePoint(from, band.low), bikePoint(to, band.low),
          bikePoint(to, band.high), bikePoint(from, band.high)]);
        for (let vertex = 0; vertex < 6; vertex++) cycleColors.push(color.r, color.g, color.b);
      }
      if (crosses) {
        const interval = Math.max(.9 * metresAlong, (cross.high - cross.low) / 48);
        for (let from = cross.low + .18 * metresAlong; from < cross.high - .18 * metresAlong; from += interval) {
          const to = Math.min(from + .45 * metresAlong, cross.high - .18 * metresAlong);
          const width = .12 * metresAcross;
          for (const low of [band.low, band.high - width]) {
            quad(data.cycleMarkings, [bikePoint(from, low, .014), bikePoint(to, low, .014),
              bikePoint(to, low + width, .014), bikePoint(from, low + width, .014)]);
          }
        }
      }
      cycleCuts.push(axis===0?{minX:-half-4,maxX:half+4,minY:band.low,maxY:band.high}:
        {minX:band.low,maxX:band.high,minY:start,maxY:end});
    }
  });
  const make = (values: number[]) => {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(values, 3));
    const uv: number[] = []; const frame = layout.uvFrame ?? { bearing: 0, u: 0, v: 0 };
    for (let i = 0; i < values.length; i += 3) uv.push(values[i] * Math.cos(frame.bearing) + values[i + 1] * Math.sin(frame.bearing) + frame.u,
      -values[i] * Math.sin(frame.bearing) + values[i + 1] * Math.cos(frame.bearing) + frame.v);
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geometry.computeVertexNormals(); geometry.computeBoundingSphere(); return geometry;
  };
  const result = Object.fromEntries(Object.entries(data).map(([key, values]) => [key, make(values)])) as Record<keyof typeof data, THREE.BufferGeometry>;
  result.cycleCrossings.setAttribute('color', new THREE.Float32BufferAttribute(cycleColors, 3));
  for (const key of ['sidewalks', 'curbs', 'promenadePaving'] as const) {
    const source = result[key];
    result[key] = clipStreetGeometryOutsideJunction(source, { ...layout, bounds: cycleCuts }, 0, 0, openings);
    source.dispose();
  }
  return result;
}

export function streetJunctionContainsPoint(layout: StreetJunctionLayout, x: number, y: number, padding = 0): boolean {
  const localY = -x * Math.sin(layout.bearing) + y * Math.cos(layout.bearing);
  const localX = x * Math.cos(layout.bearing) + y * Math.sin(layout.bearing) - (layout.shear ?? 0) * localY;
  return layout.bounds.some(rect => localX >= rect.minX - padding && localX <= rect.maxX + padding
    && localY >= rect.minY - padding && localY <= rect.maxY + padding) || Boolean(layout.crossingClearance?.some(ring => {
    let positive = false, negative = false;
    for (const [index, [x, y]] of ring.entries()) {
      const [nextX, nextY] = ring[(index + 1) % ring.length];
      const dx = nextX - x, dy = nextY - y;
      const cross = dx * (localY - y) - dy * (localX - x);
      const margin = padding * Math.hypot(dx, dy);
      positive ||= cross > margin;
      negative ||= cross < -margin;
      if (positive && negative) return false;
    }
    return true;
  }));
}

/** Complete occupied module rectangle against the actual sheared patch. */
export function streetJunctionOverlapsFootprint(layout: StreetJunctionLayout, points: Array<{x:number;y:number}>, centerX=0, centerY=0): boolean {
  const ring = points.map(point => {
    const x=point.x-centerX,y=point.y-centerY;
    const v=-x*Math.sin(layout.bearing)+y*Math.cos(layout.bearing);
    return [x*Math.cos(layout.bearing)+y*Math.sin(layout.bearing)-(layout.shear??0)*v,v] as [number,number];
  });
  return layout.bounds.some(r => polygonClipping.intersection([ring],[[[r.minX,r.minY],[r.maxX,r.minY],[r.maxX,r.maxY],[r.minX,r.maxY]]]).length>0)
    || Boolean(layout.crossingClearance?.some(clearance => polygonClipping.intersection([ring], [clearance]).length > 0));
}

type Vertex = Record<string, number[]>;
/** Exact triangle clipping, including vertical curb faces. Interpolates all
 * attributes and leaves its source unmodified. Unlike station deletion this
 * cannot erase a long adjacent street or leave a band through the junction. */
export function clipStreetGeometryOutsideJunction(
  source: THREE.BufferGeometry, layout: StreetJunctionLayout, centerX = 0, centerY = 0,
  cutouts: XY[][] = [],
): THREE.BufferGeometry {
  const names = Object.keys(source.attributes);
  const cos = Math.cos(layout.bearing); const sin = Math.sin(layout.bearing);
  const coordinate = (vertex: Vertex, axis: number) => {
    const x = vertex.position[0] - centerX; const y = vertex.position[1] - centerY;
    const v = -x * sin + y * cos;
    return axis === 0 ? x * cos + y * sin - (layout.shear ?? 0) * v : v;
  };
  const clip = (polygon: Vertex[], distance: (vertex: Vertex) => number, sign: number): Vertex[] => {
    const output: Vertex[] = [];
    for (let i = 0; i < polygon.length; i += 1) {
      const a = polygon[i]; const b = polygon[(i + 1) % polygon.length];
      const da = distance(a) * sign; const db = distance(b) * sign;
      if (da >= 0) output.push(a);
      if ((da >= 0) !== (db >= 0)) {
        const t = da / (da - db);
        output.push(Object.fromEntries(names.map((name) => [name, a[name].map((v, k) => v + (b[name][k] - v) * t)])));
      }
    }
    return output;
  };
  const index = source.getIndex(); const count = index?.count ?? source.getAttribute('position').count;
  let polygons: Vertex[][] = [];
  for (let i = 0; i < count; i += 3) polygons.push([0, 1, 2].map((offset) => {
    const vertexIndex = index ? index.getX(i + offset) : i + offset;
    return Object.fromEntries(names.map((name) => {
      const attribute = source.getAttribute(name);
      return [name, Array.from({ length: attribute.itemSize }, (_, k) => attribute.getComponent(vertexIndex, k))];
    }));
  }));
  const cuts = layout.bounds.map(rect => [
    (vertex: Vertex) => coordinate(vertex, 0) - rect.minX,
    (vertex: Vertex) => rect.maxX - coordinate(vertex, 0),
    (vertex: Vertex) => coordinate(vertex, 1) - rect.minY,
    (vertex: Vertex) => rect.maxY - coordinate(vertex, 1),
  ]);
  for (const ring of cutouts) {
    const twiceArea = ring.reduce((area, [x, y], index) => {
      const [nextX, nextY] = ring[(index + 1) % ring.length];
      return area + x * nextY - y * nextX;
    }, 0);
    if (Math.abs(twiceArea) < 1e-8) continue;
    const orientation = Math.sign(twiceArea);
    cuts.push(ring.map(([x, y], index) => {
      const [nextX, nextY] = ring[(index + 1) % ring.length];
      return (vertex: Vertex) => orientation * ((nextX - x) * (coordinate(vertex, 1) - y)
        - (nextY - y) * (coordinate(vertex, 0) - x));
    }));
  }
  for (const cut of cuts) {
    const outside: Vertex[][] = [];
    for (const polygon of polygons) {
      let remainder = polygon;
      for (const distance of cut) {
        const piece = clip(remainder, distance, -1);
        if (piece.length >= 3) outside.push(piece);
        remainder = clip(remainder, distance, 1);
        if (remainder.length < 3) break;
      }
    }
    polygons = outside;
  }
  const output: Record<string, number[]> = Object.fromEntries(names.map((name) => [name, []]));
  for (const polygon of polygons) for (let i = 1; i < polygon.length - 1; i += 1) {
    for (const vertex of [polygon[0], polygon[i], polygon[i + 1]]) for (const name of names) output[name].push(...vertex[name]);
  }
  const result = new THREE.BufferGeometry();
  for (const name of names) result.setAttribute(name, new THREE.Float32BufferAttribute(output[name], source.getAttribute(name).itemSize));
  result.computeBoundingSphere();
  return result;
}
