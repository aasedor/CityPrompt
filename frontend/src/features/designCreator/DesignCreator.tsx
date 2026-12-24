import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { CircleDashed, Download, ImagePlus, Save } from 'lucide-react';
import type { Mark } from './mark';
import { StudioDialog } from '@/features/projects/StudioControls';
import { api, modelLibraryApi, type UserGeneratedBuilding } from '@/services/api';
import { useAuthStore } from '@/store';
import type { SiteZone } from '@/types';
import {
  buildingEnvelope,
  changeForm,
  fitsCourt,
  isCourt,
  isSculpted,
  isTower,
  detailedCopy,
  defaults,
  finishes,
  heightOf,
  layouts,
  limits,
  readBrief,
  validDesign,
  type Design,
  type ParkPlan,
} from './design';
import { artworks } from './parkArt';
import { ParkStudio7, useBoundaryDraft, type ParkBoundary } from './ParkStudio7';
import { composePark } from './hybridPark';
import { parkLayout } from './parkLayout';
import type { ParkFrame } from './parkFrame';
import { exportDesign, Preview, renderedCanvas } from './preview';
import { referenceColours, samplePatch } from './reference';
import { LandscapeControls } from './LandscapeControls';
import { defaultLandscape, paths, waterFeatures } from './landscape';
import { StudioSuggestion, suggestionChanges, suggestionLabels, suggestionValue } from './StudioSuggestion';

type Props = {
  initial?: Design;
  parcel?: ParkFrame;
  boundary?: ParkBoundary;
  onDrawPark?: () => void;
  onUpdatePark?: (design: ParkPlan, resized?: number[][]) => Promise<void>;
  kind: Design['kind'];
  projectId: string;
  zones: SiteZone[];
  onClose: () => void;
  onBuilding: (model: UserGeneratedBuilding) => void;
  onPark: (design: ParkPlan) => void;
};
const field =
  'block mt-1 rounded-lg border border-slate-400 bg-white p-2 text-sm font-normal w-full min-w-0 min-h-10';
const button =
  'inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-400 bg-white px-3 py-2 text-sm font-bold text-slate-900 hover:bg-lime-50 disabled:opacity-50 min-h-10';
const label = 'block text-xs font-semibold text-slate-700 min-w-0';
// Creator settings are flat. PostgreSQL JSONB and localStorage can return their
// fields in different orders, and colour inputs normalize the case of hex codes.
function uniqueDesigns(items: Design[]) {
  const seen = new Set<string>();
  return items.filter((item) => {
    const id = JSON.stringify({ ...item, colour: item.colour.toLowerCase() }, (_, v) =>
      v && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, v[k]]),
          )
        : v,
    );
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

function SettingValue({ fieldName, value }: { fieldName: string; value: unknown }) {
  if (fieldName === 'colour' && typeof value === 'string')
    return (
      <span className="inline-flex items-center gap-1 align-middle normal-case">
        <span
          aria-hidden="true"
          className="h-4 w-4 rounded-full border border-slate-500"
          style={{ backgroundColor: value }}
        />
        {value.toUpperCase()}
      </span>
    );
  return <>{suggestionValue(value)}</>;
}

function load(key: string): Design[] {
  try {
    const a: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(a) ? a.filter(validDesign) : [];
  } catch {
    return [];
  }
}

function ReferenceStrip({
  photos,
  onPick,
  compact = false,
}: {
  photos: File[];
  onPick: (colour: string | null) => void;
  compact?: boolean;
}) {
  const [urls, setUrls] = useState<string[]>([]);
  const [point, move] = useState({ index: 0, x: 0.5, y: 0.5 });
  useEffect(() => {
    const next = photos.map((photo) => URL.createObjectURL(photo));
    setUrls(next);
    return () => next.forEach((url) => URL.revokeObjectURL(url));
  }, [photos]);
  if (compact)
    return (
      <div className={'grid w-full gap-2 ' + (urls.length > 1 ? 'grid-cols-2' : '')}>
        {urls.map((src, i) => (
          <img
            alt={'Reference ' + (i + 1)}
            key={src}
            src={src}
            className={
              'w-full rounded-lg object-contain ' +
              (urls.length > 2 ? 'h-[15dvh] sm:h-[22dvh]' : 'h-[21dvh] sm:h-[43dvh]')
            }
          />
        ))}
      </div>
    );
  return (
    <div className="mt-2 grid grid-cols-2 items-start gap-2">
      {urls.map((url, i) => (
        <button
          key={url}
          type="button"
          className="relative block w-fit max-w-full cursor-crosshair overflow-hidden rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-800"
          aria-label={'Pick colour from reference ' + (i + 1)}
          onKeyDown={(e) => {
            const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
            const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
            if (!dx && !dy) return;
            e.preventDefault();
            const clamp = (v: number) => Math.min(1, Math.max(0, v));
            move({ index: i, x: clamp(point.x + dx * 0.025), y: clamp(point.y + dy * 0.025) });
          }}
          onClick={(e) => {
            const image = e.currentTarget.querySelector('img')!;
            const rect = image.getBoundingClientRect();
            const x = e.detail ? (e.clientX - rect.left) / rect.width : point.x;
            const y = e.detail ? (e.clientY - rect.top) / rect.height : point.y;
            move({ index: i, x, y });
            onPick(samplePatch(image, x, y));
          }}
        >
          <img
            draggable={false}
            src={url}
            alt={'Reference ' + (i + 1)}
            className="block max-h-44 max-w-full"
          />
          {point.index === i && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white ring-1 ring-black"
              style={{ left: point.x * 100 + '%', top: point.y * 100 + '%' }}
            />
          )}
        </button>
      ))}
      {!compact && (
        <p className="text-xs text-slate-600">
          Pick a colour directly on a photo or use the swatches below. With a keyboard, move with the arrows
          and press Enter.
        </p>
      )}
    </div>
  );
}

