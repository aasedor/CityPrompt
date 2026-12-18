import type { Building, SiteZone } from '@/types';
import { api } from '@/services/api';

export type ViewStyle = 'documentary' | 'isometric';
export type Pin = { longitude: number; latitude: number };
type Location360 = Pin & {
  elevation: number;
  altitude: number;
  bearing: number;
  span: number;
  design: string;
  attribution: string;
  sizes: number[];
};
export type Capture360 = Location360 & {
  version: 3;
  style: 'documentary';
  source_fov: 104;
  context?: 'wide-overhead-1' | 'wide-tiles-1';
  accepted_credits: number;
};
export type Saved360 = Location360 & {
  context?: Capture360['context'];
  id: string;
  created_at: string;
  image_url: string;
  frames_url: string;
} & ({ version: 1; style: ViewStyle } | { version: 2 | 3; style: 'documentary'; model: string });
export type Attempt360 = {
  id: string;
  idempotency_key: string;
  status: 'queued' | 'running' | 'completed' | 'unknown' | 'failed';
  error?: { message?: string } | null;
};
export type RenderStatus = {
  geography?: boolean;
  context?: Capture360['context'];
  enabled: boolean;
  credits: number;
  edits: number;
  latest: Attempt360 | null;
};
export type Job360 = {
  pin?: Pin;
  progress?: number;
  message: string;
  error?: boolean;
  canCancel?: boolean;
};
export const ORBIT_STEPS = 24;
export const FACE_COUNT = 6;
export const PROJECT_VIEWS = (id: string) => '/api/v1/projects/' + id + '/views360';

export function samePin(a: Pin, b: Pin) {
  return Math.abs(a.latitude - b.latitude) < 1e-7 && Math.abs(a.longitude - b.longitude) < 1e-7;
}
export function latestPins(views: Saved360[]) {
  return views.filter((v, i) => views.findIndex((other) => samePin(v, other)) === i);
}

// Order pins by first creation. A new version moves to the top of the
// gallery without renumbering the other locations.
export function pinNumber(views: Saved360[], pin: Pin) {
  const oldestFirst = latestPins([...views].reverse());
  return oldestFirst.findIndex((v) => samePin(v, pin)) + 1;
}

// Ignore JSON key order, refreshed asset tickets and unrelated gallery/date changes.
function canonical(value: unknown): unknown {
  if (typeof value === 'string' && /[?&](asset_ticket|file_ticket)=/.test(value)) return value.split('?')[0];
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b, 'en'))
        .map(([k, v]) => [k, canonical(v)]),
    );
  return value;
}
export function designKey(zones: SiteZone[], buildings: Building[], detailsRevision?: number) {
  const byId = (a: { id: string }, b: { id: string }) => a.id.localeCompare(b.id);
  return JSON.stringify(
    canonical([
      [...zones]
        .sort(byId)
        .map((z) => [
          z.id,
          z.zone_type,
          z.coordinates,
          z.properties,
          z.building_ids,
          z.building_id,
          z.is_active_boundary,
          z.sort_order,
        ]),
      [...buildings]
        .sort(byId)
        .map((b) => [
          b.id,
          b.model_url,
          b.height_meters,
          b.floor_count,
          b.footprint_coordinates,
          b.rotation_degrees,
          b.specifications,
          b.roof_type,
        ]),
      detailsRevision,
    ]),
  );
}
export async function fingerprint(value: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
export async function submit360(
  projectId: string,
  id: string,
  capture: Capture360,
  frames: Blob[],
  signal: AbortSignal,
) {
  const form = new FormData();
  form.append('manifest', JSON.stringify(capture));
  form.append('frames', new Blob(frames, { type: 'application/octet-stream' }), 'frames.bin');
  return (
    await api.put<Attempt360>(PROJECT_VIEWS(projectId) + '/' + id, form, {
      signal,
      timeout: 120000,
      headers: { 'Content-Type': 'multipart/form-data' },
    })
  ).data;
}
export function unpack(blob: Blob, sizes: number[], version: Saved360['version'] = 1) {
  if (
    sizes.length !== 1 + (FACE_COUNT + (version === 1 ? ORBIT_STEPS : 0)) * 2 ||
    sizes.reduce((a, b) => a + b, 0) !== blob.size ||
    sizes.some((n) => !Number.isSafeInteger(n) || n <= 0)
  )
    throw Error('Incomplete 360° view');
  let offset = 0;
  return sizes.map((n) => blob.slice(offset, (offset += n), 'image/jpeg'));
}
export function frameIndex(style: ViewStyle, index: number, existing: boolean) {
  const count = style === 'documentary' ? FACE_COUNT : ORBIT_STEPS;
  const step = ((index % count) + count) % count;
  return 1 + 2 * (step + (style === 'documentary' ? 0 : FACE_COUNT)) + Number(existing);
}
