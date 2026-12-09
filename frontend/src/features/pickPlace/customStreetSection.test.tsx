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
import { customStreetProperties, readCustomSection, type CustomSection } from './customStreetSection';

describe('project-authored cross-sections', () => {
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
