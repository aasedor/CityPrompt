import { useEffect, useRef, useState, useMemo } from 'react';
import { X, Plus, Minus, MapPin, LocateFixed, ArrowUpRight, Check } from 'lucide-react';
import type { ExploreSession } from './Explore360';
import { createIsometricScene } from './isometricScene';
import { projectFrame, initialView, groundAt, move, zoom, type View } from './isometricCamera';
import { worldPin, localPin } from './panoramaCapture';
import { latestPins, pinNumber, samePin, type Pin, type Saved360 } from './viewRecords';
import type { Views360 } from './useViews360';
import './views360.css';
import ViewElevation from './ViewElevation';
import { recommendView, orbitSpan, possibleObstruction } from './viewHeight';
import type { Building, SiteZone } from '@/types';

type Props = {
  source: ExploreSession;
  title: string;
  data: Views360;
  onClose: () => void;
  reason: string;
  canEdit: boolean;
  initial?: Saved360;
  zones?: SiteZone[];
  buildings?: Building[];
};
export default function ViewPicker({
  source,
  title,
  data,
  onClose,
  reason,
  canEdit,
  initial,
  zones,
  buildings,
}: Props) {
  const modal = useRef<HTMLDialogElement>(null),
    map = useRef<HTMLCanvasElement>(null);
  const engine = useRef<ReturnType<typeof createIsometricScene>>();
  const frame = useMemo(() => projectFrame(source.zones, source), [source]);
  const [size, setSize] = useState({ width: 800, height: 600 });
  const [credit, setCredit] = useState('');
  const [fault, setFault] = useState(false);
  const [view, setView] = useState<View>();
  const pins = latestPins(data.views);
  const number = (pin: Pin) => pinNumber(data.views, pin);
  const [picked, setPicked] = useState<string | undefined>(initial?.id);
  const [adding, setAdding] = useState(false);
  const current = adding ? undefined : (data.views.find((v) => v.id === picked) ?? pins[0]);
  const [draft, setDraft] = useState<Pin>();
  const [confirmation, setConfirmation] = useState<string>();
  const confirmButton = useRef<HTMLButtonElement>(null);
  const quote = data.quote;
  const suggestion = useMemo(
    () => recommendView(zones ?? source.zones, buildings),
    [zones, source, buildings],
  );
  const [height, setHeight] = useState(initial?.altitude ?? suggestion.height);
  const [redo, setRedo] = useState(!!initial);
  const selected = draft ?? current;
  const busy = data.busy;
  const drag = useRef<{ x: number; y: number; start: View; dragged: boolean }>();
  const home = useMemo(
    () => ({
      ...initialView(frame, size),
      x: 0,
      y: 0,
      width: Math.max(110, frame.extent * 1.22 * Math.max(1, size.width / size.height)),
      tilt: 90,
      bearing: 0,
      documentary: false,
    }),
    [frame, size],
  );
  const camera = view ?? home;
  const toLocal = (pin: Pin) => localPin(frame, pin, source.height);
  function focus(pin: Pin) {
    setView((v) => ({ ...(v ?? home), ...toLocal(pin) }));
  }
  const focusRef = useRef(false);
  useEffect(() => {
    if (!data.loading && !focusRef.current) {
      focusRef.current = true;
      const pin = initial ?? data.views[0];
      if (pin) {
        const offset = localPin(frame, pin, source.height);
        if (
          Math.abs(offset.x) > home.width * 0.43 ||
          Math.abs(offset.y) > ((home.width * size.height) / size.width) * 0.43
        )
          setView({ ...home, ...offset });
      }
    }
  }, [data.views, data.loading, frame, source, home, size, initial]);
  useEffect(() => {
    if (!data.notice) return;
    setPicked(data.notice.id);
    setAdding(false);
    setDraft(undefined);
    setRedo(false);
  }, [data.notice]);
  useEffect(() => {
    const el = modal.current!,
      c = map.current!;
    el.showModal();
    const observer = new ResizeObserver(() =>
      setSize({ width: Math.max(1, c.clientWidth), height: Math.max(1, c.clientHeight) }),
    );
    observer.observe(c);
    return () => {
      observer.disconnect();
      el.close();
    };
  }, []);
  const paint = useRef<() => void>(() => {});
  useEffect(() => {
    let raf = 0,
      timer = 0,
      last = 0;
    const c = map.current!;
    const refresh = () => {
      if (!timer)
        timer = window.setTimeout(
          () => {
            timer = 0;
            paint.current();
          },
          Math.max(100, 350 - (performance.now() - last)),
        );
    };
    try {
      engine.current = createIsometricScene(source, frame, [c], refresh);
      const handle = engine.current;
      const schedule = () => {
        if (!raf)
          raf = requestAnimationFrame(() => {
            raf = 0;
            try {
              handle.render(latest.current.camera, latest.current.size, false, false);
              last = performance.now();
              setCredit(
                (source.tiles?.getAttributions() ?? [])
                  .filter((i) => i.type === 'string')
                  .map((i) => i.value)
                  .join(' · '),
              );
            } catch {
              setFault(true);
            }
          });
      };
      paint.current = schedule;
      schedule();
    } catch {
      setFault(true);
    }
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(timer);
      engine.current?.dispose();
      engine.current = undefined;
    };
  }, [source, frame]);
  const latest = useRef({ camera, size });
  useEffect(() => {
    latest.current = { camera, size };
    paint.current();
  }, [camera, size]);
  const mid = { x: size.width / 2, y: size.height / 2 };
  function changeZoom(factor: number, p = mid) {
    setView((prev) => zoom(prev ?? home, size, p, factor, Math.max(home.width * 3, 2500)));
  }
  useEffect(() => {
    const el = map.current!;
    const scroll = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      setView((v) =>
        zoom(
          v ?? home,
          size,
          { x: e.clientX - r.left, y: e.clientY - r.top },
          Math.exp(Math.max(-0.6, Math.min(0.6, e.deltaY * 0.0018))),
          Math.max(home.width * 3, 2500),
        ),
      );
    };
    el.addEventListener('wheel', scroll, { passive: false });
    return () => el.removeEventListener('wheel', scroll);
  }, [size, home]);
  function place(p: { x: number; y: number }) {
    if (!canEdit || busy || fault) return;
    const { x, y } = groundAt(camera, size, p);
    setDraft(worldPin(frame, x, y));
    setAdding(true);
    setRedo(false);
  }
  function select(v: Saved360) {
    setPicked(v.id);
    setDraft(undefined);
    setAdding(false);
    setRedo(false);
    setHeight(v.altitude);
    focus(v);
  }
  function position(pin: Pin) {
    const local = toLocal(pin),
      factor = size.width / camera.width;
    return { left: mid.x + (local.x - camera.x) * factor, top: mid.y - (local.y - camera.y) * factor };
  }
  const stale = current && data.design && current.design !== data.design;
  const job = data.job;

  const blocked =
    reason ||
    (data.priceError
      ? 'Could not verify the render price.'
      : !quote
        ? 'Checking render price…'
        : !quote.enabled
          ? 'Paid 360° rendering is currently unavailable.'
          : '') ||
    (data.noCrypto
      ? 'Open CityPrompt on localhost or HTTPS to generate a view.'
      : !data.design
        ? 'Preparing project…'
        : '');
  const aim = suggestion.centre ? toLocal(suggestion.centre) : { x: 0, y: 0 };
  const eye = selected ? toLocal(selected) : aim;
  const bearing =
    redo && current
      ? current.bearing
      : Math.hypot(aim.x - eye.x, aim.y - eye.y) < 3
        ? 315
        : ((Math.atan2(aim.x - eye.x, aim.y - eye.y) * 180) / Math.PI + 360) % 360;
  const span = redo && current && current.altitude === height ? current.span : orbitSpan(height);
  const request = JSON.stringify([
    selected?.latitude,
    selected?.longitude,
    height,
    bearing,
    span,
    data.design,
    quote?.credits,
    quote?.edits,
    quote?.context,
    quote?.geography,
  ]);
  const confirming = !!selected && !blocked && request === confirmation;
  useEffect(() => {
    if (confirming) confirmButton.current?.scrollIntoView?.({ block: 'nearest' });
  }, [confirming]);
  return (
    <dialog
      className="v360 picker"
      ref={modal}
      aria-label="360° viewpoints"
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <header>
        <div>
          <small>{title}</small>
          <h2>360° viewpoints</h2>
        </div>
        <button aria-label="Close map" onClick={onClose}>
          <X />
        </button>
      </header>
      <div className="v360-layout">
        <div className="v360-map">
          <canvas
            ref={map}
            tabIndex={0}
            role="application"
            aria-label="Top down map. Drag to pan. Click to place a camera or use arrows and Enter to place at centre."
            onKeyDown={(e) => {
              const arrows: Record<string, [number, number]> = {
                ArrowLeft: [-48, 0],
                ArrowRight: [48, 0],
                ArrowDown: [0, 48],
                ArrowUp: [0, -48],
              };
              if (e.key === 'Enter') place(mid);
              else if (e.key === '+' || e.key === '=') changeZoom(0.75);
              else if (e.key === '-') changeZoom(1.33);
              else if (arrows[e.key]) {
                const [x, y] = arrows[e.key];
                setView(move(camera, size, { x, y }, { x: 0, y: 0 }));
              } else return;
              e.preventDefault();
            }}
            onPointerDown={(e) => {
              if (e.button !== 0) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { x: e.clientX, y: e.clientY, start: camera, dragged: false };
            }}
            onPointerMove={(e) => {
              const a = drag.current;
              if (!a || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
              const p = { x: e.clientX - a.x, y: e.clientY - a.y };
              if (Math.hypot(p.x, p.y) > 5) a.dragged = true;
              if (a.dragged) setView(move(a.start, size, { x: 0, y: 0 }, p));
            }}
            onPointerCancel={() => {
              drag.current = undefined;
            }}
            onPointerUp={(e) => {
              const a = drag.current;
              drag.current = undefined;
              if (!a || a.dragged) return;
              const r = e.currentTarget.getBoundingClientRect();
              place({ x: e.clientX - r.left, y: e.clientY - r.top });
            }}
          />
          <div className="v360-target" aria-hidden>
            +
          </div>
          {pins.map((pin) => (
            <button
              key={pin.id}
              className="v360-pin"
              aria-label={'View ' + number(pin)}
              aria-pressed={!!current && samePin(pin, current)}
              style={position(pin)}
              onClick={() => select(pin)}
            >
              {number(pin)}
            </button>
          ))}
          {job?.pin && !job.error && (
            <span className="v360-pin pending" style={position(job.pin)}>
              …
            </span>
          )}
          {draft && !busy && (
            <span className="v360-pin new" style={position(draft)}>
              <MapPin />
            </span>
          )}
          <div className="v360-tools">
            <button aria-label="Zoom in" onClick={() => changeZoom(0.7)}>
              <Plus />
            </button>
            <button aria-label="Zoom out" onClick={() => changeZoom(1 / 0.7)}>
              <Minus />
            </button>
            <button aria-label="Fit project" onClick={() => setView(undefined)}>
              <LocateFixed />
            </button>
          </div>
          <div className="v360-info">Google Maps · {credit}</div>
          <span className="v360-hint">
            {fault
              ? 'Map unavailable. Close and retry.'
              : busy
                ? 'Generating your view…'
                : current
                  ? 'Choose a saved pin or place a new one'
                  : draft
                    ? 'Click to move your camera'
                    : 'Click the map to place your camera'}
          </span>
        </div>
        <aside>
          {data.loading && <p role="status">Loading saved views…</p>}
          {data.loadError && <button onClick={() => void data.reload()}>Retry loading views</button>}
          {job && (
            <section role="status">
              <strong>{job.message}</strong>
              {!job.error && <progress value={job.progress} max={100} />}
              {job.canCancel || job.error ? (
                <button onClick={data.cancel}>{job.error ? 'Dismiss' : 'Cancel'}</button>
              ) : null}
              {!job.error && (
                <p>
                  {job.canCancel
                    ? 'Keep the project open during capture.'
                    : 'Find the finished view in Project Renders.'}
                </p>
              )}
            </section>
          )}
          {!busy && current && !redo && (
            <section>
              <small>Saved viewpoint</small>
              <h3>View {number(current)}</h3>
              <p>
                {new Date(current.created_at).toLocaleString()} · {current.altitude} m
              </p>
              {stale && <p className="v360-change">Design updated — regenerate view</p>}
              <button className="primary" onClick={() => data.open(current)}>
                Open 360° <ArrowUpRight />
              </button>
              {canEdit && (
                <button
                  onClick={() => {
                    setHeight(current.altitude);
                    setRedo(true);
                  }}
                >
                  Regenerate view
                </button>
              )}
            </section>
          )}
          {canEdit && !busy && !redo && current && (
            <button
              onClick={() => {
                setAdding(true);
                setDraft(undefined);
                setHeight(suggestion.height);
              }}
            >
              <Plus />
              Add new view
            </button>
          )}
          {canEdit && !busy && (!current || redo) && (
            <section>
              <h3>{redo ? 'Regenerate view' : 'New viewpoint'}</h3>
              <p>
                <strong>Documentary 360°</strong> · AI render
              </p>
              <ViewElevation
                source={source}
                pin={selected}
                style="documentary"
                bearing={bearing}
                height={height}
                suggested={suggestion.height}
                span={span}
                onChange={setHeight}
              />
              {selected && possibleObstruction(selected, height, zones ?? source.zones, buildings) ? (
                <p role="status" className="v360-change">
                  The camera may be inside a building. Check the preview, move the pin or raise the height.
                </p>
              ) : (
                <p>
                  {!selected ? 'Click the map to preview. ' : ''}Height above site ground.{' '}
                  {height < 8 ? 'Choose open ground. ' : ''}Includes existing and proposed views.
                </p>
              )}
              {redo && <p>The previous version stays in Project Renders.</p>}
              {confirming && quote && (
                <p role="status">
                  {quote.context === 'wide-tiles-1' ? (
                    <>
                      Send {quote.edits} views and their wider references to OpenAI? AI will render both
                      the existing site and the proposal, including surrounding Google 3D tiles.
                      Details may differ from the map.
                      {quote.geography && ' In Calgary, we also check nearby roofs and water using the city’s open data.'}
                    </>
                  ) : (
                    <>
                      Send {quote.edits} proposal views to OpenAI{quote.context ? ' with wider views and an overhead reference' : ''}?
                      Only the design gets AI detail. The existing map stays as captured.
                    </>
                  )}{' '}
                  The total is {quote.credits} credits.
                  Cancel any time before upload.
                </p>
              )}
              <button
                ref={confirmButton}
                className="primary"
                disabled={!selected || !!blocked || fault || data.loading || data.loadError}
                onClick={() => {
                  if (!selected || !quote?.enabled) return;
                  if (!confirming) return setConfirmation(request);
                  setConfirmation(undefined);
                  void data.generate(source, selected, height, span, bearing);
                }}
              >
                {confirming ? 'Confirm render' : 'Generate 360°'}
                {quote?.enabled ? ' · ' + quote.credits + ' credits' : ''}
              </button>
              {confirming && <button onClick={() => setConfirmation(undefined)}>Cancel</button>}
              {data.priceError && <button onClick={() => void data.checkPrice()}>Retry price check</button>}
              {blocked && <p>{blocked}</p>}
              {pins.length > 0 && (
                <button onClick={() => select(current ?? pins[0])}>Back to saved views</button>
              )}
            </section>
          )}
          {pins.length > 0 && (
            <section className="v360-list">
              <small>On this map</small>
              {pins.map((pin) => (
                <button
                  key={pin.id}
                  onClick={() => select(pin)}
                  aria-pressed={!!current && samePin(pin, current)}
                >
                  View {number(pin)} · {pin.altitude} m {current && samePin(pin, current) && <Check />}
                </button>
              ))}
            </section>
          )}
          {!busy && (
            <button className="v360-live" onClick={() => data.setLive(true)}>
              Preview live 3D <ArrowUpRight />
            </button>
          )}
        </aside>
      </div>
    </dialog>
  );
}
