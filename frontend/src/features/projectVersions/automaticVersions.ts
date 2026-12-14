import { useEffect } from 'react';
import { versionsApi, type ProjectVersionInfo } from '@/services/api';

export const DAILY_VERSION_PREFIX = 'Daily backup';

function localDay(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** True when no automatic daily backup exists yet for the viewer's local day. */
export function needsDailyVersion(versions: readonly ProjectVersionInfo[], now = new Date()): boolean {
  const today = localDay(now);
  return !versions.some(version => version.kind === 'auto' && version.name.startsWith(DAILY_VERSION_PREFIX)
    && version.created_at && localDay(new Date(version.created_at)) === today);
}

/**
 * R1: when an editor opens a project, keep one automatic version per day,
 * taken before that day's first edit in this tab. Failures are silent: a
 * missing backup must never block work.
 */
export function useDailyVersion(projectId: string | undefined, canEdit: boolean) {
  useEffect(() => {
    if (!projectId || !canEdit) return;
    let cancelled = false;
    void (async () => {
      try {
        const { versions, can_edit } = await versionsApi.list(projectId);
        if (cancelled || !can_edit || !needsDailyVersion(versions)) return;
        await versionsApi.create(projectId, `${DAILY_VERSION_PREFIX} · ${localDay(new Date())}`, undefined, 'auto');
      } catch { /* A backup is a convenience; editing continues. */ }
    })();
    return () => { cancelled = true; };
  }, [projectId, canEdit]);
}

/** Saves an automatic version before a bulk change; returns false if it could not. */
export async function versionBeforeBulkChange(projectId: string, what: string): Promise<boolean> {
  try { await versionsApi.create(projectId, `Before ${what}`, undefined, 'auto'); return true; }
  catch { return false; }
}
