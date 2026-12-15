import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { StudioSuggestion, suggestionChanges } from './StudioSuggestion';
import { defaults, type Design } from './design';
import { api } from '@/services/api';

const rate = {
  enabled: true,
  funded: true,
  available: 40,
  pending: 0,
  resets: '2027-02-01T00:00:00Z',
  maximum: 40,
};
vi.mock('@/services/api', () => ({ api: { get: vi.fn(), post: vi.fn() } }));
const post = vi.mocked(api.post),
  get = vi.mocked(api.get);
function setup(design: Design = defaults.park, brief = 'Peaceful') {
  const apply = vi.fn(),
    compare = vi.fn(),
    setBusy = vi.fn();
  render(
    <StudioSuggestion
      projectId="one"
      design={design}
      brief={brief}
      photos={[new File(['source'], 'photo.png')]}
      setBusy={setBusy}
      apply={apply}
      compare={compare}
    />,
  );
  return { apply, compare, setBusy };
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it('quotes the last credits and asks before transferring photos or applying a new park', async () => {
  get.mockResolvedValue({ data: rate });
  const design = { ...defaults.park, trees: 8 };
  post.mockResolvedValue({ data: { design, charged: 16 } });
  const { apply, compare } = setup();
  const submit = await screen.findByRole('button', { name: /up to 40 credits/ });
  expect(post).not.toHaveBeenCalled();
  expect(screen.getByText(/At least 0 credits/)).toBeVisible();
  fireEvent.click(submit);
  await screen.findByText(/16 credits used/);
  const data = post.mock.calls[0][1] as FormData;
  expect(data.getAll('photos')).toHaveLength(0);
  expect(data.get('maximum')).toBe('40');
  expect(data.get('model')).toBe('gpt-6.3-astra');
  fireEvent.click(screen.getByText('Compare in 3D'));
  expect(compare).toHaveBeenCalledExactlyOnceWith(design);
  expect(post).toHaveBeenCalledTimes(1);
  expect(apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Use suggestion'));
  expect(apply).toHaveBeenCalledWith(design);
});

it('submits a generated concept and its photo in one click with no shape picker', async () => {
  get.mockResolvedValue({ data: { ...rate, form_choice: true, sculpt_available: true } });
  const model = {
    ...defaults.building,
    form: 'sculpted',
    roof: 'flat',
    cladding: 'smooth',
    balconies: false,
    colour: '#bf7760',
    volumes: [
      {
        plan: 'rounded',
        x: 50,
        z: 32,
        width: 95,
        depth: 46,
        height: 60,
        midX: 0,
        midZ: 0,
        midScale: 100,
        topX: 0,
        topZ: 0,
        topScale: 90,
        twist: 0,
        base: 'solid',
        skin: 'punched',
        rhythm: 'staggered',
        colour: '#bf7760',
        crown: 'flat',
      },
    ],
  };
  post.mockResolvedValue({ data: { design: model, charged: 4 } });
  const { apply, compare } = setup(defaults.building);
  await screen.findByRole('button', { name: /Submit · up to 40/ });
  expect(screen.queryByLabelText(/Create a custom shape/)).toBeNull();
  expect(screen.queryByLabelText(/Suggest a building form/)).toBeNull();
  expect(screen.getByText(/Submit sends your description and 1 reference photo/)).toBeVisible();
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: /up to 40 credits/ }));
  await screen.findByText(/rounded · punched/);
  const data = post.mock.calls[0][1] as FormData;
  expect(data.get('sculpt')).toBe('true');
  expect(data.has('suggest_form')).toBe(false);
  expect(data.getAll('photos')).toHaveLength(1);
  expect(data.get('model')).toBe('gpt-6.3-astra');
  fireEvent.click(screen.getByText('Compare in 3D'));
  expect(compare).toHaveBeenCalledWith(model);
  expect(apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Use suggestion'));
  expect(apply).toHaveBeenCalledWith(model);
  expect(post).toHaveBeenCalledTimes(1);
});

