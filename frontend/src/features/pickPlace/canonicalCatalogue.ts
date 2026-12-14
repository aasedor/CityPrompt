import {
  BUILDING_AESTHETIC_OPTIONS_V2, OPENSPACE_AESTHETIC_OPTIONS_V2, ROADWAY_AESTHETIC_OPTIONS_V2, SAVED_BUILDING_AESTHETIC_OPTIONS, SAVED_OPENSPACE_AESTHETIC_OPTIONS, SAVED_ROADWAY_AESTHETIC_OPTIONS,
  type AestheticOption, type ArchetypeVariant,
} from '@/components/viewer/aestheticCatalog';
import { buildAestheticSelectionProps } from '@/components/viewer/aestheticSelection';
import { calgaryGroup, classifyCalgaryVariant, type CatalogueDomain } from '@/features/calgaryCatalogue/guide';
import type { SiteZoneProperties, SiteZoneType } from '@/types';
import { CATALOGUE_ASSETS, FLEXIBLE_PARK_ASSETS, MANUAL_STREET_ASSETS, PATHWAY_ASSETS, MODULAR_BRIDGE_ASSETS, OCTOBER_BUILDING_ASSETS, COMMUNITY_BUILDING_ASSETS, FINAL_FIVE_BUILDING_ASSETS, LOCAL_TOWER_ASSETS, isPlaceable, hasDrawnBridgeReplacement, type CatalogueAsset } from './assetRegistry';
import starter from '@/data/classroomStarter.json';
import validation from '@/data/validationCatalogue.json';
import expansion from '@/data/classroomExpansion.json';
import { catalogueStyleIds, catalogueStyleLabel } from './catalogueFacets';
import { cataloguePresentationFor } from './cataloguePresentation';
import { lessonForChoice, teachingSearchTerms } from '@/features/catalogueLearning/teaching';
import { CLAUDE_FIVE_TRIAL_ASSETS, PARKADE_BUILDING_ASSETS, PARKADE_TRIAL_ASSETS, COURT_ONLY_SPORT_ASSETS, LOCAL_NATIVE_PARK_ASSETS, LOCAL_RESTORED_BUILDING_ASSETS, validationEntriesForBuild } from './assetRegistry';
import { localNativeParkLayouts } from '@/features/parks/nativeParkRegistry';
import { LOCAL_CLAUDE_ASSETS } from './claudeAssetLocalTrial';
import { LOCAL_DELIVERY_BUILDINGS, LOCAL_TEACHING_BUILDINGS } from './localTeachingBuildings';
import { CIVIC_DESTINATION_ASSETS } from './civicDestinations';
import { CLAUDE_BUILDING_RELEASE_ASSETS } from './claudeBuildingRelease';
import { PUBLIC_REALM_RELEASE_ASSETS } from './publicRealmRelease';
import { groupCourtCatalogueChoices } from './courtCatalogueGroups';

export interface CanonicalChoice {
  id: string; domain: CatalogueDomain; option: AestheticOption;
  placements: CatalogueAsset[];
  groupedVariants?: boolean;
}
export const CANONICAL_DOMAINS = {
  building: BUILDING_AESTHETIC_OPTIONS_V2,
  park_plaza: OPENSPACE_AESTHETIC_OPTIONS_V2,
  street_pathway: ROADWAY_AESTHETIC_OPTIONS_V2,
};

/** Reference photography is presentation metadata; it cannot change which
 * exact model, dimensions, or revision is placed. Preserve the full reference
 * lookup before the inspector's validation-only variant filtering. */
const REFERENCE_DOMAINS = {
  building: SAVED_BUILDING_AESTHETIC_OPTIONS,
  park_plaza: SAVED_OPENSPACE_AESTHETIC_OPTIONS,
  street_pathway: SAVED_ROADWAY_AESTHETIC_OPTIONS,
};
function referenceImage(domain: CatalogueDomain, archetypeId: string, variantId: string, fallback: string) {
  const source = REFERENCE_DOMAINS[domain].find(option => option.id === archetypeId);
  return source?.variants?.find(variant => variant.id === variantId)?.thumbnailUrl
    || source?.catalogCardImageUrl || source?.photoUrl || fallback;
}

