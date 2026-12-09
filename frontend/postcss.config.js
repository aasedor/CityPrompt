import autoprefixer from 'autoprefixer';
import tailwindcss from 'tailwindcss';

const omitUnusedMapboxGeolocation = {
  postcssPlugin: 'omit-unused-mapbox-geolocation',
  Rule(rule) {
    const stylesheet = rule.source?.input.file?.replaceAll('\\', '/');
    if (!stylesheet?.endsWith('/mapbox-gl/dist/mapbox-gl.css')) return;
    // SitePlannerMap installs NavigationControl. The geolocation button is unused.
    if (rule.selectors.every(selector => selector.includes('button.mapboxgl-ctrl-geolocate'))) rule.remove();
  },
};

export default {
  plugins: [tailwindcss(), autoprefixer(), omitUnusedMapboxGeolocation],
};
