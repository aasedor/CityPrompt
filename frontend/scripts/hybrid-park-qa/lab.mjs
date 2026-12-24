import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createServer } from 'node:http';
import path from 'node:path';
import postcss from 'postcss';
import tailwind from 'tailwindcss';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const out = path.resolve(process.argv[2]);
mkdirSync(out, { recursive: true });
const script = (
  await build({
    entryPoints: [path.join(here, 'lab.tsx')],
    define: {
      'import.meta.env': JSON.stringify({ DEV: false, PROD: true, BASE_URL: '/' }),
      'process.env.NODE_ENV': '"production"',
    },
    write: false,
    format: 'iife',
    jsx: 'automatic',
    minify: true,
    alias: { '@': path.join(root, 'src') },
    bundle: true,
  })
).outputFiles[0].text;
const { css } = await postcss([
  tailwind({
    content: [
      './src/features/designCreator/**/*.{tsx,ts}',
      './src/features/projects/StudioControls.tsx',
      './scripts/hybrid-park-qa/lab.tsx',
    ],
  }),
]).process(readFileSync('src/index.css', 'utf8'), { from: undefined });
const pageText =
  '<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>City Prompt | Local parks</title><style>' +
  css +
  '</style></head><body><div id="root"></div><script>' +
  script.replaceAll('</script', '<\\/script') +
  '</script></body></html>';
writeFileSync(path.join(out, 'Local-park-studio.html'), pageText);
const server = createServer((req, res) => {
  if (req.url === '/') {
    res.setHeader('Content-Type', 'text/html;charset=utf-8');
    res.end(pageText);
  } else {
    res.writeHead(204);
    res.end();
  }
});
await new Promise((resolve) => server.listen(5174, '127.0.0.1', resolve));
const browser = await chromium.launch({ channel: 'chrome', headless: !process.argv.includes('--headed'), chromiumSandbox: true });
const errors = [],
  rows = [];
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1040 } });
  page.setDefaultTimeout(8500);
  page.on('pageerror', (e) => {
    errors.push(e.message);
    console.log(e.message.slice(0, 250));
  });
  page.on('console', (m) => {
    if (m.type() === 'error') {
      errors.push(m.text());
      console.error(m.text().slice(0, 250));
    }
  });
  await page.route('**/*', (route) =>
    new URL(route.request().url()).hostname === '127.0.0.1' ? route.continue() : route.abort(),
  );
  await page.goto('http://127.0.0.1:5174');
  const cases = await page.evaluate(() => globalThis.surveys);
  const click = async (name) => page.getByRole('button', { name, exact: true }).click();
  const read = () =>
    page.evaluate(() => JSON.parse(localStorage.getItem('cp:hybrid-landscape-local:1') || '[]'));
  const open = async (i) => {
    await click('Close create a park');
    await page.locator('[data-saved="' + i + '"]').click();
  };
  for (const [i, c] of cases.entries()) {
    if (i) await click('Create a park');
    await click('Draw park boundary on map');
    const grid = page.locator('svg[aria-label="Local survey grid"]');
    const bounds = await grid.boundingBox();
    for (const [x, z] of [...c.vertices, c.vertices[0]])
      await page.mouse.click(bounds.x + (x + 6) * 6, bounds.y + (z + 6) * 6);
    await click(c.name);
    await page.locator('canvas').first().waitFor({ state: 'visible' });
    for (const f of [75, 125, 100]) {
      await click(f + '%');
      const text = await page.getByText(/Drawn park ·/).innerText();
      if (
        !(
          (await page.getByRole('button', { name: f + '%', exact: true }).getAttribute('aria-pressed')) ===
          'true'
        )
      )
        throw Error('Scale not selected');
      await page.waitForTimeout(290);
      if (f === 100) await page.screenshot({ path: path.join(out, c.style + '-creator.png') });
      rows.push({ style: c.style, scale: f, readout: text });
    }
    await click('Place park');
    await page.locator('[data-saved="' + i + '"]').waitFor();
    const saved = await read();
    if (
      saved.length !== i + 1 ||
      saved[i].coordinates.length !== c.vertices.length ||
      saved[i].properties.studio_design.hybrid7 !== c.style
    )
      throw Error('Park state mismatch');
    await page.reload();
    await open(i);
    await page.getByText('This design fits your drawn site', { exact: false }).first().waitFor();
    await click('75%');
    await click('Update park');
    await page.locator('[data-saved="' + i + '"]').waitFor();
    const edited = await read();
    if (
      edited.length !== saved.length ||
      Math.abs(
        (edited[i].coordinates[1][0] - edited[i].coordinates[0][0]) /
          (saved[i].coordinates[1][0] - saved[i].coordinates[0][0]) -
          0.75,
      ) > 1e-6
    )
      throw Error('Wrong saved outline');
    console.log('Passed', c.style);
  }
  writeFileSync(
    path.join(out, 'browser.json'),
    JSON.stringify({ errors, rows, saved: await read() }, null, 2),
  );
  const offline = await browser.newPage({ viewport: { width: 1380, height: 950 } });
  offline.on('pageerror', (e) => errors.push(e.message));
  await offline.goto(pathToFileURL(path.join(out, 'Local-park-studio.html')).href);
  await offline.getByRole('button', { name: 'Draw park boundary on map' }).waitFor({ timeout: 9000 });
  await offline.getByRole('button', { name: 'Close create a park' }).click();
  await offline.getByRole('button', { name: /Long dogleg/ }).click();
  await offline.getByRole('button', { name: 'Rail promenade', exact: true }).click();
  await offline.locator('canvas').first().waitFor({ timeout: 9000 });
  await offline.getByRole('button', { name: '125%', exact: true }).click();
  const download = offline.waitForEvent('download', { timeout: 9500 });
  await offline.getByRole('button', { name: 'GLB', exact: true }).click();
  await (await download).saveAs(path.join(out, 'download.glb'));
  console.log('Standalone page and manual GLB download passed');
  if (errors.length) throw Error(errors.join('\n').slice(0, 500));
} catch (e) {
  const page = browser.contexts()[0]?.pages()[0];
  if (page) {
    await page.screenshot({ path: path.join(out, 'failure.png') });
    console.log((await page.locator('body').innerText()).slice(0, 680));
  }
  throw e;
} finally {
  server.close();
  server.closeAllConnections();
  await Promise.all(browser.contexts().map((context) => context.close()));
  await browser.close();
}
