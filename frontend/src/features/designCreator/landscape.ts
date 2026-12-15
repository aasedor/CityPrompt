import type { ParkPlan } from './design';

export const hedges = ['none', 'border', 'scroll', 'topiary'] as const;
export const treeForms = ['natural', 'boxed', 'conical'] as const;
export const palettes = ['meadow', 'formal', 'woodland'] as const;
export const waterFeatures = ['pool', 'pond', 'rill'] as const;
export const paths = ['cross', 'loop', 'curved'] as const;

export type Landscape = {
  // Eight shared radii or four groups of eight, clockwise from the upper left.
  outline: number[];
  hedge: (typeof hedges)[number];
  hedgeHeight: number;
  treeForm: (typeof treeForms)[number];
  palette: (typeof palettes)[number];
};

export const defaultLandscape: Landscape = {
  outline: [95, 73, 96, 60, 100, 85, 77, 52],
  hedge: 'none',
  hedgeHeight: 55,
  treeForm: 'natural',
  palette: 'meadow',
};

export function validLandscape(s: Landscape): boolean {
  return (
    !!s &&
    Object.keys(s).length === 5 &&
    Array.isArray(s.outline) &&
    [8, 32].includes(s.outline.length) &&
    Array.from(s.outline).every((n) => Number.isInteger(n) && n >= 25 && n <= 100) &&
    hedges.includes(s.hedge) &&
    treeForms.includes(s.treeForm) &&
    palettes.includes(s.palette) &&
    Number.isInteger(s.hedgeHeight) &&
    s.hedgeHeight >= 25 &&
    s.hedgeHeight <= 150
  );
}

export type Point = [number, number];

// Smooth each interval without overshoot. A positive, single-valued radius
// keeps even alternating extreme edits simple and inside the planting envelope.
export function bedCurve(outline: number[]): Point[] {
  return Array.from({ length: 64 }, (_, i) => {
    const index = Math.floor(i / 8);
    const a = (i * Math.PI) / 32;
    const mix = (1 - Math.cos(((i % 8) * Math.PI) / 8)) / 2;
    const radius = (outline[index] * (1 - mix) + outline[(index + 1) % 8] * mix) / 100;
    return [Math.cos(a) * radius, Math.sin(a) * radius];
  });
}

export const panels = ['Upper left', 'Upper right', 'Lower right', 'Lower left'] as const;

// Return radii in plan coordinates. In shared mode the lower-right bed is
// reflected. Expanding to individual edits preserves the visible geometry.
export function panelOutline(outline: number[], panel: number) {
  if (outline.length === 32) return outline.slice(panel * 8, panel * 8 + 8);
  const start = panel === 0 || panel === 3 ? 4 : 0;
  const step = panel === 1 || panel === 3 ? -1 : 1;
  return Array.from({ length: 8 }, (_, i) => outline[(start + step * i + 8) % 8]);
}

export function requestedArt(text: string) {
  if (
    /\b(?:no|without|remove|omit|avoid|instead of|replace)\s+(?:(?:any|a|the|bronze|central|goat|stag)\s+)*(?:statues?|sculptures?|monuments?|obelisk)\b/i.test(
      text,
    )
  )
    return;
  if (/\bobelisk\b/i.test(text)) return 'obelisk';
  if (/\babstract sculpture\b/i.test(text)) return 'abstract sculpture';
  const animal = text.match(
    /\b(goat|stag|deer)\s+(?:statue|sculpture|monument)\b|\b(?:statue|sculpture|monument)\s+of\s+(?:(?:a|the|mountain|bronze)\s+)*(goat|stag|deer)\b/i,
  );
  if (animal) return (animal[1] ?? animal[2]).toLowerCase() === 'goat' ? 'goat statue' : 'stag statue';
}

export function landscapeBrief(d: ParkPlan, text: string) {
  const s = { ...(d.landscape ?? defaultLandscape) };
  const art = requestedArt(text);
  if (
    /\b(?:curv\w*|winding|meander\w*|serpentine)\s+(?:gravel |garden )?(?:walks?|paths?|pathways?)\b/.test(
      text,
    )
  )
    d.path = 'curved';
  if (/\b(?:no|without|remove)\s+(?:a |the )?(?:water|pond|pool|fountain|rill)/.test(text)) d.centre = 'lawn';
  else if (/\b(?:reflecting pool|reflection pool|reflecting basin|pool)\b/.test(text)) d.centre = 'pool';
  else if (/\bpond\b/.test(text)) d.centre = 'pond';
  else if (/\brill\b/.test(text)) d.centre = 'rill';
  if (/\b(?:no|without|remove)\s+(?:the )?(?:hedges?|topiary)/.test(text)) s.hedge = 'none';
  else if (/\b(?:scroll\w*|parterres?|versailles|volutes?|spiral\w*)\b/.test(text)) s.hedge = 'scroll';
  else if (/\btopiar(?:y|ies)\b/.test(text)) s.hedge = 'topiary';
  else if (/\b(?:hedges?|boxwood)\b/.test(text)) s.hedge = 'border';
  if (/\b(?:planters?|boxed|tubs?|potted|citrus|orange trees?|orangerie)\b/.test(text)) s.treeForm = 'boxed';
  else if (/\b(?:conical|conifers?|spruces?)\b/.test(text)) s.treeForm = 'conical';
  if (/\b(?:formal|versailles|parterres?|orangerie)\b/.test(text)) s.palette = 'formal';
  else if (/\b(?:woodland|forest)\b/.test(text)) s.palette = 'woodland';
  else if (/\b(?:meadow|prairie)\b/.test(text)) s.palette = 'meadow';
  if (/\b(?:free[ -]?form|organic|curving)\s+(?:planting |flower )?beds?\b/.test(text))
    s.outline = [100, 48, 87, 62, 95, 81, 40, 92];
  if (/\b(?:asymmetric(?:al)?|informal|naturalistic|varied beds)\b/.test(text) && s.outline.length === 8) {
    const radii = s.outline;
    s.outline = panels.flatMap((_, j) =>
      radii.map((_, i) => Math.max(25, Math.round(radii[(i + 3 * j) % 8] * [0.84, 1, 0.93, 0.76][j]))),
    );
  }
  if (art) d.centre = art;
  if (
    d.landscape &&
    s.hedge === d.landscape.hedge &&
    s.treeForm === d.landscape.treeForm &&
    s.palette === d.landscape.palette &&
    s.outline === d.landscape.outline
  )
    return;
  if (
    d.landscape ||
    art ||
    d.path === 'curved' ||
    waterFeatures.some((x) => x === d.centre) ||
    s.hedge !== 'none' ||
    s.treeForm !== 'natural' ||
    s.palette !== 'meadow' ||
    s.outline !== defaultLandscape.outline
  )
    d.landscape = s;
}
