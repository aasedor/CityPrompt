import catalogueQuantities from '@/data/catalogueBuildingQuantities.json';

type CatalogueBuildingQuantity = {
  variant_id: string;
  revision: string;
  requires_placement_plot?: boolean;
  superseded_native_storeys?: number;
  gross_floor_area_m2?: number | null;
  dwellings?: number | null;
  estimated_gross_floor_area_m2?: number;
  estimated_dwellings_range?: readonly number[];
  source_title?: string;
};

const records: readonly CatalogueBuildingQuantity[] = catalogueQuantities.records;
const quantitiesByModel = new Map(records.map(record => [
  `${record.variant_id}:${record.revision}`, record,
]));

export function catalogueBuildingQuantity(variantId: string, revision: string | null) {
  return revision ? quantitiesByModel.get(`${variantId}:${revision}`) : undefined;
}

export const quantityNumber = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 0 });

export function formatDwellingRange([minimum, maximum]: readonly number[]) {
  const lower = quantityNumber.format(minimum);
  return minimum === maximum ? lower : `${lower}–${quantityNumber.format(maximum)}`;
}
