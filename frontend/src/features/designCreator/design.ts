import { parkStyles, type ParkStyle } from './hybridPark';
import { artworks } from './parkArt';
import { landscapeBrief, paths, validLandscape, waterFeatures, type Landscape } from './landscape';
import { courtArea, courtMinimum } from './courtPlan';
import { levelsFor, validVolumes, volumeArea, type Volume, type Sculpted } from './volumePlan';
export const finishes = {
  brick: '#a6573e',
  limestone: '#dfceae',
  cedar: '#bb8556',
  slate: '#49636b',
  porcelain: '#eee9da',
};
export const layouts = ['fountain', 'pavilion', 'lawn', 'playground'] as const;
type Plot = { name: string; width: number; depth: number; colour: string };
type BuildingBase = Plot & {
  kind: 'building';
  storeys: number;
  use: 'residential' | 'mixed use' | 'office';
  roof: 'terrace' | 'gable' | 'flat';
  balconies: boolean;
  entry: 'left' | 'centre' | 'right';
};
export type TowerProfile = {
  height: number;
  deck: number;
  base: number;
  neck: number;
  pod: number;
  band: string;
  glass: string;
};
export type DetailedBuilding = BuildingBase & {
  tower?: TowerProfile;
  reference?: 'calgary-tower' | 'concept';
  portal?: { wing: number; bearing: number; style: 'pointed arch' | 'round arch'; colour: string } | null;
  version: 2;
  form?: 'garden court' | 'sculpted' | 'observation tower';
  volumes?: Volume[];
  cladding: 'brick' | 'timber' | 'smooth';
  balconyStyle: 'projecting' | 'recessed';
  eaves: 'simple' | 'timber';
};
export type BuildingPlan = (BuildingBase & { version: 1 }) | DetailedBuilding;
export function isTower(
  d: Design,
): d is DetailedBuilding & { form: 'observation tower'; tower: TowerProfile } {
  return d.kind === 'building' && d.version === 2 && d.form === 'observation tower' && !!d.tower;
}
export function isCourt(d: Design): d is DetailedBuilding & { form: 'garden court' } {
  return d.kind === 'building' && d.version === 2 && d.form === 'garden court';
}
export function isSculpted(d: Design): d is Sculpted {
  return d.kind === 'building' && d.version === 2 && d.form === 'sculpted' && validVolumes(d.volumes);
}
export function changeForm(d: DetailedBuilding, court: boolean): DetailedBuilding {
  const next = { ...d };
  delete next.volumes;
  delete next.portal;
  delete next.tower;
  delete next.reference;
  if (court) {
    next.form = 'garden court';
    next.roof = 'terrace';
    next.balconyStyle = 'projecting';
  } else delete next.form;
  return next;
}
export function fitsCourt(d: BuildingPlan) {
  return d.width >= courtMinimum.width && d.depth >= courtMinimum.depth && d.storeys >= courtMinimum.storeys;
}
export function detailedCopy(d: BuildingPlan): DetailedBuilding {
  return d.version === 2
    ? d
    : {
        ...d,
        version: 2,
        cladding: 'smooth',
        balconyStyle: 'projecting',
        eaves: 'simple',
      };
}
export type ParkPlan = Plot & {
  version: 1;
  kind: 'park';
  hybrid7?: ParkStyle | 'custom';
  centre: (typeof layouts)[number] | (typeof waterFeatures)[number] | (typeof artworks)[number];
  landscape?: Landscape;
  trees: number;
  benches: number;
  path: (typeof paths)[number];
  pathWidth: number;
  beds: boolean;
};
export type Design = BuildingPlan | ParkPlan;

