import { clamp, rad, type Camera } from './sphere';
import { places, overviewCamera } from './places';

// East, north, elevation in metres relative to the district model origin.
// The anchor stays on the target through orbit and viewport changes.
const sites: Record<string, [number, number, number, number]> = {
  Overview: [250, 583, 0, 1410],
  'The Confluence': [478, 731, 4, 730],
  'East Village': [91, 885, 32, 910],
  'Elbow crossing': [678, 458, 12, 690],
  'Grand Central': [36, 511, 15, 735],
  'Rivers District': [275, 365, 29, 910],
  'Scotia Place': [0, 160, 16, 612],
  'Stampede Park': [-52, -275, 11, 1330],
  'St. Patrick’s Island': [500, 1115, 0, 820],
  Downstream: [901, 834, 0, 555],
};
export const tilt = Math.asin(1 / Math.sqrt(3));
export type Focus = { index: number; east: number; north: number };
export const origin: Focus = { index: 0, east: 0, north: 0 };
export function frameFor(camera: Camera, focus: Focus, aspect: number) {
  const ref = places[focus.index - 1];
  const [x, y, z, span] = sites[ref?.name ?? 'Overview'];
  // Exact equal-axis view on entry. Orbit remains parallel at every bearing.
  const yaw = (camera.yaw + (ref ? 0 : 225 - overviewCamera.yaw) + 360) % 360;
  // The district is finite. Fit its ground coverage even when the long
  // screen dimension is vertical and the camera points across a corner.
  const a = yaw * rad,
    cos = Math.abs(Math.cos(a)),
    sin = Math.abs(Math.sin(a));
  const depth = 1 / (aspect * Math.sin(tilt));
  const u = cos + sin * depth,
    v = sin + cos * depth;
  const width = Math.min(
    2190 / u,
    2390 / v,
    ((span * camera.fov) / (ref?.fov ?? overviewCamera.fov)) * clamp(aspect / 2.05, 0.59, 1.45),
  );
  return {
    x: clamp(x + focus.east, -1030 + (width * u) / 2, 1220 - (width * u) / 2),
    y: clamp(y + focus.north, -995 + (width * v) / 2, 1530 - (width * v) / 2),
    z,
    width,
    height: width / aspect,
    yaw,
  };
}
export type Frame = ReturnType<typeof frameFor>;
export function projectSite(frame: Frame, name: string) {
  const [x, y, z] = sites[name];
  const a = rad * frame.yaw,
    cos = Math.cos(a),
    sin = Math.sin(a);
  return {
    x: 0.5 + ((x - frame.x) * cos - (y - frame.y) * sin) / frame.width,
    y:
      0.5 -
      (((x - frame.x) * sin + (y - frame.y) * cos) * Math.sin(tilt) + (z - frame.z) * Math.cos(tilt)) /
        frame.height,
  };
}
export function pickSite(frame: Frame, x: number, y: number) {
  let best = Infinity,
    match: (typeof places)[number] | undefined;
  for (const place of places) {
    const anchor = projectSite(frame, place.name);
    const distance = Math.hypot((x - anchor.x) * frame.width, (y - anchor.y) * frame.height);
    if (distance < best && distance < Math.max(frame.width * 0.034, sites[place.name][3] * 0.155)) {
      best = distance;
      match = place;
    }
  }
  return match;
}
export function panFocus(focus: Focus, frame: Frame, dx: number, dy: number) {
  const a = frame.yaw * rad;
  const right = -dx * frame.width,
    forward = (dy * frame.height) / Math.sin(tilt);
  const [x, y] = sites[places[focus.index - 1]?.name ?? 'Overview'];
  return {
    ...focus,
    east: clamp(frame.x - x + right * Math.cos(a) + forward * Math.sin(a), -470 - x, 1100 - x),
    north: clamp(frame.y - y - right * Math.sin(a) + forward * Math.cos(a), -430 - y, 1190 - y),
  };
}
