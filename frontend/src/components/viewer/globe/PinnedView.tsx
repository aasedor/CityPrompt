import { useEffect, useRef, useState } from 'react';
import { Compass, ExternalLink, MapPin, RotateCcw, X } from 'lucide-react';
import type { Camera } from 'three';
import { Vector3 } from 'three';

export type Bearing = { yaw: number; pitch: number };
type PinLocation = { lat: number; lng: number };

// Street View can snap to the nearest photographed street. Keep its imagery
// in Google Maps and the proposal in the live CityPrompt lens.
export function nearbyStreetView(pin: PinLocation, bearing: Bearing): string | undefined {
  if (![pin.lat, pin.lng, bearing.yaw, bearing.pitch].every(Number.isFinite)
    || Math.abs(pin.lat) > 90 || Math.abs(pin.lng) > 180) return undefined;
  const query = new URLSearchParams({
    api: '1', map_action: 'pano', viewpoint: pin.lat.toFixed(6) + ',' + pin.lng.toFixed(6),
    heading: String(Math.round(bearing.yaw) % 360), pitch: String(Math.round(bearing.pitch)),
  });
  return 'https://www.google.com/maps/@?' + query.toString();
}

export function currentBearing(camera: Camera, east: Vector3, north: Vector3, up: Vector3): Bearing {
  const direction = camera.getWorldDirection(new Vector3());
  const horizontal = direction.clone().projectOnPlane(up);
  // Straight down, the top of the map supplies the azimuth.
  if (horizontal.lengthSq() < 1e-12) horizontal.set(0, 1, 0).applyQuaternion(camera.quaternion).projectOnPlane(up);
  return {
    yaw: (Math.atan2(horizontal.dot(east), horizontal.dot(north)) * 180 / Math.PI + 360) % 360,
    pitch: Math.asin(Math.max(-1, Math.min(1, direction.dot(up)))) * 180 / Math.PI,
  };
}
export function turnView(bearing: Bearing, right: number, up: number): Bearing {
  return {
    yaw: ((bearing.yaw + right) % 360 + 360) % 360,
    pitch: Math.max(-89, Math.min(89, bearing.pitch + up)),
  };
}

/** Rotate about local geodetic up, rather than Three's world Y on the globe. */
export function pinnedCamera(camera: Camera, initialHeading: number) {
  const eye = camera.position.clone();
  const up = camera.up.clone().normalize();
  const forward = camera.getWorldDirection(new Vector3()).projectOnPlane(up);
  if (forward.lengthSq() < 1e-12) forward.set(0, 1, 0).applyQuaternion(camera.quaternion).projectOnPlane(up);
  forward.normalize();
  return ({ yaw, pitch }: Bearing) => {
    const direction = forward.clone().applyAxisAngle(up, (initialHeading - yaw) * Math.PI / 180);
    const radians = pitch * Math.PI / 180;
    direction.multiplyScalar(Math.cos(radians)).addScaledVector(up, Math.sin(radians));
    camera.position.copy(eye);
    camera.up.copy(up);
    camera.lookAt(direction.add(eye));
    camera.updateMatrixWorld();
  };
}

type Props = { heading: number; pitch?: number; location?: PinLocation; onTurn: (value: Bearing) => void; onMovePin: () => void; onClose: () => void };
export function PinnedView({ heading, pitch = 0, location, onTurn, onMovePin, onClose }: Props) {
  const initial = { yaw: heading, pitch };
  const bearing = useRef(initial);
  const [display, setDisplay] = useState(initial);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const surface = useRef<HTMLDivElement>(null);
  useEffect(() => { surface.current?.focus({ preventScroll: true }); }, []);
  const show = (next: Bearing) => {
    bearing.current = next;
    onTurn(next);
    setDisplay(next);
  };
  const label = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][Math.round(display.yaw / 45) % 8];
  const street = location && nearbyStreetView(location, display);
  return <div className="absolute inset-0 z-40" role="region" aria-label="Pinned 360° viewpoint"
    onKeyDown={event => {
      const key = event.key.toLowerCase();
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const directions: Record<string, [number, number]> = {
        arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, 1], arrowdown: [0, -1],
      };
      const step = event.shiftKey ? 15 : 4;
      if (key === 'escape') onClose();
      else if (key === 'home') show(initial);
      else if (Object.prototype.hasOwnProperty.call(directions, key)) {
        const [x, y] = directions[key]; show(turnView(bearing.current, x * step, y * step));
      } else if (!['w','a','s','d'].includes(key)) return;
      event.preventDefault(); event.stopPropagation();
    }}>
    <div ref={surface} tabIndex={0} aria-label="Look around with the arrow keys or drag"
      className="absolute inset-0 cursor-grab touch-none select-none focus-visible:outline-offset-[-4px] focus-visible:outline-lime-400 active:cursor-grabbing"
      onPointerDown={event => {
        if (drag.current || event.button !== 0) return;
        event.currentTarget.focus({ preventScroll: true });
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id:event.pointerId, x:event.clientX, y:event.clientY };
      }}
      onPointerMove={event => {
        const last = drag.current;
        if (!last || event.pointerId !== last.id) return;
        const scale = 100 / Math.max(360, Math.min(900, event.currentTarget.clientWidth));
        show(turnView(bearing.current, (last.x - event.clientX) * scale, (event.clientY - last.y) * scale));
        last.x = event.clientX; last.y = event.clientY;
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onPointerCancel={() => { drag.current = null; }}
      onPointerUp={event => { if (drag.current?.id === event.pointerId) drag.current = null; }} />
    <div className="absolute bottom-16 left-1/2 flex w-max max-w-[95%] -translate-x-1/2 flex-wrap items-center justify-center gap-1 rounded-2xl border border-white/20 bg-slate-950/90 p-2 text-xs font-semibold text-white shadow-xl">
      <span className="inline-flex items-center gap-1 px-2 tabular-nums"><Compass size={17} /> {label} {Math.round(display.yaw) % 360}°</span>
      <span className="hidden px-2 md:inline">Drag or use arrows to look around</span>
      {street && <a href={street} target="_blank" rel="noopener noreferrer"
        className="inline-flex min-h-11 items-center gap-1 rounded-lg px-3 underline underline-offset-4 hover:bg-white/15 focus-visible:outline-lime-300"
        title="Open the nearest existing street in Google Maps. The photo position can differ from this pin.">
        Nearby Street View <ExternalLink size={14} aria-hidden="true" /><span className="sr-only"> in Google Maps (opens in a new tab)</span>
      </a>}
      <button type="button" aria-label="Reset direction" title="Reset direction (Home)" className="min-h-11 rounded-lg px-3 hover:bg-white/15" onClick={() => show(initial)}><RotateCcw size={16} /></button>
      <button type="button" className="inline-flex min-h-11 items-center gap-1 rounded-lg bg-lime-300 px-3 text-slate-950" onClick={onMovePin}><MapPin size={16} />Move pin</button>
      <button type="button" className="inline-flex min-h-11 items-center gap-1 rounded-lg px-3 hover:bg-white/15" onClick={onClose}><X size={16} />Exit 360°</button>
    </div>
  </div>;
}
