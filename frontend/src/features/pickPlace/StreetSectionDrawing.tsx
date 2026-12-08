import {sectionDetails, crossWidth, swapFamily, detailCentre, type PlacedDetail} from './sectionDetailCatalogue';
import { useId, useEffect, useState } from 'react';
import { aspenStages, type AspenStage, type sectionFrame } from './calgaryPlanting';
import { fixtureOffset, fixtureSizes, sectionParts, bandColor, isPaver, type Part, type SectionBand } from './customStreetSection';

// The image box is measured in metres. Bottom alignment keeps feet and wheels
// on the section datum, even when an illustration has a wider aspect ratio.
const figures: Record<Part, { asset: string; width: number; height: number }> = {
  boulevard: aspenStages.young,
  sidewalk: { asset: 'pedestrian', width: .60, height: 1.72 },
  cycle_track: { asset: 'cyclist', width: .64, height: 1.72 },
  // Toyota Canada Corolla body dimensions; image widths include illustrated mirrors.
  travel_lane: { asset: 'sedan', width: 1.94, height: 1.49 },
  parking: { asset: 'hatchback', width: 1.93, height: 1.49 },
  // New Flyer XD40: 2.60 m body, 3.20 m over rooftop A/C.
  // 293 body pixels and 295 roof-to-tyre pixels in the 360 × 305 source crop.
  transit_lane: { asset: 'bus', width: 2.60 * 360 / 293, height: 3.20 * 305 / 295 },
  median: { asset: 'blue-grama', width: .30, height: .30 },
  setback: { asset: 'bearberry', width: .75, height: .15 },
  buffer: { asset: 'bollard', width: .23, height: .92 },
  multi_use_pathway: { asset: 'wheelchair', width: .73, height: 1.35 },
};

export function useDetailImage(id: string, elevation=false, reverse=false) {
  const key=JSON.stringify([id,elevation,reverse]);
  const [image,setImage]=useState<{key:string;url:string}>();
  useEffect(()=>{
    let current=true;
    const asset=sectionDetails.get(id)!;
    import('../parks/detailThumbnail').then(m=>m.detailThumbnail(id,asset.url,elevation,reverse))
      .then(url=>{if(current)setImage({key,url});}).catch(()=>{});
    return ()=>{current=false;};
  },[id,elevation,reverse,key]);
  return image?.key===key ? image.url : undefined;
}

function DetailElevation({item,width,reverse=false}:{item:PlacedDetail;width:number;reverse?:boolean}) {
  const asset=sectionDetails.get(item.id)!;
  const image=useDetailImage(item.id,true,reverse && asset.category==='Vehicles');
  const depth=crossWidth(item.id), height=asset.dimensions[2];
  const x=detailCentre(item,width)-depth/2;
  return <g data-section-detail={item.id}><title>{asset.label}</title>
    {image ? <image href={image} x={x} y={-height} width={depth} height={height} preserveAspectRatio="none"/> :
      <rect x={x} y={-height} width={depth} height={height} fill={asset.color} fillOpacity=".45" stroke={asset.color} strokeWidth=".025"/>}
  </g>;
}

