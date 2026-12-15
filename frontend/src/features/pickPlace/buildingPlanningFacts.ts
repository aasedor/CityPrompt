import { calgaryGroup } from '@/features/calgaryCatalogue/guide';
import buildingCatalogue from '@/data/buildingArchetypes.json';
import { buildingEnvelope, validDesign } from '../designCreator/design';
import { footprintProgramSupports, footprintProgramTarget } from './buildingFootprintProgram';
import type { SiteZone } from '@/types';
import { planningAreaM2 } from './planningArea';
import { BUILDING_PROGRAMS, matchBuilding } from '@/features/zoningCatalogue/matching';
import type { ZoneInspection } from '@/features/zoningCatalogue/types';
import { authoredEstimate, editableFit, fittedQuantities, readFit, storeyLabel } from './catalogueFit';
import type { PlaceAsset } from './assetRegistry';
import { catalogueBuildingQuantity, formatDwellingRange, quantityNumber } from './catalogueBuildingQuantities';
import { districtPlanningFacts } from './districtPlanningFacts';
import type { PlanningSummary } from './PlanningInformation';

const exactMetres=(m:number)=>Number(m.toFixed(2));
const dimensionNumber = new Intl.NumberFormat('en-CA', { maximumFractionDigits: 1 });
const referenceTitles = new Map(buildingCatalogue.archetypes.map(row => [row.id, row.title]));
const useLabels: Record<string, string> = {
  residential: 'Residential',
  mixed_use: 'Mixed use',
  commercial: 'Commercial',
  commercial_office: 'Office',
  commercial_retail: 'Retail',
  office: 'Office',
  retail: 'Retail',
  hotel: 'Hotel',
  commercial_light: 'Commercial',
  industrial: 'Industrial',
  industrial_light: 'Light industry',
  industrial_heavy: 'Heavy industry',
  industrial_warehouse: 'Warehouse',
  recreational: 'Recreation',
  recreational_centre: 'Recreation centre',
  sports_arena: 'Sports venue',
  energy_infrastructure: 'Energy infrastructure',
  energy_renewable: 'Renewable energy',
  transit_hub: 'Transit hub',
  transit_station: 'Transit station',
  mobility_infrastructure: 'Transport infrastructure',
  institutional: 'Institutional',
  civic: 'Civic',
  parking: 'Parking',
};

function programmeUse(components: string[][]) {
  const uses = components.map(group => group[0]).filter(Boolean);
  if (!uses.length) return;
  if (uses.some(use => /Dwelling|Multi-Residential|Rowhouse|Cottage Housing|Manufactured Home/.test(use))) {
    return uses.length > 1 ? 'Mixed use' : 'Residential';
  }
  if (uses.includes('Hotel') && uses.includes('Indoor Recreation Facility')) return 'Hotel and waterpark';
  if (uses.includes('Health Care Service')) return 'Clinic and pharmacy';
  if (uses.includes('School Authority – School')) return 'School';
  if (uses.includes('Protective and Emergency Service')) return 'Emergency services';
  return uses.length === 1 ? uses[0].replace('Retail and Consumer Service', 'Retail') : 'Commercial';
}

