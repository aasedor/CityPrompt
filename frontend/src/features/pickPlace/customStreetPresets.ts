import manualStreets from '@/data/streetManual.json';
import { partTypes, sectionWidth, type CustomSection, type Part } from './customStreetSection';

// Only offer source sections whose entire sequence can be represented by the editor.
const equivalents: Record<string, Part> = { lane: 'travel_lane', mup: 'multi_use_pathway', cycle: 'cycle_track' };
const supported = manualStreets.flatMap(street => {
  const bands = street.section.zones.map(z => ({ type: equivalents[z.type] ?? z.type as Part, width: z.width_m }));
  if (!bands.every(b => partTypes.includes(b.type)) || sectionWidth(bands) !== street.widthM) return [];
  const section: CustomSection = { version: 1, name: street.title, rightOfWay: street.widthM, bands };
  return [{ variant: street.variantId, section }];
});

export const customStreetPresets = supported.map(row => row.section);
export const presetForVariant = (variant: unknown) => supported.find(row => row.variant === variant)?.section;