/** References own discovery; the runtime registry alone owns detailed placement readiness. */
export function catalogueChoices(domains = CANONICAL_DOMAINS, assets = CATALOGUE_ASSETS): CanonicalChoice[] {
  const choices: CanonicalChoice[] = [];
  const ids = new Set<string>();
  for (const [domain, options] of Object.entries(domains) as [CatalogueDomain, AestheticOption[]][]) {
    for (const option of options) {
      const id = `${domain}:${option.id}`;
      if (!option.id || ids.has(id)) throw new Error(`Duplicate or empty canonical catalogue ID: ${id}`);
      if (!option.label || !option.photoUrl || calgaryGroup(option.calgaryGuide)?.domain !== domain) {
        throw new Error(`Incomplete canonical catalogue entry: ${id}`);
      }
      const variants = option.variants ?? [];
      if (variants.some(v => !v.id || !v.label) || new Set(variants.map(v => v.id)).size !== variants.length) {
        throw new Error(`Invalid canonical variants: ${id}`);
      }
      ids.add(id);
      const parentKey = domain === 'building' ? 'development_archetype_id' : domain === 'park_plaza' ? 'green_space_archetype_id' : 'road_archetype_id';
      choices.push({ id, domain, option, placements: assets.filter(asset => isPlaceable(asset) && asset.properties[parentKey] === option.id) });
    }
  }
  return choices.sort((a, b) => Number(b.placements.length > 0) - Number(a.placements.length > 0));
}
interface CatalogueRosterEntry {
  domain: string; archetype_id: string; variant_id: string; placement_id: string;
}

/** A missing registration must not prevent the other designs from loading.
 * Native upgrades may rename placement IDs, but must retain the exact design. */
export function resolveCatalogueRoster(entries: CatalogueRosterEntry[], assets = CATALOGUE_ASSETS) {
  const choices: CanonicalChoice[] = [];
  const unavailable: CatalogueRosterEntry[] = [];
  for (const entry of entries) {
    const domain = entry.domain === 'building' ? 'building' : entry.domain === 'park' ? 'park_plaza'
      : entry.domain === 'street' ? 'street_pathway' : undefined;
    if (!domain) { unavailable.push(entry); continue; }
    const parentKey = domain === 'building' ? 'development_archetype_id'
      : domain === 'park_plaza' ? 'green_space_archetype_id' : 'road_archetype_id';
    const zoneType = domain === 'building' ? 'building' : domain === 'park_plaza' ? 'green_space' : 'road';
    const matches = assets.filter(asset => isPlaceable(asset)
      && (asset.kind === 'street' ? zoneType === 'road' : asset.zoneType === zoneType)
      && asset.properties[parentKey] === entry.archetype_id && asset.model.variantId === entry.variant_id);
    const asset = matches.find(candidate => candidate.id === entry.placement_id) ?? matches[0];
    if (!asset) { unavailable.push(entry); continue; }
    const source = CANONICAL_DOMAINS[domain].find(option => option.id === entry.archetype_id);
    // Expansion variants already have exact runtime registrations, but their
    // parent can be absent from the validation-only inspector catalogue.
    // Restore browsing tags alone: never revive the parent's other variants,
    // presets, floor counts, references, or runtime eligibility.
    const styleSource = source ?? (domain === 'building' ? SAVED_BUILDING_AESTHETIC_OPTIONS.find(option => option.id === entry.archetype_id) : undefined);
    // RLASM buildings and native streets carry the exact candidate's locked reference.
    // Legacy parent photography can point at a retired variant image.
    const photoUrl = (domain === 'building' && asset.model.method === 'RLASM 6.1')
      || (domain === 'street_pathway' && asset.model.method === 'native_street_modules_v1')
      || LOCAL_CLAUDE_ASSETS.some(local => local.id === asset.id)
      || PUBLIC_REALM_RELEASE_ASSETS.some(release => release.id === asset.id)
      ? asset.thumbnail : referenceImage(domain, entry.archetype_id, entry.variant_id, asset.thumbnail);
    choices.push({ id: `${domain}:${entry.archetype_id}:${entry.variant_id}`, domain, placements: [asset], option: {
      ...source, categoryId: styleSource?.categoryId, generationTags: styleSource?.generationTags,
      id: entry.archetype_id, label: asset.label, description: asset.description,
      photoUrl, calgaryGuide: asset.calgaryGuide, propertyPresets: asset.properties,
      variants: [{ id: entry.variant_id, label: asset.label, thumbnailUrl: photoUrl }],
    } });
  }
  return { choices, unavailable };
}

