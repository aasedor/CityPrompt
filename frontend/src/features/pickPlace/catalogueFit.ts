import authored from '@/data/catalogueStoreyEstimates.json';
import rules from '@/data/catalogueFits.json';
import { fitSpans, mapPosition } from './fitSpans';
import type { SiteZoneProperties } from '@/types';
import type { PlaceAsset } from './assetRegistry';
import { catalogueBuildingQuantity } from './catalogueBuildingQuantities';

export type FitRule = (typeof rules)[number];
export type DesignFit = { rule: FitRule; width: number; depth: number; floors: number };
export const scales = [0.75, 0.875, 1, 1.125, 1.25];

export function ruleForAsset(asset: PlaceAsset) {
  return rules.find(
    (row) =>
      row.asset === asset.id && row.variant === asset.model.variantId && row.revision === asset.model.revision,
  );
}

/** Use the same capabilities for placement help and the selected model's toolbar. */
export function buildingEditLabel(asset: PlaceAsset, saved?: SiteZoneProperties) {
  if (asset.zoneType !== 'building') return;
  const rule = saved ? editableFit(asset, saved)?.rule : ruleForAsset(asset);
  const program = asset.storeyProgram;
  const storeys = rule ? rule.min !== rule.max : program && program.minStoreys !== program.maxStoreys;
  const footprint = !rule && asset.footprintProgram;
  const scalable = footprint && footprint.editable !== false && footprint.minScale !== footprint.maxScale;
  const size = scalable ? 'footprint' : rule?.width && rule.depth ? 'width and depth' : rule?.depth ? 'depth' : rule?.width ? 'width' : undefined;
  if (size && storeys) return size === 'width and depth' ? 'width, depth and storeys' : size + ' and storeys';
  return size ?? (storeys ? 'storeys' : undefined);
}

export function storeyLabel(asset: PlaceAsset) {
  const rule = ruleForAsset(asset);
  const program = asset.storeyProgram;
  const min = rule?.min ?? program?.minStoreys ?? Number(asset.properties.floor_count ?? asset.properties.floors);
  const max = rule?.max ?? program?.maxStoreys ?? min;
  if (!Number.isInteger(min) || min <= 0) return 'Fixed model · storey count unverified';
  if (!rule && program?.supportedStoreys?.length) return `Storey options · ${program.supportedStoreys.join(', ')}`;
  return min === max
    ? `Fixed at ${min} ${min === 1 ? 'storey' : 'storeys'}`
    : `Model limits · ${min}–${max} storeys`;
}

export function fitHeight({ rule, floors }: DesignFit) {
  return rule.height + (floors - rule.native) * rule.pitch;
}

export function fitPlot({ rule, width, depth }: DesignFit) {
  // Assembly targets are rounded to decimetres. Round the clearance outward
  // so rounding a tight plot never removes part of the model's apron.
  const outward = (m: number) => Math.ceil(m * 10 - 1e-6) / 10;
  const clearance = rule.key === 'condo' && depth === 0.75 ? 0.24 : 0;
  return {
    width: outward(rule.plotWidth + rule.width * (width - 1)),
    depth: outward(rule.plotDepth + rule.depth * (depth - 1) + clearance),
  };
}

export function readFit(p?: SiteZoneProperties): DesignFit | undefined {
  if (
    !p ||
    p.native_home_plot ||
    p._plan_scenario ||
    p.user_generated_source_id ||
    p.building_geometry_basis !== 'placement_plot' ||
    (p.building_footprint_scale ?? 1) !== 1
  )
    return;
  const rule = rules.find(
    (r) =>
      p.pick_place_asset === r.asset &&
      p.development_selected_variant_id === r.variant &&
      p.pick_place_model_revision === r.revision,
  );
  const fit = p.building_fit as (Partial<DesignFit> & { version?: number }) | undefined;
  if (!rule || fit?.version !== 1) return;
  const { width, depth } = fit;
  const floors = p.floor_count;
  if (
    typeof width !== 'number' ||
    typeof depth !== 'number' ||
    !scales.includes(width) ||
    !scales.includes(depth) ||
    (!rule.width && width !== 1) ||
    (!rule.depth && depth !== 1) ||
    typeof floors !== 'number' ||
    !Number.isInteger(floors) ||
    floors !== p.floors ||
    floors < rule.min ||
    floors > rule.max
  )
    return;
  const result = { rule, width, depth, floors };
  if (
    ![p.height, p.height_m].every((v) => typeof v === 'number' && Math.abs(v - fitHeight(result)) < 0.001) ||
    p.development_height_override_m != null
  )
    return;
  return result;
}

