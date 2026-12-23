import { useEffect, useRef, useState } from 'react';
import '@fontsource-variable/open-sans/wght.css';
import { ChevronRight, ExternalLink, FileText, Link2, TrafficCone } from 'lucide-react';
import { CityPromptLogo } from '@/components/CityPromptLogo';
import { browserKey, number, plans, start, stops } from './corridor';
import { MapPanel } from './MapPanel';
import { ShareDialog } from './ShareDialog';
import { primaryCamera } from './streetStations';
import type { StreetPack } from './streetGeometry';

export function LocationMap({pack}:{pack:StreetPack}) {
  const [highlight, highlightPin] = useState(0);
  const share = useRef<HTMLDialogElement>(null);
  useEffect(() => { document.title = 'Hidden Valley traffic calming · City Prompt'; }, []);
  const url = new URL('./',document.baseURI).href;
  const destination = (n:number) => '?' + new URLSearchParams({
    camera:primaryCamera(pack.cameras,n).k, mode:browserKey ? 'street' : 'still', split:'50',
  });
  return <main className="hv hs hl">
    <header className="hv-bar">
      <div className="hv-identity">
        <CityPromptLogo href="/" className="hv-brand" />
      </div>
      <div className="hv-actions">
        <button className="hv-primary" aria-label="Share map" onClick={() => share.current?.showModal()}>
          <Link2/>Share map
        </button>
      </div>
    </header>
    <div className="hl-body">
      <section className="hl-intro" aria-labelledby="hl-title">
        <p><TrafficCone aria-hidden="true"/>Traffic calming</p>
        <h1 id="hl-title">Hidden Valley</h1>
        <p>Choose a pin or street name to compare before and after{browserKey ? ' in 360°' : ' on the drawings'}.</p>
      </section>
      <MapPanel overview={{highlight,highlightPin}} pose={{...start, mode:'still', stop:0}}
        select={n => location.assign(destination(n))} drains={false} />
      <nav className="hl-list" aria-label="Choose a location">
        <div className="hl-heading">
          <h2>{stops.length} locations</h2>
          {browserKey && <span>{pack.cameras.length} street views</span>}
        </div>
        {stops.map(({name},i)=>{
          const n=i+1, count=pack.cameras.filter(c=>c.sheet===n).length;
          return <a key={name} href={destination(n)} data-hot={highlight===n || undefined}
            aria-label={browserKey ? number(n)+' '+name+', '+count+' street '+(count === 1 ? 'view' : 'views')+', 360°' : undefined}
            onPointerEnter={()=>highlightPin(n)} onPointerLeave={()=>highlightPin(0)}
            onFocus={()=>highlightPin(n)} onBlur={()=>highlightPin(0)}>
            <b>{number(n)}</b><strong>{name}</strong>
            {browserKey && <span>{count} {count === 1 ? 'view' : 'views'}</span>}<ChevronRight/>
          </a>;
        })}
      </nav>
      <footer className="hl-docs">
        <a href={plans} target="_blank" rel="noreferrer"><FileText/>City drawings<ExternalLink/></a>
        <span>May 2024 draft</span>
      </footer>
    </div>
    <ShareDialog dialog={share} title="the map" url={url}>
      This link opens the map. To share a specific street view, select a location first.
    </ShareDialog>
  </main>;
}
