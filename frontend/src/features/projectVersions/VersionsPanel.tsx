import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Copy, History, Loader2, RotateCcw, Save, Trash2 } from 'lucide-react';
import { versionsApi, type ProjectVersionInfo } from '@/services/api';
import { referenceLayerQueryKey } from '@/features/referenceLayers/api';

export const versionsQueryKey = (projectId: string) => ['project-versions', projectId] as const;

function when(value: string | null): string {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function errorText(error: unknown, fallback: string): string {
  const detail = (error as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  return typeof detail === 'string' ? detail : fallback;
}

/**
 * Saved versions of the whole project. A group can save a named version
 * before a big change, go back to any version (the current state is saved
 * automatically first, so a restore can itself be undone), or branch off
 * into an independent copy.
 */
export function VersionsPanel({ projectId, projectName, hasUnsavedDrawings, onRestored, onOpenCopy }: {
  projectId: string; projectName: string; hasUnsavedDrawings: boolean;
  onRestored: () => void | Promise<void>; onOpenCopy: (projectId: string) => void;
}) {
  const queryClient = useQueryClient();
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [confirming, setConfirming] = useState<ProjectVersionInfo | null>(null);
  const [copyName, setCopyName] = useState(`Copy of ${projectName}`);
  const versions = useQuery({ queryKey: versionsQueryKey(projectId), queryFn: () => versionsApi.list(projectId) });
  const refreshList = () => queryClient.invalidateQueries({ queryKey: versionsQueryKey(projectId) });

  const save = useMutation({
    mutationFn: () => versionsApi.create(projectId, name.trim() || 'Saved version', note.trim()),
    onSuccess: async (version) => {
      setName(''); setNote('');
      toast.success(`Saved “${version.name}”`);
      await refreshList();
    },
    onError: (error) => toast.error(errorText(error, 'The version could not be saved. Try again.')),
  });

  const restore = useMutation({
    mutationFn: (version: ProjectVersionInfo) => versionsApi.restore(projectId, version.id),
    onSuccess: async (result) => {
      setConfirming(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['project', projectId] }),
        queryClient.invalidateQueries({ queryKey: ['site-zones', projectId] }),
        queryClient.invalidateQueries({ queryKey: ['project-details', projectId] }),
        queryClient.invalidateQueries({ queryKey: referenceLayerQueryKey(projectId) }),
        refreshList(),
      ]);
      await onRestored();
      toast.success(`Restored “${result.restored.name}”. The work before it was saved as “${result.backup.name}”.`);
    },
    onError: (error) => toast.error(errorText(error, 'The version could not be restored. Nothing was changed.')),
  });

  const remove = useMutation({
    mutationFn: (version: ProjectVersionInfo) => versionsApi.remove(projectId, version.id),
    onSuccess: async () => { await refreshList(); },
    onError: (error) => toast.error(errorText(error, 'The version could not be deleted.')),
  });

  const copy = useMutation({
    mutationFn: () => versionsApi.copy(projectId, copyName.trim()),
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['projects'] });
      toast.success(`Created “${result.name}”. It is yours alone; teammates are not shared on it.`);
      onOpenCopy(result.id);
    },
    onError: (error) => toast.error(errorText(error, 'The copy could not be created.')),
  });

  const canEdit = versions.data?.can_edit ?? false;
  const canDelete = versions.data?.can_delete ?? false;
  const submit = (event: FormEvent) => { event.preventDefault(); save.mutate(); };

  return <div className="space-y-5 text-sm text-slate-800">
    {hasUnsavedDrawings && <p role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
      Some drawings are still waiting to save. A version only includes saved drawings.
    </p>}

    {canEdit && <form onSubmit={submit} className="space-y-2 rounded-xl border border-slate-200 p-3" aria-label="Save a version">
      <h3 className="flex items-center gap-2 font-semibold text-slate-950"><Save size={16} /> Save a version</h3>
      <p className="text-slate-600">Save the whole project as it is now, before a big change. Anyone in the group can go back to it.</p>
      <label className="block font-medium">Name
        <input value={name} onChange={event => setName(event.target.value)} maxLength={120} placeholder="For example: Before moving the school"
          className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3" />
      </label>
      <label className="block font-medium">Note (optional)
        <textarea value={note} onChange={event => setNote(event.target.value)} maxLength={2000} rows={2}
          className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" />
      </label>
      <button type="submit" disabled={save.isPending}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-slate-900 px-4 font-semibold text-white disabled:opacity-60">
        {save.isPending ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} Save version
      </button>
    </form>}

    <section aria-label="Saved versions" className="space-y-2">
      <h3 className="flex items-center gap-2 font-semibold text-slate-950"><History size={16} /> Saved versions</h3>
      {versions.isLoading && <p role="status" className="flex items-center gap-2"><Loader2 size={15} className="animate-spin" /> Loading versions…</p>}
      {versions.isError && <p role="alert">Versions could not load. <button className="font-semibold underline" onClick={() => { void versions.refetch(); }}>Try again</button></p>}
      {versions.data && versions.data.versions.length === 0 && <p className="text-slate-600">No saved versions yet.</p>}
      <ul className="space-y-2">
        {versions.data?.versions.map(version => <li key={version.id} className="rounded-lg border border-slate-200 p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-semibold text-slate-950">{version.name}{version.kind === 'auto' && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-700">Automatic</span>}</p>
            <p className="text-xs text-slate-600">{[version.created_by_name, when(version.created_at)].filter(Boolean).join(' · ')}</p>
          </div>
          {version.note && <p className="mt-1 text-slate-700">{version.note}</p>}
          <p className="mt-1 text-xs text-slate-600">{version.zone_count} {version.zone_count === 1 ? 'drawing' : 'drawings'}</p>
          {confirming?.id === version.id ? <div role="alertdialog" aria-label={`Restore ${version.name}`} className="mt-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-950">
            <p>Replace the whole project with “{version.name}” for everyone in the group? The project as it is now will be saved first as an automatic version, so you can undo this.</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <button type="button" onClick={() => restore.mutate(version)} disabled={restore.isPending}
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-amber-700 px-3 font-semibold text-white disabled:opacity-60">
                {restore.isPending ? <Loader2 size={16} className="animate-spin" /> : <RotateCcw size={16} />} Restore this version
              </button>
              <button type="button" onClick={() => setConfirming(null)} className="min-h-11 rounded-lg px-3 font-semibold underline">Cancel</button>
            </div>
          </div> : <div className="mt-2 flex flex-wrap gap-2">
            {canEdit && <button type="button" onClick={() => setConfirming(version)} aria-label={`Restore ${version.name}`}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 font-semibold hover:bg-lime-50">
              <RotateCcw size={16} /> Restore
            </button>}
            {canDelete && <button type="button" onClick={() => remove.mutate(version)} aria-label={`Delete ${version.name}`} disabled={remove.isPending}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg px-3 font-semibold text-red-800 hover:bg-red-50">
              <Trash2 size={16} /> Delete
            </button>}
          </div>}
        </li>)}
      </ul>
    </section>

    {canEdit && <section aria-label="Save as copy" className="space-y-2 rounded-xl border border-slate-200 p-3">
      <h3 className="flex items-center gap-2 font-semibold text-slate-950"><Copy size={16} /> Save as copy</h3>
      <p className="text-slate-600">Make your own separate project from this one to try an idea without changing the group's work.</p>
      <label className="block font-medium">Copy name
        <input value={copyName} onChange={event => setCopyName(event.target.value)} maxLength={255}
          className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-3" />
      </label>
      <button type="button" onClick={() => copy.mutate()} disabled={copy.isPending}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-slate-900 px-4 font-semibold disabled:opacity-60">
        {copy.isPending ? <Loader2 size={16} className="animate-spin" /> : <Copy size={16} />} Save as copy and open it
      </button>
    </section>}
  </div>;
}

export function TeammateChangesBanner({ description, onReload, onDismiss }: { description: string; onReload: () => void; onDismiss: () => void }) {
  return <div role="status" className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl border border-sky-300 bg-sky-50 p-3 text-sm text-sky-950 shadow-lg">
    <p className="min-w-0 flex-1">This project has newer saved changes, for example from a teammate: {description}. Reload to see them before you keep editing.</p>
    <button type="button" onClick={onReload} className="min-h-11 rounded-lg bg-sky-800 px-3 font-semibold text-white">Reload project</button>
    <button type="button" onClick={onDismiss} className="min-h-11 rounded-lg px-3 font-semibold underline">Not now</button>
  </div>;
}