export function editableFit(asset: PlaceAsset, p: SiteZoneProperties) {
  const rule = ruleForAsset(asset);
  if (
    !rule ||
    p.pick_place_asset !== asset.id ||
    p.pick_place_model_revision !== rule.revision ||
    p.development_selected_variant_id !== rule.variant ||
    p.building_geometry_basis !== 'placement_plot' ||
    p._plan_scenario ||
    p.user_generated_source_id ||
    p.native_home_plot ||
    (p.building_footprint_scale ?? 1) !== 1
  )
    return;
  if (p.building_fit != null) return readFit(p);
  // Older tower placements can already have a verified, non-native height.
  // Carry that count into the dimensional controls without changing it on load.
  if (
    rule.key === 'condo' &&
    typeof p.floor_count === 'number' &&
    p.floor_count === p.floors &&
    Number.isInteger(p.floor_count) &&
    p.floor_count >= rule.min &&
    p.floor_count <= rule.max
  ) {
    const fit = { rule, width: 1, depth: 1, floors: p.floor_count };
    if (
      [p.height_m, p.height, p.development_height_override_m].every(
        (h) => typeof h === 'number' && Math.abs(h - fitHeight(fit)) <= 0.05,
      )
    )
      return fit;
  }
  // Older fixed placements can carry an incorrect storey label for the same GLB.
  // Offer the native fit only for the documented label and unchanged assembly.
  const saved = p.floor_count ?? p.floors;
  const previous = asset.storeyProgram?.mode === 'fixed_authored_assembly'
    ? catalogueBuildingQuantity(rule.variant, rule.revision)?.superseded_native_storeys
    : undefined;
  if (
    p.development_height_override_m != null ||
    (saved !== rule.native && (previous == null || saved !== previous)) ||
    (p.floor_count != null && p.floors != null && p.floor_count !== p.floors) ||
    [p.height_m, p.height].some((h) => h != null && (typeof h !== 'number' || Math.abs(h - rule.height) > 0.05))
  )
    return;
  return { rule, width: 1, depth: 1, floors: rule.native };
}

// Entrance offsets are relative to the centred model, with north opposite
// GLB Z. Undo the previous fit first to avoid drift across successive edits.
function moveEntrance(value: number, origin: number, bands: number[], size: number, old: number, next: number) {
  const prior = fitSpans(bands, size * (old - 1));
  const original = mapPosition(value + origin, { from: prior.to, to: prior.from });
  return mapPosition(original, fitSpans(bands, size * (next - 1))) - origin;
}

export function fittedProperties(props: SiteZoneProperties, fit: DesignFit): SiteZoneProperties {
  const { width, depth, floors, rule } = fit;
  const height = fitHeight(fit);
  const reset = width === 1 && depth === 1 && floors === rule.native;
  const result: SiteZoneProperties = {
    ...props,
    floors,
    floor_count: floors,
    height,
    height_m: height,
    floor_height: height / floors,
    development_height_override_m: undefined,
    building_fit: reset ? undefined : { version: 1, width, depth },
  };
  const entrance = props.pedestrian_building_entrance as Record<string, unknown> | undefined;
  if (entrance?.automatic && entrance.sourceVariantId === rule.variant && typeof entrance.yM === 'number') {
    const old = readFit(props);
    const plot = fitPlot(fit);
    result.pedestrian_building_entrance = {
      ...entrance,
      referenceWidthM: plot.width,
      referenceDepthM: plot.depth,
      ...(rule.xBands && typeof entrance.xM === 'number'
        ? { xM: moveEntrance(entrance.xM, rule.xOrigin ?? 0, rule.xBands, rule.width, old?.width ?? 1, width) }
        : {}),
      yM: rule.zBands
        ? -moveEntrance(-entrance.yM, rule.zOrigin ?? 0, rule.zBands, rule.depth, old?.depth ?? 1, depth)
        : entrance.yM + (Math.sign(entrance.yM) * rule.depth * (depth - (old?.depth ?? 1))) / 2,
    };
  }
  return result;
}

