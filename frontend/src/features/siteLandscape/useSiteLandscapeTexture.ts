import { useEffect, useMemo } from "react";
import { useShallow } from "zustand/react/shallow";
import { resolveCommunity3DKind } from "@/features/community3d/community3d";
import { DataTexture, RGBAFormat, SRGBColorSpace } from "three";
import { createGroundSurfaceTexture } from "@/features/groundSurfaces/groundSurfaces";
import { resolveSiteBoundarySurface } from "./siteBoundarySurface";
import {
  siteLandscapeImagePath,
  siteLandscapeSurfaceRegions,
} from "./siteLandscape";
import { api } from "@/services/api";
import type { SiteZone } from "@/types";
import {
  createResidualLandscapeTexture,
  rasterizeResidualLandscapeRegions,
  residualLandscapeBounds,
  type ResidualLandscapeRecipe,
} from "@/components/viewer/globe/residualLandscape";
import { createSitePreparationTexture } from "@/components/viewer/globe/sitePreparationSurface";
const NO_ZONES: SiteZone[] = [];

function createPreparedSurfaceTexture(zone: SiteZone) {
  const finish = resolveSiteBoundarySurface(zone.properties?.site_boundary_surface);
  if (finish.kind === "material") return createGroundSurfaceTexture(finish.material);
  if (finish.kind === "colour") {
    const rgb = Number.parseInt(finish.id.slice(1), 16);
    const pixels = new Uint8Array([rgb >> 16, (rgb >> 8) & 255, rgb & 255, 255]);
    const texture = new DataTexture(pixels, 1, 1, RGBAFormat);
    texture.colorSpace = SRGBColorSpace;
    texture.needsUpdate = true;
    return texture;
  }
  return createSitePreparationTexture(zone.id, 256, finish.kind === "earth" ? "earth" : "grass");
}

/** Compose into the boundary material; no overlay covers an archetype or its hit target. */
export function useSiteLandscapeTexture(
  zone: SiteZone,
  recipe: ResidualLandscapeRecipe | null,
  enabled: boolean,
  zones: SiteZone[] = NO_ZONES,
) {
  // A plain prepared finish uses only its boundary. Rebuilding it on every
  // zone edit also invalidates every building material using that texture.
  const selectBuildings = useShallow((items: SiteZone[]) =>
    items.filter(item => resolveCommunity3DKind(item) === "building"));
  const landscapeZones = recipe && enabled ? selectBuildings(zones) : NO_ZONES;
  const texture = useMemo(() => {
    if (!enabled) return null;
    const value = recipe
      ? createResidualLandscapeTexture(zone, recipe, undefined, landscapeZones)
      : createPreparedSurfaceTexture(zone);
    if (recipe?.surface_image_url)
      value.userData.siteLandscapeStatus = "loading";
    return value;
  }, [enabled, recipe, zone, landscapeZones]);
  useEffect(() => {
    if (!texture || !recipe?.surface_image_url) return;
    const imagePath = siteLandscapeImagePath(
      recipe.surface_image_url,
      zone.project_id,
    );
    if (!imagePath) {
      texture.userData.siteLandscapeStatus = "failed";
      return;
    }
    let active = true;
    const abort = new AbortController();
    void api
      .get<Blob>(imagePath, { responseType: "blob", signal: abort.signal })
      .then(async (response) => {
        const bitmap = await createImageBitmap(response.data);
        try {
          if (!active) return;
          const { width, height } = texture.image;
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("Landscape surface could not be decoded");
          ctx.drawImage(bitmap, 0, 0, width, height);
          const pixels = ctx.getImageData(0, 0, width, height).data;
          const target = texture.image.data;
          const labels = rasterizeResidualLandscapeRegions(
            siteLandscapeSurfaceRegions(zone, recipe),
            residualLandscapeBounds(zone.coordinates),
            width,
          );
          for (let y = 0; y < height; y++)
            for (let x = 0; x < width; x++) {
              if (labels[y * width + x] < 0) continue;
              const dst = (y * width + x) * 4,
                src = ((height - 1 - y) * width + x) * 4,
                alpha = pixels[src + 3] / 255;
              for (let c = 0; c < 3; c++)
                target[dst + c] = Math.round(
                  target[dst + c] * (1 - alpha) + pixels[src + c] * alpha,
                );
            }
          texture.needsUpdate = true;
          texture.userData.siteLandscapeStatus = "ready";
        } finally {
          bitmap.close();
        }
      })
      .catch((error) => {
        if (active && !abort.signal.aborted) {
          texture.userData.siteLandscapeStatus = "failed";
          console.warn(
            "Site surface unavailable; showing the saved landscape preset.",
            error,
          );
        }
      });
    return () => {
      active = false;
      abort.abort();
    };
  }, [texture, recipe, zone]);
  return texture;
}
