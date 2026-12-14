import { useCallback, useEffect, useRef, useState } from 'react';
import { resolveApiFileUrl } from '@/services/api';
import type { SavedRender } from '@/types';
import type { EditorFrame } from '@/components/viewer/globe/direct3dCapture';
import { downloadStudyPng } from './studyPng';
import { sameCamera } from './sameCamera';

type Side = 'existing' | 'proposed';
interface FramePair { existing: EditorFrame; proposed: EditorFrame }
interface SideRender { id: string; imageUrl: string }
const button = 'min-h-11 rounded-lg border border-slate-400 px-3 py-1 text-sm font-semibold disabled:opacity-50';

export default function BeforeAfterPanel({ capture, savedRenders }: {
  capture: (signal: AbortSignal) => Promise<FramePair>;
  savedRenders: readonly SavedRender[];
}) {
  const [views, setViews] = useState<FramePair | null>(null);
  const [selected, setSelected] = useState<Partial<Record<Side, SideRender>>>({});
  const [divider, setDivider] = useState(50);
  const [busy, setBusy] = useState(true);
  const [status, setStatus] = useState('');
  const request = useRef<AbortController | null>(null);
  const currentCapture = useRef(capture);
  currentCapture.current = capture;
  const blobUrls = useRef(new Set<string>());

  const takeViews = useCallback(async () => {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setStatus('Capturing the two views…');
    try {
      const pair = await currentCapture.current(controller.signal);
      if (!controller.signal.aborted) {
        setViews(pair);
        for (const url of blobUrls.current) URL.revokeObjectURL(url);
        blobUrls.current.clear();
        setSelected({});
        setStatus('');
      }
    } catch (error) {
      if (!controller.signal.aborted) setStatus(error instanceof Error ? error.message : 'The comparison could not be captured.');
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void takeViews(), 0);
    const urls = blobUrls.current;
    return () => {
      window.clearTimeout(timer);
      request.current?.abort();
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, [takeViews]);

  const options = savedRenders.filter(render => render.provenance_url && render.camera_revision_sha256);
  async function chooseRender(side: Side, id: string) {
    if (!views || request.current) return;
    if (!id) {
      const oldUrl = selected[side]?.imageUrl;
      if (oldUrl) { URL.revokeObjectURL(oldUrl); blobUrls.current.delete(oldUrl); }
      setSelected(current => ({ ...current, [side]: undefined }));
      setStatus('');
      return;
    }
    const saved = options.find(render => render.id === id);
    if (!saved?.provenance_url) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setStatus('Checking the saved camera…');
    try {
      const provenance = await fetch(resolveApiFileUrl(saved.provenance_url), { signal: controller.signal });
      if (!provenance.ok) throw new Error('The saved camera details could not be opened.');
      const record = await provenance.json() as { capture?: { camera?: unknown } };
      if (!sameCamera(views[side].camera, record.capture?.camera)) {
        throw new Error('Choose an image saved at this same camera position and framing.');
      }
      const response = await fetch(resolveApiFileUrl(saved.image_url), { signal: controller.signal });
      if (!response.ok) throw new Error('The saved image could not be opened.');
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      const imageUrl = URL.createObjectURL(blob);
      blobUrls.current.add(imageUrl);
      const image = new Image();
      image.src = imageUrl;
      try {
        await image.decode();
        const aspect = views[side].width / views[side].height;
        if (Math.abs((image.naturalWidth / image.naturalHeight) / aspect - 1) > 0.015) {
          throw new Error('This image has a different crop. Choose an image saved from the full view.');
        }
        if (controller.signal.aborted) return;
        const oldUrl = selected[side]?.imageUrl;
        if (oldUrl) { URL.revokeObjectURL(oldUrl); blobUrls.current.delete(oldUrl); }
        setSelected(current => ({ ...current, [side]: { id, imageUrl } }));
        setStatus('');
      } catch (error) {
        URL.revokeObjectURL(imageUrl);
        blobUrls.current.delete(imageUrl);
        throw error;
      }
    } catch (error) {
      if (!controller.signal.aborted) setStatus(error instanceof Error ? error.message : 'The saved image could not be opened.');
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const existing = views && (selected.existing?.imageUrl ?? views.existing.imageUrl);
  const proposed = views && (selected.proposed?.imageUrl ?? views.proposed.imageUrl);
  async function exportPair() {
    if (!existing || !proposed || busy) return;
    setBusy(true);
    try {
      await downloadStudyPng([
        { imageUrl: existing, label: selected.existing ? 'Before · saved render' : 'Existing · Google Maps context' },
        { imageUrl: proposed, label: selected.proposed ? 'After · saved render' : 'Proposed · Google Maps context' },
      ], 'before-and-after.png');
      setStatus('PNG downloaded.');
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'The PNG could not be saved.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="space-y-3">
    {status && <p role="status" className="text-sm text-slate-700">{status}</p>}
    {views && existing && proposed && <>
      <div className="relative mx-auto max-w-4xl overflow-hidden rounded-lg bg-slate-950"
        style={{ aspectRatio: views.proposed.width / views.proposed.height }}>
        <img src={proposed} alt="After view" className="absolute inset-0 h-full w-full object-cover" />
        <img src={existing} alt="Before view" className="absolute inset-0 h-full w-full object-cover"
          style={{ clipPath: `inset(0 ${100 - divider}% 0 0)` }} />
        <span className="absolute left-3 top-3 rounded bg-slate-950/85 px-2 py-1 text-sm text-white">{selected.existing ? 'Before · saved render' : 'Existing'}</span>
        <span className="absolute right-3 top-3 rounded bg-slate-950/85 px-2 py-1 text-sm text-white">{selected.proposed ? 'After · saved render' : 'Proposed'}</span>
        <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 w-1 -translate-x-1/2 bg-white shadow-[0_0_0_1px_#0f172a]" style={{ left: `${divider}%` }}>
          <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white px-3 py-2 text-lg text-slate-950 shadow">↔</span>
        </div>
        <div className="absolute inset-0 focus-within:ring-4 focus-within:ring-inset focus-within:ring-cyan-400">
          <input className="absolute inset-0 m-0 h-full w-full cursor-ew-resize opacity-0" type="range" min={0} max={100}
            aria-label="Before and after divider" aria-valuetext={`${divider}% before, ${100 - divider}% after`}
            value={divider} onChange={event => setDivider(Number(event.target.value))} />
        </div>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {(['existing', 'proposed'] as const).map(side => <label key={side} className="text-sm font-medium">
          {side === 'existing' ? 'Before image' : 'After image'}
          <select className="mt-1 block min-h-11 w-full rounded-lg border border-slate-300 px-2" disabled={busy}
            value={selected[side]?.id ?? ''} onChange={event => void chooseRender(side, event.target.value)}>
            <option value="">{side === 'existing' ? 'Existing city' : 'Proposed editor view'}</option>
            {options.map(render => <option key={render.id} value={render.id}>
              {render.style ?? 'Saved render'} · {new Date(render.created_at).toLocaleString()}
            </option>)}
          </select>
        </label>)}
      </div>
    </>}
    <div className="flex flex-wrap gap-2">
      <button type="button" disabled={busy} className={button} onClick={() => void takeViews()}>Capture again</button>
      <button type="button" disabled={busy || !views} className={button} onClick={() => void exportPair()}>Download side-by-side PNG</button>
    </div>
  </div>;
}
