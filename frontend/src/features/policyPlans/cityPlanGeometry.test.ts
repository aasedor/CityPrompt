import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { WGS84_ELLIPSOID } from "3d-tiles-renderer";
import { cityPlanTileGeometry, opaqueMapPixel } from "./cityPlanGeometry";
import type { PlanTile } from "./citywidePlans";

describe("curved policy map tiles", () => {
  const tile: PlanTile = {
    id: "sample",
    rect: [0.25, 0.5, 0.5, 0.75],
    grid: [
      [-114.1, 51.1],
      [-114, 51.1],
      [-114.1, 51],
      [-114, 51],
    ],
  };
  it("uses geographic positions and north-at-top image UVs without stretching corners", () => {
    const origin = WGS84_ELLIPSOID.getCartographicToPosition(
      (51 * Math.PI) / 180,
      (-114 * Math.PI) / 180,
      1000,
      new THREE.Vector3(),
    );
    const geometry = cityPlanTileGeometry(tile, 1, 1000, origin, true);
    const first = new THREE.Vector3()
      .fromBufferAttribute(geometry.attributes.position, 0)
      .add(origin);
    const expected = WGS84_ELLIPSOID.getCartographicToPosition(
      (51.1 * Math.PI) / 180,
      (-114.1 * Math.PI) / 180,
      1000,
      new THREE.Vector3(),
    );
    expect(first.distanceTo(expected)).toBeLessThan(0.002);
    expect([...geometry.attributes.uv.array]).toEqual([
      0.25, 0.5, 0.5, 0.5, 0.25, 0.25, 0.5, 0.25,
    ]);
    expect(geometry.index?.count).toBe(6);
    expect(geometry.boundingSphere?.radius).toBeGreaterThan(6000);
    geometry.dispose();
  });
  it("uses the supplied ground height at each printed control point and preserves the map coordinates", () => {
    const ground = vi.fn((lng: number, lat: number) => 1000 + (lng + 114.1) * 80 + (lat - 51) * 120);
    const origin = WGS84_ELLIPSOID.getCartographicToPosition(51 * Math.PI / 180, -114 * Math.PI / 180, 1000, new THREE.Vector3());
    const sheet = cityPlanTileGeometry(tile, 1, ground, origin, true, 2);
    tile.grid.forEach(([lng, lat], index) => {
      const expected = WGS84_ELLIPSOID.getCartographicToPosition(lat * Math.PI / 180, lng * Math.PI / 180, ground(lng, lat), new THREE.Vector3());
      const actual = new THREE.Vector3().fromBufferAttribute(sheet.attributes.position, [0, 2, 6, 8][index]).add(origin);
      expect(actual.distanceTo(expected)).toBeLessThan(0.002);
    });
    expect(sheet.index?.count).toBe(24);
    const midpoint = new THREE.Vector3().fromBufferAttribute(sheet.attributes.position, 4).add(origin);
    const expectedCenter = WGS84_ELLIPSOID.getCartographicToPosition(51.05 * Math.PI / 180,
      -114.05 * Math.PI / 180, ground(-114.05, 51.05), new THREE.Vector3());
    expect(midpoint.distanceTo(expectedCenter)).toBeLessThan(0.002);
    expect([sheet.attributes.uv.getX(4), sheet.attributes.uv.getY(4)]).toEqual([0.375, 0.375]);
    sheet.dispose();
  });
  it("does not intercept clicks on transparent paper and maps texture UVs to the correct image row", () => {
    const context = {
      clearRect: vi.fn(),
      drawImage: vi.fn(),
      getImageData: vi.fn(() => ({ data: [0, 0, 0, 0] })),
    };
    const image = { naturalWidth: 512, naturalHeight: 512 } as HTMLImageElement;
    expect(
      opaqueMapPixel(
        image,
        new THREE.Vector2(0.5, 0.75),
        context as unknown as CanvasRenderingContext2D,
      ),
    ).toBe(false);
    expect(context.drawImage).toHaveBeenCalledWith(
      image,
      256,
      128,
      1,
      1,
      0,
      0,
      1,
      1,
    );
    context.getImageData.mockReturnValue({ data: [12, 23, 45, 255] });
    expect(
      opaqueMapPixel(
        image,
        new THREE.Vector2(1, 0),
        context as unknown as CanvasRenderingContext2D,
      ),
    ).toBe(true);
    expect(context.drawImage).toHaveBeenLastCalledWith(
      image,
      511,
      511,
      1,
      1,
      0,
      0,
      1,
      1,
    );
  });
});
