import type { SiteZone } from '@/types';
import { readFit } from './catalogueFit';
import { civicDestinationForZone } from './civicDestinations';
import { nativeBuildingContract } from './nativeBuildingContract';
import { fixedValidationModelUrl, validationNativeBuildingBinding } from './validationModelRegistry';

function unchangedValidationModel(zone: Pick<SiteZone, 'properties'>) {
  const p = zone.properties;
  if (!p || p.building_fit != null || p._plan_scenario || p.user_generated_source_id
    || (p.building_footprint_scale ?? 1) !== 1) return;
  const contract = nativeBuildingContract(zone);
  if (!contract || [p.floors, p.floor_count].some(n => n != null && n !== contract.storeys)
    || [p.height, p.height_m, p.development_height_override_m].some(h => h != null &&
      (typeof h !== 'number' || !Number.isFinite(h) || Math.abs(h - contract.heightM) > 0.05))) return;
  return fixedValidationModelUrl(contract.asset);
}

export function standaloneNativeBuildingBinding(zone: Pick<SiteZone, 'properties'>) {
  const properties = zone.properties;
  const binding = validationNativeBuildingBinding(properties?.pick_place_asset, properties?.pick_place_model_revision);
  if (!binding || binding.variant_id !== properties?.development_selected_variant_id) return undefined;
  if (!binding.standalone_native && readFit(properties)?.rule.staticUrl !== binding.local_url
    && unchangedValidationModel(zone) !== binding.local_url) return undefined;
  if (properties.validation_fixed_fixture === true) {
    return binding.local_url === properties.validation_native_url ? binding : undefined;
  }
  // A published named revision may have been saved before it had a static URL.
  return binding.model_revision && properties.validation_native_url == null ? binding : undefined;
}

export function isStandaloneNativeBuilding(zone: Pick<SiteZone, 'properties'>): boolean {
  return Boolean(standaloneNativeBuildingBinding(zone) || civicDestinationForZone(zone));
}