it('sends one marked view and an isolated revision instruction without running research again', async () => {
  const original: Design = {
    ...(defaults.building as Extract<Design, { version: 2 }>),
    form: 'sculpted',
    storeys: 10,
    balconies: false,
    roof: 'flat',
    cladding: 'smooth',
    volumes: [
      {
        plan: 'oval',
        x: 50,
        z: 50,
        width: 85,
        depth: 92,
        height: 100,
        midX: 0,
        midZ: 0,
        midScale: 100,
        topX: 0,
        topZ: 0,
        topScale: 100,
        twist: 0,
        base: 'splayed',
        skin: 'arched balconies',
        rhythm: 'wave',
        colour: defaults.building.colour,
        crown: 'lantern',
      },
    ],
  };
  const portal = { style: 'pointed arch', wing: 0, bearing: 15, colour: '#f2ecdf' };
  const revised = { ...original, portal };
  get.mockResolvedValue({
    data: { ...rate, sculpt_available: true, revision_available: true, research_available: true },
  });
  post.mockResolvedValue({ data: { design: revised, charged: 3 } });
  const onResult = vi.fn();
  const props = {
    design: original,
    projectId: 'one',
    brief: 'Old request for 12 storeys',
    photos: [],
    editing: true,
    setBusy: vi.fn(),
    apply: vi.fn(),
    compare: vi.fn(),
    onResult,
  };
  const { rerender } = render(<StudioSuggestion {...props} />);
  const button = await screen.findByRole('button', { name: /Submit change/ });
  fireEvent.change(screen.getByLabelText('What should change?'), {
    target: { value: 'Add a pointed entrance arch' },
  });
  expect(button).toBeDisabled();
  const mark = {
    target: { wing: 0, bearing: 15, level: 2 },
    image: new File(['image'], 'selection.jpg', { type: 'image/jpeg' }),
  };
  rerender(<StudioSuggestion {...props} mark={mark} />);
  expect(button).toBeEnabled();
  fireEvent.click(button);
  fireEvent.click(button);
  await waitFor(() => expect(onResult).toHaveBeenCalledExactlyOnceWith(revised, 3));
  expect(post).toHaveBeenCalledTimes(1);
  const data = post.mock.calls[0][1] as FormData;
  expect(JSON.parse(String(data.get('design')))).toEqual(original);
  expect(JSON.parse(String(data.get('target')))).toEqual(mark.target);
  expect(data.get('marked_view')).toBe(mark.image);
  expect(data.get('brief')).toBe('Add a pointed entrance arch');
  expect(data.has('research')).toBe(false);
  expect(data.has('reverse')).toBe(false);
});

it('respects a manual size and opting out of reference lookup on upgraded servers', async () => {
  get.mockResolvedValue({
    data: { ...rate, building_match: true, sculpt_available: true, public_credits: true },
  });
  post.mockRejectedValueOnce(new Error('test'));
  render(
    <StudioSuggestion
      projectId="one"
      start
      sizeEdited
      design={defaults.building}
      brief="Build my house"
      photos={[new File(['photo'], 'home.jpg')]}
      apply={vi.fn()}
      setBusy={vi.fn()}
      compare={vi.fn()}
    />,
  );
  fireEvent.click(await screen.findByLabelText(/Find more views/));
  fireEvent.click(screen.getByRole('button', { name: /up to 40 credits/ }));
  await screen.findByRole('alert');
  const data = post.mock.calls[0][1] as FormData;
  expect(data.has('estimate')).toBe(false);
  expect(data.has('research')).toBe(false);
  expect(data.has('reverse')).toBe(false);
  expect(data.getAll('photos')).toHaveLength(1);
});

it('opts into a detailed tower request with a visible lookup choice and without imposing the starter block', async () => {
  get.mockResolvedValue({
    data: { ...rate, building_match: true, sculpt_available: true, public_credits: true },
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
      base: 20.12,
      neck: 9.45,
      pod: 27.13,
      deck: 155,
      glass: '#3c4956',
      band: '#c5372a',
    },
  };
  post.mockResolvedValue({ data: { design: tower, charged: 19 } });
  const onResult = vi.fn();
  render(
    <StudioSuggestion
      projectId="one"
      start
      design={defaults.building}
      brief="Build the Calgary Tower"
      photos={[new File(['source'], 'tower.jpg')]}
      apply={vi.fn()}
      setBusy={vi.fn()}
      compare={vi.fn()}
      onResult={onResult}
    />,
  );
  expect(await screen.findByLabelText(/Find more views/)).toBeChecked();
  expect(screen.getByText(/Estimate storeys/)).toBeVisible();
  expect(post).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: /up to 40 credits/ }));
  await waitFor(() => expect(onResult).toHaveBeenCalledWith({ ...tower, name: 'Calgary Tower' }, 19));
  const data = post.mock.calls[0][1] as FormData;
  expect(data.get('building_match')).toBe('true');
  expect(data.get('estimate')).toBe('width,depth,storeys');
  expect(data.get('research')).toBe('true');
  expect(data.has('reverse')).toBe(false);
  expect(data.getAll('photos')).toHaveLength(1);
});

