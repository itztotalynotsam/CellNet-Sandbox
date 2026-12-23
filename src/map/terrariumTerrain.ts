// Cesium terrain provider backed by Mapzen terrarium tiles (AWS Open Data Terrain Tiles).
// Uses the same elevation service as the radio engine. If a tile fails to load, a flat
// tile (0 m) is returned and the failure is counted; the UI shows the terrain source status.

import * as Cesium from 'cesium';
import { getTerrariumTile } from '../sim/elevation';

const N = 65;
const WORLD_EDGE = 20037508.342789244;

function resample(src: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(N * N);
  for (let r = 0; r < N; r++) {
    const fy = (r / (N - 1)) * (h - 1);
    const y0 = Math.min(h - 1, Math.max(0, Math.floor(fy)));
    const y1 = Math.min(h - 1, y0 + 1);
    const ty = fy - y0;
    for (let c = 0; c < N; c++) {
      const fx = (c / (N - 1)) * (w - 1);
      const x0 = Math.min(w - 1, Math.max(0, Math.floor(fx)));
      const x1 = Math.min(w - 1, x0 + 1);
      const tx = fx - x0;
      const v =
        src[y0 * w + x0] * (1 - tx) * (1 - ty) +
        src[y0 * w + x1] * tx * (1 - ty) +
        src[y1 * w + x0] * (1 - tx) * ty +
        src[y1 * w + x1] * tx * ty;
      out[r * N + c] = v;
    }
  }
  return out;
}

export interface TerrainProviderStats {
  loaded: number;
  failed: number;
}

export class TerrariumTerrainProvider {
  readonly tilingScheme = new Cesium.WebMercatorTilingScheme();
  readonly hasWaterMask = false;
  readonly hasVertexNormals = false;
  readonly errorEvent = new Cesium.Event();
  // Cesium's CreditDisplay requires a Credit instance (it calls credit.isIon() while rendering).
  readonly credit = new Cesium.Credit('Terrain: AWS Terrain Tiles (Mapzen terrarium, SRTM et al.)');
  readonly stats: TerrainProviderStats = { loaded: 0, failed: 0 };
  onTileSettled?: () => void;

  getLevelMaximumGeometricError(level: number): number {
    return (2 * WORLD_EDGE) / (64 * 2 ** level);
  }

  getTileDataAvailable(x: number, y: number, level: number): boolean | undefined {
    const n = 2 ** level;
    return level <= 15 && x >= 0 && y >= 0 && x < n && y < n;
  }

  requestTileGeometry(x: number, y: number, level: number): Promise<Cesium.TerrainData> {
    return getTerrariumTile(level, x, y).then((tile) => {
      let buffer: Float32Array;
      if (tile) {
        this.stats.loaded++;
        buffer = resample(tile, 256, 256);
      } else {
        this.stats.failed++;
        buffer = new Float32Array(N * N);
      }
      this.onTileSettled?.();
      return new Cesium.HeightmapTerrainData({
        buffer,
        width: N,
        height: N,
        childTileMask: level >= 15 ? 0 : 15,
        structure: {
          heightScale: 1.0,
          heightOffset: 0.0,
          elementsPerHeight: 1,
          stride: 1,
          elementMultiplier: 1,
          isBigEndian: false,
        },
      });
    });
  }
}
