import parkCatalogue from '@/data/openSpaceArchetypes.json';
import { fittedSite } from '../designCreator/parkSite';
import { parkLayout } from '../designCreator/parkLayout';
import { validDesign } from '../designCreator/design';
import type { SiteZone } from '@/types';
import { resolveParkGroundGuideFit } from '@/components/viewer/globe/parkGroundTexture';
import { parkOutlineDimensions } from './parkOutline';
import { planningAreaM2 } from './planningArea';
import { metersPerDegLon, METERS_PER_DEG_LAT } from '@/components/viewer/mapEngine/geoUtils';
import { zoningBounds } from '@/features/referenceLayers/zoningLabels';
import type { NeighborhoodParkLayout } from '@/components/viewer/globe/neighborhoodParkLayout';
import type { TrioLayout } from '@/components/viewer/globe/parkTrioLayout';
import type { ParkAccessPlan } from '@/components/viewer/globe/parkAccessConnections';
import { flexibleParkFitProblem } from '@/features/parks/flexibleParkFit';
import { readNativePark } from '@/features/parks/nativeParkRegistry';
import { matchPark, PARK_PROGRAMS } from '@/features/zoningCatalogue/matching';
import type { ZoneInspection } from '@/features/zoningCatalogue/types';
import type { PlaceAsset } from './assetRegistry';
import { quantityNumber } from './catalogueBuildingQuantities';
import { districtPlanningFacts } from './districtPlanningFacts';
import type { PlanningSummary } from './PlanningInformation';

const referenceParks = new Map(parkCatalogue.archetypes.map(row => [row.id, row]));

const parkTypes: Record<string, string> = {
  small_park: 'Pocket park',
  neighbourhood: 'Neighbourhood park',
  plazas: 'Plaza',
  linear: 'Linear park',
  gardens: 'Garden',
  play_sport: 'Play and recreation',
  regional: 'Destination park',
  water: 'Water feature',
  nature: 'Natural area',
};

function parkAmenities(zone: SiteZone, neighbourhood?: NeighborhoodParkLayout | null, trio?: TrioLayout | null) {
  const amenities = new Set<string>();
  if (neighbourhood) {
    if (neighbourhood.modules.some(module => module.kind === 'tower' || module.kind === 'swing')) amenities.add('Play equipment');
    if (neighbourhood.modules.some(module => module.kind === 'pavilion')) amenities.add('Pavilion');
    if (neighbourhood.loop.length >= 3) amenities.add('Walking loop');
    if (neighbourhood.lawn.length >= 3) amenities.add('Lawn');
    if (neighbourhood.trees.length) amenities.add('Trees');
    return [...amenities];
  }
  if (trio) {
    const sports: Partial<Record<TrioLayout['kind'], string>> = {
      basketball: 'Basketball court', tennis: 'Tennis courts', soccer: 'Soccer field',
    };
    const sport = sports[trio.kind];
    if (sport && trio.modules.length) amenities.add(sport);
    if (trio.paths.length) amenities.add(trio.paths.some(path => path.closed) ? 'Walking loop' : 'Paths');
    if (trio.trees.length) amenities.add('Trees');
    return [...amenities];
  }

  const native = readNativePark(zone);
  if (native) {
    if (native.layout.label !== 'Original layout' && native.layout.label !== 'Court only') amenities.add(native.layout.label);
    if (native.layout.routes.length > 0) amenities.add('Internal paths');
    return [...amenities];
  }
  if (zone.properties?.green_space_native_layout || zone.properties?.validation_fixed_fixture || zone.properties?.public_realm_fallback) return [];

  const bounds = zoningBounds(zone.coordinates);
  if (!bounds) return [];
  const [west, south, east, north] = bounds;
  const width = (east - west) * metersPerDegLon((south + north) / 2);
  const height = (north - south) * METERS_PER_DEG_LAT;
  if (width <= 0 || height <= 0) return [];
  const { guides } = resolveParkGroundGuideFit(zone, { width, height });
  for (const guide of guides) {
    if (guide.kind === 'tennis_court') amenities.add('Tennis courts');
    if (guide.kind === 'basketball_court') amenities.add('Basketball court');
    if (guide.kind === 'soccer_field') amenities.add('Soccer field');
    if (guide.kind === 'path_loop') amenities.add('Walking loop');
    if (guide.kind === 'track') amenities.add('Track');
  }
  return [...amenities];
}

interface ParkFactsInput {
  zones?: readonly SiteZone[];
  zone: SiteZone;
  asset?: PlaceAsset;
  district?: ZoneInspection;
  calgary?: boolean;
  neighbourhood?: NeighborhoodParkLayout | null;
  trio?: TrioLayout | null;
  access?: ParkAccessPlan;
}

