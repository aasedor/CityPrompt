import { BoxGeometry, Mesh, MeshStandardMaterial, type Object3D } from 'three';
import type { SiteZone } from '@/types';
import { publicRealmTrialAsset, publicRealmTrialGroundCells } from '@/components/viewer/globe/publicRealmTrial';
import { prepareNativePlacementScene } from '@/components/viewer/globe/publicRealmOwnership';
import { rectangleDimensions } from '@/features/pickPlace/geometry';
import { centreNativeClayClone } from '@/features/legoAssembly/nativeClayPlacement';
import { publicRealmReleaseAllowed, publicRealmReleaseRow } from '@/features/pickPlace/publicRealmRelease';
import { hasMesh, metricGroup, openGlbRing, type GlbProjector } from './glbGeometry';
import { GlbAssetError, type GlbModelLoader } from './glbModels';

const surfaceColors: Record<string, string> = {
  paving: '#b7b09c', grass: '#748649', soil: '#654c3d', cycle: '#9a6b51', asphalt: '#515755',
};

export async function buildGlbFixedPublicRealm(zone: SiteZone, project: GlbProjector, load: GlbModelLoader) {
  const asset = publicRealmTrialAsset(zone);
  if (!asset) return undefined;
  const props = zone.properties ?? {};
  const row = publicRealmReleaseRow(asset.id);
  if (!asset.url || (asset.id.startsWith('claude_public_realm:') && (!row || !publicRealmReleaseAllowed(row)
    || zone.zone_type !== row.asset.zoneType || props.pick_place_asset !== asset.id || props.public_realm_release_asset !== asset.id
    || props.pick_place_model_revision !== asset.sha256 || props.native_public_realm_url !== asset.url
    || props.pick_place_definition_version !== row.asset.definitionVersion
    || Object.entries(row.asset.properties).some(([key, value]) => props[key] !== value)))
    || (asset.id.startsWith('claude_trial_') && (props.pick_place_model_revision !== asset.sha256
      || props.validation_native_url !== asset.url || props.pick_place_asset !== asset.id))) {
    throw new GlbAssetError('The saved public-realm model revision is unavailable.');
  }
  const ring = openGlbRing(zone.coordinates);
  if (ring.length !== 4) throw new GlbAssetError('The fixed public-realm model needs its saved rectangular placement.');
  const frame = rectangleDimensions(ring);
  if (Math.abs(frame.width - asset.dimensions[0]) > .08 || Math.abs(frame.depth - asset.dimensions[1]) > .08) {
    throw new GlbAssetError('The fixed public-realm model no longer fits its saved dimensions.');
  }
  const [east, north] = project(frame.center);
  const group = metricGroup(east, north, frame.degrees * Math.PI / 180);
  const source = await load(asset);
  const owned = prepareNativePlacementScene(source, asset.url, asset.id).clone;
  const context: Object3D[] = [];
  owned.traverse(node => { if (node.userData.runtimeContextAdaptation) context.push(node); });
  context.forEach(node => node.removeFromParent());
  if (!hasMesh(owned)) throw new GlbAssetError('The saved public-realm model contains no authored mesh geometry.');
  group.add('centerNativeClay' in asset && asset.centerNativeClay ? centreNativeClayClone(owned) : owned);
  for (const cell of publicRealmTrialGroundCells(asset)) {
    const mesh = new Mesh(new BoxGeometry(cell.width, 0.02, cell.depth), new MeshStandardMaterial({
      color: surfaceColors[cell.material] ?? '#b7b09c', roughness: 0.9,
    }));
    mesh.position.set(cell.x, -0.01, -cell.y);
    group.add(mesh);
  }
  return group;
}
