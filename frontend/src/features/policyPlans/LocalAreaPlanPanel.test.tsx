import { installPolicyMapFetch } from './policyMapFetch.test-support';
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteZone } from '@/types';
import { LocalAreaPlanPanel } from './LocalAreaPlanPanel';
import { PolicyDetailsCard } from './PolicyDetailsCard';
import { useLocalAreaPolicy } from './useLocalAreaPolicy';
import { LOCAL_AREA_PLANS, loadLocalAreaPlan, localAreaPlan } from './localAreaPlans';
import type { PolicySnapshot } from './rileyPolicy';

installPolicyMapFetch();

vi.mock('./localAreaPlans', async original => ({ ...await original<object>(), loadLocalAreaPlan: vi.fn() }));
const site = (x: number, y: number) => ({ id:'site', zone_type:'site_boundary', is_active_boundary:true, properties:{}, coordinates:[[x-.001,y-.001],[x+.001,y-.001],[x+.001,y+.001],[x-.001,y+.001]] }) as SiteZone;
const riley = site(-114.10,51.056);
const chinook = site(-114.0813912,51.0087248);
function App({ zones = [riley], project = 'one', area }: { zones?: SiteZone[]; project?: string; area?: number[][] }) {
  const state = useLocalAreaPolicy(project, zones, area);
  return <><LocalAreaPlanPanel state={state} /><PolicyDetailsCard selected={state.selected} onClose={state.clearSelection} />
    <output data-testid="geometry">{state.data?.districts[0]?.id ?? 'none'}</output></>;
}
function setup() {
  const client = new QueryClient({ defaultOptions:{ queries:{ retry:false } } });
  return (props: Parameters<typeof App>[0] = {}) => <QueryClientProvider client={client}><App {...props} /></QueryClientProvider>;
}
beforeEach(async () => {
  localStorage.clear(); vi.clearAllMocks();
  const actual = await vi.importActual<typeof import('./localAreaPlans')>('./localAreaPlans');
  vi.mocked(loadLocalAreaPlan).mockImplementation(actual.loadLocalAreaPlan);
});