export function parkPlanningFacts({ zone, zones=[], asset, district, calgary = false, neighbourhood, trio, access }: ParkFactsInput): PlanningSummary {
  const summary: PlanningSummary = { facts: [], details: [], notes: [] };
  const area = planningAreaM2(zone.coordinates);
  const reference = !asset ? referenceParks.get(String(zone.properties?.green_space_archetype_id ?? '')) : undefined;
  const design=zone.properties?.studio_design;
  const recipe=validDesign(design)&&design.kind==='park'?design:null;
  const frame=fittedSite(zone,zones);
  const fit=recipe&&frame?parkLayout(recipe,frame):undefined;
  const studio=recipe&&fit?{...recipe,trees:fit.trees.length,benches:fit.seats.length,
    beds:recipe.beds&&fit.beds.length>0,path:recipe.path==='loop'&&!fit.loop?'cross':recipe.path,
    landscape:fit.beds.length?recipe.landscape:undefined}:recipe;
  const type = studio?studio.name:neighbourhood ? 'Neighbourhood park' : asset ? parkTypes[asset.calgaryGuide.groupId] : reference?.title;
  const size = Number.isFinite(area) && area > 0 ? `${quantityNumber.format(area)} m²` : undefined;
  const dimensions = zone.coordinates.length>=3 ? parkOutlineDimensions(zone.coordinates) : undefined;
  const boundsLabel = dimensions && dimensions.width>0 && dimensions.depth>0
    ? `${Number(dimensions.width.toFixed(1))} × ${Number(dimensions.depth.toFixed(1))} m bounds` : undefined;
  const native = readNativePark(zone);
  const layout = native?.layout;
  // A larger parcel leaves the paths, courts and planting at their authored size.
  // Compare against the occupied envelope so original clearance is not counted as an edit.
  const enlarged = layout && dimensions && (
    dimensions.width > layout.occupiedWidthM + 0.05 || dimensions.depth > layout.occupiedDepthM + 0.05
  );
  const layoutLabel = enlarged ? `Fixed layout ${layout.widthM} × ${layout.depthM} m` : undefined;
  const areaFact = [type, size, boundsLabel, layoutLabel].filter(Boolean).join(' · ');
  if (areaFact) summary.facts.push({ label: type ? 'Type and drawn area' : 'Drawn park area', value: areaFact });

  if(fit?.entries.length)summary.facts.push({label:'Pedestrian connections',value:String(fit.entries.length)});
  if(studio)summary.facts.push({label:'Amenities',value:[
    studio.centre,studio.pathWidth+' m '+(studio.path==='loop'?'loop and crossing paths':studio.path==='curved'?'curved paths':'crossing paths'),
    studio.trees&&studio.trees+' trees',studio.benches&&studio.benches+' benches',studio.beds&&'flower beds',
    studio.landscape && studio.landscape.hedge!=='none' && studio.landscape.hedgeHeight+' cm '+studio.landscape.hedge+' hedges',
    studio.trees && studio.landscape?.treeForm==='boxed' && 'tree planters',
  ].filter(Boolean).join(' · ')});
  if (native?.layout.entrances.length) summary.details.push({
    label: 'Layout entrances', value: String(native.layout.entrances.length),
  });

  const candidate = asset && PARK_PROGRAMS[asset.id];
  const saved = zone.properties;
  const matches = asset && candidate && candidate.variantId === asset.model.variantId && candidate.revision === asset.model.revision
    && (!saved?.pick_place_model_revision || saved.pick_place_model_revision === candidate.revision)
    && (!saved?.green_space_selected_variant_id || saved.green_space_selected_variant_id === candidate.variantId)
    && (asset.properties.green_space_native_layout_id
      ? native?.layout.id === asset.properties.green_space_native_layout_id && native?.layout.contentRevision === candidate.revision
      : !saved?.green_space_native_layout && saved?.pick_place_model_revision === candidate.revision);
  const planned = matches && candidate.plannedAmenities && asset.properties.pick_place_flexible_park
    && asset.properties.pick_place_flexible_park === saved?.pick_place_flexible_park
    && !flexibleParkFitProblem(zone.coordinates, saved) ? candidate.plannedAmenities : undefined;
  const fixed = matches && !neighbourhood && !trio ? candidate.amenities : undefined;
  const fitted = asset || reference ? parkAmenities(zone, neighbourhood, trio) : [];
  const amenities = planned ?? [...new Set([...(fixed ?? []), ...fitted])];
  if (amenities.length) summary.facts.push({ label: planned ? 'Planned amenities' : 'Amenities', value: amenities.slice(0, 3).join(' · ') });
  if (amenities.length > 3) summary.details.push({ label: 'Additional amenities', value: amenities.slice(3).join(' · ') });
  if (matches && !district && candidate.review) summary.notes?.push(candidate.review);

  if (access?.status === 'connected' && access.connections.length) {
    const total = access.connections.length;
    const targets = [...new Set(access.connections.map(connection => connection.streetBand === 'sidewalk' ? 'sidewalk' : 'path'))];
    summary.facts.push({ label: 'Walking connections', value: `${total} modelled ${total === 1 ? 'link' : 'links'} to ${targets.join(' and ')}` });
  } else if (access?.status === 'blocked' || access?.status === 'unresolved') {
    summary.facts.push({ label: 'Walking connections', value: 'No walking link modelled' });
    if (access.reason) summary.notes?.push(access.reason);
  } else if (access?.status === 'explicit' && Array.isArray(zone.properties?.park_access_points)) {
    const entrances = zone.properties.park_access_points.length;
    summary.facts.push({ label: 'Authored access points', value: String(entrances) });
  }

  const screen = districtPlanningFacts(district, calgary, asset && matches
    ? check => matchPark(asset, check) : undefined, true, ['S-SPR', 'S-CS']);
  if (matches && candidate.assumption) summary.details.push({ label: 'Model programme', value: candidate.assumption });
  summary.facts.push(...screen.facts);
  summary.details.push(...screen.details);
  summary.notes?.push(...(screen.notes ?? []));
  return summary;
}