// Local validation roster: no legacy variants or generic massing fallbacks in discovery.
const resolvedRoster = resolveCatalogueRoster([...validationEntriesForBuild(import.meta.env.PROD), ...expansion.entries,
  ...COURT_ONLY_SPORT_ASSETS.filter(isPlaceable).map(asset => ({ domain: 'park',
    archetype_id: String(asset.properties.green_space_archetype_id),
    variant_id: asset.model.variantId, placement_id: asset.id })),
  ...[...LOCAL_CLAUDE_ASSETS.filter(asset =>
    !CLAUDE_BUILDING_RELEASE_ASSETS.some(release => release.id === asset.id)
    && !PUBLIC_REALM_RELEASE_ASSETS.some(release => release.zoneType === asset.zoneType && release.model.variantId === asset.model.variantId)),
  ...PUBLIC_REALM_RELEASE_ASSETS.filter(asset => !hasDrawnBridgeReplacement(asset))].map(asset => ({
    domain: asset.zoneType === 'building' ? 'building' : asset.zoneType === 'road' ? 'street' : 'park',
    archetype_id: String(asset.properties.development_archetype_id ?? asset.properties.road_archetype_id ?? asset.properties.green_space_archetype_id),
    variant_id: asset.model.variantId, placement_id: asset.id,
  })),
  ...[...LOCAL_TEACHING_BUILDINGS, ...LOCAL_DELIVERY_BUILDINGS, ...LOCAL_RESTORED_BUILDING_ASSETS, ...OCTOBER_BUILDING_ASSETS, ...COMMUNITY_BUILDING_ASSETS, ...FINAL_FIVE_BUILDING_ASSETS, ...CLAUDE_FIVE_TRIAL_ASSETS, ...PARKADE_BUILDING_ASSETS, ...PARKADE_TRIAL_ASSETS, ...CLAUDE_BUILDING_RELEASE_ASSETS, ...LOCAL_TOWER_ASSETS, ...CIVIC_DESTINATION_ASSETS]
    .filter(asset => !validation.entries.some(entry => entry.model_revision && entry.placement_id === asset.id))
    .map(asset => ({ domain: 'building',
    archetype_id: String(asset.properties.development_archetype_id),
    variant_id: asset.model.variantId, placement_id: asset.id }))]);
/** Supplemental choices must share the reviewed registry's exact identity and
 * browsing classification, just like the resolved validation roster. */
function registeredSupplement(asset: CatalogueAsset): CatalogueAsset {
  const registered = CATALOGUE_ASSETS.find(candidate => candidate.id === asset.id
    && candidate.model.variantId === asset.model.variantId && isPlaceable(candidate));
  if (!registered) throw new Error(`Missing supplemental catalogue registration: ${asset.id}`);
  return registered;
}
export const CANONICAL_CHOICES: CanonicalChoice[] = groupCourtCatalogueChoices([
  ...resolvedRoster.choices,
  ...[...new Set(localNativeParkLayouts.map(layout => layout.archetypeId))].map((id): CanonicalChoice => {
    const layouts = localNativeParkLayouts.filter(layout => layout.archetypeId === id);
    const placements = LOCAL_NATIVE_PARK_ASSETS.filter(asset => asset.properties.green_space_archetype_id === id)
      .map(registeredSupplement);
    const first = placements[0];
    return {
      id: `park_plaza:${id}`, domain: 'park_plaza', placements, groupedVariants: layouts.length > 1,
      option: {
        id, label: first.label, description: first.description, photoUrl: first.thumbnail, calgaryGuide: first.calgaryGuide,
        variants: layouts.map(layout => ({ id: layout.variantId, label: layout.label, thumbnailUrl: layout.trialThumbnail })),
      },
    };
  }),
  ...[...PATHWAY_ASSETS, ...MODULAR_BRIDGE_ASSETS].map(registeredSupplement).map(asset => ({
    id: `street_pathway:${asset.properties.road_archetype_id}:${asset.model.variantId}`,
    domain: 'street_pathway' as const, placements: [asset], option: {
      id: String(asset.properties.road_archetype_id), label: asset.label,
      description: asset.description, photoUrl: asset.thumbnail,
      calgaryGuide: asset.calgaryGuide, propertyPresets: asset.properties,
      variants: [{ id: asset.model.variantId, label: asset.label, thumbnailUrl: asset.thumbnail }],
    },
  })),
  ...FLEXIBLE_PARK_ASSETS.map(registeredSupplement).map(asset => {
    const source = CANONICAL_DOMAINS.park_plaza.find(option => option.id === asset.properties.green_space_archetype_id);
    if (!source) throw new Error(`Missing park reference for ${asset.id}`);
    return { id: `park_plaza:${source.id}:flexible:${asset.id}`, domain: 'park_plaza' as const, placements: [asset], option: {
      ...source, label: asset.label, description: asset.description, photoUrl: referenceImage('park_plaza', source.id, asset.model.variantId, asset.thumbnail),
      calgaryGuide: asset.calgaryGuide, propertyPresets: asset.properties,
      variants: [{ id: asset.model.variantId, label: asset.label, thumbnailUrl: asset.thumbnail }],
    } };
  }),
]);
export const UNAVAILABLE_CATALOGUE_ENTRIES = resolvedRoster.unavailable;
/** Exact starter variants only. Parent cards must not quietly expose their other
 * variants under the classroom promise. The full catalogue remains separate. */
