import { isFixedNativeScene } from '@/features/pickPlace/fixedNativeScene';
import { nativeStreetSources as sourcePilots } from './nativeStreetSources';
import { modularBridgePoses, modularBridgeRouteProblem } from './modularBridgeProgram';
import type { BridgeDeformation } from './sourceSpanBridgeProgram';
import { CANAL_ROUTE_POLICY } from './canalRoute';
import bounds from '@/data/nativeStreetModuleBounds.json';
import type { NativeStreetProgram } from './nativeStreetProgram';
import { BRT_VARIANT, brtRouteProblem, brtStreetLayout, type BrtStop } from './brtStreetProgram';
import { isSpecialistStreet, specialistFixtures, specialistRouteProblem } from './specialistStreetProgram';
import { TRAM_STOP_MODULE, TRAM_VARIANT, tramRouteProblem, tramFixtures } from './tramStreetProgram';
import { elevatedRailFixtures, elevatedRailStationProblem, hasElevatedStation, isElevatedRail } from './elevatedRailProgram';
import { nativeStreetMaxLength } from './streetRoutePolicy';
import type { SiteZone } from '@/types';
import { extractZoneCenterline } from '@/utils/roadGeometry';
import { validateStreetRecipeProperties } from './streetLegoContract';
import {
  PUBLIC_REALM_STREET_ROAD_SURFACE_LIFT_METERS,
  PUBLIC_REALM_STREET_SHARED_SURFACE_LIFT_METERS,
  PUBLIC_REALM_STREET_SIDEWALK_SURFACE_LIFT_METERS,
} from './publicRealmDepthPolicy';

// Source programme hashes continue to identify the original 80 m study.
// The independent authoring policy expands its executable route envelope.
const pilots = sourcePilots.map(p => p.id === 'amsterdam_gracht_v1'
  ? { ...p, program: { ...p.program!, ...CANAL_ROUTE_POLICY, straightOnly: false } }
  : p.program ? { ...p, program: { ...p.program, maxLengthM: nativeStreetMaxLength(p.id) } } : p);

export type NativeStreetPilot = typeof pilots[number] & {program?:NativeStreetProgram;programSha256?:string};
export interface StreetRouteStation { x: number; y: number; z?: number }
export interface NativeStreetPose {
  kind: string;
  url: string;
  sha256: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
  stationM: number;
  surfaceLiftM: number;
  /** Only an explicitly authored modular bridge bay may vary along its route. */
  longitudinalScale?: number;
  bridgeDeformation?: BridgeDeformation;
  bridgeVariantId?: string;
  wellWidthM?: number;
  wellDepthM?: number;
}

export function nativeStreetPilot(variantId: string): NativeStreetPilot | undefined {
  return pilots.find(pilot => pilot.id === variantId);
}

/** Validate the same local route that geometry and rigid modules consume. */
export function nativeStreetLocalRouteProblem(pilot: NativeStreetPilot, route: StreetRouteStation[], stops: BrtStop[] = []): string | null {
  const program = pilot.program;
  if (program && ['modular-bridge-v1','source-span-bridge-v1'].includes(program.adapter) && program.bridge)
    return modularBridgeRouteProblem({ ...program, bridge: program.bridge }, route, true);
  const length = route.slice(1).reduce((sum, p, i) => sum + Math.hypot(p.x - route[i].x, p.y - route[i].y), 0);
  if (!Number.isFinite(length) || length > nativeStreetMaxLength(pilot.id) + .01)
    return `${pilot.title} supports routes up to ${nativeStreetMaxLength(pilot.id)} m long.`;
  if (!program) return null;
  if (pilot.id === BRT_VARIANT) return brtRouteProblem(route, stops);
  if (pilot.id === TRAM_VARIANT) return tramRouteProblem(route, stops);
  if (isSpecialistStreet(pilot.id)) {
    return specialistRouteProblem(pilot.id, route)
      ?? (hasElevatedStation(pilot.id) ? elevatedRailStationProblem(length, stops) : null);
  }
  return !Number.isFinite(length) || length < program.minLengthM - .01 || length > program.maxLengthM + .01
    ? `${pilot.title} needs a route ${program.minLengthM}–${program.maxLengthM} m long so its complete garden and access program fits.` : null;
}

