import { useRef, useState, useEffect, type PointerEvent } from 'react';
import type { Circle, Mark } from './mark';

const clamp = (v: number, min = 0, max = 1) => Math.min(max, Math.max(min, v));
const centre = { x: 0.5, y: 0.5, rx: 0.1, ry: 0.1 };
export function MarkArea({
  select,
  onMark,
  busy,
}: {
  select: (c: Circle) => Promise<Mark | undefined>;
  onMark: (mark?: Mark) => void;
  busy: boolean;
}) {
  const start = useRef<{ x: number; y: number; id: number }>();
  const [circle, set] = useState<Circle>();
  const [error, warn] = useState('');
  const token = useRef(0);
  useEffect(
    () => () => {
      token.current++;
    },
    [],
  );
  const reset = () => {
    token.current++;
    warn('');
    onMark(undefined);
  };
  const commit = async (c: Circle) => {
    reset();
    set(c);
    const revision = token.current;
    try {
      const mark = await select(c);
      if (token.current !== revision) return;
      if (mark) onMark(mark);
      else warn('Circle the building itself. Try a smaller selection.');
    } catch {
      if (token.current === revision) warn('Could not capture this view. Try another angle.');
    }
  };
  const coords = (e: PointerEvent<HTMLButtonElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    return { x: clamp((e.clientX - b.left) / b.width), y: clamp((e.clientY - b.top) / b.height) };
  };
  const region = (e: PointerEvent<HTMLButtonElement>) => {
    const a = start.current!,
      b = coords(e);
    if (Math.hypot(a.x - b.x, a.y - b.y) < 0.025) return { ...b, rx: 0.09, ry: 0.09 };
    return {
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      rx: Math.max(0.025, Math.abs(a.x - b.x) / 2),
      ry: Math.max(0.025, Math.abs(a.y - b.y) / 2),
    };
  };
  return (
    <button
      type="button"
      disabled={busy}
      aria-label="Circle the part to change"
      className="absolute inset-0 z-10 cursor-crosshair touch-none select-none focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-teal-600"
      onPointerDown={(e) => {
        if (!e.isPrimary || e.button !== 0) return;
        reset();
        e.currentTarget.setPointerCapture(e.pointerId);
        start.current = { ...coords(e), id: e.pointerId };
        set(region(e));
      }}
      onPointerMove={(e) => {
        if (start.current?.id === e.pointerId) set(region(e));
      }}
      onPointerUp={(e) => {
        if (start.current?.id === e.pointerId) {
          const c = region(e);
          start.current = undefined;
          void commit(c);
        }
      }}
      onPointerCancel={() => {
        start.current = undefined;
        set(undefined);
        reset();
      }}
      onKeyDown={(e) => {
        const c = circle ?? centre;
        const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
        const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
        const dr = Number(['+', '='].includes(e.key)) - Number(e.key === '-');
        if (!dx && !dy && !dr) return;
        e.preventDefault();
        void commit({
          x: clamp(c.x + dx * 0.025),
          y: clamp(c.y + dy * 0.025),
          rx: clamp(c.rx + dr * 0.02, 0.03, 0.45),
          ry: clamp(c.ry + dr * 0.02, 0.03, 0.45),
        });
      }}
      onClick={(e) => {
        if (e.detail === 0) void commit(circle ?? centre);
      }}
    >
      {circle && (
        <span
          className="pointer-events-none absolute rounded-[50%] border-[3px] border-rose-600 ring-2 ring-white"
          style={{
            left: (circle.x - circle.rx) * 100 + '%',
            top: (circle.y - circle.ry) * 100 + '%',
            width: circle.rx * 200 + '%',
            height: circle.ry * 200 + '%',
          }}
        />
      )}
      {error && (
        <span role="alert" className="absolute left-2 top-2 rounded-md bg-white p-1 text-xs text-red-800">
          {error}
        </span>
      )}
    </button>
  );
}
