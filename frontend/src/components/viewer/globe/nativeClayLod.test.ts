import { describe, expect, it } from 'vitest';
import { Group, Mesh } from 'three';
import { nativeClayDetailController } from './nativeClayLod';

function makeMesh(name: string) {
  const mesh = new Mesh();
  mesh.name = name;
  mesh.userData = { archetype_id: 'vancouver_laneway_house', variant_id: 'laneway_garden_studio' };
  return mesh;
}

describe('authored clay relief', () => {
  it('switches only the placement clone and restores it for capture, approach and invalid distance', () => {
    const source = makeMesh('CLAY_MORTAR');
    const clone = source.clone();
    const change = nativeClayDetailController([clone]);
    for (const distance of [260, 261, 940, 1800]) {
      change(distance, false);
      expect(clone.visible).toBe(distance <= 260);
      expect(source.visible).toBe(true);
      change(distance, true);
      expect(clone.visible).toBe(true);
    }
    for (const distance of [30, NaN]) {
      change(1800, false);
      change(distance, false);
      expect(clone.visible).toBe(true);
    }
  });
  it('keeps hidden elements hidden, skips unrelated variants and preserves edges and the mural', () => {
    const group = new Group();
    const hidden = makeMesh('CLAY_MORTAR');
    hidden.visible = false;
    const other = makeMesh('CLAY_MORTAR');
    other.userData.variant_id = 'other';
    group.add(other, ...['CLAY_SEAM', 'CLAY_TRIM', 'CLAY_RAIL', 'CLAY_TILE_BLUE'].map(makeMesh));
    const change = nativeClayDetailController([group, hidden]);
    for (const capture of [false, true]) {
      change(1800, capture);
      expect(group.children.every(child => child.visible)).toBe(true);
      expect(hidden.visible).toBe(false);
    }
  });
});
