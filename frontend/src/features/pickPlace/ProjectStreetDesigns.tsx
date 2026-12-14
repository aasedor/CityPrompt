import { useEffect, useRef, useState } from 'react';
import { isAxiosError } from 'axios';
import { api } from '@/services/api';
import { validDesign, type CustomSection } from './customStreetSection';

interface SavedDesign {
  id: string;
  revision: number;
  design: CustomSection;
}
export function ProjectStreetDesigns({
  project,
  design,
  onOpen,
}: {
  project: string;
  design: CustomSection;
  onOpen: (s: CustomSection) => void;
}) {
  const [records, setRecords] = useState<SavedDesign[]>([]);
  const [current, setCurrent] = useState<SavedDesign>();
  const [busy, setBusy] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [message, setMessage] = useState('');
  const pendingId = useRef<string>();
  const path = '/api/v1/projects/' + encodeURIComponent(project) + '/street-designs';
  useEffect(() => {
    const abort = new AbortController();
    api
      .get<SavedDesign[]>(path, { signal: abort.signal })
      .then((r) => {
        if (!abort.signal.aborted)
          setRecords((prev) => [...r.data.filter((i) => !prev.some((p) => p.id === i.id)), ...prev]);
      })
      .catch(() => {
        if (!abort.signal.aborted) setMessage('Could not load project designs. Reopen the editor to retry.');
      });
    return () => abort.abort();
  }, [path]);
  async function save(copy: boolean) {
    if (busy) return;
    pendingId.current ??= crypto.randomUUID();
    const id = !copy && current ? current.id : pendingId.current;
    setBusy(true);
    setMessage('');
    setConflict(false);
    try {
      const saved =
        copy && current?.design.name === design.name
          ? { ...design, name: design.name.slice(0, 70) + ' copy' }
          : design;
      const { data } = await api.put<SavedDesign>(path + '/' + id, {
        revision: !copy && current ? current.revision : 0,
        design: saved,
      });
      setRecords((prev) => [...prev.filter((item) => item.id !== id), data]);
      setCurrent(data);
      if (copy) onOpen(data.design);
      pendingId.current = undefined;
      setMessage('Saved to this project.');
    } catch (err) {
      setConflict(isAxiosError(err) && err.response?.status === 409);
      setMessage(
        isAxiosError(err) && typeof err.response?.data?.detail === 'string'
          ? err.response.data.detail
          : 'Could not save to the project. Your work is still open.',
      );
    } finally {
      setBusy(false);
    }
  }
  const button =
    'min-h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold disabled:opacity-50';
  const changed = current && JSON.stringify(current.design) !== JSON.stringify(design);
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-slate-50 p-3">
      <label className="grid gap-1 text-xs">
        Saved project designs
        <select
          aria-label="Saved project designs"
          className={button}
          value={current?.id ?? ''}
          disabled={busy}
          onChange={(e) => {
            const record = records.find((r) => r.id === e.target.value);
            if (!record) return;
            onOpen(structuredClone(record.design));
            setConflict(false);
            setCurrent(record);
            pendingId.current = undefined;
            setMessage('');
          }}
        >
          <option value="">Choose a saved design…</option>
          {records.map((r) => (
            <option key={r.id} value={r.id}>
              {r.design.name}
            </option>
          ))}
        </select>
      </label>
      <button
        className={button}
        disabled={busy || !validDesign(design, true)}
        onClick={() => void save(false)}
      >
        Save design
      </button>
      {current && (
        <button
          className={button}
          disabled={busy || !validDesign(design, true)}
          onClick={() => void save(true)}
        >
          Save as copy
        </button>
      )}
      {conflict && current && (
        <button
          className={button}
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const { data } = await api.get<SavedDesign[]>(path);
              setRecords(data);
              const latest = data.find((r) => r.id === current.id);
              if (latest) {
                onOpen(latest.design);
                setCurrent(latest);
                setConflict(false);
                setMessage('Opened the latest saved version.');
              }
            } catch {
              setMessage('Could not reopen the latest version.');
            } finally {
              setBusy(false);
            }
          }}
        >
          Reopen latest version
        </button>
      )}
      <span role="status" className="text-xs">
        {busy
          ? 'Saving…'
          : changed && message === 'Saved to this project.'
            ? 'Unsaved changes'
            : message || (changed ? 'Unsaved changes' : '')}
      </span>
    </div>
  );
}
