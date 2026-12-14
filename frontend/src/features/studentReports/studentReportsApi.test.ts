import { beforeEach, expect, it, vi } from 'vitest';
import { resolveManualParkAccess } from '@/components/viewer/globe/parkAccessConnections';
import { api } from '@/services/api';
import { studentReportsApi } from './studentReportsApi';

vi.mock('@/services/api', () => ({ api: { post: vi.fn() } }));

const projectId = '9d71c3bc-531b-4e1f-8558-5151fe9cbf14';
const projectReports = '/api/v1/student-reports/project/' + projectId;

beforeEach(() => {
  vi.mocked(api.post).mockClear().mockResolvedValue({ data: {} });
});

it('requests a report when the park access snapshot has no saved sources', async () => {
  const snapshot = resolveManualParkAccess([]);
  expect(snapshot.sources).toEqual([]);

  await studentReportsApi.create(projectId, [], snapshot);

  expect(api.post).toHaveBeenCalledWith(projectReports, { zone_ids: [] });
});

it('includes park access evidence when the snapshot has a saved source', async () => {
  const snapshot = {
    ...resolveManualParkAccess([]),
    sources: [{
      zoneId: 'ed5a1921-a8de-467f-85d0-3028331ed224',
      updatedAt: '2026-12-09T14:00:00Z',
      geometrySignature: 'saved-geometry',
    }],
  };

  await studentReportsApi.create(projectId, undefined, snapshot);

  expect(api.post).toHaveBeenCalledWith(projectReports, { zone_ids: null, park_access_snapshot: snapshot });
});
