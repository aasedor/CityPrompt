import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useNarrowViewport } from '@/hooks/useNarrowViewport';
import { createPortal } from 'react-dom';
import { Check, FileText, HelpCircle, History, Layers, Loader2, Map, Maximize2, Minimize2, RotateCw, Users, X } from 'lucide-react';

export function StudioToolSheet({navigation,notice,children}:{navigation:ReactNode;notice?:ReactNode;children:ReactNode}) {
  const narrow=useNarrowViewport();
  const [expanded,setExpanded]=useState(false);
  const id=useId();
  return <div className="pointer-events-auto h-full">
    {navigation}
    {notice && <div className="mb-2">{notice}</div>}
    {narrow && <button type="button" aria-expanded={expanded} aria-controls={id}
      aria-label={expanded?'Hide design tools':'Show design tools'} onClick={()=>setExpanded(value=>!value)}
      className="mt-2 min-h-11 w-full rounded-xl border-2 border-slate-900 bg-[#fff9ec] px-3 text-sm font-bold text-slate-950 shadow-lg">
      {expanded?'Show more map':'Open design tools'}
    </button>}
    <div id={id} hidden={narrow && !expanded}>{children}</div>
  </div>;
}

export function StudioControls({ layersOpen, onLayers, onReport, onTeam, onVersions, onPlanMap, onHelp }: {
  layersOpen: boolean; onLayers: () => void; onReport: () => void; onTeam: () => void; onVersions?: () => void;
  onPlanMap?: () => void; onHelp: () => void;
}) {
  const button = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold text-slate-900 hover:bg-lime-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900';
  return <nav aria-label="Project tools" className="flex flex-wrap gap-1 rounded-xl border border-slate-300 bg-white/95 p-1 shadow-lg backdrop-blur-sm">
    <button type="button" className={button} onClick={onLayers} aria-expanded={layersOpen} aria-label="Layers"><Layers size={17} /><span className="hidden sm:inline">Layers</span></button>
    {onPlanMap && <button type="button" className={button} onClick={onPlanMap} aria-label="Plan map"><Map size={17} /><span className="hidden sm:inline">Plan map</span></button>}
    <button type="button" className={button} onClick={onReport} aria-label="Planning report"><FileText size={17} /><span className="hidden sm:inline">Planning report</span></button>
    <button type="button" className={button} onClick={onTeam} aria-label="Share"><Users size={17} /><span className="hidden sm:inline">Share</span></button>
    {onVersions && <button type="button" className={button} onClick={onVersions} aria-label="Versions"><History size={17} /><span className="hidden sm:inline">Versions</span></button>}
    <button type="button" className={button} onClick={onHelp} aria-label="Help"><HelpCircle size={17} /><span className="hidden sm:inline">Help</span></button>
  </nav>;
}

export function StudioSaveStatus({ saving, draftCount, loadError, onRetry, onReload, draftsPersistOnDevice = true, discardableCount = 0, onDiscardRejected, saveError }: {
  saving: boolean; draftCount: number; loadError: boolean; onRetry: () => void; onReload: () => void; draftsPersistOnDevice?: boolean;
  discardableCount?: number; onDiscardRejected?: () => void; saveError?: string | null;
}) {
  const readableError = saveError?.includes('Polygon boundary self-intersects or overlaps')
    ? `This outline has crossing or overlapping edges. ${discardableCount > 0
      ? 'Discard the rejected drawing, then draw it again.'
      : draftCount > 0 ? 'Redraw the outline without crossing edges, then save again.'
      : 'Reload the saved version, then move the corners so the edges do not cross.'}`
    : saveError?.includes('changed after you loaded it')
      ? 'Someone in your group changed this object after you loaded it. Reload the saved version to see their change, then make your edit again.'
      : saveError;
  if (loadError) return <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
    Saved drawings could not load. Your project may contain more work.
    <button onClick={onReload} className="mt-2 flex min-h-11 items-center gap-2 font-semibold underline"><RotateCw size={16} /> Try loading again</button>
  </div>;
  if (saving) return <p role="status" className="flex items-center gap-2 px-1 py-2 text-sm text-slate-700"><Loader2 size={15} className="animate-spin" /> Saving your drawings…</p>;
  if (draftCount) return <div role="status" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
    {draftCount} {draftCount === 1 ? 'drawing is' : 'drawings are'} {draftsPersistOnDevice
      ? 'kept on this device and waiting to save.' : 'kept in this tab only. Keep the tab open and save again.'}
    {readableError && <p role="alert" className="mt-2">{readableError}</p>}
    <button onClick={onRetry} className="mt-2 flex min-h-11 items-center gap-2 font-semibold underline"><RotateCw size={16} /> Save again</button>
    {discardableCount > 0 && <button onClick={onDiscardRejected} className="mt-1 flex min-h-11 items-center font-semibold underline">
      Discard {discardableCount === 1 ? 'rejected drawing' : `${discardableCount} rejected drawings`}
    </button>}
  </div>;
  if (saveError) return <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">
    {readableError}<button onClick={onReload} className="mt-2 flex min-h-11 items-center gap-2 font-semibold underline"><RotateCw size={16} /> Reload saved version</button>
  </div>;
  return <p role="status" className="flex items-center gap-2 px-1 py-2 text-sm text-slate-700"><Check size={15} /> Drawings saved</p>;
}

