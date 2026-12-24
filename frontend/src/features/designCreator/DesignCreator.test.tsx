import '@testing-library/jest-dom/vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { parkFrame } from './parkFrame';
import { DesignCreator } from './DesignCreator';
import { defaults, type ParkPlan } from './design';
import { defaultLandscape } from './landscape';
import { PlacementPalette } from '../pickPlace/PlacementPalette';
import { api, modelLibraryApi } from '@/services/api';
import type { SiteZone } from '@/types';
import { referenceColours, samplePatch } from './reference';

vi.mock('./reference', () => ({ referenceColours: vi.fn(), samplePatch: vi.fn() }));
vi.mock('./preview', () => ({
  Preview: () => <div>3D preview</div>,
  exportDesign: async () => new File(['GLB'], 'studio.glb', { type: 'model/gltf-binary' }),
}));
vi.mock('@/store', async (original) => ({
  ...(await original<typeof import('@/store')>()),
  useAuthStore: Object.assign((read: (s: unknown) => unknown) => read({ user: { id: 'qa' } }), {
    getState: () => ({ user: { id: 'qa' }, setUser: vi.fn() }),
  }),
}));
vi.mock('@/services/api', async (original) => ({
  ...(await original<typeof import('@/services/api')>()),
  api: { get: vi.fn().mockResolvedValue({ data: { enabled: false } }), post: vi.fn() },
  modelLibraryApi: { importGlb: vi.fn().mockResolvedValue({ id: 'model' }) },
}));
const props = () => ({ projectId: 'p1', zones: [], onPark: vi.fn(), onClose: vi.fn(), onBuilding: vi.fn() });
afterEach(() => {
  cleanup();
  vi.mocked(api.get).mockResolvedValue({ data: { enabled: false } });
  vi.unstubAllEnvs();
  localStorage.clear();
  vi.clearAllMocks();
});

it.each([false, true])(
  'saves the Calgary Tower before placement and reuses it, initial save failure %s',
  async (retry) => {
    if (retry) vi.mocked(modelLibraryApi.importGlb).mockRejectedValueOnce(Error('Storage unavailable'));
    const p = props();
    vi.mocked(api.get).mockResolvedValue({
      data: {
        enabled: true,
        public_credits: true,
        save_to_library: true,
        funded: true,
        building_match: true,
        sculpt_available: true,
        revision_available: true,
        maximum: 40,
        pending: 0,
        available: 100,
        model: 'gpt-6.3-astra',
      },
    });
    const tower = {
      ...defaults.building,
      form: 'observation tower',
      reference: 'calgary-tower',
      width: 28,
      depth: 28,
      storeys: 4,
      roof: 'flat',
      balconies: false,
      cladding: 'smooth',
      tower: {
        height: 190.8,
        deck: 155,
        base: 20.12,
        neck: 9.45,
        pod: 27.13,
        band: '#c33628',
        glass: '#394652',
      },
    };
    vi.mocked(api.post).mockResolvedValueOnce({ data: { design: tower, charged: 15 } });
    vi.mocked(referenceColours).mockResolvedValue(['#c33628']);
    const urls = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:tower');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    try {
      render(<DesignCreator {...p} kind="building" />);
      const submit = await screen.findByRole('button', { name: 'Submit · up to 40 credits' });
      await userEvent.upload(
        screen.getByLabelText('Reference photos'),
        new File(['tower'], 'tower.jpg', { type: 'image/jpeg' }),
      );
      expect(
        await screen.findByRole('checkbox', { name: /Find more views of this public building/ }),
      ).toBeChecked();
      fireEvent.change(screen.getByLabelText('Describe your building'), {
        target: { value: 'Build the Calgary Tower' },
      });
      fireEvent.click(submit);
      expect(await screen.findByText(/4 pod levels · 190.8 m high/)).toBeVisible();
      if (retry) {
        fireEvent.click(await screen.findByRole('button', { name: /Retry save/ }));
      }
      expect(await screen.findByText(/Building ready.*Saved in Buildings/)).toBeVisible();
      expect(p.onBuilding).not.toHaveBeenCalled();
      expect(modelLibraryApi.importGlb).toHaveBeenCalledTimes(retry ? 2 : 1);
      expect(api.post).toHaveBeenCalledTimes(1);
      expect(screen.getByLabelText('Design name')).toHaveValue('Calgary Tower');
      expect(screen.queryByText(/Circle & edit/)).toBeNull();
      expect(screen.getByRole('link', { name: 'operator' })).toHaveAttribute(
        'href',
        'https://www.calgarytower.com/architecture',
      );
      fireEvent.click(screen.getByRole('button', { name: 'Place building' }));
      await waitFor(() => expect(p.onBuilding).toHaveBeenCalled());
      expect(modelLibraryApi.importGlb).toHaveBeenCalledTimes(retry ? 2 : 1);
      expect(vi.mocked(modelLibraryApi.importGlb).mock.calls[0][5]).toEqual({
        ...tower,
        name: 'Calgary Tower',
      });
    } finally {
      urls.mockRestore();
      revoke.mockRestore();
    }
  },
);

