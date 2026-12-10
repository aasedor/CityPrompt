import clipping, { type Pair } from 'polygon-clipping';
import type { SiteZone, SiteZoneProperties } from '@/types';
import { extractZoneCenterline } from '@/utils/roadGeometry';
import { modularBridgeProgramFor } from '@/components/viewer/globe/modularBridgeProgram';
import { bridgeGroundApproachesForZone } from '@/components/viewer/globe/bridgeGroundApproaches';
import { isSurfacePath } from './surfacePath';
import { isSpecialistStreet } from '@/components/viewer/globe/specialistStreetProgram';
import { isFixedNativeScene } from './fixedNativeScene';

export function bridgeConnectorKind(properties?: SiteZoneProperties): 'road' | 'path' | null {
  if (!properties || isFixedNativeScene(properties) || isSpecialistStreet(properties.road_selected_variant_id)) return null;
  if (isSurfacePath({ zone_type: 'road', properties })) return 'path';
  return properties.road_archetype_id && properties.lane_count !== 0 ? 'road' : null;
}

/** The exact timber end headstock extends 5/3 m past its nominal module seam.
 * Ground paths can pass beneath the clear middle, never through those supports. */
export function modularBridgeConnectionProblem(bridge: Pick<SiteZone,'coordinates'|'properties'>, other: SiteZone): string | null {
  const program=modularBridgeProgramFor(bridge.properties?.road_selected_variant_id);
  if (!program) return null;
  try {
    const route=extractZoneCenterline(bridge),a=route[0],b=route[route.length-1];
    if (!a || !b) return 'Choose two valid bridge endpoints.';
    const sx=111320*Math.cos(a[1]*Math.PI/180);
    const local=(ring:number[][]):Pair[]=>ring.map(p=>[(p[0]-a[0])*sx,(p[1]-a[1])*111320]);
    const overlap=clipping.intersection([local(bridge.coordinates)],[local(other.coordinates)]);
    const area=(ring:Pair[])=>Math.abs(ring.reduce((sum,p,i)=>{
      const q=ring[(i+1)%ring.length];return sum+p[0]*q[1]-q[0]*p[1];
    },0))/2;
    if (overlap.reduce((sum,polygon)=>sum+area(polygon[0])-polygon.slice(1).reduce((holes,ring)=>holes+area(ring),0),0)<=1e-6) return null;
    const approaches = bridgeGroundApproachesForZone(bridge);
    if (approaches) {
      const kind = bridgeConnectorKind(other.properties);
      if (kind) {
        const otherRoute = extractZoneCenterline(other);
        const last = otherRoute.length - 1;
        const routeEnds = [[otherRoute[0], otherRoute[1]], [otherRoute[last], otherRoute[last - 1]]];
        const width = Number(other.properties?.width);
        const overlapStations = overlap.flat(2).map(([x, y]) =>
          approaches.project([a[0] + x / sx, a[1] + y / 111320]).station);
        const touchesFoot = approaches.ends.some(({ direction, ports, footStation, landingStart }) => {
          if (overlapStations.some(station => direction * station < landingStart - .02)) return false;
          return ports.some(port => port.kind === kind && width > 0 && width <= port.width + .02 && routeEnds.some(([point, next]) => {
            if (!point || !next) return false;
            const endpoint = approaches.project(point), adjacent = approaches.project(next);
            const gap = Math.hypot(endpoint.station - footStation, endpoint.lateral - port.lateral);
            const outward = direction * (adjacent.station - endpoint.station);
            return gap <= .02 && outward > 0 && outward >= .97 * Math.hypot(outward, adjacent.lateral - endpoint.lateral);
          }));
        });
        if (touchesFoot) return null;
      }
      return 'Keep other routes clear of this bridge. Connect at a matching ground-level landing.';
    }
    if (program.adapter==='source-span-bridge-v1')
      return 'Keep other objects clear of this bridge structure. Routes may meet at its endpoints.';
    if (other.properties?.lane_count !== 0 || !isSurfacePath(other))
      return 'Keep other bridges and vehicle streets clear of this bridge. Connect at a ground-level endpoint.';
    const dx=(b[0]-a[0])*sx,dy=(b[1]-a[1])*111320,length=Math.hypot(dx,dy);
    const reserve=program.bridge.approachM+program.bridge.endM+5/3;
    const stations=overlap.flat(2).map(p=>(p[0]*dx+p[1]*dy)/length);
    if (stations.some(station=>station<reserve-.01 || station>length-reserve+.01))
      return 'Keep pathways clear of the bridge stairs and end supports. Cross beneath the clear middle span.';
    return null;
  } catch { return 'Check the bridge endpoints and keep its stairs and supports clear.'; }
}
