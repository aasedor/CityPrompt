import streetViewStylePresets from '@/data/streetViewStylePresets.json';
import {AnimateRenderButton} from './AnimateRenderButton';
/**
 * StreetViewPanel — floating panel that appears when the street view pegman
 * is placed on the map. Shows compass direction, rotation controls, and a
 * generate button. Displays the rendered street view in a modal.
 */
import { useState, useCallback, useId, useMemo, useRef } from 'react';
import { Eye, ArrowLeft, ArrowRight, Loader2, X, Download, Save, Wand2 } from 'lucide-react';
import { useViewerStore } from '@/store';
import {
  useStreetViewRender,
  type StreetCaptureResult,
  type StreetViewGuideKind,
  type StreetViewResult,
} from './useStreetViewRender';
import type { Building, SavedRender, SiteZone } from '@/types';
import toast from 'react-hot-toast';
import { getRenderImageKey, saveRenderedImage } from '@/utils/renderPersistence';
import { downloadImage } from '@/utils/downloadDataImage';
import { getApiErrorMessage, resolveApiFileUrl } from '@/services/api';
import { RenderEditModal } from './RenderEditModal';
import { DIRECT_3D_ALLOWED_STYLES, resolveDirect3DPresentationMode, useDirect3DRender } from './globe/useDirect3DRender';
import { collectDirect3DArchetypeReferences } from './globe/direct3dArchetypeReferences';
import type { Direct3DCaptureOptions } from './globe/direct3dCapture';
import { getCommunity3DCaptureClaims } from '@/features/community3d/community3d';
import { authoredSurfaceRevision, getAuthoredSurfaceCaptureClaims, type AuthoredSurfaceClaim } from '@/features/groundSurfaces/groundSurfaceCapture';
import { groundSurfaceFor } from '@/features/groundSurfaces/groundSurfaces';
import { getCurrentResidualLandscapeClaim } from './globe/residualLandscape';
import { imageModelLabel, imageModelsForChoice, imageModelUnavailable } from '@/config/imageModels';
import { ImageModelSelect } from './ImageModelSelect';
import { useImageModelChoice } from './useImageModelChoice';
import { runImageModelBatch } from './runImageModelBatch';
import { DesignShadowCaptureOption } from '@/features/presentationStudy/DesignShadowCaptureOption';
import type { StudyTime } from '@/features/presentationStudy/solarPosition';
import {
  RenderEntourageControls, RenderMoreOptions, RenderPanelHeading, RenderPrimaryButton,
  RenderPrompt, RenderResultCard, RenderStyleChoices,
} from './RenderPanelControls';
import { MOVIE_STILL_PRESET } from './movieStillPreset';
import { AFTER_RAIN_PRESET, AUTUMN_PRESET } from './seasonalRenderPresets';

const COMPASS_LABELS: Record<number, string> = {
  0: 'N', 45: 'NE', 90: 'E', 135: 'SE',
  180: 'S', 225: 'SW', 270: 'W', 315: 'NW',
};

const STREET_VIEW_STYLES = [
  ...streetViewStylePresets,
  { ...MOVIE_STILL_PRESET, prompt: `${MOVIE_STILL_PRESET.prompt} ${MOVIE_STILL_PRESET.lighting}` },
  { ...AFTER_RAIN_PRESET, prompt: `${AFTER_RAIN_PRESET.prompt} ${AFTER_RAIN_PRESET.lighting}` },
  { ...AUTUMN_PRESET, prompt: `${AUTUMN_PRESET.prompt} ${AUTUMN_PRESET.lighting}` },
];
const REALISTIC_STREET_STYLE_IDS = [
  'photorealistic', 'photomontage', 'atmospheric', MOVIE_STILL_PRESET.id, AFTER_RAIN_PRESET.id, AUTUMN_PRESET.id, 'winter',
];

// UI grouping for the style picker — Plan group omitted because street view
// excludes orthographic styles by design.
const STREET_VIEW_STYLE_GROUPS = [
  { label: 'Realistic', ids: REALISTIC_STREET_STYLE_IDS },
  { label: 'Accurate', ids: ['survey', 'documentary', 'human-scale'] },
  { label: 'Concept', ids: ['watercolour', 'charcoal', 'marker-render', 'pen-and-ink'] },
  { label: 'Stylized', ids: ['clay-model', 'collage', 'pixel-art'] },
] as const;

const STREET_VIEW_RENDER_LABEL = 'Gemini + GPT Image';

// Street style ids that don't exist verbatim in the Direct 3D catalogue.
const STREET_TO_DIRECT3D_STYLE: Record<string, string> = {
  'human-scale': 'photorealistic',
  'clay-model': 'clay-maquette',
};

function resolveDirect3DStreetStyle(streetStyleId: string): string {
  const mapped = STREET_TO_DIRECT3D_STYLE[streetStyleId] ?? streetStyleId;
  return DIRECT_3D_ALLOWED_STYLES.has(mapped) ? mapped : 'photorealistic';
}

function escapeSvgText(value: string): string {
  return value.replace(/[<>&"]/g, (char) => ({
    '<': '&lt;',
    '>': '&gt;',
    '&': '&amp;',
    '"': '&quot;',
  }[char] || char));
}