it('keeps park creation behind the switch, retires new legacy buildings and preserves imports', () => {
  const palette = (
    <PlacementPalette
      projectId="p1"
      selected={null}
      onPick={vi.fn()}
      onPickPark={vi.fn()}
      onPickCanonical={vi.fn()}
      onPickGenerated={vi.fn()}
      onCancel={vi.fn()}
      status="ready"
      message=""
      onRetry={vi.fn()}
    />
  );
  vi.stubEnv('VITE_DESIGN_CREATOR', '0');
  render(palette);
  expect(screen.queryByText('Create building')).toBeNull();
  expect(screen.getByText('Import building')).toBeVisible();
  cleanup();
  vi.stubEnv('VITE_DESIGN_CREATOR', '1');
  render(palette);
  expect(screen.getByText('Create park')).toBeVisible();
  expect(screen.queryByText('Create building')).toBeNull();
});

it('starts a funded creator with just the reference, brief and submit, with no default building to place', async () => {
  vi.mocked(api.get).mockResolvedValue({
    data: {
      enabled: true,
      funded: true,
      sculpt_available: true,
      revision_available: true,
      maximum: 40,
      pending: 0,
      available: 800,
      resets: '2027-01-01',
    },
  });
  render(<DesignCreator {...props()} kind="building" />);
  const submit = await screen.findByRole('button', { name: /Submit · up to/ });
  expect(submit).toBeDisabled();
  expect(screen.getByRole('button', { name: /Upload a reference/ })).toBeVisible();
  expect(screen.queryByText('3D preview')).toBeNull();
  expect(screen.queryByText('Place building')).toBeNull();
  fireEvent.change(screen.getByLabelText('Describe your building'), { target: { value: '10 storeys' } });
  expect(submit).toBeEnabled();
  expect(screen.getByText(/10 storeys ·/)).toBeVisible();
  fireEvent.click(screen.getByText(/Edit settings manually/));
  expect(screen.getByText('Place building')).toBeEnabled();
  expect(api.post).not.toHaveBeenCalled();
});

it.each(['building', 'park'] as const)(
  'keeps a new %s blank while checking credits and if offline',
  async (kind) => {
    vi.mocked(api.get).mockRejectedValueOnce(new Error('offline'));
    render(<DesignCreator {...props()} kind={kind} />);
    expect(screen.getByText('Checking credits…')).toBeVisible();
    expect(screen.queryByText('3D preview')).toBeNull();
    expect(await screen.findByText(/Could not check credits/)).toBeVisible();
    expect(screen.queryByText('3D preview')).toBeNull();
    expect(screen.queryByText('Place ' + kind)).toBeNull();
    expect(screen.queryByLabelText('Building form')).toBeNull();
    expect(screen.queryByLabelText('Design name')).toBeNull();
    fireEvent.click(screen.getByText(/Edit settings manually/));
    expect(screen.getByText('3D preview')).toBeVisible();
    expect(api.post).not.toHaveBeenCalled();
  },
);

