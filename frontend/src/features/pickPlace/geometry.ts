import { isFixedNativeScene } from '@/features/pickPlace/fixedNativeScene';
import { bridgeLandingTerraces, bridgeStreetBankOffset, connectedBankTerrace, roadBridgeBankProblem } from '@/components/viewer/globe/bridgeBankTerraces';
import { parsePersistedCenterline } from '@/utils/roadGeometry';
import { hasFixedBuildingFootprint } from './buildingFootprintProgram';
import { envelopeFits, envelopesOverlap } from '@/components/viewer/globe/neighborhoodParkLayout';
import type { SiteZone } from '@/types';
import { computeCentroid, METERS_PER_DEG_LAT, metersPerDegLon } from '@/components/viewer/mapEngine/geoUtils';
import { assetForZone, type PlaceAsset } from './catalogue';
import { buildingPlacementEnvelope } from './buildingPlacementEdges';
import { streetPlacementFootprint } from '@/components/viewer/globe/streetSurfaceMask';
import { isSurfacePath } from './streetConnectionProblem';
import { groundSurfaceFor, groundSurfaceProblem } from '@/features/groundSurfaces/groundSurfaces';
import { siteBoundaryForFootprint } from '@/utils/siteBoundary';

export function rectangleAt(center: number[], width: number, depth: number, degrees = 0): number[][] {
  const yaw = degrees * Math.PI / 180, c = Math.cos(yaw), s = Math.sin(yaw);
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y]) => [
    center[0] + (x * width / 2 * c - y * depth / 2 * s) / metersPerDegLon(center[1]),
    center[1] + (x * width / 2 * s + y * depth / 2 * c) / METERS_PER_DEG_LAT,
  ]);
}
export function rectangleDimensions(coords: number[][]) {
  const center = computeCentroid(coords);
  const dx = (coords[1][0] - coords[0][0]) * metersPerDegLon(center[1]);
  const dy = (coords[1][1] - coords[0][1]) * METERS_PER_DEG_LAT;
  const depth = Math.hypot((coords[2][0]-coords[1][0]) * metersPerDegLon(center[1]),
    (coords[2][1]-coords[1][1]) * METERS_PER_DEG_LAT);
  return { center, width: Math.hypot(dx,dy), depth, degrees: Math.atan2(dy,dx)*180/Math.PI };
}

/** D9: move a footprint by metres east and north. Shape and rotation are unchanged. */
export function translateCoordinates(coords: number[][], eastM: number, northM: number): number[][] {
  const center = computeCentroid(coords);
  const dLng = eastM / metersPerDegLon(center[1]), dLat = northM / METERS_PER_DEG_LAT;
  return coords.map(point => [point[0] + dLng, point[1] + dLat, ...point.slice(2)]);
}

