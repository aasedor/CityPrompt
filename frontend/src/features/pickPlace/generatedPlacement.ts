import type { SiteZoneProperties } from '@/types';
import type { UserGeneratedBuilding } from '@/services/api';
import { placeAsset, placementProperties } from './catalogue';
import type { PlacementDraft } from './GlobePlacementPreview';

export function generatedPlacementDraft(model: UserGeneratedBuilding): PlacementDraft {
  return {
    assetId: `user-generated:${model.id}`,
    generatedModel: model,
    width: model.width_m,
    depth: model.depth_m,
    degrees: 0,
    faceStreet: true,
  };
}

export function parkPlacementDraft(park: import('../designCreator/design').ParkPlan): PlacementDraft {
  return {assetId:'studio-park',park,width:park.width,depth:park.depth,degrees:0};
}

export function placementDraftProperties(draft: PlacementDraft, elevation?: number, coordinates?: number[][]): SiteZoneProperties {
  if(draft.park) return {
    studio_design: draft.park, map_label:draft.park.name, community_3d_mask_existing_tiles:true,
    ...(Number.isFinite(elevation)?{terrain_elevation_m:elevation}:{}),
  };
  const model = draft.generatedModel;
  if (!model) return placementProperties(placeAsset(draft.assetId), elevation, coordinates);
  const floors = model.floor_count ?? (model.source_kind === 'imported_glb' ? undefined : 2);
  return {
    user_generated_source_id: model.id,
    ...(model.studio_design?{studio_design:model.studio_design,map_label:model.name}:{}),
    native_plot_axes: true,
    community_3d_mask_existing_tiles: true,
    height: model.height_meters,
    ...(floors !== undefined ? {floor_count: floors, floors} : {}),
    ...(Number.isFinite(elevation) ? { terrain_elevation_m: elevation } : {}),
  };
}
