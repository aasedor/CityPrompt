import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { StudioDialog } from '../projects/StudioControls';
import { refreshArchitectureCredits } from './ArchitectureStatus';
import { CANONICAL_CHOICES } from '../pickPlace/canonicalCatalogue';
import { api, resolveApiFileUrl, type UserGeneratedBuilding } from '@/services/api';

const modes = {
  photograph: 'Photograph',
  description: 'Description',
  drawings: 'Drawings',
  modify: 'Modify a building',
};
type Mode = keyof typeof modes;
type Job = {
  id: string;
  stage: string;
  cancel?: boolean;
  model?: UserGeneratedBuilding;
  message?: string;
  maximum: number;
  charged?: number;
  estimated_api_usd?: number;
  pending?: boolean;
  score?: number;
};
type BuildingBudget = {
  limit: number;
  remaining: number;
  available: number;
  pending: number;
  overrun: boolean;
  resets: string;
};
type History = { modes: Record<string, number>; research: boolean; jobs: Job[]; budget?: BuildingBudget };

function budgetWarning(budget: BuildingBudget | undefined, cost: number | undefined) {
  if (!budget || !cost) return '';
  if (budget.pending) return 'A previous creation is pending. Check its status before submitting again.';
  if (budget.overrun) return 'Building generation is paused for a cost review.';
  if (budget.remaining < cost) return 'The monthly building allowance cannot cover this quality level.';
  if (budget.available < cost) return 'Your account needs at least ' + cost + ' credits for this quality level.';
  return '';
}
const stages: Record<string, string> = {
  queued: 'Queued',
  analysing: 'Analysing references',
  dimensions: 'Checking dimensions',
  designing: 'Preparing architectural components',
  geometry: 'Building geometry',
  materials: 'Applying materials',
  rendering: 'Rendering the exported model',
  reviewing: 'Reviewing the views',
  correcting: 'Refining the design',
  optimizing: 'Saving the selected model',
  ready: 'Saved in Your models',
  failed: 'Generation failed',
  cancelled: 'Cancelled',
};
const measurements = {
  width: 'Width (m)',
  depth: 'Depth (m)',
  height: 'Eave or roof deck (m)',
  storeys: 'Storeys including garden',
  floor: 'Typical floor (m)',
  entry: 'Entrance above grade (m)',
};
const choices = {
  wall: [
    'red brick',
    'brown brick',
    'historic brick',
    'sandstone',
    'brownstone',
    'limestone',
    'concrete',
    'stucco',
    'wood siding',
    'timber',
    'painted metal',
    'weathered metal',
    'glass',
  ],
  roof: ['flat', 'gable', 'hip'],
  ground_use: ['residential', 'commercial', 'lobby'],
};
const button =
  'min-h-11 rounded-lg border border-slate-300 px-3 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50';
const control = 'mt-1 w-full rounded-lg border border-slate-300 bg-white p-2 text-sm font-normal';
const primary =
  'min-h-11 rounded-lg border-2 border-slate-950 bg-[#c9ff3d] px-4 font-bold text-slate-950 disabled:opacity-50';
const active = (j: Job) => !['ready', 'failed', 'cancelled'].includes(j.stage);
const catalog = CANONICAL_CHOICES.filter((c) => c.domain === 'building');

export function architectureBrief(mode: Mode, data: FormData) {
  const locks: Record<string, number | string> = {};
  for (const key of Object.keys(measurements)) if (data.get(key)) locks[key] = Number(data.get(key));
  for (const key of [...Object.keys(choices), 'style'])
    if (data.get(key)) locks[key] = String(data.get(key)).trim();
  const source = String(data.get('source') || '');
  const choice = catalog.find((c) => c.id === source);
  return {
    mode,
    description: String(data.get('description') || '').trim(),
    quality: data.get('quality'),
    locks,
    performance: data.get('performance'),
    fidelity: data.get('fidelity'),
    research: data.get('research') === 'on',
    previous_id: source.startsWith('model/') ? source.slice(6) : null,
    catalogue: choice ? [choice.option.label, choice.option.description].join(' — ').slice(0, 640) : '',
  };
}

