import type { Part, SectionBand } from './customStreetSection';

// Metric rules for equivalent default Streetmix elements at b97ac243.
// https://github.com/streetmix/streetmix/blob/b97ac243/packages/parts/data/segment-lookup.yaml
// The editor uses these for teaching feedback. Project validity is independent.
const limits: Partial<Record<Part, { min: number; max?: number }>> = {
  travel_lane: { min: 2.4, max: 3.6 },
  transit_lane: { min: 3, max: 3.9 },
  parking: { min: 2.1, max: 3 },
  cycle_track: { min: 1.5 },
  sidewalk: { min: 1.8 },
};

export function streetWidthAdvice({ type, width }: SectionBand) {
  const rule = limits[type];
  if (!rule || !Number.isFinite(width) || width <= 0) return;
  if (width < rule.min) return { label: 'Narrow', detail: `below the ${rule.min} m Streetmix reference minimum` };
  if (rule.max !== undefined && width > rule.max) return { label: 'Wide', detail: `above the ${rule.max} m Streetmix reference maximum` };
}
