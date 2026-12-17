import * as T from 'three';
import { useEffect, useRef, useState } from 'react';
import { Camera, Box, ChevronLeft, ChevronRight, Columns2, X, Minus, Plus, House } from 'lucide-react';
import { api } from '@/services/api';
import { FACES } from './panoramaCapture';
import { frameIndex, ORBIT_STEPS, unpack, type Saved360, type ViewStyle } from './viewRecords';
import { initialPitch } from './viewHeight';
import './views360.css';

type Props = { item: Saved360; number: number; stale: boolean; onClose: () => void; regenerate?: () => void };
type Look = { yaw: number; pitch: number; scale: number; x: number; y: number };
const start = (v: Saved360): Look => ({
  yaw: v.bearing,
  pitch: initialPitch(v.altitude),
  scale: 1,
  x: 0,
  y: 0,
});
const clamp = T.MathUtils.clamp;
const stride = 360 / ORBIT_STEPS;
export function orbitFrame(yaw: number, initial: number) {
  return Math.round((yaw - initial) / stride);
}
// One camera, two independently saved, inward-facing skyboxes. Only the
// scissor changes when the divider moves, never the projection.
function mountScreen(canvas: HTMLCanvasElement, blobs: Blob[], onError: () => void) {
  const renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: false });
  const camera = new T.PerspectiveCamera(78, 1, 0.1, 10);
  const loader = new T.TextureLoader();
  const geom = new T.PlaneGeometry(2.001, 2.001);
  const urls = blobs.map((blob) => URL.createObjectURL(blob));
  const mats: T.MeshBasicMaterial[] = [];
  let released = false;
  let repaint = () => {};
  const scenes = [false, true].map((existing) => {
    const scene = new T.Scene();
    FACES.forEach(([dir, up], i) => {
      const tex = loader.load(
        urls[frameIndex('documentary', i, existing)],
        () => {
          if (!released) repaint();
        },
        undefined,
        () => {
          if (!released) onError();
        },
      );
      tex.colorSpace = T.SRGBColorSpace;
      const mat = new T.MeshBasicMaterial({ map: tex });
      mats.push(mat);
      const face = new T.Mesh(geom, mat);
      face.position.copy(dir);
      face.up.copy(up);
      face.lookAt(0, 0, 0);
      scene.add(face);
    });
    return scene;
  });
  const observer = new ResizeObserver(() => repaint());
  observer.observe(canvas);
  function draw(pose: Look, split: number) {
    repaint = () => {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h || released) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const width = Math.round(w * dpr),
        height = Math.round(h * dpr);
      if (canvas.width !== width || canvas.height !== height) renderer.setSize(width, height, false);
      camera.aspect = w / h;
      camera.fov = Math.min(96, 78 * (w < h ? 1.22 : 1)) / pose.scale;
      camera.rotation.set(T.MathUtils.degToRad(pose.pitch), -T.MathUtils.degToRad(pose.yaw), 0, 'YXZ');
      camera.updateProjectionMatrix();
      renderer.setScissorTest(false);
      renderer.render(scenes[0], camera);
      if (split > 0) {
        renderer.setScissor(0, 0, Math.round((width * split) / 100), height);
        renderer.setScissorTest(true);
        renderer.render(scenes[1], camera);
      }
    };
    repaint();
  }
  return {
    draw,
    urls,
    dispose() {
      released = true;
      observer.disconnect();
      geom.dispose();
      for (const m of mats) {
        m.map?.dispose();
        m.dispose();
      }
      renderer.dispose();
      urls.forEach((url) => URL.revokeObjectURL(url));
    },
  };
}
export default function SavedView360({ item, number, onClose, regenerate, stale }: Props) {
  const modal = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLCanvasElement>(null);
  const screen = useRef<ReturnType<typeof mountScreen>>();
  const [style, setStyle] = useState<ViewStyle>(item.style);
  const [share, setShare] = useState(50),
    [compare, setCompare] = useState(false);
  const [pose, setPose] = useState(() => start(item));
  const [urls, setUrls] = useState<string[]>();
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  const points = useRef(new Map<number, { x: number; y: number }>());
  const iso = item.version === 1 && style === 'isometric';
  const step = orbitFrame(pose.yaw, item.bearing);
  const bearing = (((iso ? item.bearing + step * stride : pose.yaw) % 360) + 360) % 360;
  const zoom = (factor: number) =>
    setPose((s) => ({
      ...s,
      scale: clamp(s.scale * factor, 1, 4),
      x: factor < 1 ? 0 : s.x,
      y: factor < 1 ? 0 : s.y,
    }));
  function turn(dx: number, dy = 0) {
    setPose((s) => ({ ...s, yaw: s.yaw + dx, pitch: clamp(s.pitch + dy, -89.9, 89.9) }));
  }
  useEffect(() => {
    const el = modal.current!;
    el.showModal();
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      zoom(Math.exp(-clamp(e.deltaY, -400, 400) * 0.0015));
    };
    const stage = canvas.current!.parentElement!;
    stage.addEventListener('wheel', wheel, { passive: false });
    stage.focus();
    return () => {
      stage.removeEventListener('wheel', wheel);
      el.close();
    };
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    setError(false);
    setUrls(undefined);
    api
      .get<Blob>(item.frames_url, { responseType: 'blob', signal: abort.signal, timeout: 90000 })
      .then(({ data }) => {
        if (abort.signal.aborted) return;
        screen.current = mountScreen(canvas.current!, unpack(data, item.sizes, item.version), () =>
          setError(true),
        );
        setUrls(screen.current.urls);
      })
      .catch(() => {
        if (!abort.signal.aborted) setError(true);
      });
    return () => {
      abort.abort();
      screen.current?.dispose();
      screen.current = undefined;
    };
  }, [item, retry]);
  useEffect(() => {
    if (!iso) screen.current?.draw(pose, compare ? share : 0);
  }, [pose, urls, iso, compare, share]);
  const pointers = points.current;
  return (
    <dialog
      className="v360 theatre"
      aria-label="Saved 360° view"
      ref={modal}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div
        className="v360-stage"
        role="application"
        aria-label="360° playback. Drag to turn. Arrows rotate. Plus and minus zoom. Home resets."
        tabIndex={0}
        onKeyDown={(e) => {
          const key = e.key;
          if (key === 'ArrowLeft' || key === 'ArrowRight') turn(key === 'ArrowLeft' ? -stride : stride);
          else if (key === 'ArrowUp' || key === 'ArrowDown') turn(0, key === 'ArrowUp' ? 10 : -10);
          else if (key === 'Home') setPose(start(item));
          else if (key === '+' || key === '=') zoom(1.2);
          else if (key === '-') zoom(1 / 1.2);
          else return;
          e.preventDefault();
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 && e.button !== 2) return;
          e.currentTarget.focus();
          e.currentTarget.setPointerCapture(e.pointerId);
          pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }}
        onContextMenu={(e) => e.preventDefault()}
        onPointerMove={(e) => {
          const p = pointers.get(e.pointerId);
          if (!p) return;
          const dx = e.clientX - p.x,
            dy = e.clientY - p.y;
          const other = [...pointers.values()].find((a) => a !== p);
          if (other)
            zoom(
              Math.max(1, Math.hypot(e.clientX - other.x, e.clientY - other.y)) /
                Math.max(1, Math.hypot(p.x - other.x, p.y - other.y)),
            );
          else if (iso && pose.scale > 1 && !(e.buttons & 2) && !e.shiftKey) {
            const { clientWidth: w, clientHeight: h } = e.currentTarget;
            setPose((s) => ({
              ...s,
              x: clamp(s.x + dx, (-w * (s.scale - 1)) / 2, (w * (s.scale - 1)) / 2),
              y: clamp(s.y + dy, (-h * (s.scale - 1)) / 2, (h * (s.scale - 1)) / 2),
            }));
          } else {
            const rate =
              (iso ? 300 : 110) / (Math.max(340, e.currentTarget.clientWidth) * (iso ? 1 : pose.scale));
            turn((iso || e.buttons & 2 ? dx : -dx) * rate, iso ? 0 : dy * rate);
          }
          pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
        }}
        onLostPointerCapture={(e) => {
          pointers.delete(e.pointerId);
        }}
      >
        <canvas ref={canvas} hidden={iso} />
        {urls &&
          iso &&
          [false, true].map((existing) => (
            <div
              key={String(existing)}
              className="v360-plane"
              hidden={existing && !compare}
              style={{ clipPath: existing ? 'inset(0 ' + (100 - share) + '% 0 0)' : undefined }}
            >
              <img
                alt={existing ? 'Existing map' : 'Proposed design'}
                draggable={false}
                src={urls[frameIndex('isometric', step, existing)]}
                style={{
                  transform: 'translate(' + pose.x + 'px,' + pose.y + 'px) scale(' + pose.scale + ')',
                }}
              />
            </div>
          ))}
      </div>
      {error ? (
        <button className="v360-status" onClick={() => setRetry((r) => r + 1)}>
          Could not load this view · Retry
        </button>
      ) : !urls ? (
        <span role="status" className="v360-status">
          Opening saved 360°…
        </span>
      ) : null}
      {compare && (
        <>
          <div className="v360-divider" style={{ left: share + '%' }}>
            <span style={{ marginLeft: 23 * (1 - share / 50) }}>
              <ChevronLeft />
              <ChevronRight />
            </span>
            <input
              type="range"
              aria-label="Existing share of the view"
              min="0"
              max="100"
              value={share}
              style={{ left: -share + 'vw' }}
              onChange={(e) => setShare(+e.target.value)}
              aria-valuetext={share + '% existing, ' + (100 - share) + '% proposed'}
            />
          </div>
          {share > 18 && (
            <span className="existing v360-tag">
              {item.version === 2 || item.context === 'wide-tiles-1'
                ? 'Existing · AI interpretation'
                : 'Existing · Map imagery'}
            </span>
          )}
          {share < 82 && <span className="proposed v360-tag">Proposed</span>}
        </>
      )}
      <header>
        <div>
          <small>360° · {Math.round(bearing) % 360}°</small>
          <h2>View {number}</h2>
        </div>
        {item.version === 1 ? (
          <div className="v360-options">
            <button aria-pressed={!iso} onClick={() => setStyle('documentary')}>
              <Camera />
              Documentary
            </button>
            <button aria-pressed={iso} onClick={() => setStyle('isometric')}>
              <Box />
              Isometric
            </button>
          </div>
        ) : (
          <small>
            {item.version === 3 && item.context !== 'wide-tiles-1'
              ? 'Documentary · AI design'
              : 'Documentary · AI interpretation'}
          </small>
        )}
        <button aria-pressed={compare} onClick={() => setCompare((v) => !v)}>
          <Columns2 />
          Before / after
        </button>
        <button aria-label="Close 360° view" onClick={onClose}>
          <X />
        </button>
      </header>
      {stale && (
        <div className="v360-stale">
          Design updated {regenerate && <button onClick={regenerate}>Regenerate view</button>}
        </div>
      )}
      <footer>
        <button aria-label="Rotate left" onClick={() => turn(-stride)}>
          <ChevronLeft />
        </button>
        <button aria-label="Rotate right" onClick={() => turn(stride)}>
          <ChevronRight />
        </button>
        <button aria-label="Zoom out" onClick={() => zoom(1 / 1.25)}>
          <Minus />
        </button>
        <button aria-label="Zoom in" onClick={() => zoom(1.25)}>
          <Plus />
        </button>
        <button aria-label="Reset view" onClick={() => setPose(start(item))}>
          <House />
        </button>
      </footer>
      <span className="v360-help">
        {iso
          ? pose.scale > 1
            ? 'Drag to pan · Right-drag to orbit'
            : 'Drag to orbit · Scroll to zoom'
          : 'Drag to look around · Scroll to zoom'}
      </span>
      <span className="v360-info">Google Maps · {item.attribution}</span>
    </dialog>
  );
}