describe('local area plan workflow', () => {
  it('shows the enacted Riley policy alongside the original map and links it from Neighbourhood Local', async () => {
    render(setup()());
    fireEvent.click(screen.getByText('Limited Scale amendment · 16 November 2026'));
    expect(screen.getByText(/Bylaw 40P2026/)).toBeVisible();
    expect(screen.getByText(/has a rear lane/)).toBeVisible();
    expect(screen.getByText(/at least 25 m/)).toBeVisible();
    expect(screen.getByText(/Council prioritized mature trees/)).toBeVisible();
    expect(screen.getByText(/Map snapshot.*April 2025 consolidation/)).toBeVisible();
    fireEvent.click(screen.getByRole('switch'));
    fireEvent.click(await screen.findByRole('button', { name: 'About Neighbourhood Local' }));
    expect(screen.getByRole('link', { name: 'Read the 16 November 2026 Limited Scale amendment' })).toBeVisible();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'heritage' } });
    expect(screen.queryByText('Limited Scale amendment · 16 November 2026')).not.toBeInTheDocument();
  });
  it('browses, clips and explains each Beltline concept map with its own source', async () => {
    render(setup()({zones:[site(-114.08,51.04)]}));
    fireEvent.click(screen.getByRole('switch'));
    await screen.findByText('Land Use Concept legend');
    expect(screen.getByRole('switch')).toHaveAccessibleName('Show Beltline Part 1 policy map');
    expect(screen.getByText(/Beltline Part 1.*Land Use Concept/)).toBeInTheDocument();
    expect(screen.getByText(/Warehouse District, Heritage Commercial/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'About Primarily Residential'}));
    expect(screen.getByRole('region',{name:'Primarily Residential'})).toHaveTextContent('density, heritage, character-area');
    fireEvent.click(screen.getByLabelText('Only show inside my site'));
    await waitFor(()=>expect(screen.getByTestId('geometry')).toHaveTextContent('-site-'));
    fireEvent.change(screen.getByRole('combobox'),{target:{value:'beltline-part-2'}});
    expect(screen.queryByRole('region',{name:'Primarily Residential'})).not.toBeInTheDocument();
    await screen.findByText('This plan has no coverage inside your site. Turn off site clipping to explore the full map.');
    fireEvent.click(screen.getByLabelText('Only show inside my site'));
    await screen.findByRole('button',{name:'About Potential Open Space'});
    fireEvent.click(screen.getByRole('button',{name:'About Potential Open Space'}));
    const plan=localAreaPlan('beltline-part-2')!;
    expect(screen.getByRole('region',{name:'Potential Open Space'})).toHaveTextContent('must not be read as confirmation');
    expect(screen.getByRole('link',{name:/Read Map 4 legend.*page 18/})).toHaveAttribute('href',`${plan.source}#page=20`);
    expect(screen.getByText(/Proposed 2026 amendments are not included/)).toBeInTheDocument();
    expect(screen.getByRole('link',{name:/Approved Beltline Part 2 plan.*Map 4/})).toHaveAttribute('href',`${plan.source}#page=20`);
  });
  it('automatically matches the map area before any boundary exists', async () => {
    const view = setup(); const { rerender } = render(view({ zones: [], area: riley.coordinates }));
    expect(screen.getByRole('switch')).toHaveAccessibleName('Show Riley policy map');
    fireEvent.click(screen.getByRole('switch'));
    await screen.findByText('Urban form legend');
    rerender(view({ zones: [], area: chinook.coordinates }));
    await waitFor(() => expect(screen.getByTestId('geometry')).toHaveTextContent('chinook-'));
    expect(screen.getByRole('switch')).toHaveAccessibleName('Show Chinook policy map');
  });
  it('offers the Rivers District vision as a manual choice with its own maps and source pages', async () => {
    const view = setup();
    const props = { zones: [site(-114.051187, 51.042788)] };
    const { unmount } = render(view(props));
    const picker = screen.getByRole('combobox', { name: 'Local area plan' });
    expect(screen.getByRole('switch')).toHaveAccessibleName('Show Beltline Part 2 policy map');
    expect(screen.getByRole('option', { name: 'Rivers District Master Plan' })).toBeInTheDocument();
    fireEvent.change(picker, { target: { value: 'rivers-district' } });
    expect(screen.getByText(/Council-approved non-statutory vision/)).toBeVisible();
    expect(fetch).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('switch', { name: 'Show Rivers District map' }));
    fireEvent.click(await screen.findByRole('button', { name: 'About Neighbourhood Centre' }));
    expect(screen.getByRole('region', { name: 'Neighbourhood Centre' })).toHaveTextContent('CMLC design vision');
    expect(screen.getByRole('link', { name: /CMLC source.*Character Areas.*114/ })).toHaveAttribute('href', expect.stringContaining('#page=114'));

    const maps = screen.getByRole('combobox', { name: 'Rivers District map' });
    fireEvent.change(maps, { target: { value: 'public-realm' } });
    expect(screen.queryByRole('region', { name: 'Neighbourhood Centre' })).not.toBeInTheDocument();
    await screen.findByText('Public Realm Plan legend');
    expect(screen.getByRole('link', { name: /CMLC source.*Public Realm Plan.*147/ })).toHaveAttribute('href', expect.stringContaining('#page=147'));

    fireEvent.change(maps, { target: { value: 'bicycle-framework' } });
    await screen.findByRole('button', { name: 'About Proposed cycle track' });
    expect(screen.getByRole('link', { name: /CMLC source.*Bicycle Framework.*97/ })).toHaveAttribute('href', expect.stringContaining('#page=97'));
    expect(fetch).toHaveBeenCalledTimes(3);
    unmount();
    render(view(props));
    expect(screen.getByRole('combobox', { name: 'Local area plan' })).toHaveValue('rivers-district');
    expect(screen.getByRole('combobox', { name: 'Rivers District map' })).toHaveValue('bicycle-framework');
    fireEvent.change(screen.getByRole('combobox', { name: 'Local area plan' }), { target: { value: 'auto' } });
    expect(screen.queryByRole('combobox', { name: 'Rivers District map' })).not.toBeInTheDocument();
    expect(screen.getByRole('switch')).toHaveAccessibleName('Show Beltline Part 2 policy map');
  });
  it('browses a full selected plan without a boundary even with saved site clipping', async () => {
    localStorage.setItem('cityprompt:policy-map:v1:one', JSON.stringify({ enabled:true, clipToSite:true, planId:'riley', opacity:0.7 }));
    render(setup()({ zones: [] }));
    await screen.findByText('Urban form legend');
    expect(screen.getByTestId('geometry')).not.toHaveTextContent('none');
    expect(screen.queryByLabelText('Only show inside my site')).not.toBeInTheDocument();
    expect(screen.queryByText(/does not overlap your current site/)).not.toBeInTheDocument();
  });
  it('retries the real map request after a connection failure without reloading the project', async () => {
    vi.mocked(fetch).mockRejectedValueOnce(new TypeError('Failed to fetch'));
    render(setup()());
    fireEvent.change(screen.getByRole('combobox'), { target:{ value:'west-elbow' } });
    fireEvent.click(screen.getByRole('switch'));
    await screen.findByRole('alert');
    expect(screen.getByTestId('geometry')).toHaveTextContent('none');
    fireEvent.click(screen.getByRole('button', { name:'Retry policy map' }));
    await waitFor(() => expect(screen.getByTestId('geometry')).toHaveTextContent('west-elbow-'));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
  it('loads only the enabled selection and opens each plan’s own explanations and PDF pages', async () => {
    render(setup()());
    expect(loadLocalAreaPlan).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('switch'));
    await screen.findByText('Urban form legend');
    for (const plan of LOCAL_AREA_PLANS.filter(plan=>!plan.mapLabel)) {
      fireEvent.change(screen.getByRole('combobox'), { target:{ value:plan.id } });
      await waitFor(() => expect(screen.getByTestId('geometry')).toHaveTextContent(`${plan.id}-urban-form`));
      fireEvent.click(screen.getByRole('button', { name:'About Neighbourhood Flex' }));
      const card = screen.getByRole('region', { name:'Neighbourhood Flex' });
      expect(card).toHaveFocus();
      const definition = plan.designations.find(d => d.name === 'Neighbourhood Flex')!;
      expect(screen.getByRole('link', { name:/^Read section/ })).toHaveAttribute('href', `${plan.source}#page=${definition.pdfPage}`);
      expect(card).toHaveTextContent(`approved ${plan.name} plan`);
      fireEvent.keyDown(card, { key:'Escape' });
    }
    expect(loadLocalAreaPlan).toHaveBeenCalledTimes(8);
  });
  it('follows a moved site automatically, clears old selections and prevents stale geometry on deletion', async () => {
    const view = setup(); const { rerender } = render(view());
    fireEvent.click(screen.getByRole('switch')); await screen.findByText('Urban form legend');
    fireEvent.click(screen.getByRole('button', { name:'About Neighbourhood Flex' }));
    rerender(view({ zones:[chinook] }));
    expect(screen.queryByRole('region', { name:'Neighbourhood Flex' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByTestId('geometry')).toHaveTextContent('chinook-'));
    rerender(view({ zones:[] }));
    expect(screen.getByTestId('geometry')).toHaveTextContent('none');
    expect(screen.getByText(/Choose a local area plan below/)).toBeInTheDocument();
    rerender(view({ project:'two' }));
    expect(screen.getByRole('switch')).not.toBeChecked();
  });
  it('does not let a late download paint or relabel a newly selected plan', async () => {
    let finish!: (data: PolicySnapshot) => void;
    vi.mocked(loadLocalAreaPlan).mockImplementationOnce(() => new Promise(resolve => { finish=resolve; }));
    render(setup()()); fireEvent.click(screen.getByRole('switch'));
    fireEvent.change(screen.getByRole('combobox'), { target:{ value:'chinook' } });
    await waitFor(() => expect(screen.getByTestId('geometry')).toHaveTextContent('chinook-'));
    const actual = await vi.importActual<typeof import('./localAreaPlans')>('./localAreaPlans');
    finish(await actual.loadLocalAreaPlan('riley'));
    await waitFor(() => expect(screen.getByRole('switch')).toHaveAccessibleName('Show Chinook policy map'));
    expect(screen.getByTestId('geometry')).toHaveTextContent('chinook-');
  });
  it('explains manual browsing outside a site, clips to nothing, and persists the selected plan and opacity', async () => {
    const view = setup(); const { unmount } = render(view());
    fireEvent.change(screen.getByRole('combobox'), { target:{ value:'heritage' } });
    expect(loadLocalAreaPlan).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('switch'));
    await screen.findByText(/Browsing Heritage/);
    fireEvent.click(screen.getByRole('button', { name:'About Natural Areas' }));
    fireEvent.change(screen.getByRole('slider'), { target:{ value:'0' } });
    expect(screen.queryByRole('region', { name:'Natural Areas' })).not.toBeInTheDocument();
    fireEvent.change(screen.getByRole('slider'), { target:{ value:'45' } });
    fireEvent.click(screen.getByLabelText('Only show inside my site'));
    expect(screen.getByText(/This plan has no coverage inside your site/)).toBeInTheDocument();
    expect(screen.getByTestId('geometry')).toHaveTextContent('none');
    unmount(); render(view());
    expect(screen.getByRole('combobox')).toHaveValue('heritage');
    expect(screen.getByRole('slider')).toHaveValue('45');
    expect(screen.getByLabelText('Only show inside my site')).toBeChecked();
    expect(localAreaPlan('heritage')).toBeDefined();
  });
});
