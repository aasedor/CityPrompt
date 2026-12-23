import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Camera, ChevronDown, CircleHelp, Copy, ExternalLink, Layers, Link2, Map, Orbit, ScanLine, SplitSquareHorizontal, X } from 'lucide-react';
import { CityPromptLogo } from '@/components/CityPromptLogo';
import { MapPanel } from './MapPanel';
import { SignEvidence } from './SignEvidence';
import { riseGroups } from './streetFittings';
import { StreetScene } from './StreetScene';
import { Viewer } from './Viewer';
import { browserKey, city, number, plans, stops } from './corridor';
import { atStation, loadTour, openTour, photoDate, type TourMode } from './streetStations';
import type { Station, StreetPack } from './streetGeometry';
import './page.css';
import './details.css';
import './streetTour.css';

const tabs = [
  ['street', 'Street 360°', ScanLine], ['render', 'Aerial 360°', Orbit],
  ['still', 'Compare', SplitSquareHorizontal], ['plan', 'City plan', Layers],
] as const;

function Tour({ pack }: { pack: StreetPack }) {
  const { cameras, geometry } = pack;
  const [initial] = useState(() => {
    const route = openTour(cameras, location.search || '?camera=circle&split=0');
    if (!browserKey && (route.pose.mode === 'street' || route.pose.mode === 'render')) {
      return { ...route, photo:false, pose:atStation(route.site,'still',route.pose.split) };
    }
    return route;
  });
  const [active, select] = useState(initial.site);
  const [pose, set] = useState(initial.pose);
  const [showPhoto, setShowPhoto] = useState(initial.photo);
  const [illustrate, showExamples] = useState(false);
  const [full, expand] = useState(false);
  const [map, showMap] = useState(false);
  const [drains, showDrains] = useState(false);
  const info = useRef<HTMLDialogElement>(null);
  const share = useRef<HTMLDialogElement>(null);
  const address = useRef<HTMLInputElement>(null);
  const [message, announce] = useState('');
  const { mode, split, stop } = pose;
  const street = mode === 'street';
  const connected = Boolean(browserKey);
  const first = (n: number) => cameras.find(x => x.sheet === n)!;
  const site = active.sheet === stop ? active : first(stop);
  const index = cameras.indexOf(site);
  const available = street && connected ? site.photo : undefined;
  const photo = showPhoto ? available : undefined;
  const aerial = mode === 'render';
  const groups = street ? site.groups : aerial ? riseGroups(pack) : pack.sheets[stop];
  const units = groups.flatMap(g => geometry[g]);
  const missed = units.filter(u => !u.faces?.length).length;
  const examples = groups.filter(g => geometry[g].some(u => u.basis === 'example'));
  const records = groups.filter(g => geometry[g].some(u => u.basis === 'photo'));
  const count = units.filter(u => u.basis === 'example').length;
  const optional = (street || aerial) && !photo && count > 0;
  const step = (d: number) => cameras[(index + cameras.length + d) % cameras.length];
  const go = (cam: Station, view: TourMode = 'street') => {
    const next = view === 'render' ? first(2) : cam;
    setShowPhoto(Boolean(photo && view === 'street' && next.photo));
    if (next.sheet !== stop) showExamples(false);
    select(next);
    set(atStation(next, view, split));
    showMap(false);
  };
  const jump = (n: number) => go(first(n), mode === 'plan' || mode === 'still' ? mode
    : !connected ? 'still' : 'street');
  const compare = (position: number) => {
    setShowPhoto(false);
    // The newer camera can face the opposite way, including at the saved Circle panorama.
    set(p => photo ? atStation(site, 'street', position) : { ...p, split: position });
  };
  const toggle = () => expand(v => !v);
  const about = () => info.current?.showModal();
  const title = street ? site.name : stops[stop-1].name;
  const cameraMenu = street && connected;
  const date = street ? photoDate(photo ?? site) : mode === 'render' ? 'Live aerial · 22 m' : 'May 2024';
  const viewKey = photo ? site.k + '-photo' : street ? site.k : mode + stop;
  const params = new URLSearchParams({camera:site.k, mode, split:String(Math.round(split))});
  if (photo) params.set('photo', 'recent');
  const url = new URL('?' + params, document.baseURI).href;
  useEffect(() => {
    // A long slider drag can exceed mobile browsers' history update limits.
    const refresh = setTimeout(() => history.replaceState(history.state, '', url), 100);
    return () => clearTimeout(refresh);
  }, [url]);
  useEffect(() => { document.title = title + ' · Hidden Valley | City Prompt'; }, [title]);
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      announce('Link copied');
    } catch {
      address.current?.focus();
      address.current?.select();
      announce('Copy the selected link from the address field.');
    }
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !info.current?.open && !share.current?.open) { expand(false); showMap(false); }
    };
    window.addEventListener('keydown',key);
    return () => window.removeEventListener('keydown',key);
  }, []);
  const eye = photo?.pos ?? [site.eye[0], site.eye[1]];
  const bearing = street && !photo ? { ...pose, yaw: pose.yaw + site.eye[3] } : pose;
  return <main className={'hv hs' + (full ? ' hv-wide' : '') + (map ? ' hv-showmap' : '')}>
    <header className="hv-bar">
      <div className="hv-identity">
        <CityPromptLogo href="/" className="hv-brand" />
        <div className="hv-project">Hidden Valley<span>{connected ? 'May 2024 draft plan' : 'Offline · May 2024 draft'}</span></div>
      </div>
      <nav className="hv-tabs" aria-label="View type">
        {tabs.filter(([id]) => connected || (id !== 'street' && id !== 'render')).map(([id, label, Icon]) => <button key={id} aria-pressed={mode === id}
          title={id === 'render' ? 'Aerial illustration of Pantego Rise' : label}
          onClick={() => { if (id !== mode) go(site,id); }}><Icon/>{label}</button>)}
      </nav>
      <div className="hv-actions">
        <button className="hv-mobile" onClick={() => showMap(true)} aria-label="Open location map"><Map/></button>
        <button onClick={about} aria-label="About this view"><CircleHelp/><span>About this view</span></button>
        <button className="hv-primary" aria-label="Share review" title="Share review"
          onClick={() => { announce(''); share.current?.showModal(); }}><Link2/><span>Share</span></button>
      </div>
    </header>
    <div className="hv-body">
      <MapPanel pose={bearing} streetEye={[eye[0],0,eye[1]]} tour={connected} select={jump}
        drains={drains} toggle={() => showDrains(!drains)} info={about} close={() => showMap(false)}/>
      <section className="hv-view" aria-label="Location comparison">
        {street
          ? <StreetScene key={viewKey} site={site} recent={!!photo} examples={illustrate} pack={pack} pose={pose} set={set} full={full}
              expand={toggle} plan={() => go(site,'still')}/>
          : <Viewer key={viewKey} pack={pack} plan={() => go(site,'still')} examples={illustrate} pose={pose} set={set} full={full} expand={toggle}/>}
        {optional && full && split < 100 && <span className="hv-tag hv-before" style={{top:58}}>
          {illustrate ? 'Includes example posts' : count + ' posts unconfirmed'}
        </span>}
        <footer className="hv-dock hs-dock">
          {optional && <div className="hs-sign-status">
            <button onClick={about} title="See sources and assumptions"><CircleHelp/>{count} posts {illustrate ? 'estimated' : 'unconfirmed'}</button>
            <label><input type="checkbox" checked={illustrate}
              onChange={e => {
                showExamples(e.target.checked);
                if (e.target.checked && split === 100) compare(0);
              }}/> Show examples</label>
          </div>}
          <div className="hs-row">
            <div className="hs-site">
              <div className="hs-index">{number(stop)}</div>
              <div className="hs-caption">
                <label className="hs-picker">
                  <span>{title}</span><ChevronDown/>
                  <select aria-label={cameraMenu ? 'Street camera' : 'Drawing location'} value={cameraMenu ? site.k : String(stop)}
                    onChange={e => cameraMenu ? go(cameras.find(c => c.k === e.target.value)!) : jump(+e.target.value)}>
                    {cameraMenu ? stops.map((v,n) => <optgroup key={n} label={number(n+1) + ' · ' + v.name}>
                      {cameras.filter(c => c.sheet === n+1).map(c => <option key={c.k} value={c.k}>{c.name}</option>)}
                    </optgroup>) : stops.map((v,n) => <option key={n} value={n+1}>{number(n+1)} · {v.name}</option>)}
                  </select>
                </label>
                <small aria-live="polite">{date} · {photo ? photo.credit + ' · Photo only' :
                  <>C-10{stop} · {units.length} {units.length === 1 ? 'curb' : 'curbs'}{(street || aerial) && ' modelled'}</>}</small>
              </div>
            </div>
            <div className="hs-nav">
              <button aria-label="Previous view" title={cameraMenu ? step(-1).name : 'Previous location'}
                onClick={() => cameraMenu ? go(step(-1)) : jump(stop === 1 ? 7 : stop-1)}><ArrowLeft/></button>
              <span>{cameraMenu ? index + 1 : stop} / {cameraMenu ? cameras.length : 7}</span>
              <button aria-label="Next view" title={cameraMenu ? step(1).name : 'Next location'}
                onClick={() => cameraMenu ? go(step(1)) : jump(stop === 7 ? 1 : stop+1)}><ArrowRight/></button>
            </div>
          </div>
          <div className="hs-row hs-tools">
            {mode !== 'plan' ? <div className="hs-stages" role="group" aria-label="Comparison position">
              {(['Before', 'Split', 'Temporary curbs'] as const).map((label,i) => <button key={label}
                aria-pressed={!photo && (i === 0 ? split === 100 : i === 2 ? split === 0 : split > 0 && split < 100)}
                onClick={() => compare([100,50,0][i])}>
                {i === 1 && <SplitSquareHorizontal/>}{i === 2 && <i/>}{label}</button>)}
              {available && <button className="hs-recent" aria-pressed={!!photo} aria-label={'Street photo from ' + photoDate(available)}
                title={photo ? 'Return to the comparison' : 'View the newer photo without the model'}
                onClick={() => photo ? compare(split) : setShowPhoto(true)}><Camera/><span>Photo</span> {available.date.slice(0,4)}</button>}
            </div> : <button className="hs-return" onClick={() => go(site, connected ? 'street' : 'still')}>{connected ? 'Back to Street 360°' : 'Compare plans'}</button>}
            <button className="hs-notes" aria-label={street && missed ? 'Sign details pending' : 'View notes'} onClick={about}>{street && missed ? 'Sign details pending' : 'View notes'}<CircleHelp/></button>
          </div>
        </footer>
      </section>
    </div>
    <dialog ref={share} className="hs-info" aria-labelledby="hv-share-title">
      <button className="hs-close" aria-label="Close sharing" onClick={() => share.current?.close()}><X/></button>
      <small>Hidden Valley · C-10{stop}</small>
      <h2 id="hv-share-title">Share {title}</h2>
      <p>Anyone with the link can open all seven locations without signing in.</p>
      <p>The link opens this location and view{!photo && mode !== 'plan' && ' with the current slider position'}.
        {illustrate && optional && ' Optional sign examples are off when the link opens.'}</p>
      <div className="hs-copy">
        <input ref={address} readOnly value={url} aria-label="Review link" onFocus={e => e.currentTarget.select()}/>
        <button onClick={() => void copy()}><Copy/>Copy link</button>
      </div>
      <p role="status">{message}</p>
    </dialog>
    <dialog ref={info} className="hs-info" aria-label="About this view">
      <button className="hs-close" aria-label="Close notes" onClick={() => info.current?.close()}><X/></button>
      <small>Hidden Valley · C-10{stop}</small>
      <h2>{title}</h2>
      {!connected && <p>Street and aerial views are unavailable. All seven drawing comparisons are available.</p>}
      <p>The model follows the City’s May 2024 draft plans. The City lists the project as under evaluation. Later photos can show different locations and signs.</p>
      <SignEvidence pack={pack} groups={groups} sheet={stop} retained={site.existingPosts} examples={illustrate}/>
      {aerial && <p>The aerial shows the 13 nearby units. Choose City plan for all 22 on the sheet. The distant bend is partly hidden by trees.</p>}
      <p>Choose a numbered location on the map. Use the arrows or the camera menu for another angle. Drag the scene to look around and the divider to compare.</p>
      {available && <p><strong>{photoDate(available)} street photo.</strong> This separate panorama by {available.credit} shows the area from another position with no design layer. It can show changes since {photoDate(site)}. Select Before, Split or Temporary curbs to return to the matched comparison.</p>}
      <h3>Temporary curbs</h3>
      <p>{groups.join(' · ')}. The street tour covers 80 units in 33 groups across seven drawings. Look around to see the groups behind or beside the camera.</p>
      {stop === 3 && <p>The proposed roundabout is shown on the City plan only. The street views show the nearby curb groups.</p>}
      <p>The footprints follow the published plans. Photo alignment, heights and sign placement are approximate. Existing signs, vehicles and earlier treatments in the photographs remain visible.</p>
      {street && !!site.existingPosts?.length && <p>The comparison keeps the existing median pole and its signs in the earlier photograph. The street photo shows the later installation.</p>}
      {examples.length > 0 && <p><strong>Illustrative signs and posts at {examples.join(' and ')}.</strong> {examples.includes('Rise north') ? 'The north island’s two Keep Right faces and the flexible post at the corner follow nearby treatments.' : 'The striped marker and two white posts follow the opposite group. The later photo shows a different arrangement along the park.'} These posts lack a matching City record. Select Show examples in the 360° comparison to preview them. A bare curb in the model means the post is unconfirmed.</p>}
      {records.length > 0 && <p>The {records.includes('Place corner') ? 'pedestrian sign' : 'striped marker'} at {records.join(' and ')} is based on street photos. The inventory has no matching support record for it.</p>}
      {missed > 0 && <p><strong>{missed} {missed === 1 ? 'unit has' : 'units have'} no matched support record.</strong> No sign or post has been added to those units.</p>}
      {site.k === 'place' && site.photo && street && <p>The August 2018 view predates the earlier curb installation visible in the May 2023 imagery.</p>}
      {stop === 4 && <p>The Drive panorama shows the north crossing. The west crossing passes through queued vehicles in this photo and is shown on the plan.</p>}
      <p>See the City plan for markings, speed cushions and other work. Temporary curb hardware is illustrated separately from the roadside signs on the plan. These images are for discussion. Use the original drawings for engineering review.</p>
      <h3>Image and map sources</h3>
      <p>This unlisted City Prompt review is accessible to anyone with the link. It is independent of the City’s consultation site.</p>
      <p>Street and aerial imagery via Google Maps. Each comparison uses a dated street panorama. Privacy blur is part of the original imagery. Map and drain data from Open Calgary under the <a href="https://data.calgary.ca/d/u45n-7awa" target="_blank" rel="noreferrer">Open Government Licence</a>.</p>
      <div><a href={plans + '#page=' + stop} target="_blank" rel="noreferrer">Drawing C-10{stop}<ExternalLink/></a>
        <a href="https://data.calgary.ca/d/u6ce-yibw" target="_blank" rel="noreferrer">Sign inventory<ExternalLink/></a>
        <a href={city} target="_blank" rel="noreferrer">City project<ExternalLink/></a>
        <a href="https://www.google.com/intl/en/help/terms_maps/" rel="noreferrer" target="_blank">Google Maps terms</a>
        <a href="https://policies.google.com/privacy" rel="noreferrer" target="_blank">Google privacy</a></div>
    </dialog>
  </main>;
}

export default function StreetTour() {
  const [pack, store] = useState<StreetPack>();
  const [error, fail] = useState(false);
  useEffect(() => {
    let mounted = true;
    loadTour().then(p => { if (mounted) store(p); }).catch(() => { if (mounted) fail(true); });
    return () => { mounted = false; };
  }, []);
  if (pack) return <Tour pack={pack}/>;
  return <main className="hv"><div className="hv-loading" role={error ? 'alert' : 'status'}>
    {error ? <><p>The street tour data could not be verified.</p><a href={plans}>Open the City drawings</a></> : <><span/>Loading Hidden Valley…</>}
  </div></main>;
}
