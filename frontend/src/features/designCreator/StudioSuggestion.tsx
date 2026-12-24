import { useEffect, useRef, useState } from 'react';
import { api } from '@/services/api';
import { CreatorProgress } from './CreatorProgress';
import { useAuthStore } from '@/store';
import type { Mark } from './mark';
import type { Landscape } from './landscape';
import { parkStyles } from './hybridPark';
import {
  defaults,
  fitsCourt,
  isCourt,
  isSculpted,
  isTower,
  readBrief,
  validDesign,
  type Design,
} from './design';

type Quote = {
  enabled: boolean;
  progress_available?: boolean;
  save_to_library?: boolean;
  model?: 'gpt-6.2-astra' | 'gpt-6.3-astra';
  maximum: number;
  available: number;
  pending: number;
  resets: string;
  funded: boolean;
  form_choice?: boolean;
  sculpt_available?: boolean;
  building_match?: boolean;
  park_generation?: boolean;
  park_landscape?: boolean;
  park_research_available?: boolean;
  public_credits?: boolean;
  revision_available?: boolean;
  research_available?: boolean;
  reverse_available?: boolean;
};
type Research = {
  garden_sources?: string[];
  dimension_sources?: string[];
  landmark: string;
  checked: number;
  views: { view: string; feature: string; source: string }[];
  check: string;
};
type Props = {
  start?: boolean;
  sizeEdited?: boolean;
  fixedFootprint?: boolean;
  parcel?: import('./parkFrame').ParkFrame;
  onReady?: (mode: 'manual' | 'generate' | 'revise') => void;
  onResult?: (d: Design, charge: number) => void | Promise<void>;
  onLibraryResult?: (d: Design, charge: number) => Promise<void>;
  editing?: boolean;
  review?: boolean;
  cancelEdit?: () => void;
  mark?: Mark;
  sampling?: boolean;
  design: Design;
  brief: string;
  projectId: string;
  photos: File[];
  setBusy: (value: boolean) => void;
  apply: (d: Design) => void;
  compare: (d: Design) => void;
};
const action =
  'min-h-11 rounded-lg border border-slate-800 bg-white px-3 font-semibold text-slate-950 hover:bg-lime-100 disabled:opacity-50';
export const suggestionLabels: Record<string, string> = {
  form: 'Building form',
  volumes: 'Building parts',
  beds: 'Flower beds',
  landscape: 'Landscape',
  centre: 'Centre',
  colour: 'Colour',
  pathWidth: 'Path width',
  entry: 'Entrance',
  balconyStyle: 'Balcony style',
  eaves: 'Roof edge',
};
function plantingSummary(landscape: Landscape) {
  const { hedge, hedgeHeight, treeForm, palette, outline } = landscape;
  return [
    hedge === 'none' ? 'No hedges' : hedgeHeight + ' cm ' + hedge + ' hedges',
    treeForm === 'boxed' ? 'trees in planters' : treeForm + ' trees',
    palette + ' planting',
    outline.length === 32 ? 'independent outlines' : 'mirrored outlines',
  ].join(' · ');
}

export const suggestionValue = (v: unknown) =>
  Array.isArray(v)
    ? v.map((x) => x.plan + ' · ' + x.skin).join(', ')
    : v === undefined
      ? '—'
      : typeof v === 'boolean'
        ? v
          ? 'Yes'
          : 'No'
        : v && typeof v === 'object' && 'hedge' in v
          ? plantingSummary(v as Landscape)
          : String(v);