export function DesignCreator({
  kind,
  projectId,
  zones,
  onClose,
  onPark,
  onBuilding,
  initial,
  parcel: originalParcel,
  boundary,
  onDrawPark,
  onUpdatePark,
}: Props) {
  const draft = useBoundaryDraft(originalParcel, boundary, zones);
  const { parcel } = draft;
  const user = useAuthStore((s) => s.user?.id);
  const key = 'cityprompt:creator:v1:' + user + ':' + projectId + ':' + kind;
  const [saved, setSaved] = useState(() => (user ? load(key) : []));
  const [d, set] = useState<Design>(() => {
    const base = initial ?? defaults[kind];
    if (!initial && base.kind === 'park' && parcel) {
      // Keep the reusable recipe within the existing rectangular template limits.
      // The actual fitted site is measured and rendered from the drawn polygon.
      const size = (v: number) => Math.max(24, Math.min(90, Math.round(v)));
      return { ...base, width: size(parcel.width), depth: size(parcel.depth), landscape: defaultLandscape };
    }
    return { ...base };
  });
  const [brief, setBrief] = useState('');
  const [message, say] = useState('');
  const [error, fail] = useState('');
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [retrySave, setRetrySave] = useState<Design>();
  const imported = useRef<{ design: Design; model: UserGeneratedBuilding } | undefined>(undefined);
  const resultNotice = useRef<HTMLDivElement>(null);
  const [sampling, sample] = useState(false);
  const [colours, palette] = useState<string[]>([]);
  const [photos, setPhotos] = useState<File[]>([]);
  const [photoDesign, setPhotoDesign] = useState(false);
  const [mode, setMode] = useState<'manual' | 'generate' | 'revise'>('manual');
  const [manual, showManual] = useState(!!initial);
  const [sizeEdited, setSizeEdited] = useState(false);
  const [source, setSource] = useState<'blank' | 'loaded' | 'generated'>(initial ? 'loaded' : 'blank');
  const [editing, setEditing] = useState(false);
  const [mark, setMark] = useState<Mark>();
  const [history, remember] = useState<{ before: Design; after: Design }>();
  const quick = mode !== 'manual';
  const settings = manual;
  const [newPrompt, showPrompt] = useState(false);
  const generated = isSculpted(d) || isTower(d) || source === 'generated';
  const review = quick && generated && !editing && !newPrompt;
  const endEdit = useCallback(() => {
    setMark(undefined);
    setEditing(false);
  }, []);
  const photoInput = useRef<HTMLInputElement>(null);
  const promptBox = useRef<HTMLDivElement>(null);
  const clearPhotos = () => {
    if (photoInput.current) photoInput.current.value = '';
    setPhotos([]);
    palette([]);
    say('');
  };
  const [comparison, compare] = useState<Design>();
  const start = !manual && source === 'blank' && !comparison;
  const [suggested, showSuggested] = useState(true);
  const displayed = (suggested && comparison) || d;
  const fit = useMemo(
    () =>
      parcel && displayed.kind === 'park' && validDesign(displayed)
        ? parkLayout(displayed, parcel)
        : undefined,
    [displayed, parcel],
  );
  const originalFocus = useRef<HTMLElement | null>(null);
  const compareButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (comparison) {
      compareButton.current?.focus();
      compareButton.current?.scrollIntoView?.({ block: 'center' });
    } else {
      originalFocus.current?.focus();
      originalFocus.current = null;
    }
  }, [comparison]);
  function applySuggestion(idea: Design) {
    compare(undefined);
    setSource('loaded');
    set(idea);
    say('Applied the suggestion. Check the preview before placing.');
    fail('');
  }
  const frame = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    if (saving) return;
    if (editing && !busy) endEdit();
    else if (comparison) compare(undefined);
    else if (!busy) onClose();
  }, [busy, saving, comparison, onClose, editing, endEdit]);
  const library = useMemo(
    () =>
      uniqueDesigns(
        [...saved, ...zones.map((z) => z.properties?.studio_design).filter(validDesign)].filter(
          (item) => item.kind === kind && (item.kind !== 'park' || !item.hybrid7 || !!parcel),
        ),
      ),
    [zones, saved, kind, parcel],
  );
  const edit = (changes: Partial<Design>) => {
    if (isSculpted(d) && changes.colour && !('volumes' in changes)) {
      changes = { ...changes, volumes: [{ ...d.volumes[0], colour: changes.colour }, ...d.volumes.slice(1)] };
    }
    if (d.kind === 'park' && ('centre' in changes || 'path' in changes) && !d.landscape)
      changes = { ...changes, landscape: defaultLandscape };
    set({ ...d, ...changes } as Design);
    fail('');
    say('');
  };
  function number(title: string, key: string, range: readonly number[]) {
    return (
      <label className={label}>
        {title}
        <input
          type="number"
          aria-label={title}
          disabled={Boolean(onUpdatePark && (key === 'width' || key === 'depth'))}
          step={1}
          min={range[0]}
          max={range[1]}
          className={field}
          value={Number.isFinite(Reflect.get(d, key)) ? Reflect.get(d, key) : ''}
          onChange={(e) => {
            setSizeEdited(true);
            edit({ [key]: e.target.valueAsNumber });
          }}
        />
        <span className="font-normal text-slate-500">{range.join('–')}</span>
      </label>
    );
  }
  function select(title: string, key: string, list: readonly string[]) {
    return (
      <label className={label}>
        {title}
        <select
          aria-label={title}
          className={field + ' capitalize'}
          value={Reflect.get(d, key)}
          onChange={(e) => edit({ [key]: e.target.value })}
        >
          {list.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>
      </label>
    );
  }
  function keepCopy(design: Design) {
    if (!user) return false;
    try {
      const list = uniqueDesigns([design, ...load(key)]);
      localStorage.setItem(key, JSON.stringify(list));
      setSaved(list);
      return true;
    } catch {
      return false;
    }
  }
  async function storeBuilding(d: Extract<Design, { kind: 'building' }>, file: File) {
    // Use the same private, validated upload path as a manually imported building.
    const model = await modelLibraryApi.importGlb(projectId, file, d.name.trim(), 'metres', undefined, d);
    imported.current = { design: d, model };
    if (frame.current)
      try {
        let blob: Blob | null = null;
        try {
          const { buildingPortrait } = await import('./buildingPortrait');
          blob = await buildingPortrait(d);
        } catch {
          // Low-memory devices may not support a separate WebGL context.
        }
        if (!blob || blob.size > 2 * 1024 * 1024) {
          const canvas = await renderedCanvas(frame.current, d);
          if (!canvas) return model;
          blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
        }
        if (blob && blob.size <= 2 * 1024 * 1024) {
          const data = new FormData();
          data.append('file', blob, 'design.png');
          const response = await api.put(
            '/api/v1/model-library/buildings/' + model.id + '/reference-image',
            data,
            { headers: { 'Content-Type': 'multipart/form-data' } },
          );
          model.preview_url = response.data.preview_url;
        }
      } catch {
        /* The library still has the GLB. Never repeat a successful import. */
      }
    return model;
  }
  async function saveGenerated(draft: Design, charge?: number) {
    if (draft.kind !== 'building') return;
    setSaving(true);
    setRetrySave(undefined);
    fail('');
    const price = charge === undefined ? '' : charge + ' credits used. ';
    say(price + 'Saving your building to Your models…');
    try {
      await storeBuilding(draft, await exportDesign(draft));
      toast.success('Building saved in Your models', { duration: 6000 });
      say('Building ready. ' + price + 'Saved in Buildings → Your models. Place it now or come back later.');
    } catch {
      setRetrySave(draft);
      say('Building ready. ' + price);
      fail('Could not save to Your models. Keep this window open and retry saving for free.');
    } finally {
      setSaving(false);
    }
  }
  function receive(draft: Design, charge: number) {
    remember(start ? undefined : { before: d, after: draft });
    setSource('generated');
    showPrompt(false);
    set(draft);
    endEdit();
    setRetrySave(undefined);
    fail('');
    const kept = keepCopy(draft);
    say(
      (draft.kind === 'park' ? 'Park ready. ' : 'Building ready. ') +
        charge +
        ' credits used. ' +
        (kept ? 'Design saved on this device. ' : '') +
        'Review the model before placing.',
    );
    requestAnimationFrame(() => resultNotice.current?.scrollIntoView?.({ block: 'start' }));
  }
  function save() {
    if (!user) return fail('Sign in to save your design.');
    if (keepCopy(d)) {
      say(
        parcel
          ? 'Saved the design on this device. Place or update the park to save its drawn boundary in this project.'
          : 'Saved on this device. Placing the design also saves it in this project.',
      );
      fail('');
    } else fail('Browser storage is unavailable. Place the design to keep it with your project.');
  }
  async function submit(download = false) {
    if (!validDesign(d) || busy || saving || draft.problem) return;
    if (!download && d.kind === 'building' && imported.current?.design === d) {
      onBuilding(imported.current.model);
      return;
    }
    if (d.kind === 'park' && !download) {
      if (!onUpdatePark) {
        onPark(d);
        return;
      }
      setBusy(true);
      fail('');
      try {
        if (draft.coordinates) await onUpdatePark(d, draft.coordinates);
        else await onUpdatePark(d);
        onClose();
      } catch {
        fail('Could not update this park. Check your connection and try again.');
      } finally {
        setBusy(false);
      }
      return;
    }
    setBusy(true);
    fail('');
    say('Preparing your 3D model…');
    try {
      const file = parcel ? await exportDesign(d, parcel) : await exportDesign(d);
      if (download) {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(file);
        link.download = file.name;
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(link.href), 30000);
        say('GLB download started.');
        return;
      }
      if (d.kind !== 'building') return;
      onBuilding(await storeBuilding(d, file));
    } catch (e) {
      const detail = (e as { response?: { data?: { detail?: unknown } } }).response?.data?.detail;
      say('');
      fail(
        typeof detail === 'string'
          ? detail
          : 'Could not prepare the model. Your settings are still here. Please try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  const hybrid = d.kind === 'park' && d.hybrid7;
  const freePreset = hybrid && hybrid !== 'custom' && !photoDesign;
  const valid = validDesign(d);
  return (
    <StudioDialog
      layout="default"
      title={
        comparison
          ? 'Compare designs'
          : onUpdatePark && initial
            ? 'Edit park'
            : kind === 'park'
              ? 'Create a park'
              : 'Create a building'
      }
      onClose={close}
    >
      {kind === 'park' && onDrawPark && start && !photos.length && !brief && (
        <div className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-slate-900">
          <button
            type="button"
            disabled={busy}
            onClick={onDrawPark}
            className="rounded-lg bg-slate-900 px-4 py-2 font-bold text-white"
          >
            Draw park boundary on map
          </button>
          <p className="mt-2">
            Draw a boundary to design from a photo with AI or try five editable Hybrid RLASM 7.0 designs for
            free. Skip this step for a rectangular park.
          </p>
        </div>
      )}
      {parcel && (
        <div className="mb-4 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-950">
          <strong>
            Drawn park · {Math.round(parcel.area).toLocaleString()} m² · {parcel.ring.length} corners
          </strong>
          <br />
          {freePreset
            ? 'This design fits your drawn site and uses no AI credits.'
            : hybrid === 'custom' && review
              ? 'Your custom design is ready. Adjust the layout for free before placing it.'
              : 'AI uses your image and a diagram of this site to design paths, planting and a centrepiece. Uploading is free. Review the credit limit before submitting.'}
          {parcel.site && (
            <details className="mt-2">
              <summary className="cursor-pointer font-semibold">View site diagram</summary>
              <svg
                role="img"
                aria-label="Park outline, nearby paths and possible entrances"
                className="mt-2 h-52 w-full rounded-lg bg-stone-50"
                viewBox={[
                  -parcel.width / 2 - 14,
                  -parcel.depth / 2 - 14,
                  parcel.width + 28,
                  parcel.depth + 28,
                ].join(' ')}
              >
                {parcel.site.blocks.map((b, i) => (
                  <polygon key={'b' + i} points={b.join(' ')} fill="#919799" />
                ))}
                <polygon points={parcel.ring.join(' ')} fill="#c8e8ac" stroke="#196848" strokeWidth=".5" />
                {parcel.site.paths.map((p, i) => (
                  <polyline
                    key={'p' + i}
                    points={p.join(' ')}
                    stroke="#155bbe"
                    strokeWidth="1.5"
                    fill="none"
                  />
                ))}
                {parcel.site.approaches.map(({ gate: [x, z] }, i) => (
                  <circle key={i} cx={x} cy={z} r="1.6" fill="#d05216" />
                ))}
              </svg>
              <p className="mt-1 text-xs">
                Green park · Blue walking routes · Orange possible entrances · Grey nearby footprints
              </p>
            </details>
          )}
        </div>
      )}
      {parcel && d.kind === 'park' && onUpdatePark && !comparison && !editing && (
        <ParkStudio7
          active={d.hybrid7}
          draft={draft}
          canResize={!!boundary}
          locked={busy || saving || sampling}
          choosePhoto={() => {
            setPhotoDesign(true);
            showPrompt(true);
            photoInput.current?.click();
          }}
          choose={(style) => {
            setPhotoDesign(false);
            clearPhotos();
            showPrompt(false);
            if (style) set(composePark(d, style));
            else {
              const copy = { ...d };
              delete copy.hybrid7;
              set(copy);
              draft.changeScale(1);
            }
            setSource('loaded');
            if (style) setMode('manual');
            showManual(true);
            remember(undefined);
            say('');
            fail('');
          }}
        />
      )}
      <div className="grid gap-5 text-slate-900 md:grid-cols-[1.1fr_1fr]">
        <div className="min-w-0 md:sticky md:top-16 md:self-start">
          <div ref={resultNotice} className="scroll-mt-16">
            {message && (
              <div className="mb-2 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-sm font-semibold text-teal-950">
                <p role="status">{message}</p>
                {saving && (
                  <progress aria-label="Saving to Your models" className="mt-2 w-full accent-teal-700" />
                )}
              </div>
            )}
            {error && (
              <div role="alert" className="mb-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-950">
                <p>{error}</p>
                {retrySave === d && (
                  <button
                    type="button"
                    disabled={busy}
                    className={button}
                    onClick={() => void saveGenerated(d)}
                  >
                    Retry save · free
                  </button>
                )}
              </div>
            )}
          </div>
          {comparison && (
            <div role="group" aria-label="Preview version" className="mb-2 flex gap-2">
              <button
                type="button"
                className={button + ' aria-pressed:bg-lime-100'}
                aria-pressed={!suggested}
                onClick={() => showSuggested(false)}
              >
                My design
              </button>
              <button
                ref={compareButton}
                type="button"
                className={button + ' aria-pressed:bg-lime-100'}
                aria-pressed={suggested}
                onClick={() => showSuggested(true)}
              >
                Suggestion
              </button>
            </div>
          )}
          {start ? (
            <div
              ref={frame}
              className="rounded-xl border border-dashed border-slate-400 bg-slate-50 p-3 text-center"
            >
              <button
                type="button"
                disabled={busy || saving || sampling}
                onClick={() => photoInput.current?.click()}
                className="flex min-h-36 w-full flex-col items-center justify-center gap-2 rounded-lg p-2 text-sm font-bold hover:bg-slate-100 sm:min-h-72"
              >
                {photos.length ? (
                  <ReferenceStrip photos={photos} compact onPick={() => {}} />
                ) : (
                  <ImagePlus size={36} strokeWidth={1.5} />
                )}
                {sampling
                  ? 'Reading photos…'
                  : photos.length
                    ? 'Replace reference photos'
                    : 'Upload a reference photo'}
                {!photos.length && (
                  <span className="text-xs font-normal text-slate-600">
                    Up to four JPG, PNG or WebP files · 5 MB each
                  </span>
                )}
              </button>
              {!!photos.length && (
                <button type="button" disabled={busy} onClick={clearPhotos} className="text-xs underline">
                  Remove photos ({photos.length})
                </button>
              )}
            </div>
          ) : valid ? (
            <Preview
              parcel={parcel}
              design={displayed}
              frame={frame}
              onMark={editing ? setMark : undefined}
              busy={busy}
            />
          ) : (
            <div className="rounded-xl bg-amber-50 p-6 text-amber-950" role="alert">
              {isCourt(d) && !fitsCourt(d)
                ? 'A garden court needs at least 26 × 18 m and 3 storeys. Adjust the size or choose Straight block.'
                : 'Give the design a name and use whole numbers within the displayed ranges.'}
            </div>
          )}
          {valid && !comparison && !editing && (
            <div className="mt-2 flex flex-wrap gap-2">
              {mode === 'revise' && isSculpted(d) && (
                <button
                  type="button"
                  className={button}
                  disabled={busy || saving || sampling}
                  onClick={() => {
                    setEditing(true);
                    say('');
                    fail('');
                    frame.current?.scrollIntoView?.({ block: 'center' });
                  }}
                >
                  <CircleDashed size={16} />
                  Circle &amp; edit
                </button>
              )}
              {history && (history.after === d || history.before === d) && (
                <button
                  type="button"
                  className={button}
                  disabled={busy || saving || sampling}
                  onClick={() => {
                    const undo = d === history.after;
                    set(undo ? history.before : history.after);
                    say(undo ? 'Previous model restored.' : 'Updated model restored.');
                    fail('');
                  }}
                >
                  {history.after === d ? 'Undo change' : 'Redo change'}
                </button>
              )}
            </div>
          )}
          {valid && !editing && !start && (
            <div className="mt-3 rounded-xl bg-slate-100 p-3 text-sm" aria-live="polite">
              <p className="font-bold">
                {parcel
                  ? Math.round(parcel.area).toLocaleString() + ' m² fitted'
                  : d.width + ' × ' + d.depth + ' m · ' + (d.width * d.depth).toLocaleString() + ' m²'}{' '}
                {d.kind === 'park' ? 'park' : 'plot'}
              </p>
              <p>
                {displayed.kind === 'building'
                  ? displayed.storeys +
                    (isTower(displayed) ? ' pod levels · ' : ' storeys · ') +
                    heightOf(displayed).toFixed(1) +
                    ' m high · ' +
                    displayed.use
                  : (fit?.trees.length ?? displayed.trees) +
                    ' trees · ' +
                    (fit?.seats.length ?? displayed.benches) +
                    ' benches · ' +
                    displayed.pathWidth +
                    ' m paths' +
                    (artworks.some((a) => a === displayed.centre) ? ' · ' + displayed.centre : '')}
              </p>
              {fit && displayed.kind === 'park' && (
                <p>
                  {fit.beds.length} planting areas · {fit.walks.length} paths{fit.loop ? ' and a loop' : ''}.
                  {fit.entries.length
                    ? ' ' +
                      fit.entries.length +
                      ' pedestrian ' +
                      (fit.entries.length === 1 ? 'connection.' : 'connections.')
                    : ' No nearby path connected. You can still place this park.'}
                  {fit.trees.length < displayed.trees ||
                  fit.seats.length < displayed.benches ||
                  (displayed.path === 'loop' && !fit.loop) ||
                  (displayed.beds && !fit.beds.length)
                    ? ' Some features were reduced to keep paths and edges clear.'
                    : ''}
                </p>
              )}
              {isTower(displayed) && (
                <p className="mt-1 text-xs">
                  Observation tower · {displayed.tower.pod} m pod diameter ·{' '}
                  {displayed.reference === 'calgary-tower' ? 'restaurant' : 'deck'} at {displayed.tower.deck}{' '}
                  m.
                  {displayed.reference === 'calgary-tower' && (
                    <>
                      {' '}
                      Calgary Tower dimensions from the{' '}
                      <a
                        href="https://www.calgarytower.com/architecture"
                        rel="noreferrer"
                        target="_blank"
                        className="underline"
                      >
                        operator
                      </a>{' '}
                      and{' '}
                      <a
                        href="https://archive.sdgcounties.ca/uploads/r/dundas-county-archives/9/4/6/9466d4a633d0475af888b2a06942df56fd5bbcc05713fd0a037511505a65db91/1968-07-03.pdf#page=4"
                        target="_blank"
                        rel="noreferrer"
                        className="underline"
                      >
                        1968 report
                      </a>
                      .
                    </>
                  )}{' '}
                  Crown, entrance and glazing are approximate.
                </p>
              )}
              {displayed.kind === 'building' && (
                <p className="mt-1 text-xs">
                  Estimated floor area {buildingEnvelope(displayed).gfa.toLocaleString()} m² ·{' '}
                  {isTower(displayed)
                    ? 'pod only, excludes the shaft and spire'
                    : 'excludes balconies and roof amenities'}
                </p>
              )}
            </div>
          )}
          {!editing && !start && (
            <p className="mt-2 text-xs text-slate-600">
              {comparison
                ? 'Switch views freely. Your design stays unchanged until you use the suggestion.'
                : 'Editing, previewing and placing your model are free.'}
            </p>
          )}
        </div>
        {comparison && (
          <div className="space-y-3 rounded-xl border border-teal-300 bg-teal-50 p-4 text-sm md:self-start">
            <h2 className="font-bold">Review the suggestion</h2>
            <p className="break-words">
              {d.name} · {suggested ? 'Showing the suggestion' : 'Showing your design'}
            </p>
            <dl className="divide-y divide-teal-200">
              {suggestionChanges(d, comparison).map(({ key, before, value }) => (
                <div key={key} className="flex flex-wrap justify-between gap-1 py-2">
                  <dt className="font-semibold capitalize">{suggestionLabels[key] ?? key}</dt>
                  <dd className="capitalize">
                    <SettingValue fieldName={key} value={before} /> →{' '}
                    <SettingValue fieldName={key} value={value} />
                  </dd>
                </div>
              ))}
            </dl>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={button} onClick={() => compare(undefined)}>
                Back to settings
              </button>
              <button
                type="button"
                className="min-h-11 rounded-lg border-2 border-slate-900 bg-[#c9ff3d] px-3 py-2 font-bold hover:bg-lime-200"
                onClick={() => applySuggestion(comparison)}
              >
                Use suggestion
              </button>
            </div>
          </div>
        )}
        <fieldset
          hidden={!!comparison}
          className="min-w-0 space-y-3"
          disabled={busy || saving || !!comparison}
        >
          {onUpdatePark && !parcel && (
            <p className="text-sm">
              Editing this park in place. To change its size, start a copy from Create park.
            </p>
          )}
          {!editing && (!onUpdatePark || (parcel && !initial)) && library.length > 0 && (
            <label className={label}>
              Start from a saved design
              <select
                aria-label="Start from a saved design"
                disabled={sampling}
                className={field}
                value=""
                onChange={(e) => {
                  if (e.target.value !== '') {
                    const chosen = library[Number(e.target.value)];
                    set(
                      parcel && d.kind === 'park' && chosen.kind === 'park'
                        ? { ...chosen, width: d.width, depth: d.depth }
                        : chosen,
                    );
                    draft.changeScale(1);
                    setSource('loaded');
                    showManual(!isSculpted(chosen));
                    showPrompt(false);
                    remember(undefined);
                    clearPhotos();
                    setBrief('');
                    say('Editing a copy. Existing placements stay unchanged.');
                    fail('');
                  }
                }}
              >
                <option value="">Choose a copy to edit</option>
                {library.map((t, i) => (
                  <option key={i} value={i}>
                    {t.name} · {t.width} × {t.depth} m · {i + 1}
                  </option>
                ))}
              </select>
            </label>
          )}
          {!editing && (settings || isTower(d)) && (
            <label className={label}>
              Design name
              <input
                className={field}
                maxLength={64}
                value={d.name}
                onChange={(e) => edit({ name: e.target.value })}
              />
            </label>
          )}
          <div ref={promptBox} className="rounded-xl border border-slate-200 bg-slate-50 p-3">
            {review && (
              <div className="space-y-2 text-sm">
                <h3 className="font-bold">Review your model</h3>
                {brief && <p className="break-words text-slate-700">{brief}</p>}
                <p>
                  Rotate the preview to inspect each side.
                  {mode === 'revise' && isSculpted(d) ? ' Choose Circle & edit to change one part.' : ''}
                </p>
              </div>
            )}
            <div hidden={editing || review} className={!editing && !review ? 'flex flex-col gap-2' : ''}>
              <label className={label}>
                Describe your {kind}
                <textarea
                  className={field}
                  rows={3}
                  value={brief}
                  maxLength={900}
                  placeholder={
                    kind === 'building'
                      ? quick || start
                        ? 'Like the photo, but only 10 storeys tall'
                        : '6 storeys, 48 × 34 m, mixed-use garden court, pale brick and timber eaves'
                      : parcel
                        ? 'Try 18 trees, 6 benches and 3 m paths'
                        : '40 × 36 m garden with curved paths, freeform beds and a pond'
                  }
                  onChange={(e) => setBrief(e.target.value)}
                />
              </label>
              {settings && (
                <div className="mt-2 flex items-center gap-3">
                  <button
                    type="button"
                    className={button}
                    disabled={!brief.trim()}
                    onClick={() => {
                      const result = readBrief(d, brief);
                      if (
                        onUpdatePark &&
                        (result.design.width !== d.width || result.design.depth !== d.depth)
                      ) {
                        fail('Keep this park’s original dimensions or create a copy.');
                        return;
                      }
                      set(result.design);
                      fail(result.issues.join(' '));
                      say(
                        result.changed.length
                          ? 'Updated ' +
                              result.changed
                                .map((key) => (key === 'balconyStyle' ? 'balcony style' : key))
                                .join(', ') +
                              '. Review the controls below.'
                          : 'No settings changed. Try the terms shown in the controls.',
                      );
                    }}
                  >
                    Apply description
                  </button>
                  <span className="text-xs text-slate-600">Matches the options below locally.</span>
                </div>
              )}
              <details
                hidden={start || !!freePreset}
                className={quick ? '-order-1 text-sm' : 'mt-2 text-sm'}
                open={quick || undefined}
              >
                <summary className="cursor-pointer py-1 font-semibold">
                  {quick ? 'Upload a reference photo' : 'Add reference photos or sample colours'}
                </summary>
                {quick ? (
                  <p className="mb-2 text-xs">Up to four JPG, PNG or WebP files · 5 MB each</p>
                ) : (
                  <p className="mb-2 text-xs">
                    Sample colours from up to four photos on this device. Photos stay local unless you choose
                    to include them in an AI request.
                  </p>
                )}
                <input
                  ref={photoInput}
                  type="file"
                  multiple
                  accept="image/jpeg,image/png,image/webp"
                  className="w-full text-xs"
                  aria-label="Reference photos"
                  disabled={sampling}
                  onChange={async (e) => {
                    const files = Array.from(e.currentTarget.files ?? []);
                    if (!files.length) return;
                    setPhotos([]);
                    palette([]);
                    say('');
                    if (files.length > 4) {
                      clearPhotos();
                      return fail('Choose at most four photos.');
                    }
                    sample(true);
                    fail('');
                    try {
                      const samples = await Promise.all(files.map(referenceColours));
                      palette([...new Set(samples.flat())]);
                      setPhotos(files);
                      if (parcel) promptBox.current?.scrollIntoView?.({ block: 'nearest' });
                      say(quick ? '' : 'Photos added. You can pick a colour or keep your current finish.');
                    } catch {
                      clearPhotos();
                      fail('Choose up to four readable JPG, PNG or WebP images under 5 MB each.');
                    } finally {
                      sample(false);
                    }
                  }}
                />
                {photos.length > 0 && (
                  <ReferenceStrip
                    photos={photos}
                    compact={!settings}
                    onPick={(colour) => {
                      if (!colour) return fail('Choose an opaque area of the photo.');
                      palette((previous) =>
                        [colour, ...previous.filter((value) => value !== colour)].slice(0, 20),
                      );
                      edit({ colour });
                      say('Applied ' + colour + ' to the ' + (kind === 'building' ? 'facade.' : 'paving.'));
                    }}
                  />
                )}
                {settings && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {colours.map((c) => (
                      <button
                        key={c}
                        type="button"
                        className="h-9 w-9 rounded-full border border-slate-500 aria-pressed:ring-2 aria-pressed:ring-slate-900 aria-pressed:ring-offset-2"
                        aria-label={'Use ' + c}
                        aria-pressed={d.colour === c}
                        style={{ backgroundColor: c }}
                        onClick={() => edit({ colour: c })}
                      />
                    ))}
                  </div>
                )}
                {photos.length > 0 && (
                  <button type="button" className="mt-2 underline" onClick={clearPhotos}>
                    Remove photos ({photos.length})
                  </button>
                )}
              </details>
            </div>
            {!freePreset && (
              <StudioSuggestion
                start={start}
                sizeEdited={sizeEdited}
                fixedFootprint={!!onUpdatePark}
                parcel={parcel}
                review={review}
                onReady={setMode}
                sampling={sampling || !!draft.problem}
                editing={editing}
                mark={mark}
                cancelEdit={endEdit}
                onResult={receive}
                onLibraryResult={async (draft, charge) => {
                  receive(draft, charge);
                  await saveGenerated(draft, charge);
                }}
                projectId={projectId}
                design={d}
                brief={brief}
                photos={photos}
                setBusy={setBusy}
                apply={applySuggestion}
                compare={(idea) => {
                  originalFocus.current =
                    document.activeElement instanceof HTMLElement ? document.activeElement : null;
                  showSuggested(true);
                  compare(idea);
                }}
              />
            )}
          </div>
          {quick && generated && !editing && !isTower(d) && (
            <button
              type="button"
              className="block text-sm font-bold text-teal-900 underline"
              onClick={() => showPrompt(!newPrompt)}
            >
              {newPrompt ? 'Back to model' : 'Create a new version from a description'}
            </button>
          )}
          {!editing && !isTower(d) && (
            <button
              type="button"
              className="block text-sm font-bold text-teal-900 underline"
              aria-expanded={manual}
              onClick={() => showManual(!manual)}
            >
              {manual ? 'Hide manual controls' : 'Edit settings manually · free'}
            </button>
          )}
          {settings && !editing && !isTower(d) && (
            <>
              <div className="grid grid-cols-3 gap-2">
                {!parcel && number('Width (m)', 'width', limits[kind].width)}
                {!parcel && number('Depth (m)', 'depth', limits[kind].depth)}
                {d.kind === 'building'
                  ? number('Storeys', 'storeys', limits.building.storeys)
                  : !hybrid && number('Path (m)', 'pathWidth', limits.park.pathWidth)}
              </div>
              {d.kind === 'building' ? (
                <>
                  {d.version === 2 && (
                    <label className={label}>
                      Building form
                      <select
                        aria-label="Building form"
                        className={field}
                        value={d.form ?? 'block'}
                        onChange={(e) => {
                          set(changeForm(d, e.target.value === 'garden court'));
                          fail('');
                          say('');
                        }}
                      >
                        <option value="block">Straight block</option>
                        <option value="garden court">Garden court · curved and stepped</option>
                        {isSculpted(d) && <option value="sculpted">Custom shape</option>}
                      </select>
                      {isCourt(d) && (
                        <span className="font-normal text-slate-600">
                          Two wings step down around a garden. The entrance faces the courtyard. Storeys set
                          the tallest part.
                        </span>
                      )}
                    </label>
                  )}
                  <div className={isCourt(d) ? 'grid grid-cols-2 gap-2' : 'grid grid-cols-3 gap-2'}>
                    {select('Use', 'use', ['mixed use', 'residential', 'office'])}
                    {!isCourt(d) && !isSculpted(d) && select('Roof', 'roof', ['terrace', 'gable', 'flat'])}
                    {select('Entrance', 'entry', ['left', 'centre', 'right'])}
                  </div>
                  {isSculpted(d) ? (
                    <div className="space-y-2">
                      <p className="text-xs">
                        Storeys set the tallest part. Changing the building form replaces these parts.
                      </p>
                      {d.volumes.map((v, i) => (
                        <label className="flex items-center gap-2 text-sm" key={i}>
                          <input
                            aria-label={'Part ' + (i + 1) + ' colour'}
                            type="color"
                            value={v.colour}
                            onChange={(e) => {
                              const volumes = d.volumes.map((a, k) =>
                                i === k ? { ...a, colour: e.target.value } : a,
                              );
                              edit({ volumes, colour: volumes[0].colour });
                            }}
                          />
                          {i + 1} · {v.plan} · {v.skin} · {v.crown} roof
                        </label>
                      ))}
                    </div>
                  ) : d.version === 2 ? (
                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {select('Cladding', 'cladding', ['brick', 'timber', 'smooth'])}
                      <label className={label}>
                        Balconies
                        <select
                          aria-label="Balconies"
                          className={field + ' capitalize'}
                          disabled={d.storeys < 2}
                          value={d.balconies && d.storeys > 1 ? d.balconyStyle : 'none'}
                          onChange={(e) =>
                            edit(
                              e.target.value === 'none'
                                ? { balconies: false }
                                : {
                                    balconies: true,
                                    balconyStyle: e.target.value === 'recessed' ? 'recessed' : 'projecting',
                                  },
                            )
                          }
                        >
                          <option value="none">None</option>
                          <option value="projecting">{isCourt(d) ? 'Wraparound' : 'Projecting'}</option>
                          {!isCourt(d) && <option value="recessed">Recessed</option>}
                        </select>
                      </label>
                      {select('Roof edge', 'eaves', ['simple', 'timber'])}
                    </div>
                  ) : (
                    <div className="space-y-2">
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          checked={d.balconies}
                          onChange={(e) => edit({ balconies: e.target.checked })}
                        />
                        Upper-floor balconies
                      </label>
                      <button type="button" className={button} onClick={() => edit(detailedCopy(d))}>
                        Add architectural details to this copy
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    {select('Centre', 'centre', [...layouts, ...waterFeatures, ...artworks])}
                    {select('Paths', 'path', paths)}
                    {hybrid && number('Path width (m)', 'pathWidth', limits.park.pathWidth)}
                    {number('Trees', 'trees', limits.park.trees)}
                    {number('Benches', 'benches', limits.park.benches)}
                  </div>
                  <LandscapeControls park={d} edit={edit} />
                </>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-2 text-sm font-semibold">
                  {isSculpted(d) ? 'Part 1' : kind === 'building' ? 'Facade' : 'Paving'}
                  <input type="color" value={d.colour} onChange={(e) => edit({ colour: e.target.value })} />
                </label>
                {Object.entries(finishes).map(([name, c]) => (
                  <button
                    key={c}
                    type="button"
                    title={name}
                    aria-label={'Use ' + name}
                    onClick={() => edit({ colour: c })}
                    aria-pressed={d.colour === c}
                    style={{ backgroundColor: c }}
                    className="h-8 w-8 rounded-full border border-slate-400 aria-pressed:ring-2 aria-pressed:ring-slate-900 aria-pressed:ring-offset-2"
                  />
                ))}
              </div>
            </>
          )}
          {!editing && !start && (
            <div className="flex flex-wrap gap-2 border-t pt-3">
              <button type="button" className={button} disabled={!valid} onClick={save}>
                <Save size={15} />
                Save on device
              </button>
              <button
                type="button"
                className={button}
                disabled={!valid || !!draft.problem}
                onClick={() => void submit(true)}
              >
                <Download size={15} />
                GLB
              </button>
              <button
                type="button"
                className="min-h-11 flex-1 rounded-lg border-2 border-slate-900 bg-[#c9ff3d] px-3 py-2 text-sm font-extrabold disabled:opacity-50"
                disabled={!valid || busy || saving || !!draft.problem}
                onClick={() => void submit()}
              >
                {onUpdatePark && initial ? 'Update park' : 'Place ' + kind}
              </button>
            </div>
          )}
        </fieldset>
      </div>
    </StudioDialog>
  );
}
