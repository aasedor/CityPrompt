import type { SiteZoneProperties } from '@/types';
import { BRIDGE_ROAD_CLASSES, bridgeRampStations, bridgeRoadClass } from './bridgeApproachRules';
import { PUBLIC_REALM_GROUND_SURFACE_LIFT_METERS, PUBLIC_REALM_STREET_ROAD_SURFACE_LIFT_METERS } from './publicRealmDepthPolicy';

// Measured against the flat top triangles of the six released source modules.
// Steel: the deck sidewalk runs outside the Pratt truss at 6.8–9.3 m.
// Stone: the raised paving stops before the end of each compact quay. Carry
// the sidewalk across those asphalt aprons to meet its exact source seam.
const sections = {
  steel_truss_road_bridge_route_v1: { roadHalf: 6.2, walkInner: 6.8, walkOuter: 9.3, apron: [0, 0], lanes: 2 },
  stone_arch_road_bridge_route_v1: { roadHalf: 6, walkInner: 6, walkOuter: 8.4, apron: [5, 3.79], lanes: 4 },
} as const;
export const roadBridgeSection = (variant: unknown) => Object.prototype.hasOwnProperty.call(sections, String(variant))
  ? sections[variant as keyof typeof sections] : undefined;

export function proposedRoadDeckHeight(properties: SiteZoneProperties | undefined, sourceDeckM: number) {
  const deck = properties?.bridge_deck_height_m;
  return properties?.bridge_ground_approaches === true && roadBridgeSection(properties.road_selected_variant_id)
    && typeof deck === 'number' && Number.isFinite(deck) && deck >= PUBLIC_REALM_STREET_ROAD_SURFACE_LIFT_METERS && deck <= sourceDeckM
    ? deck : sourceDeckM;
}

export type BridgePoint = [lateral: number, station: number, height: number];
export type ApproachBand = {
  corners: BridgePoint[]; material: 'road' | 'walk' | 'edge' | 'yellow' | 'white';
  retain?: boolean; walkable: boolean;
};
export type BridgePort = { lateral: number; width: number; kind: 'road' | 'path' };

/** Stored values are proposed offsets from the design plane. The existing
 * terrace editor supports offsets up to 20 m. Never persist a globe pick. */
export function roadBridgeBankOffsets(properties: SiteZoneProperties): [number, number] {
  const raw = properties.bridge_bank_offsets_m;
  return Array.isArray(raw) && raw.length === 2 && raw.every(n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 20)
    ? [raw[0], raw[1]] : [0, 0];
}

export function roadBridgeEnd(properties: SiteZoneProperties, sourceDeck: number, station: number, direction: -1 | 1) {
  const section = roadBridgeSection(properties.road_selected_variant_id);
  if (!section) return null;
  const deck = proposedRoadDeckHeight(properties, sourceDeck);
  const endIndex = direction < 0 ? 0 : 1;
  const bankM = roadBridgeBankOffsets(properties)[endIndex];
  const grade = BRIDGE_ROAD_CLASSES[bridgeRoadClass(properties.bridge_approach_road_class)].maxGrade;
  const roadFoot = bankM + PUBLIC_REALM_STREET_ROAD_SURFACE_LIFT_METERS;
  const walkFoot = bankM + PUBLIC_REALM_GROUND_SURFACE_LIFT_METERS;
  const walkDeck = deck + .15;
  const walk = bridgeRampStations(walkDeck, walkFoot, grade);
  const walkRun = walk[walk.length - 1].distanceM;
  // Provide the longer of the two required runs, including the intermediate
  // walking landings. The carriageway has one continuous grade.
  const run = Math.max(walkRun, Math.abs(deck - roadFoot) / grade);
  const landingLength = 1.5;
  const lengthM = run + landingLength;
  const rampAt = (d: number) => station + direction * d;
  const roadStations = [{ distanceM: 0, heightM: deck }];
  if (run > 0) roadStations.push({ distanceM: run, heightM: roadFoot });
  roadStations.push({ distanceM: lengthM, heightM: roadFoot });
  const walkStations = walk.map(p => ({ ...p }));
  if (run > walkRun) walkStations.push({ distanceM: run, heightM: walkFoot });
  walkStations.push({ distanceM: lengthM, heightM: walkFoot });
  if (section.apron[endIndex]) walkStations.unshift({ distanceM: -section.apron[endIndex], heightM: walkDeck });
  const band = (lo: number, hi: number, points: typeof walk, material: ApproachBand['material'],
    walkable: boolean, retain = false, lift = 0): ApproachBand => ({
    corners: points.flatMap(({distanceM, heightM}): BridgePoint[] => [
      [lo, rampAt(distanceM), heightM + lift], [hi, rampAt(distanceM), heightM + lift],
    ]), material, retain, walkable,
  });
  const road = band(-section.roadHalf, section.roadHalf, roadStations, 'road', true, true);
  const bands: ApproachBand[] = [road];
  const ports: BridgePort[] = [{ lateral: 0, width: section.walkOuter * 2, kind: 'road' }];
  for (const sign of [-1, 1]) {
    const edges = [sign * section.walkInner, sign * section.walkOuter].sort((a, b) => a - b);
    bands.push(band(edges[0], edges[1], walkStations, 'walk', true, true));
    ports.push({ lateral: (edges[0] + edges[1]) / 2, width: edges[1] - edges[0], kind: 'path' });
    if (section.walkInner > section.roadHalf) {
      const edge = [sign * section.roadHalf, sign * section.walkInner].sort((a, b) => a - b);
      bands.push(band(edge[0], edge[1], roadStations, 'edge', false));
    }
  }
  // Continue the visible source lane markings along each approach. The stone
  // source's four lanes have a centreline and broken interior lane dividers.
  const mark = (x: number, material: 'white' | 'yellow') =>
    bands.push(band(x - .055, x + .055, roadStations, material, false, false, .006));
  if (section.lanes === 2) {
    mark(-.1, 'yellow'); mark(.1, 'yellow');
    mark(-5.6, 'white'); mark(5.6, 'white');
  } else {
    mark(0, 'white');
    for (const x of [-3, 3]) {
      for (let d = 0; d < run; d += 8) {
        const stop = Math.min(d + 3, run);
        const points = [d, stop].map(distanceM => ({ distanceM, heightM: deck + (roadFoot - deck) * distanceM / run }));
        bands.push(band(x - .055, x + .055, points, 'white', false, false, .006));
      }
    }
  }
  return { bands, corners: road.corners, ports, bankM, lengthM, width: section.walkOuter * 2,
    footStation: rampAt(lengthM), landingStart: direction * rampAt(run) };
}