/** Available before the first route point so students can resolve ground first. */
export function nativeStreetPreparationProblem(zone:Pick<SiteZone,'properties'>,boundary?:SiteZone|null):string|null {
  if(isFixedNativeScene(zone.properties))return null;
  const pilot=nativeStreetPilot(String(zone.properties?.road_selected_variant_id)),program=pilot?.program;
  if(!program)return null;
  if(program.preparedLevelOnly && (!boundary || boundary.properties?.terrain_strategy==='landscape'
    || boundary.properties?.community_3d_mask_existing_tiles!==true))return boundary
      ? 'This street needs a prepared level site for its detailed 3D preview. Open Review ground to prepare the site, or choose another street. Your drawn points are kept.'
      : 'This street needs a prepared level site for its detailed 3D preview. Create a site boundary, then use Review ground to prepare it.';
  return null;
}

export function nativeStreetRouteProblem(zone:Pick<SiteZone,'coordinates'|'properties'>,boundary?:SiteZone|null):string|null {
  if(isFixedNativeScene(zone.properties))return null;
  const pilot=nativeStreetPilot(String(zone.properties?.road_selected_variant_id)),program=pilot?.program;
  if(!program)return null;
  const preparation=nativeStreetPreparationProblem(zone,boundary);
  if(preparation)return preparation;
  const points=extractZoneCenterline(zone),scale=111320*Math.cos((points[0]?.[1]??0)*Math.PI/180);
  if (['modular-bridge-v1','source-span-bridge-v1'].includes(program.adapter) && points.length !== 2)
    return 'Draw a start and end point for this straight bridge.';
  return nativeStreetLocalRouteProblem(pilot, points.map(p => ({
    x: (p[0] - points[0][0]) * scale, y: (p[1] - points[0][1]) * 111320,
  })), zone.properties?.road_native_stops ?? []);
}

/** Saved production zones require the same module locks as the server compiler.
 * Section cards may request a draft profile before there is a saved recipe. */
export function nativeStreetPilotForZone(zone: Pick<SiteZone, 'zone_type' | 'properties'>, preview = false): NativeStreetPilot | undefined {
  if (zone.zone_type !== 'road') return undefined;
  if (isFixedNativeScene(zone.properties)) return undefined;
  const selected = pilots.find(pilot => pilot.id === zone.properties?.road_selected_variant_id);
  if (selected) {
    if (zone.properties?.road_archetype_id !== selected.sourceArchetypeId || zone.properties?.width !== selected.widthM) return undefined;
    if (preview && !zone.properties?.public_realm_lego) return selected;
    return validateStreetRecipeProperties(zone.properties).valid ? selected : undefined;
  }
  // Preserve isolated historical candidate review pages; never execute this
  // marker in a production build or use it as proof of capture readiness.
  if (!import.meta.env.DEV) return undefined;
  const id = zone.properties?.native_street_pilot_id;
  const pilot = typeof id === 'string' ? nativeStreetPilot(id) : undefined;
  return pilot && zone.properties?.width === pilot.widthM
    && zone.properties?.road_archetype_id === pilot.sourceArchetypeId ? pilot : undefined;
}

interface RouteSegment {
  from: StreetRouteStation;
  to: StreetRouteStation;
  startM: number;
  lengthM: number;
  angle: number;
}

/** Metric, rigid component placement on a student route. Preview assemblies are
 * never transformed; only their independent modules repeat along the centreline.
 * A junction owns its footprint, so furniture and trees yield around a node. */
