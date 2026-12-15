import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';
import { zlibAsync } from '@gfx/zopfli';
import { encodeZ85, decodeZ85, Z85_ALPHABET } from './z85-codec.mjs';

const DATA_CATALOGUES = /\/src\/data\/(?:buildingArchetypes|openSpaceArchetypes|streetPathArchetypes|nativeParks|nativeStreetPilots|nativeBridgePilots|nativeBridgeRelease|archetypeReferenceAvailability|legoFamilySignatures|validationCatalogue|buildingWalkDoors|cataloguePresentation|classroomExpansion|streetManual|nativeStreetModuleBounds|publicRealmRelease20261023)\.json$/;

const FEATURE_CATALOGUES = /\/src\/features\/(?:parks\/(?:detailCatalogueExtras|recoveredDetails|trafficSafetyCatalogue)|people\/(?:peopleCatalogue|inclusivePeopleCatalogue|peopleAppearancePreviews)|zoningCatalogue\/(?:buildingPrograms|parkPrograms|districtRules|districtGuides|districtBuiltForm))\.json$/;

// Exact additional registries used by the combined student/catalogue handoff.
// Keep this allowlist explicit so unrelated JSON retains Vite's normal exports.
const HANDOFF_CATALOGUES = /\/src\/(?:data\/(?:cataloguePlanningHistory|catalogueTeaching|localTeachingBuildings|classroomStarter|buildingPlacementEdges|catalogueHeroImages|claudeAssetLocalTrial)|features\/(?:legoAssembly\/buildingOnlyContracts|parks\/(?:curbBulbContracts|calgarySafetyCatalogue)|zoningCatalogue\/(?:parkUseRules|planningUseRules)|pickPlace\/(?:publicRealmOwnershipContracts|detailGroundBounds|sectionStreetKitDetails))|components\/viewer\/globe\/publicRealmTrialAssets)\.json$/;

const STATIC_METADATA = /\/src\/(?:data\/(?:archetypeVisualSystem|catalogueBuildingQuantities|catalogueFits|catalogueOctober2026|claudeBuildingRelease|claudeFiveTrial|courtOnlySports|finalFiveBuildingBatch|flexibleParks|localTowerStoreyPrograms|neighborhoodParkV0StickerKit|parkadeFamilyTrial|stickerMethodPilots|transportStandardEntries|aiRenderStylePresets|streetViewStylePresets)|features\/(?:policyPlans\/data\/(?:beltlinePlanIndex|localPlanIndex)|referenceLayers\/calgaryBylawCatalogue))\.json$/;

const SHARED_Z85 = 'virtual:cityprompt-catalogue-z85';

/** Retain all legacy IDs, reference paths and prompts without compiling several
 * megabytes of JSON into JavaScript object literals. Three already ships this
 * small inflater; no additional browser dependency or network request is needed. */
export function packCatalogue(source, { encoding = 'base64' } = {}) {
  return catalogueModule(compress(canonicalBytes(source)), encoding);
}

function canonicalBytes(source) {
  JSON.parse(source); // Reject invalid JSON before emitting a browser module.
  // Strip whitespace only outside strings. Re-stringifying parsed objects loses
  // signed zero, which occurs in authored model offsets and must round-trip.
  const canonical = source.replace(/("(?:\\.|[^"\\])*")|\s+/g, (_match, quoted) => quoted ?? '');
  return Buffer.from(canonical, 'utf8');
}

function compress(bytes) {
  // A fixed set of build-time profiles handles both geometry recipes and prose.
  // Only the smallest stream ships; browser decoding and authored bytes stay exact.
  return [8, 6, 9, 7, 5, 4, 3, 2, 1]
    .flatMap(memLevel => [0, 1].map(strategy => deflateSync(bytes, { level: 9, memLevel, strategy })))
    .reduce((a, b) => b.length < a.length ? b : a);
}

// Only the build pays for Zopfli. It emits the same zlib stream format that
// the existing browser decoder reads. Limit the extra work to large inputs.
async function packForBuild(source) {
  const bytes = canonicalBytes(source);
  let packed = compress(bytes);
  if (bytes.length >= 128 * 1024) {
    const candidate = await zlibAsync(bytes, { numiterations: 3 });
    if (candidate.length < packed.length) packed = Buffer.from(candidate);
  }
  return catalogueModule(packed, 'auto');
}

