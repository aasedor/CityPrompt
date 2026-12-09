import type { ReferenceFeature } from '@/features/referenceLayers/api';

/**
 * S6: building permit points coloured by status. The field is `statuscurrent`
 * in City dataset c2es-76ed (checked against the portal's column list on
 * 2026-12-08). Raw status text is always kept in the click card; the groups
 * below only choose a colour.
 */
export const PERMIT_STATUS_FIELD = 'Status';
export const PERMIT_GROUP_FIELD = 'Status group';
export const PERMIT_STACK_FIELD = 'Permits at this point';
export const PERMIT_STACK_LIST_FIELD = 'All permits at this point';

export type PermitStatusGroup = 'applied' | 'issued' | 'completed' | 'other';
export const PERMIT_STATUS_GROUPS: { id: PermitStatusGroup; label: string; color: string }[] = [
  { id: 'applied', label: 'Applied / in review', color: '#2563eb' },
  { id: 'issued', label: 'Issued', color: '#c2410c' },
  { id: 'completed', label: 'Completed', color: '#15803d' },
  { id: 'other', label: 'Other (cancelled, expired, unknown)', color: '#6b7280' },
];
export const STATUS_COLOURED_DATASETS = new Set(['building-permits']);
// City records since 2022 have an issue date and no completion date at these stages.
const ISSUED_INSPECTION_STAGES = new Set(['pre backfill phase', 'pre board phase', 'final phase', 'work restarted']);

export function permitStatusGroup(status: unknown): PermitStatusGroup {
  const text = typeof status === 'string' ? status.trim().toLowerCase() : '';
  if (/cancel|expir|withdraw|void|refus|revok|abandon|closed/.test(text)) return 'other';
  if (/\b(?:completed?|finaled|finalized|finalised)\b/.test(text)) return 'completed';
  if (/issued|approv/.test(text) || ISSUED_INSPECTION_STAGES.has(text)) return 'issued';
  if (text === 'new' || /appl|review|progress|pending|submit|intake|hold|under/.test(text)) return 'applied';
  return 'other';
}

export function permitStatusColor(feature: ReferenceFeature): string | null {
  const group = feature.properties?.[PERMIT_GROUP_FIELD];
  return PERMIT_STATUS_GROUPS.find(item => item.label === group)?.color ?? null;
}

function pointKey(feature: ReferenceFeature): string | null {
  if (feature.geometry.type !== 'Point') return null;
  const [lng, lat] = feature.geometry.coordinates;
  return `${lng.toFixed(6)},${lat.toFixed(6)}`;
}

/**
 * Several permits often share one address point. Keep one marker per point
 * (the first, which is the most recent because the query orders by applied
 * date), count the others and list them all in its click card.
 */
export function stackPermitPoints(features: ReferenceFeature[]): ReferenceFeature[] {
  const stacks = new Map<string, ReferenceFeature>();
  const result: ReferenceFeature[] = [];
  for (const feature of features) {
    const key = pointKey(feature);
    const summary = `${feature.properties?.name ?? 'Permit'} (${feature.properties?.[PERMIT_STATUS_FIELD] ?? 'status not published'})`;
    const existing = key ? stacks.get(key) : undefined;
    if (!existing) {
      if (key) stacks.set(key, feature);
      result.push(feature);
      continue;
    }
    const count = Number(existing.properties[PERMIT_STACK_FIELD] ?? 1) + 1;
    const first = existing.properties[PERMIT_STACK_LIST_FIELD]
      ?? `${existing.properties.name ?? 'Permit'} (${existing.properties[PERMIT_STATUS_FIELD] ?? 'status not published'})`;
    existing.properties[PERMIT_STACK_FIELD] = count;
    existing.properties[PERMIT_STACK_LIST_FIELD] = `${first}; ${summary}`.slice(0, 600);
    existing.properties.name = `${String(existing.properties.name).replace(/ \+\d+ more$/, '')} +${count - 1} more`;
  }
  return result;
}