export function placeNativeStreetModules(
  pilot: NativeStreetPilot,
  route: StreetRouteStation[],
  junctions: Array<{ x: number; y: number; clearanceM: number;
    overlapsFootprint?: (points: Array<{x:number;y:number}>) => boolean }> = [],
  stops:BrtStop[] = [],
): NativeStreetPose[] {
  if (pilot.program && ['modular-bridge-v1','source-span-bridge-v1'].includes(pilot.program.adapter) && pilot.program.bridge)
    return modularBridgePoses({ ...pilot, program: { ...pilot.program, bridge: pilot.program.bridge } }, route);
  const segments: RouteSegment[] = [];
  for (let index = 1; index < route.length; index++) {
    const from = route[index - 1], to = route[index];
    const lengthM = Math.hypot(to.x - from.x, to.y - from.y);
    if (!Number.isFinite(lengthM) || lengthM < 1e-5) continue;
    const previous = segments[segments.length - 1];
    segments.push({ from, to, startM: (previous?.startM ?? 0) + (previous?.lengthM ?? 0),
      lengthM, angle: Math.atan2(to.y - from.y, to.x - from.x) });
  }
  const last = segments[segments.length - 1];
  const totalM = last ? last.startM + last.lengthM : 0;
  if (totalM < 6) return [];
  const bendClearances = segments.slice(1).flatMap((segment, index) => {
    const previous = segments[index];
    const angle = Math.atan2(Math.sin(segment.angle - previous.angle), Math.cos(segment.angle - previous.angle));
    return Math.abs(angle) > Math.PI / 12
      ? [{ x: segment.from.x, y: segment.from.y, clearanceM: pilot.widthM / 2 + 4 }]
      : [];
  });
  const clearances: typeof junctions = [...junctions, ...bendClearances];
  const isBrt = pilot.id===BRT_VARIANT;
  const isTram = pilot.id===TRAM_VARIANT;
  const specialist = isSpecialistStreet(pilot.id);
  const source = isElevatedRail(pilot.id) ? elevatedRailFixtures(pilot.placements,totalM,hasElevatedStation(pilot.id)?stops:[]).map(p=>({...p,y:p.y-totalM/2}))
    : isTram ? tramFixtures(pilot.placements,pilot.fixtureLengthM,totalM,stops) : specialist ? specialistFixtures(pilot.id,totalM,route).map(p=>({...p,y:p.y-totalM/2}))
    : isBrt ? brtStreetLayout(totalM,stops).fixtures.map(p=>({...p,y:p.y-totalM/2})) : pilot.placements;
  const modules:Record<string,{url:string;sha256:string}|undefined>=pilot.modules;
  const centers = specialist || isBrt || isTram || totalM <= pilot.fixtureLengthM
    ? [totalM / 2]
    : Array.from({ length: Math.ceil(totalM / pilot.fixtureLengthM) }, (_, index) =>
      pilot.fixtureLengthM / 2 + index * pilot.fixtureLengthM);
  // Every authored repetition is required. Rendering batches identical meshes;
  // performance must never change the inventory by skipping furnishing cycles.
  const placed: NativeStreetPose[] = [];
  for (let cycle = 0; cycle < centers.length; cycle += 1) for (const item of source) {
    const centerM = centers[cycle];
    const stationM = centerM + item.y;
    const module = modules[item.kind];
    if (!module) throw new Error('A required native street component has no asset binding.');
    // Co-located source objects (notably tree + well) share one clearance
    // envelope so clipping cannot strand a tree without its supporting well.
    const group = source.filter(other => Math.abs(other.x-item.x)<1e-5 && Math.abs(other.y-item.y)<1e-5);
    const corners = group.flatMap(other => {
      const asset = modules[other.kind];
      if (!asset) throw new Error('A required native street component has no asset binding.');
      const envelope = bounds[asset.sha256 as keyof typeof bounds]?.plan;
      if (!envelope) throw new Error('The street component has no verified occupied bounds.');
      const c = Math.cos(other.yaw), s = Math.sin(other.yaw);
      return [envelope[0][0],envelope[1][0]].flatMap(x => [envelope[0][1],envelope[1][1]].map(y =>
        ({x:(x*c-y*s)*other.scale,y:(x*s+y*c)*other.scale})));
    });
    if (corners.some(corner => stationM+corner.y < -1e-5 || stationM+corner.y > totalM+1e-5)) continue;
    const anchorM = 'anchorM' in item && typeof item.anchorM === 'number' ? item.anchorM : stationM;
    const segment = segments.find(segment => anchorM <= segment.startM + segment.lengthM + 1e-6)
      ?? last;
    const t = Math.max(0, Math.min(1, (anchorM - segment.startM) / segment.lengthM));
    const routeX = segment.from.x + (segment.to.x - segment.from.x) * t;
    const routeY = segment.from.y + (segment.to.y - segment.from.y) * t;
    const routeZ = (segment.from.z ?? 0) + ((segment.to.z ?? 0) - (segment.from.z ?? 0)) * t;
    const x = routeX + Math.sin(segment.angle) * item.x + Math.cos(segment.angle) * (stationM-anchorM);
    const y = routeY - Math.cos(segment.angle) * item.x + Math.sin(segment.angle) * (stationM-anchorM);
    // Circle against the complete rigid occupied rectangle, including crowns
    // and roof overhangs. A centre-only test can leave a canopy in a junction.
    const minX=Math.min(...corners.map(p=>p.x)), maxX=Math.max(...corners.map(p=>p.x));
    const minY=Math.min(...corners.map(p=>p.y)), maxY=Math.max(...corners.map(p=>p.y));
    const rotation=segment.angle-Math.PI/2, c=Math.cos(rotation), s=Math.sin(rotation);
    if (!specialist && clearances.some(node => {
      if (node.overlapsFootprint) return node.overlapsFootprint(
        [[minX,minY],[maxX,minY],[maxX,maxY],[minX,maxY]].map(([px,py])=>({x:x+px*c-py*s,y:y+px*s+py*c})));
      // Explicit tram stops defer to measured junction footprints above.
      if (item.kind === TRAM_STOP_MODULE) return false;
      if (item.kind === 'station_program' && bendClearances.includes(node)) return false;
      const dx=node.x-x,dy=node.y-y,nx=dx*c+dy*s,ny=-dx*s+dy*c;
      const distance=Math.hypot(nx-Math.max(minX,Math.min(maxX,nx)),ny-Math.max(minY,Math.min(maxY,ny)));
      return distance<Math.max(node.clearanceM,pilot.widthM/2+4);
    })) continue;
    const well = item.kind === 'tree_well_grate' ? pilot.treeWells.find(candidate =>
      Math.abs(candidate.x - item.x) < 1e-5 && Math.abs(candidate.y - item.y) < 1e-5) : undefined;
    const sourceBand = pilot.sections.find(band => Math.abs(item.x - band.x) <= band.width / 2 + 1e-5);
    const surfaceLiftM = pilot.program ? pilot.program.baseLiftM : pilot.id === 'student_market_street_v1'
      ? PUBLIC_REALM_STREET_SHARED_SURFACE_LIFT_METERS
      : sourceBand?.material === 'asphalt'
        ? PUBLIC_REALM_STREET_ROAD_SURFACE_LIFT_METERS
        : PUBLIC_REALM_STREET_SIDEWALK_SURFACE_LIFT_METERS;
    placed.push({ kind: item.kind, url: module.url, sha256: module.sha256, x, y, z: routeZ + item.z,
      yaw: segment.angle - Math.PI / 2 + item.yaw, scale: item.scale, stationM, surfaceLiftM,
      ...(well ? { wellWidthM: well.width, wellDepthM: well.depth } : {}) });
  }
  return placed;
}
