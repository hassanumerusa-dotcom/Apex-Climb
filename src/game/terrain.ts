import {TrackConfig} from './types';

export interface CollectibleItem {
  id: number;
  kind: 'coin' | 'fuel' | 'nitro';
  x: number;
  y: number;
  value: number;
  collected: boolean;
}

/**
 * Smooth continuous progressive difficulty factor (0 at 0m -> ~0.9 at 2500m+).
 * Avoids sudden spikes so challenge escalates naturally as distance increases.
 */
export function getDifficultyProgress(distanceMeters: number): number {
  const d = Math.max(0, distanceMeters);
  return d / (d + 520);
}

export function getDifficultyLevel(distanceMeters: number): number {
  return Math.min(10, 1 + Math.floor(getDifficultyProgress(distanceMeters) * 10));
}

export class TerrainWorld {
  private track: TrackConfig;
  private seedOffset: number;
  private generatedUpToChunk = -1;
  private items: CollectibleItem[] = [];
  private nextItemId = 1;
  private nextFuelX = 125;
  private nextNitroX = 68;
  public secretVaultOpen = false;

  constructor(track: TrackConfig) {
    this.track = track;
    this.seedOffset =
      track.id === 'countryside'
        ? 11.3
        : track.id === 'desert'
          ? 47.9
          : track.id === 'arctic'
            ? 93.7
            : 141.1;
    this.nextFuelX = track.fuelIntervalMeters * 0.82;
    this.nextNitroX = 68;
    this.ensureGeneratedUntil(260);
  }

  /**
   * Returns terrain elevation (positive = higher up in world meters).
   * Start pad (x <= 10m) is gentle and flat so the vehicle spawns cleanly.
   */
  public getHeight(x: number): number {
    if (this.secretVaultOpen && x <= -8) {
      if (x < -30) {
        return 4.5 + (-30 - x) * 0.9; // far vault wall
      }
      // Smooth hidden sunken stone chamber plateau leading to the Golden Altar at x = -22
      return -0.25 * Math.sin(Math.min(1, Math.max(0, (-8 - x) / 10)) * Math.PI * 0.5);
    }
    if (x < -12) {
      return 3.5 + (-12 - x) * 0.7; // natural rear barrier wall
    }
    if (x <= 10) {
      return 0;
    }

    const dist = x - 10;
    // Smooth ramp-in over the first 30 meters
    const introBlend = Math.min(1, dist / 30);
    // Smooth progressive difficulty curve: starts forgiving (0.68x), climbs smoothly to ~2.1x
    const diff = getDifficultyProgress(dist);
    const ampScale = 0.68 + diff * 1.45;
    const freqBumpScale = 0.25 + diff * 1.15;
    const amp = this.track.hillAmplitude * ampScale;
    const rough = this.track.hillRoughness;
    const s = this.seedOffset;

    // Layered smooth periodic waves for natural rolling hills, bowls, jump crests & obstacle ripples
    const h1 = Math.sin(dist * 0.045 + s) * 2.75 * amp;
    const h2 = Math.sin(dist * 0.115 + s * 1.7) * 1.5 * amp;
    const h3 = Math.sin(dist * 0.245 * rough + s * 2.9) * (0.55 + diff * 0.55) * amp;
    const h4 = Math.sin(dist * 0.54 * rough + s * 4.3) * 0.36 * freqBumpScale;
    // Asymmetric jump kicker crests that fade in gradually after ~160m
    const jumpWindow = Math.max(0, Math.sin(dist * 0.075 + s * 2.1));
    const kicker = Math.pow(jumpWindow, 3) * (0.4 + diff * 1.9);
    // Gradual macro elevation drift
    const macro = Math.sin(dist * 0.013 + s * 0.5) * 4.0 * (0.8 + diff * 0.5);

    return (h1 + h2 + h3 + h4 + kicker + macro) * introBlend;
  }

