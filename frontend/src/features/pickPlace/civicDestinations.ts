import history from '@/data/civicTrialHistory.json';
import trial from '@/data/civicTrial.json';
import registry from '@/data/localWaterparks.json';
import type { SiteZone, SiteZoneProperties } from '@/types';
import type { PlaceAsset } from './assetRegistry';

export interface CivicDestination {
  id: string;
  variant: string;
  title: string;
  description: string;
  dimensionsM: [number, number, number];
  siteAreaM2?: number;
  revision: string;
  thumbnail: string;
  lodUrls: Record<'0' | '1' | '2' | '3', string>;
  structureUrl: string;
  modules: { id: string; title: string; url: string }[];
  origin: [number, number, number];
  footprint: [number, number][][];
}

// The checked geometry lives in the local Civic Destinations review package.
const enabled = import.meta.env.DEV && import.meta.env.VITE_CIVIC_DESTINATIONS === '1';
const current: CivicDestination[] = enabled ? trial as unknown as CivicDestination[] : [];
const previous: CivicDestination[] = enabled
  ? [...history, ...registry.previousRevisions] as unknown as CivicDestination[] : [];

export function hasCivicDestinationIdentity(zone: Pick<SiteZone, 'properties'>): boolean {
  const id = zone.properties?.pick_place_asset;
  return typeof id === 'string' && id.startsWith('civic_destination_');
}

export function civicDestinationForZone(zone: Pick<SiteZone, 'properties'>) {
  const p = zone.properties;
  if (!p || !hasCivicDestinationIdentity(zone)) return undefined;
  const exact = (row: CivicDestination) => row.id === p.pick_place_asset
    && row.revision === p.pick_place_model_revision && row.variant === p.development_selected_variant_id;
  return current.find(exact) ?? previous.find(exact);
}

export function civicLayerVisible(properties: SiteZoneProperties | undefined, id: string): boolean {
  return properties?.civic_destination_layers?.[id] !== false;
}

export function civicPlacementAsset(row: CivicDestination): PlaceAsset {
  const [width, depth, height] = row.dimensionsM;
  const market = row.variant.startsWith('civic_market_');
  const use = market ? 'Public market' : row.variant.startsWith('civic_waterpark_') ? 'Indoor waterpark' : 'Aquatic centre';
  return {
    id: row.id, kind: 'object', zoneType: 'building', label: row.title,
    description: `${use} (local trial). ${row.description}`, thumbnail: row.thumbnail,
    definitionVersion: 1, readiness: 'pilot', reshapeMode: 'fixed_native',
    model: { variantId: row.variant, revision: row.revision, method: 'RLASM 6.1 civic destination trial' },
    calgaryGuide: { groupId: market ? 'shops' : 'civic', basis: 'design_reference' },
    width, depth, minWidth: width, minDepth: depth, maxWidth: width, maxDepth: depth,
    maxSize: Math.max(width, depth), nativeDimensions: row.dimensionsM,
    standaloneNative: true, preparedLevelOnly: true, referenceLotAreaM2: row.siteAreaM2,
    reshapeDescription: 'Move or rotate this fixed-size building on a prepared level site.',
    properties: {
      development_archetype_id: row.id, development_selected_variant_id: row.variant,
      development_archetype_label: row.title, building_archetype_id: row.id,
      validation_fixed_fixture: true, validation_native_url: row.lodUrls['0'],
      native_plot_axes: true, community_3d_mask_existing_tiles: true, height,
    },
  };
}

export const CIVIC_DESTINATION_ASSETS = current.map(civicPlacementAsset);