// Keep the source programme immutable. Quantities inferred from a changed floor
// plate are estimates, never a count of as-built suites or new zoning permission.
export function authoredEstimate(p: SiteZoneProperties) {
  const rule = authored.find(
    (r) =>
      r.asset === p.pick_place_asset &&
      r.variant === p.development_selected_variant_id &&
      r.revision === p.pick_place_model_revision,
  );
  const floors = p.floor_count;
  if (
    !rule ||
    p.building_fit != null ||
    p.native_home_plot ||
    p.building_geometry_basis !== 'placement_plot' ||
    (p.building_footprint_scale ?? 1) !== 1 ||
    typeof floors !== 'number' ||
    floors !== p.floors ||
    !Number.isInteger(floors) ||
    floors === rule.native ||
    floors < rule.min ||
    floors > rule.max ||
    (rule.supported.length && !rule.supported.includes(floors))
  )
    return;
  const h = rule.height + rule.pitch * (floors - rule.native);
  if (
    ![p.height_m, p.height, p.development_height_override_m].every(
      (v) => typeof v === 'number' && Math.abs(v - h) < 0.05,
    )
  )
    return;
  return fittedQuantities({ rule: { ...rule, key: 'authored' }, width: 1, depth: 1, floors });
}

type QuantityFit = Omit<DesignFit, 'rule'> & {
  rule: Pick<FitRule, 'key' | 'native' | 'variant' | 'revision' | 'podium'> & { fixedHomes?: boolean };
};
export function fittedQuantities(fit: QuantityFit) {
  const { rule, width, depth, floors } = fit;
  const base = catalogueBuildingQuantity(rule.variant, rule.revision);
  if (!base) return;
  const area = base.gross_floor_area_m2 ?? base.estimated_gross_floor_area_m2;
  const extra = floors - rule.native;
  const factor = width * depth;
  const plate =
    rule.variant === 'brick_podium_glass_tower'
      ? 35 * 26
      : rule.variant === 'vancouverism_classic'
        ? 32 * 26
        : rule.key === 'timber'
          ? 12.8 * 17
          : area && area / rule.native;
  const bounds =
    base.estimated_dwellings_range ?? (base.dwellings != null ? [base.dwellings, base.dwellings] : undefined);
  const keepHomes = rule.fixedHomes || base.dwellings === 1;
  const singleEstimate = bounds?.[0] === 1 && bounds[1] === 1;
  const unitsFactor =
    rule.native > rule.podium ? (factor * (floors - rule.podium)) / (rule.native - rule.podium) : factor;
  return {
    variant_id: rule.variant,
    revision: rule.revision,
    estimated_gross_floor_area_m2: area && plate ? Math.round((area + extra * plate) * factor) : undefined,
    dwellings: keepHomes ? base.dwellings : undefined,
    gross_floor_area_m2: undefined,
    estimated_dwellings_range: keepHomes
      ? undefined
      : singleEstimate
        ? bounds
        : bounds?.map((n) => (n > 0 ? Math.max(1, Math.round(n * unitsFactor)) : 0)),
    source_title:
      bounds?.[1] && !keepHomes
        ? 'Estimate from adjusted floor plates and storeys. Confirm dwelling yield against a suite layout.'
        : 'Floor area estimated from the original programme and adjusted dimensions.',
  };
}