function createErrorPreviewImage(providerLabel: string, message: string): string {
  const safeLabel = escapeSvgText(providerLabel);
  const safeMessage = escapeSvgText(message).slice(0, 320);
  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675">
      <rect width="1200" height="675" fill="#1f2937"/>
      <rect x="44" y="44" width="1112" height="587" rx="18" fill="#111827" stroke="#ef4444" stroke-width="4"/>
      <text x="84" y="150" fill="#fca5a5" font-family="Arial, sans-serif" font-size="46" font-weight="700">${safeLabel}</text>
      <text x="84" y="216" fill="#ffffff" font-family="Arial, sans-serif" font-size="34" font-weight="700">Street view render failed</text>
      <foreignObject x="84" y="270" width="1032" height="260">
        <div xmlns="http://www.w3.org/1999/xhtml" style="color:#d1d5db;font-family:Arial,sans-serif;font-size:26px;line-height:1.35;word-break:break-word;">${safeMessage}</div>
      </foreignObject>
    </svg>
  `;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function compassLabel(angle: number): string {
  const norm = ((angle % 360) + 360) % 360;
  return COMPASS_LABELS[norm] || `${norm}°`;
}

interface StreetViewPanelProps {
  siteZones: SiteZone[];
  projectId?: string;
  detailsRevision?: number;
  /** When provided, captures the globe scene from street level instead of the
   *  clay render — including the authored 3D building models when present
   *  (result.kind tells which framing the prompt should use). */
  globeCapture?: (options?: Pick<Direct3DCaptureOptions, 'allowEmptyProposal' | 'designShadowTime'>) => Promise<StreetCaptureResult | null>;
  shadowCaptureTime?: StudyTime;
  /** Project buildings — required for the inventory-locked Direct 3D street
   *  path (per-zone capture claims are derived from them). */
  buildings?: Building[];
  onRenderSaved?: (render: SavedRender) => void;
  onPrepareCommunity3D?: () => void;
}

export function StreetViewPanel({
  siteZones, projectId, detailsRevision, globeCapture, shadowCaptureTime, buildings, onRenderSaved, onPrepareCommunity3D,
}: StreetViewPanelProps) {
  const { streetViewPegman, setStreetViewAngle, setStreetViewPosition, setStreetViewActive } = useViewerStore();
  const { generateStreetView } = useStreetViewRender();
  const { renderDirect3D } = useDirect3DRender();
  // Inventory-locked single-call street render through the Direct 3D endpoint
  // (review-first). Off = the classic three-model flow.
  const [directStreetMode, setDirectStreetMode] = useState(Boolean(globeCapture));
  const [includeDesignShadows, setIncludeDesignShadows] = useState(false);
  const availableShadowTime = import.meta.env.VITE_SHADOW_STUDY === '1' && directStreetMode && globeCapture
    ? shadowCaptureTime : undefined;
  const designShadowTime = includeDesignShadows ? availableShadowTime : undefined;
  const [isGenerating, setIsGenerating] = useState(false);
  const [result, setResult] = useState<StreetViewResult | null>(null);
  const [previews, setPreviews] = useState<StreetViewResult[]>([]);
  const [selectedPreviewIndex, setSelectedPreviewIndex] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedRendersByImage,setSavedRendersByImage] = useState<Record<string,SavedRender>>({});
  const [savedImageKeys, setSavedImageKeys] = useState<Set<string>>(() => new Set());
  const [selectedStyle, setSelectedStyle] = useState('photorealistic');
  const [customPrompt, setCustomPrompt] = useState('');
  // A street view starts with one image call; comparisons are an explicit choice.
  const { imageModel, setImageModel, availability: imageModelAvailability } = useImageModelChoice({ projectId });
  const selectedEngineUnavailable = imageModelsForChoice(imageModel, imageModelAvailability).some(model => imageModelUnavailable(imageModelAvailability, model));
  const imageCostId = useId();
  const requestedModels = imageModelsForChoice(directStreetMode ? imageModel : 'compare-all-three', imageModelAvailability);
  const plannedModels = directStreetMode ? requestedModels : requestedModels.filter(model => !imageModelUnavailable(imageModelAvailability, model));
  const imageCount = plannedModels.length;
  const costs = plannedModels.map(model => imageModelAvailability?.models.find(entry => entry.id === model)?.minimum_credit_cost);
  const minimumCost = costs.length && costs.every(cost => typeof cost === 'number' && Number.isFinite(cost) && cost >= 0)
    ? costs.reduce<number>((total, cost) => total + (cost ?? 0), 0) : null;
  const creditNote = imageModelAvailability?.credit_exempt ? 'credit-exempt account'
    : minimumCost === null ? 'uses image credits' : `at least ${minimumCost} image credits`;
  const noEngines = imageModelAvailability !== null && !imageModelAvailability.models.some(model => model.available !== false);
  const insufficient = minimumCost !== null && imageModelAvailability?.credit_exempt === false &&
    typeof imageModelAvailability.credit_balance === 'number' && imageModelAvailability.credit_balance < minimumCost;
  const renderBlocked = imageModelAvailability === null ? 'Checking available render models…'
    : noEngines ? 'Image rendering is unavailable for this session. You can still preview the 3D view.'
    : directStreetMode && selectedEngineUnavailable ? 'Choose an available render model above.'
    : insufficient ? 'This render needs at least ' + minimumCost + ' credits. You have ' + imageModelAvailability?.credit_balance + '.'
    : null;
  const costNotice = renderBlocked ?? (imageCount === 0 ? 'No image engines are available.'
    : imageCount + (imageCount === 1 ? ' AI image' : ' AI images') + ' · ' + creditNote);
  const [imageProgress, setImageProgress] = useState('');
  const [lightboxOpen, setLightboxOpen] = useState(false);
  // Real Street View / Places / satellite grounding, anchored at the pegman.
  // On by default (it helps); toggle off to A/B against a context-free render.
  const [useRealContext, setUseRealContext] = useState(true);
  const [useStreetViewContext, setUseStreetViewContext] = useState(false);
  const canUseStreetViewContext = directStreetMode && imageModel !== 'compare-all-three'
    && imageModelAvailability?.street_view_context_available === true;
  const attachStreetViewContext = canUseStreetViewContext && useStreetViewContext;
  const [includePeople, setIncludePeople] = useState(false);
  const [includeVehicles, setIncludeVehicles] = useState(false);
  const [editTarget, setEditTarget] = useState<SavedRender | null>(null);
  const [sourcePreview, setSourcePreview] = useState<{ imageUrl: string; position: string; angle: number } | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const currentSceneClaims = useMemo(
    () => globeCapture ? getCommunity3DCaptureClaims(siteZones, buildings ?? []) : null,
    [globeCapture, siteZones, buildings],
  );
  const currentSurfaceZones = useRef(siteZones);
  currentSurfaceZones.current = siteZones;
  const hasAuthoredSurface = siteZones.some(zone => zone.zone_type !== 'site_boundary'
    && zone.properties?._plan_role !== 'framework_height' && groundSurfaceFor(zone));
  const needsCommunity3D = Boolean(directStreetMode && globeCapture && (!currentSceneClaims
    || (!currentSceneClaims.length && !hasAuthoredSurface && detailsRevision === undefined)));
  const previewStreetSource = async () => {
    if (!globeCapture || !streetViewPegman?.position || isPreviewing) return;
    const position = JSON.stringify(streetViewPegman.position);
    const angle = streetViewPegman.angle;
    setIsPreviewing(true);
    try {
      const source = await globeCapture({
        allowEmptyProposal: attachStreetViewContext,
        ...(designShadowTime ? { designShadowTime } : {}),
      });
      if (!source) throw new Error('The 3D view is not ready. Wait for the scene to load.');
      setSourcePreview({
        imageUrl: source.imageBase64.startsWith('data:') ? source.imageBase64 : `data:image/png;base64,${source.imageBase64}`,
        position, angle,
      });
    } catch (error) {
      toast.error(getApiErrorMessage(error, 'Could not preview this street view.'));
    } finally { setIsPreviewing(false); }
  };

  const toEditableStreetViewRender = useCallback((render: StreetViewResult): SavedRender => ({
    id: `street-view-${getRenderImageKey(render)}`,
    image_url: render.imageUrl,
    prompt: render.prompt || 'Street view render',
    style: render.providerLabel ? `street-view / ${render.providerLabel}` : 'street-view',
    model: render.model,
    image_quality: render.imageQuality,
    created_at: new Date().toISOString(),
  }), []);

  const saveStreetViewRender = useCallback(async (render: StreetViewResult, showToast = false) => {
    if (!projectId || render.error || !render.imageUrl) return null;

    const key = getRenderImageKey(render);
    if (savedImageKeys.has(key)) {
      if (showToast) toast.success('Already saved');
      return null;
    }

    const saved = await saveRenderedImage(
      projectId,
      render,
      render.providerLabel ? `street-view / ${render.providerLabel}` : 'street-view',
    );
    setSavedImageKeys((prev) => new Set(prev).add(key));
    setSavedRendersByImage(previous=>({...previous,[key]:saved}));
    onRenderSaved?.(saved);
    if (showToast) toast.success('Street view saved');
    return saved;
  }, [onRenderSaved, projectId, savedImageKeys]);

  const handleRotateLeft = useCallback(() => {
    if (!streetViewPegman) return;
    setStreetViewAngle(((streetViewPegman.angle - 45) + 360) % 360);
  }, [streetViewPegman, setStreetViewAngle]);

  const handleRotateRight = useCallback(() => {
    if (!streetViewPegman) return;
    setStreetViewAngle((streetViewPegman.angle + 45) % 360);
  }, [streetViewPegman, setStreetViewAngle]);

  const handleGenerate = useCallback(async () => {
    if (!streetViewPegman?.position) return;
    if (renderBlocked) {
      toast.error(renderBlocked);
      return;
    }
    if (directStreetMode && (!globeCapture || needsCommunity3D)) {
      toast.error('Wait for the automatic 3D update before rendering this street view.');
      return;
    }
    const pegmanPosition = streetViewPegman.position;
    const pegmanAngle = streetViewPegman.angle;
    setIsGenerating(true);
    try {
      // For re-renders: extract previous render base64 for dual anchoring
      let previousRenderBase64: string | undefined;
      if (result?.imageUrl?.startsWith('data:image/')) {
        previousRenderBase64 = result.imageUrl.split(',')[1];
      }
      setPreviews([]);
      setSelectedPreviewIndex(null);

      const styleObj = STREET_VIEW_STYLES.find(s => s.id === selectedStyle);
      const styleModifier = styleObj && !REALISTIC_STREET_STYLE_IDS.includes(styleObj.id)
        ? `RENDER STYLE: ${styleObj.prompt}`
        : styleObj && styleObj.id !== 'photorealistic'
        ? `PHOTO STYLE: ${styleObj.prompt}`
        : undefined;

      // If globe mode: capture the 3D scene from street level as guide image.
      // kind === 'model3d' means the authored 3D building models are in frame;
      // 'context3d' means existing tiles + zone overlays only.
      let overrideGuideImage: string | undefined;
      let overrideGuideKind: StreetViewGuideKind | undefined;
      let overrideAspectRatio: string | undefined;
      let overrideSemanticGuide: string | undefined;
      let streetCapture: StreetCaptureResult | null = null;
      let authoredSurfaceClaims: AuthoredSurfaceClaim[] = [];
      if (globeCapture) {
        console.log('[StreetViewPanel] Capturing globe scene from street level...');
        const surfaceRevision = directStreetMode ? authoredSurfaceRevision(currentSurfaceZones.current) : null;
        const [surfaceClaims, captured] = await Promise.all([
          directStreetMode ? getAuthoredSurfaceCaptureClaims(currentSurfaceZones.current) : Promise.resolve([]),
          globeCapture({
            allowEmptyProposal: attachStreetViewContext,
            ...(designShadowTime ? { designShadowTime } : {}),
          }),
        ]);
        if (directStreetMode && surfaceRevision !== authoredSurfaceRevision(currentSurfaceZones.current)) {
          throw new Error('Ground surfaces changed during capture. Capture the current scene again.');
        }
        streetCapture = captured;
        authoredSurfaceClaims = surfaceClaims;
        if (streetCapture) {
          overrideGuideImage = streetCapture.imageBase64;
          overrideGuideKind = streetCapture.kind;
          overrideAspectRatio = streetCapture.aspectRatio;
          overrideSemanticGuide = streetCapture.semanticBase64;
          console.log(`[StreetViewPanel] Street-level capture successful (${streetCapture.kind}, ${streetCapture.aspectRatio}, semantic=${!!streetCapture.semanticBase64})`);
        } else {
          console.warn('[StreetViewPanel] Street-level capture is not ready');
        }
      }

      if (globeCapture && !streetCapture?.direct3d && !overrideGuideImage?.trim()) {
        toast('The street view is still loading. Try again when the scene is visible.');
        return;
      }
      if (directStreetMode && !projectId) {
        toast.error('Save the project before a street render.');
        return;
      }
      if (attachStreetViewContext && !streetCapture?.direct3d) {
        toast.error('Wait for the 3D street view before using Google Street View context.');
        return;
      }

      // Inventory-locked street render: one call through the Direct 3D
      // endpoint with the full pass stack. The server saves both the returned
      // view and any separate AI attempt; neither bypasses visual review.
      if (directStreetMode && projectId && streetCapture?.direct3d) {
        const bundle = streetCapture.direct3d;
        const claims = currentSceneClaims!;
        const directLabel = 'Direct 3D Street';
        const completedPreviews: StreetViewResult[] = [];
        try {
          const directStyle = resolveDirect3DStreetStyle(selectedStyle);
          const archetypeReferences = resolveDirect3DPresentationMode(directStyle) === 'scene'
            ? []
            : await collectDirect3DArchetypeReferences(siteZones, 8, bundle);
          await runImageModelBatch(imageModel, (model) => renderDirect3D(bundle, {
            model,
            style: directStyle,
            projectId,
            community3DClaims: claims,
            authoredSurfaceClaims,
            detailsRevision,
            residualLandscapeClaim: getCurrentResidualLandscapeClaim(siteZones),
            viewMode: 'street',
            ...(attachStreetViewContext ? {
              streetViewContext: {
                latitude: pegmanPosition[1],
                longitude: pegmanPosition[0],
                heading: ((pegmanAngle % 360) + 360) % 360,
              },
              addPeople: includePeople,
              addVehicles: includeVehicles,
            } : {}),
            archetypeReferences,
            customPrompt: attachStreetViewContext ? customPrompt.trim() : [
              includePeople ? 'Include a few pedestrians on existing walking surfaces.' : 'Do not add people.',
              includeVehicles ? 'Include a few vehicles on existing carriageways only.' : 'Do not add vehicles.',
              includePeople ? 'Scale people using nearby doors and storeys. Show natural walking or seated poses with believable ground contact; keep feet visible when the captured framing allows. Respect occlusion by existing trees, buildings and furniture, and keep entrances and crossings readable.' : '',
              customPrompt.trim(),
              'Keep all buildings, facilities, paths and streets in their captured positions.',
            ].filter(Boolean).join(' '),
          }), (direct) => {
            const streetViewContext = direct.diagnostics?.street_view_context;
            const streetViewCaptureDate = streetViewContext
              ? streetViewContext.pano_date ?? null
              : undefined;
            const directResult: StreetViewResult = {
              imageUrl: direct.render.imageUrl,
              prompt: direct.render.prompt,
              model: direct.render.model,
              imageQuality: 'high',
              providerLabel: direct.render.providerLabel,
              reviewWarnings: direct.warnings,
              streetViewCaptureDate,
            };
            const original = direct.providerOriginalRender;
            const originalPreview: StreetViewResult | undefined = original ? {
              imageUrl: resolveApiFileUrl(original.image_url),
              prompt: original.prompt,
              model: original.model,
              imageQuality: original.image_quality,
              providerLabel: 'AI render',
              reviewWarnings: ['AI original — compare its geometry with the clean 3D source.'],
              streetViewCaptureDate,
            } : undefined;
            const sourcePreview: StreetViewResult = {
              imageUrl: direct.sourceImageUrl, prompt: '', providerLabel: 'Original 3D view',
            };
            const showingOriginal = direct.render.savedRender?.id === original?.id && Boolean(original);
            setSavedRendersByImage(previous=>({...previous,
              ...(direct.render.savedRender?{[getRenderImageKey(directResult)]:direct.render.savedRender}:{}),
              ...(original&&originalPreview?{[getRenderImageKey(originalPreview)]:original}:{}),
            }));
            const index = completedPreviews.length;
            completedPreviews.push(directResult);
            if (originalPreview && !showingOriginal) completedPreviews.push(originalPreview);
            completedPreviews.push(sourcePreview);
            setPreviews([...completedPreviews]);
            setSelectedPreviewIndex(index);
            setResult(directResult);
            // The endpoint already saves both outputs. Notify the gallery and
            // mark their preview keys so Save cannot create duplicate records.
            if (direct.render.savedRender) onRenderSaved?.(direct.render.savedRender);
            if (original && !showingOriginal) onRenderSaved?.(original);
            setSavedImageKeys((previous) => new Set([
              ...previous,
              ...(direct.render.savedRender ? [getRenderImageKey(directResult)] : []),
              ...(originalPreview ? [getRenderImageKey(originalPreview)] : []),
            ]));
            if (direct.outcome === 'review_required') {
              toast('Render saved. The 3D view is available for comparison.', { icon: '✓' });
            }
          }, (model, index, total) => setImageProgress(`${index + 1}/${total} · ${imageModelLabel(model)}`), imageModelAvailability);
        } catch (err) {
          const message = getApiErrorMessage(err, 'Direct 3D street render failed.');
          const errorResult: StreetViewResult = {
            imageUrl: createErrorPreviewImage(directLabel, message),
            prompt: '',
            providerLabel: directLabel,
            error: message,
          };
          setPreviews([...completedPreviews, errorResult]);
          if (!completedPreviews.length) {
            setSelectedPreviewIndex(0);
            setResult(errorResult);
          }
          toast.error(`${directLabel} failed`);
        } finally {
          setImageProgress('');
        }
        return;
      }

      // A valid screenshot can still guide a render when auxiliary geometry
      // passes are unavailable. Select this before submission, never as a paid
      // provider retry, and honour the user's engine choice and call count.
      const providers = directStreetMode
        ? imageModelsForChoice(imageModel, imageModelAvailability).map(model => ({
          model, label: `${imageModelLabel(model)} · Image-guided`, imageQuality: 'auto' as const,
        }))
        : imageModelsForChoice('compare-all-three', imageModelAvailability)
          .filter(model => !imageModelUnavailable(imageModelAvailability, model))
          .map(model => ({ model, label: imageModelLabel(model), imageQuality: 'auto' as const }));
      const results: StreetViewResult[] = await Promise.all(providers.map(async (provider) => {
        try {
          const providerResult = await generateStreetView(
            pegmanPosition,
            pegmanAngle,
            siteZones,
            {
              model: provider.model,
              imageQuality: provider.imageQuality,
              previousRenderBase64,
              styleModifier,
              overrideGuideImage,
              guideKind: overrideGuideKind,
              aspectRatio: overrideAspectRatio,
              semanticGuideBase64: overrideSemanticGuide,
              projectId,
              useRealContext: !directStreetMode && useRealContext,
              includePeople,
              includeVehicles,
              customPrompt: customPrompt.trim() || undefined,
            },
          );
          return providerResult
            ? { ...providerResult, model: provider.model, imageQuality: provider.imageQuality, providerLabel: provider.label }
            : {
                imageUrl: createErrorPreviewImage(provider.label, 'The backend returned no image. Check backend logs for provider details.'),
                prompt: '',
                model: provider.model,
                imageQuality: provider.imageQuality,
                providerLabel: provider.label,
                error: 'The backend returned no image.',
              };
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Render failed. Check backend logs for provider details.';
          return {
            imageUrl: createErrorPreviewImage(provider.label, message),
            prompt: '',
            model: provider.model,
            imageQuality: provider.imageQuality,
            providerLabel: provider.label,
            error: message,
          };
        }
      }));

      if (results.length > 0) {
        setPreviews(results);
        const firstSuccessfulIndex = Math.max(0, results.findIndex((preview) => !preview.error));
        setSelectedPreviewIndex(firstSuccessfulIndex);
        setResult(results[firstSuccessfulIndex]);
        if (projectId) {
          Promise.allSettled(
            results
              .filter((preview) => !preview.error)
              .map((preview) => saveStreetViewRender(preview)),
          ).catch(() => undefined);
        }
        const failedLabels = results.filter((preview) => preview.error).map((preview) => preview.providerLabel || preview.model);
        if (failedLabels.length > 0) {
          toast.error(`${failedLabels.join(', ')} failed`);
        }
      } else {
        toast.error('Street view generation failed');
      }
    } catch (err) {
      console.error('[StreetViewPanel] Generation error:', err);
      toast.error('Street view generation failed');
    } finally {
      setIsGenerating(false);
    }
  }, [streetViewPegman, siteZones, generateStreetView, renderDirect3D, directStreetMode, currentSceneClaims, needsCommunity3D, designShadowTime, detailsRevision, selectedStyle, imageModel, imageModelAvailability, useRealContext, attachStreetViewContext, includePeople, includeVehicles, customPrompt, result, globeCapture, projectId, saveStreetViewRender, onRenderSaved, renderBlocked]);

  const handleDownload = useCallback(async () => {
    if (!result?.imageUrl || result.error) return;
    try {
      await downloadImage(result.imageUrl, `siteforge-streetview-${Date.now()}.png`);
    } catch {
      toast.error('Could not download the image. Please try again.');
    }
  }, [result]);

  const handleSave = useCallback(async () => {
    if (!result?.imageUrl || result.error || !projectId) return;
    setSaving(true);
    try {
      await saveStreetViewRender(result, true);
    } catch {
      toast.error('Failed to save');
    } finally {
      setSaving(false);
    }
  }, [result, projectId, saveStreetViewRender]);

  const handleEditRender = useCallback(() => {
    if (!projectId || !result?.imageUrl || result.error) return;
    setLightboxOpen(false);
    setEditTarget(toEditableStreetViewRender(result));
  }, [projectId, result, toEditableStreetViewRender]);

  const handleEditedRenderSaved = useCallback((saved: SavedRender) => {
    const editedResult: StreetViewResult = {
      imageUrl: resolveApiFileUrl(saved.image_url),
      prompt: saved.prompt,
      model: saved.model,
      imageQuality: saved.image_quality,
      providerLabel: 'Edited Street View',
    };
    setResult(editedResult);
    setPreviews((current) => {
      if (selectedPreviewIndex === null) return current;
      return current.map((preview, index) => (
        index === selectedPreviewIndex ? editedResult : preview
      ));
    });
    setSavedImageKeys((prev) => new Set(prev).add(getRenderImageKey(editedResult)));
    setSavedRendersByImage(previous=>({...previous,[getRenderImageKey(editedResult)]:saved}));
    onRenderSaved?.(saved);
  }, [onRenderSaved, selectedPreviewIndex]);

  const handleClose = useCallback(() => {
    setStreetViewPosition(null);
    setStreetViewActive(false);
    setResult(null);
    setIncludeDesignShadows(false);
    setSourcePreview(null);
    setPreviews([]);
    setSelectedPreviewIndex(null);
    setEditTarget(null);
  }, [setStreetViewPosition, setStreetViewActive]);

  // Don't render until Street View mode is active
  if (!streetViewPegman) return null;

  // Pegman mode is active but no pin has been dropped yet — show the "drop a pin" prompt.
  if (!streetViewPegman.position) {
    return (
      <div className="absolute bottom-4 left-1/2 z-40 -translate-x-1/2">
        <div className="street-view-card street-view-card--prompt flex items-center gap-3 rounded-lg px-4 py-3 backdrop-blur-xl">
          <span className="street-view-badge flex h-8 w-8 items-center justify-center rounded-full">
            <Eye size={16} />
          </span>
          <span className="text-sm font-black">
            Click on the map to drop a Street View pin
          </span>
          <button
            onClick={() => setStreetViewActive(false)}
            className="street-view-close-button street-view-close-button--small rounded-full p-1 transition"
            title="Cancel Street View"
          >
            <X size={14} />
          </button>
        </div>
      </div>
    );
  }

  // Full-screen modal when we have a result
  if (result) {
    return (
      <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/60 backdrop-blur-sm">
        <div className="street-view-card relative mx-4 flex max-h-[90dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl shadow-2xl">
          <RenderPanelHeading title="Street View image" icon={<Eye size={16} />} onClose={() => setResult(null)} closeLabel="Close Street View image"
            description={<>Looking {compassLabel(streetViewPegman.angle)}
              {result.streetViewCaptureDate !== undefined && <span className="block">
                Google Street View photo · {result.streetViewCaptureDate ?? 'Date unavailable'}
              </span>}
            </>}>
              {projectId && !result.error && savedRendersByImage[getRenderImageKey(result)] && <AnimateRenderButton projectId={projectId} render={savedRendersByImage[getRenderImageKey(result)]}/>}
              {projectId && (
                <button
                  onClick={handleEditRender}
                  disabled={!!result.error}
                  className="flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-sm font-bold text-black hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
                  title="Edit masked area"
                  aria-label="Edit render"
                >
                  <Wand2 size={14} />
                  Edit Render
                </button>
              )}
              <button
                onClick={handleDownload}
                disabled={!!result.error}
                className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Download size={14} />
                Download PNG
              </button>
              {projectId && (
                <button
                  onClick={handleSave}
                  disabled={saving || !!result.error}
                  className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-600 disabled:opacity-50"
                >
                  <Save size={14} />
                  {saving ? 'Saving...' : result && savedImageKeys.has(getRenderImageKey(result)) ? 'Saved' : 'Save'}
                </button>
              )}
          </RenderPanelHeading>
          <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2">
            <RenderResultCard imageUrl={result.imageUrl} alt={`${result.providerLabel || 'Street view'} render`}
              label={result.providerLabel || 'Street View'} error={result.error} onOpen={() => setLightboxOpen(true)} />
            {(Boolean(result.reviewWarnings?.length) || previews.length > 1) && <RenderMoreOptions>
              <section className="p-3" aria-label="Compare with the original 3D view">
                <h4 className="text-xs font-bold">Compare with the original 3D view</h4>
                {Boolean(result.reviewWarnings?.length) && <ul className="my-2 list-disc space-y-1 pl-4 text-xs text-amber-100">
                  {result.reviewWarnings!.map(warning => <li key={warning}>{warning}</li>)}
                </ul>}
                {previews.length > 1 && <>
                <div className="mt-1 flex items-center justify-between text-xs text-white/75">
                  <span>{previews[selectedPreviewIndex ?? 0]?.providerLabel || 'Choose a render'}</span>
                  <span>{previews.length} views</span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {previews.map((preview, index) => (
                    <button
                      key={`${preview.providerLabel || preview.model || 'preview'}-${index}`}
                      onClick={() => {
                        setSelectedPreviewIndex(index);
                        setResult(preview);
                      }}
                      className={`relative aspect-video overflow-hidden rounded-lg border-2 transition ${
                        preview.error
                          ? 'border-red-400/70 hover:border-red-300'
                          : selectedPreviewIndex === index
                            ? 'border-amber-400 ring-2 ring-amber-400/40'
                            : 'border-white/10 hover:border-white/40'
                      }`}
                      title={preview.error ? `${preview.providerLabel} failed: ${preview.error}` : `${preview.providerLabel} preview`}
                    >
                      <img
                        src={preview.imageUrl}
                        alt={`${preview.providerLabel || `Preview ${index + 1}`} render`}
                        className="h-full w-full object-cover"
                      />
                      <span className="pointer-events-none absolute left-1 top-1 max-w-[calc(100%-0.5rem)] truncate rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        {preview.providerLabel || `Preview ${index + 1}`}
                      </span>
                      {preview.error && (
                        <span className="pointer-events-none absolute bottom-1 left-1 rounded bg-red-500/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
                          Failed
                        </span>
                      )}
                    </button>
                  ))}
                </div>
                </>}
              </section>
            </RenderMoreOptions>}
          </div>
          <div className="shrink-0 space-y-2 border-t border-current/20 px-3 py-2">
            {directStreetMode && <ImageModelSelect value={imageModel} onChange={setImageModel} disabled={isGenerating} availability={imageModelAvailability} />}
            <RenderPrompt value={customPrompt} onChange={setCustomPrompt} disabled={isGenerating} />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button type="button" onClick={handleRotateLeft} className="street-view-icon-button rounded-lg p-2" title="Rotate left 45°">
                  <ArrowLeft size={16} />
                </button>
                <span className="min-w-[40px] text-center text-sm font-medium">{compassLabel(streetViewPegman.angle)}</span>
                <button type="button" onClick={handleRotateRight} className="street-view-icon-button rounded-lg p-2" title="Rotate right 45°">
                  <ArrowRight size={16} />
                </button>
              </div>
              <p id={imageCostId} className="text-xs font-semibold">{costNotice}</p>
              <RenderPrimaryButton onClick={handleGenerate} aria-describedby={imageCostId}
                disabled={isGenerating || isPreviewing || needsCommunity3D || Boolean(renderBlocked)}>
                {isGenerating ? <Loader2 size={14} className="animate-spin" aria-hidden /> : <Eye size={14} aria-hidden />}
                {isGenerating ? 'Rendering…' : 'Re-render Previews'}
              </RenderPrimaryButton>
            </div>
          </div>
        </div>

        {/* Lightbox modal — click image to enlarge */}
        {lightboxOpen && result && (
          <div
            className="fixed inset-0 z-[300] flex items-center justify-center bg-black/85 backdrop-blur-sm"
            onClick={() => setLightboxOpen(false)}
          >
            <div className="relative max-h-[90vh] max-w-[90vw]" onClick={(e) => e.stopPropagation()}>
              <img
                src={result.imageUrl}
                alt="Street view render"
                className="max-h-[85vh] max-w-full rounded-xl object-contain shadow-2xl"
              />
              <div className="absolute bottom-0 left-0 right-0 rounded-b-xl bg-gradient-to-t from-black/80 to-transparent px-4 py-3">
                <p className="text-xs text-white/80 line-clamp-2">{result.prompt}</p>
                <p className="mt-1 text-[10px] text-white/50">
                  {STREET_VIEW_STYLES.find(s => s.id === selectedStyle)?.label || selectedStyle} style
                  {streetViewPegman && ` · ${compassLabel(streetViewPegman.angle)}`}
                </p>
              </div>
              <button
                onClick={() => setLightboxOpen(false)}
                className="absolute top-3 right-3 rounded-full bg-black/60 p-2 text-white/80 hover:bg-black/80 hover:text-white transition"
              >
                <X size={20} />
              </button>
              <button
                type="button"
                onClick={handleDownload}
                className="absolute top-3 right-14 rounded-full bg-black/60 p-2 text-white/80 hover:bg-black/80 hover:text-white transition"
                title="Download"
              >
                <Download size={20} />
              </button>
              {projectId && !result.error && (
                <button
                  type="button"
                  onClick={handleEditRender}
                  className="absolute right-28 top-3 flex items-center gap-2 rounded-full bg-amber-400 px-3 py-2 text-xs font-bold text-black shadow-lg shadow-black/30 ring-1 ring-white/20 transition hover:bg-amber-300"
                  title="Edit masked area"
                  aria-label="Edit render"
                >
                  <Wand2 size={16} />
                  Edit Render
                </button>
              )}
            </div>
          </div>
        )}
        {projectId && editTarget && (
          <RenderEditModal
            projectId={projectId}
            render={editTarget}
            imageUrl={editTarget.image_url}
            onSaved={handleEditedRenderSaved}
            onClose={() => setEditTarget(null)}
          />
        )}
      </div>
    );
  }

  // Floating panel on the map
  return (
    <div className="absolute bottom-4 left-1/2 z-40 flex max-h-[calc(100%_-_2rem)] w-[min(94vw,760px)] -translate-x-1/2 flex-col">
      {needsCommunity3D && (
        <div role="status" className="mb-2 flex flex-wrap items-center justify-center gap-2 rounded-lg bg-amber-50 px-4 py-3 text-center text-xs font-semibold text-amber-950 shadow-lg">
          <span>New or changed objects update automatically before a Direct 3D street render.</span>
          {onPrepareCommunity3D && <button type="button" onClick={onPrepareCommunity3D} className="rounded-full bg-[#c9ff3d] px-3 py-2 font-black text-[#151515]">Retry 3D update</button>}
        </div>
      )}
      {sourcePreview && sourcePreview.position === JSON.stringify(streetViewPegman.position) && sourcePreview.angle === streetViewPegman.angle && (
        <figure className="relative mx-auto mb-2 w-[min(100%,560px)] shrink-0 overflow-hidden rounded-lg bg-black shadow-xl">
          <img src={sourcePreview.imageUrl} alt="Street view 3D preview" className="max-h-[38vh] w-full object-contain" />
          <figcaption className="px-3 py-1 text-center text-xs text-white">Your 3D view · no AI render used</figcaption>
          <button type="button" aria-label="Close 3D preview" onClick={() => setSourcePreview(null)} className="absolute right-2 top-2 rounded bg-black/75 p-2 text-white"><X size={16} /></button>
        </figure>
      )}
      <div className="street-view-card street-view-card--panel flex min-h-0 max-h-[80dvh] flex-col overflow-hidden rounded-lg backdrop-blur-xl">
        <RenderPanelHeading title="Street View" icon={<Eye size={16} />} onClose={handleClose} closeLabel="Close street view">
          <div className="flex items-center gap-1.5" aria-label="Street View direction">
            <button type="button" onClick={handleRotateLeft} className="street-view-icon-button flex h-9 w-9 items-center justify-center rounded-full transition" title="Rotate left 45 degrees">
              <ArrowLeft size={16} />
            </button>
            <span className="street-view-compass flex h-9 min-w-9 items-center justify-center rounded-full px-1 text-xs font-black" aria-label="View heading">
              {compassLabel(streetViewPegman.angle)}
            </span>
            <button type="button" onClick={handleRotateRight} className="street-view-icon-button flex h-9 w-9 items-center justify-center rounded-full transition" title="Rotate right 45 degrees">
              <ArrowRight size={16} />
            </button>
          </div>
        </RenderPanelHeading>
        <div className="min-h-0 overflow-y-auto">
          <div className="space-y-2 px-3 pb-2">
            {directStreetMode && <ImageModelSelect value={imageModel} onChange={setImageModel} disabled={isGenerating} availability={imageModelAvailability} />}
            <RenderStyleChoices exampleView="street" groups={STREET_VIEW_STYLE_GROUPS} styles={STREET_VIEW_STYLES} selectedStyle={selectedStyle}
              onStyle={setSelectedStyle} disabled={isGenerating} />
            <RenderEntourageControls people={includePeople} vehicles={includeVehicles}
              onPeople={setIncludePeople} onVehicles={setIncludeVehicles} disabled={isGenerating} />
            <RenderPrompt value={customPrompt} onChange={setCustomPrompt} disabled={isGenerating} />
            {availableShadowTime && (
              <DesignShadowCaptureOption
                time={availableShadowTime}
                checked={includeDesignShadows}
                disabled={isGenerating || isPreviewing}
                onChange={checked => {
                  setIncludeDesignShadows(checked);
                  setSourcePreview(null);
                }}
              />
            )}
          </div>
          <RenderMoreOptions>
            <div className="space-y-2 px-3 py-2">
              {canUseStreetViewContext && <label className="flex min-h-9 cursor-pointer items-center gap-2 text-xs font-semibold"
                title="Use a nearby panorama to guide details of the existing street">
                <input type="checkbox" checked={useStreetViewContext} disabled={isGenerating}
                  onChange={event => setUseStreetViewContext(event.target.checked)} className="h-4 w-4 shrink-0 accent-amber-400" />
                Use Google Street View context
              </label>}
              {!directStreetMode && <label className="flex min-h-9 cursor-pointer items-center gap-2 text-xs font-semibold">
                <input type="checkbox" checked={useRealContext} onChange={event => setUseRealContext(event.target.checked)}
                  className="h-4 w-4 shrink-0 accent-amber-400" />
                Real site context (Google Street View API)
              </label>}
              {globeCapture && <button type="button" aria-pressed={directStreetMode} disabled={isGenerating || isPreviewing}
                onClick={() => {
                  setDirectStreetMode(value => !value);
                  if (import.meta.env.VITE_SHADOW_STUDY === '1' && includeDesignShadows) setSourcePreview(null);
                }}
                title="Switch between Direct 3D and the classic provider comparison"
                className="min-h-9 rounded-lg border border-white/30 px-3 text-xs font-bold hover:bg-white/10 disabled:opacity-50">
                {directStreetMode ? `✓ Direct 3D · ${imageModel === 'compare-all-three' ? '3 images' : '1 image'}` : 'Classic comparison · 3 images'}
              </button>}
            </div>
          </RenderMoreOptions>
        </div>
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 px-3 py-2">
          <p id={imageCostId} className="text-xs font-semibold">{costNotice}</p>
          <div className="flex flex-wrap items-center gap-2">
            {globeCapture && <button type="button" onClick={() => void previewStreetSource()} disabled={isGenerating || isPreviewing}
              className="street-view-icon-button min-h-11 rounded-full px-3 text-xs font-bold disabled:opacity-50">
              {isPreviewing ? 'Preparing 3D view…' : 'Preview 3D view'}
            </button>}
            <RenderPrimaryButton onClick={handleGenerate} aria-describedby={imageCostId}
              disabled={isGenerating || isPreviewing || needsCommunity3D || Boolean(renderBlocked)}>
              {isGenerating ? <><Loader2 size={16} className="animate-spin" aria-hidden />
                Rendering {directStreetMode ? imageProgress || 'Direct 3D Street' : STREET_VIEW_RENDER_LABEL}</>
                : <><Eye size={16} aria-hidden />Render</>}
            </RenderPrimaryButton>
          </div>
        </div>
      </div>
    </div>
  );
}
