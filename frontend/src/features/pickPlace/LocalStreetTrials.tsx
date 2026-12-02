import { useState } from 'react';
import catalogue from '@/data/streetPathArchetypes.json';
import { isSpecialistStreet } from '@/components/viewer/globe/specialistStreetProgram';
import { catalogueTreatment } from '@/components/viewer/globe/catalogueJunctionPolicy';
import { additionalStreet, LEGACY_SECTION_STREET_ASSETS, STREET_ASSETS, type StreetAsset } from './assetRegistry';
import { classifyCalgaryAsset } from '@/features/calgaryCatalogue/guide';

const routes = new Map([...LEGACY_SECTION_STREET_ASSETS, ...STREET_ASSETS].map(asset => [asset.model.variantId, asset]));
for (const row of catalogue.archetypes.filter(row => catalogueTreatment(row) === 'at grade')) {
  const base = additionalStreet(row.id, row.title, row.title, classifyCalgaryAsset('street_pathway', { id: row.id }));
  for (const variant of row.variants) {
    if (routes.has(variant.id)) continue;
    routes.set(variant.id, {
      ...base, id: variant.id, label: row.title + ' · ' + variant.label,
      sectionWidth: row.typicalWidth_m, thumbnail: variant.thumbnailUrl, description: variant.description,
      model: { ...base.model, variantId: variant.id },
      properties: { ...base.properties, width: row.typicalWidth_m, road_selected_variant_id: variant.id, pick_place_street_section: variant.id },
    });
  }
}
export const localStreetTrials = [...routes.values()].sort((a,b) => a.label.localeCompare(b.label));

export function LocalStreetTrials({ draw }: { draw: (asset: StreetAsset) => void }) {
  const [id,setId] = useState('student_cycle_avenue_v1');
  const [query,setQuery] = useState('');
  const term = query.trim().toLowerCase();
  const choices = localStreetTrials.filter(item => item.label.toLowerCase().includes(term) || item.model.variantId.includes(term));
  const asset = choices.find(item=>item.model.variantId===id) ?? choices[0];
  return <details className="rounded-lg border border-slate-300 bg-white p-3 text-sm">
    <summary className="cursor-pointer font-bold">Test street typologies</summary>
    <label className="mt-3 block">Find a street
      <input type="search" className="my-2 block w-full rounded border p-2" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Name or variant ID"/>
    </label>
    <label className="mt-3 block">Street variant
      <select aria-label="Street variant" className="my-2 block w-full rounded border p-2" disabled={!asset} value={asset?.model.variantId ?? ''} onChange={e=>setId(e.target.value)}>
        {choices.map(item=><option key={item.model.variantId} value={item.model.variantId}>{item.label} · {item.sectionWidth} m</option>)}
      </select>
    </label>
    {!asset && <p role="status">No matching street variants.</p>}
    <button type="button" disabled={!asset} className="rounded border bg-lime-100 px-3 py-2 font-bold" onClick={()=>asset && draw(asset)}>Draw in this project</button>
    {asset && !isSpecialistStreet(asset.model.variantId) && <a className="ml-3 underline" href={'/four-way-trials.html?street='+encodeURIComponent(asset.model.variantId)} target="_blank" rel="noreferrer">Open intersection study</a>}
    <p className="mt-2 text-xs">Drawn routes use the project map and save with the project. Bridges and elevated corridors keep their own placement rules. Use Custom cross-section for your own design.</p>
  </details>;
}
