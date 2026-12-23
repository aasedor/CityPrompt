import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Droplets, House, List, Minus, Plus, X } from 'lucide-react';
import { file, limit, number, pantegoMapEye, stops, type Geography, type Inlet, type Pose } from './corridor';

const home = { x: 0, y: 0, zoom: 1 };
type Overview = { highlight:number; highlightPin:(n:number)=>void };
type Props = { overview?:Overview; streetEye?: readonly [number,number,number]; tour?: boolean; pose: Pose; select: (id: number) => void; drains: boolean; toggle?: () => void; info?: () => void; close?: () => void };
const rad = Math.PI / 180;
const load = (name: string) => fetch(file(name + '.json')).then(r => r.json());

export function MapPanel({ pose, select, drains, toggle, info, close, streetEye, tour, overview }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [geo, setGeo] = useState<Geography>();
  const [inlets, setInlets] = useState<Inlet[]>([]);
  const [failed, setFailed] = useState(false);
  const [list, showList] = useState(false);
  const [size, resize] = useState([0, 0]);
  const [state, move] = useState(home);
  const drag = useRef<{ x: number; y: number; start: typeof home }>();
  const shapes = useMemo(() => Object.fromEntries(Object.entries(geo?.paths ?? {}).map(([k, d]) => [k, new Path2D(d)])), [geo]);
  const [w, h] = size;
  const showNames = Boolean(overview && w >= 660 && h >= 520);
  const fullSize = showNames && w >= 930 && h >= 740;
  const nameSide = useCallback((num:number, x:number) => {
    if (!showNames) return null;
    if (num === 6 || num === 7) return x > 109 && x < w-109 ? num === 6 ? 'top' : 'bottom' : null;
    if (num === 2 || num === 3 || num === 4) return x > (fullSize ? 280 : 227) ? 'left' : null;
    return x < w-210 ? 'right' : null;
  }, [showNames,fullSize,w]);
  // Add the label margins gradually so short screens keep the two central stops apart.
  const base = overview
    ? Math.max(.14, Math.min((w - 108) / 626, (h - limit(h - 460, 85, 144)) / 1090))
    : Math.max(.15, Math.min((w - 98) / 626, (h - (h < 520 ? 128 : 180)) / 1090));
  const scale = state.zoom * base;
  const x0 = w / 2 - state.x * scale, y0 = h / 2 + (overview ? -7 : h < 520 ? 11 : 2) - state.y * scale;
  const pins = useMemo(() => (geo?.pins ?? []).map(p => {
    const x = x0 + p.x * scale, y = y0 + p.y * scale;
    const offset = p.num === 7 ? Math.max(0, 47 - 126 * scale) : 0;
    return { ...p, x: x + offset, y: y + offset * .7, offset };
  }), [geo, scale, x0, y0]);
  const meters = [10, 20, 50, 100, 200, 500].reduce((a, b) => Math.abs(a * scale - 54) < Math.abs(b * scale - 54) ? a : b);
  useEffect(() => {
    if (drains) load('inlets').then(setInlets).catch(() => setInlets([]));
  }, [drains]);
  const jump = (id: number) => { showList(false); select(id); };
  const zoom = (k: number, x = w / 2, y = h / 2 + 2) => {
    const z = limit(k * state.zoom, 1, 14), delta = (1 - state.zoom / z) / scale;
    move(z === 1 ? home : { x: state.x + (x - w / 2) * delta, y: state.y + (y - h / 2 - 2) * delta, zoom: z });
  };
  useEffect(() => {
    load('atlas').then(setGeo).catch(() => { setFailed(true); showList(true); });
    const el = ref.current!;
    const ro = new ResizeObserver(() => resize([el.clientWidth, el.clientHeight]));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const p = geo?.pins[pose.stop - 1];
    if (p) move(s => s.zoom > 1 ? { x: p.x, y: p.y, zoom: s.zoom } : home);
  }, [geo, pose.stop]);
  useEffect(() => {
    if (!geo || !w || !h) return;
    const canvas = ref.current!, ctx = canvas.getContext('2d')!;
    const d = Math.min(2, devicePixelRatio);
    canvas.width = Math.round(w * d); canvas.height = Math.round(h * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
    const accent = getComputedStyle(canvas).getPropertyValue('--accent').trim();
    ctx.fillStyle = '#f1f1ef'; ctx.fillRect(0, 0, w, h);
    ctx.save(); ctx.translate(x0, y0); ctx.scale(scale, scale);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    function fill(key: string, color: string) { ctx.fillStyle = color; ctx.fill(shapes[key], 'evenodd'); }
    function line(key: string, color: string, width: number) {
      ctx.strokeStyle = color; ctx.lineWidth = width / scale; ctx.stroke(shapes[key]);
    }
    fill('parks', '#b7e3a9'); fill('water', '#86d4f4'); fill('houses', '#d6d9dc');
    ctx.setLineDash([3 / scale, 3.6 / scale]); line('paths', '#73ad8a', Math.max(1, scale * 1.5)); ctx.setLineDash([]);
    const roads = Object.entries({ alley: Math.max(.8, 3 * scale), minor: Math.max(3.4, 8.5 * scale),
      mid: Math.max(5, 12 * scale), big: Math.max(7, 14 * scale), focus: Math.max(8, 13 * scale) });
    roads.forEach(([key, width]) => line(key, key === 'alley' ? '#ecefef' : '#cfd5da', width + 1.6));
    roads.forEach(([key, width]) => line(key, '#fff', width));
    line('focus', accent, Math.max(fullSize ? 6.5 : 4.2, 7 * scale));
    ctx.restore();
    const blocked = [[0, 0, 179, 77], [w - 110, 0, 110, 76], [0, h - 63, w, 65], [w - 67, h - 220, 67, 220]];
    if (drains) {
      ctx.strokeStyle = '#225e9388'; ctx.setLineDash([6, 4]);
      ctx.strokeRect(x0 - 578.51 * scale, y0 - 691.69 * scale, 1117.09 * scale, 1558.88 * scale); ctx.setLineDash([]);
      for (const [kind, east, south] of inlets) {
        const x = x0 + east * scale, y = y0 + south * scale, r = limit(2.4 + .7 * scale, 3, 6);
        if (x < 0 || x > w || y < 0 || y > h) continue;
        ctx.beginPath();
        if (kind === 'c') ctx.arc(x, y, r, 0, Math.PI * 2);
        else ctx.rect(x - r, y - r, 2 * r, 2 * r);
        ctx.strokeStyle = 'white'; ctx.lineWidth = 2.5; ctx.stroke(); ctx.fillStyle = kind === 'c' ? '#007699' : '#8e409a'; ctx.fill();
        blocked.push([x - 6, y - 6, 12, 12]);
      }
    }
    for (const { x, y, offset, num } of pins) {
      blocked.push([x - 27, y - 27, 54, 54]);
      const side = nameSide(num,x);
      if (side) {
        const width = 32 + stops[num-1].name.length * (fullSize ? 10 : 8);
        const dx = side === 'left' ? -width-28 : side === 'right' ? 28 : -width/2;
        const dy = side === 'top' ? -70 : side === 'bottom' ? 27 : -21;
        blocked.push([x+dx,y+dy,width,42]);
      }
      if (offset) {
        ctx.strokeStyle = '#738db4'; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(x - offset, y - offset * .7); ctx.lineTo(x, y); ctx.stroke();
      }
    }
    // At the overview scale the seven clickable street names serve as the labels.
    if (showNames && state.zoom === 1) return;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const used = new Set<string>();
    function label(text: string, x: number, y: number, angle: number, rank: number) {
      if (used.has(text)) return false;
      const a = angle * rad, s = Math.abs(Math.sin(a)), c = Math.abs(Math.cos(a));
      const fs = rank === 0 ? 11.8 : rank === 1 ? 11.4 : 10.8;
      ctx.font = (rank === 0 ? '700 ' : '500 ') + fs + 'px "Segoe UI", Arial, sans-serif';
      const len = ctx.measureText(text).width + 6, bw = c * len + s * 17, bh = s * len + c * 17;
      const l = x - bw / 2, t = y - bh / 2;
      if (l < 3 || t < 3 || l + bw > w - 3 || t + bh > h - 3 || blocked.some(([X, Y, W, H]) => l < X + W && l + bw > X && t < Y + H && t + bh > Y)) return false;
      blocked.push([l, t, bw, bh]); used.add(text); ctx.save(); ctx.translate(x, y); ctx.rotate(a);
      ctx.lineJoin = 'round'; ctx.strokeStyle = '#ffffffed'; ctx.lineWidth = 3.2; ctx.strokeText(text, 0, 0);
      ctx.fillStyle = rank === 0 ? '#393c41' : rank === 1 ? '#50565e' : '#68717b';
      ctx.fillText(text, 0, 0); ctx.restore(); return true;
    }
    if (state.zoom < 1.6) {
      label('Hidden Creek Way', x0 + 56 * scale, y0 - 16 * scale - 32, 6, 0);
      label('Hidden Creek Dr', x0 - 189 * scale - 8, y0 + 455 * scale - 15, -29.7, 0);
      label('Hidden Creek Blvd', x0 - 158 * scale - 14, y0 - 392 * scale - 14, -55, 0);
      label('H A N S O N   R A N C H', x0 - 287 * scale, y0 + 119 * scale, -6, 1);
    }
    for (const [rank, name, length, candidates] of geo.labels) {
      if (used.has(name) || (rank === 3 && scale < .7) || (rank > 1 && length * scale < name.length * 5.5)) continue;
      const off = rank === 0 ? 14 : 0;
      for (const [x, y, a] of candidates) {
        if (label(name, x0 + x * scale + off * Math.sin(a * rad), y0 + y * scale - off * Math.cos(a * rad), a, rank)) break;
      }
    }
  }, [geo, shapes, pins, inlets, drains, h, w, scale, x0, y0, state.zoom, nameSide, showNames, fullSize]);

  const eye = pose.mode === 'render' ? pantegoMapEye : streetEye;
  return <aside className="hv-map" data-large={fullSize || undefined} data-zoomed={state.zoom > 1 || undefined} aria-label="Hidden Valley corridor map">
    <canvas ref={ref} aria-label="Street map of Hidden Valley" onWheel={e => zoom(Math.exp(-e.deltaY * .0018), e.nativeEvent.offsetX, e.nativeEvent.offsetY)}
      onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, start: state }; }}
      onPointerMove={e => {
        const p = drag.current;
        if (!p || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
        const maxX = Math.max(0, 1590 - w / 2 / scale), maxY = Math.max(0, 1070 - h / 2 / scale);
        move({ x: limit(p.start.x + (p.x - e.clientX) / scale, -maxX, maxX), y: limit(p.start.y + (p.y - e.clientY) / scale, -maxY, maxY), zoom: p.start.zoom });
      }} onLostPointerCapture={() => { drag.current = undefined; }} onDoubleClick={() => zoom(1.65)} />
    {pose.mode !== 'plan' && pose.mode !== 'still' && eye && <div className="hv-bearing" style={{
      left: x0 + eye[0] * scale, top: y0 + eye[2] * scale, transform: 'translate(-50%,-50%) rotate(' + pose.yaw + 'deg)',
      background: 'conic-gradient(from -' + pose.fov / 2 + 'deg,var(--bearing) 0deg ' + pose.fov + 'deg,transparent 0deg)',
    }} />}
    {pins.map(({ num, x, y }) => {
      const name = stops[num - 1].name;
      const side = nameSide(num,x);
      return <button type="button" key={num} style={{ left: x, top: y }} className="hv-pin"
        aria-current={overview ? undefined : num === pose.stop} data-hot={overview?.highlight === num || undefined}
        onPointerEnter={() => overview?.highlightPin(num)} onPointerLeave={() => overview?.highlightPin(0)}
        onFocus={() => overview?.highlightPin(num)} onBlur={() => overview?.highlightPin(0)}
        title={name} aria-label={number(num) + ' ' + name} onClick={() => jump(num)} hidden={x < 0 || x > w || y < 0 || y > h}>
        {number(num)}{side && <span className={'hl-label hl-'+side}>{name}</span>}
      </button>;
    })}
    {!overview && <div className="hv-maphead">
      <button className="hv-float" aria-expanded={list} onClick={() => showList(!list)}>{list ? <X /> : <List />}7 locations</button>
      {toggle && <button className="hv-float hv-wet" aria-pressed={drains} onClick={toggle}><Droplets />Drains</button>}
      <button className="hv-float hv-mobile" aria-label="Close map" onClick={close}><X /></button>
    </div>}
    {overview && failed && <p role="alert" className="hl-error">Map unavailable. Choose a street from the list.</p>}
    {drains && !list && <div className="hv-key">{inlets.length ? <><i />Catch basin<i />Grated manhole</> : 'Drain data unavailable'}</div>}
    <div className="hv-maptools">
      <button aria-label="Fit all locations" title="Fit all locations" onClick={() => move(home)}><House /></button>
      <button aria-label="Zoom map in" onClick={() => zoom(1.6)} disabled={state.zoom >= 14}><Plus /></button>
      <button aria-label="Zoom map out" onClick={() => zoom(1 / 1.6)} disabled={state.zoom <= 1}><Minus /></button>
    </div>
    <div className="hv-mapfoot"><span className="hv-north">N</span><span style={{ width: meters * scale }}>{meters} m</span>{overview ? <a href="https://data.calgary.ca/d/u45n-7awa" target="_blank" rel="noreferrer">© Open Calgary</a> : <button onClick={info}>© Open Calgary</button>}</div>
    {!overview && list && <div className="hv-stoplist">
      {failed && <p>Map unavailable. Select a location below.</p>}
      {stops.map(({ name }, i) => <button key={name} onClick={() => jump(i + 1)} aria-current={pose.stop === i + 1}>
        <b>{number(i + 1)}</b>{name}<small>{tour ? 'Street 360°' : 'Compare'}</small>
      </button>)}
    </div>}
  </aside>;
}
