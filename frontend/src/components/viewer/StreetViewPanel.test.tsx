import '@testing-library/jest-dom/vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SiteZone } from '@/types';

const mocks = vi.hoisted(() => ({ direct: vi.fn(), classic: vi.fn(), save: vi.fn(), imageModels: vi.fn(), references: vi.fn(), claims: vi.fn() }));
vi.mock('@/store', () => ({ useViewerStore: () => ({ streetViewPegman: { position: [-114, 51], angle: 0 }, setStreetViewAngle: vi.fn(), setStreetViewPosition: vi.fn(), setStreetViewActive: vi.fn() }) }));
vi.mock('./useStreetViewRender', () => ({ useStreetViewRender: () => ({ generateStreetView: mocks.classic }) }));
vi.mock('./globe/useDirect3DRender', async (importOriginal) => ({ ...await importOriginal<typeof import('./globe/useDirect3DRender')>(), useDirect3DRender: () => ({ renderDirect3D: mocks.direct }) }));
vi.mock('./globe/direct3dArchetypeReferences', () => ({ collectDirect3DArchetypeReferences: mocks.references }));
vi.mock('@/features/community3d/community3d', () => ({ getCommunity3DCaptureClaims: mocks.claims }));
vi.mock('./globe/residualLandscape', () => ({ getCurrentResidualLandscapeClaim: () => null }));
vi.mock('@/utils/renderPersistence', () => ({ getRenderImageKey: (r: {imageUrl: string}) => r.imageUrl, saveRenderedImage: mocks.save }));
vi.mock('@/services/api', () => ({ rendersApi: { imageModels: mocks.imageModels }, resolveApiFileUrl: (u: string) => u, getApiErrorMessage: () => 'failed' }));
vi.mock('./RenderEditModal', () => ({ RenderEditModal: () => null }));
vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }) }));

import { StreetViewPanel } from './StreetViewPanel';

const surface = (parking = false): SiteZone => ({
  id: 'surface', zone_type: 'development_area', project_id: 'project-1',
  coordinates: [[-114.08,51.04],[-114.079,51.04],[-114.079,51.041],[-114.08,51.041]],
  color: '#303336', sort_order: 0, created_at: '', updated_at: '',
  properties: parking ? {ground_surface_material:'asphalt',parking_layout_version:1,parking_row_direction:'auto'}
    : {ground_surface_material:'black_pavers'},
});

function openMoreOptions() {
  const summary = screen.getByText('More options', { selector: 'summary' });
  if (!summary.closest('details')?.open) fireEvent.click(summary);
}