it('distinguishes a site cap from the signed-in user’s balance', async () => {
  vi.mocked(api.get).mockResolvedValueOnce({
    data: {
      enabled: true,
      public_credits: true,
      sculpt_available: true,
      funded: false,
      maximum: 40,
      pending: 0,
      available: 250,
    },
  });
  render(<DesignCreator {...props()} kind="building" />);
  fireEvent.change(screen.getByLabelText('Describe your building'), { target: { value: '10 storeys' } });
  expect(await screen.findByText(/monthly site limit/)).toBeVisible();
  expect(screen.getByText('250 credits available')).toBeVisible();
  expect(screen.getByRole('button', { name: /Submit · up to/ })).toBeDisabled();
  expect(screen.queryByText('3D preview')).toBeNull();
  expect(api.post).not.toHaveBeenCalled();
});

it.each([true, false])(
  'finds public garden views on submit, honouring the research choice (%s)',
  async (useResearch) => {
    const p = props();
    const quote = {
      enabled: true,
      park_generation: true,
      park_landscape: true,
      park_research_available: true,
      public_credits: true,
      model: 'gpt-6.3-astra',
      funded: true,
      maximum: 40,
      pending: 0,
      available: 100,
    };
    vi.mocked(api.get).mockResolvedValue({ data: quote });
    const park = {
      ...defaults.park,
      landscape: { ...defaultLandscape, hedge: 'border' },
      path: 'curved',
      centre: 'pool',
    };
    const research = {
      checked: 2,
      landmark: 'Public Garden',
      views: [{ view: 'water', feature: 'Low coping', source: 'https://example.org/garden' }],
      check: 'Kept a round pool.',
    };
    vi.mocked(api.post).mockResolvedValueOnce({
      data: { design: park, charged: 10, research: useResearch ? research : undefined },
    });
    vi.mocked(referenceColours).mockResolvedValue(['#c6ecac']);
    const urls = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:garden');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    try {
      render(<DesignCreator {...p} kind="park" />);
      const submit = await screen.findByRole('button', { name: 'Submit · up to 40 credits' });
      expect(screen.queryByText(/Find more views/)).toBeNull();
      const file = new File(['fixture'], 'garden.jpg', { type: 'image/jpeg' });
      await userEvent.upload(screen.getByLabelText('Reference photos'), file);
      const lookup = await screen.findByRole('checkbox', { name: /Find more views of this public park/ });
      expect(lookup).toBeChecked();
      if (!useResearch) fireEvent.click(lookup);
      fireEvent.change(screen.getByLabelText('Describe your park'), {
        target: { value: 'A pool with curved paths' },
      });
      expect(api.post).not.toHaveBeenCalled();
      fireEvent.click(submit);
      expect(await screen.findByText('Review your model')).toBeVisible();
      const sent = vi.mocked(api.post).mock.calls[0][1] as FormData;
      expect(sent.get('landscape')).toBe('true');
      expect(sent.has('research')).toBe(useResearch);
      expect(sent.has('reverse')).toBe(false);
      expect(sent.getAll('photos')).toHaveLength(1);
      if (useResearch) {
        expect(screen.getByText(/Likely match · Public Garden/)).toBeVisible();
        fireEvent.click(screen.getByText('Sources and design notes'));
        expect(screen.getByText('water source')).toHaveAttribute('href', 'https://example.org/garden');
      }
      fireEvent.click(screen.getByText(/Edit settings manually/));
      fireEvent.click(screen.getByText('Shape planting beds'));
      fireEvent.change(screen.getByLabelText('Bed radius'), { target: { value: '72' } });
      fireEvent.change(screen.getByLabelText('Hedge height in centimetres'), { target: { value: '87' } });
      fireEvent.click(screen.getByText('Place park'));
      expect(p.onPark).toHaveBeenCalledExactlyOnceWith({
        ...park,
        landscape: {
          ...park.landscape,
          hedgeHeight: 87,
          outline: [72, ...defaultLandscape.outline.slice(1)],
        },
      });
      expect(api.post).toHaveBeenCalledTimes(1);
    } finally {
      urls.mockRestore();
      revoke.mockRestore();
    }
  },
);

