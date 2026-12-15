import {useState, type ButtonHTMLAttributes} from 'react';
import {sectionDetails, sectionOnly, streetFurnishing, swapFamily, type SectionDetail} from './sectionDetailCatalogue';
import {useDetailImage} from './StreetSectionDrawing';

const assets=Array.from(sectionDetails.values()).filter(streetFurnishing);
const swaps=[...assets,...Array.from(sectionDetails.values()).filter(a=>sectionOnly(a.id) && a.category!=='Wildlife')];
const categories=[...new Set(assets.map(a=>a.category))].sort();
const streets=[...new Set(assets.flatMap(a=>a.streets))].sort();

function DetailCard({asset,bind,disabled,swapping}:{swapping:boolean;asset:SectionDetail;bind:ButtonHTMLAttributes<HTMLButtonElement>;disabled:boolean}) {
  const image=useDetailImage(asset.id);
  return <button {...bind} disabled={disabled} type="button" aria-label={(swapping?'Replace with ':'Place ')+asset.label}
    className="flex touch-none select-none flex-col items-center gap-1 rounded-md border bg-white p-2 text-xs font-semibold hover:border-teal-700 disabled:opacity-50">
    <span className="grid h-12 w-full place-items-center rounded bg-slate-100">
      {image ? <img alt="" draggable={false} src={image} className="h-12 w-full object-contain"/> : <span className="text-[10px] text-slate-600">{asset.category}</span>}
    </span>{asset.label}
  </button>;
}
export function SectionDetailTray({bind,hasBand,family}:{family?:string;bind:(id:string)=>ButtonHTMLAttributes<HTMLButtonElement>;hasBand:boolean}) {
  const [query,search]=useState(''),[filter,choose]=useState(''),[page,setPage]=useState(0);
  const matches=(family?swaps:assets).filter(a=>(!family || swapFamily(a)===family) && (!filter || a.category===filter || a.streets.includes(filter)) &&
    (a.label+' '+a.category+' '+a.streets.join(' ')).toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="space-y-2">
    <p className="text-xs">{family?'Choose a replacement · '+family:hasBand?'Drag a detail onto a street component, or tap to furnish the selected component.':'Add a street component first, then drop details onto it.'}</p>
    <div className="flex flex-wrap gap-2">
      <input aria-label="Search furnishings" placeholder="Search benches, racks, lanterns…" value={query} onChange={e=>{search(e.target.value);setPage(0);}} className="min-h-10 rounded border px-2 text-sm"/>
      {!family && <select aria-label="Filter furnishings" value={filter} onChange={e=>{choose(e.target.value);setPage(0);}} className="min-h-10 max-w-full rounded border px-2 text-sm">
        <option value="">All street details</option>
        <optgroup label="Categories">{categories.map(c=><option key={c}>{c}</option>)}</optgroup>
        <optgroup label="From a City Prompt street">{streets.map(c=><option key={c}>{c}</option>)}</optgroup>
      </select>}
    </div>
    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">{matches.slice(page*6,page*6+6).map(asset=><DetailCard swapping={!!family} key={asset.id} asset={asset} bind={bind(asset.id)} disabled={!hasBand}/>)}</div>
    <div className="flex items-center gap-4 text-xs">
      <button type="button" disabled={!page} onClick={()=>setPage(page-1)} className="min-h-9 disabled:opacity-40">Previous</button>
      <span>{matches.length ? `${page*6+1}–${Math.min(matches.length,page*6+6)} of ${matches.length}` : 'No matching details'}</span>
      <button type="button" disabled={(page+1)*6>=matches.length} onClick={()=>setPage(page+1)} className="min-h-9 disabled:opacity-40">Next</button>
    </div>
  </div>;
}
