import autoprefixer from 'autoprefixer';
import tailwindcss from 'tailwindcss';

const omitUnusedMapboxControls = {
  postcssPlugin: 'omit-unused-mapbox-controls',
  Rule(rule) {
    const stylesheet = rule.source?.input.file?.replaceAll('\\', '/');
    if (!stylesheet?.endsWith('/mapbox-gl/dist/mapbox-gl.css')) return;
    // SitePlannerMap installs NavigationControl and uses React for popups.
    // Preserve the marker, compass, zoom, logo, attribution and shared rules.
    const unused = /(?:button\.mapboxgl-ctrl-(?:geolocate|fullscreen|shrink|buildings-toggle)\b|\.mapboxgl-popup\b)/;
    if (rule.selectors.every(selector => unused.test(selector))) rule.remove();
  },
};

export default {
  plugins: [tailwindcss(), autoprefixer(), omitUnusedMapboxControls],
};
