import * as T from 'three';
import { describe, expect, it, vi } from 'vitest';
import type { Slab, Station, StreetPack } from './streetGeometry';
import { describePost, pedestrianPlate, riseOrigin, streetFittings, yellowDelineator } from './streetFittings';
import { fitRiseSigns, riseMounts } from './pantegoSurface';

function aerial() {
  const scene = new T.Group();
  const units: Slab[] = Array.from({ length:13 }, (_,i) => ({
    c: [riseOrigin[0] + 4*i, riseOrigin[1]], rings: [], faces: [['flex', null]],
    ...(i < 2 ? { basis: 'example' as const } : { post: String(i) }),
  }));
  for (let i=12; i>=0; i--) {
    const slab = new T.Mesh(new T.BoxGeometry(2,.15,1));
    slab.name = 'C102_slab' + i;
    slab.position.set(i*4,.075,0);
    scene.add(slab);
  }
  const camera = { k:'rise', sheet:2, groups:['test'] } as Station;
  const pack: StreetPack = { geometry:{ test:units }, cameras:[camera], sheets:{}, crossings:{}, plates:[] };
  return { scene, pack, units };
}

describe('C-102 sign bases', () => {
  it('uses actual slab tops in any order, with examples hidden separately', () => {
    const { scene, pack } = aerial();
    const fixture = streetFittings([], vi.fn());
    const examples = fitRiseSigns(scene, pack, fixture);
    expect(examples.visible).toBe(false);
    expect(examples.children).toHaveLength(2);
    const posts = scene.children.filter(o => o.name.startsWith('test '));
    expect(posts).toHaveLength(11);
    for (const [i,obj] of [...examples.children,...posts].entries()) {
      expect(obj.position.x).toBeCloseTo(i*4);
      expect(obj.position.y).toBeCloseTo(.15);
      expect(obj.position.z).toBeCloseTo(0);
    }
    fixture.dispose();
  });

  it('rejects a base crossing the edge even when its centre is on concrete', () => {
    const { scene, pack, units } = aerial();
    units[0].c[1] += .42;
    expect(() => riseMounts(scene,pack)).toThrow('outside');
  });

  it('rejects reusing one slab for two supports and missing or elevated curbs', () => {
    const { scene, pack, units } = aerial();
    const original = units[1].c;
    units[1].c = units[0].c;
    expect(() => riseMounts(scene,pack)).toThrow('outside');
    units[1].c = original;
    scene.children[0].position.y += .02;
    expect(() => riseMounts(scene,pack)).toThrow('outside');
    scene.children[0].visible = false;
    expect(() => riseMounts(scene,pack)).toThrow('outside');
  });
});

describe('Street and aerial hardware', () => {
  it('uses the same colour for matched median delineators, without changing other signs', () => {
    const slab: Slab = { c:[0,0], rings:[], faces:[['flex',null]] };
    for (const post of ['1110506174','1110506175','1110506177','1110506179','1110506205','1110506206',
      '1110506196','1110506197','1110506624','1110506626','1110181077','1110181078']) {
      expect(yellowDelineator({...slab,post})).toBe(true);
    }
    expect(describePost(slab)).toBe('White flexible post');
    expect(yellowDelineator({...slab,post:'1110506174',faces:[['right',90]]})).toBe(false);
    expect(describePost({...slab,faces:[]})).toBe('Unconfirmed');
  });

  it('selects pedestrian artwork by support instead of reversing it with compass direction', () => {
    for (const heading of [45,90,225,270]) {
      const unit: Slab = { c:[0,0], rings:[], faces:[['ped',heading]] };
      for (const post of ['1110506694','1110506731']) expect(pedestrianPlate({...unit,post})).toBe(1);
      for (const post of ['1110506729','1110506736']) expect(pedestrianPlate({...unit,post})).toBe(0);
    }
  });

  it('puts opposing Keep Right panels on one post with single-sided artwork', () => {
    const load = vi.spyOn(T.TextureLoader.prototype, 'load').mockReturnValue(new T.Texture());
    const fixture = streetFittings(['a','b','c'],vi.fn());
    try {
      const { group } = fixture.build({ c:[0,0], rings:[], faces:[['right',0],['right',180]] });
      const poles = group.children.filter(o => o instanceof T.Mesh &&
        o.geometry instanceof T.CylinderGeometry && o.geometry.parameters.height > 1);
      expect(poles).toHaveLength(1);
      for (const angle of [0,180]) {
        const face = group.getObjectByName('right-'+angle) as T.Mesh<T.PlaneGeometry,T.MeshLambertMaterial>;
        const normal = new T.Vector3(0,0,1).applyQuaternion(face.quaternion);
        expect(normal.z).toBeCloseTo(angle ? 1 : -1);
        expect(normal.z * face.position.z).toBeGreaterThan(.06);
        expect(face.material.side).toBe(T.FrontSide);
        expect(face.material.map?.flipY).toBe(false);
      }
      expect(load).toHaveBeenCalledTimes(1);
    } finally {
      fixture.dispose();
      load.mockRestore();
    }
  });
});
