import { DETAIL_CATALOGUE } from '../parks/detailCatalogue';
import kits from './sectionStreetKitDetails.json';

export interface SectionDetail {
  id: string;
  label: string;
  dimensions: readonly number[];
  url: string;
  color: string;
  category: string;
  streets: string[];
  thumbnailUrl?: string;
}
const sources: Record<string,{streets:string[]}> = kits;
export const sectionDetails = new Map<string, SectionDetail>();
for (const asset of DETAIL_CATALOGUE) {
  if (asset.safety?.placement === 'sidewalk-attachment') continue;
  sectionDetails.set(asset.id,{...asset, streets:sources[asset.id]?.streets ?? []});
}
for (const [id, row] of Object.entries(kits)) {
  if ('url' in row) sectionDetails.set(id,{...row, id, category:'Street kit'});
}
export interface PlacedDetail { id: string; position: number }
export function detailCentre(item: PlacedDetail, width: number) {
  const depth = sectionDetails.get(item.id)!.dimensions[1];
  return depth >= width ? width / 2 : Math.min(width-depth/2, Math.max(depth/2, item.position*width));
}
