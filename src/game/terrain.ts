import {TrackConfig, TrackId} from './types';

export interface CollectibleItem {
  id: number;
  kind: 'coin' | 'fuel' | 'nitro';
  x: number;
  y: number;
  value: number;
  collected: boolean;
}

const TRACK_SEED_OFFSETS: Record<TrackId, number> = {
  countryside: 11.3,
  desert: 47.9,
  arctic: 93.7,
  moon: 141.1,
  extreme_hills: 197.4,
  volcano_caldera: 243.8,
  neon_highway: 291.2,
  red_canyon: 339.6,
  jungle_ruins: 387.1,
  alpine_fjord: 435.5,
  aurora_flats: 483.9,
};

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

export function computeTrackElevation(track: TrackConfig, x: number): number {
  if (x <= 10) return 0;

  const dist = x - 10;
  const introBlend = Math.min(1, dist / 30);
  const diff = getDifficultyProgress(dist);
  const ampScale = 0.68 + diff * 1.45;
  const freqBumpScale = 0.25 + diff * 1.15;
  const amp = track.hillAmplitude * ampScale;
  const rough = track.hillRoughness;
  const s = TRACK_SEED_OFFSETS[track.id] ?? 11.3;

  switch (track.terrainStyle) {
    case 'extreme_hills': {
      // Very long, exceptionally tall mountain hills with realistic sustained climbs & ridges
      const megaPeak =
        (Math.sin(dist * 0.0082 - 1.1) * 0.55 + 0.55) * (24 + diff * 42); // Giant 24m..66m towering summits
      const longClimb = Math.sin(dist * 0.021 + s * 0.3) * (8.5 + diff * 11.5); // Long sustained 200-300m mountain flanks
      const midRidge = Math.sin(dist * 0.058 + s * 1.2) * (2.6 + diff * 2.4); // Realistic ridge shelves
      const trailUndul = Math.sin(dist * 0.16 * rough + s * 2.3) * (0.75 + diff * 0.6); // Tire grip rock swells
      const microStone = Math.sin(dist * 0.42 + s * 3.1) * 0.28 * freqBumpScale;
      const climbRamp = Math.min(1, dist / 55);
      return (megaPeak + longClimb + midRidge + trailUndul + microStone) * climbRamp;
    }

    case 'caldera': {
      // Volcanic basalt shelves & deep caldera craters
      const cone = Math.sin(dist * 0.019 + s) * 7.2 * (0.85 + diff * 0.8);
      const stepWave = Math.sin(dist * 0.065 + s * 1.4);
      const lavaShelf = Math.tanh(stepWave * 2.2) * 3.4 * amp;
      const jagged = Math.sin(dist * 0.26 * rough + s * 2.6) * (0.65 + diff * 0.45);
      const lip = Math.pow(Math.max(0, Math.sin(dist * 0.095 + s * 1.9)), 2.4) * (1.2 + diff * 1.9);
      return (cone + lavaShelf + jagged + lip) * introBlend;
    }

    case 'highway': {
      // Smooth high-speed skyway arches & rhythmic roller-coaster spans
      const arch = Math.sin(dist * 0.024 + s) * 5.8 * amp;
      const span = Math.sin(dist * 0.072 + s * 1.3) * 2.3 * amp;
      const rampKick = Math.pow(Math.max(0, Math.sin(dist * 0.055 + s * 0.7)), 4) * (1.8 + diff * 2.2);
      const deckJoint = Math.sin(dist * 0.18 + s * 2.1) * 0.25;
      return (arch + span + rampKick + deckJoint) * introBlend;
    }

    case 'canyon': {
      // Terracotta flat-top mesas & deep red gorge drops
      const mesaBase = Math.sin(dist * 0.022 + s * 0.8);
      const mesaPlateau = Math.tanh(mesaBase * 2.6) * (7.5 + diff * 8.5);
      const canyonStep = Math.sin(dist * 0.088 + s * 1.6) * 2.1 * amp;
      const sandstone = Math.sin(dist * 0.28 * rough + s * 2.7) * 0.48 * freqBumpScale;
      return (mesaPlateau + canyonStep + sandstone) * introBlend;
    }

    case 'jungle': {
      // Winding tropical root trails, mossy rises & stepped ancient temple terraces
      const valley = Math.sin(dist * 0.021 + s * 0.6) * 5.2 * (0.85 + diff * 0.65);
      const climb = Math.sin(dist * 0.082 + s * 1.5) * 2.4 * amp;
      const terrace = Math.sin(dist * 0.22 * rough + s * 2.4) * (0.75 + diff * 0.5) * amp;
      const roots = Math.sin(dist * 0.58 * rough + s * 3.8) * 0.42 * freqBumpScale;
      return (valley + climb + terrace + roots) * introBlend;
    }

    case 'fjord': {
      // Long sweeping coastal granite cliffs plunging toward fjord waters
      const massif = Math.sin(dist * 0.015 + s * 0.4) * (10.5 + diff * 14);
      const cliffRise = Math.sin(dist * 0.048 + s * 1.3) * 3.4 * amp;
      const glacierBench = Math.sin(dist * 0.14 * rough + s * 2.2) * 1.15 * amp;
      const granite = Math.sin(dist * 0.42 + s * 3.5) * 0.32 * freqBumpScale;
      return (massif + cliffRise + glacierBench + granite) * Math.min(1, dist / 40);
    }

    case 'aurora': {
      // Rhythmic icy crystal moguls + sweeping northern tundra swells
      const tundra = Math.sin(dist * 0.018 + s * 0.9) * 6.5 * amp;
      const mogul = Math.sin(dist * 0.098 + s * 1.8) * 2.25 * amp;
      const crest = Math.pow(Math.max(0, Math.sin(dist * 0.068 + s * 2.2)), 2.5) * (1.2 + diff * 1.7);
      const sparkle = Math.sin(dist * 0.34 * rough + s * 3.1) * 0.42 * freqBumpScale;
      return (tundra + mogul + crest + sparkle) * introBlend;
    }

    default: {
      // Countryside, Desert, Arctic, Moon proven signature profiles
      const h1 = Math.sin(dist * 0.045 + s) * 2.75 * amp;
      const h2 = Math.sin(dist * 0.115 + s * 1.7) * 1.5 * amp;
      const h3 = Math.sin(dist * 0.245 * rough + s * 2.9) * (0.55 + diff * 0.55) * amp;
      const h4 = Math.sin(dist * 0.54 * rough + s * 4.3) * 0.36 * freqBumpScale;
      const jumpWindow = Math.max(0, Math.sin(dist * 0.075 + s * 2.1));
      const kicker = Math.pow(jumpWindow, 3) * (0.4 + diff * 1.9);
      const macro = Math.sin(dist * 0.013 + s * 0.5) * 4.0 * (0.8 + diff * 0.5);
      return (h1 + h2 + h3 + h4 + kicker + macro) * introBlend;
    }
  }
}

export function sampleTrackPreviewPoints(
  track: TrackConfig,
  samples = 40,
  spanMeters = 520
): number[] {
  const raw: number[] = [];
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < samples; i++) {
    const x = 15 + (i / Math.max(1, samples - 1)) * spanMeters;
    const h = computeTrackElevation(track, x);
    raw.push(h);
    if (h < min) min = h;
    if (h > max) max = h;
  }
  const range = Math.max(4, max - min);
  return raw.map((h) => (h - min) / range);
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
    this.seedOffset = TRACK_SEED_OFFSETS[track.id] ?? 11.3;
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
      return -0.25 * Math.sin(Math.min(1, Math.max(0, (-8 - x) / 10)) * Math.PI * 0.5);
    }
    if (x < -12) {
      return 3.5 + (-12 - x) * 0.7; // natural rear barrier wall
    }
    if (x <= 10) {
      return 0;
    }

    return computeTrackElevation(this.track, x);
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

    // Spawn Fuel Jerrycans at steady, fair intervals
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
    if (this.items.length > 360) {
      this.items = this.items.filter((item) => item.x >= minX);
    }
  }
}
