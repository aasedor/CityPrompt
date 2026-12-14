import '@testing-library/jest-dom/vitest';
import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, versionsApi } from '@/services/api';
import { useProjectDetails } from '@/features/parks/ProjectDetailEditor';
import { StudioControls } from '@/features/projects/StudioControls';
import { VersionsPanel } from './VersionsPanel';
import { compareWithServer, describeTeammateChanges, TEAMMATE_POLL_MS, useTeammateChanges } from './teammateChanges';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const C = '33333333-3333-4333-8333-333333333333';

function wrapper(children: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const version = (id: string, name: string, kind: 'manual' | 'auto' = 'manual') => ({
  id, project_id: 'p1', name, note: null, kind, created_by_name: 'Ana', zone_count: 3, created_at: '2027-01-12T18:00:00Z',
});

afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('teammate change detection', () => {
  it('ignores unsaved local drafts and counts saved differences', () => {
    const local = [
      { id: A, updated_at: '2027-01-12T18:00:00Z' },
      { id: B, updated_at: '2027-01-12T18:00:00Z' },
      { id: 'temp-123', updated_at: null },
    ];
    const server = { zones: [{ id: A, updated_at: '2027-01-12T18:00:00.000+00:00' }, { id: C, updated_at: '2027-01-12T18:05:00Z' }] };
    const summary = compareWithServer(local, server);
    expect(summary).toEqual({ added: 1, removed: 1, edited: 0 });
    expect(describeTeammateChanges({ added: 1, removed: 0, edited: 2 })).toBe('1 new drawing, 2 changed drawings');
  });

  it('reports a confirmed teammate change within 30 seconds without polling more often when current', async () => {
    vi.useFakeTimers();
    const activity = vi.spyOn(versionsApi, 'activity').mockResolvedValue({ zones: [{ id: A, updated_at: '2027-01-12T18:09:00Z' }] });
    const zones = [{ id: A, updated_at: '2027-01-12T18:00:00Z' }];
    const { result } = renderHook(() => useTeammateChanges('p1', zones, false));
    await act(async () => { await vi.advanceTimersByTimeAsync(TEAMMATE_POLL_MS - 1); });
    expect(activity).not.toHaveBeenCalled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1); });
    expect(activity).toHaveBeenCalledOnce();
    expect(result.current.summary).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(4_000); });
    expect(activity).toHaveBeenCalledTimes(2);
    expect(result.current.summary).toEqual({ added: 0, removed: 0, edited: 1 });
  });

  it('shows a detail-only change and clears it when the current revision loads', async () => {
    vi.useFakeTimers();
    const zones = [{ id: A, updated_at: '2027-01-12T18:00:00Z' }];
    vi.spyOn(versionsApi, 'activity').mockResolvedValue({ zones, details_revision: 2 });
    const { result, rerender } = renderHook(
      ({ revision }) => useTeammateChanges('p1', zones, false, revision),
      { initialProps: { revision: 1 } },
    );
    await act(async () => { await vi.advanceTimersByTimeAsync(29_000); });
    expect(result.current.summary).toEqual({ added: 0, removed: 0, edited: 0, detailsChanged: true });
    expect(describeTeammateChanges(result.current.summary!)).toBe('updated scene details');

    rerender({ revision: 2 });
    await act(async () => { await vi.advanceTimersByTimeAsync(29_000); });
    expect(result.current.summary).toBeNull();
  });

  it('drops a transient discrepancy and resumes the normal poll interval', async () => {
    vi.useFakeTimers();
    const zones = [{ id: A, updated_at: '2027-01-12T18:00:00Z' }];
    const activity = vi.spyOn(versionsApi, 'activity')
      .mockResolvedValueOnce({ zones: [{ id: A, updated_at: '2027-01-12T18:09:00Z' }] })
      .mockResolvedValue({ zones });
    const { result } = renderHook(() => useTeammateChanges('p1', zones, false));
    await act(async () => { await vi.advanceTimersByTimeAsync(TEAMMATE_POLL_MS); });
    expect(result.current.summary).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(4_000); });
    expect(activity).toHaveBeenCalledTimes(2);
    expect(result.current.summary).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(TEAMMATE_POLL_MS - 4_000); });
    expect(activity).toHaveBeenCalledTimes(3);
    expect(result.current.summary).toBeNull();
  });

  it('does not poll while this tab is saving', async () => {
    vi.useFakeTimers();
    const activity = vi.spyOn(versionsApi, 'activity').mockResolvedValue({ zones: [] });
    renderHook(() => useTeammateChanges('p1', [{ id: A, updated_at: null }], true));
    await act(async () => { await vi.advanceTimersByTimeAsync(TEAMMATE_POLL_MS * 3); });
    expect(activity).not.toHaveBeenCalled();
  });
});