export default function ArchitectureGenerator({
  projectId,
  onClose,
  onPlace,
  onWatch,
}: {
  projectId: string;
  onClose: () => void;
  onPlace: (m: UserGeneratedBuilding) => void;
  onWatch?: (id?: string) => void;
}) {
  const [mode, setMode] = useState<Mode>('photograph');
  const [quality, setQuality] = useState('standard');
  const [history, setHistory] = useState<History>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const request = useRef('');
  const accountWatcher = useRef(onWatch);
  const url = '/api/v1/architecture/' + projectId + '/jobs';
  const running = history?.jobs.find(active);
  const runningId = running?.id;
  const cost = history?.modes[quality];
  const budget = history?.budget;
  const warning = budgetWarning(budget, cost);
  const refresh = useCallback(async () => {
    const { data } = await api.get<History>(url);
    setHistory(data);
    accountWatcher.current?.(data.jobs.find(active)?.id);
    setQuality((q) => (data.modes[q] ? q : Object.keys(data.modes)[0] || 'standard'));
    return data;
  }, [url]);
  useEffect(() => {
    void refresh().catch(() =>
      setError('Cannot load your building history. Check that you own the project.'),
    );
  }, [refresh]);
  useEffect(() => {
    if (!runningId) return;
    const timer = setInterval(() => {
      void refresh()
        .then((state) => {
          const done = state.jobs.find((j) => j.id === runningId);
          if (done && !active(done)) {
            refreshArchitectureCredits();
            setNotice(
              done.model ? done.model.name + ' is ready in Your models.' : done.message || stages[done.stage],
            );
          }
        })
        .catch(() => setError('Connection interrupted. Checking again shortly.'));
    }, 4000);
    return () => clearInterval(timer);
  }, [refresh, runningId]);
  const reportError = (e: unknown) => {
    const detail = (e as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
    setError(typeof detail === 'string' ? detail : 'Check your generation history before trying again.');
  };
  async function start(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!cost || busy || running || warning) return;
    const form = new FormData(event.currentTarget);
    const body = new FormData();
    const files = form
      .getAll('files')
      .filter((item): item is File => typeof item !== 'string' && item.size > 0);
    if (
      files.length > 6 ||
      files.some((f) => f.size > 8388608) ||
      files.reduce((t, f) => t + f.size, 0) > 16777216
    ) {
      setError('Use up to six files, 8 MB each and 16 MB combined.');
      return;
    }
    request.current ||= crypto.randomUUID();
    body.append('request_id', request.current);
    body.append('brief', JSON.stringify(architectureBrief(mode, form)));
    body.append('quote', String(cost));
    files.forEach((file) => body.append('files', file));
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const { data } = await api.post<Job>(url, body, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: 90000,
      });
      accountWatcher.current?.(active(data) ? data.id : undefined);
      refreshArchitectureCredits();
      setHistory((prev) => prev && { ...prev, jobs: [data, ...prev.jobs.filter((j) => j.id !== data.id)] });
      request.current = '';
    } catch (e) {
      reportError(e);
      void refresh().catch(() => {});
    } finally {
      setBusy(false);
    }
  }
  async function download(id: string, name: string) {
    try {
      const { data } = await api.get(url + '/' + id + '/files/' + name, {
        responseType: 'blob',
        timeout: 60000,
      });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(data);
      a.download = name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
    } catch (e) {
      reportError(e);
    }
  }
  const list = history?.jobs.map((job) => (
    <article
      className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 p-3"
      key={job.id}
    >
      {job.model?.preview_url && (
        <img
          alt=""
          className="h-20 w-20 rounded-lg object-contain"
          src={resolveApiFileUrl(job.model.preview_url)}
        />
      )}
      <div className="min-w-0 flex-1">
        <strong>{job.model?.name || stages[job.stage]}</strong>
        <p>
          {job.message ||
            (active(job)
              ? 'You can close this window and keep designing.'
              : job.model
                ? 'Saved in Your models.'
                : '')}
        </p>
        {active(job) ? (
          <progress aria-label={stages[job.stage]} className="mt-2 w-full accent-lime-600" />
        ) : (
          !job.pending && (
            <span>
              {job.charged ?? 0} {job.charged === 1 ? 'credit' : 'credits'} used
              {job.estimated_api_usd !== undefined && ' · Estimated API cost US$' + job.estimated_api_usd.toFixed(6)}
            </span>
          )
        )}
      </div>
      {active(job) && (
        <button
          type="button"
          className={button}
          disabled={job.cancel}
          onClick={() =>
            void api
              .post(url + '/' + job.id + '/cancel')
              .then(refresh)
              .then(refreshArchitectureCredits)
              .catch(reportError)
          }
        >
          {job.cancel ? 'Cancelling…' : 'Cancel'}
        </button>
      )}
      {job.model && (
        <>
          <button type="button" className={primary} onClick={() => onPlace(job.model!)}>
            Place building
          </button>
          <details className="w-full">
            <summary className="cursor-pointer">Download model and inspections</summary>
            <div className="mt-2 flex flex-wrap gap-2">
              {[
                'building.glb',
                'district.glb',
                'editable.blend',
                'recipe.json',
                'design.json',
                'review.json',
                'report.json',
                'front.png',
                'rear.png',
                'left.png',
                'right.png',
                'corner.png',
                'back.png',
                'street.png',
                'aerial.png',
                'entry.png',
                'detail.png',
              ].map((name) => (
                <button
                  type="button"
                  key={name}
                  className={button}
                  onClick={() => void download(job.id, name)}
                >
                  {name}
                </button>
              ))}
            </div>
          </details>
        </>
      )}
    </article>
  ));
  return (
    <StudioDialog title="Generate Building" onClose={onClose}>
      <div className="space-y-4 text-sm text-slate-900">
        <p className="rounded-lg bg-amber-50 p-3 text-amber-950">
          Admin pilot · Simple forms work best. Photo matching is experimental. If review rejects the
          model, your credits are returned. Provider costs can still apply.
        </p>
        {error && (
          <p role="alert">
            {error}{' '}
            <button
              className="underline"
              onClick={() =>
                void refresh()
                  .then(() => setError(''))
                  .catch(reportError)
              }
            >
              Refresh
            </button>
          </p>
        )}
        {notice && <p role="status">{notice}</p>}
        {!history && !error && <p role="status">Loading generation options…</p>}
        {history && !Object.keys(history.modes).length && (
          <p>Generation is currently unavailable. Saved buildings are still accessible.</p>
        )}
        {budget && !!cost && !running && (
          <div className="space-y-1 rounded-lg bg-slate-100 px-3 py-2">
            <p className="font-semibold">
              Admin building allowance · {budget.remaining.toLocaleString('en-CA')} of{' '}
              {budget.limit.toLocaleString('en-CA')} credits remaining
            </p>
            <p>
              Shared across admins and cofounders. Resets {budget.resets.slice(0, 10)} UTC.
              Your account has {budget.available.toLocaleString('en-CA')} credits.
            </p>
            {warning && <p role="alert" className="font-semibold text-amber-950">{warning}</p>}
            {warning && !error && (
              <button type="button" className="underline" onClick={() => void refresh().catch(reportError)}>
                Refresh allowance
              </button>
            )}
          </div>
        )}
        {running && <div role="status">{list?.[0]}</div>}
        {history && Object.keys(history.modes).length > 0 && !running && (
          <form onSubmit={start} className="space-y-4">
            <fieldset className="grid grid-cols-2 gap-2 sm:grid-cols-4" disabled={busy}>
              <legend className="sr-only">Source</legend>
              {(Object.keys(modes) as Mode[]).map((id) => (
                <button
                  type="button"
                  key={id}
                  aria-pressed={mode === id}
                  className={button + ' aria-pressed:border-slate-950 aria-pressed:bg-lime-100'}
                  onClick={() => setMode(id)}
                >
                  {modes[id]}
                </button>
              ))}
            </fieldset>
            {mode === 'modify' && (
              <label className="block font-semibold">
                Starting point
                <select required name="source" className={control} defaultValue="">
                  <option value="">Choose a building</option>
                  <optgroup label="Your project">
                    {history.jobs.map(
                      (j) =>
                        j.model && (
                          <option key={j.id} value={'model/' + j.model.id}>
                            {j.model.name}
                          </option>
                        ),
                    )}
                  </optgroup>
                  <optgroup label="Catalogue inspiration">
                    {catalog.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.option.label}
                      </option>
                    ))}
                  </optgroup>
                </select>
                <span className="font-normal">
                  Creates a new model. Catalogue choices supply a description. Project models supply their
                  saved design.
                </span>
              </label>
            )}
            {(mode === 'photograph' || mode === 'drawings') && (
              <label
                key={mode}
                className="block rounded-xl border border-dashed border-slate-400 bg-slate-50 p-4 font-semibold"
              >
                {mode === 'drawings'
                  ? 'Plans, sections or elevations · JPEG, PNG or WebP'
                  : 'Add up to six photographs'}
                <input
                  className="mt-2 block w-full file:mr-3 file:rounded-md file:bg-white file:p-2"
                  name="files"
                  type="file"
                  multiple
                  required
                  accept="image/jpeg,image/png,image/webp"
                />
                <span className="font-normal">
                  8 MB per file · 16 MB total. Written dimensions take priority over visual estimates.
                </span>
              </label>
            )}
            <label className="block font-semibold">
              {mode === 'modify'
                ? 'What would you change?'
                : mode === 'description'
                  ? 'Describe your building'
                  : 'Instructions (optional)'}
              <textarea
                name="description"
                className={control}
                maxLength={3000}
                required={mode === 'modify' || mode === 'description'}
                rows={3}
                placeholder={
                  mode === 'modify'
                    ? 'Add two storeys and a shop at street level.'
                    : 'A four-level Brooklyn brownstone with a raised entrance and iron railings.'
                }
              />
            </label>
            <details>
              <summary className="cursor-pointer font-semibold">Dimensions and architectural details</summary>
              <p className="mt-2">These values take priority. Leave fields blank to estimate.</p>
              <div className="mt-2 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {Object.entries(measurements).map(([key, label]) => (
                  <label key={key}>
                    {label}
                    <input
                      type="number"
                      min="0"
                      step={key === 'storeys' ? 1 : 'any'}
                      name={key}
                      className={control}
                    />
                  </label>
                ))}
                <label>
                  Style
                  <input name="style" maxLength={90} className={control} />
                </label>
                {Object.entries(choices).map(([key, options], i) => (
                  <label key={key}>
                    {['Primary material', 'Roof', 'Ground-floor use'][i]}
                    <select name={key} className={control}>
                      <option value="">Automatic</option>
                      {options.map((o) => (
                        <option key={o}>{o}</option>
                      ))}
                    </select>
                  </label>
                ))}
                <label>
                  Reference
                  <select name="fidelity" className={control}>
                    <option value="close">Match closely</option>
                    <option value="inspired">Take inspiration</option>
                  </select>
                </label>
                <label>
                  Model detail
                  <select name="performance" className={control}>
                    <option value="balanced">Full detail</option>
                    <option value="district">Lighter for districts</option>
                  </select>
                </label>
              </div>
            </details>
            {history.research && (
              <label className="block">
                <input type="checkbox" name="research" /> Search public references for this building. Avoid
                private addresses.
              </label>
            )}
            <div className="flex flex-wrap items-end gap-3">
              <label className="grow font-semibold">
                Quality
                <select
                  className={control + ' capitalize'}
                  name="quality"
                  value={quality}
                  onChange={(e) => setQuality(e.target.value)}
                >
                  {Object.keys(history.modes).map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <button className={primary} disabled={!cost || busy || !!warning}>
                {busy ? 'Submitting…' : 'Generate · up to ' + cost + ' credits'}
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Your instructions, references and selected design go to OpenAI. Only upload files you have
              permission to share. Results are saved in this project. Check dimensions before use.
            </p>
          </form>
        )}
        {!!list?.length && (
          <section className="space-y-2">
            <h3 className="font-bold">Generation history</h3>
            {running ? list.slice(1) : list}
          </section>
        )}
      </div>
    </StudioDialog>
  );
}
