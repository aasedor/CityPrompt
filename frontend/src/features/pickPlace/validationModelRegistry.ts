import type { PlaceAsset } from './assetRegistry';
import validation from '@/data/validationCatalogue.json';

type NativeBuildingBinding = (typeof validation.entries)[number] & {
  standalone_native?: boolean;
  model_revision?: string;
};

const bindings = new Map(
  (validation.entries as NativeBuildingBinding[])
    .filter(row => row.domain === 'building' && row.binding === 'native-runtime' && row.local_url)
    .map(row => [row.placement_id, row]),
);

/** Resolve only the static model bound to this saved picker revision. */
export function validationNativeBuildingBinding(assetId: unknown, revision: unknown) {
  if (typeof assetId !== 'string' || typeof revision !== 'string' || !revision) return undefined;
  const binding = bindings.get(assetId);
  return (binding?.model_revision ?? binding?.sha256) === revision ? binding : undefined;
}

/** Only the immutable native assembly can bypass the recipe service. */
export function fixedValidationModelUrl(asset: PlaceAsset) {
  if (asset.zoneType !== 'building' || asset.reshapeMode !== 'fixed_native'
    || (asset.storeyProgram && asset.storeyProgram.mode !== 'fixed_authored_assembly')) return;
  const binding = validationNativeBuildingBinding(asset.id, asset.model.revision);
  if (binding && binding.sha256 === asset.model.revision && binding.variant_id === asset.model.variantId
    && binding.local_url?.startsWith('/validation-assets/') && binding.local_url.endsWith('.glb')) {
    return binding.local_url;
  }
}
