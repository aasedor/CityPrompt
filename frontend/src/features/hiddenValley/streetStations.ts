import { file, limit, start, type Pose } from './corridor';
import { circleEye } from './liveCircle';
import { verifyBytes } from './drawing';
import type { Station, StreetPack } from './streetGeometry';

export type TourMode = 'street' | 'render' | 'plan' | 'still';
const digest = '219eb715a3d5d803148e9970bb52b6306b9467ffd935118b806a049b3d8b86d0';

// Each group is counted only once, including returns repeated on adjacent sheets.
export function checkPack(data: StreetPack) {
  const names = Object.keys(data.geometry);
  const seen = new Map<string, number>(), keys = new Set<string>();
  const numbers = (values: number[], n: number) => values.length === n && values.every(Number.isFinite);
  const point = (p: number[]) => numbers(p, 2);
  const month = (s: string) => /^20\d\d-(0[1-9]|1[012])$/.test(s);
  for (const site of data.cameras) {
    if (!site.id || !site.k || keys.has(site.k) || !site.name || !site.groups.length ||
        !Number.isInteger(site.sheet) || site.sheet < 1 || site.sheet > 7 ||
        !month(site.date) || site.date > '2024-06' ||
        !numbers(site.pose, 3) || !numbers(site.eye, 6) || site.eye[2] <= 0 || !point(site.sun) ||
        new Set(site.groups).size !== site.groups.length) throw Error('Invalid panorama station');
    const photo = site.photo;
    if (photo && (!photo.id || photo.id === site.id || !month(photo.date) || photo.date <= site.date ||
        !point(photo.pos) || !numbers(photo.pose, 3) || photo.pose[2] <= 0 ||
        !['Google', 'City of Calgary TMC'].includes(photo.credit))) throw Error('Invalid reference photo');
    keys.add(site.k);
    for (const group of site.groups) {
      if (!data.sheets[site.sheet]?.includes(group)) throw Error('Mismatched sheet');
      const slabs = data.geometry[group];
      if (!slabs?.length || (seen.has(group) && seen.get(group) !== site.sheet) ||
          slabs.some(v => !point(v.c) || !v.rings.length || v.rings.some(r => r.length < 3 || !r.every(point)))) {
        throw Error('Invalid curb group');
      }
      seen.set(group, site.sheet);
    }
  }
  if (seen.size !== 33 || names.length !== 33 || Object.values(data.geometry).flat().length !== 80 ||
      new Set(seen.values()).size !== 7 || !data.cameras.some(x => x.k === 'rise' && x.sheet === 2) ||
      data.cameras.filter(x => x.sheet === 6).length !== 1 || data.plates.length !== 3) {
    throw Error('Incomplete drawing coverage');
  }
  for (const slab of Object.values(data.geometry).flat()) {
    if ((slab.basis && (slab.post || !['photo','example'].includes(slab.basis) || !slab.faces?.length)) ||
        slab.faces?.some(([kind, direction]) => kind === 'flex' ? direction !== null
          : !['right','ped','marker'].includes(kind) || direction == null || !Number.isFinite(direction) ||
            direction < 0 || direction >= 360)) throw Error('Invalid sign detail');
  }
  return data;
}

export async function loadTour(): Promise<StreetPack> {
  const response = await fetch(file('streets-r14.json'));
  const bytes = await verifyBytes(response, digest);
  const pack = checkPack(JSON.parse(new TextDecoder().decode(bytes)));
  const circle = pack.cameras.find(s => s.sheet === 6)!;
  if (circle.id !== 'pAlpc6qvEWOd9AWlXm-oNA' || circle.date !== '2021-06') throw Error('Unregistered crossing camera');
  circle.eye = [...circleEye, 2.54658, 1.698384, 0, 0];
  circle.pose = [129, -7.4, 1.06];
  return pack;
}

export function atStation(site: Station, mode: TourMode, split: number): Pose {
  const pose = { ...start, mode, stop: site.sheet, split: limit(split, 0, 100) };
  if (mode === 'street') return { ...pose, yaw: site.pose[0], pitch: site.pose[1] };
  return pose;
}

// A shared location or aerial link still opens the requested comparison.
// Bare links and mail tracking parameters lead to the corridor map.
export function hasDestination(cameras: Station[], search: string) {
  const q = new URLSearchParams(search);
  return q.get('mode') === 'render' || cameras.some(c => c.k === q.get('camera'));
}

export function primaryCamera(cameras: Station[], sheet: number) {
  // The Boulevard sheet also covers the Bay, which comes first in the camera menu.
  return cameras.find(c => c.sheet === sheet && c.k === 'boulevard') ?? cameras.find(c => c.sheet === sheet)!;
}

export function openTour(cameras: Station[], search: string) {
  const q = new URLSearchParams(search), view = q.get('mode');
  const mode = view === 'still' || view === 'plan' || view === 'render' ? view : 'street';
  const key = mode === 'render' ? 'rise' : q.get('camera');
  const site = cameras.find(x => x.k === key) ?? cameras.find(x => x.k === 'rise')!;
  const val = q.get('split');
  const split = val && Number.isFinite(+val) ? +val : 18;
  const photo = mode === 'street' && Boolean(site.photo) && q.get('photo') === 'recent';
  return { site, photo, pose: atStation(site, mode, split) };
}

export function photoDate(site: Pick<Station, 'date'>) {
  return new Date(site.date + '-01T00:00Z').toLocaleString('en-CA', {
    month: 'short', year: 'numeric', timeZone: 'UTC',
  });
}