export function StudioDialog({ title, onClose, children, layout = 'default', expanded = false, onToggleExpand }: {
  title: string; onClose: () => void; children: ReactNode;
  layout?: 'default' | 'catalogue' | 'compact'; expanded?: boolean; onToggleExpand?: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const element = panel.current;
    element?.focus();
    const keyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose(); }
      if (event.key !== 'Tab' || !element) return;
      const nodes = [...element.querySelectorAll<HTMLElement>('button:not([disabled]),a[href],input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex="0"]')]
        .filter((node) => node.getClientRects().length > 0);
      const first = nodes[0]; const last = nodes[nodes.length - 1];
      if (!first) { event.preventDefault(); return; }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === element)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === element)) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', keyDown, true);
    return () => { document.removeEventListener('keydown', keyDown, true); previous?.focus(); };
  }, [onClose]);
  const catalogue = layout === 'catalogue';
  return createPortal(<div className={`fixed inset-0 z-[220] flex items-center justify-center bg-slate-950/60 backdrop-blur-sm ${expanded ? '' : catalogue ? 'p-2 sm:p-4' : 'p-3 sm:p-6'}`} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} className={`${catalogue
      ? `flex w-full flex-col overflow-hidden ${expanded ? 'h-dvh max-w-none' : 'h-[94dvh] max-w-[1500px] rounded-2xl'}`
      : `max-h-[94dvh] w-full ${layout === 'compact' ? 'max-w-md' : 'max-w-5xl'} overflow-y-auto rounded-2xl`} bg-white shadow-2xl outline-none`}>
      <header className={`sticky top-0 z-10 flex shrink-0 items-center justify-between gap-2 border-b bg-white ${catalogue ? 'px-4 py-2' : 'px-5 py-3'}`}>
        <h1 className="text-lg font-semibold text-slate-900">{title}</h1>
        <div className="flex items-center gap-1">
        {onToggleExpand && <button type="button" onClick={onToggleExpand} aria-expanded={expanded}
          aria-label={expanded ? 'Restore catalogue window' : 'Expand catalogue window'}
          className="flex min-h-11 items-center gap-2 rounded-lg border border-slate-300 px-3 text-xs font-semibold text-slate-700 hover:bg-lime-100">
          {expanded ? <Minimize2 size={18} aria-hidden="true" /> : <Maximize2 size={18} aria-hidden="true" />}
          <span className="hidden sm:inline">{expanded ? 'Restore' : 'Expand'}</span>
        </button>}
        <button onClick={onClose} aria-label={`Close ${title.toLowerCase()}`} className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"><X size={22} /></button>
        </div>
      </header>
      <div className={catalogue ? 'min-h-0 flex-1 p-3 sm:p-4' : layout === 'compact' ? 'p-4' : 'p-3 sm:p-6'}>{children}</div>
    </div>
  </div>, document.body);
}
