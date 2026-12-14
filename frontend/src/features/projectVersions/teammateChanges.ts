import { useEffect, useRef, useState } from 'react';
import { versionsApi, type ProjectActivity } from '@/services/api';
import { isPersistedZoneId } from '@/utils/zoneIdentity';

/** How often the studio checks the shared project for a teammate's saved changes. */
export const TEAMMATE_POLL_MS = 25_000;
const CHANGE_CONFIRMATION_MS = 1_500;

export interface LocalZoneStamp { id: string; updated_at?: string | null }

export interface TeammateChangeSummary { added: number; removed: number; edited: number; detailsChanged?: true }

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
export function compareWithServer(local: readonly LocalZoneStamp[], server: ProjectActivity, detailsRevision?: number): TeammateChangeSummary {
  const saved = new Map(local.filter(zone => isPersistedZoneId(zone.id)).map(zone => [zone.id, stamp(zone.updated_at)]));
  const remote = new Map(server.zones.map(zone => [zone.id, stamp(zone.updated_at)]));
  let added = 0; let edited = 0; let removed = 0;
  for (const [id, time] of remote) {
    if (!saved.has(id)) added += 1;
    else if (time !== null && saved.get(id) !== null && time !== saved.get(id)) edited += 1;
  }
  for (const id of saved.keys()) if (!remote.has(id)) removed += 1;
  const result: TeammateChangeSummary = { added, removed, edited };
  if (detailsRevision !== undefined && server.details_revision !== undefined && detailsRevision !== server.details_revision) {
    result.detailsChanged = true;
  }
  return result;
}

export function hasTeammateChanges(summary: TeammateChangeSummary | null): summary is TeammateChangeSummary {
  return Boolean(summary && (summary.detailsChanged || summary.added + summary.removed + summary.edited > 0));
}

export function describeTeammateChanges({ added, removed, edited, detailsChanged }: TeammateChangeSummary): string {
  const parts = [
    added && `${added} new ${added === 1 ? 'drawing' : 'drawings'}`,
    edited && `${edited} changed ${edited === 1 ? 'drawing' : 'drawings'}`,
    removed && `${removed} removed ${removed === 1 ? 'drawing' : 'drawings'}`,
    detailsChanged && 'updated scene details',
  ].filter(Boolean);
  return parts.join(', ');
}

/**
 * A likely change gets a quick confirmation. The ordinary polling interval
 * stays light, and a transient gap while refreshing local drawings stays quiet.
 */
export function useTeammateChanges(projectId: string | undefined, zones: readonly LocalZoneStamp[], paused: boolean, detailsRevision?: number) {
  const [summary, setSummary] = useState<TeammateChangeSummary | null>(null);
  const zonesRef = useRef(zones);
  zonesRef.current = zones;
  const signature = zones.filter(zone => isPersistedZoneId(zone.id)).map(zone => `${zone.id}:${zone.updated_at ?? ''}`).join('|');

  useEffect(() => {
    // This tab loaded new drawings (its own save or a reload): start fresh.
    setSummary(null);
  }, [projectId, signature, detailsRevision]);

  useEffect(() => {
    if (!projectId || paused) return undefined;
    let cancelled = false;
    let checking = false;
    let changeConfirmed = false;
    let confirmationTimer: number | undefined;
    const check = async (confirmation = false) => {
      if (checking || document.visibilityState === 'hidden') return;
      checking = true;
      try {
        const activity = await versionsApi.activity(projectId);
        if (cancelled) return;
        const next = compareWithServer(zonesRef.current, activity, detailsRevision);
        window.clearTimeout(confirmationTimer);
        if (!hasTeammateChanges(next)) {
          changeConfirmed = false;
          setSummary(null);
        } else if (confirmation || changeConfirmed) {
          changeConfirmed = true;
          setSummary(next);
        } else {
          confirmationTimer = window.setTimeout(() => { void check(true); }, CHANGE_CONFIRMATION_MS);
        }
      } catch {
        // A failed check is not a change; try again on the next interval.
      } finally {
        checking = false;
      }
    };
    const timer = window.setInterval(() => { void check(); }, TEAMMATE_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.clearTimeout(confirmationTimer);
    };
  }, [projectId, paused, signature, detailsRevision]);

  return { summary, dismiss: () => setSummary(null) };
}
