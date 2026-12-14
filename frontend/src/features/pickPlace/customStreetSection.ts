import {sectionDetails, sectionOnly, groundBounds, validPlacement, type Placement, detailCentre, type PlacedDetail} from './sectionDetailCatalogue';
import type { SiteZoneProperties } from '@/types';

export const CUSTOM_STREET_ID = 'custom_street_section_v1';

export const sectionParts = {
  setback: { label: 'Setback', width: 0.3, surface: 'ground', color: '#918775' },
  sidewalk: { label: 'Sidewalk', width: 2, surface: 'concrete', color: '#b8b5ac' },
  boulevard: { label: 'Planted boulevard', width: 2, surface: 'grass', color: '#587545' },
  travel_lane: { label: 'Travel lane', width: 3, surface: 'asphalt', color: '#565a5d' },
  cycle_track: { label: 'Cycle track', width: 2, surface: 'green asphalt', color: '#4f8065' },
  parking: { label: 'Parking lane', width: 2.5, surface: 'asphalt', color: '#62666a' },
  buffer: { label: 'Separator', width: 1, surface: 'concrete', color: '#8d987a' },
  median: { label: 'Median', width: 2, surface: 'grass', color: '#71875b' },
  transit_lane: { label: 'Transit lane', width: 3.5, surface: 'asphalt', color: '#565a5d' },
  multi_use_pathway: { label: 'Shared path', width: 3, surface: 'asphalt', color: '#a8a69e' },
} as const;

export const finishes = {
  asphalt: {label: 'Asphalt', color: '#505456'},
  concrete: {label: 'Cast concrete', color: '#bcb9ae'},
  clay_pavers: {label: 'Clay brick pavers', color: '#b27258'},
  stone_pavers: {label: 'Stone pavers', color: '#96938a'},
} as const;
export type Finish = keyof typeof finishes;
export function isPaver(finish?: Finish) {
  return finish === 'clay_pavers' || finish === 'stone_pavers';
}
export function bandColor(b: Pick<SectionBand, 'type' | 'finish'>) {
  return b.finish ? finishes[b.finish].color : sectionParts[b.type].color;
}
export type Part = keyof typeof sectionParts;
export const fixtureSizes = {
  bench: { label: 'Bench', width: 0.65, height: 0.85, length: 1.8 },
  shelter: { label: 'Transit shelter', width: 1.5, height: 2.5, length: 3.6 },
  aspen: { label: 'Young trembling aspen', width: 0.45, height: 5, length: 0.45 },
  grass: { label: 'Blue grama', width: 0.3, height: 0.3, length: 0.3 },
  bearberry: { label: 'Common bearberry', width: 0.75, height: 0.15, length: 0.75 },
} as const;
export type Fixture = keyof typeof fixtureSizes;
export type Direction = 'forward' | 'reverse' | 'both';
export interface SectionBand {
  type: Part;
  finish?: Finish;
  width: number;
  direction?: Direction;
  raised?: boolean;
  turn?: boolean;
  figureId?: string;
  hideFigure?: boolean;
  details?: PlacedDetail[];
  fixture?: Fixture;
  fixturePlacement?: Placement;
  fixtureOffset?: number;
}
export interface SectionSnapshot {
  bands: SectionBand[];
  rightOfWay: number;
  name: string;
}
export interface BlockStation {
  at: number;
  bands: SectionBand[];
}
export interface SectionLock {
  kind: 'curb' | 'centreline' | 'property';
  metres: number;
}

