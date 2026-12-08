import { expect, it } from 'vitest';
import { bandsAt, buildBlock } from './sectionBlockMesh';
import { clearWidth, validDesign, type CustomSection } from './customStreetSection';

const street: CustomSection = {
  version: 1,
  name: 'Collector',
  rightOfWay: 6,
  bands: [
    { type: 'travel_lane', width: 3 },
    { type: 'sidewalk', width: 3 },
  ],
  stations: [
    {
      at: 50,
      bands: [
        { type: 'travel_lane', width: 2.5 },
        { type: 'sidewalk', width: 3.5, raised: true },
      ],
    },
  ],
};

it('tapers by metric route distance to the saved station', () => {
  expect(validDesign(street)).toBe(true);
  expect(bandsAt(street, 25).map((b) => b.width)).toEqual([2.75, 3.25]);
  expect(bandsAt(street, 70)[1].raised).toBe(true);
  const mesh = buildBlock(street, [
    { x: 0, y: 0 },
    { x: 0, y: 10 },
    { x: 10, y: 10 },
  ]);
  expect(mesh.group.children.length).toBeGreaterThan(1);
  mesh.dispose();
});
it('measures the widest continuous clear strip beside an offset fixture', () => {
  expect(clearWidth({ type: 'sidewalk', width: 3, fixture: 'shelter', fixtureOffset: 0.75 })).toBe(1.5);
  expect(clearWidth({ type: 'sidewalk', width: 3, fixture: 'shelter', fixtureOffset: 0 })).toBe(0.75);
});

it('uses the same spruce base when swapped or added, independently of its canopy',()=>{
  const id='detail-prairie-white-spruce';
  const added=clearWidth({type:'sidewalk',width:3,details:[{id,position:.5}]});
  expect(added).toBeCloseTo(1.327,2);
  expect(clearWidth({type:'boulevard',width:3,figureId:id})).toBe(added);
});

it('places one shelter through copied stations and repeats at physical metre intervals',()=>{
  for(const [spacing,distances] of [[0,[25]],[10,[5,15,25,35,45]]] as const){
    const bands:CustomSection['bands']=[{type:'sidewalk',width:4,details:[{id:'detail-bus-shelter',position:.7,placement:{key:'stop',spacing}}]}];
    const section:CustomSection={version:1,name:'Test stop',rightOfWay:4,bands,stations:[{at:40,bands:structuredClone(bands)}]};
    const block=buildBlock(section,[{x:0,y:0},{x:50,y:0}]);
    expect(block.group.children.filter(o=>o.name==='furnishing-stop').map(o=>o.position.x)).toEqual(distances);
    block.dispose();
  }
});