it('submits a park photo and brief directly, then places only the reviewed result', async () => {
  const p = props();
  const quote = {
    enabled: true,
    park_generation: true,
    public_credits: true,
    funded: true,
    maximum: 40,
    pending: 0,
    available: 100,
    resets: '2027-01-01',
  };
  vi.mocked(api.get)
    .mockResolvedValueOnce({ data: quote })
    .mockResolvedValueOnce({ data: { ...quote, available: 91 } });
  const park = { ...defaults.park, width: 50, depth: 38, trees: 8 };
  vi.mocked(api.post).mockResolvedValueOnce({ data: { design: park, charged: 9 } });
  vi.mocked(referenceColours).mockResolvedValue(['#c6ecac']);
  const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:park');
  const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  try {
    render(<DesignCreator {...p} kind="park" />);
    const submit = await screen.findByRole('button', { name: 'Submit · up to 40 credits' });
    expect(submit).toBeDisabled();
    expect(screen.queryByText('Place park')).toBeNull();
    expect(screen.queryByLabelText('Centre')).toBeNull();
    const file = new File(['fixture'], 'park.jpg', { type: 'image/jpeg' });
    await userEvent.upload(screen.getByLabelText('Reference photos'), file);
    fireEvent.change(screen.getByLabelText('Describe your park'), {
      target: { value: '50 by 38 m, 8 trees' },
    });
    expect(screen.queryByText('3D preview')).toBeNull();
    expect(api.post).not.toHaveBeenCalled();
    fireEvent.click(submit);
    expect(await screen.findByText('Review your model')).toBeVisible();
    expect(await screen.findByText('91 credits available')).toBeVisible();
    expect(api.post).toHaveBeenCalledTimes(1);
    const sent = vi.mocked(api.post).mock.calls[0][1] as FormData;
    expect(sent.getAll('photos')).toHaveLength(1);
    expect(sent.has('sculpt')).toBe(false);
    expect(sent.has('landscape')).toBe(false);
    expect(JSON.parse(String(sent.get('design')))).not.toHaveProperty('landscape');
    expect(JSON.parse(String(sent.get('design')))).toMatchObject({ width: 50, depth: 38 });
    expect(p.onPark).not.toHaveBeenCalled();
    expect(screen.queryByText('Undo change')).toBeNull();
    fireEvent.click(screen.getByText('Place park'));
    expect(p.onPark).toHaveBeenCalledExactlyOnceWith(park);
  } finally {
    createUrl.mockRestore();
    revokeUrl.mockRestore();
  }
});

it('requires deliberate confirmation and imports the reviewed building once', async () => {
  const p = props();
  render(<DesignCreator {...p} kind="building" />);
  fireEvent.click(screen.getByText(/Edit settings manually/));
  fireEvent.change(screen.getByLabelText('Describe your building'), {
    target: { value: '6 storeys, 30 by 18 m, office' },
  });
  fireEvent.click(screen.getByText('Apply description'));
  expect(modelLibraryApi.importGlb).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText(/Storeys/), { target: { value: 10 } });
  expect(screen.getByText('Place building')).toBeEnabled();
  fireEvent.change(screen.getByLabelText(/Storeys/), { target: { value: 20 } });
  expect(screen.getByText('Place building')).toBeEnabled();
  fireEvent.change(screen.getByLabelText(/Storeys/), { target: { value: 21 } });
  expect(screen.getByText('Place building')).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Storeys/), { target: { value: 6 } });
  fireEvent.click(screen.getByText('Place building'));
  await waitFor(() => expect(p.onBuilding).toHaveBeenCalledWith({ id: 'model' }));
  expect(modelLibraryApi.importGlb).toHaveBeenCalledExactlyOnceWith(
    'p1',
    expect.any(File),
    'Terrace House',
    'metres',
    undefined,
    expect.objectContaining({ storeys: 6, width: 30, depth: 18, use: 'office' }),
  );
});

