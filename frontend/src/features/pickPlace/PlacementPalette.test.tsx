import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '@/store';
import { api } from '@/services/api';
import { PlacementPalette } from './PlacementPalette';
import * as catalogue from './canonicalCatalogue';
import { PARKADE_BUILDING_ASSETS } from './assetRegistry';

describe('student asset browsing', () => {
  it('expands the catalogue window without losing the search or placing an object', () => {
    const onPick = vi.fn();
    render(<PlacementPalette selected={null} onPick={onPick} onPickCanonical={vi.fn()}
      onCancel={vi.fn()} status="ready" message="" onRetry={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Buildings' }));
    fireEvent.change(screen.getByLabelText('Search objects or district code'), { target: { value: 'parkade' } });
    fireEvent.click(screen.getByRole('button', { name: 'Expand catalogue window' }));
    expect(screen.getByRole('button', { name: 'Restore catalogue window' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByLabelText('Search objects or district code')).toHaveValue('parkade');
    expect(screen.getAllByRole('article')).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: 'Restore catalogue window' }));
    expect(screen.getByRole('button', { name: 'Expand catalogue window' })).toHaveAttribute('aria-expanded', 'false');
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
  it('opens the same five native building parkades from Buildings and the Streets shortcut', () => {
    const onPick=vi.fn(), onPickStreet=vi.fn(), onDrawParkingLot=vi.fn();
    render(<PlacementPalette selected={null} onPick={onPick} onPickCanonical={vi.fn()}
      onPickStreet={onPickStreet} onDrawParkingLot={onDrawParkingLot}
      onCancel={vi.fn()} status="ready" message="" onRetry={vi.fn()} />);
    fireEvent.click(screen.getByRole('button',{name:'Buildings'}));
    fireEvent.click(screen.getByRole('button',{name:'Browse Parking Structures'}));
    expect(screen.getAllByRole('article')).toHaveLength(5);
    for (const asset of PARKADE_BUILDING_ASSETS) {
      expect(screen.getByRole('button',{name:new RegExp(`${asset.label}.*Choose & place`)})).toBeInTheDocument();
    }
    fireEvent.change(screen.getByLabelText('Search objects or district code'),{target:{value:'old search'}});
    fireEvent.click(screen.getAllByRole('button',{name:'Streets'})[1]);
    expect(screen.getByRole('button',{name:/Parking lots.*Draw parking lot/})).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button',{name:'Browse parking structures'}));
    expect(screen.getAllByRole('button',{name:'Buildings'})[1]).toHaveAttribute('aria-pressed','true');
    expect(screen.getByLabelText('Search objects or district code')).toHaveValue('');
    expect(screen.getAllByRole('article')).toHaveLength(5);
    const asset=PARKADE_BUILDING_ASSETS[0];
    fireEvent.click(screen.getByRole('button',{name:new RegExp(`${asset.label}.*Choose & place`)}));
    expect(onPick).toHaveBeenCalledWith(asset.id);
    expect(onPickStreet).not.toHaveBeenCalled();
    expect(onDrawParkingLot).not.toHaveBeenCalled();
  });
  it('opens the parking drawing tool from Streets without selecting a road asset', () => {
    const onDrawParkingLot=vi.fn(), onPickStreet=vi.fn(), onBrowseChange=vi.fn();
    render(<PlacementPalette selected={null} onPick={vi.fn()} onPickCanonical={vi.fn()}
      onPickStreet={onPickStreet} onDrawParkingLot={onDrawParkingLot} onBrowseChange={onBrowseChange}
      onCancel={vi.fn()} status="ready" message="" onRetry={vi.fn()} />);
    fireEvent.click(screen.getByRole('button',{name:'Buildings'}));
    expect(screen.queryByRole('button',{name:/Parking lots.*Draw parking lot/})).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button',{name:'Streets'})[1]);
    fireEvent.click(screen.getByRole('button',{name:/Parking lots.*Draw parking lot/}));
    expect(onDrawParkingLot).toHaveBeenCalledOnce();
    expect(onPickStreet).not.toHaveBeenCalled();
    expect(onBrowseChange).toHaveBeenLastCalledWith(false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
  it('offers an explicit refresh when saved detailed models were unavailable', () => {
    const onRetry=vi.fn();
    render(<PlacementPalette onPickCanonical={vi.fn()} selected={null} onPick={vi.fn()} onCancel={vi.fn()}
      status="ready" message="1 building is shown as design massing" canRefreshDetail onRetry={onRetry} />);
    fireEvent.click(screen.getByRole('button',{name:'Refresh detailed models'}));
    expect(onRetry).toHaveBeenCalledOnce();
  });
  it('filters towers and transit independently, and resets categories on a section change', () => {
    const onPick=vi.fn();
    render(<PlacementPalette onPickCanonical={vi.fn()} selected={null} onPick={onPick} onPickStreet={vi.fn()} onCancel={vi.fn()} status="ready" message="" onRetry={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', {name:'Buildings'}));
    fireEvent.click(screen.getByRole('button', { name: /^Browse all / }));
    expect(screen.getByRole('option',{name:'Single Detached & Semi-detached Dwellings'})).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Object category'),{target:{value:'towers'}});
    expect(screen.getByRole('button',{name:/Vancouver balcony and podium tower.*Choose & place/i})).toBeInTheDocument();
    expect(screen.queryByRole('button',{name:/Blue glass office tower.*Choose & place/i})).not.toBeInTheDocument();
    expect(screen.queryByRole('button',{name:/Side-by-side duplex.*Choose & place/i})).not.toBeInTheDocument();
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.click(screen.getAllByRole('button',{name:'Streets'})[1]);
    fireEvent.click(screen.getByRole('button', { name: /^Browse all / }));
    expect(screen.getByLabelText('Object category')).toHaveValue('');
    fireEvent.change(screen.getByLabelText('Object category'),{target:{value:'transit'}});
    expect(screen.getByRole('button',{name:/Garden Tram Avenue.*Choose & draw route/})).toBeInTheDocument();
    expect(screen.queryByRole('button',{name:/London Cobbled Mews.*Choose & draw route/})).not.toBeInTheDocument();
  });
  it('shows the current exact catalogue counts and pages the building and park choices', () => {
    render(<PlacementPalette onPickCanonical={vi.fn()} selected={null} onPick={vi.fn()} onPickStreet={vi.fn()} onCancel={vi.fn()} status="ready" message="" onRetry={vi.fn()} />);
    const count = (domain: string) => catalogue.CLASSROOM_CHOICES.filter(choice => choice.domain === domain).length;
    fireEvent.click(screen.getByRole('button', { name: 'Buildings' }));
    fireEvent.click(screen.getByRole('button', { name: /^Browse all / }));
    expect(screen.getByLabelText('Catalogue collection')).toHaveValue('starter');
    expect(screen.getByText(new RegExp(`${catalogue.CLASSROOM_CHOICES.length} exact choices: ${count('building')} buildings, ${count('park_plaza')} parks, ${count('street_pathway')} streets`))).toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(12);
    fireEvent.click(screen.getByText('Show more choices', { selector: 'button' }));
    expect(screen.getAllByRole('article')).toHaveLength(24);
    fireEvent.click(screen.getByText('Show more choices', { selector: 'button' }));
    while (screen.queryByText('Show more choices', { selector: 'button' })) {
      fireEvent.click(screen.getByText('Show more choices', { selector: 'button' }));
    }
    expect(screen.getAllByRole('article')).toHaveLength(count('building'));
    fireEvent.click(screen.getAllByRole('button', { name: 'Parks' })[1]);
    fireEvent.click(screen.getByRole('button', { name: /^Browse all / }));
    expect(screen.getAllByRole('article')).toHaveLength(12);
    while (screen.queryByText('Show more choices', { selector: 'button' })) {
      fireEvent.click(screen.getByText('Show more choices', { selector: 'button' }));
    }
    expect(screen.getAllByRole('article')).toHaveLength(count('park_plaza'));
    for (const choice of catalogue.CLASSROOM_CHOICES) {
      expect(choice.option.variants?.map(variant => variant.id).sort()).toEqual(choice.placements.map(asset => asset.model.variantId).sort());
      if (!choice.groupedVariants) expect(choice.placements).toHaveLength(1);
    }
  });
  it('shows the active native street width and marks only the selected street card', () => {
    const onPickStreet = vi.fn();
    render(<PlacementPalette onPickCanonical={vi.fn()} selected={null} onPick={vi.fn()} onPickStreet={onPickStreet}
      activeStreetVariant="student_green_alley_v1" onCancel={vi.fn()} status="ready" message="" onRetry={vi.fn()} />);
    expect(screen.getByText('Ruelle Verte Community Alley · 11 m wide')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Streets' }));
    fireEvent.click(screen.getByRole('button', { name: /^Browse all / }));
    expect(screen.getAllByRole('article')).toHaveLength(12);
    fireEvent.click(screen.getByRole('button', { name: 'Show more choices' }));
    expect(screen.getByRole('button', { name: /Ruelle Verte Community Alley.*Choose & draw route/ })).toHaveAttribute('aria-pressed','true');
    expect(screen.getByRole('button', { name: /Playful School Street.*Choose & draw route/ })).toHaveAttribute('aria-pressed','false');
    fireEvent.click(screen.getByRole('button', { name: /Playful School Street.*Choose & draw route/ }));
    expect(onPickStreet).toHaveBeenCalledWith(expect.objectContaining({sectionWidth:18}));
  });
  it('filters without placing, clears empty results and dispatches street selection separately', () => {
    const onPick = vi.fn(), onPickStreet = vi.fn();
    render(<PlacementPalette onPickCanonical={vi.fn()} selected={null} onPick={onPick} onPickStreet={onPickStreet} onCancel={vi.fn()} status="ready" message="" onRetry={vi.fn()} />);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Buildings' }));
    fireEvent.click(screen.getByRole('button', { name: /^Browse all / }));
    fireEvent.change(screen.getByLabelText('Search objects or district code'), { target: { value: 'Side-by-side duplex' } });
    expect(screen.getByRole('button', { name: /Side-by-side duplex.*Choose & place/i })).toBeInTheDocument();
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Search objects or district code'), { target: { value: 'unavailable' } });
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Streets' })[1]);
    fireEvent.click(screen.getByRole('button', { name: /^Browse all / }));
    fireEvent.change(screen.getByLabelText('Search objects or district code'), { target: { value: 'Ruelle Verte' } });
    fireEvent.click(screen.getByRole('button', { name: /Ruelle Verte Community Alley.*Choose & draw route/ }));
    expect(onPickStreet).toHaveBeenCalledWith(expect.objectContaining({id:'student_green_alley_v1'}));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(onPick).not.toHaveBeenCalled();
  });
  it('bounds a growing catalogue and resets the page when filtering', () => {
    const home = catalogue.CANONICAL_CHOICES.find(choice => choice.option.id === 'calgary_modern_infill_house')!;
    const spy = vi.spyOn(catalogue, 'filterCanonicalChoices').mockReturnValue(Array.from({ length: 30 }, (_, i) => ({ ...home, id: `home-${i}`, option: {...home.option, label: `House ${i}`} })));
    try {
      render(<PlacementPalette onPickCanonical={vi.fn()} selected={null} onPick={vi.fn()} onCancel={vi.fn()} status="ready" message="" onRetry={vi.fn()} />);
      fireEvent.click(screen.getByRole('button', { name: 'Buildings' }));
      fireEvent.click(screen.getByRole('button', { name: /^Browse all / }));
      expect(screen.getAllByRole('article')).toHaveLength(12);
      fireEvent.click(screen.getByRole('button', { name: 'Show more choices' }));
      expect(screen.getAllByRole('article')).toHaveLength(24);
      fireEvent.change(screen.getByLabelText('Search objects or district code'), { target: { value: 'home' } });
      expect(screen.getAllByRole('article')).toHaveLength(12);
    } finally { spy.mockRestore(); }
  });
  it('closes with Escape and restores launcher focus without placing', () => {
    const onPick = vi.fn(), onBrowseChange = vi.fn();
    render(<PlacementPalette onPickCanonical={vi.fn()} selected={null} onPick={onPick} onCancel={vi.fn()} status="ready" message="" onRetry={vi.fn()} onBrowseChange={onBrowseChange} />);
    const launcher = screen.getByRole('button', { name: 'Parks' });
    launcher.focus(); fireEvent.click(launcher);
    expect(onBrowseChange).toHaveBeenLastCalledWith(true);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(launcher).toHaveFocus();
    expect(onBrowseChange).toHaveBeenLastCalledWith(false);
    expect(onPick).not.toHaveBeenCalled();
  });
  it('preserves object selection and cancellation after filtering', () => {
    const onPick = vi.fn(), onCancel = vi.fn();
    render(<PlacementPalette onPickCanonical={vi.fn()} selected="clay_side_by_side_duplex" onPick={onPick} onCancel={onCancel} status="ready" message="" onRetry={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Buildings' }));
    fireEvent.click(screen.getByRole('button', { name: /^Browse all / }));
    fireEvent.change(screen.getByLabelText('Search objects or district code'), { target: { value: 'Side-by-side duplex' } });
    fireEvent.click(screen.getByRole('button', { name: /Side-by-side duplex.*Choose & place/i }));
    expect(onPick).toHaveBeenCalledWith('clay_side_by_side_duplex');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Cancel placement/ }));
    expect(onCancel).toHaveBeenCalledOnce();
  });
});

describe('administrator building pilot', () => {
  it('opens the generator directly, tracks browsing and restores Design focus on close', async () => {
    const original = useAuthStore.getState().user;
    const onBrowseChange = vi.fn();
    const history = vi.spyOn(api, 'get').mockResolvedValue({ data: { jobs: [], modes: { standard: 380 } } });
    vi.stubEnv('VITE_ASTRA_BUILDING_GENERATOR', '1');
    vi.stubEnv('VITE_DESIGN_CREATOR', '0');
    useAuthStore.setState({ user: { ...original, id: 'tester', role: 'admin' } as NonNullable<typeof original> });
    try {
      render(<PlacementPalette projectId="owned" selected={null} onPick={vi.fn()} onPickCanonical={vi.fn()}
        onBrowseChange={onBrowseChange} onPickGenerated={vi.fn()} onCancel={vi.fn()} status="ready" message="" onRetry={vi.fn()} />);
      const button = screen.getByRole('button', { name: 'Generate Building' });
      button.focus();
      fireEvent.click(button);
      expect(await screen.findByRole('button', { name: /up to 380/ }, { timeout: 4000 })).toBeVisible();
      expect(history).toHaveBeenCalledWith('/api/v1/architecture/owned/jobs');
      expect(onBrowseChange).toHaveBeenLastCalledWith(true);
      fireEvent.keyDown(document, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).toBeNull();
      expect(onBrowseChange).toHaveBeenLastCalledWith(false);
      expect(button).toHaveFocus();
    } finally {
      history.mockRestore();
      useAuthStore.setState({ user: original });
      vi.unstubAllEnvs();
    }
  });
  it.each([
    ['editor', '1', false],
    ['admin', '0', false],
    ['admin', '1', true],
    ['cofounder', '1', true],
  ] as const)('checks the role and switch for %s with %s', (role, flag, visible) => {
    const original = useAuthStore.getState().user;
    vi.stubEnv('VITE_ASTRA_BUILDING_GENERATOR', flag);
    vi.stubEnv('VITE_DESIGN_CREATOR', '1');
    useAuthStore.setState({ user: { ...original, id: 'tester', role } as NonNullable<typeof original> });
    try {
      render(<PlacementPalette projectId="project" selected={null} onPick={vi.fn()} onPickCanonical={vi.fn()}
        onPickGenerated={vi.fn()} onPickPark={vi.fn()} onCancel={vi.fn()} status="ready" message="" onRetry={vi.fn()} />);
      expect(Boolean(screen.queryByRole('button', { name: 'Generate Building' }))).toBe(visible);
      expect(screen.queryByRole('button', { name: 'Create building' })).toBeNull();
      expect(screen.getByRole('button', { name: 'Create park' })).toBeEnabled();
      expect(screen.getByRole('button', { name: 'Import building' })).toBeEnabled();
      fireEvent.click(screen.getByRole('button', { name: 'Buildings' }));
      const catalogue = within(screen.getByRole('dialog'));
      expect(catalogue.queryByRole('button', { name: /^(Create|Generate) building$/i })).toBeNull();
    } finally {
      useAuthStore.setState({ user: original });
      vi.unstubAllEnvs();
    }
  });
});
