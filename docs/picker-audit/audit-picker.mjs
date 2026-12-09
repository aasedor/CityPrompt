import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const out = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(out, '../..');
const frontend = path.join(repo, 'frontend');
const require = createRequire(path.join(frontend, 'package.json'));
const { build } = require('esbuild');
const publicRoot = path.join(frontend, 'public');
const previousPreview = process.env.CITYPROMPT_PICKER_PREVIEW_DIR
  ?? path.join(repo, 'artifacts', 'jan2027-test', 'production-design-verified');
const read = filename => fs.readFileSync(filename, 'utf8');
const sourcePath = file => path.join(frontend, 'src', file);

const source = read(sourcePath('features/pickPlace/CanonicalCatalogueCard.tsx'));
const thumbnail = source.match(/  const thumbnail = pickerHeroImage\([\s\S]*?\);/)?.[0];
const imageSources = source.match(/  const imageSources = [^\n]+/)?.[0];
if (!thumbnail || !imageSources) throw Error('Current card image logic was not found');

function relativeImage(url) {
  if (!/^\/(?!\/)/.test(url)) return '';
  const relative = url.slice(1).split(/[?#]/, 1)[0];
  if (relative.split('/').includes('..')) return '';
  return relative;
}

function imageSignature(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'))) return 'png';
  if (bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'))) return 'jpeg';
  if (bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return '';
}

const fileCache = new Map();
function inspect(root, url) {
  if (!url) return { state: 'no URL' };
  const relative = relativeImage(url);
  if (!relative) return { state: 'external or invalid URL' };
  if (/^archetypes\/(parks_plazas|parks-plazas|streets_pathways|streets-pathways)\//.test(relative)) {
    return { state: 'legacy image root, uninspected' };
  }
  const filename = path.join(root, ...relative.split('/'));
  if (!fileCache.has(filename)) {
    let result;
    try {
      const bytes = fs.readFileSync(filename);
      const format = imageSignature(bytes);
      const lfsPointer = bytes.toString('ascii', 0, 43).startsWith('version https://git-lfs.github.com/spec/v1');
      result = {
        state: format ? 'image' : lfsPointer ? 'LFS pointer' : 'non-image bytes',
        format,
        size: bytes.length,
        sha256: createHash('sha256').update(bytes).digest('hex'),
      };
    } catch (error) {
      result = { state: error.code === 'ENOENT' ? 'missing' : 'unreadable' };
    }
    fileCache.set(filename, result);
  }
  return fileCache.get(filename);
}

function usableImageRoot(url) {
  return relativeImage(url ?? '').startsWith('archetypes/buildings/');
}

function pickerStyle(url, override, runtimeThumbnail, photo, variant) {
  if (!url) return 'No resolved image';
  const relative = relativeImage(url);
  if (relative.startsWith('archetypes/buildings/classroom-heroes/')) return 'Classroom hero render';
  if (relative.startsWith('validation-assets/')) return 'Validation review image';
  if (relative.startsWith('archetypes/buildings/') && /\/variant_\d+\.(png|jpe?g|webp)$/i.test(relative)) return 'Archetype variant image';
  if (url === runtimeThumbnail && !override) return 'Registered model artwork or thumbnail';
  if (url === photo && !override) return 'Catalogue photograph';
  if (url === variant && !override) return 'Variant artwork';
  return 'Other curated or published image';
}

const renderName = sourcePath('components/viewer/globe/direct3dArchetypeReferences.ts');
const instrumented = {
  name: 'expose-current-reference-resolver-for-read-only-audit',
  setup(builder) {
    builder.onLoad({ filter: /[/\\]direct3dArchetypeReferences\.ts$/ }, args => {
      if (path.resolve(args.path) !== renderName) return;
      return {
        contents: `${read(args.path)}\nexport { collectCandidates, FAMILIES, BUILDINGS, findEntry, findVariant, normalizeId, stripCardVariantSuffix };\n`,
        loader: 'ts',
        resolveDir: path.dirname(args.path),
      };
    });
  },
};

async function productionCatalog(trial) {
  const bundle = await build({
    stdin: {
      contents: `
        export { CANONICAL_CHOICES, CLASSROOM_CHOICES, filterCanonicalChoices, canonicalDrawing } from '@/features/pickPlace/canonicalCatalogue';
        export { PICKER_HERO_IMAGES } from '@/features/pickPlace/pickerHeroImages';
        export { pickerCategory, PICKER_CATEGORIES } from '@/features/pickPlace/pickerCategories';
        export { cataloguePresentationFor } from '@/features/pickPlace/cataloguePresentation';
        export { placementProperties } from '@/features/pickPlace/catalogue';
        export { collectCandidates, FAMILIES, BUILDINGS, findEntry, findVariant, normalizeId, stripCardVariantSuffix } from '@/components/viewer/globe/direct3dArchetypeReferences';
        import { pickerHeroImage } from '@/features/pickPlace/pickerHeroImages';
        export function sourcesFor(choice, placement, variant) {
          const { option } = choice;
          ${thumbnail}
          ${imageSources}
          return {thumbnail, imageSources};
        }
      `,
      loader: 'ts',
      resolveDir: frontend,
    },
    absWorkingDir: frontend,
    tsconfig: path.join(frontend, 'tsconfig.json'),
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    define: {
      'import.meta.env': '{}',
      'import.meta.env.DEV': 'false',
      'import.meta.env.PROD': 'true',
      'import.meta.env.MODE': '"production"',
      'import.meta.env.BASE_URL': '"/"',
      'import.meta.env.VITE_CLAUDE_FIVE_TRIAL': JSON.stringify(String(trial)),
    },
    plugins: [instrumented],
  });
  return import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
}

function referenceTier(runtime, properties, candidate) {
  if (!candidate?.imageUrl) return 'No nominated reference';
  const base = runtime.stripCardVariantSuffix(runtime.normalizeId(properties.development_archetype_id ?? properties.archetype_id));
  const requested = runtime.normalizeId(properties.development_selected_variant_id ?? properties.generation_style_input?.archetypeId ?? base);
  const entry = runtime.findEntry(runtime.BUILDINGS, base) ?? runtime.findEntry(runtime.BUILDINGS, requested);
  const variant = runtime.findVariant(entry, requested);
  const image = candidate.imageUrl;
  if (variant && runtime.FAMILIES[requested]?.elevationUrl === image) return 'Exact variant elevation';
  if (variant?.thumbnailUrl === image) return 'Exact variant thumbnail';
  if (runtime.FAMILIES[base]?.elevationUrl === image) return 'Parent elevation';
  if (entry?.thumbnailUrl === image) return 'Parent archetype thumbnail';
  return 'Other registered elevation';
}

const models = new Map();
for (const trial of [false, true]) {
  const runtime = await productionCatalog(trial);
  const starter = runtime.filterCanonicalChoices('building', '', '', runtime.CLASSROOM_CHOICES);
  const explore = runtime.filterCanonicalChoices('building', '', '', runtime.CANONICAL_CHOICES);
  for (const collection of [starter, explore]) {
    for (const choice of collection) {
      const variants = new Set([
        ...choice.placements.map(placement => placement.model.variantId),
        ...(choice.option.variants ?? []).map(variant => variant.id),
      ]);
      if (!variants.size) variants.add('');
      for (const id of variants) {
        const variant = choice.option.variants?.find(row => row.id === id);
        const placement = choice.placements.find(row => row.model.variantId === id);
        const key = JSON.stringify([choice.id, id, placement?.id]);
        let model = models.get(key);
        if (!model) {
          const { thumbnail, imageSources: sources } = runtime.sourcesFor(choice, placement, variant);
          const effective = sources.find(url => inspect(publicRoot, url).state === 'image') ?? '';
          const sourceIndex = sources.indexOf(effective);
          const properties = placement ? runtime.placementProperties(placement) : runtime.canonicalDrawing({ choice, variant }).properties;
          const [candidate] = runtime.collectCandidates([{ id: 'read-only-audit-zone', name: '', zone_type: 'building', properties }]);
          const reference = candidate?.imageUrl ?? '';
          const referenceLocal = inspect(publicRoot, reference);
          const referencePreviousPreview = inspect(previousPreview, reference);
          const registeredArtwork = properties.development_archetype_image ?? '';
          const registeredLocal = inspect(publicRoot, registeredArtwork);
          const title = choice.groupedVariants ? choice.option.label : runtime.cataloguePresentationFor(placement?.id)?.label ?? placement?.label ?? choice.option.label;
          const categoryId = runtime.pickerCategory(choice);
          model = {
            choice: choice.id,
            category: runtime.PICKER_CATEGORIES.find(category => category.id === categoryId)?.label ?? categoryId,
            title,
            base: choice.option.id,
            variant: id,
            asset: placement?.id ?? '',
            revision: placement?.model.revision ?? '',
            profiles: new Set(),
            pickerPrimary: thumbnail,
            pickerPrimaryState: inspect(publicRoot, thumbnail).state,
            pickerAttemptOrder: sources.join(' | '),
            pickerEffective: effective,
            pickerState: sourceIndex === 0 ? 'Primary image' : sourceIndex > 0 ? 'Image-load fallback' : 'No usable local image',
            pickerStyle: pickerStyle(effective, runtime.PICKER_HERO_IMAGES[placement?.id], placement?.thumbnail, choice.option.photoUrl, variant?.thumbnailUrl),
            pickerRoot: effective ? (usableImageRoot(effective) ? 'Canonical building root' : 'Outside canonical building root') : '',
            pickerPreviewState: inspect(previousPreview, effective).state,
            renderBase: properties.development_archetype_id ?? properties.archetype_id ?? '',
            renderRequestedVariant: properties.development_selected_variant_id ?? properties.generation_style_input?.archetypeId ?? '',
            renderIdentity: candidate?.selectedId ?? '',
            renderUrl: reference,
            renderTier: referenceTier(runtime, properties, candidate),
            renderLocalState: referenceLocal.state,
            renderPreviewState: referencePreviousPreview.state,
            renderPreviewMatches: referenceLocal.state === 'image' && referencePreviousPreview.state === 'image'
              ? (referenceLocal.sha256 === referencePreviousPreview.sha256 ? 'yes' : 'no') : '',
            renderRoot: reference ? (usableImageRoot(reference) ? 'Canonical building root' : 'Outside canonical building root') : '',
            renderRegisteredArtwork: registeredArtwork,
            renderRegisteredArtworkState: registeredLocal.state,
            renderRegisteredArtworkSha256: registeredLocal.sha256 ?? '',
          };
          models.set(key, model);
        }
        model.profiles.add(trial ? 'Production, trial enabled' : 'Production default');
      }
    }
  }
  console.log(`Production trial=${trial}. Unique picker cards: ${new Set(starter.map(choice => choice.id)).size}. Starter and Explore share array: ${runtime.CLASSROOM_CHOICES === runtime.CANONICAL_CHOICES}.`);
}

const rows = [...models.values()].sort((a, b) => a.category.localeCompare(b.category) || a.title.localeCompare(b.title)).map(row => ({ ...row, profiles: [...row.profiles].join(' | ') }));
const columns = {
  choice: 'Picker choice ID', category: 'Picker category', title: 'Card title', base: 'Catalogue archetype ID',
  variant: 'Variant ID', asset: 'Placement ID', revision: 'Model revision', profiles: 'Production availability',
  pickerPrimary: 'Primary picker URL', pickerPrimaryState: 'Primary picker file', pickerAttemptOrder: 'Picker URL attempt order',
  pickerEffective: 'First usable local picker URL', pickerState: 'Picker resolution', pickerStyle: 'Image source type',
  pickerRoot: 'Picker image root', pickerPreviewState: 'Previous preview picker asset',
  renderBase: 'Saved render archetype', renderRequestedVariant: 'Saved render variant', renderIdentity: 'Resolved render identity',
  renderUrl: 'Render candidate URL', renderTier: 'Reference selection tier', renderLocalState: 'Hydrated reference file',
  renderPreviewState: 'Previous preview reference file', renderPreviewMatches: 'Previous preview reference SHA-256 matches',
  renderRoot: 'Reference image root',
  renderRegisteredArtwork: 'Saved placement artwork URL',
  renderRegisteredArtworkState: 'Saved placement artwork file',
  renderRegisteredArtworkSha256: 'Saved placement artwork SHA-256',
};
function writeCsv(name, keys) {
  const quote = content => {
    const string = String(content ?? '');
    return /[,\r\n"]/.test(string) ? `"${string.replaceAll('"', '""')}"` : string;
  };
  const lines = [keys.map(key => quote(columns[key])).join(','),
    ...rows.map(row => keys.map(key => quote(row[key])).join(','))];
  fs.writeFileSync(path.join(out, name), lines.join('\r\n') + '\r\n');
}
const keys = Object.keys(columns);
writeCsv('picker-images.csv', keys.filter(key => !key.startsWith('render')));
writeCsv('render-references.csv', keys.filter(key => !key.startsWith('picker')));
const summarize = key => Object.fromEntries([...Map.groupBy(rows, row => row[key])].map(([value, records]) => [value, records.length]));
const summary = {
  checkout: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim(),
  auditedVariants: rows.length,
  productionDefault: rows.filter(row => row.profiles.includes('Production default')).length,
  trialEnabledOnly: rows.filter(row => !row.profiles.includes('Production default')).length,
  pickerState: summarize('pickerState'), pickerStyle: summarize('pickerStyle'), pickerRoot: summarize('pickerRoot'),
  renderTier: summarize('renderTier'), renderLocalState: summarize('renderLocalState'), renderPreviewState: summarize('renderPreviewState'),
  renderPreviewMatches: summarize('renderPreviewMatches'),
  resolution: 'Current source evaluated with production definitions. Local and prior preview asset files checked by signature. Final production URLs and live render requests were not exercised.',
};
fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