it('retains independent planting areas on device and applies their outline edits to the chosen bed only', () => {
  const p = props();
  const park = { ...(defaults.park as ParkPlan), landscape: defaultLandscape, path: 'curved' as const };
  render(<DesignCreator {...p} initial={park} kind="park" />);
  fireEvent.click(screen.getByText('Shape planting beds'));
  fireEvent.click(screen.getByText('Shape each area separately'));
  fireEvent.change(screen.getByLabelText('Planting area'), { target: { value: '0' } });
  fireEvent.change(screen.getByLabelText('Bed radius'), { target: { value: '32' } });
  fireEvent.click(screen.getByText('Save on device'));
  cleanup();
  render(<DesignCreator {...p} kind="park" />);
  fireEvent.change(screen.getByLabelText(/Start from a saved/), { target: { value: '0' } });
  fireEvent.click(screen.getByText('Place park'));
  const saved = p.onPark.mock.calls[0][0].landscape.outline;
  expect(saved).toHaveLength(32);
  expect(saved[0]).toBe(32);
  expect(saved.slice(16, 24)).toEqual(defaultLandscape.outline);
  expect(api.post).not.toHaveBeenCalled();
});

it('reopens a device design for its project, with no model upload or duplicate placement', () => {
  const p = props();
  render(<DesignCreator {...p} kind="park" />);
  fireEvent.click(screen.getByText(/Edit settings manually/));
  fireEvent.change(screen.getByLabelText('Centre'), { target: { value: 'playground' } });
  fireEvent.click(screen.getByText('Save on device'));
  expect(p.onPark).not.toHaveBeenCalled();
  cleanup();
  render(<DesignCreator {...p} projectId="other" kind="park" />);
  expect(screen.queryByLabelText(/Start from a saved/)).toBeNull();
  cleanup();
  render(<DesignCreator {...p} kind="park" />);
  fireEvent.change(screen.getByLabelText(/Start from a saved/), { target: { value: '0' } });
  fireEvent.click(screen.getByText('Place park'));
  expect(p.onPark).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ centre: 'playground' }));
  expect(modelLibraryApi.importGlb).not.toHaveBeenCalled();
});

it('keeps the picked photo visible, marks the chosen colour and clears the input on removal', async () => {
  vi.mocked(referenceColours).mockResolvedValue(['#8e8d8e', '#51504f']);
  const createUrl = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test');
  const revokeUrl = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  try {
    render(<DesignCreator {...props()} kind="building" />);
    fireEvent.click(screen.getByText(/Edit settings manually/));
    fireEvent.click(screen.getByText('Add reference photos or sample colours'));
    const input = screen.getByLabelText('Reference photos') as HTMLInputElement;
    const file = new File(['fixture'], 'apartment.png', { type: 'image/png' });
    await userEvent.upload(input, file);
    const swatch = await screen.findByRole('button', { name: 'Use #8e8d8e' });
    expect(input.value).toContain(file.name);
    expect(screen.getByAltText('Reference 1')).toBeVisible();
    fireEvent.click(swatch);
    expect(swatch).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('Facade')).toHaveValue('#8e8d8e');
    const picker = screen.getByRole('button', { name: 'Pick colour from reference 1' });
    vi.mocked(samplePatch).mockReturnValue('#89827f');
    picker.focus();
    await userEvent.keyboard('{ArrowRight}{ArrowUp}{Enter}');
    expect(samplePatch).toHaveBeenCalledWith(screen.getByAltText('Reference 1'), 0.525, 0.475);
    expect(screen.getByLabelText('Facade')).toHaveValue('#89827f');
    vi.mocked(samplePatch).mockReturnValue(null);
    fireEvent.click(picker);
    expect(screen.getByText(/Choose an opaque area/)).toBeVisible();
    expect(screen.getByLabelText('Facade')).toHaveValue('#89827f');
    fireEvent.click(screen.getByText('Remove photos (1)'));
    expect(input.value).toBe('');
    expect(screen.queryByAltText('Reference 1')).toBeNull();
    expect(revokeUrl).toHaveBeenCalledWith('blob:test');
    expect(modelLibraryApi.importGlb).not.toHaveBeenCalled();
  } finally {
    createUrl.mockRestore();
    revokeUrl.mockRestore();
  }
});

