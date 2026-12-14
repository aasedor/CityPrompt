import { Group, LoadingManager, Mesh, MeshStandardMaterial, Color, type Object3D } from 'three';
import rhinoScript from 'three/examples/jsm/libs/rhino3dm/rhino3dm.js?url';
import rhinoWasm from 'three/examples/jsm/libs/rhino3dm/rhino3dm.wasm?url';

// OpenNURBS unit-system codes, expressed in metres per model unit.
const rhinoMetres: Record<number, number> = {
  1: 1e-6, 2: .001, 3: .01, 4: 1, 5: 1000, 6: .0000000254, 7: .0000254,
  8: .0254, 9: .3048, 10: 1609.344, 12: 1e-10, 13: 1e-9, 14: .1,
  15: 10, 16: 100, 17: 1e6, 18: 1e9, 19: .9144, 20: .0254 / 72, 21: .0254 / 6, 22: 1852,
};

export async function convertBuilding(file: File, units: string, up: string): Promise<File> {
  const bytes = await file.arrayBuffer();
  const ext = file.name.split('.').pop()?.toLowerCase();
  let root: Object3D;
  let scale = 1;
  if (ext === 'obj') {
    const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js');
    root = new OBJLoader().parse(new TextDecoder().decode(bytes));
  } else if (ext === 'fbx') {
    const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
    // Building imports retain material colours. Never resolve texture paths from a model.
    const manager = new LoadingManager();
    const blobs = new Set<string>();
    manager.setURLModifier(url => {
      if (url?.startsWith('blob:')) blobs.add(url);
      return 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=';
    });
    try { root = new FBXLoader(manager).parse(bytes, ''); }
    finally { blobs.forEach(url => URL.revokeObjectURL(url)); }
    scale = Number(root.userData.unitScaleFactor ?? 1) / 100;
  } else if (ext === '3dm') {
    const { Rhino3dmLoader } = await import('three/examples/jsm/loaders/3DMLoader.js');
    const manager = new LoadingManager();
    manager.setURLModifier(url => url === 'rhino3dm.js' ? rhinoScript : rhinoWasm);
    const loader = new Rhino3dmLoader(manager).setWorkerLimit(1);
    try {
      root = await new Promise<Object3D>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('Rhino conversion timed out. Export a smaller mesh model.')), 60000);
        loader.parse(bytes, object => {clearTimeout(timer); resolve(object);}, error => {clearTimeout(timer); reject(error);});
      });
    } finally { loader.dispose(); }
    if (root.userData.warnings?.some((warning: {type: string}) => warning.type === 'missing mesh')) {
      throw new Error('Some Rhino objects have no render mesh. Mesh the building in Rhino and save another 3DM.');
    }
    const unit = root.userData.settings?.modelUnitSystem;
    scale = rhinoMetres[unit?.value ?? unit] ?? NaN;
  } else if (ext === 'gltf') {
    const text = new TextDecoder().decode(bytes);
    let json: { buffers?: { uri?: string }[]; images?: { uri?: string }[] };
    try { json = JSON.parse(text); } catch { throw new Error('Choose a valid glTF file, or export a GLB.'); }
    if ([...(json.buffers ?? []), ...(json.images ?? [])].some(item => item.uri && !item.uri.startsWith('data:'))) {
      throw new Error('Choose a self-contained glTF with embedded data, or export a GLB. Separate .bin and texture files are not read.');
    }
    const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
    root = (await new GLTFLoader().parseAsync(text, '')).scene;
  } else if (ext === 'dae') {
    const { ColladaLoader } = await import('three/examples/jsm/loaders/ColladaLoader.js');
    // SketchUp exports Collada directly. The loader applies the file's unit and up axis; never fetch textures.
    const manager = new LoadingManager();
    manager.setURLModifier(() => 'data:image/gif;base64,R0lGODlhAQABAAD/ACwAAAAAAQABAAACADs=');
    const parsed = new ColladaLoader(manager).parse(new TextDecoder().decode(bytes), '');
    if (!parsed?.scene) throw new Error('Choose a Collada file that contains a scene, or export an FBX.');
    root = parsed.scene;
  } else {
    throw new Error('Choose a GLB, glTF, OBJ, FBX, Collada (DAE) or Rhino 3DM building.');
  }
  const output = new Group();
  if (units === 'file') {
    if (!Number.isFinite(scale) || scale <= 0) throw new Error('Choose the model units under Size & name, then retry.');
    output.scale.setScalar(scale);
  }
  if (up === 'z') output.rotation.x = -Math.PI / 2;
  root.updateMatrixWorld(true);
  root.traverseVisible(node => {
    const object = node as Mesh;
    if (!object.isMesh || !object.geometry.getAttribute('position')?.count) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    const colours = materials.map(m => new MeshStandardMaterial({
      color: 'color' in m && (m.color as Color)?.isColor ? m.color as Color : 0xffffff, vertexColors: !!object.geometry.getAttribute('color'),
      opacity: m.opacity, transparent: m.transparent, side: m.side,
    }));
    const mesh = new Mesh(object.geometry, Array.isArray(object.material) ? colours : colours[0]);
    mesh.name = object.name;
    mesh.matrix.copy(object.matrixWorld);
    mesh.matrixAutoUpdate = false;
    output.add(mesh);
  });
  if (!output.children.length) throw new Error('No visible building surfaces were found. Export a mesh with faces.');
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  const glb = await new GLTFExporter().parseAsync(output, {binary:true}) as ArrayBuffer;
  if (glb.byteLength > 50 * 1024 * 1024) throw new Error('The converted model exceeds 50 MB. Simplify the building mesh and retry.');
  return new File([glb], file.name.replace(/\.[^.]+$/, '.glb'), {type:'model/gltf-binary'});
}
