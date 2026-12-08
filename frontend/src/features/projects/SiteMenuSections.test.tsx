import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SiteZone } from '@/types';
import { usePublicDataLayers } from '@/features/publicData/usePublicDataLayers';
import {
  CITY_DATASET_IDS, CITY_REFERENCE_IDS, DEMOGRAPHIC_DATASET_IDS, DEMOGRAPHIC_REFERENCE_IDS, PublicDataLayersPanel,
} from '@/features/publicData/PublicDataLayersPanel';
import { PUBLIC_DATASETS, PUBLIC_REFERENCES } from '@/features/publicData/publicDatasets';
import { SITE_MENU_SECTIONS, SiteMenuSections } from './SiteMenuSections';

afterEach(() => vi.unstubAllGlobals());
const zones = [{ id: 'boundary', zone_type: 'site_boundary', coordinates: [[-114.08, 51.04], [-114.079, 51.04], [-114.079, 51.041]] }] as SiteZone[];

describe('Site menu order', () => {
  it('shows Site Context, Land Use and Policy in that order with only Site Context open', () => {
    const { container } = render(<SiteMenuSections sections={{
      'site-context': [<p key="a">Street names</p>, <p key="b">Calgary Transit</p>],
      'land-use': [<p key="c">Land use map</p>],
      policy: [<p key="d">Local area plans</p>],
    }} />);
    const sections = [...container.querySelectorAll('details[data-site-section]')];
    expect(sections.map(section => section.getAttribute('aria-label'))).toEqual(['Site Context', 'Land Use', 'Policy']);
    expect(sections.map(section => (section as HTMLDetailsElement).open)).toEqual([true, false, false]);
    expect(within(sections[0] as HTMLElement).getAllByText(/Street names|Calgary Transit/).map(node => node.textContent))
      .toEqual(['Street names', 'Calgary Transit']);
    expect(SITE_MENU_SECTIONS.map(section => section.title)).toEqual(['Site Context', 'Land Use', 'Policy']);
  });

  it('places every public dataset and reference card in exactly one Site Context group', () => {
    const grouped = [...DEMOGRAPHIC_DATASET_IDS, ...CITY_DATASET_IDS];
    expect([...grouped].sort()).toEqual(PUBLIC_DATASETS.map(dataset => dataset.id).sort());
    expect(new Set(grouped).size).toBe(grouped.length);
    expect([...DEMOGRAPHIC_REFERENCE_IDS, ...CITY_REFERENCE_IDS].sort()).toEqual(PUBLIC_REFERENCES.map(reference => reference.id).sort());
  });

  it('shows City Data in the agreed order and shares the map-layer cap with Demographic Data', () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('[]')));
    function Subject() {
      const state = usePublicDataLayers('project', zones);
      return <>
        <PublicDataLayersPanel state={state} title="Demographic Data" datasetIds={DEMOGRAPHIC_DATASET_IDS} referenceIds={DEMOGRAPHIC_REFERENCE_IDS} />
        <PublicDataLayersPanel state={state} title="City Data" datasetIds={CITY_DATASET_IDS} referenceIds={CITY_REFERENCE_IDS} />
      </>;
    }
    render(<QueryClientProvider client={new QueryClient()}><Subject /></QueryClientProvider>);
    fireEvent.click(screen.getByText('Demographic Data'));
    fireEvent.click(screen.getByText('City Data'));
    const city = screen.getByText('City Data').closest('details') as HTMLElement;
    const names = within(city).getAllByRole('checkbox').map(box => box.closest('label')?.textContent);
    expect(names.slice(0, 4)).toEqual(['Building permits', 'Development permits', 'Property assessment history', 'Historic resources']);
    expect(within(city).queryByRole('checkbox', { name: /Community profiles/ })).not.toBeInTheDocument();
    const demographics = screen.getByText('Demographic Data').closest('details') as HTMLElement;
    fireEvent.click(within(demographics).getByRole('checkbox', { name: /Community profiles/ }));
    for (const name of ['Building permits', 'Development permits', 'Schools']) fireEvent.click(within(city).getByRole('checkbox', { name }));
    expect(within(city).getByRole('checkbox', { name: 'Public trees' })).toBeDisabled();
  });
  it('reports when a closed section is opened, so Policy can start loading maps early', () => {
    const policy = vi.fn();
    const { container } = render(<SiteMenuSections onOpen={{ policy }} sections={{ 'site-context': [<p key="a">A</p>], 'land-use': [<p key="b">B</p>], policy: [<p key="c">C</p>] }} />);
    const details = container.querySelector('details[data-site-section="policy"]') as HTMLDetailsElement;
    details.open = true;
    fireEvent(details, new Event('toggle'));
    expect(policy).toHaveBeenCalledOnce();
  });
});