function catalogueModule(packed, encoding) {
  let decoder = `const bytes = Uint8Array.from(atob(${JSON.stringify(packed.toString('base64'))}), character => character.charCodeAt(0));`;
  let decoderImport = '';
  if (encoding === 'z85' || encoding === 'auto') {
    const padded = new Uint8Array(Math.ceil(packed.length / 4) * 4);
    padded.set(packed);
    const encoded = JSON.stringify(encodeZ85(padded));
    if (encoding === 'auto') {
      const shared = `const bytes = decodeZ85(${encoded},${packed.length});`;
      const sharedImport = `import { decodeZ85 } from '${SHARED_Z85}';\n`;
      if (sharedImport.length + shared.length < decoder.length) {
        decoder = shared;
        decoderImport = sharedImport;
      }
    } else {
      decoder = `// Z85 v1 / RFC32, with an exact unpadded deflate length.
const Z85_ALPHABET = ${JSON.stringify(Z85_ALPHABET)};
const bytes = (${decodeZ85.toString()})(${encoded},${packed.length});`;
    }
  }
  // Validated constant data: discard decoding only when its value is unused.
  return `import { unzlibSync, strFromU8 } from 'three/examples/jsm/libs/fflate.module.js';
${decoderImport}export default /* @__PURE__ */ (() => {
${decoder}
return JSON.parse(strFromU8(unzlibSync(bytes)));
})();`;
}

/** Local runtime trials are DEV-only. Do not ship their discovery receipts or
 * exclusive asset dependencies in a production roster that cannot use them. */
export function productionStarter(source) {
  const roster = JSON.parse(source);
  const trials = roster.entries.filter(entry => entry.status === 'local-pilot-runtime-pending');
  const entries = roster.entries.filter(entry => entry.status !== 'local-pilot-runtime-pending');
  const removed = new Set(trials.flatMap(entry => entry.dependencies ?? []));
  const retained = new Set(entries.flatMap(entry => entry.dependencies ?? []));
  return JSON.stringify({ ...roster, entries, dependencies: roster.dependencies.filter(dep =>
    !removed.has(dep.id) || retained.has(dep.id)) });
}

/** The canonical generator emits JSON plus one fixed discovery filter. Only
 * accept that exact format: a future generator change needs a reviewed codec,
 * rather than silently losing an export or changing activation behavior. */
export function packPublishedBuildingCatalogue(input) {
  const source = input.replace(/\r\n?/g, '\n');
  const prefix = "// Generated by python -m tools.catalogue_promotion sync. Edit library.json.\nimport type { PlaceAsset } from './assetRegistry';\n\nexport const CATALOGUE_BUILDING_ASSETS: PlaceAsset[] = ";
  const suffix = ";\n\nexport const PUBLISHED_BUILDING_ASSETS = CATALOGUE_BUILDING_ASSETS.filter(\n  (asset): asset is PlaceAsset & { readiness: 'ready' } => asset.readiness === 'ready',\n);\n";
  if (!source.startsWith(prefix) || !source.endsWith(suffix)) {
    throw new Error('Unsupported generated building catalogue; review export semantics before packing');
  }
  const data = source.slice(prefix.length, -suffix.length);
  if (!Array.isArray(JSON.parse(data))) throw new Error('Expected generated building catalogue array');
  return packCatalogue(data, { encoding: 'auto' }).replace('export default ', 'export const CATALOGUE_BUILDING_ASSETS = ')
    + "\nexport const PUBLISHED_BUILDING_ASSETS = CATALOGUE_BUILDING_ASSETS.filter(asset => asset.readiness === 'ready');";
}

export function packedCatalogue() {
  return {
    name: 'cityprompt-packed-catalogue',
    apply: 'build',
    enforce: 'post',
    resolveId(id) {
      return id === SHARED_Z85 ? fileURLToPath(new URL('./z85-codec.mjs', import.meta.url)) : null;
    },
    async transform(_code, id) {
      const filename = id.replaceAll('\\', '/');
      if (filename.endsWith('/src/features/pickPlace/publishedBuildingAssets.ts')) {
        return { code: packPublishedBuildingCatalogue(readFileSync(id, 'utf8')), map: null };
      }
      if (!DATA_CATALOGUES.test(filename) && !FEATURE_CATALOGUES.test(filename) && !HANDOFF_CATALOGUES.test(filename) && !STATIC_METADATA.test(filename)) return null;
      const source = readFileSync(id, 'utf8');
      return { code: await packForBuild(filename.endsWith('/src/data/classroomStarter.json')
        ? productionStarter(source) : source), map: null };
    },
  };
}
