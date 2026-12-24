import { chromium } from '@playwright/test';
import { pathToFileURL } from 'node:url';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
const out = path.resolve(process.argv[2]);
const e = JSON.parse(readFileSync(path.join(out, 'metrics.json'), 'utf8'));
const names = ['Memorial garden', 'Palace parterres', 'Rail promenade', 'Maple pond', 'Prairie playground'];
const rows = e.filter((s) => s.factor === 1 && s.lod === 0);
const count = (n) => n.toLocaleString('en-CA');
function cards(study) {
  return rows
    .map(({ style, shape, pathWidth, triangles, draws }, i) => {
      const variants = e.filter((s) => s.lod === 0 && s.style === style).sort((a, b) => a.factor - b.factor);
      const views = study
        ? [
            ['75-LOD0-orbit', '75%'],
            ['100-LOD0-orbit', '100%'],
            ['125-LOD0-orbit', '125%'],
          ]
        : [
            ['100-LOD0-plan', 'Plan'],
            ['100-LOD0-orbit', 'Oblique'],
            ['100-LOD0-eye', 'Eye level'],
          ];
      return (
        '<section><h2><em>0' +
        (i + 1) +
        '</em>' +
        names[i] +
        ' <span>' +
        shape +
        ' &nbsp; / &nbsp; ' +
        pathWidth +
        ' m paths &nbsp; / &nbsp; ' +
        count(triangles) +
        ' triangles at original size &nbsp; / &nbsp; ' +
        draws +
        ' meshes</span></h2><div>' +
        views
          .map(
            ([suffix, label], j) =>
              '<figure><a href="' +
              style +
              '-' +
              suffix +
              '.png"><img src="' +
              style +
              '-' +
              suffix +
              '.png"></a><figcaption>' +
              label +
              (study ? ' &nbsp; · &nbsp; ' + count(Math.round(variants[j].areaM2)) + ' m²' : '') +
              '</figcaption></figure>',
          )
          .join('') +
        '</div></section>'
      );
    })
    .join('');
}
const header =
  '<meta charset="utf-8"><title>Hybrid RLASM 7.0 · Landscape review</title><style>*{box-sizing:border-box}body{margin:0;padding:24px 36px;background:#fcfbf5;color:#13352c;font:15px Calibri,Arial}main{max-width:1550px;margin:auto}h1,h2{margin:0}h1{font:32px Cambria;letter-spacing:-.6px;margin:8px 0}p{margin:6px 0 12px}b{font-size:12px;letter-spacing:2px;color:#416d5d}section{border-top:1px solid #9fae9c;padding:10px 0 12px}h2{font-size:20px;font-weight:600;margin-bottom:7px}em{font-size:14px;color:#916342;margin-right:12px}span{float:right;font-size:14px;font-weight:400;color:#32554d;line-height:24px}div{display:grid;grid-template-columns:1fr 1fr 1fr;gap:9px}figure{margin:0;position:relative}figcaption{position:absolute;bottom:5px;left:5px;padding:3px 7px;background:#15362aea;color:white;font-size:13px}img{width:100%;display:block}a{color:#164235}</style><main><b>CITY PROMPT &nbsp; / &nbsp; HYBRID RLASM 7.0 &nbsp; / &nbsp; LOCAL TEST</b>';
const browser = await chromium.launch({ channel: 'chrome', headless: true, chromiumSandbox: true });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  for (const study of [false, true]) {
    const name = study ? 'Resizing' : 'Review';
    const body =
      header +
      '<h1>' +
      (study ? 'Rebuilding the landscape at three sizes' : 'Five parks on irregular sites') +
      '</h1><p>Reimported GLBs in Three.js · synthetic parcels on level ground · ' +
      (study
        ? 'Each view is framed to fit. Percentages apply to both dimensions.'
        : 'Original size · camera height 1.65 m above the walk.') +
      ' &nbsp; <a href="' +
      (study ? 'Review' : 'Resizing') +
      '.html">' +
      (study ? 'View designs' : 'Compare sizes') +
      '</a></p>' +
      cards(study) +
      '</main>';
    const file = path.join(out, name + '.html');
    writeFileSync(file, body);
    await page.goto(pathToFileURL(file).href);
    await page.screenshot({ path: path.join(out, name + '.png'), fullPage: true });
  }
} finally {
  await browser.close();
}