export function classroomChoices(choices = CANONICAL_CHOICES): CanonicalChoice[] {
  return starter.entries.flatMap(entry => {
    const domain = entry.domain === 'street' ? 'street_pathway' : entry.domain === 'park' ? 'park_plaza' : 'building';
    const choice = choices.find(item => item.domain === domain && item.option.id === entry.archetypeId);
    const placement = choice?.placements.find(asset => asset.id === entry.placementId && asset.model.variantId === entry.variantId);
    if (!choice || !placement) return [];
    const variant = choice.option.variants?.find(item => item.id === entry.variantId)
      ?? { id: entry.variantId, label: placement.label, thumbnailUrl: placement.thumbnail };
    return [{ ...choice, placements: [placement], option: { ...choice.option, variants: [variant] } }];
  });
}
CANONICAL_CHOICES.push(...MANUAL_STREET_ASSETS.map(registeredSupplement).map(asset => ({
  id: `street_pathway:${asset.properties.road_archetype_id}:${asset.model.variantId}`,
  domain: 'street_pathway' as const, placements: [asset], option: {
    ...CANONICAL_DOMAINS.street_pathway.find(o => o.id === asset.properties.road_archetype_id),
    id: String(asset.properties.road_archetype_id), label: asset.label, description: asset.description,
    photoUrl: referenceImage('street_pathway', String(asset.properties.road_archetype_id), asset.model.variantId, asset.thumbnail), calgaryGuide: asset.calgaryGuide, propertyPresets: asset.properties,
    variants: [{ id: asset.model.variantId, label: 'Street Manual | metric 3D', thumbnailUrl: asset.thumbnail }],
  },
})));
export const CLASSROOM_CHOICES = CANONICAL_CHOICES;
const normalizeSearch = (v: string) => v.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ')
  .replace(/\b(water|spray) ?parks?\b/g, '$1park')
  .replace(/\bschools\b/g, 'school').replace(/\belementary school\b/g, 'primary school');
const BRIDGE_ARCHETYPES = new Set(['landmark_signature_bridge', 'urban_vehicular_bridge',
  'urban_pedestrian_footbridge', 'shared_cycle_pedestrian_bridge', 'landscape_park_pedestrian_bridge',
  'dedicated_cycle_bridge', 'rail_transit_viaduct']);
