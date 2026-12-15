import measured from './detailGroundBounds.json';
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

// Keep the complete registry above for old designs. Scale figures belong to
// the elevation only, even if a saved street repeats them down the block.
export function sectionOnly(id: string) {
  const category = sectionDetails.get(id)?.category;
  return category === 'People' || category === 'Vehicles' || category === 'Wildlife';
}

export function streetFurnishing({ category, label }: SectionDetail) {
  switch (category) {
    case 'Street kit':
    case 'Trees':
    case 'Planting':
    case 'Shared micromobility':
      return true;
    case 'Seating':
      return !/team bench|bleacher|audience|hammock|trestle|amphitheater|log|beach|table|regional park|storage|woodland|garden|pond|riparian/i.test(label)
        || /^cafe table/i.test(label);
    case 'Street furniture':
      return !/ring station|letter box|yard waste|dumpster|wildlife|cart\b|cart set|portable toilet|grill|propane|solar array|garden|amphitheater|wetland|maritime|canal bollard/i.test(label);
    case 'Traffic & safety':
      return /bollard|signal|sign\b|speed limit|control cabinet|mast arm|pole|delineator|barrier/i.test(label);
    case 'Shelters & markets':
      return /bus shelter|tram stop|platform shelter|covered bicycle|kiosk|cafe parasol/i.test(label);
    case 'Lighting':
      return !/floodlight|court|canal|festoon/i.test(label);
    case 'Landscape':
      return /tree surround|planted curb|path light/i.test(label);
    case 'Access & levels':
      return /handrail|retaining wall|curb ramp/i.test(label);
    case 'Winter city':
      return /grit box|plug-in posts|snow fence/i.test(label);
    default:
      return false;
  }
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
// Lateral limits of the lowest 0.15 m of each measured GLB, relative to
// the same centred model origin used by the block mesh and elevation.
const measuredBases:Record<string,readonly number[]>=measured;
export function groundBounds(id:string):readonly number[] {
  const half=crossWidth(id)/2;
  return measuredBases[id] ?? [-half,half];
}
export function groundWidth(id:string) {
  const [left,right]=groundBounds(id);
  return right-left;
}
export interface Placement { key:string; spacing:number }
export function validPlacement(value:Placement|undefined) {
  return value===undefined || (!!value && typeof value.key==='string' && value.key.length>0 && value.key.length<=80 &&
    Number.isFinite(value.spacing) && (value.spacing===0 || (value.spacing>=1 && value.spacing<=500)));
}
export interface PlacedDetail { id: string; position: number; placement?: Placement }
export function detailCentre(item: PlacedDetail, width: number) {
  const [left,right]=groundBounds(item.id);
  return right-left >= width ? width/2 : Math.min(width-right, Math.max(-left,item.position*width));
}
