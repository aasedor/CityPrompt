import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';
import { COMMUNITY_LAYER_ID, COMMUNITY_PROFILES_URL, communityColor, communitySummary } from '../publicData/communityProfile';
import { PUBLIC_DATASETS } from '../publicData/publicDatasets';
import type {ReferenceFeature, ReferenceLayer} from './api';

type Props = { layer: ReferenceLayer; feature: ReferenceFeature; onClose: () => void };

function CommunityDetails({ layer, feature, onClose }: Props) {
  const heading = useId();
  const card = useRef<HTMLElement>(null);
  const profile = communitySummary(feature, layer.feature_collection.features.indexOf(feature));
  useEffect(() => { card.current?.focus({ preventScroll: true }); }, [feature]);
  const source = PUBLIC_DATASETS.find(dataset => dataset.id === 'community')!;
  return <section ref={card} role="region" aria-labelledby={heading} tabIndex={-1}
    onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}
    className="absolute bottom-16 right-3 z-40 max-h-[65dvh] w-[min(24rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-[#151515]/25 bg-[#fffdf6] text-sm text-[#151515] shadow-2xl focus:outline-none sm:bottom-20 sm:right-4">
    <header className="sticky top-0 z-10 flex items-start gap-3 border-b border-black/10 bg-[#fffdf6] p-4">
      <span aria-hidden className="mt-1 h-5 w-5 rounded border border-black/25" style={{ backgroundColor: communityColor(profile.featureIndex) }} />
      <div className="flex-1"><p className="text-xs text-stone-600">Community profile · {source.vintage}</p><h2 id={heading} className="font-bold">{profile.name}</h2></div>
      <button type="button" onClick={onClose} aria-label="Close community profile" className="-mr-2 -mt-2 grid h-11 w-11 place-items-center rounded-xl hover:bg-stone-100"><X size={18} /></button>
    </header>
    <div className="space-y-4 p-4">
      <p>{source.note}</p>
      <dl className="space-y-2">
        <div><dt className="font-semibold">Population in private households</dt><dd>{profile.population?.toLocaleString() ?? 'Not published'}</dd></div>
        <div><dt className="font-semibold">Population density (computed)</dt><dd>{profile.density === null ? 'Unavailable' : `${profile.density.toLocaleString()} people/km²`}</dd></div>
        <div><dt className="font-semibold">Community area (computed)</dt><dd>{profile.areaKm2 === null ? 'Unavailable' : `${profile.areaKm2.toLocaleString()} km²`}</dd></div>
      </dl>
      <table className="w-full text-left text-xs"><caption className="mb-1 text-left text-sm font-semibold">Age distribution in private households</caption>
        <thead><tr><th scope="col">Age</th><th scope="col">People</th><th scope="col">Share</th></tr></thead>
        <tbody>{profile.ages.map(age => <tr key={age.label}><th scope="row" className="py-1 font-normal">{age.label.replace('Age ', '')}</th><td>{age.count?.toLocaleString() ?? 'Not published'}</td><td>{age.percent === null ? 'Unavailable' : `${age.percent}%`}</td></tr>)}</tbody>
      </table>
      <div className="flex flex-wrap gap-x-4 text-xs">{layer.source_url && <a className="underline" href={layer.source_url} target="_blank" rel="noreferrer">City Census source data</a>}
        <a className="underline" href={COMMUNITY_PROFILES_URL} target="_blank" rel="noreferrer">Full City community profiles</a></div>
    </div>
  </section>;
}

export function ReferenceFeatureDetails({layer, feature, onClose}: Props) {
  if (layer.id === COMMUNITY_LAYER_ID) return <CommunityDetails layer={layer} feature={feature} onClose={onClose} />;
  const fields = Object.entries(feature.properties).filter(([,value]) => ['string','number','boolean'].includes(typeof value));
  return <section aria-label="Site context feature" className="absolute bottom-20 right-3 z-40 max-h-[55dvh] w-80 max-w-[calc(100vw-1.5rem)] overflow-y-auto rounded-xl border bg-white p-4 text-sm text-slate-900 shadow-xl">
    <div className="flex items-start justify-between gap-2"><h3 className="font-bold">{String(feature.properties.name ?? layer.name)}</h3><button aria-label="Close feature details" onClick={onClose} className="min-h-11 min-w-11">×</button></div>
    <p className="mb-3 text-xs text-slate-600">{layer.name} · existing reference</p>
    <dl className="space-y-3">{fields.filter(([key])=>key!=='name').map(([key,value])=><div key={key}><dt className="font-semibold">{key}</dt><dd className="break-words">{String(value)}</dd></div>)}</dl>
    {layer.source_url && /^https?:\/\//i.test(layer.source_url) && <a className="mt-3 inline-block min-h-11 underline" href={layer.source_url} target="_blank" rel="noreferrer">Open source data</a>}
  </section>;
}