export function suggestionChanges(original: Design, proposed: Design) {
  // The saved straight block has no form property. Compare in both directions.
  const fields = (d: Design): Record<string, unknown> =>
    d.kind === 'building' && d.version === 2 ? { ...d, form: d.form ?? 'straight block' } : d;
  const before = fields(original);
  return Object.entries(fields(proposed))
    .filter(
      ([key, value]) =>
        JSON.stringify(value) !== JSON.stringify(before[key]) &&
        (!isSculpted(proposed) ||
          ['form', 'use', 'entry', 'volumes', 'width', 'depth', 'storeys'].includes(key)),
    )
    .map(([key, value]) => ({ key, before: before[key], value }));
}
export function StudioSuggestion({
  start,
  sizeEdited,
  fixedFootprint,
  parcel,
  design,
  brief,
  projectId,
  photos,
  setBusy,
  apply,
  compare,
  onReady,
  onResult,
  onLibraryResult,
  editing,
  review,
  cancelEdit,
  mark,
  sampling,
}: Props) {
  const [quote, setQuote] = useState<Quote>();
  const [offline, setOffline] = useState(false);
  const [idea, propose] = useState<{ design: Design; charged: number; research?: Research }>();
  const [pendingId, setPendingId] = useState<string>();
  const waiting = !!pendingId;
  const [photoRetry, setPhotoRetry] = useState(false);
  const [warning, warn] = useState('');
  const [include, sendPhotos] = useState(false);
  const [suggestForm, setSuggestForm] = useState(false);
  const [change, setChange] = useState('');
  const [receipt, setReceipt] = useState<{ design: Design; research?: Research; estimated: string[] }>();
  const [search, setSearch] = useState(false);
  const [automaticSearch, setAutomaticSearch] = useState(!parcel);
  const retryPhotos = useRef<File[] | undefined>(undefined);
  const [google, setGoogle] = useState(false);
  const [refresh, update] = useState(0);
  const gate = useRef(false);
  const path = '/api/v1/model-library/projects/' + projectId + '/studio-';
  const student = useAuthStore((s) => s.user?.id);
  useEffect(() => {
    let current = true;
    api
      .get<Quote>(path + 'quote' + (design.kind === 'park' ? '?kind=park' : ''))
      .then(({ data }) => {
        if (!current) return;
        setOffline(false);
        setQuote(data);
        if (data.enabled) {
          const state = useAuthStore.getState();
          if (state.user && state.user.id === student)
            state.setUser({ ...state.user, render_credits: data.available });
        }
      })
      .catch(() => {
        if (!current) return;
        setOffline(true);
        warn('The credit balance could not be refreshed. Reopen the creator before another request.');
      });
    return () => {
      current = false;
    };
  }, [path, student, refresh, design.kind]);
  useEffect(() => {
    if (retryPhotos.current && retryPhotos.current !== photos) {
      setAutomaticSearch(!parcel);
      retryPhotos.current = undefined;
    }
    setPhotoRetry(false);
    sendPhotos(false);
    setSearch(false);
    setGoogle(false);
  }, [photos, parcel]);
  useEffect(() => {
    setSuggestForm(false);
    setSearch(false);
    setGoogle(false);
  }, [design]);
  useEffect(() => {
    propose(undefined);
    setChange('');
  }, [design, brief, photos]);
  useEffect(() => {
    if (!editing) setChange('');
  }, [editing]);
  const sculpt =
    !!quote?.enabled && !!quote.sculpt_available && design.kind === 'building' && design.version === 2;
  const available = sculpt || (!!quote?.enabled && !!quote.park_generation && design.kind === 'park');
  useEffect(() => {
    onReady?.(!available ? 'manual' : sculpt && quote?.revision_available ? 'revise' : 'generate');
  }, [available, sculpt, quote?.revision_available, onReady]);
  if (!quote?.enabled)
    return start || parcel ? (
      <p role="status" className="mt-3 text-sm text-slate-700">
        {offline
          ? 'Could not check credits. Reopen the creator to try again or use the free manual controls.'
          : quote
            ? 'AI creation is unavailable here. You can still design manually for free.'
            : 'Checking credits…'}
      </p>
    ) : null;
  // Earlier servers offered only 6.3 and omitted the model from the quote.
  const model = quote.model ?? 'gpt-6.3-astra';
  const enough = quote.funded && quote.available >= quote.maximum && !quote.pending;
  const selected = available || include ? photos : [];
  const formAvailable =
    quote.form_choice && design.kind === 'building' && design.version === 2 && fitsCourt(design);
  const landscape = available && design.kind === 'park' && !!quote.park_landscape;
  const match = sculpt && !editing && !!quote.building_match && model === 'gpt-6.3-astra';
  const automatic = landscape || match;
  const canResearch =
    !editing &&
    selected.length > 0 &&
    (landscape
      ? !!quote.park_research_available && model === 'gpt-6.3-astra'
      : match || (sculpt && !!quote.research_available));
  const research = canResearch && (automatic ? automaticSearch : search);
  // Size changes in the brief must work even without first clicking Apply description.
  const parsed = available && !editing ? readBrief(design, brief) : undefined;
  const dimensions = parsed?.design;
  const estimated =
    match && start && !sizeEdited && selected.length && parsed
      ? (['width', 'depth', 'storeys'] as const).filter((key) => !parsed.specified[key])
      : [];
  const request =
    dimensions?.kind === 'building' && design.kind === 'building'
      ? {
          ...design,
          width: dimensions.width,
          depth: dimensions.depth,
          storeys: dimensions.storeys,
          use: dimensions.use,
          entry: dimensions.entry,
        }
      : dimensions?.kind === 'park' && !fixedFootprint
        ? dimensions
        : design;
  const sizeErrors = parsed?.issues.filter((v) => /^(Storeys|Width|Depth|Use metres)/.test(v)) ?? [];
  if (request.kind === 'park' && request.landscape && !landscape)
    sizeErrors.push(
      'AI landscape editing is unavailable on this server. You can still adjust the park manually.',
    );
  if (
    fixedFootprint &&
    dimensions &&
    (dimensions.width !== design.width || dimensions.depth !== design.depth)
  )
    sizeErrors.push('To change the size, start a copy from Create park.');
  const allowForm = formAvailable && suggestForm && !sculpt;
  const canSend =
    enough &&
    !sampling &&
    !warning &&
    !sizeErrors.length &&
    validDesign(request) &&
    (!isSculpted(design) || available) &&
    (editing
      ? !!(mark && change.trim() && quote.revision_available && isSculpted(design))
      : !!(brief.trim() || selected.length));
  async function submit() {
    if (!canSend || !quote || gate.current) return;
    gate.current = true;
    setBusy(true);
    setPhotoRetry(false);
    warn('');
    try {
      const data = new FormData();
      const id = crypto.randomUUID();
      setPendingId(id);
      data.append('request_id', id);
      data.append('brief', editing ? change.trim() : brief);
      if (editing && mark) {
        data.append('marked_view', mark.image);
        data.append('target', JSON.stringify(mark.target));
      }
      // The provider accepts editable landscape fields. The renderer is selected locally.
      const input = request.kind === 'park' && request.hybrid7 ? { ...request, hybrid7: undefined } : request;
      data.append('design', JSON.stringify(input));
      data.append('maximum', String(quote.maximum));
      data.append('model', model);
      if (allowForm) data.append('suggest_form', 'true');
      if (sculpt) data.append('sculpt', 'true');
      if (match) {
        data.append('building_match', 'true');
        if (estimated.length) data.append('estimate', estimated.join(','));
      }
      if (landscape) data.append('landscape', 'true');
      if (landscape && parcel)
        data.append(
          'park_outline',
          JSON.stringify(parcel.ring.map((p) => p.map((v) => Number(v.toFixed(3))))),
        );
      if (landscape && parcel?.site) {
        const { paths, blocks, approaches } = parcel.site;
        const relative = (p: number[]) => p.map((v) => Number(Math.max(-250, Math.min(250, v)).toFixed(2)));
        data.append(
          'park_context',
          JSON.stringify({
            paths: paths.map((line) => line.map(relative)),
            blocks: blocks.map((poly) => poly.map(relative)),
            gates: approaches.map((a) => relative(a.gate)),
          }),
        );
      }
      if (research) data.append('research', 'true');
      if (!landscape && research && google && quote.reverse_available) data.append('reverse', 'true');
      selected.forEach((file, i) => data.append('photos', file, 'photo-' + (i + 1)));
      const result = await api.post(path + 'suggestion', data, {
        headers: { 'Content-Type': 'multipart/form-data' },
        timeout: research ? 195000 : 95000,
      });
      const draft = result.data.design;
      if (
        !validDesign(draft) ||
        draft.kind !== design.kind ||
        (landscape && (draft.kind !== 'park' || !draft.landscape || draft.hybrid7)) ||
        draft.version !== design.version ||
        (isSculpted(draft) || (match && isTower(draft))) !== sculpt ||
        (!allowForm && !sculpt && isCourt(draft) !== isCourt(design)) ||
        draft.name !== design.name ||
        (!estimated.includes('width') && draft.width !== request.width) ||
        (!estimated.includes('depth') && draft.depth !== request.depth) ||
        (draft.kind === 'building' &&
          request.kind === 'building' &&
          !estimated.includes('storeys') &&
          draft.storeys !== request.storeys)
      )
        throw Error();
      if (available && onResult) {
        const landmark = result.data.research?.landmark;
        const title = isTower(draft)
          ? draft.reference === 'calgary-tower'
            ? 'Calgary Tower'
            : 'Observation tower'
          : typeof landmark === 'string'
            ? landmark.trim().slice(0, 64)
            : '';
        const resultDesign =
          landscape &&
          parcel &&
          draft.kind === 'park' &&
          (selected.length || (design.kind === 'park' && design.hybrid7))
            ? {
                ...draft,
                hybrid7: 'custom' as const,
                name:
                  draft.name === defaults.park.name ||
                  Object.values(parkStyles).some((name) => name === draft.name)
                    ? title || 'Custom park'
                    : draft.name,
              }
            : draft.kind === 'building' && draft.name === defaults.building.name && title
              ? { ...draft, name: title }
              : draft;
        setReceipt({ design: resultDesign, research: result.data.research, estimated });
        const done =
          resultDesign.kind === 'building' && quote.save_to_library && onLibraryResult
            ? onLibraryResult
            : onResult;
        await done(resultDesign, result.data.charged);
      } else propose({ design: draft, charged: result.data.charged, research: result.data.research });
    } catch (e) {
      const msg = (e as { response?: { data?: { detail?: unknown } } }).response?.data?.detail;
      if (research && typeof msg === 'object' && msg && 'code' in msg && msg.code === 'search_budget') {
        retryPhotos.current = photos;
        setPhotoRetry(true);
        setSearch(false);
        setAutomaticSearch(false);
        setGoogle(false);
        // Wait for a new balance. A second paid attempt always requires an explicit click.
        setQuote({ ...quote, funded: false });
      } else
        warn(
          typeof msg === 'string'
            ? msg
            : 'We could not verify this request. Check your balance before trying again.',
        );
    } finally {
      gate.current = false;
      setPendingId(undefined);
      setBusy(false);
      update((v) => v + 1);
    }
  }
  const changes = idea ? suggestionChanges(design, idea.design) : [];
  const researchInfo = idea?.research ?? (receipt?.design === design ? receipt.research : undefined);
  return (
    <section
      aria-label="Optional AI suggestion"
      className="mt-3 space-y-2 rounded-xl border border-teal-300 bg-teal-50 p-3 text-sm text-slate-900"
    >
      <h3 className="font-bold">
        {editing
          ? 'Edit the circled area'
          : (model === 'gpt-6.2-astra' ? 'Astra 6.2' : 'Astra 6.3') + (available ? '' : ' suggestion')}
      </h3>
      <p className="text-xs">
        {quote.available} credits available
        {(!available || quote.pending > 0) && (
          <>
            {' '}
            · {quote.pending} pending
            {!quote.public_credits && ' · Resets ' + quote.resets.slice(0, 10) + ' UTC'}
          </>
        )}
      </p>
      {photoRetry && (
        <p role="alert" className="rounded-lg bg-amber-50 p-2 text-amber-950">
          The search left too few credits for a model. Your credits were released. You can submit again using
          your photos and description. Reference search is now off.
        </p>
      )}
      {warning && <p role="alert">{warning}</p>}
      {warning && !waiting && (
        <button
          type="button"
          className="underline"
          onClick={() => {
            warn('');
            setQuote({ ...quote, funded: false });
            update((v) => v + 1);
          }}
        >
          Refresh balance
        </button>
      )}
      {!editing && receipt?.design === design && receipt.estimated.length > 0 && !isTower(design) && (
        <p className="text-xs">
          Estimated from references · {receipt.estimated.join(', ')}. Check these measurements before placing.
        </p>
      )}
      {!editing && researchInfo && (
        <div className="rounded-lg border border-teal-200 bg-white p-2 text-xs">
          <strong>
            {researchInfo.views.length || (design.kind === 'park' && researchInfo.landmark)
              ? 'Likely match · ' + researchInfo.landmark
              : researchInfo.dimension_sources?.length || isTower(design)
                ? 'No additional photos used'
                : 'Used your own photos only'}
          </strong>
          <p>
            {researchInfo.checked} public images checked · {researchInfo.views.length} additional views used
          </p>
          <details open={review ? undefined : true}>
            <summary className="cursor-pointer font-medium">Sources and design notes</summary>
            {researchInfo.views.map((v) => (
              <p className="mt-1" key={v.view}>
                {v.source.startsWith('https://') && (
                  <a
                    className="font-semibold underline capitalize"
                    target="_blank"
                    rel="noreferrer"
                    href={v.source}
                  >
                    {v.view} source
                  </a>
                )}{' '}
                · {v.feature}
              </p>
            ))}
            {researchInfo.garden_sources?.map(
              (url, i) =>
                url.startsWith('https://') && (
                  <p className="mt-1" key={url}>
                    <a className="font-semibold underline" target="_blank" rel="noreferrer" href={url}>
                      Garden reference {i + 1} · text
                    </a>
                  </p>
                ),
            )}
            {researchInfo.dimension_sources?.map(
              (url, i) =>
                url.startsWith('https://') && (
                  <p className="mt-1" key={url}>
                    <a className="font-semibold underline" target="_blank" rel="noreferrer" href={url}>
                      Measurement reference {i + 1}
                    </a>{' '}
                    · check estimated sizes against the source
                  </p>
                ),
            )}
            {researchInfo.check && <p className="mt-1">{researchInfo.check}</p>}
          </details>
        </div>
      )}
      {review ? null : idea ? (
        <div className="space-y-2">
          <p role="status">
            {idea.charged} credits used.{' '}
            {changes.length
              ? 'Review the suggested settings.'
              : 'Your current design already matches the suggestion.'}
          </p>
          <ul>
            {changes.map(({ key, value }) => (
              <li key={key} className="capitalize">
                {suggestionLabels[key] ?? key} · {suggestionValue(value)}
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            {!!changes.length && (
              <>
                <button type="button" className={action} onClick={() => compare(idea.design)}>
                  Compare in 3D
                </button>
                <button
                  type="button"
                  className={action}
                  onClick={() => {
                    apply(idea.design);
                    propose(undefined);
                  }}
                >
                  Use suggestion
                </button>
              </>
            )}
            <button type="button" className={action} onClick={() => propose(undefined)}>
              Dismiss
            </button>
          </div>
        </div>
      ) : (
        <>
          {editing && (
            <div className="space-y-2">
              <p role="status" className="text-xs font-medium">
                {mark
                  ? 'Part ' + (mark.target.wing + 1) + ' · Storey ' + mark.target.level
                  : 'Circle a part in the preview to begin.'}
              </p>
              <label className="block text-sm font-bold">
                What should change?
                <textarea
                  rows={2}
                  maxLength={900}
                  value={change}
                  onChange={(e) => setChange(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-400 p-2 font-normal"
                  placeholder="Add the distinctive entrance arch"
                />
              </label>
              <p className="text-xs">
                One change per request. The main arch moves to the marked face. Roof, base, façade and colour
                edits affect that whole part.
              </p>
            </div>
          )}
          <p className="text-xs">
            {available
              ? 'Submit sends your ' +
                (editing ? 'marked 3D view, change request' : 'description') +
                (selected.length
                  ? ' and ' + selected.length + ' reference photo' + (selected.length > 1 ? 's' : '')
                  : '') +
                ' with the design to OpenAI.' +
                (selected.length && !editing ? ' Only include photos you have permission to share.' : '')
              : 'Sends the description and design settings to OpenAI. Review the result before applying it.'}
          </p>
          {sculpt && quote.save_to_library && onLibraryResult && (
            <p className="text-xs font-semibold">Completed buildings save automatically to Your models.</p>
          )}
          {sculpt && !editing && request.kind === 'building' && (
            <p className="text-xs">
              <strong>
                {estimated.includes('storeys')
                  ? 'Estimate storeys'
                  : request.storeys + (request.storeys === 1 ? ' storey' : ' storeys')}{' '}
                · {estimated.includes('width') ? 'Estimate width' : request.width + ' m wide'} ·{' '}
                {estimated.includes('depth') ? 'Estimate depth' : request.depth + ' m deep'}
              </strong>
              . Your requested size takes priority over the photo. Unseen sides are estimates. Standard models
              support up to 20 storeys and a 60 × 50 m footprint. Taller buildings are approximations.
            </p>
          )}
          {available &&
            design.kind === 'park' &&
            /\b(statue|sculpture|monument|obelisk)s?\b/i.test(brief) && (
              <p className="text-xs font-semibold">
                Available centrepieces include a bronze goat or stag, an obelisk and an abstract sculpture.
                Other subjects can only be approximated.
              </p>
            )}
          {!!sizeErrors.length && <p role="alert">{sizeErrors.join(' ')}</p>}
          {formAvailable && !sculpt && (
            <label className="flex gap-2 text-xs">
              <input
                type="checkbox"
                checked={suggestForm}
                disabled={waiting}
                onChange={(e) => setSuggestForm(e.target.checked)}
              />
              Suggest a building form (straight block or curved garden court)
            </label>
          )}
          {!available && photos.length > 0 && (
            <label className="flex gap-2 text-xs">
              <input
                type="checkbox"
                checked={include}
                onChange={(e) => {
                  sendPhotos(e.target.checked);
                  setSearch(false);
                  setGoogle(false);
                }}
              />
              Include {photos.length} reference {photos.length === 1 ? 'photo' : 'photos'} I have permission
              to share
            </label>
          )}
          {canResearch && (
            <div className="space-y-2 border-t border-teal-200 pt-2 text-xs">
              <label className="flex gap-2">
                <input
                  type="checkbox"
                  checked={automatic ? automaticSearch : search}
                  disabled={waiting}
                  onChange={(e) => {
                    setPhotoRetry(false);
                    if (automatic) setAutomaticSearch(e.target.checked);
                    else setSearch(e.target.checked);
                    setGoogle(false);
                  }}
                />
                {landscape
                  ? 'Find more views of this public park with OpenAI'
                  : 'Find more views of this public building with OpenAI'}
              </label>
              {research && (
                <p>
                  Uses the first photo to identify {landscape ? 'a public park or garden' : 'a building'} and
                  search by name{match ? ' for other angles and dimensions' : ''}. The search and suggestion
                  share the {quote.maximum}-credit limit. Avoid private locations.
                </p>
              )}
              {research && !landscape && quote.reverse_available && (
                <label className="flex gap-2">
                  <input
                    type="checkbox"
                    checked={google}
                    disabled={waiting}
                    onChange={(e) => setGoogle(e.target.checked)}
                  />
                  Also send my first resized photo to Google for reverse image search
                </label>
              )}
            </div>
          )}
          {(!available || !enough) && (
            <p className="text-xs">
              {quote.pending
                ? quote.public_credits
                  ? 'A previous request is pending. Check your balance before trying again.'
                  : 'A previous suggestion is pending. Ask your instructor to check it before trying again.'
                : !quote.funded
                  ? quote.public_credits
                    ? design.kind === 'park'
                      ? 'The monthly park allowance cannot cover another design.'
                      : 'The monthly site limit for AI creation has been reached.'
                    : 'Class funding unavailable.'
                  : !enough
                    ? 'Insufficient credits.'
                    : 'At least ' + (quote.available - quote.maximum) + ' credits will remain.'}{' '}
              Manual edits are free.
            </p>
          )}
          {waiting && (
            <CreatorProgress
              progressUrl={quote.progress_available ? path + 'progress/' + pendingId : undefined}
              kind={design.kind}
              research={research}
              editing={editing}
              fitted={!!parcel}
            />
          )}
          <button
            className={
              available
                ? 'min-h-11 rounded-lg border-2 border-slate-900 bg-[#c9ff3d] px-4 font-extrabold disabled:opacity-50'
                : action
            }
            type="button"
            disabled={!canSend || waiting}
            onClick={() => void submit()}
          >
            {waiting
              ? 'Working…'
              : (photoRetry
                  ? 'Submit without search'
                  : editing
                    ? 'Submit change'
                    : landscape && parcel && selected.length
                      ? 'Generate from photo'
                      : available
                        ? 'Submit'
                        : 'Get suggestion') +
                ' · up to ' +
                quote.maximum +
                ' credits'}
          </button>
          {editing && (
            <button type="button" className="ml-2 min-h-11 font-semibold underline" onClick={cancelEdit}>
              Cancel
            </button>
          )}
        </>
      )}
    </section>
  );
}
