import { clipSegment, type StreetBounds } from '@/features/referenceLayers/streetNames';
import { zoningBounds, type Position } from '@/features/referenceLayers/zoningLabels';
import { parseTransportSnapshot, TRANSPORT_ASSETS, type TransportFeature, type TransportNetwork, type TransportSnapshot } from './transportVectors';

const LAT_METRES = 111320;

export function policyTransportBounds(points: number[][], paddingMetres = 2000): StreetBounds | null {
  const bounds = zoningBounds(points);
  if (!bounds) return null;
  const [west, south, east, north] = bounds;
  const lngPadding = paddingMetres / (LAT_METRES * Math.cos((south + north) * Math.PI / 360));
  const latPadding = paddingMetres / LAT_METRES;
  return [west - lngPadding, south - latPadding, east + lngPadding, north + latPadding];
}

function simplifyPath(path: Position[], lonMetres: number): Position[] {
  const keep = new Set([0, path.length - 1]);
  const pending: [number, number][] = [[0, path.length - 1]];
  while (pending.length) {
    const [first, last] = pending.pop()!;
    const a = path[first], b = path[last];
    const dx = (b[0] - a[0]) * lonMetres, dy = (b[1] - a[1]) * LAT_METRES;
    const lengthSquared = dx * dx + dy * dy;
    let farthest = -1, maxDistanceSquared = 4;
    for (let i = first + 1; i < last; i++) {
      const x = (path[i][0] - a[0]) * lonMetres, y = (path[i][1] - a[1]) * LAT_METRES;
      const t = lengthSquared ? Math.max(0, Math.min(1, (x * dx + y * dy) / lengthSquared)) : 0;
      const distanceSquared = (x - t * dx) ** 2 + (y - t * dy) ** 2;
      if (distanceSquared > maxDistanceSquared) {
        maxDistanceSquared = distanceSquared;
        farthest = i;
      }
    }
    if (farthest >= 0) {
      keep.add(farthest);
      pending.push([first, farthest], [farthest, last]);
    }
  }
  return path.filter((_, index) => keep.has(index));
}

export function clipPolicyTransport(snapshot: TransportSnapshot, bounds: StreetBounds): TransportSnapshot {
  const [west, south, east, north] = bounds;
  const inside = ([lng, lat]: number[]) => lng >= west && lng <= east && lat >= south && lat <= north;
  const lonMetres = LAT_METRES * Math.cos((south + north) * Math.PI / 360);
  const features: TransportFeature[] = [];
  for (const feature of snapshot.features) {
    const geometry = feature.geometry;
    if (geometry.type === 'Point') {
      if (inside(geometry.coordinates)) features.push(feature);
      continue;
    }
    const paths = geometry.type === 'LineString' ? [geometry.coordinates] : geometry.coordinates;
    const clipped: Position[][] = [];
    for (const path of paths) {
      let current: Position[] | undefined;
      for (let i = 1; i < path.length; i++) {
        const segment = clipSegment(path[i - 1] as Position, path[i] as Position, bounds);
        if (!segment) { current = undefined; continue; }
        if (!current) {
          current = [...segment];
          clipped.push(current);
        } else current.push(segment[1]);
        // An outside vertex can produce two disconnected clipped segments.
        if (!inside(path[i])) current = undefined;
      }
    }
    const simplified = clipped.map(path => simplifyPath(path, lonMetres));
    if (!simplified.length) continue;
    features.push({ ...feature, geometry: simplified.length === 1
      ? { type: 'LineString', coordinates: simplified[0] }
      : { type: 'MultiLineString', coordinates: simplified } });
  }
  return { ...snapshot, features, featureCount: features.length };
}

export type PolicyTransportRequest = { network: TransportNetwork; bounds: StreetBounds | null; routeId?: string };
type RouteOption = { id: string; properties: Pick<TransportFeature['properties'], 'routeNumber' | 'name'> };
export type PolicyTransportSnapshot = TransportSnapshot & { routeOptions?: RouteOption[] };
export type PolicyTransportResult = { snapshot: PolicyTransportSnapshot } | { error: string };

export async function fetchPolicyTransport(request: PolicyTransportRequest, signal?: AbortSignal): Promise<PolicyTransportSnapshot> {
  const version = request.network.startsWith('service-') ? '?v=2026-12-09' : '';
  const response = await fetch(`${TRANSPORT_ASSETS}/${request.network}.geojson${version}`, { signal });
  if (!response.ok) throw new Error('Transport map unavailable');
  const snapshot = parseTransportSnapshot(await response.json(), request.network);
  if (snapshot.network !== 'service-routes') return request.bounds ? clipPolicyTransport(snapshot, request.bounds) : snapshot;
  // The picker covers the city. Only send the geometry needed for the active view across the worker boundary.
  const routeOptions = snapshot.features.map(({ id, properties: { routeNumber, name } }) => ({ id, properties: { routeNumber, name } }));
  if (request.routeId) {
    const features = snapshot.features.filter(feature => feature.id === request.routeId);
    return { ...snapshot, features, featureCount: features.length, routeOptions };
  }
  const overview = request.bounds ? clipPolicyTransport(snapshot, request.bounds) : snapshot;
  return { ...overview, routeOptions };
}