it('lists equivalent device and project copies once, preserving distinct designs with the same name', () => {
  const key = 'cityprompt:creator:v1:qa:p1:building';
  const d = defaults.building;
  const dbCopy = Object.fromEntries(Object.entries({ ...d, colour: d.colour.toUpperCase() }).reverse());
  localStorage.setItem(key, JSON.stringify([d, dbCopy, { ...d, entry: 'right' }]));
  const zones = [{ properties: { studio_design: dbCopy } }] as unknown as SiteZone[];
  render(<DesignCreator {...props()} zones={zones} kind="building" />);
  fireEvent.click(screen.getByText(/Edit settings manually/));
  expect(screen.getAllByRole('option', { name: /Terrace House/ })).toHaveLength(2);
  fireEvent.click(screen.getByText('Save on device'));
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual([d, { ...d, entry: 'right' }]);
});

it('opens older buildings unchanged and adds detailed materials only to the edited copy', () => {
  const key = 'cityprompt:creator:v1:qa:p1:building';
  const old = {
    version: 1,
    kind: 'building',
    name: 'Earlier concept',
    width: 32,
    depth: 16,
    colour: '#787878',
    storeys: 4,
    use: 'residential',
    roof: 'flat',
    entry: 'right',
    balconies: true,
  };
  localStorage.setItem(key, JSON.stringify([old]));
  render(<DesignCreator {...props()} kind="building" />);
  fireEvent.change(screen.getByLabelText(/Start from a saved/), { target: { value: '0' } });
  expect(screen.queryByLabelText('Cladding')).toBeNull();
  fireEvent.click(screen.getByText(/Add architectural details/));
  fireEvent.change(screen.getByLabelText('Cladding'), { target: { value: 'brick' } });
  fireEvent.change(screen.getByLabelText('Balconies'), { target: { value: 'recessed' } });
  fireEvent.change(screen.getByLabelText('Roof edge'), { target: { value: 'timber' } });
  fireEvent.click(screen.getByText('Save on device'));
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual([
    { ...old, version: 2, cladding: 'brick', balconyStyle: 'recessed', eaves: 'timber' },
    old,
  ]);
  expect(modelLibraryApi.importGlb).not.toHaveBeenCalled();
});