  public getSlope(x: number): number {
    const eps = 0.08;
    return (this.getHeight(x + eps) - this.getHeight(x - eps)) / (2 * eps);
  }

  public getNormal(x: number): {nx: number; ny: number} {
    const slope = this.getSlope(x);
    const invLen = 1 / Math.hypot(slope, 1);
    return {
      nx: -slope * invLen,
      ny: invLen, // Y-up world coordinates
    };
  }

  public ensureGeneratedUntil(maxX: number): void {
    const chunkSize = 80;
    const targetChunk = Math.ceil(maxX / chunkSize);
    while (this.generatedUpToChunk < targetChunk) {
      this.generatedUpToChunk++;
      this.generateChunk(this.generatedUpToChunk, chunkSize);
    }
  }

  private pseudoRandom(n: number): number {
    const v = Math.sin(n * 12.9898 + this.seedOffset * 78.233) * 43758.5453;
    return v - Math.floor(v);
  }

  private generateChunk(chunkIdx: number, chunkSize: number): void {
    const startX = Math.max(18, chunkIdx * chunkSize);
    const endX = (chunkIdx + 1) * chunkSize;
    if (endX <= 18) return;

    // Spawn coin clusters every ~26-38m
    let cursor = startX + 4;
    while (cursor < endX - 4) {
      const r = this.pseudoRandom(cursor * 0.37);
      const count = 4 + Math.floor(r * 4); // 4..7 coins in an arc
      const diff = getDifficultyProgress(cursor);
      const arcBoost = (r > 0.52 ? 1.25 : 0.72) + diff * 0.45;
      const baseValue = cursor > 700 ? 100 : cursor > 280 ? 25 : 5;

      for (let i = 0; i < count; i++) {
        const cx = cursor + i * 2.15;
        if (cx >= endX) break;
        const groundY = this.getHeight(cx);
        const arcOffset = Math.sin((i / Math.max(1, count - 1)) * Math.PI) * arcBoost;
        const val = i === Math.floor(count / 2) && r > 0.78 ? baseValue * 5 : baseValue;
        this.items.push({
          id: this.nextItemId++,
          kind: 'coin',
          x: cx,
          y: groundY + 0.85 + arcOffset,
          value: val,
          collected: false,
        });
      }
      cursor += 24 + r * 18;
    }

    // Spawn Fuel Jerrycans at steady, fair intervals (gradually widening with distance)
    while (this.nextFuelX < endX) {
      const fx = this.nextFuelX;
      const fy = this.getHeight(fx) + 0.72;
      this.items.push({
        id: this.nextItemId++,
        kind: 'fuel',
        x: fx,
        y: fy,
        value: 100,
        collected: false,
      });
      const diff = getDifficultyProgress(fx);
      const distBonus = diff * 68;
      this.nextFuelX += this.track.fuelIntervalMeters + distBonus;
    }

    // Spawn Nitro Canisters periodically along the course
    while (this.nextNitroX < endX) {
      const nx = this.nextNitroX;
      const ny = this.getHeight(nx) + 0.9;
      this.items.push({
        id: this.nextItemId++,
        kind: 'nitro',
        x: nx,
        y: ny,
        value: 1,
        collected: false,
      });
      this.nextNitroX += 95 + this.pseudoRandom(nx * 0.19) * 35;
    }
  }

  public getItemsInRange(minX: number, maxX: number): CollectibleItem[] {
    const res: CollectibleItem[] = [];
    for (let i = 0; i < this.items.length; i++) {
      const item = this.items[i];
      if (!item.collected && item.x >= minX && item.x <= maxX) {
        res.push(item);
      }
    }
    return res;
  }

  public pruneBehind(minX: number): void {
    // Drop already-passed items far behind camera to keep memory constant on long runs
    if (this.items.length > 260) {
      this.items = this.items.filter((item) => item.x >= minX);
    }
  }
}
