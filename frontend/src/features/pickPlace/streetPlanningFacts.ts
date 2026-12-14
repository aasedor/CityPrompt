import streetCatalogue from '@/data/streetPathArchetypes.json';
import type { SiteZone } from '@/types';
import { planningAreaM2 } from './planningArea';
import { formatDistance, polylineLength } from '@/components/viewer/mapEngine/geoUtils';
import { resolvePilotStreetSectionProfile } from '@/components/viewer/globe/streetSectionProfiles';
import { nativeStreetPilotForZone } from '@/components/viewer/globe/nativeStreetPilot';
import { classifyCalgaryAsset } from '@/features/calgaryCatalogue/guide';
import { parsePersistedCenterline } from '@/utils/roadGeometry';
import { fnv1aHash } from '@/utils/seededRandom';
import { readCustomSection, type SectionBand } from './customStreetSection';
import { isFixedNativeScene } from './fixedNativeScene';
import { CATALOGUE_ASSETS } from './assetRegistry';
import { streetAssetForZone } from './streetPlacement';
import { quantityNumber } from './catalogueBuildingQuantities';
import type { PlanningSummary } from './PlanningInformation';

// The picker applies exact-variant browsing corrections after creating the route templates.
const routeGroups = new Map(CATALOGUE_ASSETS.filter(asset => asset.kind === 'street')
  .map(asset => [asset.model.variantId, asset.calgaryGuide.groupId]));

const streetReferences = new Map(streetCatalogue.archetypes.map(row => [row.id, row]));
const referenceRoles: Record<string, string> = {
  urban_vehicular_bridge: 'Road bridge', landmark_signature_bridge: 'Road bridge', transit_priority_bridge: 'Transit bridge',
  rail_transit_viaduct: 'Rail bridge', urban_pedestrian_footbridge: 'Footbridge',
  landscape_park_pedestrian_bridge: 'Footbridge', dedicated_cycle_bridge: 'Cycle bridge',
  shared_cycle_pedestrian_bridge: 'Walking and cycling bridge', bow_river_pathway: 'Pathway',
  high_speed_rail_corridor: 'Rail corridor', elevated_rail_transit_corridor: 'Rail corridor',
  skytrain_elevated_corridor: 'Rail corridor', amsterdam_gracht: 'Canal street',
  road_diet_complete_street: 'Complete street', montreal_plateau_residential_rue: 'Residential street',
  speed_hump_local_street: 'Local street', high_entry_angle_right_turn: 'Intersection',
  protected_intersection_diagram: 'Intersection', barcelona_passatge: 'Pedestrian route',
  bicycle_shared_space: 'Shared street', custom_streets_pathways: 'Custom street or pathway',
  traffic_calmed_local_street: 'Local street', raised_crossing_collector: 'Collector', refuge_island_arterial: 'Arterial',
  school_street: 'School street', neighborhood_greenway: 'Neighbourhood greenway',
  main_street_complete: 'Main street', neighborhood_main_street: 'Main street', inglewood_main_street: 'Main street',
  london_mews_lane: 'Mews lane', toronto_laneway: 'Laneway', vancouver_back_lane: 'Laneway',
  floating_bus_stop_transit_street: 'Transit street', toronto_streetcar_street: 'Transit street',
  woonerf_shared_street: 'Shared street', scenic_parkway: 'Parkway',
};

const designClasses: Record<string, string> = {
  local: 'Local street', collector: 'Collector', arterial: 'Arterial', freeway: 'Skeletal road', alley: 'Alley',
};

export type TrafficEntry = {
  kind: 'signal' | 'study' | 'count' | 'daily';
  location: string;
  period: string;
  value: number;
  green?: number;
  source?: string;
  section: number;
};

function readTraffic(value: unknown, section: number): TrafficEntry | undefined {
  if (!value || typeof value !== 'object') return;
  const entry = value as Partial<TrafficEntry>;
  if (entry.section !== section || typeof entry.location !== 'string' || !entry.location.trim()
    || typeof entry.period !== 'string' || !entry.period.trim() || typeof entry.value !== 'number'
    || !Number.isFinite(entry.value) || entry.value < 0) return;
  if (entry.kind === 'signal') {
    if (entry.value <= 0 || typeof entry.green !== 'number' || !(entry.green > 0 && entry.green <= 100)) return;
  } else if (!entry.kind || !['count', 'study', 'daily'].includes(entry.kind)
      || typeof entry.source !== 'string' || !entry.source.trim()) return;
  return entry as TrafficEntry;
}

