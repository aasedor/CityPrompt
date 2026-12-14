import test from 'node:test';
import assert from 'node:assert/strict';
import postcss from 'postcss';
import config from '../postcss.config.js';

test('map stylesheet keeps navigation, attribution and mixed selectors', async () => {
  const css = [
    '.mapboxgl-ctrl-attrib, .mapboxgl-popup { color: blue }',
    'a.mapboxgl-ctrl-logo { display: block }',
    '.mapboxgl-ctrl button.mapboxgl-ctrl-zoom-in { background: red }',
    '.mapboxgl-ctrl button.mapboxgl-ctrl-fullscreen { color: green }',
    '.mapboxgl-popup-tip { width: 1em }',
  ].join('\n');
  const processor = postcss(config.plugins.filter(p => p.postcssPlugin === 'omit-unused-mapbox-controls'));
  const map = await processor.process(css, { from: 'node_modules/mapbox-gl/dist/mapbox-gl.css' });
  assert.match(map.css, /ctrl-logo/);
  assert.match(map.css, /zoom-in/);
  assert.match(map.css, /ctrl-attrib, .mapboxgl-popup/);
  assert.doesNotMatch(map.css, /fullscreen|popup-tip/);
  const other = await processor.process(css, { from: 'src/overrides.css' });
  assert.equal(other.css, css);
});