it('uses the typed storey count and keeps image sharing, lookup and reverse lookup separate', async () => {
  get.mockResolvedValue({
    data: { ...rate, sculpt_available: true, research_available: true, reverse_available: true },
  });
  const model = {
    ...defaults.building,
    form: 'sculpted',
    roof: 'flat',
    storeys: 10,
    cladding: 'smooth',
    balconies: false,
    colour: '#bf7760',
    volumes: [
      {
        plan: 'rounded',
        x: 50,
        z: 32,
        width: 95,
        depth: 46,
        height: 60,
        midX: 0,
        midZ: 0,
        midScale: 100,
        topX: 0,
        topZ: 0,
        topScale: 90,
        twist: 0,
        base: 'solid',
        skin: 'punched',
        rhythm: 'staggered',
        colour: '#bf7760',
        crown: 'flat',
      },
    ],
  };
  post.mockResolvedValue({
    data: {
      design: model,
      charged: 9,
      research: {
        landmark: 'Sample',
        checked: 3,
        check: 'Compare the entrance.',
        views: [{ view: 'side', source: 'https://example.org/side', feature: 'Glazing' }],
      },
    },
  });
  const { apply } = setup(defaults.building, 'Please build this building, but only have it 10 stories tall.');
  await screen.findByLabelText(/Find more views/);
  expect(screen.getByLabelText(/Find more views/)).not.toBeChecked();
  fireEvent.click(screen.getByLabelText(/Find more views/));
  expect(screen.getByLabelText(/send my first resized/)).not.toBeChecked();
  fireEvent.click(screen.getByRole('button', { name: /up to 40 credits/ }));
  await screen.findByText(/Likely match/);
  const data = post.mock.calls[0][1] as FormData;
  expect(JSON.parse(String(data.get('design'))).storeys).toBe(10);
  expect(data.get('research')).toBe('true');
  expect(data.has('reverse')).toBe(false);
  expect(screen.getByRole('link', { name: /side source/i })).toHaveAttribute(
    'href',
    'https://example.org/side',
  );
  fireEvent.click(screen.getByText('Use suggestion'));
  expect(apply).toHaveBeenCalledWith(model);
});

it('blocks a charge when the custom request is outside the supported height range', async () => {
  get.mockResolvedValue({ data: { ...rate, sculpt_available: true } });
  setup(defaults.building, '25 storeys');
  expect(await screen.findByRole('alert')).toHaveTextContent(/1 to 20/);
  expect(screen.getByRole('button', { name: /up to 40 credits/ })).toBeDisabled();
});

it('offers a curved alternative in one request only with explicit permission', async () => {
  get.mockResolvedValue({ data: { ...rate, form_choice: true } });
  const court = { ...defaults.building, form: 'garden court' };
  post.mockResolvedValue({ data: { design: court, charged: 3 } });
  const { apply, compare } = setup(defaults.building);
  const button = await screen.findByRole('checkbox', { name: /Suggest a building form/ });
  expect(button).not.toBeChecked();
  fireEvent.click(button);
  fireEvent.click(screen.getByRole('button', { name: /up to 40 credits/ }));
  await screen.findByText(/Building form · Garden court/i);
  const data = post.mock.calls[0][1] as FormData;
  expect(data.get('suggest_form')).toBe('true');
  expect(data.getAll('photos')).toHaveLength(0);
  fireEvent.click(screen.getByText('Compare in 3D'));
  expect(compare).toHaveBeenCalledWith(court);
  expect(apply).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Use suggestion'));
  expect(apply).toHaveBeenCalledWith(court);
  expect(post).toHaveBeenCalledTimes(1);
});

it('rejects a change of form when only the reference photo was authorized', async () => {
  get.mockResolvedValue({ data: { ...rate, form_choice: true } });
  post.mockResolvedValue({ data: { design: { ...defaults.building, form: 'garden court' }, charged: 2 } });
  const { apply } = setup(defaults.building);
  fireEvent.click(await screen.findByRole('checkbox', { name: /Include 1 reference/ }));
  fireEvent.click(screen.getByRole('button', { name: /up to 40 credits/ }));
  await screen.findByRole('alert');
  const data = post.mock.calls[0][1] as FormData;
  expect(data.has('suggest_form')).toBe(false);
  expect(data.getAll('photos')).toHaveLength(1);
  expect(apply).not.toHaveBeenCalled();
});

