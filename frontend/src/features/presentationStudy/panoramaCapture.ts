import * as T from 'three';
import { WGS84_ELLIPSOID } from '3d-tiles-renderer';
import { shadowGroundFrame } from '@/components/viewer/globe/shadowStudyGeometry';
import { createIsometricScene, type IsometricSource } from './isometricScene';
import { ISO_TILT, type Frame, type View } from './isometricCamera';
import { FACE_COUNT, type Pin, type Capture360 } from './viewRecords';

// Local right-handed coordinates: X east, Y up, -Z north. Each axis has
// the same intrinsics and eye. Poles are oriented toward the north face.
export const FACES: [T.Vector3, T.Vector3][] = [
  [new T.Vector3(0, 0, -1), new T.Vector3(0, 1, 0)],
  [new T.Vector3(1, 0, 0), new T.Vector3(0, 1, 0)],
  [new T.Vector3(0, 0, 1), new T.Vector3(0, 1, 0)],
  [new T.Vector3(-1, 0, 0), new T.Vector3(0, 1, 0)],
  [new T.Vector3(0, 1, 0), new T.Vector3(0, 0, 1)],
  [new T.Vector3(0, -1, 0), new T.Vector3(0, 0, -1)],
];
export function localPin(frame: Frame, p: Pin, elevation: number) {
  const v = WGS84_ELLIPSOID.getCartographicToPosition(
    T.MathUtils.degToRad(p.latitude),
    T.MathUtils.degToRad(p.longitude),
    elevation,
    new T.Vector3(),
  ).applyMatrix4(frame.worldToGround);
  return { x: v.x, y: v.y };
}
export function worldPin(frame: Frame, x: number, y: number): Pin {
  const geo = WGS84_ELLIPSOID.getPositionToCartographic(
    new T.Vector3(x, y, 0).applyMatrix4(frame.groundToWorld),
    {} as never,
  );
  return { longitude: T.MathUtils.radToDeg(geo.lon), latitude: T.MathUtils.radToDeg(geo.lat) };
}
export function pinFrame(p: Pin, elevation: number, span: number): Frame {
  return { ...shadowGroundFrame({ ...p, height: elevation, radius: span }), extent: span };
}
export function look(camera: T.PerspectiveCamera, frame: Frame, altitude: number, index: number, fov = 90) {
  const axis = (v: T.Vector3) =>
    frame.east.clone().multiplyScalar(v.x).addScaledVector(frame.up, v.y).addScaledVector(frame.north, -v.z);
  const [dir, up] = FACES[index];
  camera.position.copy(frame.centre).addScaledVector(frame.up, altitude);
  camera.up.copy(axis(up));
  camera.lookAt(camera.position.clone().add(axis(dir)));
  camera.near = 0.2;
  camera.far = 45000;
  camera.fov = fov;
  camera.aspect = 1;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

function jpeg(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (image) => (image ? resolve(image) : reject(Error('Image could not be encoded.'))),
      'image/jpeg',
      0.92,
    ),
  );
}
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
export async function capture360(
  source: IsometricSource,
  options: Omit<Capture360, 'sizes' | 'attribution'>,
  signal: AbortSignal,
  progress: (fraction: number, message: string) => void,
) {
  if (!source.tiles) throw Error('Wait for the 3D map to load before generating.');
  const frame = pinFrame(options, options.elevation, options.span);
  const images = [document.createElement('canvas'), document.createElement('canvas')];
  const output: Blob[] = [];
  const masks: Blob[] = [];
  let lastChange = performance.now();
  const engine = createIsometricScene(source, frame, images, () => {
    lastChange = performance.now();
  });
  const credits = new Set<string>();
  const check = () => {
    signal.throwIfAborted();
    if (!source.renderer.domElement.isConnected)
      throw Error('Editor closed. Reopen the project to try again.');
  };
  try {
    // Take the extra reference last. Changing tile residency must not influence the six main views.
    const count = FACE_COUNT + (options.context === 'wide-overhead-1' ? 1 : 0);
    let overhead: Blob | undefined;
    for (let i = 0; i < count; i++) {
      check();
      const overview = i === FACE_COUNT;
      progress(i / count, 'Capturing ' + ['north', 'east', 'south', 'west', 'sky', 'ground', 'area context'][i]);
      const edge = overview ? 1024 : 1536;
      const size = { width: edge, height: edge };
      const view: View = {
        documentary: true,
        x: 0,
        y: 0,
        bearing: options.bearing,
        tilt: ISO_TILT,
        width: options.span,
      };
      // Give the worker 14 degrees of shared coverage across each 90° seam.
      // North at the top. At a street-level pin this covers about 600 m across on level terrain.
      const pose = (cam: T.PerspectiveCamera) =>
        overview
          ? look(cam, frame, Math.max(300, options.altitude * 2), 5, 90)
          : look(cam, frame, options.altitude, i, options.source_fov);
      const designMask = overview ? undefined : new Uint8Array((edge * edge) / 8);
      const config = { pose, exact: true, designMask };
      engine.prepare(view, size, config);
      // The editor owns tile streaming. Wait for its culling and refinement
      // passes, including after turning to a previously unseen direction.
      const start = performance.now();
      await wait(520);
      while (
        (source.tiles.loadProgress < 1 || performance.now() - lastChange < 110) &&
        performance.now() - start < 15000
      ) {
        check();
        await wait(90);
      }
      check();
      if (source.tiles.loadProgress < 1 || performance.now() - lastChange < 110)
        throw Error('The map is still loading. Wait for detail and try again. No credits were used.');
      engine.render(view, size, !overview, false, config);
      for (const credit of source.tiles.getAttributions())
        if (credit.type === 'string' && typeof credit.value === 'string') credits.add(credit.value);
      if (designMask) {
        output.push(...(await Promise.all(images.map(jpeg))));
        masks.push(new Blob([designMask]));
      } else {
        overhead = await jpeg(images[0]);
      }
    }
    check();
    output.push(...masks);
    if (overhead) output.push(overhead);
    const capture: Capture360 = {
      ...options,
      attribution: [...credits].join(' · '),
      sizes: output.map((blob) => blob.size),
    };
    return { capture, frames: output };
  } finally {
    engine.dispose();
  }
}
