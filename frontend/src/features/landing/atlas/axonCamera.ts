import { clamp, lens, rad, type Camera } from './sphere';
import { places, overviewCamera } from './places';

// East, north, elevation in metres relative to the district model origin.
// Each preset locates the subject at its Documentary bearing.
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
// Inside the reduced land mesh, with a margin for terrain and building edges.
const bounds = { west: -1300, east: 1490, south: -1100, north: 1550 };

export function frameFor(camera: Camera, focus: Focus, aspect: number) {
  const place = places[focus.index - 1];
  const ref = place ?? overviewCamera;
  const [x, y, z, span] = sites[place?.name ?? 'Overview'];
  // Fit the diagonal of the ground footprint once for every bearing. Fitting
  // the rotating rectangle each frame made the model zoom as it turned.
  const diagonal = Math.hypot(1, 1 / (aspect * Math.sin(tilt)));
  const { west, east, south, north } = bounds;
  const clearance = Math.min(x - west, east - x, y - south, north - y);
  const initial = Math.min(span * clamp(aspect / 2.05, 0.59, 1.45), (2 * (clearance - 100)) / diagonal);
  const [base] = lens(ref.fov, aspect, 1);
  const width = Math.min(2350 / diagonal, (initial * lens(camera.fov, aspect, 1)[0]) / base);
  // Reserve the original field of view when zooming in. Otherwise a subject
  // on the edge of the district slides away from the centre as you magnify it.
  const radius = (Math.max(width, initial) * diagonal) / 2;

  // Look out from behind the subject instead of spinning it in place. A
  // small turn moves the centre at the same rate as the panorama. Vertical
  // look travels over the ground so the parallel projection keeps its tilt.
  const reach = initial / (2 * base);
  const distance = reach * clamp(1 + ((camera.pitch - ref.pitch) * rad) / Math.sin(tilt), 0.2, 2);
  const yaw = camera.yaw;
  const targetX = clamp(
    x + distance * Math.sin(yaw * rad) - reach * Math.sin(ref.yaw * rad),
    west + radius,
    east - radius,
  );
  const targetY = clamp(
    y + distance * Math.cos(yaw * rad) - reach * Math.cos(ref.yaw * rad),
    south + radius,
    north - radius,
  );
  const visible = (width * diagonal) / 2;
  return {
    x: clamp(targetX + focus.east, west + visible, east - visible),
    y: clamp(targetY + focus.north, south + visible, north - visible),
    targetX,
    targetY,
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
  return {
    ...focus,
    east: frame.x - frame.targetX + right * Math.cos(a) + forward * Math.sin(a),
    north: frame.y - frame.targetY - right * Math.sin(a) + forward * Math.cos(a),
  };
}
