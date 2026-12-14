import { useEffect, useRef, useState } from 'react';

const root = '/showcase/rivers-v1/';
const places = [
  ['hill', 'Scotsman’s Hill', 'Compare four seasons', 'Downtown Calgary and the proposed district above the Elbow River'],
  ['game', 'Scotia Place', 'Game night', 'Hockey fans approaching the arena at dusk'],
  ['hall', 'Grand Central', 'Inside the station', 'Timber arches above the station departures hall'],
  ['bow', 'East Village', 'Along the Bow', 'A view of the riverfront and East Village'],
] as const;

// The reviewed static tour is installed separately from the classroom build.
// Missing packages (including SPA fallback HTML) leave the original home intact.
export function useRiversTour() {
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (import.meta.env.VITE_RIVERS_TOUR !== '1') return;
    const request = new AbortController();
    async function check() {
      try {
        const response = await fetch(root + 'ready.json', { signal: request.signal, cache: 'no-cache' });
        if (!response.ok) return;
        const marker = await response.json();
        if (marker?.format !== 'rivers-v1' || !Array.isArray(marker.stops) || marker.stops.length !== 15
          || new Set(marker.stops).size !== 15 || !places.every(([key]) => marker.stops.includes(key))) return;
        if (!request.signal.aborted) setAvailable(true);
      } catch { /* Optional exhibit. Sign-in and coursework must remain usable offline. */ }
    }
    void check();
    return () => request.abort();
  }, []);
  return available ? root + 'calgary-next.html' : null;
}

export function RiversTour({ src }: { src: string }) {
  const section = useRef<HTMLElement>(null);
  const [selection, select] = useState(0);
  const [slug, title, subtitle, description] = places[selection];
  useEffect(() => {
    if (window.location.hash === '#rivers-tour') section.current?.scrollIntoView?.();
  }, []);
  return <section ref={section} className="wrap rivers-tour" id="rivers-tour" tabIndex={-1} aria-labelledby="rivers-title">
    <header>
      <div>
        <p className="eyebrow">Calgary &nbsp; / &nbsp; Interactive design study</p>
        <h2 id="rivers-title">Explore the Rivers District.</h2>
      </div>
      <a href={src} target="_blank" rel="noopener noreferrer">Map of all 15 stops <span aria-hidden="true">↗</span></a>
    </header>
    <div className="rivers-exhibit">
      <a className="rivers-stage" href={root + 'cp12-' + slug + '.html#field'} target="_blank"
        rel="noopener noreferrer" aria-label={'Open ' + title + ' in 360° in a new tab'}>
        <img src={root + slug + '.jpg'} alt={description} loading="lazy" width="1088" height="680" />
        <div>
          <div aria-live="polite"><small>{subtitle}</small><strong>{title}</strong></div>
          <span>Enter 360° &nbsp; ↗</span>
        </div>
      </a>
      <div role="group" aria-label="Choose a viewpoint" className="rivers-choices">
        {places.map(([key, name, caption], index) =>
          <button key={key} type="button" aria-pressed={selection === index} onClick={() => select(index)}>
            <img src={root + key + '-thumb.jpg'} width="96" height="72" loading="lazy" alt="" />
            <span>{name}<small>{caption}</small></span>
          </button>)}
      </div>
    </div>
    <p className="rivers-credit">Independent concept · AI visualizations based on City Prompt models and Google 3D map imagery.
      The map shows conditions at the time of capture. Proposed buildings and rail routes are illustrative.</p>
  </section>;
}
