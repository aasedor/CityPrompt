import { useEffect, useRef, useState } from 'react';
import { versionsApi, type ProjectActivity } from '@/services/api';
import { isPersistedZoneId } from '@/utils/zoneIdentity';

/** How often the studio checks the shared project for a teammate's saved changes. */
export const TEAMMATE_POLL_MS = 25_000;

export interface LocalZoneStamp { id: string; updated_at?: string | null }

export interface TeammateChangeSummary { added: number; removed: number; edited: number }

function stamp(value?: string | null): number | null {
  if (!value) return null;
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

/**
 * Compares the drawings this tab has loaded with what the server holds now.
 * Local drafts that have not saved yet are ignored, so the student's own
 * unsaved work never looks like a teammate's change.
 */
export function compareWithServer(local: readonly LocalZoneStamp[], server: ProjectActivity): TeammateChangeSummary {
  const saved = new Map(local.filter(zone => isPersistedZoneId(zone.id)).map(zone => [zone.id, stamp(zone.updated_at)]));
  const remote = new Map(server.zones.map(zone => [zone.id, stamp(zone.updated_at)]));
  let added = 0; let edited = 0; let removed = 0;
  for (const [id, time] of remote) {
    if (!saved.has(id)) added += 1;
    else if (time !== null && saved.get(id) !== null && time !== saved.get(id)) edited += 1;
  }
  for (const id of saved.keys()) if (!remote.has(id)) removed += 1;
  return { added, removed, edited };
}

export function hasTeammateChanges(summary: TeammateChangeSummary | null): summary is TeammateChangeSummary {
  return Boolean(summary && summary.added + summary.removed + summary.edited > 0);
}

export function describeTeammateChanges({ added, removed, edited }: TeammateChangeSummary): string {
  const parts = [
    added && `${added} new ${added === 1 ? 'drawing' : 'drawings'}`,
    edited && `${edited} changed ${edited === 1 ? 'drawing' : 'drawings'}`,
    removed && `${removed} removed ${removed === 1 ? 'drawing' : 'drawings'}`,
  ].filter(Boolean);
  return parts.join(', ');
}

/**
 * Polls the shared project and reports a teammate's saved changes. A change is
 * only reported after two checks in a row disagree with this tab, so the gap
 * between this tab's own save and its refreshed drawings never raises it.
 */
export function useTeammateChanges(projectId: string | undefined, zones: readonly LocalZoneStamp[], paused: boolean) {
  const [summary, setSummary] = useState<TeammateChangeSummary | null>(null);
  const zonesRef = useRef(zones);
  zonesRef.current = zones;
  const pending = useRef(false);
  const signature = zones.filter(zone => isPersistedZoneId(zone.id)).map(zone => `${zone.id}:${zone.updated_at ?? ''}`).join('|');

  useEffect(() => {
    // This tab loaded new drawings (its own save or a reload): start fresh.
    setSummary(null);
    pending.current = false;
  }, [signature]);

  useEffect(() => {
    if (!projectId || paused) return undefined;
    let cancelled = false;
    const check = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      try {
        const activity = await versionsApi.activity(projectId);
        if (cancelled) return;
        const next = compareWithServer(zonesRef.current, activity);
        if (!hasTeammateChanges(next)) { pending.current = false; setSummary(null); return; }
        if (pending.current) setSummary(next);
        pending.current = true;
      } catch {
        // A failed check is not a change; try again on the next interval.
      }
    };
    const timer = window.setInterval(() => { void check(); }, TEAMMATE_POLL_MS);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [projectId, paused]);

  return { summary, dismiss: () => setSummary(null) };
}
