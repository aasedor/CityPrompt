import type { SiteZone, SiteZoneProperties } from '@/types';
import { collapseStraightStreetStations, extractZoneCenterline } from '@/utils/roadGeometry';
import { METERS_PER_DEG_LAT, metersPerDegLon } from '@/components/viewer/mapEngine/geoUtils';
import { isFixedSectionStreet, streetSectionWidth } from './streetPlacement';
import { CANAL_VARIANT, BRIDGE_VARIANT } from '@/components/viewer/globe/specialistStreetProgram';
import { isElevatedRail } from '@/components/viewer/globe/elevatedRailProgram';
import { MIN_STREET_JUNCTION_SINE } from '@/components/viewer/globe/streetJunctionPolicy';
import { bridgeGroundApproachesForZone } from '@/components/viewer/globe/bridgeGroundApproaches';
import { bridgeConnectorKind } from './modularBridgeConnections';

/** Snap an endpoint to a through street at an oblique or perpendicular angle.
 * Keep the adjacent point fixed and reserve enough straight approach for both
 * complete street sections; a near-end connection slides gently inward.
 * Only catalogue streets participate; reference layers never become proposals. */
export function snapStreetEndpoint(line: number[][], index: number, zones: SiteZone[], ownerId?: string, incomingWidth = 16, incoming?: SiteZoneProperties): number[][] {
  if (line.length < 2 || (index !== 0 && index !== line.length - 1)
    || line.some(p => p.length < 2 || !p.slice(0, 2).every(Number.isFinite))) return line;
  const point = line[index], adjacent = line[index === 0 ? 1 : index - 1];
  const lonM = metersPerDegLon(adjacent[1]);
  const local = (p: number[]) => [(p[0] - adjacent[0]) * lonM, (p[1] - adjacent[1]) * METERS_PER_DEG_LAT];
  const [px, py] = local(point), approachLength = Math.hypot(px, py);
  if (approachLength < 1) return line;
  let best: { point: number[]; distance: number } | undefined;
  for (const street of [...zones].sort((a, b) => a.id.localeCompare(b.id))) {
    if (street.id === ownerId || !isFixedSectionStreet(street) || street.properties?._imported_from) continue;
    const approach = bridgeGroundApproachesForZone(street);
    if (approach) {
      const kind = bridgeConnectorKind(incoming);
      for (const { direction, footStation, ports } of approach.ends) for (const port of ports) {
        if (kind !== port.kind || incomingWidth > port.width + .02) continue;
        const foot = approach.toCoordinate(port.lateral, footStation);
        const [x, y] = local(foot);
        const outward = -direction * (x * approach.axis.east + y * approach.axis.north);
        const distance = Math.hypot(x - px, y - py);
        if (outward < 1 || outward < .97 * Math.hypot(x, y)
          || distance > 4 || (best && distance >= best.distance)) continue;
        best = { point: foot, distance };
      }
      continue;
    }
    const target = collapseStraightStreetStations(extractZoneCenterline(street));
    const variant=street.properties?.road_selected_variant_id;
    if(isElevatedRail(variant))continue;
    if(variant===CANAL_VARIANT || variant===BRIDGE_VARIANT){
      if(target.length<2 || (variant===BRIDGE_VARIANT && target.length!==2))continue;
      for(let segment=0;segment<target.length-1;segment++){
        const [ax,ay]=local(target[segment]),[bx,by]=local(target[segment+1]);
        const dx=bx-ax,dy=by-ay,length=Math.hypot(dx,dy);if(length<1)continue;
        let candidates:number[][]=[];
        if(variant===CANAL_VARIANT){
          const along=((px-ax)*dx+(py-ay)*dy)/length;
          const cosine=Math.abs((px*dx+py*dy)/approachLength/length);
          if(cosine>Math.sin(12*Math.PI/180)||along<incomingWidth/2+4||along>length-incomingWidth/2-4)continue;
          const sign=Math.sign(-ax*dy+ay*dx)||1;
          // Snap to the dry OUTER bank, never to the water's centreline.
          candidates=[[ax+along*dx/length+sign*18*dy/length,ay+along*dy/length-sign*18*dx/length]];
        }else{
          if(Math.abs((px*dx+py*dy)/approachLength/length)<.97)continue;
          candidates=[[ax,ay],[bx,by]];
        }
        for(const [x,y] of candidates){
          const distance=Math.hypot(x-px,y-py);
          if(distance>4 || (best&&distance>=best.distance))continue;
          best={point:[adjacent[0]+x/lonM,adjacent[1]+y/METERS_PER_DEG_LAT],distance};
        }
      }
      continue;
    }
    for (let i = 0; i < target.length - 1; i++) {
      const [ax, ay] = local(target[i]), [bx, by] = local(target[i + 1]);
      const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
      const cosine = Math.abs((px * dx + py * dy) / approachLength / length);
      if (length < 1) continue;
      const hostWidth = streetSectionWidth(street);
      const rawT = ((px - ax) * dx + (py - ay) * dy) / (length * length);
      if (rawT < 0 || rawT > 1 || Math.hypot(ax + rawT * dx - px, ay + rawT * dy - py) > hostWidth / 2 + 1) continue;
      // Near-square gestures still straighten naturally. Oblique gestures
      // retain their intended bearing instead of inventing a perpendicular arm.
      const onAxis=Math.hypot(ax+rawT*dx-px,ay+rawT*dy-py)<.01;
      let station = (!onAxis && cosine <= Math.sin(12 * Math.PI / 180)
        ? -(ax * dx + ay * dy) / (length * length) : rawT) * length;
      let x = 0, y = 0, eligible = true;
      for (let pass = 0; pass < 8; pass++) {
        x = ax + station * dx / length; y = ay + station * dy / length;
        const cos = Math.abs((x * dx + y * dy) / Math.hypot(x, y) / length);
        const sin = Math.sqrt(1 - Math.min(1, cos * cos));
        if (sin < MIN_STREET_JUNCTION_SINE) { eligible = false; break; }
        const clearance = (incomingWidth / 2 + hostWidth / 2 * cos) / sin + 4 + .1;
        if (length < clearance * 2) { eligible = false; break; }
        const next = Math.max(clearance, Math.min(length - clearance, station));
        if (Math.abs(next - station) < .01) break;
        station = next;
      }
      if (!eligible) continue;
      x = ax + station * dx / length; y = ay + station * dy / length;
      const distance = Math.hypot(x - px, y - py);
      // The end may touch the near kerb, but don't pull a remote route in.
      if (distance > hostWidth / 2 + incomingWidth / 2 || Math.hypot(x, y) < hostWidth / 2 + 4
        || (x * px + y * py) <= 0 || (best && distance >= best.distance)) continue;
      best = { point: [adjacent[0] + x / lonM, adjacent[1] + y / METERS_PER_DEG_LAT], distance };
    }
  }
  return best ? line.map((p, i) => i === index ? best!.point : p) : line;
}

export function snapStreetEnds(line: number[][], zones: SiteZone[], ownerId?: string, incomingWidth = 16, incoming?: SiteZoneProperties): number[][] {
  const start = snapStreetEndpoint(line, 0, zones, ownerId, incomingWidth, incoming);
  return snapStreetEndpoint(start, line.length - 1, zones, ownerId, incomingWidth, incoming);
}
