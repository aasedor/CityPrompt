import { useId } from 'react';
import { sectionParts, type Part, type SectionBand } from './customStreetSection';

// Coordinates are metres. Each symbol sits on the pavement at y = 0.
function StreetFigure({ type }: { type: Part }) {
  const dark = '#263b42';
  switch (type) {
    case 'travel_lane':
    case 'parking':
      return <g>
        <rect x="-.78" y="-.32" width=".33" height=".32" rx=".06" fill={dark}/><rect x=".45" y="-.32" width=".33" height=".32" rx=".06" fill={dark}/>
        <path d="M-.87,-.28 L-.87,-.72 Q-.85,-.93 -.66,-1 L-.46,-1.42 Q0,-1.51 .46,-1.42 L.66,-1 Q.85,-.93 .87,-.72 L.87,-.28Z" fill={type === 'parking' ? '#ba6e4d' : '#357683'}/>
        <path d="M-.56,-1.01 L-.39,-1.34 Q0,-1.40 .39,-1.34 L.56,-1.01Z" fill="#d9ebed"/>
        <path d="M-.75,-.77 l.3,.05 M.75,-.77 l-.3,.05" stroke="#fff0bf" strokeWidth=".09"/><rect x="-.29" y="-.49" width=".58" height=".08" fill={dark}/>
      </g>;
    case 'transit_lane':
      return <g><rect x="-1" y="-.4" width=".35" height=".4" fill={dark}/><rect x=".65" y="-.4" width=".35" height=".4" fill={dark}/>
        <rect x="-1.16" y="-3.08" width="2.32" height="2.85" rx=".24" fill="#ce8049"/><rect x="-.98" y="-2.52" width="1.96" height="1.39" rx=".12" fill="#344e58"/>
        <path d="M0,-2.5 v1.35" stroke="#a9c1c2" strokeWidth=".05"/><rect x="-.68" y="-2.91" width="1.36" height=".24" rx=".05" fill={dark}/><path d="M-.96,-.63 h.28 M.68,-.63 h.28" stroke="#fff1bc" strokeWidth=".1"/></g>;
    case 'boulevard':
      return <g><path d="M0,0 v-2.9" stroke="#745743" strokeWidth=".24"/><path d="M0,-1.85 l-.62,-.7 M0,-2.3 l.57,-.73" stroke="#745743" strokeWidth=".12"/>
        <ellipse cy="-3.48" rx="1.02" ry="1.42" fill="#41775e"/><ellipse cx="-.43" cy="-3.24" rx=".64" ry=".87" fill="#699467"/></g>;
    case 'median':
      return <g fill="#61845a"><ellipse cy="-.23" rx=".7" ry=".24"/><ellipse cx=".19" cy="-.42" rx=".37" ry=".32"/></g>;
    case 'cycle_track':
      return <g fill="none" stroke={dark} strokeWidth=".055" strokeLinecap="round"><circle cx="-.48" cy="-.34" r=".31"/><circle cx=".48" cy="-.34" r=".31"/>
        <path d="M-.48,-.34 l.24,-.52 .26,.52 h-.5 l.79,-.40 .17,.40 M.31,-.74 l-.10,-.25 h.21"/>
        <circle cx=".02" cy="-1.43" r=".14" fill="#a96f51" stroke="none"/><path d="M-.03,-1.27 l-.22,.38 .31,.34 -.07,.31 M-.08,-1.16 l.25,.22 .2,-.04" stroke="#3c7581" strokeWidth=".13"/></g>;
    case 'multi_use_pathway':
    case 'sidewalk':
      return <g><circle cy="-1.53" r=".16" fill="#96664d"/><path d="M0,-1.29 l-.02,.58" stroke="#b96547" strokeWidth=".29" strokeLinecap="round"/>
        <path d="M-.03,-.72 l-.17,.68 M-.01,-.73 l.23,.67" stroke={dark} strokeWidth=".115" strokeLinecap="round"/><path d="M.03,-1.24 l.16,.34 .14,.10" fill="none" stroke="#96664d" strokeWidth=".08" strokeLinecap="round"/></g>;
    case 'buffer':
      return <g><rect x="-.08" y="-.81" width=".16" height=".81" rx=".04" fill="#bf7545"/><rect x="-.08" y="-.65" width=".16" height=".12" fill="white"/></g>;
    case 'setback':
      return <path d="M-.10,0 l-.05,-.16 .11,.10 .05,-.21 .03,.17 .09,-.11 -.03,.21" fill="#68845b"/>;
  }
}

export function StreetSectionDrawing({ bands, span, active }: { bands: SectionBand[]; span: number; active: number }) {
  const id = useId();
  let offset = 0;
  return <svg aria-hidden="true" viewBox={`0 -5.4 ${span} 6.1`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
    {bands.map(({type, width}, index) => {
      const start = offset;
      offset += width;
      return <g key={index} transform={`translate(${start} 0)`}>
        <clipPath id={id + index}><rect y="-5.4" width={width} height="6.1"/></clipPath>
        <rect y="0" width={width} height=".7" fill={sectionParts[type].color}/>
        <path d={`M0,0 H${width}`} stroke="#415454" strokeWidth=".065"/>
        <g clipPath={`url(#${id + index})`}><g transform={`translate(${width / 2} 0)`}><StreetFigure type={type}/></g></g>
        {index === active && <rect y=".53" width={width} height=".17" fill="#bbed65"/>}
      </g>;
    })}
  </svg>;
}
