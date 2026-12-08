import { describe, expect, it } from 'vitest';
import { Box3 } from 'three';
import { convertBuilding } from './buildingModelImport';

async function bounds(file: File) {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const gltf = await new GLTFLoader().parseAsync(await file.arrayBuffer(), '');
  return new Box3().setFromObject(gltf.scene).getSize(new (await import('three')).Vector3());
}

// One 10 m × 20 m vertical triangle: x 0..10, y 0..20.
const positions = new Float32Array([0, 0, 0, 10, 0, 0, 0, 20, 0]);
const base64 = btoa(String.fromCharCode(...new Uint8Array(positions.buffer)));
const gltf = {
  asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
  accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [10, 20, 0] }],
  bufferViews: [{ buffer: 0, byteLength: 36 }],
  buffers: [{ byteLength: 36, uri: `data:application/octet-stream;base64,${base64}` }],
};

// The same triangle in Collada, authored in centimetres (×100) and Z up.
const dae = `<?xml version="1.0" encoding="utf-8"?>
<COLLADA xmlns="http://www.collada.org/2005/11/COLLADASchema" version="1.4.1">
  <asset><unit name="centimeter" meter="0.01"/><up_axis>Z_UP</up_axis></asset>
  <library_geometries><geometry id="g"><mesh>
    <source id="p"><float_array id="pa" count="9">0 0 0 1000 0 0 0 0 2000</float_array>
      <technique_common><accessor source="#pa" count="3" stride="3"><param name="X" type="float"/><param name="Y" type="float"/><param name="Z" type="float"/></accessor></technique_common></source>
    <vertices id="v"><input semantic="POSITION" source="#p"/></vertices>
    <triangles count="1"><input semantic="VERTEX" source="#v" offset="0"/><p>0 1 2</p></triangles>
  </mesh></geometry></library_geometries>
  <library_visual_scenes><visual_scene id="s"><node id="n"><instance_geometry url="#g"/></node></visual_scene></library_visual_scenes>
  <scene><instance_visual_scene url="#s"/></scene>
</COLLADA>`;

describe('building model import (D4)', () => {
  it('converts a self-contained glTF to GLB at its metre size', async () => {
    const result = await convertBuilding(new File([JSON.stringify(gltf)], 'tower.gltf'), 'metres', 'y');
    expect(result.name).toBe('tower.glb');
    const size = await bounds(result);
    expect(size.x).toBeCloseTo(10, 3); expect(size.y).toBeCloseTo(20, 3);
  });

  it('refuses a glTF that needs separate files', async () => {
    const external = { ...gltf, buffers: [{ byteLength: 36, uri: 'tower.bin' }] };
    await expect(convertBuilding(new File([JSON.stringify(external)], 'tower.gltf'), 'metres', 'y')).rejects.toThrow(/self-contained glTF/);
  });

  it('converts SketchUp-style Collada using its own units and up axis', async () => {
    const result = await convertBuilding(new File([dae], 'house.dae'), 'file', 'y');
    const size = await bounds(result);
    expect(size.x).toBeCloseTo(10, 2);
    expect(size.y).toBeCloseTo(20, 2);
  });
});