/** Discovery only: preserve native placement, dimensions and release eligibility. */
export function isBridgeChoice(choice: CanonicalChoice): boolean {
  return choice.domain === 'street_pathway' && (BRIDGE_ARCHETYPES.has(choice.option.id)
    || choice.placements.some(asset => BRIDGE_ARCHETYPES.has(String(asset.properties.road_archetype_id))));
}
export function choiceMatchesGroup(choice: CanonicalChoice, groupId: string) {
  if (groupId === 'bridges') return isBridgeChoice(choice);
  return !groupId || choice.option.calgaryGuide?.groupId === groupId
    || choice.option.variants?.some(variant => classifyCalgaryVariant(choice.option.id, variant.id)?.groupId === groupId)
    || choice.placements.some(asset => asset.calgaryGuide.groupId === groupId);
}
/** Open a matching detailed variant when a parent spans several housing types. */
export function preferredCatalogueVariant(choice: CanonicalChoice, query = '', groupId = '') {
  const terms = normalizeSearch(query).trim().split(/\s+/).filter(Boolean);
  const placements = choice.placements.filter(asset => !groupId || asset.calgaryGuide.groupId === groupId);
  const variants = choice.option.variants?.filter(variant => !groupId || classifyCalgaryVariant(choice.option.id, variant.id)?.groupId === groupId) ?? [];
  const matching = placements.find(asset => terms.every(term => normalizeSearch(`${asset.label} ${asset.model.variantId}`).includes(term)));
  const variant = variants.find(item => terms.length && terms.every(term => normalizeSearch(`${item.label} ${item.id} ${item.description ?? ''}`).includes(term)));
  return matching?.model.variantId || (groupId && placements[0]?.model.variantId) || variant?.id || (groupId && variants[0]?.id)
    || placements[0]?.model.variantId || choice.placements[0]?.model.variantId || choice.option.variants?.[0]?.id || '';
}
export function filterCanonicalChoices(domain: CatalogueDomain, query = '', groupId = '', choices = CANONICAL_CHOICES) {
  const normalize = normalizeSearch;
  const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
  const schoolSearch = domain === 'building' && terms.includes('school');
  return choices.filter(choice => {
    if (choice.domain !== domain || !choiceMatchesGroup(choice, groupId)) return false;
    const group = calgaryGroup(choice.option.calgaryGuide);
    const lesson = lessonForChoice(choice);
    const semanticSearchAllowed = !lesson || lesson.status === 'classified';
    const presentations = choice.placements.map(asset => cataloguePresentationFor(asset.id));
    const presentationTerms = presentations.flatMap(presentation => {
      return presentation ? [presentation.label,
        ...(semanticSearchAllowed ? [presentation.description, ...presentation.searchTags] : [])] : [];
    });
    // Exact presentation copy supersedes broad parent browsing tags. Keep the
    // original rendering metadata untouched and available for future entries.
    const fullyPresented = presentations.length > 0 && presentations.every(Boolean);
    // Held/stale records retain literal name/ID discovery. Legacy descriptions
    // and tags can contain the unsupported classification, so withhold them too.
    const fallbackTerms = fullyPresented ? [] : [choice.option.label,
      ...(choice.option.variants ?? []).map(v => v.label), ...choice.placements.map(asset => asset.label),
      ...(semanticSearchAllowed ? [choice.option.description, choice.option.categoryId,
        ...(choice.option.generationTags ?? [])] : [])];
    if (schoolSearch) {
      // The civic heading names schools, and childcare teaching notes mention them.
      // Match the individual building's description and programme instead.
      const facility = [...presentationTerms, ...fallbackTerms, group?.id, ...(group?.districts ?? [])];
      const words = new Set(normalize(facility.join(' ')).split(' '));
      return terms.every(term => words.has(term));
    }
    const haystack = normalize([choice.option.id, group?.label, ...(group?.districts ?? []),
      ...presentationTerms,
      ...fallbackTerms,
      ...catalogueStyleIds(choice).map(id => catalogueStyleLabel(id)),
      ...teachingSearchTerms(choice),
      ...(choice.option.variants ?? []).map(v => v.id)].join(' '));
    return terms.every(term => haystack.includes(term));
  });
}

export interface CanonicalSelection { choice: CanonicalChoice; variant?: ArchetypeVariant }
export function canonicalDrawing({ choice, variant }: CanonicalSelection): { type: SiteZoneType; properties: SiteZoneProperties } {
  if (variant && !choice.option.variants?.some(v => v.id === variant.id)) throw new Error('The selected variant does not belong to this archetype.');
  const key = choice.domain === 'building' ? 'development_aesthetic' : choice.domain === 'street_pathway' ? 'road_aesthetic' : 'green_space_aesthetic';
  const base: SiteZoneProperties = { ...choice.option.propertyPresets, pick_place_automatic_3d: true };
  if (choice.domain === 'building') {
    const floors = variant?.minFloors ?? choice.option.minFloors ?? 2;
    const floorHeight = variant?.suggestedFloorHeight ?? choice.option.suggestedFloorHeight ?? 3;
    Object.assign(base, { development_type: choice.option.developmentType, floors, floor_count: floors,
      floor_height: floorHeight, height: floors * floorHeight });
  }
  return {
    type: choice.domain === 'building' ? 'building' : choice.domain === 'street_pathway' ? 'road' : 'green_space',
    properties: buildAestheticSelectionProps(base, key, choice.option.id, [choice.option], undefined,
      choice.option.archetypeImages?.find(image => image.imageUrl === variant?.thumbnailUrl)?.id, variant?.id),
  };
}
