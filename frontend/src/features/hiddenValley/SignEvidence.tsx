import type { Slab, StreetPack, XY } from './streetGeometry';
import { describePost } from './streetFittings';
import { plans } from './corridor';

const sheetDetails: Record<number,string> = {
  1: 'Four WA-50 signs and one 40 km/h sign appear on the plan.',
  2: 'This sheet has no separate sign symbols.',
  3: 'The 40 km/h sign near Creek Bay also appears on C-106.',
  4: 'This sheet has no separate sign symbols.',
  5: 'The plan identifies both 40 and 50 km/h signs.',
  6: 'The 40 km/h sign near Creek Bay also appears on C-103.',
  7: 'The plan identifies a 40 km/h sign.',
};

function bearings(slab: Slab) {
  return [...new Set(slab.faces?.map(face => face[1]).filter((d): d is number => d != null))];
}

function orientation(slab: Slab) {
  const compass = ['N','NE','E','SE','S','SW','W','NW'];
  return bearings(slab).map(d => d % 45 ? '≈' + d + '°' : compass[d / 45]).join(' / ');
}

// The same registered outlines and ordinal numbers feed the street model
// and the review register. Keep north up, with one scale for each group.
export function CurbDiagram({ units, name }: { units: Slab[]; name: string }) {
  const points = units.flatMap(unit => unit.rings.flat());
  const x = points.map(p => p[0]), z = points.map(p => p[1]);
  const left = Math.min(...x), top = Math.min(...z);
  const width = Math.max(...x)-left, depth = Math.max(...z)-top;
  const scale = Math.min(30, 264 / width, 142 / depth);
  const h = Math.round(depth * scale) + 52;
  const local = ([east,south]: XY) => [
    181 + (east-left-width/2)*scale, h/2 + (south-top-depth/2)*scale,
  ];
  return <svg className="hs-diagram" role="img" aria-label={name + ' curb outlines, north up, with numbered supports'}
    viewBox={'0 0 352 ' + h}>
    <text x="20" y="21">N</text>
    <path d="M20 26L25 40L20 37L15 40Z" fill="#526a82"/>
    {units.flatMap((u,i) => u.rings.map((ring,k) =>
      <polygon key={i+'-'+k} points={ring.map(p => local(p).join(',')).join(' ')}
        fill="#ffdf88" stroke="#a97c22" strokeWidth="1.2"/>))}
    {units.map((unit,i) => {
      const [cx,cy] = local(unit.c);
      const colour = unit.basis === 'example' ? '#915215' : '#163c69';
      return <g key={i} transform={'translate('+cx+' '+cy+')'}>
        {bearings(unit).map(d => <path key={d} transform={'rotate('+d+')'}
          d="M0 -9V-22M-4 -18L0 -23L4 -18" fill="none" stroke={colour} strokeWidth="2.3" strokeLinecap="round"/>)}
        <circle r="10.5" fill={colour} stroke="white" strokeWidth="1.4"/>
        <text y="4" fill="white">{i+1}</text>
      </g>;
    })}
  </svg>;
}

export function SignEvidence({ pack, groups, sheet, retained = [], examples }: {
  pack: StreetPack; groups: string[]; sheet: number; retained?: string[]; examples: boolean;
}) {
  const slabs = groups.flatMap(g => pack.geometry[g]);
  const count = slabs.filter(s => s.post).length;
  return <details className="hs-evidence">
    <summary>Signs and posts by curb group</summary>
    <p>{sheetDetails[sheet]} {sheet !== 2 && sheet !== 4 && 'See City plan for these separate roadside signs. '}The <a href={plans + '#page=' + sheet} target="_blank" rel="noreferrer">May 2024 plan</a> shows curb outlines. It does not specify a sign for every curb.</p>
    <p>Nearby City post records match {count} of {slabs.length} curbs. The numbers link each outline to the list below it. Arrows show which way signs face. Post locations are estimates.</p>
    {groups.map(group => <section key={group}>
      <h4>{group}</h4>
      <CurbDiagram name={group} units={pack.geometry[group]}/>
      {pack.geometry[group].map((slab, i) => {
        const inPhoto = slab.post && retained.includes(slab.post);
        const illustrative = slab.basis === 'example';
        const evidence = inPhoto ? 'City record ' + slab.post + ' · Retained in the earlier photo' : slab.post ? 'City record ' + slab.post :
          slab.basis === 'photo' ? 'Based on a site photo' : illustrative ? 'Nearby example' : 'No matching record';
        return <div key={i}>
          <span>{i+1}</span>
          <div>{describePost(slab)}<small>{evidence}{illustrative && !examples ? ' · Hidden' : ''}{slab.post === '1110506694' && ' · SW Keep Right · two bright backboards in City records'}</small></div>
          <b>{orientation(slab)}</b>
        </div>;
      })}
    </section>)}
    <p>Post colours and mounting heights are visual estimates. The yellow flexible posts follow comparable median installations. The inventory uses field estimates and does not establish the final installation.</p>
  </details>;
}
