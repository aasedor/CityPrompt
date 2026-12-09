import { useState, useEffect, useCallback, useRef, useLayoutEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { CALGARY_SOURCES } from '@/features/calgaryCatalogue/guide';
import { CALGARY_BYLAW } from '@/features/referenceLayers/calgaryDistricts';
import { ZONING_SOURCE } from '@/features/referenceLayers/zoningLabels';
import { GpuSteps } from './globe/gpuAdvice';

// ---------------------------------------------------------------------------
// Tour step definitions
// ---------------------------------------------------------------------------

interface TourStep {
  /** CSS selector for the element to spotlight */
  target: string;
  title: string;
  body: string;
  animation?: 'draw-boundary' | 'draw-road';
}

const STEPS: TourStep[] = [{
  target: '[data-tour="back-to-3d"]',
  title: 'Return to the 3D studio',
  body: 'Choose Back to 3D to open Site, Design and Present. The Workflow card below shows the classroom sequence and links to Calgary’s sources.',
}];

const PLACEMENT_STEPS: TourStep[] = [
  {
    target: '[data-tour="workflow-site"]',
    title: 'Draw the site boundary',
    body: 'In Site, choose Draw site boundary and mark the corners of your parcel. Choose Finish drawing, then review the saved boundary. On a phone, move the map under the crosshair and tap to add each point.',
    animation: 'draw-boundary',
  },
  {
    target: '[data-tour="workflow-site"]',
    title: 'Read the city context',
    body: 'Open Site Context for streets and transit. Use Land Use to read the district rules and sketch proposed districts in Land Use Map Studio. Open Policy for the plans that cover the site.',
  },
  {
    target: '[data-tour="workflow-design"]',
    title: 'Place buildings and parks',
    body: 'In Design, open Buildings or Parks and browse the catalogue categories. Choose a model, position the preview and click to place it. On a phone, choose Open design tools to reveal the controls.',
  },
  {
    target: '[data-tour="workflow-design"]',
    title: 'Connect and finish the site',
    body: 'Use Streets to draw a street or path from the catalogue. Add route points, then choose Finish drawing. Use Add details for trees or furnishings and Ground surface to draw and finish paving.',
    animation: 'draw-road',
  },
  {
    target: '[data-tour="workflow-design"]',
    title: 'Import and export',
    body: 'Use Import building to bring in your own model. After saving, Export project downloads the authored design as DXF, GeoJSON, SVG, PDF and GLB.',
  },
  {
    target: '[data-tour="workflow-present"]',
    title: 'Frame and preview',
    body: 'In Present, use Focus plan and frame your view. Open Image, choose Export current 3D view · free, then Download render to save the PNG. Use Video preview · free for a route or Walk to inspect the proposal at eye level.',
  },
  {
    target: 'button[aria-label="Planning report"]',
    title: 'Review the planning report',
    body: 'Open Planning report to generate a report from the saved proposal. Review its quantities, source links and findings. Use Print / save PDF to keep a copy.',
  },
  {
    target: 'button[aria-label="Share"]',
    title: 'Share the project',
    body: 'Use Share to invite teammates as editors or viewers. Copy the view-only presentation link when readers only need to see the project.',
  },
  {
    target: 'button[aria-label="Versions"]',
    title: 'Save a version',
    body: 'Use Versions to name a checkpoint before a major edit. Restore a checkpoint to recover your work, or use Save as copy to explore a separate proposal.',
  },
];

function WorkflowHelp() {
  return <details className="mt-3 rounded-lg border border-slate-300 px-3 pb-2">
    <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">Workflow</summary>
    <ul className="space-y-1 text-sm">
      <li><strong>Site</strong> Draw the boundary and check city context, land use and policy.</li>
      <li><strong>Design</strong> Place and connect the proposal, add details, import or export.</li>
      <li><strong>Present</strong> Frame a free image, preview a route or Walk the design.</li>
      <li><strong>Planning report</strong> Review the saved proposal and print to PDF.</li>
      <li><strong>Share and Versions</strong> Invite teammates and save a checkpoint.</li>
    </ul>
    <div className="mt-3 flex flex-wrap gap-x-3 gap-y-2 text-sm">
      <a href={CALGARY_BYLAW} target="_blank" rel="noreferrer" className="underline">Land Use Bylaw</a>
      <a href={CALGARY_SOURCES.localPlans.url} target="_blank" rel="noreferrer" className="underline">Local area plans</a>
      <a href={ZONING_SOURCE} target="_blank" rel="noreferrer" className="underline">City land use data</a>
    </div>
  </details>;
}

// ---------------------------------------------------------------------------
// Canvas-based click-to-draw animation
// ---------------------------------------------------------------------------

interface Shape {
  /** Vertices the "cursor" clicks through */
  points: [number, number][];
  /** Whether to close the polygon or leave as polyline */
  closed: boolean;
  /** Stroke color */
  stroke: string;
  /** Fill color (only used if closed) */
  fill: string;
}

interface DrawConfig {
  /** One or more shapes to draw in sequence */
  shapes: Shape[];
  /** Milliseconds the cursor sits on each vertex before moving to the next */
  msPerVertex: number;
  /** Milliseconds to show the fill after each shape is complete */
  msFill: number;
  /** Milliseconds to hold after everything is drawn before restarting */
  msPause: number;
}

function useDrawAnimation(canvasRef: React.RefObject<HTMLCanvasElement | null>, config: DrawConfig) {
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = 400;
    const H = 160;
    canvas.width = W;
    canvas.height = H;

    const { shapes, msPerVertex, msFill, msPause } = config;
    if (shapes.length === 0) return;

    // Build a timeline: for each shape, time to draw vertices + fill
    const shapeTimes = shapes.map((s) => s.points.length * msPerVertex + (s.closed ? msFill : 0));
    const totalDraw = shapeTimes.reduce((a, b) => a + b, 0);
    const totalCycle = totalDraw + msPause;

    let raf = 0;
    const start = performance.now();

    const drawShape = (
      shape: Shape,
      verticesPlaced: number,
      fillProgress: number,
    ) => {
      const { points, closed, stroke, fill } = shape;

      // Draw lines between placed vertices
      if (verticesPlaced >= 2) {
        ctx.beginPath();
        ctx.moveTo(points[0][0], points[0][1]);
        for (let i = 1; i < verticesPlaced; i++) {
          ctx.lineTo(points[i][0], points[i][1]);
        }
        if (closed && verticesPlaced === points.length) {
          ctx.closePath();
        }
        ctx.strokeStyle = stroke;
        ctx.lineWidth = 3;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.globalAlpha = 1;
        ctx.stroke();
      }

      // Fill when complete
      if (closed && fillProgress > 0) {
        ctx.fillStyle = fill;
        ctx.globalAlpha = fillProgress * 0.18;
        ctx.beginPath();
        ctx.moveTo(points[0][0], points[0][1]);
        for (let i = 1; i < points.length; i++) {
          ctx.lineTo(points[i][0], points[i][1]);
        }
        ctx.closePath();
        ctx.fill();
        ctx.globalAlpha = 1;
      }

      // Vertex dots
      for (let i = 0; i < verticesPlaced; i++) {
        const [x, y] = points[i];
        ctx.beginPath();
        ctx.arc(x, y, 6, 0, Math.PI * 2);
        ctx.fillStyle = stroke;
        ctx.globalAlpha = 1;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffff';
        ctx.fill();
      }
    };

    const render = (now: number) => {
      const elapsed = (now - start) % totalCycle;
      ctx.clearRect(0, 0, W, H);

      let timeOffset = 0;

      for (let s = 0; s < shapes.length; s++) {
        const shape = shapes[s];
        const drawTime = shape.points.length * msPerVertex;
        const shapeEnd = drawTime + (shape.closed ? msFill : 0);
        const localTime = elapsed - timeOffset;

        if (localTime < 0) {
          // Haven't reached this shape yet
          break;
        }

        if (localTime >= shapeEnd) {
          // Shape fully complete — draw it finished
          drawShape(shape, shape.points.length, shape.closed ? 1 : 0);
          timeOffset += shapeEnd;
          continue;
        }

        // Currently drawing this shape
        if (localTime < drawTime) {
          const verticesPlaced = Math.min(
            Math.floor(localTime / msPerVertex),
            shape.points.length,
          );
          drawShape(shape, verticesPlaced, 0);

          // Cursor pulse on current vertex
          if (verticesPlaced < shape.points.length) {
            const withinVertex = localTime - verticesPlaced * msPerVertex;
            const pulse = Math.sin((withinVertex / msPerVertex) * Math.PI);
            const [cx, cy] = shape.points[verticesPlaced];
            ctx.beginPath();
            ctx.arc(cx, cy, 10 + pulse * 3, 0, Math.PI * 2);
            ctx.strokeStyle = shape.stroke;
            ctx.globalAlpha = 0.3 + pulse * 0.2;
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.globalAlpha = 1;
          }
        } else {
          // In fill phase
          const fillElapsed = localTime - drawTime;
          const fillProgress = Math.min(fillElapsed / msFill, 1);
          drawShape(shape, shape.points.length, fillProgress);
        }
        break; // only one shape is "active" at a time
      }

      raf = requestAnimationFrame(render);
    };

    raf = requestAnimationFrame(render);
    return () => cancelAnimationFrame(raf);
  }, [canvasRef, config]);
}

