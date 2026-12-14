import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { versionsApi } from '@/services/api';
import { DAILY_VERSION_PREFIX, needsDailyVersion, useDailyVersion, versionBeforeBulkChange } from './automaticVersions';

const version = (name: string, created_at: string, kind: 'auto' | 'manual' = 'auto') =>
  ({ id: name, project_id: 'p1', name, note: null, kind, created_by_name: 'Ana', zone_count: 1, created_at });

afterEach(() => vi.restoreAllMocks());

describe('automatic versions', () => {
  it('needs one daily backup per local day, ignoring named versions', () => {
    const now = new Date(2027, 0, 12, 9, 30);
    expect(needsDailyVersion([], now)).toBe(true);
    expect(needsDailyVersion([version(`${DAILY_VERSION_PREFIX} · 2027-01-11`, new Date(2027, 0, 11, 15).toISOString())], now)).toBe(true);
    expect(needsDailyVersion([version('Daily plan', new Date(2027, 0, 12, 8).toISOString(), 'manual')], now)).toBe(true);
    expect(needsDailyVersion([version(`${DAILY_VERSION_PREFIX} · 2027-01-12`, new Date(2027, 0, 12, 8).toISOString())], now)).toBe(false);
  });

  it('saves the daily backup for editors only', async () => {
    vi.spyOn(versionsApi, 'list').mockResolvedValue({ versions: [], can_edit: true, can_delete: false });
    const create = vi.spyOn(versionsApi, 'create').mockResolvedValue(version('x', ''));
    renderHook(() => useDailyVersion('p1', false));
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(create).not.toHaveBeenCalled();
    renderHook(() => useDailyVersion('p1', true));
    await waitFor(() => expect(create).toHaveBeenCalledWith('p1', expect.stringMatching(/^Daily backup · \d{4}-\d{2}-\d{2}$/), undefined, 'auto'));
  });

  it('reports when a pre-delete version could not be saved', async () => {
    vi.spyOn(versionsApi, 'create').mockRejectedValueOnce(new Error('offline'));
    expect(await versionBeforeBulkChange('p1', 'deleting layer')).toBe(false);
  });
});