function addTraffic(summary: PlanningSummary, entry: TrafficEntry) {
  const labels = { signal: 'Estimated approach capacity', study: 'Study capacity', count: 'Observed traffic', daily: 'Average weekday traffic' };
  const vehicles = entry.kind === 'signal' ? entry.value * entry.green! / 100 : entry.value;
  const rows = entry.kind === 'daily' ? summary.details : summary.facts;
  const rate = `${entry.kind === 'signal' ? '≈ ' : ''}${quantityNumber.format(vehicles)} veh/${entry.kind === 'daily' ? 'day' : 'h'}`;
  rows.push({ label: labels[entry.kind], value: `${rate} · ${entry.location} · ${entry.period}` });
  if (entry.kind === 'signal') {
    summary.details.push({ label: 'Signal scenario', value: `${quantityNumber.format(entry.value)} veh/h of green × ${entry.green}% effective green`,
      href: 'https://ops.fhwa.dot.gov/publications/fhwahop08024/chapter3.htm' });
  } else {
    summary.details.push({ label: 'Traffic source and date', value: entry.source! });
  }
}

function bandInputs(bands: SectionBand[]) {
  return bands.map(band => [band.type, band.width, band.direction, Boolean(band.turn)]);
}

export function streetPlanningFacts(zone: SiteZone) {
  const summary: PlanningSummary = { facts: [], details: [] };
  const props = zone.properties ?? {};
  const parent = String(props.road_archetype_id ?? '');
  if (isFixedNativeScene(props)) {
    const area = planningAreaM2(zone.coordinates);
    summary.facts.push({ label: 'Design type', value: referenceRoles[parent] ?? 'Fixed street scene' });
    if (Number.isFinite(area) && area > 0) summary.facts.push({ label: 'Drawn placement area', value: `${quantityNumber.format(area)} m²` });
    return { summary, section: 0, roadTraffic: false, traffic: undefined };
  }
  const custom = readCustomSection(props);
  const asset = streetAssetForZone(zone);
  const profile = (asset || custom || props.road_archetype_id) ? resolvePilotStreetSectionProfile(zone) : null;
  const native = nativeStreetPilotForZone(zone, true);
  const program = native?.program;
  const variant = String(props.road_selected_variant_id ?? '');
  const reference = streetReferences.get(parent);
  const modes = new Set<string>(reference?.transportModes);
  const assigned = (asset && routeGroups.get(asset.model.variantId)) ?? asset?.calgaryGuide.groupId;
  const group = assigned && assigned !== 'street_other' ? assigned
    : classifyCalgaryAsset('street_pathway', reference ?? { id: parent }).groupId;
  const route = parsePersistedCenterline(props.plan_centerline);
  const bands = profile?.bands ?? [];
  const width = custom?.rightOfWay ?? profile?.targetRowM ?? asset?.sectionWidth ?? props.width ?? profile?.rowM;
  const path = program?.adapter === 'narrow-pathway-v1' || parent === 'multi_use_trail'
    || parent === 'bow_river_pathway';
  const bridge = program?.bridge;
  const rail = program?.adapter === 'elevated-rail-v1' || program?.adapter === 'elevated-station-v1'
    || variant === 'student_lrt_right_of_way_v1' || variant === 'student_high_speed_rail_line_v1';
  const canal = program?.adapter === 'canal-v005-v1';
  const transit = program?.adapter === 'brt-v004-v1' || variant === 'student_grass_tram_avenue_v1';
  const nativeCount = typeof props.lane_count === 'number' && Number.isInteger(props.lane_count) && props.lane_count >= 0
    ? props.lane_count : undefined;
  const travel = bands.filter(b => ['travel_lane', 'lane'].includes(b.sourceType));
  // Native carriageways may be single continuous surfaces across several lanes.
  const uniform = !custom?.stations?.some(station => station.bands.filter(b => b.type === 'travel_lane' && !b.turn).length
    !== custom.bands.filter(b => b.type === 'travel_lane' && !b.turn).length);
  const count = custom ? custom.bands.filter(b => b.type === 'travel_lane' && !b.turn).length
    : native ? nativeCount : travel.length;
  const nonMotor = !custom && !native && modes.size > 0 && !modes.has('automobile');
  const activeOnly = nonMotor && !modes.has('transit') && !modes.has('rail');
  const diagram = !custom && parent.endsWith('_diagram');
  const roadTraffic = !diagram && !nonMotor && !path && !rail && !canal && (!bridge || bridge.trafficKind === 'road')
    && (bands.some(b => b.sourceType === 'alley') || (count === undefined ? travel.length > 0 || bands.some(b => b.sourceType === 'shared_lane') : count > 0));
  // A reference can establish a design function without establishing a municipal road class.
  const design = referenceRoles[parent] ?? (group === 'transit' || bands.some(b => b.sourceType === 'transit_lane') ? 'Transit corridor'
    : group === 'intersection' ? 'Intersection'
    : group === 'calming' ? 'Traffic calming'
    : activeOnly && modes.size === 1 && (modes.has('bicycle') || modes.has('cycling')) ? 'Cycle route'
    : activeOnly && modes.size === 1 && modes.has('walking') ? 'Pedestrian route'
    : activeOnly ? 'Walking and cycling'
    : group === 'active' && modes.has('automobile') ? 'Street with cycling facilities'
    : group === 'active' ? 'Walking and cycling'
    : bands.some(b => b.sourceType === 'shared_lane') ? 'Shared street'
    : roadTraffic ? 'Mixed-traffic street' : reference?.title);
  const concept = variant === 'landmark_signature_bridge_v2' ? 'Road bridge'
    : variant === 'student_main_street_v1' ? 'Main street'
    : variant === 'student_market_street_v1' ? 'Pedestrian street'
    : designClasses[group] ?? design;
  const role = diagram ? 'Street design diagram' : path ? 'Pathway' : rail ? 'Rail corridor' : canal ? 'Canal'
    : bridge ? (bridge.trafficKind === 'road' ? 'Road bridge' : bridge.trafficKind === 'rail' ? 'Rail bridge' : 'Active travel bridge')
    : transit ? 'Transit corridor' : custom ? 'Custom cross-section' : concept;
  if (role) summary.facts.push({ label: profile?.manualSection && !custom ? 'Road classification' : 'Design type', value: role });
  const laneText = !uniform ? 'Lane count varies' : roadTraffic && count ? `${count} travel ${count === 1 ? 'lane' : 'lanes'}` : undefined;
  const widthText = Number.isFinite(width) && width && width > 0 ? `${Number(width.toFixed(2))} m` : undefined;
  const length = route ? polylineLength(route) : 0;
  const sectionValue = [widthText, laneText].filter(Boolean).join(' · ');
  if (sectionValue) summary.facts.push({ label: profile?.manualSection || custom ? 'Right-of-way' : 'Section width', value: sectionValue });
  const features = new Set<string>();
  if (!rail && !canal && !bridge && !path) {
    if (bands.some(b => b.kind === 'sidewalk' && !/furniture/i.test(b.label))) features.add('Sidewalk');
    if (modes.size === 1 && modes.has('walking') && !custom && !native) features.add('Walking route');
    else if (bands.some(b => b.kind === 'path' || ['mup','multi_use_pathway'].includes(b.sourceType))) features.add('Shared path');
    if (bands.some(b => b.kind === 'cycle')) features.add('Cycling');
    if (bands.some(b => b.sourceType === 'transit_lane' || /bus lane/i.test(b.label))) features.add('Transit lane');
    if (bands.some(b => b.kind === 'parking')) features.add('Parking');
    if (bands.some(b => ['turn_lane','turn'].includes(b.sourceType)) || custom?.bands.some(b => b.turn)) features.add('Turn lane');
  }
  if (features.size) summary.facts.push({ label: custom?.stations?.length ? 'Base section' : 'Street features', value: [...features].join(' · ') });
  if (length > 0) {
    const rows = summary.facts.length < 3 ? summary.facts : summary.details;
    rows.push({ label: 'Route length', value: formatDistance(length) });
  }
  if (asset?.properties.road_standard_citation) summary.details.push({ label: 'Section source', value: String(asset.properties.road_standard_citation) });
  if (custom) summary.details.push({ label: 'Band widths', value: bands.map(b => `${b.label} ${Number(b.widthM.toFixed(2))} m`).join(' · ') });
  const section = fnv1aHash(JSON.stringify([zone.id, parent, variant, width, count, route ?? zone.coordinates,
    props.connect_to_public_road, props.road_public_target, custom && bandInputs(custom.bands), custom?.stations?.map(station => [station.at, bandInputs(station.bands)])]));
  const traffic = roadTraffic ? readTraffic(props.planning_traffic, section) : undefined;
  if (roadTraffic && props.planning_traffic && !traffic) {
    summary.notes = ['Saved traffic data needs review after a section or route change. Enter the assumptions for this location again.'];
  }
  if (traffic) addTraffic(summary, traffic);
  return { summary, traffic, section, roadTraffic };
}