function StepAnimation({ type }: { type: NonNullable<TourStep['animation']> }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const config: DrawConfig = useMemo(() => type === 'draw-boundary' ? {
    shapes: [{
      points: [[60,120],[100,25],[240,18],[340,55],[320,130],[160,140]],
      closed: true,
      stroke: '#f59e0b',
      fill: '#f59e0b',
    }],
    msPerVertex: 770,
    msFill: 660,
    msPause: 1300,
  } : {
    shapes: [{
      points: [[70,110],[140,65],[240,75],[330,45]],
      closed: false,
      stroke: '#4b5563',
      fill: '#4b5563',
    }],
    msPerVertex: 770,
    msFill: 0,
    msPause: 1650,
  }, [type]);

  useDrawAnimation(canvasRef, config);

  return (
    <div className="h-24 w-full overflow-hidden rounded-lg bg-primary-950/5">
      <canvas ref={canvasRef} className="h-full w-full" />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Spotlight overlay — dims everything except the target rect
// Uses a fixed-position SVG with mask so scrolling doesn't affect it
// ---------------------------------------------------------------------------

function SpotlightOverlay({ rect }: { rect: DOMRect | null }) {
  if (!rect) {
    return <div className="fixed inset-0 z-[998] bg-black/50 transition-opacity duration-300" />;
  }

  const pad = 8;
  const r = 12;
  const x = rect.left - pad;
  const y = rect.top - pad;
  const w = rect.width + pad * 2;
  const h = rect.height + pad * 2;

  return (
    <svg
      className="fixed inset-0 z-[998] transition-all duration-300"
      width="100%"
      height="100%"
      aria-hidden="true"
      style={{ pointerEvents: 'none' }}
    >
      <defs>
        <mask id="tour-mask">
          <rect x="0" y="0" width="100%" height="100%" fill="white" />
          <rect x={x} y={y} width={w} height={h} rx={r} fill="black" />
        </mask>
      </defs>
      <rect x="0" y="0" width="100%" height="100%" fill="rgba(0,0,0,0.55)" mask="url(#tour-mask)" />
      {/* Glow ring */}
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={r}
        fill="none"
        stroke="rgba(245,158,11,0.5)"
        strokeWidth="2"
        className="animate-pulse"
      />
    </svg>
  );
}

interface TooltipProps {
  step: TourStep;
  stepIndex: number;
  total: number;
  targetRect: DOMRect | null;
  onNext: () => void;
  onBack: () => void;
  onSkip: () => void;
  graphicsHelp: boolean;
}
function TourTooltip({ step, stepIndex, total, targetRect, onNext, onBack, onSkip, graphicsHelp }: TooltipProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ top: 12, left: 12 });
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const update = () => setReducedMotion(Boolean(media?.matches));
    media?.addEventListener?.('change', update);
    return () => media?.removeEventListener?.('change', update);
  }, []);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const positionCard = () => {
      const card = element.getBoundingClientRect();
      const pad = 16;
      let left = (window.innerWidth - card.width) / 2;
      let top = (window.innerHeight - card.height) / 2;
      if (targetRect) {
        left = targetRect.left + targetRect.width / 2 - card.width / 2;
        top = targetRect.top - card.height - pad;
        if (top < 12) top = targetRect.bottom + pad;
      }
      const next = {
        left: Math.max(12, Math.min(left, window.innerWidth - card.width - 12)),
        top: Math.max(12, Math.min(top, window.innerHeight - card.height - 12)),
      };
      setPos(previous => previous.left === next.left && previous.top === next.top ? previous : next);
    };
    positionCard();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(positionCard);
    observer?.observe(element);
    return () => observer?.disconnect();
  }, [targetRect, stepIndex, reducedMotion]);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    ref.current?.focus();
    return () => previous?.focus();
  }, []);
  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      // The guide is a modal: its keys must not finish drawings or trigger map shortcuts.
      event.stopImmediatePropagation();
      if (event.key === 'Escape') { event.preventDefault(); onSkip(); }
      else if (event.key === 'ArrowRight') { event.preventDefault(); onNext(); }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); onBack(); }
      else if (event.key === 'Tab') {
        const controls = [...(ref.current?.querySelectorAll<HTMLElement>(':is(button, summary, a[href]):not(:disabled)') ?? [])]
          .filter(control => control.tagName === 'SUMMARY' || !control.closest('details:not([open])'));
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (!first) { event.preventDefault(); return; }
        if (event.shiftKey && (document.activeElement === first || document.activeElement === ref.current)) {
          event.preventDefault(); last.focus();
        } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === ref.current)) {
          event.preventDefault(); first.focus();
        } else if (!ref.current?.contains(document.activeElement)) {
          event.preventDefault(); first.focus();
        }
      }
      // Enter/Space retain native button behavior, so Back never also advances.
    };
    window.addEventListener('keydown', handler, true);
    return () => window.removeEventListener('keydown', handler, true);
  }, [onNext, onBack, onSkip]);

  const buttonClass = 'min-h-11 rounded-lg px-3 py-2 text-sm font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900';
  return <div ref={ref} role="dialog" aria-modal="true" aria-labelledby="cityprompt-tour-title"
    aria-describedby="cityprompt-tour-body" tabIndex={-1}
    className="fixed z-[999] max-h-[calc(100dvh-24px)] w-96 max-w-[calc(100vw-24px)] overflow-y-auto rounded-xl bg-white text-slate-900 shadow-2xl outline-none"
    style={{ top: pos.top, left: pos.left }}>
    {step.animation && !reducedMotion && <div aria-hidden className="px-5 pt-4"><StepAnimation type={step.animation} /></div>}
    <div className="p-5">
      {total > 1 && <p className="text-sm font-semibold text-slate-600" aria-live="polite">Step {stepIndex + 1} of {total}</p>}
      <h2 id="cityprompt-tour-title" className="mt-2 text-xl font-bold">{step.title}</h2>
      <p id="cityprompt-tour-body" className="mt-2 text-base leading-relaxed text-slate-700">{step.body}</p>
      {graphicsHelp && <WorkflowHelp />}
      {graphicsHelp && <details className="mt-3 rounded-lg border border-slate-300 px-3 pb-2">
        <summary className="min-h-11 cursor-pointer py-3 text-sm font-semibold">Improve 3D performance</summary>
        <p className="text-sm">In the 3D detail menu, choose Economy to reduce the graphics workload.</p>
        <GpuSteps />
      </details>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <button type="button" onClick={onSkip} className={buttonClass + ' text-slate-700 hover:bg-slate-100'}>Close guide</button>
        <div className="flex gap-2">
          <button type="button" disabled={stepIndex === 0} onClick={onBack} className={buttonClass + ' border border-slate-300 disabled:opacity-40 hover:bg-slate-100'}>Back</button>
          <button type="button" onClick={onNext} className={buttonClass + ' bg-slate-900 text-white hover:bg-slate-700'}>{stepIndex === total - 1 ? 'Done' : 'Next'}</button>
        </div>
      </div>
    </div>
  </div>;
}

