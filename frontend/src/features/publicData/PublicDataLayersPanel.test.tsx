import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SiteZone } from '@/types';
import { usePublicDataLayers } from './usePublicDataLayers';
import { PublicDataLayersPanel } from './PublicDataLayersPanel';
import { resolveReferenceSelection, type ReferenceSelection } from '../referenceLayers/referenceInspection';
import { ReferenceFeatureDetails } from '../referenceLayers/ReferenceFeatureDetails';

afterEach(() => vi.unstubAllGlobals());
const zones = [{ id: 'boundary', zone_type: 'site_boundary', coordinates: [[-114.08, 51.04], [-114.079, 51.04], [-114.079, 51.041]] }] as SiteZone[];
function renderPanel(site = zones) {
  function Subject() {
    const state = usePublicDataLayers('project', site);
    const [selection, select] = useState<ReferenceSelection | null>(null);
    const selected = resolveReferenceSelection(selection, state.layers);
    return <><PublicDataLayersPanel state={state} onInspectCommunity={select} />
      {selected && <ReferenceFeatureDetails {...selected} onClose={() => select(null)} />}</>;
  }
  render(<QueryClientProvider client={new QueryClient()}><Subject /></QueryClientProvider>);
  fireEvent.click(screen.getByText('Optional public data'));
}

describe('public data tick boxes', () => {
  it('opens just the chosen community and its whole-area Census figures from the accessible list', async () => {
    const outline = { type: 'Polygon', coordinates: [[[-114.09,51.03],[-114.07,51.03],[-114.07,51.05],[-114.09,51.05],[-114.09,51.03]]] };
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([
      { the_geom: outline, community_code: 'A', community_name: 'First community', total_pop_household: '1000', pop_age_0_to_14: '200', pop_age_15_to_64: '600', pop_age_65_to_84: '180', pop_age_85_and_over: '20' },
      { the_geom: outline, community_code: 'B', community_name: 'Second community', total_pop_household: '2200' },
    ]))));
    renderPanel();
    fireEvent.click(screen.getByRole('checkbox', { name: /Community profiles/ }));
    const names = await screen.findByRole('region', { name: 'Communities near your site' });
    expect(screen.queryByText('1,000')).not.toBeInTheDocument();
    fireEvent.click(within(names).getByRole('button', { name: 'First community' }));
    const first = screen.getByRole('region', { name: 'First community' });
    expect(first).toHaveFocus();
    expect(within(first).getByText('1,000')).toBeVisible();
    expect(within(first).getByText('20%')).toBeVisible();
    expect(within(first).getByText(/people\/km²/)).toBeVisible();
    expect(within(first).getByRole('link', { name: 'City Census source data' })).toHaveAttribute('href', 'https://data.calgary.ca/d/f9wk-wej9');
    fireEvent.click(within(names).getByRole('button', { name: 'Second community' }));
    const second = screen.getByRole('region', { name: 'Second community' });
    expect(screen.queryByRole('region', {name:'First community'})).not.toBeInTheDocument();
    expect(within(second).getByText('2,200')).toBeVisible();
    expect(within(second).getAllByText('Not published')).toHaveLength(4);
    fireEvent.keyDown(second, { key: 'Escape' });
    expect(screen.queryByRole('region', {name:'Second community'})).not.toBeInTheDocument();
  });
  it('uses accessible checkboxes and shows status, limitations, empty results and removal', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('[]')));
    renderPanel();
    const schools = screen.getByRole('checkbox', { name: 'Schools' });
    expect(schools).not.toBeChecked();
    expect(fetch).not.toHaveBeenCalled();
    fireEvent.click(schools);
    expect(schools).toBeChecked();
    await waitFor(() => expect(screen.getByText(/No displayable records/)).toBeInTheDocument());
    expect(screen.getByText(/enrolment capacity/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Schools source' })).toHaveAttribute('href', 'https://data.calgary.ca/d/fd9t-tdn2');
    fireEvent.click(schools);
    expect(screen.queryByText(/No displayable records/)).not.toBeInTheDocument();
  });

  it('offers source cards independently of map coverage and makes no external request', () => {
    vi.stubGlobal('fetch', vi.fn());
    renderPanel([]);
    expect(screen.getByRole('checkbox', { name: 'Schools' })).toBeDisabled();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Rental market context (CMHC)' }));
    expect(screen.getByRole('link', { name: 'Open CMHC rental tables' })).toHaveAttribute('href', expect.stringContaining('cmhc-schl.gc.ca'));
    expect(screen.getByText(/area-level statistics/)).toBeInTheDocument();
    expect(fetch).not.toHaveBeenCalled();
  });
});
