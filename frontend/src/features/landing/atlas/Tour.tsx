import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import {
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Crosshair,
  Expand,
  Minus,
  MoveHorizontal,
  Plus,
  RotateCcw,
  X,
} from 'lucide-react';
import base from './media/bow-base.webp';
import plan from './media/bow-plan.webp';
import { frameFor, origin, panFocus, pickSite, projectSite } from './axonCamera';
import type { district } from './district';
import overview from './media/overview-plan.webp';
import existing from './media/overview-base.webp';
import { clamp, lens, project, rad, sphere, type Camera } from './sphere';

import { overviewCamera, placeAt, places } from './places';

export const credit = 'Google · Airbus · Data SIO, NOAA, U.S. Navy, NGA, GEBCO · IBCAO';
const views = [{ name: 'Overview', ...overviewCamera }, ...places];
const load = (url: string) => {
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = url;
  return img.decode().then(() => img);
};

export function Tour({ full, setFull }: { full: boolean; setFull: (open: boolean) => void }) {
  const [info, showInfo] = useState<(typeof places)[number]>();
  const [hovered, hover] = useState<(typeof places)[number]>();
  const tap = useRef<{ x: number; y: number; id: number } | undefined>(undefined);
  const picker = useRef<HTMLSelectElement>(null);
  const card = useRef<HTMLElement>(null);
  const expandButton = useRef<HTMLButtonElement | null>(null);

  const returnToExpand = useRef(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'still'>('loading');
  const [aspect, setAspect] = useState(2);
  const [camera, setCamera] = useState<Camera>(overviewCamera);
  const [compare, setCompare] = useState(false);
  const [isometric, setIsometric] = useState(false);
  const surface3D = useRef<HTMLCanvasElement>(null);
  const model = useRef<Awaited<ReturnType<typeof district>>>(undefined);
  const [focus, setFocus] = useState(origin);
  const [modelStatus, setModelStatus] = useState<'idle' | 'ready' | 'error'>('idle');
  const [split, setSplit] = useState(50);
  const [target, setTarget] = useState(0);
  const render = useRef<ReturnType<typeof sphere>>(undefined);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const ready = status === 'ready';
  const orthographic = isometric && modelStatus === 'ready' && ready;
  const frame = frameFor(camera, focus, aspect);
  const onClose = () => {
    returnToExpand.current = true;
    setFull(false);
  };
  const shift = useCallback((x: number, y: number, zoom = 1) => {
    showInfo(undefined);
    hover(undefined);
    setTarget(-1);
    setCamera((c) => ({
      yaw: (360 + c.yaw + x) % 360,
      pitch: clamp(c.pitch + y, -88, 81),
      fov: clamp(c.fov * zoom, 44, 112),
    }));
  }, []);
  const choose = (i: number) => {
    setTarget(i);
    setFocus({ ...origin, index: i });
    setCamera(views[i]);
    hover(undefined);
    showInfo(!compare && i > 0 ? places[i - 1] : undefined);
  };
  useEffect(() => {
    if (info) card.current?.focus({ preventScroll: true });
  }, [info]);
  const dismiss = () => {
    hover(undefined);
    showInfo(undefined);
    picker.current?.focus({ preventScroll: true });
  };
  function locate(e: PointerEvent<HTMLCanvasElement>) {
    if (!ready || compare) return;
    const r = e.currentTarget.getBoundingClientRect();
    if (orthographic)
      return pickSite(frame, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
    return placeAt(
      camera,
      (e.clientX - r.left) / r.width,
      (e.clientY - r.top) / r.height,
      r.width / r.height,
    );
  }
  function release(e: PointerEvent<HTMLCanvasElement>) {
    const first = tap.current;
    tap.current = undefined;
    if (!first || first.id !== e.pointerId || Math.hypot(e.clientX - first.x, e.clientY - first.y) > 6)
      return;
    const picked = locate(e);
    showInfo(picked);
    hover(undefined);
  }

  useEffect(() => {
    const modal = dialog.current;
    if (!full || !modal) {
      if (returnToExpand.current) {
        expandButton.current?.focus({ preventScroll: true });
        returnToExpand.current = false;
      }
      return;
    }
    const prior = document.activeElement;
    const old = document.body.style.overflow;
    modal.showModal();
    document.body.style.overflow = 'hidden';
    return () => {
      modal.close();
      document.body.style.overflow = old;
      if (prior instanceof HTMLElement && prior.isConnected) prior.focus({ preventScroll: true });
    };
  }, [full]);

  useEffect(() => {
    const surface = canvas.current!;
    const positions = pointers.current;
    let active = true;
    setStatus('loading');
    setModelStatus('idle');
    const lost = () => {
      if (active) setStatus('still');
    };
    if (typeof ResizeObserver === 'undefined' || typeof Image.prototype.decode !== 'function') {
      lost();
      return;
    }
    const observer = new ResizeObserver(() => {
      if (surface.clientHeight) setAspect(surface.clientWidth / surface.clientHeight);
    });
    observer.observe(surface);
    const scroll = (e: WheelEvent) => {
      if (!render.current || e.ctrlKey || (!full && document.activeElement !== surface)) return;
      e.preventDefault();
      shift(0, 0, Math.exp(clamp(e.deltaY, -100, 100) / 650));
    };
    surface.addEventListener('wheel', scroll, { passive: false });
    surface.addEventListener('webglcontextlost', lost);
    Promise.all([load(base), load(plan)])
      .then((images) => {
        if (!active) return;
        render.current = sphere(surface, images);
        setStatus(render.current ? 'ready' : 'still');
      })
      .catch(lost);
    return () => {
      active = false;
      positions.clear();
      observer.disconnect();
      surface.removeEventListener('wheel', scroll);
      surface.removeEventListener('webglcontextlost', lost);
      render.current?.dispose();
      render.current = undefined;
    };
  }, [full, shift]);
  // Keep Documentary visible until both independent phases are ready.
  // Rebuild GPU resources if the canvas moves into or out of the dialog.
  useEffect(() => {
    const surface = surface3D.current;
    if (!isometric || !ready || !surface) return;
    const request = new AbortController();
    const lost = () => {
      if (request.signal.aborted) return;
      setIsometric(false);
      setModelStatus('error');
    };
    surface.addEventListener('webglcontextlost', lost);
    setModelStatus('idle');
    import('./district')
      .then(({ district }) => district(surface, request.signal))
      .then((instance) => {
        if (request.signal.aborted) {
          instance.dispose();
          return;
        }
        model.current = instance;
        setModelStatus('ready');
      })
      .catch(lost);
    return () => {
      request.abort();
      surface.removeEventListener('webglcontextlost', lost);
      model.current?.dispose();
      model.current = undefined;
    };
  }, [ready, isometric, full]);

  useLayoutEffect(() => {
    if (!ready) return;
    if (orthographic) {
      model.current?.draw(frameFor(camera, focus, aspect), compare ? split : 0);
    } else render.current?.draw(camera, compare ? split : 0);
  }, [camera, focus, compare, split, orthographic, ready, aspect, full]);

  const orbit = (degrees: number, dx = 0, dy = 0) => {
    showInfo(undefined);
    hover(undefined);
    setTarget(-1);
    setCamera((c) => ({ ...c, yaw: (c.yaw + degrees + 360) % 360 }));
    if (dx || dy) setFocus((f) => panFocus(f, frame, dx, dy));
  };
  function turn(degrees: number) {
    if (orthographic) orbit(degrees);
    else shift(degrees, 0);
  }
  function move(e: PointerEvent<HTMLCanvasElement>) {
    const pt = pointers.current.get(e.pointerId);
    if (!ready) return;
    if (!pt) {
      if (e.pointerType === 'mouse') hover(locate(e));
      return;
    }
    if (tap.current && Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) <= 6) return;
    tap.current = undefined;
    const { clientWidth: w, clientHeight: h } = e.currentTarget;
    const [fx, fy] = lens(camera.fov, w, h);
    const other = Array.from(pointers.current.values()).find((p) => p !== pt);
    if (other) {
      const before = Math.hypot(pt.x - other.x, pt.y - other.y);
      const after = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      if (after > 5 && before > 5) shift(0, 0, before / after);
    } else if (orthographic) {
      const dx = (e.clientX - pt.x) / w,
        dy = (e.clientY - pt.y) / h;
      orbit(e.shiftKey ? 0 : -dx * 180, e.shiftKey ? dx : 0, dy);
    } else {
      shift(
        -Math.atan((2 * (e.clientX - pt.x) * fx) / w) / rad,
        Math.atan((2 * (e.clientY - pt.y) * fy) / h) / rad,
      );
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  }
  function key(e: KeyboardEvent) {
    const moves: Record<string, () => void> = {
      ArrowLeft: () => turn(-10),
      ArrowRight: () => turn(10),
      ArrowUp: () => (orthographic ? orbit(0, 0, 0.085) : shift(0, 7)),
      ArrowDown: () => (orthographic ? orbit(0, 0, -0.085) : shift(0, -7)),
      '+': () => shift(0, 0, 0.85),
      '=': () => shift(0, 0, 0.85),
      '-': () => shift(0, 0, 1.18),
      Home: () => choose(0),
    };
    if (ready && moves[e.key]) {
      e.preventDefault();
      moves[e.key]();
    }
  }
  const selected = views[target]?.name;
  const mark = info ?? hovered;
  const pin =
    mark && !compare && ready
      ? orthographic
        ? projectSite(frame, mark.name)
        : project(camera, mark.yaw, mark.pitch, aspect)
      : null;
  const bearing = Math.round(orthographic ? frame.yaw : camera.yaw) % 360;
  const content = (
    <div
      className={'cp-tour' + (full ? ' cp-full' : '')}
      aria-label="Bow River interactive panorama"
      role="region"
      onKeyDown={(e) => {
        if (info && e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          dismiss();
        }
      }}
    >
      {!ready && (
        <div className="cp-poster">
          <img src={overview} alt="Design concept across the Bow River" />
          {compare && (
            <img
              src={existing}
              alt="Existing setting, illustrated"
              style={{ clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }}
            />
          )}
        </div>
      )}
      <canvas
        ref={canvas}
        tabIndex={ready ? 0 : -1}
        aria-label={
          orthographic
            ? 'Bow River isometric model. Drag horizontally to orbit or vertically to pan. Shift-drag to pan freely. Use arrow keys, plus and minus, or Home.'
            : 'Bow River panorama. Select a place to see its plan. Drag or press arrow keys to look around. Use plus and minus to zoom. Home resets the view.'
        }
        style={{ opacity: ready ? 1 : 0, cursor: hovered ? 'pointer' : undefined }}
        onPointerLeave={() => hover(undefined)}
        onPointerUp={release}
        onPointerCancel={(e) => {
          tap.current = undefined;
          pointers.current.delete(e.pointerId);
        }}
        onKeyDown={key}
        onPointerDown={(e) => {
          if (e.button !== 0 || !ready) return;
          e.currentTarget.focus({ preventScroll: true });
          tap.current =
            pointers.current.size === 0 ? { x: e.clientX, y: e.clientY, id: e.pointerId } : undefined;
          e.currentTarget.setPointerCapture(e.pointerId);
          pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }}
        onPointerMove={move}
        onLostPointerCapture={(e) => pointers.current.delete(e.pointerId)}
      />
      {isometric && (
        <canvas
          ref={surface3D}
          aria-hidden="true"
          className="cp-district"
          style={{ pointerEvents: 'none', opacity: orthographic ? 1 : 0 }}
        />
      )}
      <div className="cp-view-top">
        <div className="cp-tour-title">
          <Crosshair size={17} />
          <span>
            Bow River <small>Calgary, AB</small>
          </span>
        </div>
        {ready && (
          <div className="cp-styles" role="group" aria-label="Panorama style">
            <button
              type="button"
              aria-pressed={!isometric}
              onClick={() => {
                setIsometric(false);
                if (modelStatus === 'error') setModelStatus('idle');
              }}
            >
              Documentary
            </button>
            <button
              type="button"
              aria-pressed={isometric}
              aria-busy={isometric && !orthographic}
              onClick={() => {
                if (!isometric) {
                  setModelStatus('idle');
                  setIsometric(true);
                  hover(undefined);
                }
              }}
            >
              Isometric
            </button>
          </div>
        )}
        <button
          type="button"
          className="cp-compare"
          aria-pressed={compare}
          onClick={() => {
            showInfo(undefined);
            hover(undefined);
            setCompare(!compare);
          }}
        >
          <Columns2 size={16} /> Compare
        </button>
        {full ? (
          <button type="button" aria-label="Close panorama" onClick={onClose}>
            <X size={21} />
          </button>
        ) : (
          <button
            type="button"
            ref={expandButton}
            aria-label="Expand panorama"
            onClick={() => setFull(true)}
          >
            <Expand size={18} />
          </button>
        )}
      </div>

      {pin && pin.x >= 0 && pin.x <= 1 && pin.y >= 0 && pin.y <= 1 && (
        <span
          aria-hidden="true"
          className="cp-locator"
          style={{ left: pin.x * 100 + '%', top: pin.y * 100 + '%' }}
        />
      )}
      {info && ready && !compare && (
        <aside
          className={pin && pin.x < 0.41 ? 'cp-plan cp-plan-right' : 'cp-plan'}
          ref={card}
          tabIndex={-1}
          aria-label={info.name + ' planning source'}
        >
          <button type="button" aria-label="Close plan details" onClick={dismiss}>
            <X size={17} />
          </button>
          <h3>{info.name}</h3>
          <p>{info.description}</p>
          <a href={info.href} target="_blank" rel="noopener noreferrer">
            {info.source}
            <ArrowUpRight size={15} />
          </a>
        </aside>
      )}
      {compare && (
        <>
          {split > 0 && <div className="cp-side cp-left">Existing setting</div>}
          {split < 100 && <div className="cp-side cp-right">Proposal</div>}
          <div className="cp-cut" style={{ left: split + '%' }}>
            <MoveHorizontal size={18} />
          </div>
          <input
            aria-label="Percentage of existing setting"
            aria-valuetext={split + '% existing, ' + (100 - split) + '% proposed'}
            className="cp-range"
            type="range"
            min="0"
            max="100"
            value={split}
            onChange={(e) => setSplit(Number(e.target.value))}
          />
        </>
      )}
      {ready && (
        <div className="cp-controls">
          <button
            type="button"
            aria-label="Zoom in"
            disabled={camera.fov <= 44}
            onClick={() => shift(0, 0, 0.82)}
          >
            <Plus size={18} />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            disabled={camera.fov >= 112}
            onClick={() => shift(0, 0, 1.22)}
          >
            <Minus size={18} />
          </button>
          <button type="button" aria-label="Reset viewpoint" onClick={() => choose(0)}>
            <RotateCcw size={16} />
          </button>
        </div>
      )}
      {ready ? (
        <div className="cp-views">
          <button type="button" aria-label="Turn left" onClick={() => turn(-32)}>
            <ChevronLeft size={19} />
          </button>
          <select
            ref={picker}
            aria-label={!compare ? 'Explore places and plans' : 'Look toward'}
            value={!compare ? -2 : target}
            onChange={(e) => choose(Number(e.target.value))}
          >
            {!compare && (
              <option value={-2} disabled>
                Explore plans
              </option>
            )}
            {!selected && compare && (
              <option value={-1} disabled>
                {bearing}° · Look toward
              </option>
            )}
            {views.map((v, i) => (
              <option key={v.name} value={i}>
                {v.name}
              </option>
            ))}
          </select>
          <button type="button" aria-label="Turn right" onClick={() => turn(32)}>
            <ChevronRight size={19} />
          </button>
        </div>
      ) : (
        <span className="cp-indicator" role="status">
          {status === 'loading' ? 'Loading panorama…' : '360° unavailable · Still comparison'}
        </span>
      )}
      {full && ready && !compare && !info && target === 0 && (
        <div className="cp-hint">
          {orthographic
            ? 'Drag sideways to orbit or vertically to pan'
            : 'Drag or use arrow keys to look around'}
        </div>
      )}
      {ready && modelStatus === 'error' && (
        <span className="cp-modelStatus-status" role="status">
          Isometric unavailable. Showing Documentary.
        </span>
      )}
      {ready && isometric && !orthographic && (
        <span className="cp-modelStatus-status" role="status">
          Loading Isometric…
        </span>
      )}
      <div className="cp-credits">
        {orthographic ? (
          <>
            <span>
              3D study · {compare ? 'Illustrative baseline and proposal' : 'Proposed development'}
            </span>
            <span>
              <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
                © OpenStreetMap contributors
              </a>
              {' · '}
              <a
                href="https://data.calgary.ca/d/Open-Data-Terms/u45n-7awa"
                target="_blank"
                rel="noopener noreferrer"
              >
                City of Calgary
              </a>
            </span>
          </>
        ) : (
          <>
            <span>
              Illustrative AI views ·{' '}
              {compare ? 'Existing imagery may predate construction' : 'Design proposal'}
            </span>
            <span>{credit}</span>
          </>
        )}
      </div>
    </div>
  );
  return full ? (
    <dialog
      ref={dialog}
      className="cp-modal"
      aria-label="Bow River 360°"
      onCancel={(e) => {
        e.preventDefault();
        if (info) dismiss();
        else onClose();
      }}
    >
      {content}
    </dialog>
  ) : (
    content
  );
}