function positive(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function count(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;
}

function exactPlacedQuantities(zone: SiteZone, asset: PlaceAsset, height: number | undefined, storeys: number | undefined) {
  const props = zone.properties ?? {};
  const revision = props.pick_place_model_revision;
  if (typeof revision !== 'string' || revision !== asset.model.revision || !asset.nativeDimensions
    || props.development_selected_variant_id !== asset.model.variantId
    || props.native_home_plot === true || (props.building_footprint_scale ?? 1) !== 1) return;
  const nativeStoreys = asset.storeyProgram?.nativeStoreys ?? asset.properties.floor_count ?? asset.properties.floors;
  if (!height || Math.abs(height - asset.nativeDimensions[2]) > 0.05 || storeys !== nativeStoreys) return;
  const quantities = catalogueBuildingQuantity(asset.model.variantId, revision);
  return quantities?.requires_placement_plot && props.building_geometry_basis !== 'placement_plot' ? undefined : quantities;
}

export function buildingPlanningFacts(zone: SiteZone, asset?: PlaceAsset, district?: ZoneInspection, calgary = false): PlanningSummary {
  const summary: PlanningSummary = { facts: [], details: [], notes: [] };
  const props = zone.properties ?? {};
  const exact = asset && props.pick_place_asset === asset.id && props.development_selected_variant_id === asset.model.variantId
    && props.pick_place_model_revision && props.pick_place_model_revision === asset.model.revision ? asset : undefined;
  const native = exact?.nativeDimensions;
  const height = positive(props.development_height_override_m ?? props.height_m ?? props.height ?? native?.[2]);
  const savedStoreys = count(props.floor_count ?? props.floors
    ?? exact?.storeyProgram?.nativeStoreys ?? exact?.properties.floor_count ?? exact?.properties.floors) || undefined;
  // The GLB never changed. Old fixed placements may contain the original catalogue typo.
  const previous = exact && catalogueBuildingQuantity(exact.model.variantId, exact.model.revision)?.superseded_native_storeys;
  const storeys = previous != null && savedStoreys === previous && exact?.storeyProgram?.mode === 'fixed_authored_assembly'
    && props.development_height_override_m == null && !props.native_home_plot && (props.building_footprint_scale ?? 1) === 1
    ? exact.storeyProgram.nativeStoreys : savedStoreys;
  const fit=exact && readFit(props);
  const design=exact && editableFit(exact,props);
  const estimate = fit ? fittedQuantities(fit) : exact && authoredEstimate(props);
  const quantities = estimate ?? (exact && !props.building_fit ? exactPlacedQuantities(zone, exact, height, storeys) : undefined);
  const programme = exact && BUILDING_PROGRAMS[exact.model.variantId];
  const programMatches = programme && props.pick_place_model_revision === programme.revision && !props.native_home_plot;
  const programmeLabel = programMatches && !programme.review ? programmeUse(programme.components) : undefined;
  const use = typeof props.development_type === 'string' ? props.development_type
    : zone.zone_type === 'residential' ? 'residential' : '';
  const repeating = asset?.reshapeMode === 'repeat_native' && props.native_home_plot === true
    && props.pick_place_asset === asset.id && props.development_selected_variant_id === asset.model.variantId;
  const useLabel = useLabels[use] ?? (use.startsWith('residential_') ? 'Residential' :
    use.startsWith('institutional_') ? 'Institutional' : repeating ? 'Residential' : programmeLabel);
  const residential = useLabel === 'Residential' || useLabel === 'Mixed use';
  const housing = residential || !use;
  const dwellings = housing ? quantities?.dwellings : undefined;
  const range = housing ? quantities?.estimated_dwellings_range : undefined;
  const recorded = residential || (!use && dwellings != null) ? count(props.unit_count) : undefined;
  const yieldText = recorded !== undefined ? `${quantityNumber.format(recorded)} recorded ${recorded === 1 ? 'dwelling' : 'dwellings'}`
    : dwellings != null && (dwellings > 0 || residential) ? `${quantityNumber.format(dwellings)} modelled ${dwellings === 1 ? 'dwelling' : 'dwellings'}`
    : range?.length === 2 && range[1] > 0 ? `${formatDwellingRange(range)} estimated ${range[1] === 1 && range[0] === 1 ? 'dwelling' : 'dwellings'}` : undefined;
  const screenProgramme = programMatches && (!use || useLabel === programmeLabel);
  const draft = props.studio_design;
  const studio = validDesign(draft) && draft.kind === 'building' ? draft : null;
  const studioUse=studio?studio.use[0].toUpperCase()+studio.use.slice(1):undefined;
  if (studio) {
    const form = studio.version === 2 ? studio.form : undefined;
    const type = form === 'observation tower' ? 'Observation tower' : form === 'sculpted' ? 'Custom sculpted form' : form === 'garden court'
      ? 'Stepped garden court with roof terraces' : studio.roof + ' roof';
    summary.facts.push({label:'Building type',value:studio.name+' · '+type});
  }
  const useAndYield = [studioUse??useLabel, yieldText].filter(Boolean).join(' · ');
  if (useAndYield) summary.facts.push({ label: yieldText && useLabel ? 'Use and yield' : yieldText ? 'Housing yield' : 'Use', value: useAndYield });

  const size = [storeys && `${storeys} ${storeys === 1 ? 'storey' : 'storeys'}`, height && `${design ? exactMetres(height) : dimensionNumber.format(height)} m high`]
    .filter(Boolean).join(' · ');
  if (size) {
    const program = exact?.footprintProgram;
    const scaled = program && program.editable !== false && footprintProgramSupports(program, props.building_footprint_scale ?? 1)
      ? footprintProgramTarget(program, props.building_footprint_scale ?? 1) : undefined;
    const width = design ? design.rule.width * design.width : scaled?.widthM;
    const depth = design ? design.rule.depth * design.depth : scaled?.depthM;
    const footprint=width && depth ? `${exactMetres(width)} × ${exactMetres(depth)} m`
      : depth ? `${exactMetres(depth)} m deep` : undefined;
    summary.facts.push({label:'Size',value:[size,footprint].filter(Boolean).join(' · ')});
  }
  if (exact) summary.details.push({label:'Storeys',value:storeyLabel(exact)});

  const area = planningAreaM2(zone.coordinates);
  const isPlacement = props.building_geometry_basis === 'placement_plot' || Boolean(native) || props.native_home_plot === true
    || props.validation_fixed_fixture === true || props.native_plot_axes === true || Boolean(props.validation_native_url);
  const showArea = !asset && !(summary.facts.length >= 2 && positive(props.gross_floor_area_m2) && district);
  if (positive(area)) (showArea ? summary.facts : summary.details).push({
    label: isPlacement ? 'Drawn placement area' : zone.zone_type === 'building' ? 'Drawn building area' : 'Drawn zone area',
    value: `${quantityNumber.format(area)} m²`,
  });
  const recordedGfa = positive(props.gross_floor_area_m2);
  const catalogueGfa = positive(quantities?.gross_floor_area_m2 ?? quantities?.estimated_gross_floor_area_m2);
  const gfa = recordedGfa ?? catalogueGfa ?? (studio && storeys === studio.storeys
    && (props.building_footprint_scale ?? 1) === 1 && props.development_height_override_m == null
    ? buildingEnvelope(studio).gfa : undefined);
  if (gfa !== undefined) summary.facts.push({
    label: recordedGfa !== undefined ? 'Recorded gross floor area' : quantities?.gross_floor_area_m2 != null
      ? 'Catalogue gross floor area' : 'Estimated gross floor area',
    value: `${quantityNumber.format(gfa)} m²`,
  });
  if (catalogueGfa && asset && recordedGfa === undefined) {
    const referenceArea = positive(asset.referenceLotAreaM2);
    if (referenceArea) summary.details.push({ label: 'Estimated FAR on reference lot',
      value: `${(catalogueGfa / referenceArea).toFixed(2)} on ${quantityNumber.format(referenceArea)} m²` });
  }
  if (!asset && !useAndYield) {
    const title = referenceTitles.get(String(props.development_archetype_id ?? props.building_archetype_id ?? ''));
    if (title) summary.facts.unshift({ label: 'Design reference', value: title });
  }
  if (repeating) summary.notes?.push('The number of homes depends on how many complete models fit the plot.');
  if (programMatches && programme.form && !useAndYield) {
    summary.facts.unshift({ label: 'Building type', value: programme.form });
  } else if (exact && !useAndYield) {
    const group = calgaryGroup(exact.calgaryGuide);
    if (group && group.domain === 'building' && group.id !== 'mixed') {
      summary.facts.unshift({ label: 'Catalogue category', value: group.label });
    }
  }
  if (!estimate && screenProgramme && programme.assumption) summary.details.push({ label: 'Model programme', value: programme.assumption });
  if (screenProgramme && !district) {
    const review = programme.review ?? programme.siteReview;
    if (review) summary.notes?.push(review);
  }
  if (screenProgramme && programme.conditions) summary.notes?.push(...programme.conditions);
  const source = recorded !== undefined && range?.[1] ? undefined : quantities?.source_title;
  if (source) summary.notes?.push(source);
  if (!source && (quantities?.estimated_gross_floor_area_m2 || (recorded === undefined && range && range[1] > 0))) {
    summary.notes?.push(range && range[1] > 0 && recorded === undefined
      ? 'Estimates use modelled floor plates and typical dwelling sizes.'
      : 'Estimated floor area uses modelled floor plates.');
  }
  const screen = districtPlanningFacts(district, calgary, asset && screenProgramme
    ? candidate => matchBuilding(asset, candidate, programme, height ?? null) : undefined, false,
    programmeLabel === 'Mixed use' ? ['MU-1', 'MU-2'] : calgaryGroup(asset?.calgaryGuide)?.districts);
  summary.facts.push(...screen.facts);
  summary.details.push(...screen.details);
  summary.notes?.push(...(screen.notes ?? []));
  return summary;
}
