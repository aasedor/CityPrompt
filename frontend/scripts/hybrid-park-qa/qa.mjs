import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const out = path.resolve(process.argv[2]);
const pilot = process.argv.includes('--pilot');
mkdirSync(out, { recursive: true });
const script = (
  await build({
    entryPoints: [path.join(here, 'inspect.ts')],
    define: {
      'import.meta.env': JSON.stringify({ DEV: false, PROD: false, BASE_URL: '/' }),
      'process.env.NODE_ENV': '"production"',
    },
    write: false,
    format: 'iife',
    minify: true,
    alias: { '@': path.join(root, 'src') },
    bundle: true,
  })
).outputFiles[0].text;
const browser = await chromium.launch({ channel: 'chrome', headless: !process.argv.includes('--headed'), chromiumSandbox: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
  const errors = [];
  page.on('pageerror', (e) => {
    console.error(e);
    errors.push(e.message);
  });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.route('**/*', (r) => r.abort());
  await page.setContent('<style>body{margin:0}</style>');
  await page.addScriptTag({ content: script });
  const rows = [];
  for (let i = 0; i < (pilot ? 1 : 5); i++)
    for (const factor of [1, 0.75, 1.25])
      for (const lod of [0, 1, 2, 3]) {
        const { metrics, file, zone } = await page.evaluate(
          (args) => globalThis.build(...args),
          [i, factor, lod],
        );
        const name = metrics.style + '-' + Math.round(factor * 100);
        const stem = path.join(out, name);
        writeFileSync(stem + '-LOD' + lod + '.glb', Buffer.from(file, 'base64'));
        if (lod === 0) writeFileSync(stem + '.json', JSON.stringify(zone, null, 2));
        if (lod === 0 || factor === 1)
          for (const view of lod === 0 && factor === 1 ? ['orbit', 'eye', 'plan'] : ['orbit']) {
            const data = await page.evaluate((v) => globalThis.show(v), view);
            writeFileSync(stem + '-LOD' + lod + '-' + view + '.png', Buffer.from(data, 'base64'));
          }
        rows.push(metrics);
        if (lod === 0)
          console.log(name, metrics.beds, 'beds', metrics.triangles, 'triangles', metrics.draws, 'draws');
        writeFileSync(path.join(out, 'metrics.json'), JSON.stringify(rows, null, 2));
      }
  writeFileSync(
    path.join(out, 'metrics.csv'),
    [
      Object.keys(rows[0]).join(','),
      ...rows.map((row) =>
        Object.values(row)
          .map((v) => JSON.stringify(v))
          .join(','),
      ),
    ].join('\n'),
  );
  writeFileSync(
    path.join(out, 'chrome.json'),
    JSON.stringify({ version: browser.version(), gpu: rows[0].gpu, errors }, null, 2),
  );
  if (errors.length) throw Error(errors.join('\n'));
} finally {
  await browser.close();
}