it('labels a return to a straight block and hides form choice on small plots', async () => {
  const block = defaults.building;
  if (block.kind !== 'building' || block.version !== 2) throw Error();
  expect(suggestionChanges({ ...block, form: 'garden court' }, block)).toEqual([
    { key: 'form', value: 'straight block', before: 'garden court' },
  ]);
  get.mockResolvedValue({ data: { ...rate, form_choice: true } });
  setup({ ...block, width: 20 });
  await screen.findByRole('button', { name: /up to 40 credits/ });
  expect(screen.queryByRole('checkbox', { name: /Suggest a building form/ })).not.toBeInTheDocument();
});

it('offers a single explicit retry from the same upload when lookup exhausts its allowance', async () => {
  get.mockResolvedValue({
    data: { ...rate, sculpt_available: true, building_match: true, progress_available: true },
  });
  post
    .mockRejectedValueOnce({ response: { data: { detail: { code: 'search_budget' } } } })
    .mockImplementation(() => new Promise(() => {}));
  const { setBusy } = setup(defaults.building, 'Build The Bow in Calgary');
  fireEvent.click(await screen.findByRole('button', { name: /Submit · up to 40/ }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/credits were released/);
  expect(screen.queryByRole('progressbar')).toBeNull();
  expect(screen.getByRole('checkbox', { name: /Find more views/ })).not.toBeChecked();
  const retry = screen.getByRole('button', { name: /Submit without search · up to 40/ });
  await waitFor(() => expect(retry).toBeEnabled());
  expect(post).toHaveBeenCalledTimes(1);
  fireEvent.click(retry);
  const [first, second] = post.mock.calls.map((call) => call[1] as FormData);
  expect(first.has('research')).toBe(true);
  expect(second.has('research')).toBe(false);
  expect(second.get('brief')).toBe(first.get('brief'));
  expect(second.getAll('photos')).toHaveLength(1);
  expect(second.get('request_id')).not.toBe(first.get('request_id'));
  expect(setBusy).toHaveBeenLastCalledWith(true);
  expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuemax', '3');
  expect(retry).toBeDisabled();
});

it('blocks a request above the monthly limit', async () => {
  get.mockResolvedValue({ data: { ...rate, available: 39 } });
  setup();
  expect(await screen.findByRole('button', { name: /up to 40 credits/ })).toBeDisabled();
  expect(post).not.toHaveBeenCalled();
});

it('prevents another suggestion during an unresolved hold', async () => {
  get.mockResolvedValue({ data: { ...rate, available: 760, pending: 40 } });
  setup();
  expect(await screen.findByRole('button', { name: /up to 40 credits/ })).toBeDisabled();
  expect(screen.getByText(/previous suggestion is pending/i)).toBeVisible();
  expect(post).not.toHaveBeenCalled();
});

it('shows the quoted model and binds it to a single suggestion request', async () => {
  get.mockResolvedValue({ data: { ...rate, model: 'gpt-6.2-astra' } });
  post.mockResolvedValue({ data: { design: { ...defaults.park, name: 'Changed' }, charged: 2 } });
  const { apply } = setup();
  expect(await screen.findByRole('heading', { name: 'Astra 6.2 suggestion' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: /up to 40 credits/ }));
  await screen.findByRole('alert');
  expect((post.mock.calls[0][1] as FormData).get('model')).toBe('gpt-6.2-astra');
  expect(post).toHaveBeenCalledTimes(1);
  expect(apply).not.toHaveBeenCalled();
});

it('includes an opted-in reference once and rejects changes to locked measurements', async () => {
  get.mockResolvedValue({ data: rate });
  post.mockResolvedValue({ data: { design: { ...defaults.park, width: 80 }, charged: 18 } });
  const { apply } = setup();
  fireEvent.click(await screen.findByRole('checkbox'));
  fireEvent.click(screen.getByRole('button', { name: /up to 40 credits/ }));
  await waitFor(() => expect(screen.getByRole('alert')).toBeVisible());
  expect((post.mock.calls[0][1] as FormData).getAll('photos')).toHaveLength(1);
  expect(apply).not.toHaveBeenCalled();
  expect(post).toHaveBeenCalledTimes(1);
});