const STORAGE_KEY = 'onboarding-tour-completed';
interface OnboardingTourProps {
  placementMode?: boolean;
  /** Force-show even if previously dismissed; false keeps the guide closed. */
  forceShow?: boolean;
  onComplete?: () => void;
}
export function OnboardingTour({ forceShow, onComplete, placementMode = false }: OnboardingTourProps) {
  const steps = placementMode ? PLACEMENT_STEPS : STEPS;
  const [active, setActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);
  const rafRef = useRef<number>(0);
  useEffect(() => {
    if (forceShow === false) { setActive(false); return; }
    if (forceShow) { setActive(true); setStepIndex(0); return; }
    try {
      if (localStorage.getItem(STORAGE_KEY) !== 'true') {
        const timer = setTimeout(() => setActive(true), 800);
        return () => clearTimeout(timer);
      }
    } catch { /* Help can still open the guide when browser storage is unavailable. */ }
  }, [forceShow]);
  useEffect(() => {
    if (!active) return;
    const step = steps[stepIndex];
    document.querySelector(step.target)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    const track = () => {
      const element = document.querySelector(step.target);
      const rect = element?.getBoundingClientRect();
      const visible = rect && rect.width > 0 && rect.height > 0 ? rect : null;
      setTargetRect((previous) => {
        if (previous && visible && Math.abs(previous.top - visible.top) < 0.5 &&
          Math.abs(previous.left - visible.left) < 0.5 && Math.abs(previous.width - visible.width) < 0.5 &&
          Math.abs(previous.height - visible.height) < 0.5) return previous;
        return visible;
      });
      rafRef.current = requestAnimationFrame(track);
    };
    track();
    return () => cancelAnimationFrame(rafRef.current);
  }, [active, stepIndex, steps]);
  const dismiss = useCallback(() => {
    setActive(false);
    try { localStorage.setItem(STORAGE_KEY, 'true'); } catch { /* optional preference */ }
    onComplete?.();
  }, [onComplete]);
  const handleNext = useCallback(() => {
    if (stepIndex < steps.length - 1) setStepIndex((index) => index + 1);
    else dismiss();
  }, [stepIndex, dismiss, steps]);
  const handleBack = useCallback(() => setStepIndex((index) => Math.max(0, index - 1)), []);
  if (!active) return null;
  return createPortal(<>
    <SpotlightOverlay rect={targetRect} />
    <div aria-hidden className="fixed inset-0 z-[998]" />
    <TourTooltip step={steps[stepIndex]} stepIndex={stepIndex} total={steps.length}
      graphicsHelp={forceShow === true}
      targetRect={targetRect} onNext={handleNext} onBack={handleBack} onSkip={dismiss} />
  </>, document.body);
}