export const defaults: Record<Design['kind'], Design> = {
  building: {
    version: 2,
    cladding: 'brick',
    balconyStyle: 'projecting',
    eaves: 'simple',
    name: 'Terrace House',
    kind: 'building',
    width: 26,
    depth: 18,
    colour: finishes.brick,
    storeys: 5,
    roof: 'terrace',
    balconies: true,
    entry: 'centre',
    use: 'mixed use',
  },
  park: {
    version: 1,
    name: 'Garden Square',
    kind: 'park',
    width: 42,
    depth: 36,
    colour: '#dfcdb0',
    centre: 'fountain',
    trees: 16,
    benches: 6,
    path: 'loop',
    pathWidth: 3,
    beds: true,
  },
};
export const limits = {
  building: { width: [12, 60], depth: [12, 50], storeys: [1, 20] },
  park: { width: [24, 90], depth: [24, 90], trees: [0, 24], benches: [0, 8], pathWidth: [2, 4] },
} as const;

export function validDesign(value: unknown): value is Design {
  if (!value || typeof value !== 'object') return false;
  const d = value as Design;
  if (
    (d.version !== 1 && (d.kind !== 'building' || d.version !== 2)) ||
    !['building', 'park'].includes(d.kind) ||
    typeof d.name !== 'string' ||
    !d.name.trim() ||
    d.name.length > 64 ||
    typeof d.colour !== 'string' ||
    !/^#[\da-f]{6}$/i.test(d.colour)
  )
    return false;
  for (const [key, [min, max]] of Object.entries(limits[d.kind])) {
    const n = (value as Record<string, unknown>)[key];
    if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max) return false;
  }
  if (isTower(d)) {
    const t = d.tower;
    return (
      !('portal' in d || 'volumes' in d || 'landscape' in d) &&
      (d.reference === 'concept' ||
        (d.reference === 'calgary-tower' &&
          t.height === 190.8 &&
          t.deck === 155 &&
          t.base === 20.12 &&
          t.neck === 9.45 &&
          t.pod === 27.13 &&
          d.width === 28 &&
          d.depth === 28 &&
          d.storeys === 4)) &&
      d.storeys <= 6 &&
      d.use === 'mixed use' &&
      d.roof === 'flat' &&
      d.balconies === false &&
      d.cladding === 'smooth' &&
      d.balconyStyle === 'projecting' &&
      d.entry === 'centre' &&
      d.eaves === 'simple' &&
      [t.height, t.deck, t.base, t.neck, t.pod].every(Number.isFinite) &&
      t.height >= 40 &&
      t.height <= 500 &&
      t.deck >= Math.max(20, t.height * 0.45) &&
      t.deck <= 490 &&
      t.deck + 3.2 * d.storeys + 2 <= t.height &&
      t.base >= 2 &&
      t.base <= Math.min(48, t.pod) &&
      t.neck >= 2 &&
      t.neck <= Math.min(40, t.base, 0.72 * t.pod) &&
      t.pod >= 10 &&
      t.pod <= Math.min(50, d.width, d.depth) &&
      [t.band, t.glass].every((c) => typeof c === 'string' && /^#[\da-f]{6}$/i.test(c))
    );
  }
  if ('tower' in d || 'reference' in d) return false;
  if (isSculpted(d)) {
    const a = d.portal;
    if (
      a != null &&
      (!Number.isInteger(a.wing) ||
        a.wing < 0 ||
        a.wing >= d.volumes.length ||
        !Number.isInteger(a.bearing) ||
        a.bearing < 0 ||
        a.bearing >= 360 ||
        !['pointed arch', 'round arch'].includes(a.style) ||
        !/^#[\da-f]{6}$/i.test(a.colour))
    )
      return false;
    if (
      d.roof !== 'flat' ||
      d.balconies !== false ||
      d.cladding !== 'smooth' ||
      d.eaves !== 'simple' ||
      d.balconyStyle !== 'projecting' ||
      d.colour !== d.volumes[0].colour
    )
      return false;
  } else if (
    'volumes' in d ||
    'portal' in d ||
    ('form' in d && (!isCourt(d) || !fitsCourt(d) || d.roof !== 'terrace' || d.balconyStyle !== 'projecting'))
  )
    return false;
  if (
    'hybrid7' in d &&
    (d.kind !== 'park' ||
      !d.landscape ||
      typeof d.hybrid7 !== 'string' ||
      (d.hybrid7 !== 'custom' && !Object.prototype.hasOwnProperty.call(parkStyles, d.hybrid7)))
  )
    return false;
  return d.kind === 'building'
    ? !('landscape' in d) &&
        (d.version === 1
          ? !('cladding' in d || 'balconyStyle' in d || 'eaves' in d)
          : ['brick', 'timber', 'smooth'].includes(d.cladding) &&
            ['projecting', 'recessed'].includes(d.balconyStyle) &&
            ['simple', 'timber'].includes(d.eaves)) &&
        ['residential', 'mixed use', 'office'].includes(d.use) &&
        ['terrace', 'gable', 'flat'].includes(d.roof) &&
        typeof d.balconies === 'boolean' &&
        ['left', 'centre', 'right'].includes(d.entry)
    : typeof d.beds === 'boolean' &&
        (d.landscape === undefined
          ? layouts.some((c) => c === d.centre) && ['cross', 'loop'].includes(d.path)
          : validLandscape(d.landscape) &&
            [...layouts, ...waterFeatures, ...artworks].includes(d.centre) &&
            paths.includes(d.path));
}

export function heightOf(d: BuildingPlan) {
  if (isTower(d)) return d.tower.height;
  if (isSculpted(d))
    return (
      4.2 +
      (d.storeys - 1) * 3.2 +
      (d.volumes.some((v) => v.crown !== 'flat' && levelsFor(d, v) === d.storeys) ? 2.6 : 0.6)
    );
  return 4.2 + (d.storeys - 1) * 3.2 + (d.roof === 'gable' ? 3 : d.roof === 'terrace' ? 2.6 : 0.6);
}

// Keep in sync with studio_floor_area. A recessed bay occupies the upper floors only.
export const recessDepth = 1.5;
export const pierWidth = 0.48;
export const bayCount = (span: number) => Math.max(3, Math.round(span / 3.6));
export function buildingEnvelope(d: BuildingPlan) {
  const balconies = d.balconies && d.storeys > 1;
  const recessed = balconies && d.version === 2 && d.balconyStyle === 'recessed';
  const inset = balconies && !recessed ? 1.55 : 0.95;
  const width = d.width - 0.48,
    depth = d.depth - inset - 0.24;
  const bays = bayCount(width);
  const recesses = recessed ? Math.floor((bays + 1) / 3) : 0;
  const openArea = recesses * (width / bays - pierWidth) * recessDepth * (d.storeys - 1);
  return {
    inset,
    width,
    depth,
    openArea,
    gfa: isTower(d)
      ? Math.round(Math.PI * (d.tower.pod / 2) ** 2 * d.storeys * 100) / 100
      : isSculpted(d)
        ? volumeArea(d)
        : isCourt(d)
          ? courtArea(d)
          : Math.round((width * depth * d.storeys - openArea) * 100) / 100,
  };
}

const numberWords =
  'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty'.split(
    ' ',
  );
const numberPattern = new RegExp('\\b(' + numberWords.join('|') + ')\\b', 'g');
// Read explicit dimensions and supported choices only. Never invent missing measurements.
export function readBrief(current: Design, brief: string) {
  const t = brief
    .toLowerCase()
    .replace(/(\d)\s*[- ]\s*(storey|story)/g, '$1 $2')
    .replace(numberPattern, (w) => String(numberWords.indexOf(w)));
  let d = { ...current };
  const issues: string[] = [];
  const size = t.match(
    /(-?\d+(?:\.\d+)?)\s*(?:metres?|meters?|m|ft|feet|')?\s*(?:x|×|by)\s*(-?\d+(?:\.\d+)?)\s*(?:m\b|metres?|meters?|ft|feet|'|\b)/,
  );
  function count(
    key: string,
    value: string | undefined,
    bounds: readonly number[],
    apply: (n: number) => void,
  ) {
    if (value === undefined) return;
    const n = Number(value);
    if (!Number.isInteger(n) || n < bounds[0] || n > bounds[1])
      issues.push(key + ' needs a whole number from ' + bounds.join(' to ') + '.');
    else apply(n);
  }
  // Only explicit totals and footprint measurements are constraints on a photo match.
  // A setback on the upper two floors does not make this a two-storey building.
  function dimension(label: 'width' | 'depth', adjective: 'wide' | 'deep') {
    if (d.kind !== 'building') return;
    const measure = String.raw`(-?\d+(?:\.\d+)?)\s*(?:metres?|meters?|m|ft|feet|foot|')`;
    return (
      t.match(new RegExp(measure + '\\s*' + adjective + '\\b'))?.[1] ??
      t.match(new RegExp('\\b' + label + '\\s*(?:of|is|:|=)?\\s*' + measure + '(?![a-z])'))?.[1]
    );
  }
  const width = size?.[1] ?? dimension('width', 'wide');
  const depth = size?.[2] ?? dimension('depth', 'deep');
  const specified = { width: width !== undefined, depth: depth !== undefined, storeys: false };
  if ((width || depth) && /\d\s*(?:(?:feet|foot|ft)\b|')/.test(t))
    issues.push('Use metres for the footprint.');
  else {
    count('Width', width, limits[d.kind].width, (n) => (d.width = n));
    count('Depth', depth, limits[d.kind].depth, (n) => (d.depth = n));
  }
  if (d.kind === 'building') {
    const building = d;
    const totals = Array.from(
      t.matchAll(/(-?\d+(?:\.\d+)?)\s*[- ]?(?:storeys?|stor(?:y|ies)|floors?|levels?)\b/g),
    ).filter((match) => {
      const before = t.slice(0, match.index);
      const after = t.slice(match.index! + match[0].length);
      return (
        !/\b(?:upper|top|lower|bottom|first|last|highest|lowest|remaining|additional|(?:step|set) back(?: the)?)[ -]+$/.test(
          before,
        ) && !/^\s+(?:podium|base|wing|annex|of (?:shops|retail|parking|offices))\b/.test(after)
      );
    });
    const storeys = totals.pop()?.[1];
    specified.storeys = storeys !== undefined;
    count('Storeys', storeys, limits.building.storeys, (n) => (building.storeys = n));
    if (/\b(?:mixed[ -]use|shops?|retail)\b/.test(t)) d.use = 'mixed use';
    else if (/\boffices?\b/.test(t)) d.use = 'office';
    else if (/\b(?:residential|housing|apartments?)\b/.test(t)) d.use = 'residential';
    if (/gable|pitched/.test(t)) d.roof = 'gable';
    else if (/terrace|roof garden|green roof/.test(t)) d.roof = 'terrace';
    else if (/flat/.test(t)) d.roof = 'flat';
    if (/balcon|loggia/.test(t))
      d.balconies = !/\b(?:no|without|remove)\s+(?:\w+\s+){0,2}(?:balcon|loggia)/.test(t);
    // Keep timber roof details separate from the finish of the main walls.
    const timberRoof =
      /\b(?:wood(?:en)?|timber|cedar)[ -](?:roof[ -])?(?:overhang|eave|soffit)s?\b|\b(?:overhang|eave|soffit)s? (?:in|of) (?:wood|timber|cedar)\b/g;
    const walls = t.replace(timberRoof, '');
    if (d.version === 2) {
      if (/\b(?:recessed|inset|sunken|built-in)\s+balcon|\bloggia/.test(t)) d.balconyStyle = 'recessed';
      else if (/\b(?:projecting|cantilevered|protruding)\s+balcon/.test(t)) d.balconyStyle = 'projecting';
      if (
        /\b(?:no|plain|simple|without)\s+(?:(?:wood(?:en)?|timber|cedar)\s+)?(?:roof edge|eaves?|overhang|soffit)/.test(
          t,
        )
      )
        d.eaves = 'simple';
      else if (walls !== t) d.eaves = 'timber';
      if (/\bbrick(?:work)?\b/.test(t)) {
        if (d.cladding !== 'brick') d.colour = finishes.brick;
        d.cladding = 'brick';
        if (/\b(?:cream|buff|pale|light|white)[ -]brick/.test(t)) d.colour = '#c9b6a0';
        else if (/\b(?:dark|charcoal)[ -]brick/.test(t)) d.colour = '#584840';
        else if (/\bred[ -]brick/.test(t)) d.colour = finishes.brick;
      } else if (
        /\bcedar\b|\b(?:timber|wood(?:en)?)[ -](?:clad|cladding|siding|boards|facade|façade)\b/.test(walls)
      ) {
        d.cladding = 'timber';
        d.colour = finishes.cedar;
      } else if (/\b(?:stucco|smooth|limestone|porcelain|slate)\b/.test(t)) d.cladding = 'smooth';
    }
    for (const [key, c] of Object.entries(finishes)) {
      if (d.version === 2 && key === 'brick') continue;
      if (walls.includes(key)) d.colour = c;
    }
    if (/\bleft\b/.test(t)) d.entry = 'left';
    else if (/\bright\b/.test(t)) d.entry = 'right';
    else if (/cent(?:re|er)/.test(t)) d.entry = 'centre';
    if (d.version === 2) {
      const reset = /\b(?:straight block|rectangular block|no courtyard|without a courtyard)\b/.test(t);
      const wantsCourt = /\b(?:garden court|courtyard|u[ -]shaped)\b/.test(t);
      if (reset) d = changeForm(d, false);
      else if (isSculpted(current) && !wantsCourt) {
        d = {
          ...current,
          width: d.width,
          depth: d.depth,
          storeys: d.storeys,
          use: d.use,
          entry: d.entry,
          colour: d.colour,
          volumes: [{ ...current.volumes[0], colour: d.colour }, ...current.volumes.slice(1)],
        };
      } else if (wantsCourt || isCourt(d)) {
        if (/gable|pitched|flat roof|recessed balcon|loggia/.test(t))
          issues.push('Garden courts use roof terraces and optional wraparound balconies.');
        d = changeForm(d, true);
      }
    }
  } else {
    const park = d;
    count(
      'Trees',
      t.match(
        /(-?\d+(?:\.\d+)?)\s*(?:(?:potted|boxed|citrus|orange|conical|deciduous|evergreen|shade)\s+)*trees?\b/,
      )?.[1],
      limits.park.trees,
      (n) => (park.trees = n),
    );
    count(
      'Benches',
      t.match(/(-?\d+(?:\.\d+)?)\s*bench(?:es)?\b/)?.[1],
      limits.park.benches,
      (n) => (park.benches = n),
    );
    count(
      'Path width',
      t.match(/(-?\d+(?:\.\d+)?)\s*m\s*(?:wide\s+)?paths?\b/)?.[1],
      limits.park.pathWidth,
      (n) => (park.pathWidth = n),
    );
    const centre = layouts.find((x) => t.includes(x));
    if (centre) d.centre = centre;
    if (/loop/.test(t)) d.path = 'loop';
    else if (/cross/.test(t)) d.path = 'cross';
    if (/beds|flowers/.test(t))
      d.beds = !/(?:no|without)\s+(?:(?:flower|planting)\s+)?(?:beds|flowers)/.test(t);
    if (/no trees/.test(t)) d.trees = 0;
    if (/no benches/.test(t)) d.benches = 0;
    landscapeBrief(d, t);
  }
  const changed = Object.keys({ ...current, ...d }).filter(
    (k) => Reflect.get(current, k) !== Reflect.get(d, k),
  );
  return { design: d, issues, changed, specified };
}
