import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createHash } from 'node:crypto';
import { verifyExhibit } from './check-rivers-showcase.mjs';

test('the release list covers every stop and only contains public file types', () => {
  const hashes = JSON.parse(readFileSync(new URL('rivers-showcase.sha256.json', import.meta.url), 'utf8'));
  const stops = 'hall boarding coach station passage game festival pool sky mews hill market riff bow fort'.split(' ');
  for (const key of stops) {
    for (const file of ['cp12-' + key + '.html', key + '-0.jpg', key + '-1.jpg']) assert.ok(hashes[file]);
  }
  for (const key of ['skyline.jpg', 'ready.json', 'calgary-next.html', 'study.html']) assert.ok(hashes[key]);
  for (const key of Object.keys(hashes)) assert.match(key, /^(?:ready\.json|[a-z0-9-]+\.(html|jpg))$/);
});

test('refuse missing, altered and unexpected files in a public package', t => {
  const directory = mkdtempSync(join(tmpdir(), 'rivers-exhibit-'));
  t.after(() => rmSync(directory, { recursive: true }));
  const hashes = { 'ready.json': createHash('sha256').update('{}').digest('hex') };
  assert.throws(() => verifyExhibit(directory, hashes), /Missing/);
  writeFileSync(join(directory, 'ready.json'), '[]');
  assert.throws(() => verifyExhibit(directory, hashes), /Changed/);
  writeFileSync(join(directory, 'ready.json'), '{}');
  assert.equal(verifyExhibit(directory, hashes), 2);
  writeFileSync(join(directory, 'private.json'), '[]');
  assert.throws(() => verifyExhibit(directory, hashes), /Unexpected/);
});
