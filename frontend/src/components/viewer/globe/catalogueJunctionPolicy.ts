import {isFixedNativeScene} from '@/features/pickPlace/fixedNativeScene';
import catalogue from '@/data/streetPathArchetypes.json';
import type {SiteZoneProperties} from '@/types';

const gradeSeparatedOrSpecialistArchetypes = new Set([
  'amsterdam_gracht',
  'highway_freeway',
  'high_speed_rail_corridor',
]);

export function catalogueTreatment(row: typeof catalogue.archetypes[number]) {
  if (row.shape === 'elevated' || gradeSeparatedOrSpecialistArchetypes.has(row.id)) return 'separate levels or specialist';
  if(row.shape!=='linear' || row.id.endsWith('_diagram') || row.aestheticCategory==='intersections') return 'junction or treatment asset';
  if(row.id==='custom_streets_pathways') return 'custom section';
  return 'at grade';
}
const byId=new Map(catalogue.archetypes.map(row=>[row.id,row]));
export function plainCatalogueStreet(props?:SiteZoneProperties) {
  if(!props || isFixedNativeScene(props) || props.public_realm_lego || props.native_street_pilot_id || !Array.isArray(props.plan_centerline))return false;
  const row=byId.get(String(props.road_archetype_id));
  return !!row && catalogueTreatment(row)==='at grade' &&
    (props.pick_place_street_section===props.road_selected_variant_id || props.width===row.typicalWidth_m) &&
    row.variants.some(v=>v.id===props.road_selected_variant_id);
}
