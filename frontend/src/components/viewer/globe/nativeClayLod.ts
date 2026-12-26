import type { Object3D } from 'three';
import { desiredGeneratedBuildingLodLevel } from './generatedBuildingLod';

// Only these four authored assemblies separate the fine relief from solid walls.
// Work on per-placement clones, never on the cached scene or its geometry.
const variants = new Map([
  ['vancouver_laneway_house', 'laneway_garden_studio'],
  ['vancouver_special', 'special_original_1970s'],
  ['mile_end_cultural_triplex', 'mile_end_cafe_ground'],
  ['junction_converted_industrial_loft', 'classic_red_brick_factory'],
]);

const fineRelief = new Set(['CLAY_MORTAR', 'CLAY_CEDAR_JOINT', 'CLAY_PANEL_JOINT', 'CLAY_SHINGLE_LINE']);

export function nativeClayDetailController(roots: readonly Object3D[]) {
  const details: Object3D[] = [];
  for (const root of roots) root.traverse(object => {
    const { archetype_id, variant_id } = object.userData;
    if (fineRelief.has(object.name) && object.visible && object.type === 'Mesh' &&
        typeof variant_id === 'string' && variants.get(archetype_id) === variant_id) {
      details.push(object);
    }
  });
  let previous = true;
  return (distance: number, fullDetail: boolean) => {
    if (!details.length) return;
    const show = fullDetail || !Number.isFinite(distance) || desiredGeneratedBuildingLodLevel(distance) === '0';
    if (show === previous) return;
    for (const object of details) object.visible = show;
    previous = show;
  };
}
