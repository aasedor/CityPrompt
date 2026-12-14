/** Shared polygon test for mesh fragments and Gaussian centres. */
export const UNIFORM_SITE_MASKS = 8;
export const UNIFORM_SITE_EDGES = 32;
export const siteMaskFragmentDeclarations = `#ifdef SITE_MASK_TEXTURE
uniform sampler2D siteMaskData;
uniform float siteMaskTexelWidth;
vec4 readSiteMaskData(int index) {
  return texture2D(siteMaskData, vec2((float(index) + 0.5) * siteMaskTexelWidth, 0.5));
}
#else
uniform vec4 siteMaskEdges[${UNIFORM_SITE_EDGES}];
uniform int siteMaskEdgeCount;
uniform vec2 siteMaskRanges[${UNIFORM_SITE_MASKS}];
#endif
uniform int siteMaskCount;\nuniform vec2 siteMaskHeightRange;\nuniform int mapCleanupCount;\nuniform vec4 mapCleanupCenters[4];\nuniform vec3 mapCleanupHalfSizes[4];\nvarying vec3 vSiteMaskLocalPosition;`;
export const siteMaskFragmentTest = `bool insideAnySiteMask = false;
vec2 sitePoint = vSiteMaskLocalPosition.xy;
if (vSiteMaskLocalPosition.z >= siteMaskHeightRange.x && vSiteMaskLocalPosition.z <= siteMaskHeightRange.y) {
  for (int siteMask = 0; siteMask < siteMaskCount; siteMask++) {
#ifdef SITE_MASK_TEXTURE
    vec4 bounds = readSiteMaskData(siteMask * 2 + 1);
    if (any(lessThan(sitePoint, bounds.xy - vec2(0.000001)))
        || any(greaterThan(sitePoint, bounds.zw + vec2(0.000001)))) continue;
    vec2 siteRange = readSiteMaskData(siteMask * 2).xy;
    int offset = siteMaskCount * 2;
#else
    vec2 siteRange = siteMaskRanges[siteMask];
    int offset = 0;
#endif
    bool insideCurrentSiteMask = false;
    bool onSiteBoundary = false;
    int start = int(siteRange.x) + offset;
    int end = start + int(siteRange.y);
#ifndef SITE_MASK_TEXTURE
    end = min(end, siteMaskEdgeCount);
#endif
    for (int siteEdge = start; siteEdge < end; siteEdge++) {
#ifdef SITE_MASK_TEXTURE
      vec4 edge = readSiteMaskData(siteEdge);
#else
      vec4 edge = siteMaskEdges[siteEdge];
#endif
      vec2 a = edge.xy;
      vec2 b = edge.zw;
      vec2 direction = b - a;
      float edgeCross = direction.x * (sitePoint.y - a.y) - direction.y * (sitePoint.x - a.x);
      if (abs(edgeCross) <= 0.000001 * max(1.0, length(direction))
          && all(greaterThanEqual(sitePoint, min(a, b) - vec2(0.000001)))
          && all(lessThanEqual(sitePoint, max(a, b) + vec2(0.000001)))) onSiteBoundary = true;
      // Horizontal edges never divide by zero. The half-open crossing rule
      // counts shared vertices once and preserves re-entrant corners.
      if ((a.y > sitePoint.y) != (b.y > sitePoint.y)) {
        float crossingX = direction.x * (sitePoint.y - a.y) / direction.y + a.x;
        if (sitePoint.x < crossingX) insideCurrentSiteMask = !insideCurrentSiteMask;
      }
    }
    if (insideCurrentSiteMask || onSiteBoundary) {
      insideAnySiteMask = true;
      break;
    }
  }
}
if (insideAnySiteMask) discard;
for (int cleanupIndex = 0; cleanupIndex < 4; cleanupIndex++) {
  if (cleanupIndex < mapCleanupCount) {
    vec4 cleanup = mapCleanupCenters[cleanupIndex];
    vec3 delta = vSiteMaskLocalPosition - cleanup.xyz;
    float cs = cos(cleanup.w), sn = sin(cleanup.w);
    vec3 boxPosition = vec3(delta.x * cs + delta.y * sn, -delta.x * sn + delta.y * cs, delta.z);
    if (all(lessThanEqual(abs(boxPosition), mapCleanupHalfSizes[cleanupIndex]))) discard;
  }
}`;
