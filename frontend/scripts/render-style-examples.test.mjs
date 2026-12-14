import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const directory = process.env.CITYPROMPT_PUBLIC_DIR
  ? pathToFileURL(resolve(process.env.CITYPROMPT_PUBLIC_DIR, 'render-style-examples') + '/')
  : new URL('../public/render-style-examples/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('manifest.json', directory), 'utf8'));

function verifyGuideImage(entry, location) {
  const bytes = readFileSync(new URL(entry.file, location));
  assert.equal(bytes.toString('ascii', 8, 12), 'WEBP');
  assert.equal(createHash('sha256').update(bytes).digest('hex'), entry.previewSha256);
  assert.match(entry.originalSha256, /^[a-f0-9]{64}$/);
}

test('saved render examples retain the recorded PNGs and their original 3D sources', () => {
  assert.equal(manifest.schema, 'cityprompt.render-style-examples@1');
  assert.deepEqual(manifest.examples.map(example => example.style_id), ['photomontage', 'watercolour', 'charcoal']);
  for (const example of manifest.examples) {
    assert.deepEqual(example.files.map(file => file.role), ['output', 'source']);
    for (const file of example.files) {
      assert.equal(file.file, `${example.style_id}-${file.role}.png`);
      const bytes = readFileSync(fileURLToPath(new URL(file.file, directory)));
      assert.equal(bytes.length, file.bytes);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256);
      assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
      assert.ok(bytes.readUInt32BE(16) > 0 && bytes.readUInt32BE(20) > 0);
    }
  }
});

test('every style-guide thumbnail and source matches its reviewed render receipt', () => {
  const guideDirectory = new URL('guide/', directory);
  const guide = JSON.parse(readFileSync(new URL('manifest.json', guideDirectory), 'utf8'));
  assert.equal(guide.version, 1);
  assert.equal(new Set(guide.styles.map(style => style.id)).size, 25);
  for (const entry of guide.styles) {
    assert.equal(entry.file, entry.id + '.webp');
    assert.equal(entry.model, 'gpt-image-2.6-sunburst');
    assert.ok(guide.sources[entry.cameraSource]);
    assert.match(entry.receiptSha256, /^[a-f0-9]{64}$/);
  }
  for (const entry of [...guide.styles, ...Object.values(guide.sources)]) {
    verifyGuideImage(entry, guideDirectory);
  }
});

test('aerial examples use their own verified views and cover the style inventory when complete', () => {
  const aerial = JSON.parse(readFileSync(new URL(
    '../src/components/viewer/aerialRenderStyleExamples.json', import.meta.url,
  ), 'utf8'));
  const guideDirectory = new URL('guide/', directory);
  const aerialDirectory = new URL('aerial/', guideDirectory);
  const guide = JSON.parse(readFileSync(new URL('manifest.json', guideDirectory), 'utf8'));
  const known = new Set(guide.styles.map(entry => entry.id));
  const aerialIds = new Set(aerial.styles.map(entry => entry.id));
  const planStyles = new Set(['site-plan', 'site-plan-photo', 'blueprint', 'site-plan-watercolor']);

  assert.equal(aerial.schema, 'cityprompt.aerial-render-style-examples@1');
  assert.ok(['partial', 'complete'].includes(aerial.coverage));
  assert.equal(aerialIds.size, aerial.styles.length);
  if (aerial.coverage === 'complete') assert.deepEqual(aerialIds, known);
  for (const entry of aerial.styles) {
    assert.ok(known.has(entry.id));
    assert.equal(entry.file, entry.id + '.webp');
    assert.equal(entry.model, 'gpt-image-2.6-sunburst');
    assert.equal(aerial.sources[entry.cameraSource]?.viewType, planStyles.has(entry.id) ? 'plan' : 'aerial');
    assert.match(entry.receiptSha256, /^[a-f0-9]{64}$/);
    verifyGuideImage(entry, aerialDirectory);
  }
  for (const source of Object.values(aerial.sources)) {
    assert.match(source.file, /^[a-z0-9-]+\.webp$/);
    assert.ok(source.label.trim());
    verifyGuideImage(source, aerialDirectory);
  }
});
