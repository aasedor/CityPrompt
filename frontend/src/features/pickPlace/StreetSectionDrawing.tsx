import { sectionParts, type Part, type SectionBand } from './customStreetSection';

// The image box is measured in metres. Bottom alignment keeps feet and wheels
// on the section datum, even when an illustration has a wider aspect ratio.
const figures: Record<Part, { asset: string; width: number; height: number }> = {
  boulevard: { asset: 'elm', width: 5.9, height: 5.1 },
  sidewalk: { asset: 'pedestrian', width: .60, height: 1.72 },
  cycle_track: { asset: 'cyclist', width: .64, height: 1.72 },
  // Toyota Canada Corolla body dimensions; image widths include illustrated mirrors.
  travel_lane: { asset: 'sedan', width: 1.94, height: 1.49 },
  parking: { asset: 'hatchback', width: 1.93, height: 1.49 },
  // New Flyer XD40: 2.60 m body, 3.20 m over rooftop A/C.
  // 293 body pixels and 295 roof-to-tyre pixels in the 360 × 305 source crop.
  transit_lane: { asset: 'bus', width: 2.60 * 360 / 293, height: 3.20 * 305 / 295 },
  median: { asset: 'planting', width: 1.6, height: .84 },
  setback: { asset: 'planting', width: .52, height: .30 },
  buffer: { asset: 'bollard', width: .23, height: .92 },
  multi_use_pathway: { asset: 'wheelchair', width: .73, height: 1.35 },
};

export function StreetSectionDrawing({ bands, span, active, rightOfWay }: { bands: SectionBand[]; span: number; active: number; rightOfWay: number }) {
  let offset = 0;
  const layout = bands.map((band, index) => {
    const start = offset;
    offset += band.width;
    return { ...band, index, start };
  });
  // Canopies may overhang adjacent pavements. Draw them behind street users.
  const illustrated = [...layout].sort((a,b) => Number(b.type === 'boulevard') - Number(a.type === 'boulevard'));
  return <svg aria-hidden="true" viewBox={`0 -5.4 ${span} 6.1`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
    {layout.map(({type, width, index, start}) => <g key={index} transform={`translate(${start} 0)`}>
      <rect width={width} height=".7" fill={sectionParts[type].color}/>
      <path d={`M0,0 H${width}`} stroke="#415454" strokeWidth=".065"/>
      {index === active && <rect y=".53" width={width} height=".17" fill="#bbed65"/>}
    </g>)}
    {illustrated.map(({type, width, index, start}) => {
      const figure = figures[type];
      return <image data-section-figure={type} key={index} href={`/street-section-art/${figure.asset}.webp`}
        x={start + (width - figure.width) / 2} y={-figure.height + (type === 'transit_lane' || type === 'travel_lane' || type === 'parking' ? .025 : 0)} width={figure.width}
        height={figure.height} preserveAspectRatio="none"/>;
    })}
    {offset > rightOfWay + .005 && rightOfWay > 0 && <g>
      <rect x={rightOfWay} y="-5.4" width={offset-rightOfWay} height="6.1" fill="#be123c" opacity=".10"/>
      <path d={`M${rightOfWay},-5.4 V.7`} stroke="#9f1239" strokeDasharray=".15 .10" strokeWidth=".045"/>
    </g>}
  </svg>;
}