export interface CustomSection extends SectionSnapshot {
  version: 1;
  existing?: SectionSnapshot;
  stations?: BlockStation[];
  locks?: SectionLock[];
}
export function directionAllowed(type: Part) {
  return ['travel_lane', 'transit_lane', 'cycle_track', 'multi_use_pathway'].includes(type);
}
export function bandLabel(b: SectionBand) {
  return [
    b.turn ? 'Turn lane' : sectionParts[b.type].label,
    b.figureId && sectionDetails.get(b.figureId)?.label,
    b.finish && finishes[b.finish].label,
    b.raised ? 'raised' : '',
    b.direction && { forward: 'forward', reverse: 'reverse', both: 'two-way' }[b.direction],
    b.fixture && fixtureSizes[b.fixture].label,
    ...(b.details ?? []).map(d=>sectionDetails.get(d.id)?.label),
  ]
    .filter(Boolean)
    .join(' · ');
}
export function fixtureOffset(b: SectionBand) {
  const space = b.fixture ? Math.max(0, (b.width - fixtureSizes[b.fixture].width) / 2) : 0;
  return Math.max(-space, Math.min(space, b.fixtureOffset ?? 0));
}
export function clearStrip(b: SectionBand) {
  const occupied = (b.details ?? []).filter(d=>!sectionOnly(d.id)).map(d => {
    const centre = detailCentre(d,b.width);
    const [left,right]=groundBounds(d.id);
    return [centre+left,centre+right];
  });
  const defaultPlant=b.type==='boulevard'?'aspen':b.type==='median'?'grass':b.type==='setback'?'bearberry':undefined;
  const figure=b.figureId ?? (b.type==='buffer' && !b.hideFigure ? 'detail-street-bollard' : undefined);
  if(figure && !sectionOnly(figure)){
    const [left,right]=groundBounds(figure);
    const centre=detailCentre({id:figure,position:.5},b.width);
    occupied.push([centre+left,centre+right]);
  } else if(!b.hideFigure && !b.figureId && defaultPlant){
    const base=fixtureSizes[defaultPlant].width;
    occupied.push([(b.width-base)/2,(b.width+base)/2]);
  }
  if (b.fixture) {
    const x=b.width/2+fixtureOffset(b), half=fixtureSizes[b.fixture].width/2;
    occupied.push([x-half,x+half]);
  }
  let end=0, widest=0, start=0;
  for(const [left,right] of occupied.sort((a,b)=>a[0]-b[0])) {
    if(left-end>widest) {
      widest=left-end;
      start=end;
    }
    end=Math.max(end,right);
  }
  return b.width-end>widest ? {start:end,width:b.width-end} : {start,width:widest};
}
export function clearWidth(b: SectionBand) {
  return clearStrip(b).width;
}
export function validBands(value: unknown): value is SectionBand[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= 40 &&
    value.every(
      (b) =>
        b &&
        partTypes.includes(b.type) &&
        (b.finish === undefined || (typeof b.finish === 'string' && Object.prototype.hasOwnProperty.call(finishes, b.finish))) &&
        Number.isFinite(b.width) &&
        b.width >= 0.1 &&
        b.width <= 100 &&
        (b.direction === undefined ||
          (directionAllowed(b.type) && ['forward', 'reverse', 'both'].includes(b.direction))) &&
        (b.turn === undefined || (b.type === 'travel_lane' && typeof b.turn === 'boolean')) &&
        (b.raised === undefined || typeof b.raised === 'boolean') &&
        (b.figureId === undefined || sectionDetails.has(b.figureId)) &&
        (b.hideFigure === undefined || (typeof b.hideFigure === 'boolean' && !(b.hideFigure && b.figureId))) &&
        (b.details === undefined || (Array.isArray(b.details) && b.details.length <= 12 &&
          b.details.every((d: PlacedDetail) => d && sectionDetails.has(d.id) && Number.isFinite(d.position) && d.position >= 0 && d.position <= 1 && validPlacement(d.placement)))) &&
        validPlacement(b.fixturePlacement) &&
        (b.fixture === undefined || Object.prototype.hasOwnProperty.call(fixtureSizes, b.fixture)) &&
        (b.fixtureOffset === undefined ||
          (Number.isFinite(b.fixtureOffset) && Math.abs(b.fixtureOffset) <= 120)),
    )
  );
}
export function respectsLocks(bands: SectionBand[], row: number, locks: SectionLock[]) {
  let x = 0;
  const boundaries = bands.map((b) => {
    x += b.width;
    return x;
  });
  return locks.every((l) =>
    l.kind === 'property'
      ? Math.abs(row - l.metres) < 0.005
      : (l.kind !== 'centreline' || Math.abs(row / 2 - l.metres) < 0.005) &&
        boundaries.some((v) => Math.abs(v - l.metres) < 0.005),
  );
}
export function validDesign(s: CustomSection, draft = false) {
  const full = (b: unknown, w: number) => validBands(b) && sectionWidth(b) === w;
  const editable = (b: unknown, w: number) =>
    draft ? Array.isArray(b) && (b.length === 0 || validBands(b)) : full(b, w);
  const locks = s.locks ?? [];
  return (
    s.version === 1 &&
    typeof s.name === 'string' &&
    !!s.name.trim() &&
    s.name.length <= 80 &&
    Number.isFinite(s.rightOfWay) &&
    s.rightOfWay >= 0.1 &&
    s.rightOfWay <= 120 &&
    editable(s.bands, s.rightOfWay) &&
    Array.isArray(locks) &&
    locks.length <= 42 &&
    locks.every(
      (l) => l && ['curb', 'centreline', 'property'].includes(l.kind) && Number.isFinite(l.metres),
    ) &&
    respectsLocks(s.bands, s.rightOfWay, locks) &&
    (!s.existing ||
      (typeof s.existing.name === 'string' &&
        !!s.existing.name.trim() &&
        s.existing.name.length <= 80 &&
        s.existing.rightOfWay > 0 &&
        s.existing.rightOfWay <= 120 &&
        full(s.existing.bands, s.existing.rightOfWay))) &&
    (!s.stations ||
      (Array.isArray(s.stations) &&
        s.stations.length <= 12 &&
        s.stations.every(
          (p, i, a) =>
            p &&
            Number.isFinite(p.at) &&
            p.at > 0 &&
            p.at < 100 &&
            (!i || p.at > a[i - 1].at) &&
            editable(p.bands, s.rightOfWay) &&
            respectsLocks(p.bands, s.rightOfWay, locks),
        )))
  );
}
export const partTypes = Object.keys(sectionParts) as Part[];

