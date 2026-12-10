"""Build the read-only Calgary policy ground grid from NRCan CanElevation.

Run from any working directory with numpy, rasterio, pyproj and certifi.
Only Calgary windows are read from the two public GeoTIFFs. The output stores
ellipsoidal heights in decimetres, from west to east and south to north.
"""
import hashlib
import json
from pathlib import Path

import certifi
import numpy as np
import rasterio
from pyproj import Transformer
from rasterio.windows import Window

ROOT = Path(__file__).resolve().parents[2]
MODEL = "https://canelevation-dem.s3.ca-central-1.amazonaws.com/mrdem-30/mrdem-30-dtm.tif"
GEOID = "https://cdn.proj.org/ca_nrc_CGG2013an83.tif"
FILENAME = "calgary-policy-dtm-v1.bin"


def sample_window(url, longitudes, latitudes):
    with rasterio.open(url) as dataset:
        x, y = Transformer.from_crs("EPSG:4326", dataset.crs, always_xy=True).transform(longitudes, latitudes)
        col, row = ~dataset.transform * (x, y)
        col, row = col - 0.5, row - 0.5  # Source values are at pixel centres.
        c0, r0 = int(np.floor(col.min())), int(np.floor(row.min()))
        width, height = int(np.floor(col.max())) - c0 + 2, int(np.floor(row.max())) - r0 + 2
        grid = dataset.read(1, window=Window(c0, r0, width, height), masked=True)
        col, row = col - c0, row - r0
        c, r = np.floor(col).astype(int), np.floor(row).astype(int)
        dx, dy = col - c, row - r
        values = ((1 - dy) * ((1 - dx) * grid[r, c] + dx * grid[r, c + 1])
                  + dy * ((1 - dx) * grid[r + 1, c] + dx * grid[r + 1, c + 1]))
        if np.ma.getmaskarray(values).any():
            raise ValueError("The selected area contains a missing elevation.")
        return np.asarray(values) * dataset.scales[0] + dataset.offsets[0]


def main():
    bounds = [-114.36, 50.80, -113.78, 51.23]
    columns, rows = 581, 861
    lng, lat = np.meshgrid(np.linspace(bounds[0], bounds[2], columns), np.linspace(bounds[1], bounds[3], rows))
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR", GDAL_CACHEMAX=24_000_000, CURL_CA_BUNDLE=certifi.where()):
        ground = sample_window(MODEL, lng, lat)
        ellipsoid = ground + sample_window(GEOID, lng, lat)
    if not (np.isfinite(ellipsoid).all() and 700 < ellipsoid.min() < ellipsoid.max() < 1700):
        raise ValueError("Unexpected Calgary terrain range.")
    payload = np.rint(ellipsoid * 10).astype("<i2").tobytes()
    output = ROOT / "frontend/public/policy-maps" / FILENAME
    output.parent.mkdir(parents=True, exist_ok=True)
    meta = {
        "asset": "/policy-maps/" + FILENAME, "bounds": bounds, "columns": columns, "rows": rows,
        "encoding": "little-endian int16, decimetres, rows south to north",
        "source": "Natural Resources Canada, CanElevation MRDEM-30 Digital Terrain Model",
        "sourceUrl": MODEL, "sourceETag": "1bf055857edce86b1311967c8d88395e-9997",
        "sourceModifiedUTC": "2026-06-24T15:08:08Z", "sourceRecord": "https://open.canada.ca/data/en/dataset/18752265-bda3-498c-a4ba-9dfe68cb98da",
        "geoid": "Natural Resources Canada CGG2013a, NAD83(CSRS)v6",
        "geoidUrl": GEOID, "geoidETag": "0a74226d0bcea92122ed425e428d0cff-2",
        "geoidModifiedUTC": "2020-01-28T14:18:19Z", "verticalDatum": "CGVD2013 orthometric ground + CGG2013a undulation gives ellipsoidal height for the globe",
        "attribution": "Contains information licensed under the Open Government Licence – Canada.",
        "license": "https://open.canada.ca/en/open-government-licence-canada",
        "sha256": hashlib.sha256(payload).hexdigest(),
    }
    if meta["sha256"] != "4caff9b675236100d1c0fd299228fcef41d6d209ef23e8bf9a1cc0679649f1a4":
        raise ValueError("Source content changed. Review the terrain and record a new grid version.")
    output.write_bytes(payload)
    path = ROOT / "frontend/src/features/policyPlans/calgaryPolicyTerrain.json"
    path.write_text(json.dumps(meta, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"{len(payload)} bytes, heights {ellipsoid.min():.1f} to {ellipsoid.max():.1f} m, SHA-256 {meta['sha256']}")


if __name__ == "__main__":
    main()