it.each(['building', 'park'] as const)(
  'compares a %s without changing it or paying a second time',
  async (kind) => {
    const p = props();
    vi.mocked(api.get).mockResolvedValue({
      data: { enabled: true, funded: true, maximum: 40, pending: 0, available: 800, resets: '2027-01-01' },
    });
    const next =
      kind === 'building'
        ? { ...defaults.building, roof: 'flat', balconyStyle: 'recessed' }
        : { ...defaults.park, trees: 9, beds: false };
    vi.mocked(api.post).mockResolvedValueOnce({ data: { design: next, charged: 2 } });
    render(<DesignCreator {...p} kind={kind} />);
    fireEvent.click(screen.getByText(/Edit settings manually/));
    fireEvent.change(screen.getByLabelText('Describe your ' + kind), {
      target: { value: 'Match the reference' },
    });
    fireEvent.click(await screen.findByRole('button', { name: /Get suggestion/ }));
    const original = kind === 'building' ? /19.6 m high/ : /16 trees/;
    const suggested = kind === 'building' ? /17.6 m high/ : /9 trees/;
    const open = await screen.findByRole('button', { name: 'Compare in 3D' });
    fireEvent.click(open);
    expect(screen.getByText(suggested)).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Place ' + kind })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'My design' }));
    expect(screen.getByText(original)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Suggestion' }));
    expect(screen.getByText(suggested)).toBeVisible();
    await userEvent.keyboard('{Escape}');
    expect(p.onClose).not.toHaveBeenCalled();
    expect(screen.getByText(original)).toBeVisible();
    fireEvent.click(open);
    fireEvent.click(screen.getByRole('button', { name: 'Use suggestion' }));
    expect(screen.getByText(suggested)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Place ' + kind })).toBeEnabled();
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(modelLibraryApi.importGlb).not.toHaveBeenCalled();
    expect(p.onPark).not.toHaveBeenCalled();
  },
);

it('starts from a drawn site and saves only after reviewing the park', async () => {
  const p = props(),
    draw = vi.fn(),
    save = vi.fn();
  const first = render(<DesignCreator {...p} kind="park" onDrawPark={draw} />);
  expect(screen.getByText(/five editable Hybrid RLASM 7.0 designs/)).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /Draw park boundary/ }));
  expect(draw).toHaveBeenCalledOnce();
  expect(p.onPark).not.toHaveBeenCalled();
  first.unmount();
  const parcel = parkFrame([
    [-114, 51],
    [-113.999, 51],
    [-113.999, 51.0004],
    [-113.9996, 51.0006],
    [-114, 51.0005],
  ]);
  if (typeof parcel === 'string') throw Error(parcel);
  vi.mocked(api.get).mockResolvedValue({
    data: {
      enabled: true,
      public_credits: true,
      park_generation: true,
      park_landscape: true,
      park_research_available: true,
      maximum: 40,
      available: 100,
      pending: 0,
      funded: true,
    },
  });
  const design = {
    ...defaults.park,
    width: Math.round(parcel.width),
    depth: Math.round(parcel.depth),
    centre: 'pool',
    landscape: defaultLandscape,
  };
  vi.mocked(api.post).mockResolvedValueOnce({ data: { design, charged: 13 } });
  parcel.site = {
    paths: [
      [
        [-30, 0],
        [-20, 0],
      ],
    ],
    approaches: [],
    blocks: [],
  };
  render(<DesignCreator {...p} kind="park" onUpdatePark={save} parcel={parcel} />);
  const submit = await screen.findByRole('button', { name: /Submit · up to/ });
  expect(screen.queryByText('Place park')).toBeNull();
  fireEvent.change(screen.getByLabelText('Describe your park'), {
    target: { value: 'Formal garden with a pool' },
  });
  fireEvent.click(submit);
  const place = await screen.findByRole('button', { name: 'Place park' });
  const data = vi.mocked(api.post).mock.calls[0][1] as FormData;
  expect(JSON.parse(String(data.get('park_context')))).toEqual({
    paths: [
      [
        [-30, 0],
        [-20, 0],
      ],
    ],
    blocks: [],
    gates: [],
  });
  const ring = JSON.parse(String(data.get('park_outline')));
  expect(ring).toHaveLength(5);
  expect(Math.max(...ring.flat().map(Math.abs))).toBeLessThan(50);
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(place);
  await waitFor(() => expect(save).toHaveBeenCalledWith(design));
  expect(p.onPark).not.toHaveBeenCalled();
});

it('edits a placed park in place and keeps the footprint fixed', async () => {
  const p = props(),
    save = vi.fn().mockResolvedValue(undefined);
  render(<DesignCreator {...p} kind="park" initial={defaults.park as ParkPlan} onUpdatePark={save} />);
  expect(screen.getByLabelText(/Width/)).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Trees/), { target: { value: '12' } });
  fireEvent.click(screen.getByText('Update park'));
  await waitFor(() => expect(p.onClose).toHaveBeenCalledTimes(1));
  expect(save).toHaveBeenCalledWith({ ...defaults.park, trees: 12 });
  expect(p.onPark).not.toHaveBeenCalled();
});

