import { useEffect, useRef, useState } from 'react';
import {
  Box,
  Camera,
  ChevronLeft,
  ChevronRight,
  Columns2,
  House,
  MapPin,
  Minus,
  Plus,
  RotateCcw,
  RotateCw,
  X,
} from 'lucide-react';
import type { SiteZone } from '@/types';
import { ISO_TILT, projectFrame, type View } from './isometricCamera';
import { mountIsometric, type Credit, type ViewAction } from './isometricControls';
import type { IsometricSource } from './isometricScene';
import './explore360.css';

export type ExploreSession = IsometricSource & { zones: SiteZone[]; dropPin: () => void };

export default function Explore360({
  source,
  title,
  onClose,
  onSaved,
}: {
  source: ExploreSession;
  title: string;
  onClose: () => void;
  onSaved?: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const proposal = useRef<HTMLCanvasElement>(null),
    existing = useRef<HTMLCanvasElement>(null);
  const controls = useRef<ReturnType<typeof mountIsometric>>();
  const [documentary, setDocumentary] = useState(true);
  const [compare, setCompare] = useState(false),
    [share, setShare] = useState(50);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [credit, setCredit] = useState<Credit[]>([]);
  const [view, setView] = useState<View>();
  const [streaming, setStreaming] = useState(false);
  const [tilt, setTilt] = useState(ISO_TILT);
  useEffect(() => {
    const modal = dialog.current!,
      map = stage.current!;
    modal.showModal();
    map.focus();
    const fail = () => setStatus('error');
    try {
      const frame = projectFrame(source.zones, source);
      controls.current = mountIsometric(
        source,
        frame,
        map,
        [proposal.current!, existing.current!],
        (v, c, loading) => {
          setStatus('ready');
          setView(v);
          setTilt(v.tilt);
          setStreaming(loading);
          setCredit((old) => (JSON.stringify(c) === JSON.stringify(old) ? old : c));
        },
        fail,
      );
    } catch {
      fail();
    }
    return () => {
      controls.current?.dispose();
      controls.current = undefined;
      modal.close();
    };
  }, [source]);
  function style(photo: boolean) {
    controls.current?.setDocumentary(photo);
    setDocumentary(photo);
  }
  function toggle() {
    controls.current?.setCompare(!compare);
    if (!compare && (share === 0 || share === 100)) {
      controls.current?.setSplit(50);
      setShare(50);
    }
    setCompare(!compare);
  }
  const buttons: [ViewAction, string, typeof Plus][] = [
    ['left', 'Rotate left', RotateCcw],
    ['right', 'Rotate right', RotateCw],
    ['out', 'Zoom out', Minus],
    ['in', 'Zoom in', Plus],
    ['home', 'Fit project', House],
  ];
  const button = ([id, label, Icon]: (typeof buttons)[number]) => (
    <button key={id} aria-label={label} title={label} onClick={() => controls.current?.act(id)}>
      <Icon />
    </button>
  );
  const images = credit.filter((c) => c.type === 'image' && /^(https:|data:image\/)/.test(c.value));
  const credits = credit
    .filter((c) => c.type === 'string')
    .map((c) => c.value)
    .join(' · ');
  return (
    <dialog
      ref={dialog}
      className="cp-explore"
      aria-label="Explore 360°"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div
        className="cp-explore-map"
        tabIndex={0}
        role="application"
        ref={stage}
        aria-label="Interactive 360° project. Drag to pan. Right drag or Shift drag to orbit. Scroll to zoom. Q and E rotate. Arrow keys move."
      >
        <canvas ref={proposal} aria-label="Proposed design" />
        <canvas
          ref={existing}
          aria-label="Existing map"
          hidden={!compare}
          style={{ clipPath: 'inset(0 ' + (100 - share) + '% 0 0)' }}
        />
        <i aria-hidden="true" />
      </div>
      {compare && (
        <>
          <div className="cp-explore-divider" style={{ left: share + '%' }}>
            {/* A native thumb travels between half-thumb insets. Match it at both edges,
            while the split itself always covers the full 0–100% of the image. */}
            <div aria-hidden="true" style={{ marginLeft: 23 * (1 - share / 50) }}>
              <ChevronLeft />
              <ChevronRight />
            </div>
            <input
              type="range"
              aria-label="Existing share of the view"
              aria-valuetext={share + '% existing, ' + (100 - share) + '% proposed'}
              min={0}
              max={100}
              value={share}
              onChange={(e) => {
                const v = Number(e.target.value);
                setShare(v);
                controls.current?.setSplit(v);
              }}
              style={{ left: 'calc(' + -share + 'vw + 1px)' }}
            />
          </div>
          {share > 21 && <span className="cp-explore-label before">Existing</span>}
          {share < 79 && <span className="cp-explore-label after">Proposed</span>}
        </>
      )}
      <header>
        <div className="cp-explore-title">
          <strong>Explore 360°</strong>
          <span>{title}</span>
        </div>
        <div className="cp-explore-style" role="group" aria-label="View style">
          <button aria-pressed={documentary} onClick={() => style(true)}>
            <Camera />
            Documentary
          </button>
          <button aria-pressed={!documentary} onClick={() => style(false)}>
            <Box />
            Isometric
          </button>
        </div>
        <button aria-pressed={compare} onClick={toggle}>
          <Columns2 />
          Before / after
        </button>
        <button aria-label="Exit 360°" title="Back to Present" onClick={onClose}>
          <X />
        </button>
      </header>
      {status !== 'ready' && (
        <div className="cp-explore-message" role={status === 'error' ? 'alert' : 'status'}>
          {status === 'loading'
            ? 'Preparing your 3D view…'
            : 'The 3D view could not load. Close it and try again when the map is ready.'}
        </div>
      )}
      <div className="cp-explore-nav">
        <div>
          <span
            aria-hidden="true"
            className="cp-explore-north"
            style={{ transform: 'rotate(' + -(view?.bearing ?? 0) + 'deg)' }}
          >
            N
          </span>
          {buttons.slice(0, 2).map(button)}
        </div>
        <div>{buttons.slice(2).map(button)}</div>
      </div>
      <footer>
        <button
          onClick={() => {
            onClose();
            source.dropPin();
          }}
        >
          <MapPin />
          Drop pin
        </button>
        <label>
          Tilt
          <input
            aria-label="Camera tilt"
            type="range"
            min="24"
            max="89.9"
            step=".1"
            value={tilt}
            onChange={(e) => {
              const v = Number(e.target.value);
              setTilt(v);
              controls.current?.setTilt(v);
            }}
          />
          <span>{Math.round(tilt)}°</span>
        </label>
        {!documentary && (
          <button
            onClick={() => controls.current?.act('iso')}
            title="Snap to true isometric"
            aria-label="Snap to true isometric"
          >
            Iso
          </button>
        )}
        {onSaved && (
          <button onClick={onSaved} title="Compare saved renders from your original editor view">
            Saved views
          </button>
        )}
      </footer>
      <div className="cp-explore-note">
        Live 3D · {streaming ? 'Loading map detail…' : 'Drag to pan · Right-drag to orbit · Scroll to zoom'}
      </div>
      <aside>
        {images.map((c) => (
          <img key={c.value} alt="Google Maps" src={c.value} />
        ))}
        {!images.length && source.tiles && 'Google Maps '}
        {credits}
      </aside>
    </dialog>
  );
}
