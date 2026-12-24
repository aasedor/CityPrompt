import { createRoot } from 'react-dom/client';
import { useState } from 'react';
import { api } from '@/services/api';
import { DesignCreator } from '@/features/designCreator/DesignCreator';
import { parkTrials, onMap } from '@/features/designCreator/hybridSites';
import { parkStyles } from '@/features/designCreator/hybridPark';
import { parkFrame } from '@/features/designCreator/parkFrame';
import { withParkSite } from '@/features/designCreator/parkSite';
import { normalizePolygonDrawing } from '@/components/viewer/globe/drawingGeometry';
import { placementDraftProperties, parkPlacementDraft } from '@/features/pickPlace/generatedPlacement';
import type { ParkPlan } from '@/features/designCreator/design';
import type { Point } from '@/features/designCreator/landscape';

// Test host only. No production connections, map tiles, authentication or paid operations.
api.defaults.adapter = async (config) => {
  if (config.method === 'get' && config.url?.endsWith('studio-quote?kind=park'))
    return { config, status: 200, statusText: 'OK', headers: {}, data: { enabled: false } };
  throw new Error('This local test has no hosted services');
};
window.surveys = parkTrials.map((t) => ({ ...t, name: parkStyles[t.style] }));
const button =
  'rounded-lg border border-emerald-800 bg-white px-4 py-2 text-sm font-semibold text-emerald-950 hover:bg-emerald-50';
const key = 'cp:hybrid-landscape-local:1';
const fromStorage = () => {
  try {
    return JSON.parse(localStorage.getItem(key) || '[]');
  } catch {
    return [];
  }
};
type Draft = {
  coordinates: number[][];
  properties: { studio_design: ParkPlan; studio_park_outline: boolean };
};

function Survey() {
  const [points, draw] = useState<Point[]>([]);
  const [screen, go] = useState<'home' | 'creator' | 'drawing' | 'design'>('creator');
  const [saved, store] = useState<Draft[]>(fromStorage);
  const [pick, index] = useState(-1);
  const [coordinates, plot] = useState<number[][]>([]);
  const [msg, say] = useState('');
  const open = (outline: number[][], i = -1) => {
    const coords = normalizePolygonDrawing(outline),
      result = parkFrame(coords);
    if (typeof result === 'string') {
      say(result);
      return;
    }
    index(i);
    plot(coords);
    go('design');
    say('');
  };
  const frame = screen === 'design' ? parkFrame(coordinates) : undefined;
  const close = () => go('home');
  const props = {
    projectId: 'park7offline',
    kind: 'park' as const,
    zones: [],
    onClose: close,
    onBuilding: () => {},
    onPark: () => say('Choose Draw park boundary on map for this test.'),
  };
  return (
    <main className="mx-auto max-w-5xl p-6 text-slate-900">
      <p className="text-xs font-bold uppercase tracking-widest text-emerald-800">
        City Prompt · Local design test
      </p>
      <h1 className="my-2 text-3xl font-bold">Hybrid RLASM 7.0 parks</h1>
      {screen === 'home' && (
        <>
          <p className="mb-4">
            Draw a boundary or try a survey below. This offline workspace saves only in this browser.
          </p>
          <button className={button} onClick={() => go('creator')}>
            Create a park
          </button>
          <h2 className="mb-2 mt-5 font-bold">Test sites</h2>
          <div className="grid grid-cols-2 gap-3">
            {parkTrials.map((t) => (
              <button key={t.style} className={button} onClick={() => open(onMap(t.vertices))}>
                {t.shape} · {parkStyles[t.style]}
              </button>
            ))}
          </div>
          {!!saved.length && <h2 className="mb-2 mt-5 font-bold">Placed in this test</h2>}
          <div className="grid grid-cols-2 gap-3">
            {saved.map((z, i) => {
              const f = parkFrame(z.coordinates);
              return (
                <button data-saved={i} key={i} className={button} onClick={() => open(z.coordinates, i)}>
                  Reopen {z.properties.studio_design.name} ·{' '}
                  {typeof f === 'string' ? 'Invalid outline' : Math.round(f.area) + ' m²'}
                </button>
              );
            })}
          </div>
        </>
      )}
      {screen === 'drawing' && (
        <>
          <p className="mb-2">
            Select 3–32 corners on the level survey grid. The grid spacing is 10 m. Click the first point to
            close.
          </p>
          <div className="mb-3 flex flex-wrap gap-2">
            <button className={button} disabled={points.length < 3} onClick={() => open(onMap(points))}>
              Finish outline
            </button>
            <button className={button} onClick={() => draw(points.slice(0, -1))}>
              Undo vertex
            </button>
            <button className={button} onClick={close}>
              Cancel
            </button>
          </div>
          <svg
            aria-label="Local survey grid"
            viewBox="-6 -6 140 98"
            width="840"
            height="588"
            className="max-w-full cursor-crosshair bg-emerald-50"
            onClick={(e) => {
              const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(
                e.currentTarget.getScreenCTM()!.inverse(),
              );
              const point: Point = [Math.round(p.x), Math.round(p.y)];
              if (points.length >= 3 && Math.hypot(points[0][0] - point[0], points[0][1] - point[1]) < 1.5)
                open(onMap([...points, points[0]]));
              else if (points.length < 32) {
                draw([...points, point]);
                say('');
              }
            }}
          >
            <defs>
              <pattern id="grid" patternUnits="userSpaceOnUse" width="10" height="10">
                <path d="M 10 0 L 0 0 0 10" fill="none" stroke="#9abcb1" strokeWidth=".25" />
              </pattern>
            </defs>
            <rect x="-6" y="-6" width="140" height="98" fill="url(#grid)" />
            {points.length > 0 && (
              <polygon points={points.join(' ')} fill="#a6c79680" stroke="#215c4a" strokeWidth=".4" />
            )}
            {points.map(([x, y], i) => (
              <circle cx={x} cy={y} r={i ? 0.65 : 1} key={i} fill={i ? '#244a37' : '#b96022'} />
            ))}
          </svg>
        </>
      )}
      {msg && <p role="status">{msg}</p>}
      {screen === 'creator' && (
        <DesignCreator
          {...props}
          onDrawPark={() => {
            draw([]);
            go('drawing');
            say('');
          }}
        />
      )}
      {screen === 'design' && frame && typeof frame !== 'string' && (
        <DesignCreator
          {...props}
          parcel={withParkSite(frame, coordinates, [])}
          boundary={{ coordinates }}
          initial={pick >= 0 ? saved[pick].properties.studio_design : undefined}
          onUpdatePark={async (design, resize) => {
            const next = [...saved];
            next[pick >= 0 ? pick : saved.length] = {
              coordinates: resize ?? coordinates,
              zone_type: 'green_space',
              properties: {
                ...placementDraftProperties(parkPlacementDraft(design), 1035),
                studio_park_outline: true,
              },
            };
            localStorage.setItem(key, JSON.stringify(next));
            store(next);
          }}
        />
      )}
    </main>
  );
}
createRoot(document.getElementById('root')!).render(<Survey />);
