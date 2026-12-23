import { useEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { Divider } from './Divider';
import { Maximize, Minimize, Minus, Plus, RotateCcw } from 'lucide-react';
import { browserKey, limit, type Pose } from './corridor';
import { curbLayer, minimumZoom, streetLens, type StreetPack, type Station } from './streetGeometry';
import { photoDate } from './streetStations';
import { checkStation, loadStreetMaps, type StreetPano } from './streetPano';

interface Props {
  site: Station; recent?: boolean; examples: boolean; pack: StreetPack; pose: Pose; full: boolean;
  set: Dispatch<SetStateAction<Pose>>; expand(): void; plan(): void;
}

export function StreetScene({ site, recent, examples, pack, pose, full, set, expand, plan }: Props) {
  const reference = recent ? site.photo : undefined;
  const shot = reference ?? site;
  const street = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLCanvasElement>(null);
  const api = useRef<StreetPano>();
  const layer = useRef<ReturnType<typeof curbLayer>>();
  const showExamples = useRef(examples);
  useEffect(() => {
    showExamples.current = examples;
    layer.current?.showExamples(examples);
  }, [examples]);
  const [status, ready] = useState('no');
  const [attempt, retry] = useState(0);
  const { split } = pose;
  const slide = (v: number) => set(p => ({ ...p, split: limit(v, 0, 100) }));
  const zoom = (dz: number) => {
    const pano = api.current;
    const el = street.current;
    if (pano && el) {
      const min = minimumZoom(el.clientWidth, el.clientHeight);
      pano.setZoom(limit(Math.max(min,pano.getZoom()) + dz, min, 3.5));
    }
  };
  useEffect(() => {
    const photo = street.current!, canvas = surface.current!;
    const abort = new AbortController();
    let stopped = false, raf = 0;
    let resize: ResizeObserver | undefined;
    let art: ReturnType<typeof curbLayer> | undefined;
    const subscriptions: { remove(): void }[] = [];
    ready('no');
    function fail() {
      if (!stopped) {
        ready('error');
        canvas.style.visibility = 'hidden';
      }
    }
    const timeout = window.setTimeout(fail, 25000);
    async function start() {
      const maps = await loadStreetMaps(browserKey);
      if (stopped) return;
      await checkStation(maps, shot);
      if (stopped) return;
      if (!reference && site.sheet === 6) {
        const { circleOverlay } = await import('./liveCircle');
        if (stopped) return;
        art = await circleOverlay(canvas, abort.signal);
        if (stopped) return art.dispose();
      }
      const [heading,pitch,level] = shot.pose;
      const homeZoom = () => Math.max(level, minimumZoom(photo.clientWidth,photo.clientHeight));
      const zoom = homeZoom();
      const pano = new maps.StreetViewPanorama(photo, {
        pano: shot.id, pov: { heading, pitch }, zoom, visible: true,
        disableDefaultUI: true, showRoadLabels: false, linksControl: false,
        clickToGo: false, motionTracking: false, motionTrackingControl: false,
        fullscreenControl: false, enableCloseButton: false, scrollwheel: true,
      });
      api.current = pano;
      // Newer imagery may already contain installed equipment.
      if (!reference) {
        art ??= curbLayer(canvas, pack, site);
        layer.current = art;
        art.showExamples(showExamples.current);
      }
      function paint() {
        raf = 0;
        if (stopped) return;
        if (pano.getPano() !== shot.id || pano.getStatus() !== 'OK') {
          canvas.style.visibility = 'hidden';
          if (pano.getStatus()) fail();
          return;
        }
        const { heading: yaw, pitch: angle } = pano.getPov();
        const z = pano.getZoom(), w = canvas.clientWidth, h = canvas.clientHeight;
        if (!w || !h || ![yaw,angle,z].every(Number.isFinite)) return;
        if (art) {
          art.draw(yaw, angle, z);
          canvas.style.visibility = 'visible';
        }
        const fov = streetLens(w, h, z).horizontal;
        set(prev => prev.yaw === yaw && prev.pitch === angle && prev.fov === fov
          ? prev : { ...prev, yaw, pitch: angle, fov });
        clearTimeout(timeout);
        ready('yes');
      }
      function schedule() {
        if (!stopped && !raf) raf = requestAnimationFrame(paint);
      }
      for (const event of ['pov_changed','zoom_changed','status_changed','pano_changed','position_changed']) {
        subscriptions.push(pano.addListener(event, schedule));
      }
      resize = new ResizeObserver(() => {
        if (!photo.clientWidth || !photo.clientHeight) return;
        maps.event.trigger(pano,'resize');
        pano.setZoom(homeZoom());
        schedule();
      });
      resize.observe(photo);
      schedule();
    }
    function lost() { fail(); }
    canvas.addEventListener('webglcontextlost', lost);
    start().catch(fail);
    return () => {
      stopped=true;
      abort.abort();
      clearTimeout(timeout); cancelAnimationFrame(raf);
      canvas.removeEventListener('webglcontextlost', lost);
      resize?.disconnect();
      for (const listener of subscriptions) listener.remove();
      api.current?.setVisible(false);
      api.current = undefined;
      layer.current = undefined;
      art?.dispose(); photo.replaceChildren();
    };
  }, [site, shot, reference, pack, set, attempt]);
  function reset() {
    const [heading, pitch, level] = shot.pose;
    const el = street.current;
    api.current?.setPov({ heading, pitch });
    if (el) api.current?.setZoom(Math.max(level, minimumZoom(el.clientWidth,el.clientHeight)));
    if (!reference) slide(18);
  }
  return <div className="hv-scene hs-photo" data-mode="street" data-photo={reference?.date} data-ready={status}>
    <div ref={street} className="hs-live" aria-label={site.name + ' street panorama'} />
    <canvas ref={surface} className="hs-geometry" aria-hidden style={{ clipPath: 'inset(0 0 0 ' + split + '%)' }} />
    {status === 'yes' ? <>
      {reference ? <span className="hv-tag hv-before">Street photo · {photoDate(reference)}</span> : <>
      <Divider split={split} slide={slide}/>
      </>}
      <div className="hv-viewtools">
        <button onClick={expand} aria-label={full ? 'Exit expanded view' : 'Expand view'}>{full ? <Minimize/> : <Maximize/>}</button>
        <button onClick={reset} aria-label="Reset camera"><RotateCcw/></button>
        <button onClick={()=>zoom(.32)} aria-label="Zoom view in"><Plus/></button>
        <button onClick={()=>zoom(-.32)} aria-label="Zoom view out"><Minus/></button>
      </div>
    </> : status==='error' ? <div className="hv-loading" role="alert">
      {browserKey ? <>
        <p>The dated street view could not be verified. Check your connection or open the plan.</p>
        <button onClick={()=>retry(a=>a+1)}>Try again</button>
      </> : <p>This street photo needs the connected City Prompt viewer. Open the matching plan comparison instead.</p>}
      <button onClick={plan}>Open plan comparison</button>
    </div> : <div className="hv-loading" role="status"><span/>Loading {site.name}…</div>}
  </div>;
}