describe('student street render', () => {
  it('keeps the image cost, one-line prompt, and render action on the main street panel', async () => {
    render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={vi.fn()} />);
    const extra = screen.getByText('More options', { selector: 'summary' });
    expect(extra.closest('details')).not.toHaveAttribute('open');
    expect(screen.getByRole('textbox', { name: /Custom prompt/ })).toHaveAttribute('rows', '1');
    expect(screen.getByRole('button', { name: 'Render' })).toHaveAccessibleDescription(/1 AI image.*credits/i);
    const model = await screen.findByRole('combobox', {name: 'Render model'});
    expect(model).toBeVisible();
    expect(model.closest('details')).toBeNull();
    expect(screen.getByText('Accurate', {selector:'legend'})).toBeVisible();
    expect(mocks.direct).not.toHaveBeenCalled();
    expect(mocks.classic).not.toHaveBeenCalled();
  });
  it('explains when generation is unavailable and leaves the 3D preview available', async () => {
    mocks.imageModels.mockResolvedValue({default_model:'gpt-image-2', models:[{id:'gpt-image-2', available:false}]});
    render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={vi.fn()} />);
    expect(await screen.findByText(/Image rendering is unavailable for this session/)).toBeVisible();
    expect(screen.getByRole('button',{name:'Render'})).toBeDisabled();
    expect(screen.getByRole('button',{name:'Preview 3D view'})).toBeEnabled();
    expect(mocks.direct).not.toHaveBeenCalled();
  });
  it('can include an opted-in Google Street View reference in one Direct 3D street render', async () => {
    mocks.imageModels.mockResolvedValue({
      default_model: 'gpt-image-2',
      models: [{ id: 'gpt-image-2', available: true }],
      street_view_context_available: true,
    });
    mocks.direct.mockResolvedValue({
      outcome: 'accepted',
      sourceImageUrl: '/clean-source.png',
      warnings: [],
      render: { imageUrl: '/street-view-finish.png', prompt: 'finish', providerLabel: 'GPT Image' },
      diagnostics: { street_view_context: { pano_date: '2026-07', offset_m: 5.2 } },
    });
    const capture = vi.fn().mockResolvedValue({ kind: 'model3d', direct3d: {} });
    render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={capture} />);

    openMoreOptions();
    const context = await screen.findByRole('checkbox', { name: 'Use Google Street View context' });
    expect(context).not.toBeChecked();
    fireEvent.click(context);
    fireEvent.change(screen.getByRole('textbox', { name: /Custom prompt/ }), { target: { value: 'Soft morning light' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Add People' }));
    fireEvent.click(screen.getByRole('button', { name: 'Render' }));

    await waitFor(() => expect(mocks.direct).toHaveBeenCalledOnce());
    expect(capture).toHaveBeenCalledWith({ allowEmptyProposal: true });
    expect(mocks.direct.mock.calls[0][1]).toMatchObject({
      model: 'gpt-image-2',
      viewMode: 'street',
      streetViewContext: { latitude: 51, longitude: -114, heading: 0 },
      customPrompt: 'Soft morning light',
      addPeople: true,
      addVehicles: false,
    });
    expect(mocks.classic).not.toHaveBeenCalled();
    expect(await screen.findByText('Google Street View photo · 2026-07')).toBeInTheDocument();
    openMoreOptions();
    fireEvent.click(screen.getByAltText('Original 3D view render'));
    expect(screen.queryByText('Google Street View photo · 2026-07')).not.toBeInTheDocument();
  });

  it('returns to the ordinary street render after clearing Google Street View context', async () => {
    mocks.imageModels.mockResolvedValue({
      default_model: 'gpt-image-2',
      models: [{ id: 'gpt-image-2', available: true }],
      street_view_context_available: true,
    });
    const capture = vi.fn().mockResolvedValue({ kind: 'model3d', direct3d: {} });
    render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={capture} />);

    openMoreOptions();
    const context = await screen.findByRole('checkbox', { name: 'Use Google Street View context' });
    fireEvent.click(context);
    expect(context).toBeChecked();
    fireEvent.click(context);
    expect(context).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Render' }));

    await waitFor(() => expect(mocks.direct).toHaveBeenCalledOnce());
    expect(capture).toHaveBeenCalledWith({ allowEmptyProposal: false });
    const options = mocks.direct.mock.calls[0][1];
    expect(options.viewMode).toBe('street');
    expect(options).not.toHaveProperty('streetViewContext');
    expect(options.customPrompt).toContain('Keep all buildings, facilities, paths and streets in their captured positions.');
  });

  it.each([
    [false, 'd0b0d2c05786a8fe8d4284b35862a1c888dec5fd144d8254cbaf003d66869cff'],
    [true, '2a608fc376cb58d3a79ce75cb192867f01d62e1ca66edd7a25fb93d9526a4cf5'],
  ] as const)('includes unchanged authored surfaces in the street capture (parking=%s)', async (parking, hash) => {
    const capture=vi.fn().mockResolvedValue({kind:'model3d',direct3d:{}});
    render(<StreetViewPanel siteZones={[surface(parking)]} projectId="project-1" globeCapture={capture}/>);
    fireEvent.click(screen.getByRole('button',{name:'Render'}));
    await waitFor(()=>expect(mocks.direct).toHaveBeenCalledOnce());
    expect(mocks.direct.mock.calls[0][1].authoredSurfaceClaims).toEqual([{zone_id:'surface',source_hash:hash}]);
    expect(capture).toHaveBeenCalledOnce();
  });

  it('renders an authored-surface-only scene without requiring archetype compilation', async () => {
    mocks.claims.mockReturnValue([]);
    render(<StreetViewPanel siteZones={[surface()]} projectId="project-1"
      globeCapture={vi.fn().mockResolvedValue({kind:'model3d',direct3d:{}})}/>);
    expect(screen.getByRole('button',{name:'Render'})).toBeEnabled();
    fireEvent.click(screen.getByRole('button',{name:'Render'}));
    await waitFor(()=>expect(mocks.direct).toHaveBeenCalledOnce());
    expect(mocks.direct.mock.calls[0][1]).toMatchObject({community3DClaims:[],authoredSurfaceClaims:[{zone_id:'surface'}]});
  });

  it('does not send a Direct street attempt to a classic provider if its capture becomes unavailable', () => {
    const capture=vi.fn();
    const {rerender}=render(<StreetViewPanel siteZones={[surface()]} projectId="project-1" globeCapture={capture}/>);
    rerender(<StreetViewPanel siteZones={[surface()]} projectId="project-1"/>);
    fireEvent.click(screen.getByRole('button',{name:'Render'}));
    expect(mocks.classic).not.toHaveBeenCalled();
    expect(mocks.direct).not.toHaveBeenCalled();
  });

  it.each(['material','geometry','parking direction'] as const)('stops before an image request when %s changes during capture', async change => {
    const zone=surface(change==='parking direction');
    let finishCapture=()=>{};
    const capture=vi.fn().mockImplementation(()=>new Promise(resolve=>{
      finishCapture=()=>resolve({kind:'model3d',direct3d:{}});
    }));
    const {rerender}=render(<StreetViewPanel siteZones={[zone]} projectId="project-1" globeCapture={capture}/>);
    fireEvent.click(screen.getByRole('button',{name:'Render'}));
    await waitFor(()=>expect(capture).toHaveBeenCalledOnce());
    const changed={...zone,properties:{...zone.properties},coordinates:zone.coordinates.map(point=>[...point])};
    if(change==='material') changed.properties.ground_surface_material='red_brick';
    else if(change==='geometry') changed.coordinates[1][0]+=.0001;
    else changed.properties.parking_row_direction='across';
    rerender(<StreetViewPanel siteZones={[changed]} projectId="project-1" globeCapture={capture}/>);
    await act(async()=>finishCapture());
    await waitFor(()=>expect(screen.getByRole('button',{name:'Render'})).toBeEnabled());
    expect(mocks.direct).not.toHaveBeenCalled();
    expect(mocks.classic).not.toHaveBeenCalled();
  });

  it('keeps the clean source and review warnings alongside a processed finish and its AI original', async () => {
    const saved = { id: 'aligned', image_url: '/aligned.png', prompt: 'finish' };
    mocks.direct.mockResolvedValue({
      outcome: 'review_required', sourceImageUrl: '/clean-source.png',
      warnings: ['Compare roof outlines against the source.'],
      render: { imageUrl: '/aligned.png', prompt: 'finish', providerLabel: 'Aligned finish', savedRender: saved },
      providerOriginalRender: { id: 'raw', image_url: '/raw.png', prompt: 'finish' },
    });
    render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={vi.fn().mockResolvedValue({ kind: 'model3d', direct3d: {} })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Render' }));
    expect(await screen.findByAltText('Original 3D view render')).toHaveAttribute('src', '/clean-source.png');
    openMoreOptions();
    expect(screen.getByText('Compare roof outlines against the source.')).toBeVisible();
    expect(screen.getByAltText('AI render render')).toHaveAttribute('src', '/raw.png');
  });
  it('downloads a large street image as a connected Blob link instead of a data URL', async () => {
    const png = 'data:image/png;base64,' + btoa('x'.repeat(2_100_000));
    mocks.direct.mockResolvedValue({ outcome: 'accepted', render: { imageUrl: png, prompt: 'finish' } });
    const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:street-render');
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      expect(this.isConnected).toBe(true);
      expect(this.href).toBe('blob:street-render');
      expect(this.download).toMatch(/streetview-.*\.png$/);
    });
    try {
      render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={vi.fn().mockResolvedValue({ kind: 'model3d', direct3d: {} })} />);
      fireEvent.click(screen.getByRole('button', { name: 'Render' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Download PNG' }));
      await waitFor(() => expect(create).toHaveBeenCalledOnce());
      expect(create.mock.calls[0][0]).toMatchObject({ type: 'image/png', size: 2_100_000 });
      expect(click).toHaveBeenCalledOnce();
    } finally {
      create.mockRestore(); click.mockRestore();
    }
  });
  it.each(['gpt-image-2.5-sunburst','gemini-nano-banana-2.1'] as const)('uses the captured image and selected %s engine once when geometry passes are unavailable', async model => {
    mocks.imageModels.mockResolvedValue({
      default_model: 'gpt-image-2.5-sunburst',
      models: [...new Set(['gpt-image-2.5-sunburst', model])].map(id => ({ id, available: true })),
    });
    mocks.classic.mockResolvedValue({ imageUrl: '/street-result.png', prompt: 'image-guided' });
    mocks.save.mockResolvedValue(null);
    const capture = vi.fn().mockResolvedValue({ kind: 'model3d', imageBase64: 'actual-scene-pixels', aspectRatio: '16:9' });
    render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={capture} />);
    openMoreOptions();
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Render model' })).toHaveValue('gpt-image-2.5-sunburst'));
    fireEvent.change(screen.getByRole('combobox',{name:'Render model'}),{target:{value:model}});
    fireEvent.click(screen.getByRole('checkbox', { name: 'Add People' }));
    fireEvent.click(screen.getByRole('button', { name: 'Render' }));
    await waitFor(() => expect(mocks.classic).toHaveBeenCalledTimes(1));
    expect(mocks.classic.mock.calls[0][3]).toMatchObject({ model, overrideGuideImage: 'actual-scene-pixels', guideKind: 'model3d', includePeople: true });
    expect(mocks.direct).not.toHaveBeenCalled();
    expect(capture).toHaveBeenCalledOnce();
  });
  it('does not call a provider when the street camera captured no image', async () => {
    render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={vi.fn().mockResolvedValue(null)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Render' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Render' })).toBeEnabled());
    expect(mocks.direct).not.toHaveBeenCalled();
    expect(mocks.classic).not.toHaveBeenCalled();
  });
  const pairAccess = {
    default_model: 'gpt-image-2.5-flare',
    models: [
      { id: 'gpt-image-2.5-flare', available: true },
      { id: 'gpt-image-2.5-sunburst', available: true },
      { id: 'gpt-image-2', available: true },
    ],
  };
  afterEach(()=>{cleanup();vi.unstubAllGlobals();});
  beforeEach(async () => {
    const cryptoModule='node:crypto';
    const {webcrypto}=await import(cryptoModule);
    vi.stubGlobal('crypto',webcrypto);
    // Each case starts a fresh project preference; comparison tests persist
    // their engine choice just like the real student workflow.
    sessionStorage.removeItem('cityprompt:render-draft:project-1');
    mocks.imageModels.mockResolvedValue({ default_model: 'gpt-image-2', models: [{ id: 'gpt-image-2', available: true }] });
    vi.clearAllMocks();
    mocks.claims.mockReturnValue([{ zone_id: 'zone-1' }]);
    mocks.references.mockResolvedValue([]);
    mocks.direct.mockResolvedValue({
      outcome: 'review_required',
      render: { imageUrl: 'data:image/png;base64,source', prompt: 'finish', model: 'gpt-image-2', providerLabel: 'Original 3D view', savedRender: { id: 'source-1' } },
      providerOriginalRender: { id: 'attempt-1', image_url: '/attempt.png', prompt: 'finish' },
    });
  });

  it('defaults a globe scene to one Direct render and exposes both saved results without a duplicate save', async () => {
    const saved = vi.fn();
    render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={vi.fn().mockResolvedValue({ kind: 'model3d', direct3d: {} })} onRenderSaved={saved} />);
    openMoreOptions();
    expect(screen.getByRole('button', { name: '✓ Direct 3D · 1 image' })).toBeVisible();
    expect(screen.queryByRole('checkbox', { name: 'Use Google Street View context' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Render' }));
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(2));
    expect(mocks.direct).toHaveBeenCalledTimes(1);
    expect(mocks.references).not.toHaveBeenCalled();
    expect(mocks.classic).not.toHaveBeenCalled();
    expect(mocks.direct.mock.calls[0][1].customPrompt).toContain('Do not add people. Do not add vehicles.');
    expect(mocks.direct.mock.calls[0][1].customPrompt).not.toContain('Scale people');
    expect(screen.getByAltText('AI render render')).toBeInTheDocument();
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('browses saved examples without capture and sends the explicitly applied style to the renderer', async () => {
    const capture = vi.fn().mockResolvedValue({ kind: 'model3d', direct3d: {} });
    render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={capture} />);
    fireEvent.click(screen.getByRole('button', { name: 'Compare styles & examples' }));
    await screen.findByRole('dialog', { name: 'Render style guide' });
    fireEvent.change(screen.getByRole('combobox', { name: 'Explore a style' }), {target: {value: 'watercolour'}});
    expect(capture).not.toHaveBeenCalled();
    expect(mocks.direct).not.toHaveBeenCalled();
    expect(mocks.classic).not.toHaveBeenCalled();
    expect(mocks.save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Use this style · Watercolour' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Render' }));
    await waitFor(() => expect(mocks.direct).toHaveBeenCalledTimes(1));
    expect(mocks.direct.mock.calls[0][1].style).toBe('watercolour');
  });

  it.each([
    ['Movie Still', 'movie-still'],
    ['After Rain', 'after-rain'],
    ['Autumn', 'autumn'],
  ])('sends the selected %s style to Direct 3D', async (label, id) => {
    const capture = vi.fn().mockResolvedValue({ kind: 'model3d', direct3d: {} });
    render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={capture} />);
    fireEvent.click(screen.getByRole('button', { name: label }));
    fireEvent.click(screen.getByRole('button', { name: 'Render' }));
    await waitFor(() => expect(mocks.direct).toHaveBeenCalledTimes(1));
    expect(mocks.direct.mock.calls[0][1].style).toBe(id);
  });

  it.each([
    ['Movie Still', 'fine film grain'],
    ['After Rain', 'damp paving'],
    ['Autumn', 'existing deciduous'],
  ])('passes %s as a photographic style to Classic street rendering', async (label, detail) => {
    mocks.classic.mockResolvedValue({ imageUrl: 'data:image/png;base64,street', prompt: 'street' });
    render(<StreetViewPanel siteZones={[]} projectId="project-1" />);
    fireEvent.click(screen.getByRole('button', { name: label }));
    fireEvent.click(screen.getByRole('button', { name: 'Render' }));
    await waitFor(() => expect(mocks.classic).toHaveBeenCalledOnce());
    const options = mocks.classic.mock.calls[0][3];
    expect(options.model).toBe('gpt-image-2');
    expect(options.styleModifier).toMatch(/^PHOTO STYLE:/);
    expect(options.styleModifier).toContain(detail);
  });

  it('forwards explicitly selected street activity to the Direct request', async () => {
    render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={vi.fn().mockResolvedValue({ kind: 'model3d', direct3d: {} })} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Add People' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Add Vehicles' }));
    fireEvent.click(screen.getByRole('button', { name: 'Render' }));
    await waitFor(() => expect(mocks.direct).toHaveBeenCalledTimes(1));
    expect(mocks.direct.mock.calls[0][1].customPrompt).toContain('Include a few pedestrians on existing walking surfaces. Include a few vehicles on existing carriageways only.');
    expect(mocks.direct.mock.calls[0][1].customPrompt).toContain('Scale people using nearby doors and storeys');
    expect(mocks.direct.mock.calls[0][1].customPrompt).toContain('Respect occlusion');
    expect(mocks.direct.mock.calls[0][1].customPrompt).toContain('feet visible when the captured framing allows');
  });

  it('sends the visible custom prompt with a Direct 3D street render', async () => {
    render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={vi.fn().mockResolvedValue({ kind: 'model3d', direct3d: {} })} />);
    fireEvent.change(screen.getByRole('textbox', { name: /custom prompt/i }), { target: { value: 'Soft morning light on the planted courtyard.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Render' }));
    await waitFor(() => expect(mocks.direct).toHaveBeenCalledTimes(1));
    expect(mocks.direct.mock.calls[0][1].customPrompt).toContain('Soft morning light on the planted courtyard.');
    expect(mocks.direct.mock.calls[0][1].customPrompt).toContain('Keep all buildings, facilities, paths and streets in their captured positions.');
  });

  it('sends the custom prompt to the available classic street engines', async () => {
    const models = ['gpt-image-2', 'gpt-image-2.6-flare', 'gpt-image-2.5-sunburst'];
    mocks.imageModels.mockResolvedValue({
      default_model: 'gpt-image-2.6-flare', models: models.map(id => ({ id, available: true })),
    });
    mocks.classic.mockResolvedValue({ imageUrl: 'data:image/png;base64,street', prompt: 'street' });
    await act(async () => {
      render(<StreetViewPanel siteZones={[]} projectId="project-1" />);
    });
    fireEvent.change(screen.getByRole('textbox', { name: /custom prompt/i }), { target: { value: 'Rainy evening with warm shop windows.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Render' }));
    await waitFor(() => expect(mocks.classic).toHaveBeenCalledTimes(3));
    expect(mocks.classic.mock.calls.map(([, , , options]) => options.model)).toEqual(models);
    expect(mocks.classic.mock.calls.every(([, , , options]) => options.customPrompt === 'Rainy evening with warm shop windows.')).toBe(true);
  });

  it('shows the AI illustration first and keeps the source comparison without saving it twice', async () => {
    const original = { id: 'attempt-1', image_url: '/attempt.png', prompt: 'finish' };
    mocks.direct.mockResolvedValue({
      outcome: 'review_required', sourceImageUrl: '/source.png',
      render: { imageUrl: '/attempt.png', prompt: 'finish', providerLabel: 'AI render', savedRender: original },
      providerOriginalRender: original,
    });
    const saved = vi.fn();
    render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={vi.fn().mockResolvedValue({ kind: 'model3d', direct3d: {} })} onRenderSaved={saved} />);
    fireEvent.click(screen.getByRole('button', { name: 'Render' }));
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(1));
    expect(screen.getAllByAltText('AI render render')[0]).toHaveAttribute('src', '/attempt.png');
    expect(screen.getByAltText('Original 3D view render')).toHaveAttribute('src', '/source.png');
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('compares all three models from the identical street capture and saves each', async () => {
    mocks.imageModels.mockResolvedValue(pairAccess);
    const bundle = { beautyImageBase64: 'same camera' };
    const capture = vi.fn().mockResolvedValue({ kind: 'model3d', direct3d: bundle });
    const saved = vi.fn();
    for (const engine of ['Image 2', 'Flare', 'Sunburst']) mocks.direct.mockResolvedValueOnce({
      outcome: 'review_required', sourceImageUrl: '/source.png',
      render: { imageUrl: `/${engine}.png`, prompt: 'finish', providerLabel: engine, savedRender: { id: engine } },
    });
    render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={capture} onRenderSaved={saved} />);
    openMoreOptions();
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Render model' })).toHaveValue('gpt-image-2.5-flare'));
    fireEvent.change(screen.getByRole('combobox', { name: 'Render model' }), { target: { value: 'compare-all-three' } });
    fireEvent.click(screen.getByRole('button', { name: 'Render' }));
    await waitFor(() => expect(saved).toHaveBeenCalledTimes(3));
    expect(capture).toHaveBeenCalledTimes(1);
    expect(mocks.direct.mock.calls.map(([input, options]) => [input, options.model])).toEqual([
      [bundle, 'gpt-image-2'], [bundle, 'gpt-image-2.5-flare'], [bundle, 'gpt-image-2.5-sunburst'],
    ]);
    expect(mocks.direct.mock.calls[0][0]).toBe(mocks.direct.mock.calls[1][0]);
    expect(screen.getAllByAltText('Flare render').length).toBeGreaterThan(0);
    expect(screen.getAllByAltText('Sunburst render').length).toBeGreaterThan(0);
    expect(mocks.save).not.toHaveBeenCalled();
  });

  it('keeps the Image 2 result visible if Flare fails', async () => {
    mocks.imageModels.mockResolvedValue(pairAccess);
    mocks.direct.mockResolvedValueOnce({
      outcome: 'review_required', sourceImageUrl: '/source.png',
      render: { imageUrl: '/Image2.png', prompt: 'finish', providerLabel: 'Image 2', savedRender: { id: 'Image2' } },
    }).mockRejectedValueOnce(new Error('Flare unavailable'));
    const saved = vi.fn();
    render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={vi.fn().mockResolvedValue({ kind: 'model3d', direct3d: {} })} onRenderSaved={saved} />);
    openMoreOptions();
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Render model' })).toHaveValue('gpt-image-2.5-flare'));
    fireEvent.change(screen.getByRole('combobox', { name: 'Render model' }), { target: { value: 'compare-all-three' } });
    fireEvent.click(screen.getByRole('button', { name: 'Render' }));
    await waitFor(() => expect(mocks.direct).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Re-render Previews' })).not.toBeDisabled());
    expect(saved).toHaveBeenCalledTimes(1);
    expect(screen.getAllByAltText('Image 2 render').length).toBeGreaterThan(0);
  });

  it('retains the classic path for a map without a 3D capture', () => {
    render(<StreetViewPanel siteZones={[]} projectId="project-1" />);
    openMoreOptions();
    expect(screen.getByRole('checkbox', { name: /Real site context/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: '✓ Direct 3D · 1 image' })).not.toBeInTheDocument();
  });

  it('previews the actual street capture without calling an image provider', async () => {
    const capture = vi.fn().mockResolvedValue({ imageBase64: 'data:image/png;base64,preview' });
    render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={capture} />);
    fireEvent.click(screen.getByRole('button', { name: 'Preview 3D view' }));
    expect(await screen.findByAltText('Street view 3D preview')).toHaveAttribute('src', 'data:image/png;base64,preview');
    expect(capture).toHaveBeenCalledTimes(1);
    expect(mocks.direct).not.toHaveBeenCalled();
    expect(mocks.classic).not.toHaveBeenCalled();
  });

  it('offers the 3D build controls before a paid capture when scene claims are missing', () => {
    mocks.claims.mockReturnValue(null);
    const capture = vi.fn();
    const prepare = vi.fn();
    render(<StreetViewPanel siteZones={[]} projectId="project-1" globeCapture={capture} onPrepareCommunity3D={prepare} />);
    expect(screen.getByText(/New or changed objects update automatically/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Render' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry 3D update' }));
    expect(prepare).toHaveBeenCalledTimes(1);
    expect(capture).not.toHaveBeenCalled();
    expect(mocks.direct).not.toHaveBeenCalled();
  });

  it('renders a saved details-only street scene with its revision and no zone claims', async () => {
    mocks.claims.mockReturnValue([]);
    mocks.direct.mockResolvedValue({ outcome: 'accepted', render: { imageUrl: '/details.png', prompt: 'details', savedRender: { id: 'details-render' } } });
    const bundle = { beautyImageBase64: 'details-source' };
    render(<StreetViewPanel siteZones={[]} detailsRevision={7} projectId="project-1" globeCapture={vi.fn().mockResolvedValue({ kind: 'model3d', direct3d: bundle })} />);
    fireEvent.click(screen.getByRole('button', { name: 'Render' }));
    await waitFor(() => expect(mocks.direct).toHaveBeenCalledOnce());
    expect(mocks.direct.mock.calls[0][1]).toMatchObject({ detailsRevision: 7, community3DClaims: [], viewMode: 'street' });
  });
});
