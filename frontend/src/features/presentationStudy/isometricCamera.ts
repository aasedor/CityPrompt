import { MathUtils, OrthographicCamera, PerspectiveCamera } from 'three';
import type { SiteZone } from '@/types';
import { getSiteBoundaries } from '@/utils/siteBoundary';
import { shadowGroundFrame } from '@/components/viewer/globe/shadowStudyGeometry';

export const ISO_TILT = MathUtils.radToDeg(Math.atan(1 / Math.sqrt(2)));
export interface View {
  documentary: boolean;
  x: number;
  y: number;
  bearing: number;
  tilt: number;
  width: number;
}
export interface Size {
  width: number;
  height: number;
}
export interface Point {
  x: number;
  y: number;
}
type Location = { longitude: number; latitude: number; height: number };
export function projectFrame(zones: SiteZone[], fallback: Location) {
  const sites = getSiteBoundaries(zones);
  const points = (sites.length ? sites : zones.filter((z) => z.zone_type !== 'site_boundary'))
    .flatMap((z) => z.coordinates)
    .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  const [first] = points;
  const bounds = points.reduce(
    ([l, b, r, t], [x, y]) => [Math.min(l, x), Math.min(b, y), Math.max(r, x), Math.max(t, y)],
    first
      ? [...first.slice(0, 2), ...first.slice(0, 2)]
      : [fallback.longitude, fallback.latitude, fallback.longitude, fallback.latitude],
  );
  const longitude = (bounds[0] + bounds[2]) / 2;
  const latitude = (bounds[1] + bounds[3]) / 2;
  const width = (bounds[2] - bounds[0]) * 111320 * Math.cos(MathUtils.degToRad(latitude));
  const depth = (bounds[3] - bounds[1]) * 111320;
  const extent = Math.max(60, (width + depth) * Math.SQRT1_2);
  return { ...shadowGroundFrame({ longitude, latitude, height: fallback.height, radius: extent }), extent };
}
export type Frame = ReturnType<typeof projectFrame>;

export function initialView(frame: Frame, size: Size): View {
  const { extent } = frame;
  const rise = Math.min(100, extent * 0.26);
  const span = Math.max(
    extent,
    ((extent * Math.sin(MathUtils.degToRad(ISO_TILT)) + rise) * size.width) / size.height,
  );
  return {
    documentary: true,
    x: -rise * 0.5,
    y: rise * 0.5,
    bearing: 315,
    tilt: ISO_TILT,
    width: Math.max(120, span * 1.32),
  };
}

// Match the centre scale of both lenses. Limit vertical FOV in portrait.
export function eyeDistance(view: View, size: Size) {
  return view.width * Math.max(1.28, (1.32 * size.height) / size.width);
}
export function setCamera(
  camera: OrthographicCamera | PerspectiveCamera,
  view: View,
  frame: Frame,
  size: Size,
) {
  const { east, north, up, centre } = frame;
  const a = MathUtils.degToRad(view.bearing),
    e = MathUtils.degToRad(view.tilt);
  const f = east.clone().multiplyScalar(Math.sin(a)).addScaledVector(north, Math.cos(a));
  const midpoint = centre.clone().addScaledVector(east, view.x).addScaledVector(north, view.y);
  const far = Math.max(1800, view.width * Math.max(1, size.height / size.width) * 1.6);
  const distance = view.documentary ? eyeDistance(view, size) : far;
  camera.position
    .copy(midpoint)
    .addScaledVector(f, -distance * Math.cos(e))
    .addScaledVector(up, distance * Math.sin(e));
  camera.up.copy(up).multiplyScalar(Math.cos(e)).addScaledVector(f, Math.sin(e));
  camera.lookAt(midpoint);
  if (camera instanceof PerspectiveCamera) {
    camera.aspect = size.width / size.height;
    camera.fov = MathUtils.radToDeg(2 * Math.atan(view.width / (2 * distance * camera.aspect)));
  } else {
    camera.left = -view.width / 2;
    camera.right = view.width / 2;
    camera.top = (view.width * size.height) / size.width / 2;
    camera.bottom = -camera.top;
  }
  camera.near = 0.5;
  camera.far = far * 2;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
}

// Coordinates in the local east/north frame. A picked roof height is kept
// throughout an orbit so tall buildings don't drift under the cursor.
export function groundAt(view: View, size: Size, p: Point, height = 0) {
  const a = MathUtils.degToRad(view.bearing),
    e = MathUtils.degToRad(view.tilt);
  const scale = view.width / size.width;
  const d = eyeDistance(view, size),
    offset = (size.height / 2 - p.y) * scale;
  const ray = view.documentary
    ? Math.max(0.001, (d * Math.sin(e) - height) / Math.max(0.05 * d, d * Math.sin(e) - offset * Math.cos(e)))
    : 1;
  const u = (p.x - size.width / 2) * scale * ray;
  const v = (offset * ray - height * Math.cos(e)) / Math.sin(e);
  return { x: view.x + u * Math.cos(a) + v * Math.sin(a), y: view.y - u * Math.sin(a) + v * Math.cos(a) };
}

export function move(view: View, size: Size, from: Point, to: Point) {
  const a = groundAt(view, size, from),
    b = groundAt(view, size, to);
  return { ...view, x: view.x + a.x - b.x, y: view.y + a.y - b.y };
}

function anchored(view: View, next: View, size: Size, p: Point, height = 0) {
  const a = groundAt(view, size, p, height),
    b = groundAt(next, size, p, height);
  return { ...next, x: view.x + a.x - b.x, y: view.y + a.y - b.y };
}

export function orbit(view: View, size: Size, p: Point, dx: number, dy: number, height = 0) {
  const rate = 360 / size.height;
  return anchored(
    view,
    { ...view, bearing: view.bearing + dx * rate, tilt: MathUtils.clamp(view.tilt + dy * rate, 24, 89.9) },
    size,
    p,
    height,
  );
}
export function zoom(view: View, size: Size, p: Point, factor: number, max: number) {
  return anchored(view, { ...view, width: MathUtils.clamp(view.width * factor, 24, max) }, size, p);
}
export function wheelFactor(y: number, mode: number) {
  const pixels = y * (mode === 1 ? 40 : mode === 2 ? 800 : 1);
  return Math.pow(0.95, -pixels * 0.05 * (mode === 0 && Math.abs(y) < 50 ? 1 : 0.25));
}
