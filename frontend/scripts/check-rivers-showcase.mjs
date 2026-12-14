// Verify the optional public exhibit before putting it on the classroom origin.
// Never copy an authoring workspace, job ledger or API reference into the site.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export function verifyExhibit(directory, hashes) {
  const expected = new Set(Object.keys(hashes));
  let bytes = 0;
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isFile() || !expected.delete(entry.name)) {
      throw new Error('Unexpected file or link in showcase: ' + entry.name);
    }
    const data = readFileSync(join(directory, entry.name));
    const digest = createHash('sha256').update(data).digest('hex');
    if (digest !== hashes[entry.name]) throw new Error('Changed showcase file: ' + entry.name);
    bytes += data.length;
  }
  if (expected.size) throw new Error('Missing showcase files: ' + [...expected].join(', '));
  return bytes;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const directory = process.argv[2] || join(process.env.CITYPROMPT_PUBLIC_DIR || 'public', 'showcase', 'rivers-v1');
  const hashes = JSON.parse(readFileSync(new URL('rivers-showcase.sha256.json', import.meta.url), 'utf8'));
  const bytes = verifyExhibit(directory, hashes);
  console.log('Verified ' + Object.keys(hashes).length + ' Rivers District files (' + bytes + ' bytes).');
}