export interface FigureSelection {band:number; slot:'figure'|'fixture'|number; label:string; family:string}
const defaults: Record<Part,[string,string]> = {
  boulevard:['Trembling aspen','Vegetation'], median:['Blue grama','Vegetation'], setback:['Bearberry','Vegetation'],
  travel_lane:['Car','Cars'], parking:['Parked car','Cars'], transit_lane:['Bus','Buses'],
  sidewalk:['Pedestrian','People'], multi_use_pathway:['Path user','People'], cycle_track:['Bicycle','Bicycles'], buffer:['Bollard','Bollards']
};
export function StreetSectionDrawing({ bands, frame, active, rightOfWay, stage, onPick }: {
  onPick?:(target:FigureSelection)=>void;
  bands: SectionBand[]; frame: ReturnType<typeof sectionFrame>; active: number; rightOfWay: number; stage: AspenStage;
}) {
  const clipId = useId();
  let offset = 0;
  const layout = bands.map((band, index) => {
    const start = offset;
    offset += band.width;
    return { ...band, index, start };
  });
  // Canopies may overhang adjacent pavements. Draw them behind street users.
  const illustrated = [...layout].sort((a,b) => Number(b.type === 'boulevard') - Number(a.type === 'boulevard'));
  function hit(band:number,slot:FigureSelection['slot'],label:string,family:string) {
    return onPick ? {role:'button',tabIndex:0,'aria-label':`Swap ${label} in ${sectionParts[bands[band].type].label} ${band+1}`,
      className:'cursor-pointer hover:brightness-110 focus-visible:outline-teal-700',style:{pointerEvents:'all' as const},
      onClick:()=>onPick({band,slot,label,family}),
      onKeyDown:(e:React.KeyboardEvent)=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();onPick({band,slot,label,family});}}} : {};
  }
  return <svg data-street-drawing="" style={{zIndex:onPick?1:undefined}} aria-hidden={onPick?undefined:true} viewBox={`${frame.left} ${-frame.top} ${frame.span} ${frame.height}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
    <defs><pattern id={clipId+'pavers'} width=".20" height=".1" patternUnits="userSpaceOnUse">
      <path d="M0,0 V.1" stroke="#484039" strokeWidth=".014"/>
    </pattern></defs>
    {layout.map(({width, index, start}) => <g key={index} transform={`translate(${start} 0)`}>
      <rect width={width} height=".7" fill={bandColor(bands[index])}/>
      {isPaver(bands[index].finish) && <rect width={width} height=".12" fill={`url(#${clipId}pavers)`}/>}
      <path d={`M0,0 H${width}`} stroke="#415454" strokeWidth=".065"/>
      {index === active && <rect y=".53" width={width} height=".17" fill="#bbed65"/>}
    </g>)}
    {illustrated.map(({type, width, index, start}) => {
      const id=bands[index].figureId;
      const target=hit(index,'figure',...defaults[type]);
      if(id) {
        const asset=sectionDetails.get(id)!;
        return <g key={index} {...hit(index,'figure',asset.label,swapFamily(asset))} transform={`translate(${start} ${bands[index].raised?-.15:0})`}>
          <DetailElevation item={{id,position:.5}} width={width} reverse={bands[index].direction==='reverse'}/>
        </g>;
      }
      const direction=bands[index].direction;
      const directional=(direction==='forward' || direction==='reverse') && (type==='travel_lane' || type==='transit_lane');
      const figure = directional
        ? type==='travel_lane'
          ? {asset:'sedan-'+direction,width:1.970,height:1.467}
          : {asset:'bus-'+direction,width:3.09,height:3.26}
        : type === 'boulevard' ? aspenStages[stage] : figures[type];
      if (type === 'median' || type === 'setback') {
        // Repeat at fixed scale; trim the planted bed at pavement edges.
        const count = Math.max(1, Math.ceil(width / (figure.width * .93)));
        return <g key={index} {...target}>
          <clipPath id={clipId+index}><rect x={start} y={-figure.height} width={width} height={figure.height}/></clipPath>
          <g clipPath={`url(#${clipId+index})`}>{Array.from({length:count}, (_,i) =>
            <image key={i} data-section-figure={type} href={`/street-section-art/${figure.asset}.webp`}
              x={start + (i+.5)*width/count - figure.width/2} y={-figure.height}
              width={figure.width} height={figure.height} preserveAspectRatio="none"/>)}</g>
        </g>;
      }
      return <image {...target} data-section-figure={type} key={index} transform={bands[index].raised ? 'translate(0 -.15)' : undefined} href={`/street-section-art/${figure.asset}.webp`}
        x={start + (width - figure.width) / 2} y={-figure.height + (type === 'transit_lane' || type === 'travel_lane' || type === 'parking' ? .025 : 0)} width={figure.width}
        height={figure.height} preserveAspectRatio="none"/>;
    })}
    {layout.map(b=>{
      const fx=b.start+b.width/2+fixtureOffset(b);
      const f=b.fixture && fixtureSizes[b.fixture];
      const z=b.raised ? .15 : 0;
      return <g key={'details'+b.index}>
        {b.raised && <rect x={b.start} y={-.15} width={b.width} height={.15} fill={bandColor(b)}/>}
        {(b.direction || b.turn) && <text x={b.start+b.width/2} y=".42" fontSize=".35" textAnchor="middle" fill="white">{b.turn?'↱':b.direction==='both'?'↑↓':b.direction==='forward'?'↑':'↓'}</text>}
        {(b.details??[]).map((item,i)=><g key={i} {...hit(b.index,i,sectionDetails.get(item.id)!.label,swapFamily(sectionDetails.get(item.id)!))} transform={`translate(${b.start} ${-z})`}><DetailElevation item={item} width={b.width} reverse={b.direction==='reverse'}/></g>)}
        {f && <g {...hit(b.index,'fixture',f.label,b.fixture==='bench'?'Seating':b.fixture==='shelter'?'Shelters':'Vegetation')} transform={`translate(${fx} ${-z})`}>
          {b.fixture==='bench' ? <g fill="#795542"><rect x="-.325" y="-.50" width=".65" height=".10"/><rect x=".22" y="-.85" width=".09" height=".85"/><rect x="-.26" y="-.44" width=".07" height=".44"/></g> :
           b.fixture==='shelter' ? <g><rect x="-.75" y="-2.5" width="1.5" height=".12" fill="#34494e"/><rect x="-.66" y="-2.38" width=".09" height="2.38" fill="#516870"/><rect x=".55" y="-2.38" width=".07" height="2.38" fill="#516870"/><rect x="-.56" y="-2.35" width="1.1" height="2.2" fill="#99c7cf" opacity=".3"/></g> :
           <image href={`/street-section-art/${b.fixture==='aspen'?'aspen-young':b.fixture==='grass'?'blue-grama':'bearberry'}.webp`} x={b.fixture==='aspen'?-1:-f.width/2} y={-f.height} width={b.fixture==='aspen'?2:f.width} height={f.height} preserveAspectRatio="none"/>}
        </g>}
      </g>;
    })}
    {offset > rightOfWay + .005 && rightOfWay > 0 && <g>
      <rect x={rightOfWay} y={-frame.top} width={offset-rightOfWay} height={frame.height} fill="#be123c" opacity=".10"/>
      <path d={`M${rightOfWay},${-frame.top} V.7`} stroke="#9f1239" strokeDasharray=".15 .10" strokeWidth=".045"/>
    </g>}
  </svg>;
}
