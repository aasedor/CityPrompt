import { streetWidthAdvice } from './streetWidthAdvice';
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { resolvePilotStreetSectionProfile } from '@/components/viewer/globe/streetSectionProfiles';
import type { SiteZone } from '@/types';
import { streetDrawingGeometry } from './streetDrawingGeometry';
import { streetDesignUpdate } from './canonicalStreetPlacement';
import { isFixedSectionStreet, streetSectionWidth } from './streetPlacement';
import { PlacementPalette } from './PlacementPalette';
import { CustomSectionEditor } from './CustomSectionEditor';
import { sectionDetails, streetFurnishing } from './sectionDetailCatalogue';
import { customStreetProperties, readCustomSection, type CustomSection } from './customStreetSection';

describe('project-authored cross-sections', () => {
  it('filters the street picker while retaining older projects and their details', () => {
    const ids = [...sectionDetails.values()].filter(streetFurnishing).map(a => a.id);
    expect(ids).toEqual(expect.arrayContaining(['detail-bus-shelter', 'detail-prairie-white-spruce', 'timber-bench', 'detail-street-bollard']));
    expect(sectionDetails.has('detail-batting-cage')).toBe(true);
    for (const id of ['detail-batting-cage', 'detail-yyc-city-bus', 'people-pilot-commuter']) expect(ids).not.toContain(id);
  });

  it('keeps the band when deleting its illustration, detail or fixture and protects text entry', () => {
    const initial: CustomSection = {
      version: 1, name: 'Station', rightOfWay: 8,
      bands: [{type:'transit_lane',width:4},{type:'sidewalk',width:4,fixture:'bench',details:[{id:'detail-bus-shelter',position:.2}]}],
    };
    const onApply = vi.fn();
    render(<CustomSectionEditor initial={initial} onClose={vi.fn()} onApply={onApply} />);
    const bus = screen.getByRole('button', {name:/Swap Bus in Transit lane/i});
    fireEvent.click(bus);
    expect(bus.style.outline).toBe('none');
    expect(bus.querySelector('[data-pick-ring]')).toHaveAttribute('vector-effect','non-scaling-stroke');
    fireEvent.keyDown(screen.getByLabelText('Street name'),{key:'Delete'});
    expect(bus).toBeInTheDocument();
    fireEvent.keyDown(bus,{key:'Delete'});
    expect(bus).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Undo'}));
    fireEvent.click(screen.getByRole('button',{name:/Swap Bus in Transit lane/i}));
    fireEvent.click(screen.getByRole('button',{name:'Delete'}));
    const bench = screen.getByRole('button',{name:/Swap Bench in Sidewalk/});
    fireEvent.click(bench);
    fireEvent.keyDown(bench,{key:'Delete'});
    fireEvent.click(screen.getByRole('button',{name:/Swap Neighbourhood bus shelter/}));
    fireEvent.click(screen.getByRole('button',{name:'Delete'}));
    fireEvent.click(screen.getByRole('button',{name:'Draw this street'}));
    const saved=onApply.mock.calls[0][0];
    expect(saved.bands).toHaveLength(2);
    expect(saved.bands[0]).toMatchObject({type:'transit_lane',width:4,hideFigure:true});
    expect(saved.bands[1].fixture).toBeUndefined();
    expect(saved.bands[1].details).toEqual([]);
  });
  it('builds a balanced section from the Streets menu and flips its component order', async () => {
    const draw = vi.fn();
    render(<PlacementPalette onCustomStreet={draw} selected={null} onPick={vi.fn()} onPickStreet={vi.fn()}
      onPickCanonical={vi.fn()} onCancel={vi.fn()} status="idle" message="" onRetry={vi.fn()}/>);
    fireEvent.click(screen.getByRole('button', {name:'Streets'}));
    fireEvent.click(screen.getByRole('button', {name:'Custom cross-section'}));
    fireEvent.change(await screen.findByLabelText('Start from a street'), {target:{value:'blank'}});
    fireEvent.change(screen.getByLabelText('Right-of-way (m)'), {target:{value:'5'}});
    fireEvent.click(screen.getByRole('button', {name:'+ Sidewalk'}));
    expect(screen.getByRole('button', {name:'Draw this street'})).toBeDisabled();
    fireEvent.click(screen.getByRole('button', {name:'+ Travel lane'}));
    fireEvent.click(screen.getByRole('button', {name:'Widen by 0.25 metres'}));
    expect(screen.getByText('0.25 m over width')).toBeVisible();
    fireEvent.click(screen.getByRole('button', {name:'Undo'}));
    expect(screen.getByText('Right-of-way filled')).toBeVisible();
    fireEvent.click(screen.getByRole('button', {name:'Flip section'}));
    fireEvent.click(screen.getByRole('button', {name:'Draw this street'}));
    expect(draw.mock.calls[0][0].bands).toEqual([{type:'travel_lane',width:3},{type:'sidewalk',width:2}]);
  });

  it('retains metric bands and the curved route through a saved-zone edit', () => {
    const section: CustomSection = {version:1, name:'Studio collector', rightOfWay:20, bands:[
      {type:'sidewalk',width:4}, {type:'parking',width:2.5}, {type:'travel_lane',width:3.5},
      {type:'travel_lane',width:3.5}, {type:'cycle_track',width:2}, {type:'boulevard',width:2.5}, {type:'sidewalk',width:2},
    ]};
    const controls = [[-114.1,51],[-114.098,51],[-114.096,51.001]];
    const geometry = streetDrawingGeometry(controls,customStreetProperties(section),[],{skipSnapping:true});
    const zone: SiteZone = JSON.parse(JSON.stringify({id:'street',zone_type:'road',...geometry}));
    expect(zone.properties?.plan_route_controls).toEqual(controls);
    expect(isFixedSectionStreet(zone)).toBe(true);
    expect(streetSectionWidth(zone)).toBe(20);
    const edited = {...section,bands:section.bands.map(b => ({...b,width:
      b.type === 'parking' ? 2 : b.type === 'cycle_track' ? 2.5 : b.width}))};
    const update = streetDesignUpdate(zone,{properties:customStreetProperties(edited),sectionWidth:20});
    expect(update.properties.plan_centerline).toEqual(zone.properties?.plan_centerline);
    expect(readCustomSection(update.properties)).toEqual(edited);
    const profile = resolvePilotStreetSectionProfile(update);
    expect(profile?.bands.map(b => b.widthM)).toEqual([4,2,3.5,3.5,2.5,2.5,2]);
    expect(profile?.rowM).toBe(20);
    expect(readCustomSection({...update.properties,width:16})).toBeUndefined();
  });
});

describe('Streetmix metric width feedback', () => {
  it.each([
    [2.39, 'Narrow'], [2.4, undefined], [3.6, undefined], [3.61, 'Wide'],
  ])('checks a %s m travel lane', (width, label) => {
    expect(streetWidthAdvice({type:'travel_lane', width:Number(width)})?.label).toBe(label);
  });

  it('applies minimum-only rules and leaves unreferenced elements open', () => {
    expect(streetWidthAdvice({type:'cycle_track',width:1.49})?.label).toBe('Narrow');
    expect(streetWidthAdvice({type:'cycle_track',width:4})).toBeUndefined();
    expect(streetWidthAdvice({type:'boulevard',width:6})).toBeUndefined();
  });
});