it('applies Hybrid 7.0 locally and saves the resized polygon only on placement', async () => {
  const p = props(),
    save = vi.fn();
  const coordinates = [
    [-114, 51],
    [-113.999, 51],
    [-113.999, 51.0004],
    [-113.9996, 51.0006],
    [-114, 51.0004],
  ];
  const parcel = parkFrame(coordinates);
  if (typeof parcel === 'string') throw Error(parcel);
  render(<DesignCreator {...p} kind="park" parcel={parcel} boundary={{ coordinates }} onUpdatePark={save} />);
  expect(screen.getByRole('group', { name: /Hybrid RLASM 7.0/ })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Maple pond' }));
  fireEvent.click(screen.getByRole('button', { name: '125%' }));
  fireEvent.click(screen.getByRole('button', { name: '75%' }));
  expect(save).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Place park' }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  const [recipe, outline] = save.mock.calls[0];
  expect(recipe).toMatchObject({ kind: 'park', hybrid7: 'pond', centre: 'pond', pathWidth: 2 });
  expect(outline).toHaveLength(coordinates.length);
  expect((outline[1][0] - outline[0][0]) / (coordinates[1][0] - coordinates[0][0])).toBeCloseTo(0.75, 6);
  expect(api.post).not.toHaveBeenCalled();
});

it.each([false, true])(
  'uses a photo to generate an editable drawn park, starting from a preset %s',
  async (preset) => {
    const p = props(),
      save = vi.fn();
    const coordinates = [
      [-114, 51],
      [-113.999, 51],
      [-113.999, 51.0004],
      [-114, 51.0004],
    ];
    const parcel = parkFrame(coordinates);
    if (typeof parcel === 'string') throw Error(parcel);
    vi.mocked(api.get).mockResolvedValue({
      data: {
        enabled: true,
        park_generation: true,
        park_landscape: true,
        park_research_available: true,
        public_credits: true,
        model: 'gpt-6.3-astra',
        funded: true,
        maximum: 40,
        pending: 0,
        available: 80,
      },
    });
    vi.mocked(referenceColours).mockResolvedValue(['#cccccc']);
    const urls = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:garden');
    const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const outline = Array.from({ length: 32 }, (_, i) => 52 + i);
    try {
      vi.mocked(api.post).mockImplementationOnce(async (_, body) => {
        const input = JSON.parse(String((body as FormData).get('design')));
        return {
          data: {
            design: {
              ...input,
              centre: 'rill',
              path: 'curved',
              trees: 11,
              benches: 3,
              colour: '#cba584',
              landscape: { ...defaultLandscape, outline },
            },
            charged: 9,
          },
        } as never;
      });
      render(
        <DesignCreator {...p} kind="park" parcel={parcel} boundary={{ coordinates }} onUpdatePark={save} />,
      );
      if (preset) fireEvent.click(screen.getByRole('button', { name: 'Maple pond' }));
      fireEvent.click(screen.getByRole('button', { name: /Design from a photo/ }));
      const submit = await screen.findByRole('button', { name: 'Submit · up to 40 credits' });
      expect(api.get).toHaveBeenCalledWith(expect.stringContaining('studio-quote?kind=park'));
      const file = new File(['garden'], 'green.png', { type: 'image/png' });
      await userEvent.upload(screen.getByLabelText('Reference photos'), file);
      expect(await screen.findByRole('checkbox', { name: /Find more views/ })).not.toBeChecked();
      expect(api.post).not.toHaveBeenCalled();
      expect(submit).toHaveTextContent('Generate from photo · up to 40 credits');
      fireEvent.click(submit);
      expect(await screen.findByText('Custom design')).toBeVisible();
      expect(api.post).toHaveBeenCalledTimes(1);
      const sent = vi.mocked(api.post).mock.calls[0][1] as FormData;
      expect(sent.getAll('photos')).toHaveLength(1);
      expect(sent.get('landscape')).toBe('true');
      expect(sent.has('research')).toBe(false);
      expect(sent.has('park_outline')).toBe(true);
      expect(JSON.parse(String(sent.get('design')))).not.toHaveProperty('hybrid7');
      expect(save).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: '75%' }));
      fireEvent.click(screen.getByRole('button', { name: 'Place park' }));
      await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
      const [recipe, ring] = save.mock.calls[0];
      expect(recipe).toMatchObject({
        hybrid7: 'custom',
        centre: 'rill',
        trees: 11,
        benches: 3,
        landscape: { outline },
      });
      expect(ring).toHaveLength(4);
      expect(api.post).toHaveBeenCalledTimes(1);
    } finally {
      urls.mockRestore();
      revoke.mockRestore();
    }
  },
);