/** Keep the opposite corner fixed, preserve right angles and native-size limits. */
export function resizeRectangleCorner(coords: number[][], corner: number, pointer: number[], asset: PlaceAsset) {
  if (isFixedNativeScene(asset.properties) || hasFixedBuildingFootprint(asset)) return coords;
  const { degrees } = rectangleDimensions(coords);
  const fixed = coords[(corner+2)%4], yaw = degrees*Math.PI/180, c=Math.cos(yaw), s=Math.sin(yaw);
  const east=(pointer[0]-fixed[0])*metersPerDegLon(fixed[1]), north=(pointer[1]-fixed[1])*METERS_PER_DEG_LAT;
  const sx = corner===0 || corner===3 ? -1 : 1, sy=corner<2 ? -1 : 1;
  const width=Math.min(asset.maxWidth ?? asset.maxSize,Math.max(asset.minWidth,sx*(east*c+north*s)));
  const depth=Math.min(asset.maxDepth ?? asset.maxSize,Math.max(asset.minDepth,sy*(-east*s+north*c)));
  return rectangleAt([
    fixed[0]+(sx*width*c-sy*depth*s)/2/metersPerDegLon(fixed[1]),
    fixed[1]+(sx*width*s+sy*depth*c)/2/METERS_PER_DEG_LAT,
  ],width,depth,degrees);
}
export function placementProblem(
  coords: number[][], zones: SiteZone[], boundary?: SiteZone | null, ignoreId?: string,
  { allowStreetIntersections = false, properties }: { allowStreetIntersections?: boolean; properties?: SiteZone['properties'] } = {},
): string | null {
  try {
    if(coords.length<3 || coords.some(p=>!Number.isFinite(p[0]+p[1]))) return 'Choose a valid area.';
    boundary = siteBoundaryForFootprint(zones, coords, boundary ?? null);
    const origin=coords[0];
    const local=(ring:number[][])=>ring.map(p=>({x:(p[0]-origin[0])*metersPerDegLon(origin[1]),y:(p[1]-origin[1])*METERS_PER_DEG_LAT}));
    const ownProperties=properties ?? zones.find(z=>z.id===ignoreId)?.properties;
    const bankProblem = roadBridgeBankProblem(ownProperties, zones);
    if (bankProblem) return bankProblem;
    // A proposed bank can support the terminal landing. The match requires the
    // full landing width and rejects a terrace that would bury the uphill run.
    const landingBanks = bridgeLandingTerraces({ properties: ownProperties }, zones);
    const bankId = ownProperties?.bridge_bank_terrace_id;
    const supportedBank = typeof bankId === 'string' && bridgeStreetBankOffset({coordinates: coords, properties: ownProperties}, zones) !== null;
    const streetLine = typeof ownProperties?.road_archetype_id === 'string' && parsePersistedCenterline(ownProperties.plan_centerline);
    if ((bankId && !supportedBank) || (streetLine && connectedBankTerrace(streetLine, coords, zones) === null))
      return 'Keep the connecting street or pathway on the proposed terrace that supports the raised bridge landing.';
    const groundPath = isSurfacePath({zone_type:'road',properties:ownProperties});
    const footprint = local(buildingPlacementEnvelope({coordinates:coords,properties:ownProperties}));
    if (groundSurfaceFor({properties:ownProperties})) return groundSurfaceProblem(coords,boundary);
    const prepared = boundary?.properties?.community_3d_mask_existing_tiles === true
      && boundary.properties.terrain_strategy !== 'landscape';
    const groundLimitedAsset = !prepared && ownProperties?.pick_place_asset
      ? assetForZone({ properties: ownProperties }) : undefined;
    if (groundLimitedAsset?.preparedLevelOnly) {
      const objectType = groundLimitedAsset.zoneType === 'green_space' ? 'park' : 'building';
      const action = boundary ? 'Open Review ground to prepare it.'
        : 'Create a site boundary, then open Review ground to prepare it.';
      return `This ${objectType} needs a prepared level site. ${action}`;
    }
    // Saved plots must remain inside the site, matching the server's contract.
    if (boundary && !envelopeFits(local(coords),local(boundary.coordinates))) return isFixedNativeScene(ownProperties)
      ? 'This fixed-size model needs more clear space inside your site boundary. Move or rotate it, or choose a smaller model.'
      : 'Keep the whole plot and its surrounding space inside your site boundary. Move it inward or resize the plot.';
    for (const zone of zones) {
      if (zone.id===ignoreId || !['building','residential','green_space','parking','road'].includes(zone.zone_type)) continue;
      if ((supportedBank && zone.id === bankId) || landingBanks.includes(zone)) continue;
      // Simple paths are a ground finish, not an exclusive building/park plot.
      // Keep this symmetric so placing the path first does not reserve land.
      if (groundPath && ['building','residential','green_space'].includes(zone.zone_type)) continue;
      if (zone.zone_type === 'road' && !ownProperties?.road_archetype_id && isSurfacePath(zone)) continue;
      if (zone.zone_type === 'road' && allowStreetIntersections) continue;
      const other=zone.zone_type==='road' ? streetPlacementFootprint(zone) : buildingPlacementEnvelope(zone);
      if (envelopesOverlap(footprint,local(other))) {
        const label = zone.name?.trim() || assetForZone(zone)?.label
          || (zone.zone_type === 'road' ? 'a street' : zone.zone_type === 'green_space' ? 'another park' : zone.zone_type === 'parking' ? 'a parking area' : 'another building plot');
        if (zone.zone_type === 'road') return `This overlaps ${label}. Leave the street and sidewalks clear.`;
        return `This overlaps ${label}. Move it clear of the object and its reserved space.`;
      }
    }
    return null;
  } catch { return 'This area cannot be placed yet. Check the site outline.'; }
}
