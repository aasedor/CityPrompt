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
export function swapFamily(asset: SectionDetail) {
  const name=asset.label.toLowerCase();
  if (asset.category==='Trees' || asset.category==='Planting' || /tree|shrub|perennial|meadow grass|planter/.test(asset.category==='Street kit'?name:'')) return 'Vegetation';
  if (asset.category==='Vehicles') {
    if (asset.id.includes('_car_')) return 'Cars';
    if (/bus|shuttle/.test(name)) return 'Buses';
    if (/bicycle/.test(name)) return 'Bicycles';
    if (/truck|pickup/.test(name)) return 'Trucks';
    if (/van/.test(name)) return 'Vans';
    return asset.label;
  }
  if (/bike rack|bicycle rack/.test(name)) return 'Bicycle racks';
  if (/lantern|lamp|light pole/.test(name)) return 'Lighting';
  if (/kiosk/.test(name)) return 'Kiosks';
  if (/bollard/.test(name)) return 'Bollards';
  if (/shelter/.test(name)) return 'Shelters';
  if (/bench|seat wall/.test(name)) return 'Seating';
  return asset.category;
}
export function crossWidth(id:string) {
  const asset=sectionDetails.get(id)!;
  return asset.dimensions[asset.category==='Vehicles'?0:1];
}
export interface PlacedDetail { id: string; position: number }
export function detailCentre(item: PlacedDetail, width: number) {
  const depth = crossWidth(item.id);
  return depth >= width ? width / 2 : Math.min(width-depth/2, Math.max(depth/2, item.position*width));
}
