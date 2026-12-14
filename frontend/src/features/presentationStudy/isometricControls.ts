import type { IsometricSource } from './isometricScene';
import { createIsometricScene } from './isometricScene';
import {
  initialView,
  ISO_TILT,
  move,
  orbit,
  wheelFactor,
  zoom,
  type Frame,
  type Point,
  type View,
} from './isometricCamera';

export type ViewAction = 'in' | 'out' | 'left' | 'right' | 'iso' | 'home';
export type Credit = { type: string; value: string };
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
export function mountIsometric(
  source: IsometricSource,
  frame: Frame,
  stage: HTMLElement,
  canvases: HTMLCanvasElement[],
  notify: (view: View, credits: Credit[], loading: boolean) => void,
  fail: () => void,
) {
  const size = () => ({ width: Math.max(1, stage.clientWidth), height: Math.max(1, stage.clientHeight) });
  let view = initialView(frame, size()),
    compare = false,
    split = 50;
  let raf = 0,
    still = 0,
    stopped = false,
    moving = false,
    refit = true;
  let lastPaint = 0,
    nextRefresh = 0,
    lastScene = 0;
  // Late-loaded GLBs may arrive after the last tile event. Look for a
  // changed scene graph rather than continuously reading two GPU images.
  function sceneRevision() {
    let revision = 0;
    source.scene.traverseVisible((o) => {
      if ('material' in o) revision = Math.imul(31, revision) + o.id;
    });
    return revision;
  }
  const scene = createIsometricScene(source, frame, canvases, requestRefresh);
  const events = new AbortController();
  const options = { signal: events.signal };
  const points = new Map<number, Point>();
  let pivot: Point | undefined;
  let height = 0;
  let gesture: { point: Point; span: number; start: View; mode?: 'pinch' | 'orbit' } | undefined;
  function queue() {
    if (stopped || raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      try {
        scene.render(view, size(), compare, moving);
        lastPaint = performance.now();
        if (!moving) {
          lastScene = sceneRevision();
          const credits = (source.tiles?.getAttributions() ?? []).filter(
            (c): c is Credit => typeof c.value === 'string',
          );
          notify(view, credits, (source.tiles?.loadProgress ?? 1) < 1);
        }
      } catch {
        stopped = true;
        fail();
      }
    });
  }
  // Coalesce tile bursts. Stationary views also pick up late model downloads.
  function requestRefresh() {
    if (nextRefresh || stopped || moving) return;
    nextRefresh = window.setTimeout(
      () => {
        nextRefresh = 0;
        queue();
      },
      Math.max(0, 225 - (performance.now() - lastPaint)),
    );
  }
  function change(next: View, dragging = false) {
    refit = false;
    view = next;
    moving = dragging;
    clearTimeout(still);
    if (dragging)
      still = window.setTimeout(() => {
        moving = false;
        queue();
      }, 165);
    queue();
  }
  function act(action: ViewAction) {
    const s = size(),
      mid = { x: s.width / 2, y: s.height / 2 };
    switch (action) {
      case 'home':
        change({ ...initialView(frame, s), documentary: view.documentary });
        refit = true;
        break;
      case 'iso':
        change({ ...view, bearing: 45 + 90 * Math.round((view.bearing - 45) / 90), tilt: ISO_TILT });
        break;
      case 'left':
      case 'right':
        change({ ...view, bearing: view.bearing + (action === 'left' ? -45 : 45) });
        break;
      case 'in':
      case 'out':
        change(zoom(view, s, mid, action === 'in' ? 0.73 : 1 / 0.73, maximum()));
        break;
    }
  }
  function maximum() {
    return Math.max(2500, initialView(frame, size()).width * 2);
  }
  function position(e: MouseEvent) {
    const rect = stage.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  function anchor(p: Point) {
    height = scene.heightAt(p, size(), compare && p.x < (stage.clientWidth * split) / 100);
    stage.style.setProperty('--anchor-x', p.x + 'px');
    stage.style.setProperty('--anchor-y', p.y + 'px');
    stage.dataset.orbit = 'yes';
  }
  function pair() {
    const [a, b] = points.values();
    return { point: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, span: distance(a, b) };
  }
  stage.addEventListener('contextmenu', (e) => e.preventDefault(), options);
  stage.addEventListener(
    'pointerdown',
    (e) => {
      if (points.size >= 2 || (e.button !== 0 && e.button !== 2)) return;
      stage.focus({ preventScroll: true });
      stage.setPointerCapture(e.pointerId);
      const p = position(e);
      points.set(e.pointerId, p);
      if (points.size === 2) gesture = { ...pair(), start: view };
      else if (e.button === 2 || e.shiftKey) {
        pivot = p;
        anchor(p);
      }
    },
    options,
  );
  stage.addEventListener(
    'pointermove',
    (e) => {
      const last = points.get(e.pointerId);
      if (!last) return;
      const p = position(e),
        s = size();
      points.set(e.pointerId, p);
      if (gesture && points.size === 2) {
        const next = pair(),
          start = gesture.point;
        if (!gesture.mode) {
          const delta = Math.abs(next.span - gesture.span),
            slide = distance(next.point, start);
          if (Math.max(delta, slide) < 3) return;
          gesture.mode = delta > slide ? 'pinch' : 'orbit';
          if (gesture.mode === 'orbit') anchor(start);
        }
        change(
          gesture.mode === 'pinch'
            ? zoom(gesture.start, s, start, Math.max(1, gesture.span) / Math.max(1, next.span), maximum())
            : orbit(gesture.start, s, start, next.point.x - start.x, next.point.y - start.y, height),
          true,
        );
      } else {
        change(
          pivot ? orbit(view, s, pivot, p.x - last.x, p.y - last.y, height) : move(view, s, last, p),
          true,
        );
      }
    },
    options,
  );
  function release(e: PointerEvent) {
    if (!points.delete(e.pointerId)) return;
    gesture = undefined;
    pivot = undefined;
    delete stage.dataset.orbit;
    if (!points.size && moving) change(view);
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    stage.addEventListener(name, release, options);
  stage.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (!points.size)
        change(zoom(view, size(), position(e), wheelFactor(e.deltaY, e.deltaMode), maximum()), true);
    },
    { ...options, passive: false },
  );
  stage.addEventListener(
    'keydown',
    (e) => {
      if (e.altKey || e.metaKey || e.ctrlKey) return;
      const key = e.key.toLowerCase();
      const action: Record<string, ViewAction> = {
        q: 'left',
        e: 'right',
        '+': 'in',
        '=': 'in',
        '-': 'out',
        home: 'home',
        i: 'iso',
      };
      const arrows: Record<string, Point> = {
        arrowleft: { x: -55, y: 0 },
        arrowright: { x: 55, y: 0 },
        arrowup: { x: 0, y: -55 },
        arrowdown: { x: 0, y: 55 },
      };
      if (action[key]) act(action[key]);
      else if (arrows[key]) change(move(view, size(), arrows[key], { x: 0, y: 0 }));
      else return;
      e.preventDefault();
    },
    options,
  );
  const resize = new ResizeObserver(() => {
    if (refit) view = { ...initialView(frame, size()), documentary: view.documentary };
    queue();
  });
  resize.observe(stage);
  const poll = window.setInterval(() => {
    if (
      !stopped &&
      !document.hidden &&
      !moving &&
      performance.now() - lastPaint > 850 &&
      lastScene !== sceneRevision()
    )
      queue();
  }, 1200);
  queue();
  return {
    act,
    setCompare(v: boolean) {
      compare = v;
      queue();
    },
    setSplit(v: number) {
      split = v;
    },
    setDocumentary(documentary: boolean) {
      change({ ...view, documentary });
    },
    setTilt(tilt: number) {
      change({ ...view, tilt }, true);
    },
    dispose() {
      stopped = true;
      events.abort();
      resize.disconnect();
      cancelAnimationFrame(raf);
      clearTimeout(still);
      clearTimeout(nextRefresh);
      clearInterval(poll);
      scene.dispose();
    },
  };
}