describe('versions panel', () => {
  beforeEach(() => {
    vi.spyOn(versionsApi, 'list').mockResolvedValue({
      versions: [version('v2', 'Before moving the school'), version('v1', 'Before restoring “Draft”', 'auto')], can_edit: true, can_delete: false,
    });
  });

  it('saves a named version', async () => {
    const create = vi.spyOn(versionsApi, 'create').mockResolvedValue(version('v3', 'Option B'));
    render(wrapper(<VersionsPanel projectId="p1" projectName="Group 3" hasUnsavedDrawings={false} onRestored={vi.fn()} onOpenCopy={vi.fn()} />));
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Option B' } });
    fireEvent.click(screen.getByRole('button', { name: /Save version/ }));
    await waitFor(() => expect(create).toHaveBeenCalledWith('p1', 'Option B', ''));
  });

  it('asks before restoring and says the current work is kept', async () => {
    const restore = vi.spyOn(versionsApi, 'restore').mockResolvedValue({
      restored: version('v2', 'Before moving the school'), backup: version('v4', 'Before restoring', 'auto'), zone_count: 3,
    });
    const onRestored = vi.fn();
    render(wrapper(<VersionsPanel projectId="p1" projectName="Group 3" hasUnsavedDrawings onRestored={onRestored} onOpenCopy={vi.fn()} />));
    expect(screen.getByText(/A version only includes saved drawings/)).toBeInTheDocument();
    expect(await screen.findByText('Automatic')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Delete/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Restore Before moving the school' }));
    expect(screen.getByRole('alertdialog')).toHaveTextContent('saved first as an automatic version');
    expect(restore).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Restore this version/ }));
    await waitFor(() => expect(onRestored).toHaveBeenCalledOnce());
    expect(restore).toHaveBeenCalledWith('p1', 'v2');
  });

  it('saves a bench edit with the restored details revision', async () => {
    const bench = { id: 'bench-1', lng: -114.07, lat: 51.04, angle: 0 };
    let revision = 4;
    const currentDetails = () => ({ revision, can_edit: true, benches: [bench], trees: [], props: [], surfaces: [] });
    vi.spyOn(api, 'get').mockImplementation(async () => ({ data: currentDetails() }));
    vi.spyOn(versionsApi, 'restore').mockImplementation(async () => {
      revision = 5;
      return { restored: version('v2', 'Before moving the school'), backup: version('v4', 'Before restoring', 'auto'), zone_count: 3 };
    });
    const put = vi.spyOn(api, 'put').mockImplementation(async (_url, body) => {
      const edit = body as { expected_revision: number; benches: typeof bench[] };
      if (edit.expected_revision !== revision) throw Object.assign(new Error('Stale revision'), { status: 409 });
      revision++;
      return { data: { ...currentDetails(), benches: edit.benches } };
    });
    const onRestored = vi.fn();
    function DetailsEditor() {
      const { data } = useProjectDetails('p1');
      const [saved, setSaved] = useState('');
      return <>
        <button disabled={!data} onClick={() => {
          if (!data) return;
          void api.put('/api/v1/projects/p1/details', {
            expected_revision: data.revision,
            benches: data.benches.map(item => ({ ...item, angle: 90 })),
          }).then(() => setSaved('Bench saved'), () => setSaved('Bench revision conflict'));
        }}>Turn bench</button>
        <p>{saved}</p>
      </>;
    }
    render(wrapper(<>
      <DetailsEditor />
      <VersionsPanel projectId="p1" projectName="Group 3" hasUnsavedDrawings={false} onRestored={onRestored} onOpenCopy={vi.fn()} />
    </>));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Turn bench' })).toBeEnabled());
    fireEvent.click(await screen.findByRole('button', { name: 'Restore Before moving the school' }));
    fireEvent.click(screen.getByRole('button', { name: 'Restore this version' }));
    await waitFor(() => expect(onRestored).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole('button', { name: 'Turn bench' }));
    expect(await screen.findByText('Bench saved')).toBeInTheDocument();
    expect(put).toHaveBeenCalledWith('/api/v1/projects/p1/details', {
      expected_revision: 5, benches: [{ ...bench, angle: 90 }],
    });
  });

  it('saves as a copy and opens it', async () => {
    vi.spyOn(versionsApi, 'copy').mockResolvedValue({ id: 'p9', name: 'Copy of Group 3', zone_count: 3 });
    const open = vi.fn();
    render(wrapper(<VersionsPanel projectId="p1" projectName="Group 3" hasUnsavedDrawings={false} onRestored={vi.fn()} onOpenCopy={open} />));
    fireEvent.click(await screen.findByRole('button', { name: /Save as copy and open it/ }));
    await waitFor(() => expect(open).toHaveBeenCalledWith('p9'));
  });

  it('is read-only for viewers', async () => {
    vi.mocked(versionsApi.list).mockResolvedValue({ versions: [version('v2', 'Final')], can_edit: false, can_delete: false });
    render(wrapper(<VersionsPanel projectId="p1" projectName="Group 3" hasUnsavedDrawings={false} onRestored={vi.fn()} onOpenCopy={vi.fn()} />));
    expect(await screen.findByText('Final')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Restore/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('form', { name: 'Save a version' })).not.toBeInTheDocument();
  });
});

it('shows Versions beside Share in the project tools', () => {
  const onVersions = vi.fn();
  render(<StudioControls layersOpen={false} onLayers={vi.fn()} onReport={vi.fn()} onTeam={vi.fn()} onVersions={onVersions} onHelp={vi.fn()} />);
  const buttons = screen.getAllByRole('button').map(button => button.getAttribute('aria-label'));
  expect(buttons.indexOf('Versions')).toBe(buttons.indexOf('Share') + 1);
  fireEvent.click(screen.getByRole('button', { name: 'Versions' }));
  expect(onVersions).toHaveBeenCalledOnce();
});