export function sectionWidth(bands: SectionBand[]) {
  return Math.round(bands.reduce((sum, band) => sum + band.width, 0) * 100) / 100;
}

export function readCustomSection(properties?: SiteZoneProperties | null): CustomSection | undefined {
  if (
    properties?.pick_place_street_section !== CUSTOM_STREET_ID ||
    properties.road_archetype_id !== CUSTOM_STREET_ID ||
    properties.road_selected_variant_id !== CUSTOM_STREET_ID
  )
    return;
  const section = properties.custom_street_section as Partial<CustomSection> | undefined;
  if (
    !section ||
    section.version !== 1 ||
    typeof section.name !== 'string' ||
    !section.name.trim() ||
    section.name.length > 80 ||
    !Array.isArray(section.bands) ||
    !section.bands.length ||
    section.bands.length > 40 ||
    !section.bands.every(
      (b) => b && partTypes.includes(b.type) && Number.isFinite(b.width) && b.width >= 0.1 && b.width <= 100,
    ) ||
    properties.width !== section.rightOfWay ||
    section.rightOfWay !== sectionWidth(section.bands) ||
    section.rightOfWay > 120
  )
    return;
  return validDesign(section as CustomSection) ? (section as CustomSection) : undefined;
}

export function customStreetProperties(section: CustomSection): SiteZoneProperties {
  return {
    custom_street_section: section,
    width: sectionWidth(section.bands),
    road_standard_citation: 'Project-authored cross-section',
    lane_count: section.bands.filter((b) => b.type === 'travel_lane' || b.type === 'transit_lane').length,
    road_archetype_id: CUSTOM_STREET_ID,
    road_selected_variant_id: CUSTOM_STREET_ID,
    pick_place_street_section: CUSTOM_STREET_ID,
    pick_place_automatic_3d: true,
    community_3d_mask_existing_tiles: true,
  };
}
