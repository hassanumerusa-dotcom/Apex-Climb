import {VEHICLES} from './data';
import {GameSimulation} from './physics';
import {CollectibleItem} from './terrain';
import {RemoteCarRenderState, TrackConfig, VehicleConfig} from './types';

export interface CameraState {
  x: number;
  y: number;
  zoom: number; // pixels per meter
}

export class GameRenderer {
  private camera: CameraState = {x: 4, y: 1.5, zoom: 34};
  private defaultDriverImg: HTMLImageElement | null = null;
  private defaultDriverLoaded = false;

  private customDriverUrl: string | null = null;
  private customDriverImg: HTMLImageElement | null = null;
  private customDriverLoaded = false;

  private remoteDriverUrl: string | null = null;
  private remoteDriverImg: HTMLImageElement | null = null;
  private remoteDriverLoaded = false;

  private remoteOffscreen: HTMLCanvasElement | null = null;

  constructor() {
    const img = new Image();
    img.onload = () => {
      this.defaultDriverLoaded = true;
    };
    img.src = './assets/driver_front.jpg';
    this.defaultDriverImg = img;
  }

  public setCustomDriverImage(dataUrl: string | null): void {
    if (dataUrl === this.customDriverUrl) return;
    this.customDriverUrl = dataUrl;
    if (!dataUrl) {
      this.customDriverImg = null;
      this.customDriverLoaded = false;
      return;
    }
    this.customDriverLoaded = false;
    const img = new Image();
    img.onload = () => {
      if (this.customDriverUrl === dataUrl) {
        this.customDriverLoaded = true;
      }
    };
    img.src = dataUrl;
    this.customDriverImg = img;
  }

  public setRemoteDriverImage(dataUrl: string | null): void {
    if (dataUrl === this.remoteDriverUrl) return;
    this.remoteDriverUrl = dataUrl;
    if (!dataUrl) {
      this.remoteDriverImg = null;
      this.remoteDriverLoaded = false;
      return;
    }
    this.remoteDriverLoaded = false;
    const img = new Image();
    img.onload = () => {
      if (this.remoteDriverUrl === dataUrl) {
        this.remoteDriverLoaded = true;
      }
    };
    img.src = dataUrl;
    this.remoteDriverImg = img;
  }

  public resetCamera(sim: GameSimulation): void {
    this.camera.x = sim.v.x + 3.5;
    this.camera.y = sim.v.y + 0.8;
  }

  public render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    sim: GameSimulation,
    timeSec: number,
    dt: number,
    remoteCar: RemoteCarRenderState | null = null,
    followRemote = false
  ): void {
    const v = sim.v;
    const track = sim.trackCfg;
    const focus = followRemote && remoteCar ? remoteCar : v;

    const speed = Math.hypot(focus.vx, focus.vy);
    const baseZoom = Math.max(22, Math.min(48, height / 11.2));
    const speedZoomFactor = Math.max(0.32, 1 - Math.min(0.68, speed * 0.0016));
    const targetZoom = baseZoom * speedZoomFactor;
    this.camera.zoom += (targetZoom - this.camera.zoom) * Math.min(1, dt * 4.5);

    const leadX = Math.max(-10, Math.min(16, 3.2 + focus.vx * 0.085));
    const targetCamX = focus.x + leadX;
    const targetCamY = focus.y + (sim.isFlying ? 0.5 : 0.85);
    this.camera.x += (targetCamX - this.camera.x) * Math.min(1, dt * 8);
    this.camera.y += (targetCamY - this.camera.y) * Math.min(1, dt * 7);

    const shakeX = sim.cameraShake > 0 ? (Math.random() - 0.5) * sim.cameraShake * 18 : 0;
    const shakeY = sim.cameraShake > 0 ? (Math.random() - 0.5) * sim.cameraShake * 18 : 0;

    const zoom = this.camera.zoom;
    const camX = this.camera.x;
    const camY = this.camera.y;

    const worldToScreenX = (wx: number) => width * 0.36 + (wx - camX) * zoom + shakeX;
    const worldToScreenY = (wy: number) => height * 0.56 - (wy - camY) * zoom + shakeY;

    // 1. Sky Gradient
    const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
    skyGrad.addColorStop(0, track.skyTop);
    skyGrad.addColorStop(1, track.skyBottom);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, width, height);

    // 2. Celestial body / aurora / stars / clouds
    this.drawSkyDetails(ctx, width, height, track, camX, timeSec);

    // 3. Parallax Hills & Mountains
    this.drawParallaxLayer(
      ctx,
      width,
      height,
      camX * 0.14,
      height * 0.62,
      height * (track.terrainStyle === 'extreme_hills' ? 0.22 : 0.15),
      0.0038,
      track.farHillColor
    );
    this.drawParallaxLayer(
      ctx,
      width,
      height,
      camX * 0.32,
      height * 0.72,
      height * (track.terrainStyle === 'extreme_hills' ? 0.16 : 0.11),
      0.0065,
      track.midHillColor
    );

    const minWorldX = camX - (width * 0.48) / zoom - 3;
    const maxWorldX = camX + (width * 0.74) / zoom + 3;

    this.drawEnvironmentProps(
      ctx,
      sim,
      minWorldX,
      maxWorldX,
      worldToScreenX,
      worldToScreenY,
      zoom,
      timeSec
    );

    // 4. Terrain Fill & Top Crust
    this.drawTerrain(ctx, width, height, sim, minWorldX, maxWorldX, worldToScreenX, worldToScreenY);

    // 4B. Hidden Secret Coin Vault Chamber & Golden Altar (Single-Player Stage 1)
    this.drawSecretVault(ctx, sim, minWorldX, worldToScreenX, worldToScreenY, zoom, timeSec);

    // 5. Distance Milestones & Personal Best Flag
    this.drawMilestones(ctx, sim, minWorldX, maxWorldX, worldToScreenX, worldToScreenY, zoom);

    // 6. Collectibles
    const items = sim.terrain.getItemsInRange(minWorldX, maxWorldX);
    for (let i = 0; i < items.length; i++) {
      this.drawCollectible(ctx, items[i], worldToScreenX, worldToScreenY, zoom, timeSec);
    }

    // 7A. Remote Opponent Vehicle (drawn behind local car with clean uniform reduced opacity)
    if (remoteCar) {
      this.drawRemoteVehicle(
        ctx,
        width,
        height,
        remoteCar,
        sim.maxDistance,
        worldToScreenX,
        worldToScreenY,
        zoom,
        timeSec
      );
    }

    // 7B. Local Vehicle + Suspension + Clean Oval Driver Face (full 1.0 opacity)
    this.drawVehicle(ctx, sim, worldToScreenX, worldToScreenY, zoom, timeSec);

    // 7C. Screen-space speed streaks during Nitro Boost or Supersonic Mach 1+ flight
    const jetMach = sim.vehicleCfg.canFly && sim.isFlying && Math.hypot(v.vx, v.vy) >= 240;
    if (sim.isNitroActive || jetMach) {
      this.drawNitroSpeedStreaks(
        ctx,
        width,
        height,
        timeSec,
        jetMach ? 0.85 : sim.nitroActiveTimer
      );
    }

    // 8. Pooled Particles
    for (let i = 0; i < sim.particles.length; i++) {
      const p = sim.particles[i];
      if (!p.active) continue;
      const sx = worldToScreenX(p.x);
      const sy = worldToScreenY(p.y);
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(1.5, p.size * zoom), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 9. World-space Floating Popups
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 0; i < sim.popups.length; i++) {
      const pop = sim.popups[i];
      if (!pop.active) continue;
      const sx = worldToScreenX(pop.x);
      const sy = worldToScreenY(pop.y);
      const alpha = Math.min(1, (pop.life / pop.maxLife) * 1.4);
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${Math.round(Math.max(16, zoom * 0.52))}px Outfit, system-ui, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeText(pop.text, sx, sy);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, sx, sy);
    }
    ctx.globalAlpha = 1;
  }

  private drawEnvironmentProps(
    ctx: CanvasRenderingContext2D,
    sim: GameSimulation,
    minWorldX: number,
    maxWorldX: number,
    worldToScreenX: (x: number) => number,
    worldToScreenY: (y: number) => number,
    zoom: number,
    timeSec: number
  ): void {
    const id = sim.trackCfg.id;
    const spacing = zoom < 18 ? 36 : 18;
    const first = Math.floor(minWorldX / spacing) * spacing;
    for (let x = first; x <= maxWorldX; x += spacing) {
      if (x < 6) continue;
      const wx = x + ((Math.abs(x * 13) % 7) - 3);
      const wy = sim.terrain.getHeight(wx);
      const sx = worldToScreenX(wx);
      const sy = worldToScreenY(wy);

      if (id === 'countryside' || id === 'alpine_fjord' || id === 'extreme_hills') {
        const h = zoom * (1.8 + (Math.abs(x) % 3) * 0.35);
        ctx.fillStyle = id === 'alpine_fjord' || id === 'extreme_hills' ? '#3F2E21' : '#5C3A21';
        ctx.fillRect(sx - zoom * 0.1, sy - h * 0.45, zoom * 0.2, h * 0.48);
        if (id === 'countryside') {
          ctx.fillStyle = '#15803D';
          ctx.beginPath();
          ctx.arc(sx, sy - h * 0.58, h * 0.34, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#22C55E';
          ctx.beginPath();
          ctx.arc(sx - h * 0.1, sy - h * 0.68, h * 0.22, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Layered evergreen alpine pines
          ctx.fillStyle = id === 'extreme_hills' ? '#1E3A2F' : '#0F4C5C';
          ctx.beginPath();
          ctx.moveTo(sx, sy - h * 1.05);
          ctx.lineTo(sx - h * 0.36, sy - h * 0.35);
          ctx.lineTo(sx + h * 0.36, sy - h * 0.35);
          ctx.closePath();
          ctx.fill();
        }
      } else if (id === 'desert' || id === 'red_canyon') {
        // Saguaro cactus or sandstone monolith
        const h = zoom * (1.4 + (Math.abs(x) % 3) * 0.45);
        ctx.fillStyle = id === 'red_canyon' ? '#9A3412' : '#15803D';
        ctx.beginPath();
        ctx.roundRect(sx - zoom * 0.12, sy - h, zoom * 0.24, h + zoom * 0.1, 4);
        ctx.fill();
        if (id === 'desert') {
          ctx.fillRect(sx - zoom * 0.38, sy - h * 0.68, zoom * 0.28, zoom * 0.14);
          ctx.fillRect(sx + zoom * 0.1, sy - h * 0.52, zoom * 0.28, zoom * 0.14);
        }
      } else if (id === 'neon_highway') {
        // Futuristic glowing cyan/magenta cyber light pylon
        const h = zoom * 2.5;
        ctx.fillStyle = '#0F172A';
        ctx.fillRect(sx - zoom * 0.08, sy - h, zoom * 0.16, h);
        ctx.fillStyle = Math.abs(x) % 32 === 0 ? '#F472B6' : '#22D3EE';
        ctx.fillRect(sx - zoom * 0.18, sy - h, zoom * 0.36, zoom * 0.14);
      } else if (id === 'volcano_caldera') {
        // Obsidian crag + pulsing magma vent
        const h = zoom * 1.4;
        ctx.fillStyle = '#18181B';
        ctx.beginPath();
        ctx.moveTo(sx - zoom * 0.45, sy + zoom * 0.1);
        ctx.lineTo(sx - zoom * 0.1, sy - h);
        ctx.lineTo(sx + zoom * 0.45, sy + zoom * 0.1);
        ctx.closePath();
        ctx.fill();
        const glow = 0.55 + 0.45 * Math.sin(timeSec * 4 + x);
        ctx.fillStyle = `rgba(251, 146, 60, ${glow})`;
        ctx.beginPath();
        ctx.arc(sx, sy - zoom * 0.12, zoom * 0.22, 0, Math.PI * 2);
        ctx.fill();
      } else if (id === 'jungle_ruins') {
        // Lush jungle fern / ruined stone totem
        const h = zoom * 2.2;
        ctx.fillStyle = '#57534E';
        ctx.fillRect(sx - zoom * 0.22, sy - h * 0.75, zoom * 0.44, h * 0.8);
        ctx.fillStyle = '#10B981';
        ctx.beginPath();
        ctx.ellipse(sx, sy - h * 0.85, zoom * 0.65, zoom * 0.22, -0.15, 0, Math.PI * 2);
        ctx.fill();
      } else if (id === 'aurora_flats') {
        // Shimmering glacial ice crystal spire
        const h = zoom * 1.5;
        ctx.fillStyle = 'rgba(52, 211, 153, 0.35)';
        ctx.beginPath();
        ctx.moveTo(sx, sy - h);
        ctx.lineTo(sx - zoom * 0.26, sy + zoom * 0.05);
        ctx.lineTo(sx + zoom * 0.26, sy + zoom * 0.05);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  private drawSkyDetails(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    track: TrackConfig,
    camX: number,
    timeSec: number
  ): void {
    if (track.weatherType === 'aurora') {
      // Starfield + Animated Aurora Borealis ribbons
      ctx.fillStyle = '#E2E8F0';
      for (let i = 0; i < 36; i++) {
        const sx = (((i * 197 - camX * 2) % width) + width) % width;
        const sy = (i * 73) % (height * 0.48);
        ctx.globalAlpha = 0.4 + 0.45 * Math.sin(timeSec * 2 + i);
        ctx.fillRect(sx, sy, 2, 2);
      }
      ctx.globalAlpha = 1;
      for (let b = 0; b < 3; b++) {
        const grad = ctx.createLinearGradient(0, height * 0.06, 0, height * 0.48);
        grad.addColorStop(0, b === 1 ? 'rgba(56, 189, 248, 0)' : 'rgba(52, 211, 153, 0)');
        grad.addColorStop(0.45, b === 1 ? 'rgba(56, 189, 248, 0.24)' : 'rgba(52, 211, 153, 0.28)');
        grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        for (let sx = 0; sx <= width; sx += 24) {
          const wave = Math.sin(sx * 0.012 + timeSec * 1.1 + b * 1.7 - camX * 0.01) * height * 0.06;
          if (sx === 0) ctx.moveTo(sx, height * (0.14 + b * 0.06) + wave);
          else ctx.lineTo(sx, height * (0.14 + b * 0.06) + wave);
        }
        ctx.lineTo(width, height * 0.5);
        ctx.lineTo(0, height * 0.5);
        ctx.closePath();
        ctx.fill();
      }
      return;
    }

    if (track.weatherType === 'stars') {
      ctx.fillStyle = '#F8FAFC';
      for (let i = 0; i < 42; i++) {
        const sx = (((i * 197 - camX * 2.5) % width) + width) % width;
        const sy = (i * 89) % (height * 0.55);
        const twinkle = 0.45 + 0.55 * Math.sin(timeSec * 2.2 + i);
        ctx.globalAlpha = twinkle;
        ctx.fillRect(sx, sy, i % 3 === 0 ? 2.5 : 1.5, i % 3 === 0 ? 2.5 : 1.5);
      }
      ctx.globalAlpha = 1;
      if (track.id === 'moon') {
        const earthX = width * 0.82;
        const earthY = height * 0.22;
        ctx.fillStyle = '#2563EB';
        ctx.beginPath();
        ctx.arc(earthX, earthY, Math.min(width, height) * 0.085, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#22C55E';
        ctx.beginPath();
        ctx.arc(earthX - 8, earthY - 4, Math.min(width, height) * 0.035, 0, Math.PI * 2);
        ctx.fill();
      } else {
        // Neon Highway glowing synthwave sun disk
        const sunX = width * 0.8;
        const sunY = height * 0.28;
        const r = Math.min(width, height) * 0.1;
        const sGrad = ctx.createLinearGradient(0, sunY - r, 0, sunY + r);
        sGrad.addColorStop(0, '#FDE047');
        sGrad.addColorStop(0.55, '#F472B6');
        sGrad.addColorStop(1, '#7C3AED');
        ctx.fillStyle = sGrad;
        ctx.beginPath();
        ctx.arc(sunX, sunY, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      const sunX = width * 0.82;
      const sunY = height * 0.2;
      const r = Math.min(width, height) * 0.075;
      ctx.fillStyle = track.sunColor;
      ctx.globalAlpha = 0.25;
      ctx.beginPath();
      ctx.arc(sunX, sunY, r * 1.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 0.95;
      ctx.beginPath();
      ctx.arc(sunX, sunY, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      if (
        track.id === 'countryside' ||
        track.id === 'arctic' ||
        track.id === 'extreme_hills' ||
        track.id === 'alpine_fjord' ||
        track.id === 'jungle_ruins'
      ) {
        ctx.fillStyle = 'rgba(255, 255, 255, 0.48)';
        for (let i = 0; i < 5; i++) {
          const cx =
            (((i * 310 - camX * 4 + timeSec * 6) % (width + 200) + width + 200) % (width + 200)) -
            100;
          const cy = height * (0.14 + (i % 3) * 0.08);
          ctx.beginPath();
          ctx.ellipse(cx, cy, 46, 18, 0, 0, Math.PI * 2);
          ctx.ellipse(cx + 26, cy - 8, 28, 16, 0, 0, Math.PI * 2);
          ctx.ellipse(cx - 24, cy - 4, 24, 14, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  private drawParallaxLayer(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    scroll: number,
    baseY: number,
    amp: number,
    freq: number,
    color: string
  ): void {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, height);
    const step = 28;
    for (let sx = 0; sx <= width + step; sx += step) {
      const worldSample = sx + scroll * 20;
      const h =
        Math.sin(worldSample * freq) * amp * 0.65 +
        Math.sin(worldSample * freq * 2.1 + 1.3) * amp * 0.35;
      ctx.lineTo(sx, baseY - h);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();
  }

  private drawTerrain(
    ctx: CanvasRenderingContext2D,
    _width: number,
    height: number,
    sim: GameSimulation,
    minWorldX: number,
    maxWorldX: number,
    worldToScreenX: (x: number) => number,
    worldToScreenY: (y: number) => number
  ): void {
    const track = sim.trackCfg;
    const stepMeters = Math.max(0.45, Math.min(2.4, 14 / Math.max(10, this.camera.zoom)));
    const startX = Math.floor(minWorldX / stepMeters) * stepMeters;

    const groundGrad = ctx.createLinearGradient(0, height * 0.45, 0, height);
    groundGrad.addColorStop(0, track.groundFillTop);
    groundGrad.addColorStop(1, track.groundFillBottom);

    ctx.beginPath();
    ctx.moveTo(worldToScreenX(startX), height + 10);
    for (let wx = startX; wx <= maxWorldX + stepMeters; wx += stepMeters) {
      const wy = sim.terrain.getHeight(wx);
      ctx.lineTo(worldToScreenX(wx), worldToScreenY(wy));
    }
    ctx.lineTo(worldToScreenX(maxWorldX + stepMeters), height + 10);
    ctx.closePath();
    ctx.fillStyle = groundGrad;
    ctx.fill();

    ctx.beginPath();
    let started = false;
    for (let wx = startX; wx <= maxWorldX + stepMeters; wx += stepMeters) {
      const sx = worldToScreenX(wx);
      const sy = worldToScreenY(sim.terrain.getHeight(wx));
      if (!started) {
        ctx.moveTo(sx, sy);
        started = true;
      } else {
        ctx.lineTo(sx, sy);
      }
    }
    ctx.lineWidth = Math.max(8, this.camera.zoom * 0.28);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.strokeStyle = track.surfaceStrokeColor;
    ctx.stroke();

    ctx.lineWidth = Math.max(3, this.camera.zoom * 0.1);
    ctx.strokeStyle = track.surfaceTrimColor;
    ctx.stroke();
  }

  private drawMilestones(
    ctx: CanvasRenderingContext2D,
    sim: GameSimulation,
    minWorldX: number,
    maxWorldX: number,
    worldToScreenX: (x: number) => number,
    worldToScreenY: (y: number) => number,
    zoom: number
  ): void {
    const first = Math.max(100, Math.ceil((minWorldX - 2) / 100) * 100);
    for (let m = first; m <= maxWorldX; m += 100) {
      const wx = m + 2;
      const wy = sim.terrain.getHeight(wx);
      const sx = worldToScreenX(wx);
      const sy = worldToScreenY(wy);

      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = Math.max(2, zoom * 0.07);
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx, sy - zoom * 1.85);
      ctx.stroke();

      ctx.fillStyle = '#0F172A';
      ctx.fillRect(sx - zoom * 0.65, sy - zoom * 2.25, zoom * 1.3, zoom * 0.56);
      ctx.strokeStyle = '#FACC15';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(sx - zoom * 0.65, sy - zoom * 2.25, zoom * 1.3, zoom * 0.56);

      ctx.fillStyle = '#F8FAFC';
      ctx.font = `700 ${Math.round(Math.max(10, zoom * 0.3))}px Outfit, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${m}m`, sx, sy - zoom * 1.97);
    }

    if (sim.bestDistance >= 20) {
      const bx = sim.bestDistance + 2;
      if (bx >= minWorldX && bx <= maxWorldX) {
        const by = sim.terrain.getHeight(bx);
        const sx = worldToScreenX(bx);
        const sy = worldToScreenY(by);
        ctx.strokeStyle = '#FACC15';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx, sy - zoom * 2.3);
        ctx.stroke();

        ctx.fillStyle = '#FACC15';
        ctx.beginPath();
        ctx.moveTo(sx, sy - zoom * 2.3);
        ctx.lineTo(sx + zoom * 0.9, sy - zoom * 2.0);
        ctx.lineTo(sx, sy - zoom * 1.7);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  private drawCollectible(
    ctx: CanvasRenderingContext2D,
    item: CollectibleItem,
    worldToScreenX: (x: number) => number,
    worldToScreenY: (y: number) => number,
    zoom: number,
    timeSec: number
  ): void {
    const bob = Math.sin(timeSec * 4.2 + item.x * 0.6) * 0.1;
    const sx = worldToScreenX(item.x);
    const sy = worldToScreenY(item.y + bob);

    if (item.kind === 'coin') {
      const r = zoom * 0.36;
      const spinScale = 0.55 + 0.45 * Math.abs(Math.cos(timeSec * 3.8 + item.id));
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(spinScale, 1);

      ctx.fillStyle = item.value >= 100 ? '#F59E0B' : '#FACC15';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.lineWidth = Math.max(2, zoom * 0.06);
      ctx.strokeStyle = '#FEF08A';
      ctx.stroke();

      ctx.fillStyle = '#92400E';
      ctx.font = `800 ${Math.round(Math.max(10, r * 0.92))}px Outfit, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(item.value), 0, 1);
      ctx.restore();
    } else if (item.kind === 'nitro') {
      const w = zoom * 0.68;
      const h = zoom * 0.92;
      const pulse = 1 + Math.sin(timeSec * 6.5 + item.id) * 0.1;
      ctx.save();
      ctx.translate(sx, sy);

      ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.95 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0284C7';
      ctx.strokeStyle = '#E0F2FE';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, zoom * 0.18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(-w * 0.34, -h * 0.25, w * 0.68, h * 0.22);
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(-w * 0.18, -h * 0.6, w * 0.36, h * 0.14);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `900 ${Math.round(Math.max(8, zoom * 0.22))}px Outfit, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('NOS', 0, h * 0.16);
      ctx.restore();
    } else {
      const w = zoom * 0.72;
      const h = zoom * 0.86;
      ctx.save();
      ctx.translate(sx, sy);

      ctx.fillStyle = 'rgba(239, 68, 68, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.85, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#DC2626';
      ctx.strokeStyle = '#FEE2E2';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, zoom * 0.12);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#991B1B';
      ctx.fillRect(-w * 0.25, -h * 0.42, w * 0.45, h * 0.14);
      ctx.fillStyle = '#FACC15';
      ctx.fillRect(w * 0.2, -h * 0.58, w * 0.18, h * 0.14);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(Math.max(9, zoom * 0.28))}px Outfit, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('FUEL', 0, h * 0.08);
      ctx.restore();
    }
  }

  private drawRemoteVehicle(
    ctx: CanvasRenderingContext2D,
    viewWidth: number,
    viewHeight: number,
    remote: RemoteCarRenderState,
    localDist: number,
    worldToScreenX: (x: number) => number,
    worldToScreenY: (y: number) => number,
    zoom: number,
    timeSec: number
  ): void {
    const cfg = VEHICLES[remote.vehicleId] || VEHICLES.ridge_hatch;
    const sx = worldToScreenX(remote.x);
    const sy = worldToScreenY(remote.y);

    // Off-screen directional indicator when opponent pulls ahead or falls behind
    const margin = zoom * 3.5;
    if (sx < -margin || sx > viewWidth + margin) {
      const onRight = sx > viewWidth + margin;
      const delta = remote.dist - localDist;
      const deltaLabel = delta >= 0 ? `+${delta}m` : `${delta}m`;
      const pillText = onRight
        ? `${remote.name} · ${deltaLabel} →`
        : `← ${remote.name} · ${deltaLabel}`;

      ctx.save();
      ctx.font = '800 12px Outfit, system-ui, sans-serif';
      const tw = ctx.measureText(pillText).width + 20;
      const clampedY = Math.max(92, Math.min(viewHeight - 110, sy));
      const px = onRight ? viewWidth - tw - 14 : 14;
      const py = clampedY - 16;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = remote.crashed ? 'rgba(244, 63, 94, 0.7)' : 'rgba(56, 189, 248, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(px, py, tw, 30, 10);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = remote.crashed ? '#FDA4AF' : '#E0F2FE';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(pillText, px + tw / 2, py + 15);
      ctx.restore();
      return;
    }

    // Render opponent car into an offscreen buffer at full alpha, then composite at 0.54 opacity
    // so overlapping vehicle parts never double-blend or look patchy.
    const boxW = Math.max(180, Math.ceil(zoom * 6.8));
    const boxH = Math.max(160, Math.ceil(zoom * 5.4));
    if (!this.remoteOffscreen) {
      this.remoteOffscreen = document.createElement('canvas');
    }
    if (this.remoteOffscreen.width !== boxW || this.remoteOffscreen.height !== boxH) {
      this.remoteOffscreen.width = boxW;
      this.remoteOffscreen.height = boxH;
    }
    const offCtx = this.remoteOffscreen.getContext('2d');
    if (offCtx) {
      offCtx.clearRect(0, 0, boxW, boxH);
      const originX = boxW * 0.5;
      const originY = boxH * 0.56;
      const offWorldToScreenX = (wx: number) => originX + (wx - remote.x) * zoom;
      const offWorldToScreenY = (wy: number) => originY - (wy - remote.y) * zoom;

      this.drawVehicleEntity(
        offCtx,
        cfg,
        remote.x,
        remote.y,
        remote.theta,
        remote.rearComp,
        remote.frontComp,
        remote.wheelAngle,
        remote.headBobOffset,
        remote.headTiltOffset,
        offWorldToScreenX,
        offWorldToScreenY,
        zoom,
        true,
        timeSec,
        Boolean(remote.nitroActive),
        Boolean(remote.abilityActive),
        Boolean(remote.jetFlying),
        remote.jetYaw ?? 1,
        remote.jetThrottle ?? 0.85,
        remote.gearDeploy ?? (remote.jetFlying ? 0 : 1),
        Boolean(remote.jetFlying && Math.hypot(remote.vx, remote.vy) >= 280)
      );

      ctx.save();
      ctx.globalAlpha = 0.54;
      ctx.drawImage(this.remoteOffscreen, sx - originX, sy - originY);
      ctx.restore();
    }

    // Crisp nameplate above opponent car
    ctx.save();
    const label = remote.crashed ? `${remote.name} · CRASHED` : `${remote.name} · ${remote.dist}m`;
    ctx.font = '800 11px Outfit, system-ui, sans-serif';
    const textW = ctx.measureText(label).width + 14;
    const tagY = sy - zoom * 1.95;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
    ctx.strokeStyle = remote.crashed ? 'rgba(244, 63, 94, 0.75)' : 'rgba(56, 189, 248, 0.75)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.roundRect(sx - textW / 2, tagY - 10, textW, 20, 6);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = remote.crashed ? '#FDA4AF' : '#BAE6FD';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, sx, tagY);
    ctx.restore();
  }

  private drawVehicle(
    ctx: CanvasRenderingContext2D,
    sim: GameSimulation,
    worldToScreenX: (x: number) => number,
    worldToScreenY: (y: number) => number,
    zoom: number,
    timeSec: number
  ): void {
    const v = sim.v;
    const machActive =
      Boolean(sim.vehicleCfg.canFly) && sim.isFlying && Math.hypot(v.vx, v.vy) >= 280;
    this.drawVehicleEntity(
      ctx,
      sim.vehicleCfg,
      v.x,
      v.y,
      v.theta,
      v.rearComp,
      v.frontComp,
      v.wheelAngle,
      v.headBobOffset,
      v.headTiltOffset,
      worldToScreenX,
      worldToScreenY,
      zoom,
      false,
      timeSec,
      sim.isNitroActive,
      sim.isAbilityActive,
      sim.isFlying,
      sim.jetYawVisual,
      sim.jetThrottle,
      sim.gearDeploy,
      machActive
    );
  }

  public renderVehicleShowcase(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    cfg: VehicleConfig,
    timeSec: number,
    showAbilityFx = false
  ): void {
    ctx.clearRect(0, 0, width, height);

    const bg = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      20,
      width * 0.5,
      height * 0.55,
      Math.max(width, height) * 0.7
    );
    bg.addColorStop(0, 'rgba(30, 41, 59, 0.92)');
    bg.addColorStop(1, 'rgba(2, 6, 23, 0.98)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // Subtle showroom floor pedestal & reflection
    const floorY = height * 0.78;
    const floorGrad = ctx.createLinearGradient(0, floorY - 8, 0, height);
    floorGrad.addColorStop(0, 'rgba(56, 189, 248, 0.14)');
    floorGrad.addColorStop(1, 'rgba(15, 23, 42, 0.95)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, floorY, width, height - floorY);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(width * 0.1, floorY);
    ctx.lineTo(width * 0.9, floorY);
    ctx.stroke();

    const zoom = Math.min(width / 4.6, height / 2.75);
    const vehicleCenterY = cfg.wheelRestY + cfg.wheelRadius - 0.08;
    const screenOriginX = width * 0.5;
    const screenOriginY = floorY - vehicleCenterY * zoom;

    const toScreenX = (wx: number) => screenOriginX + wx * zoom;
    const toScreenY = (wy: number) => screenOriginY - (wy - vehicleCenterY) * zoom;

    this.drawVehicleEntity(
      ctx,
      cfg,
      0,
      vehicleCenterY,
      0.02 * Math.sin(timeSec * 2.1),
      0.06,
      0.06,
      timeSec * 2.2,
      Math.sin(timeSec * 3) * 0.015,
      0,
      toScreenX,
      toScreenY,
      zoom,
      false,
      timeSec,
      false,
      showAbilityFx,
      cfg.canFly ? showAbilityFx : false,
      1,
      showAbilityFx ? 1 : 0.4,
      cfg.canFly && showAbilityFx ? 0 : 1,
      cfg.canFly ? showAbilityFx : false
    );
  }

  private drawNitroSpeedStreaks(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    timeSec: number,
    activeTimer: number
  ): void {
    const intensity = Math.min(1, activeTimer * 1.4);
    ctx.save();
    ctx.strokeStyle = `rgba(56, 189, 248, ${0.28 * intensity})`;
    ctx.lineWidth = 2.2;
    for (let i = 0; i < 16; i++) {
      const y = ((i * 97 + timeSec * 140) % height);
      const len = 70 + (i % 5) * 45;
      const x = width - (((timeSec * 1650 + i * 211) % (width + 260)) - 60);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + len, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawVehicleEntity(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    x: number,
    y: number,
    theta: number,
    rearComp: number,
    frontComp: number,
    wheelAngle: number,
    headBobOffset: number,
    headTiltOffset: number,
    worldToScreenX: (x: number) => number,
    worldToScreenY: (y: number) => number,
    zoom: number,
    isRemote: boolean,
    timeSec: number,
    nitroActive = false,
    abilityActive = false,
    jetFlying = false,
    jetYaw = 1,
    jetThrottle = 0.85,
    gearDeploy = 1,
    machActive = false
  ): void {
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    const cx = worldToScreenX(x);
    const cy = worldToScreenY(y);

    if (cfg.visualStyle === 'private_jet') {
      const yawScale = Math.abs(jetYaw) < 0.08 ? (jetYaw >= 0 ? 0.08 : -0.08) : jetYaw;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(yawScale, 1);
      ctx.rotate(-theta);

      if (jetFlying || machActive) {
        this.drawJetEffects(ctx, cfg, zoom, timeSec, jetFlying, jetThrottle, machActive);
      }

      this.drawPrivateJetChassis(
        ctx,
        cfg,
        zoom,
        timeSec,
        jetFlying,
        gearDeploy,
        jetThrottle,
        machActive,
        rearComp,
        frontComp,
        wheelAngle,
        headBobOffset,
        headTiltOffset,
        isRemote
      );

      ctx.restore();
      return;
    }

    const toScreen = (lx: number, lyUp: number) => {
      const wx = x + lx * cosT - lyUp * sinT;
      const wy = y + lx * sinT + lyUp * cosT;
      return {x: worldToScreenX(wx), y: worldToScreenY(wy)};
    };

    // Suspension struts & wheels
    const hasMidAxle = cfg.wheelCount === 3;
    const rearMount = toScreen(cfg.rearWheelX, -0.04);
    const frontMount = toScreen(cfg.frontWheelX, -0.04);
    const rearWheelPos = toScreen(cfg.rearWheelX, -cfg.wheelRestY + rearComp);
    const frontWheelPos = toScreen(cfg.frontWheelX, -cfg.wheelRestY + frontComp);
    const midComp = (rearComp + frontComp) * 0.5;
    const midMount = toScreen(0, -0.04);
    const midWheelPos = toScreen(0, -cfg.wheelRestY + midComp);

    this.drawStrut(ctx, rearMount, rearWheelPos, zoom, cfg);
    if (hasMidAxle) {
      this.drawStrut(ctx, midMount, midWheelPos, zoom, cfg);
    }
    this.drawStrut(ctx, frontMount, frontWheelPos, zoom, cfg);

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-theta);

    // 0. Back-layer Nitro & Ability Visual Effects
    if (abilityActive) {
      this.drawAbilityEffects(ctx, cfg, zoom, timeSec);
    }
    if (nitroActive) {
      this.drawNitroFlameCone(ctx, cfg, zoom, timeSec);
    }

    // 1. Driver torso, neck, arms & clean oval face
    const drvX = cfg.driverOffsetX * zoom;
    const drvY = cfg.driverOffsetY * zoom;
    this.drawDriverBodyAndHead(
      ctx,
      cfg,
      drvX,
      drvY,
      headBobOffset * zoom,
      headTiltOffset,
      zoom,
      isRemote
    );

    // 2. Detailed Vehicle Chassis Body
    this.drawVehicleChassis(ctx, cfg, zoom, timeSec);

    ctx.restore();

    // 3. Premium Wheels (including 6x6 middle axle when configured)
    this.drawWheel(ctx, rearWheelPos.x, rearWheelPos.y, cfg.wheelRadius * zoom, wheelAngle, cfg);
    if (hasMidAxle) {
      this.drawWheel(ctx, midWheelPos.x, midWheelPos.y, cfg.wheelRadius * zoom, wheelAngle, cfg);
    }
    this.drawWheel(ctx, frontWheelPos.x, frontWheelPos.y, cfg.wheelRadius * zoom, wheelAngle, cfg);
  }

  private drawNitroFlameCone(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    zoom: number,
    timeSec: number
  ): void {
    const w = cfg.chassisWidth * zoom;
    const flicker = 0.85 + 0.3 * Math.sin(timeSec * 45);
    const flameLen = zoom * 1.45 * flicker;
    const ex = -w * 0.49;
    const ey = zoom * 0.04;

    ctx.save();
    const grad = ctx.createLinearGradient(ex, ey, ex - flameLen, ey);
    grad.addColorStop(0, '#FFFFFF');
    grad.addColorStop(0.28, '#38BDF8');
    grad.addColorStop(0.7, '#F97316');
    grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(ex, ey - zoom * 0.22);
    ctx.lineTo(ex - flameLen, ey);
    ctx.lineTo(ex, ey + zoom * 0.22);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawAbilityEffects(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    zoom: number,
    timeSec: number
  ): void {
    if (!cfg.ability) return;
    const w = cfg.chassisWidth * zoom;
    const pulse = 0.8 + 0.2 * Math.sin(timeSec * 12);
    ctx.save();
    switch (cfg.ability.type) {
      case 'GLIDE_WINGS': {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-w * 0.25, -zoom * 0.22);
        ctx.lineTo(-w * 0.56, -zoom * 0.92);
        ctx.lineTo(w * 0.16, -zoom * 0.36);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'THRUSTER_FLIGHT': {
        const jetLen = zoom * (1.1 + 0.25 * Math.sin(timeSec * 40));
        ctx.fillStyle = 'rgba(56, 189, 248, 0.85)';
        [-w * 0.28, w * 0.22].forEach((jx) => {
          ctx.beginPath();
          ctx.moveTo(jx - zoom * 0.16, zoom * 0.28);
          ctx.lineTo(jx, zoom * 0.28 + jetLen);
          ctx.lineTo(jx + zoom * 0.16, zoom * 0.28);
          ctx.closePath();
          ctx.fill();
        });
        break;
      }
      case 'POWER_JUMP': {
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, zoom * 0.55, w * 0.48 * pulse, zoom * 0.22, 0, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
      case 'STUNT_GYRO': {
        ctx.strokeStyle = '#22D3EE';
        ctx.lineWidth = 2.5;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.ellipse(0, -zoom * 0.2, w * 0.54, zoom * 1.08, timeSec * 4, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
      case 'MAG_GRIP': {
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.78)';
        ctx.lineWidth = 3;
        [cfg.rearWheelX * zoom, cfg.frontWheelX * zoom].forEach((wx) => {
          ctx.beginPath();
          ctx.moveTo(wx, zoom * 0.45);
          ctx.lineTo(wx, zoom * 1.15);
          ctx.stroke();
        });
        break;
      }
      case 'COIN_MAGNET': {
        ctx.strokeStyle = `rgba(250, 204, 21, ${0.55 * pulse})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, -zoom * 0.15, w * 0.62 * pulse, 0, Math.PI * 2);
        ctx.stroke();
        break;
      }
      case 'HOVER_CUSHION': {
        const hoverGrad = ctx.createLinearGradient(0, zoom * 0.2, 0, zoom * 0.95);
        hoverGrad.addColorStop(0, 'rgba(34, 211, 238, 0.6)');
        hoverGrad.addColorStop(1, 'rgba(16, 185, 129, 0)');
        ctx.fillStyle = hoverGrad;
        ctx.beginPath();
        ctx.ellipse(0, zoom * 0.55, w * 0.52, zoom * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
        break;
      }
      case 'TIME_FLOAT': {
        ctx.fillStyle = 'rgba(167, 139, 250, 0.16)';
        ctx.strokeStyle = 'rgba(192, 132, 252, 0.75)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.ellipse(0, -zoom * 0.18, w * 0.58 * pulse, zoom * 1.12 * pulse, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;
      }
      case 'SHOCK_SLAM': {
        ctx.strokeStyle = 'rgba(251, 146, 60, 0.85)';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, zoom * 0.15, w * 0.52 * pulse, 0, Math.PI);
        ctx.stroke();
        break;
      }
      case 'OVERDRIVE_SURGE': {
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.8)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.roundRect(-w * 0.52, -zoom * 0.78, w * 1.04, zoom * 1.1, zoom * 0.25);
        ctx.stroke();
        break;
      }
    }
    ctx.restore();
  }

  private drawStrut(
    ctx: CanvasRenderingContext2D,
    mount: {x: number; y: number},
    hub: {x: number; y: number},
    zoom: number,
    cfg: VehicleConfig
  ): void {
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = Math.max(3, zoom * 0.13);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(mount.x, mount.y);
    ctx.lineTo(hub.x, hub.y);
    ctx.stroke();

    // Coilover spring in vehicle accent color
    ctx.strokeStyle = cfg.accentColor;
    ctx.lineWidth = Math.max(2, zoom * 0.06);
    ctx.beginPath();
    const coils = 5;
    for (let i = 0; i <= coils; i++) {
      const t = i / coils;
      const px = mount.x + (hub.x - mount.x) * t;
      const py = mount.y + (hub.y - mount.y) * t;
      const offset = i === 0 || i === coils ? 0 : (i % 2 === 0 ? 1 : -1) * zoom * 0.085;
      ctx.lineTo(px + offset, py);
    }
    ctx.stroke();
  }

  private drawWheel(
    ctx: CanvasRenderingContext2D,
    sx: number,
    sy: number,
    r: number,
    angle: number,
    cfg: VehicleConfig
  ): void {
    ctx.save();
    ctx.translate(sx, sy);

    // Non-rotating brake caliper detail inside sports/default wheels
    const isSports = cfg.category === 'sports' || cfg.category === 'supercar';
    const isMonster = cfg.category === 'monster';

    ctx.rotate(angle);

    // Outer tire carcass
    ctx.fillStyle = '#090D16';
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Tire sidewall profile ring
    ctx.strokeStyle = isSports ? '#1E293B' : '#1E293B';
    ctx.lineWidth = Math.max(1.5, r * 0.08);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2);
    ctx.stroke();

    if (!isSports) {
      // Aggressive off-road tread lugs on SUV/Moto/Monster/Buggy
      ctx.fillStyle = '#1E293B';
      const lugs = isMonster ? 12 : 10;
      for (let i = 0; i < lugs; i++) {
        const a = (i / lugs) * Math.PI * 2;
        ctx.save();
        ctx.rotate(a);
        ctx.fillRect(r - r * 0.13, -r * 0.09, r * 0.16, r * 0.18);
        ctx.restore();
      }
    }

    // Alloy rim barrel
    const rimR = isSports ? r * 0.7 : r * 0.58;
    ctx.fillStyle = isSports ? '#0F172A' : '#1E293B';
    ctx.beginPath();
    ctx.arc(0, 0, rimR, 0, Math.PI * 2);
    ctx.fill();

    // Rim lip
    ctx.strokeStyle = isSports ? cfg.secondaryColor : cfg.accentColor;
    ctx.lineWidth = Math.max(1.5, r * 0.07);
    ctx.beginPath();
    ctx.arc(0, 0, rimR * 0.94, 0, Math.PI * 2);
    ctx.stroke();

    // Brake disc & caliper behind spokes
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(0, 0, rimR * 0.65, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = cfg.caliperColor;
    ctx.beginPath();
    ctx.arc(rimR * 0.42, 0, rimR * 0.18, -0.7, 0.7);
    ctx.fill();

    // Distinct spoke pattern per vehicle style
    if (cfg.id === 'hyper_wedge') {
      // Turbine aero-blade spokes
      ctx.strokeStyle = cfg.accentColor;
      ctx.lineWidth = Math.max(2, r * 0.09);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.quadraticCurveTo(
          Math.cos(a + 0.35) * rimR * 0.55,
          Math.sin(a + 0.35) * rimR * 0.55,
          Math.cos(a) * rimR * 0.88,
          Math.sin(a) * rimR * 0.88
        );
        ctx.stroke();
      }
    } else if (isSports) {
      // Y-spoke / multi-spoke forged racing rim
      ctx.strokeStyle = '#E2E8F0';
      ctx.lineWidth = Math.max(1.6, r * 0.065);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a - 0.18) * rimR * 0.9, Math.sin(a - 0.18) * rimR * 0.9);
        ctx.moveTo(0, 0);
        ctx.lineTo(Math.cos(a + 0.18) * rimR * 0.9, Math.sin(a + 0.18) * rimR * 0.9);
        ctx.stroke();
      }
    } else {
      // 6-spoke heavy duty rally / beadlock spokes
      ctx.strokeStyle = cfg.accentColor;
      ctx.lineWidth = Math.max(2, r * 0.1);
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * -rimR * 0.86, Math.sin(a) * -rimR * 0.86);
        ctx.lineTo(Math.cos(a) * rimR * 0.86, Math.sin(a) * rimR * 0.86);
        ctx.stroke();
      }
    }

    // Centerlock hub nut
    ctx.fillStyle = cfg.bodyColor;
    ctx.beginPath();
    ctx.arc(0, 0, rimR * 0.24, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawDriverBodyAndHead(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    drvX: number,
    drvY: number,
    headBobY: number,
    headTilt: number,
    zoom: number,
    isRemote = false
  ): void {
    // 1. Driver Racing Suit / Orange Tee Torso with Collar
    const suitMain = isRemote ? '#0284C7' : '#EA580C';
    const suitTrim = isRemote ? '#0369A1' : '#C2410C';
    ctx.fillStyle = suitMain;
    ctx.beginPath();
    ctx.roundRect(drvX - zoom * 0.24, drvY - zoom * 0.04, zoom * 0.48, zoom * 0.62, zoom * 0.14);
    ctx.fill();

    // Subtle chest shoulder stripe
    ctx.fillStyle = suitTrim;
    ctx.fillRect(drvX - zoom * 0.22, drvY + zoom * 0.05, zoom * 0.44, zoom * 0.07);

    // Natural skin-tone neck connecting body seamlessly into the oval face
    ctx.fillStyle = '#C99072';
    ctx.beginPath();
    ctx.roundRect(
      drvX - zoom * 0.08,
      drvY - zoom * 0.25 - headBobY * 0.35,
      zoom * 0.2,
      zoom * 0.28,
      zoom * 0.06
    );
    ctx.fill();

    // Crew-neck collar rim around base of neck
    ctx.strokeStyle = isRemote ? '#075985' : '#9A3412';
    ctx.lineWidth = Math.max(2, zoom * 0.06);
    ctx.beginPath();
    ctx.arc(drvX + zoom * 0.02, drvY - zoom * 0.01, zoom * 0.13, 0.15, Math.PI - 0.15);
    ctx.stroke();

    // Arm reaching forward to steering wheel / handlebars
    ctx.strokeStyle = '#C99072';
    ctx.lineWidth = Math.max(4, zoom * 0.13);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(drvX + zoom * 0.06, drvY + zoom * 0.14);
    ctx.lineTo(drvX + zoom * 0.5, drvY + zoom * 0.23);
    ctx.stroke();

    // Sleeve
    ctx.strokeStyle = suitMain;
    ctx.lineWidth = Math.max(5, zoom * 0.16);
    ctx.beginPath();
    ctx.moveTo(drvX + zoom * 0.04, drvY + zoom * 0.14);
    ctx.lineTo(drvX + zoom * 0.25, drvY + zoom * 0.19);
    ctx.stroke();

    // Steering wheel / column
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = Math.max(2.5, zoom * 0.075);
    ctx.beginPath();
    ctx.moveTo(drvX + zoom * 0.45, drvY + zoom * 0.13);
    ctx.lineTo(drvX + zoom * 0.55, drvY + zoom * 0.35);
    ctx.stroke();

    // 2. CLEAN OVAL DRIVER FACE (Default AND Camera/Gallery use the exact same oval design,
    // ZERO black borders, ZERO black side backgrounds, 100% unstretched proportions!)
    const headCenterX = drvX + zoom * 0.03;
    const headCenterY = drvY - zoom * 0.36 - headBobY;
    const ovalRx = zoom * 0.33;
    const ovalRy = zoom * 0.42;

    ctx.save();
    ctx.translate(headCenterX, headCenterY);
    ctx.rotate(headTilt);

    // Clean oval clip path with zero outer black border
    ctx.beginPath();
    ctx.ellipse(0, 0, ovalRx, ovalRy, 0, 0, Math.PI * 2);
    ctx.clip();

    const activeCustomImg = isRemote ? this.remoteDriverImg : this.customDriverImg;
    const activeCustomLoaded = isRemote ? this.remoteDriverLoaded : this.customDriverLoaded;

    if (activeCustomImg && activeCustomLoaded && activeCustomImg.naturalWidth > 0) {
      const iw = activeCustomImg.naturalWidth;
      const ih = activeCustomImg.naturalHeight;
      // Exact proportional cover scaling (1:1 aspect ratio preserved, never distorted!)
      const scale = Math.max((ovalRx * 2.04) / iw, (ovalRy * 2.04) / ih);
      const drawW = iw * scale;
      const drawH = ih * scale;
      ctx.drawImage(activeCustomImg, -drawW * 0.5, -drawH * 0.5, drawW, drawH);
    } else if (
      this.defaultDriverLoaded &&
      this.defaultDriverImg &&
      this.defaultDriverImg.naturalWidth > 0
    ) {
      // Sample clean centered face region of driver_front.jpg (0.28..0.72 X, 0.25..0.75 Y)
      // so zero dark surrounding tiles enter the oval while preserving 100% original face proportions!
      const iw = this.defaultDriverImg.naturalWidth;
      const ih = this.defaultDriverImg.naturalHeight;
      const sx = iw * 0.275;
      const sy = ih * 0.255;
      const sw = iw * 0.45;
      const sh = ih * 0.5;
      const scale = Math.max((ovalRx * 2.04) / sw, (ovalRy * 2.04) / sh);
      const drawW = sw * scale;
      const drawH = sh * scale;
      ctx.drawImage(
        this.defaultDriverImg,
        sx,
        sy,
        sw,
        sh,
        -drawW * 0.5,
        -drawH * 0.5,
        drawW,
        drawH
      );
    } else {
      ctx.fillStyle = '#C99072';
      ctx.fillRect(-ovalRx, -ovalRy, ovalRx * 2, ovalRy * 2);
    }

    ctx.restore();

    // Open-cockpit / roll-bar arch behind/above driver (clean slender silhouette, never blocking face)
    if (cfg.hasRollCage) {
      ctx.strokeStyle = cfg.rollCageColor;
      ctx.lineWidth = Math.max(2.5, zoom * 0.085);
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-cfg.chassisWidth * 0.32 * zoom, -zoom * 0.12);
      ctx.lineTo(-cfg.chassisWidth * 0.2 * zoom, -zoom * 1.12);
      ctx.lineTo(cfg.chassisWidth * 0.16 * zoom, -zoom * 1.06);
      ctx.lineTo(cfg.chassisWidth * 0.28 * zoom, -zoom * 0.18);
      ctx.stroke();
    }
  }

  private drawVehicleChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    zoom: number,
    timeSec = 0
  ): void {
    const w = cfg.chassisWidth * zoom;
    const h = cfg.chassisHeight * zoom;

    switch (cfg.visualStyle) {
      case 'moto':
        this.drawMotoChassis(ctx, cfg, zoom);
        return;
      case 'hyper_wedge':
        this.drawHyperWedgeChassis(ctx, cfg, w, h, zoom);
        return;
      case 'proto_lmp':
        this.drawProtoLmpChassis(ctx, cfg, w, h, zoom);
        return;
      case 'buggy':
        this.drawBuggyChassis(ctx, cfg, w, h, zoom);
        return;
      case 'monster':
        this.drawMonsterChassis(ctx, cfg, w, h, zoom);
        return;
      case 'monster_6x6':
        this.drawMonsterChassis(ctx, cfg, w, h, zoom);
        // Roof roll-bar beacon
        ctx.fillStyle = cfg.accentColor;
        ctx.fillRect(-w * 0.1, -h * 0.72, zoom * 0.28, zoom * 0.14);
        return;
      case 'monster_shark':
        this.drawMonsterSharkChassis(ctx, cfg, w, h, zoom);
        return;
      case 'monster_dozer':
        this.drawMonsterDozerChassis(ctx, cfg, w, h, zoom);
        return;
      case 'monster_dragon':
        this.drawMonsterDragonChassis(ctx, cfg, w, h, zoom);
        return;
      case 'hatch':
        this.drawHatchChassis(ctx, cfg, w, h, zoom);
        return;
      case 'snowcat':
        this.drawSnowcatChassis(ctx, cfg, w, h, zoom);
        return;
      case 'drift':
        this.drawDriftChassis(ctx, cfg, w, h, zoom);
        return;
      case 'muscle':
        this.drawMuscleChassis(ctx, cfg, w, h, zoom);
        return;
      case 'cyber':
        this.drawCyberChassis(ctx, cfg, w, h, zoom);
        return;
      case 'plane_car':
        this.drawPlaneCarChassis(ctx, cfg, w, h, zoom, timeSec);
        return;
      case 'pogo':
        this.drawPogoChassis(ctx, cfg, w, h, zoom);
        return;
      case 'hovercraft':
        this.drawHovercraftChassis(ctx, cfg, w, h, zoom, timeSec);
        return;
      case 'train':
        this.drawTrainChassis(ctx, cfg, w, h, zoom);
        return;
      case 'rover':
        this.drawRoverChassis(ctx, cfg, w, h, zoom);
        return;
      case 'dragster':
        this.drawDragsterChassis(ctx, cfg, w, h, zoom);
        return;
      case 'ufo':
        this.drawUfoChassis(ctx, cfg, w, h, zoom, timeSec);
        return;
      case 'crawler':
        this.drawCrawlerChassis(ctx, cfg, w, h, zoom);
        return;
    }

    // DEFAULT VEHICLE: Apex Trailblazer (Modern Twin-Turbo Rally SUV)
    // Dual chrome exhaust pipes
    ctx.fillStyle = '#94A3B8';
    ctx.fillRect(-w * 0.53, h * 0.12, w * 0.1, zoom * 0.09);

    // Lower graphite chassis skirt & armored skid plate
    ctx.fillStyle = cfg.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(-w * 0.48, h * 0.3);
    ctx.lineTo(-w * 0.46, -h * 0.05);
    ctx.lineTo(w * 0.46, -h * 0.05);
    ctx.lineTo(w * 0.51, h * 0.22);
    ctx.lineTo(w * 0.43, h * 0.34);
    ctx.closePath();
    ctx.fill();

    // Sculpted Crimson Pearl SUV body + vented hood + fastback roof rear spoiler
    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w * 0.48, h * 0.14);
    ctx.lineTo(-w * 0.45, -h * 0.42); // Rear bumper/hatch
    ctx.lineTo(-w * 0.36, -h * 0.56); // Rear roof spoiler tip
    ctx.lineTo(-w * 0.22, -h * 0.46); // Roof rear
    ctx.lineTo(w * 0.04, -h * 0.48); // Mid cabin beltline
    ctx.lineTo(w * 0.14, -h * 0.28); // Windshield base
    ctx.lineTo(w * 0.34, -h * 0.35); // Hood power dome
    ctx.lineTo(w * 0.48, -h * 0.2); // Aggressive nose grille
    ctx.lineTo(w * 0.51, h * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Gold rally livery diagonal slash & rocker stripe
    ctx.fillStyle = cfg.accentColor;
    ctx.beginPath();
    ctx.moveTo(-w * 0.42, h * 0.02);
    ctx.lineTo(w * 0.44, -h * 0.08);
    ctx.lineTo(w * 0.44, h * 0.04);
    ctx.lineTo(-w * 0.42, h * 0.12);
    ctx.closePath();
    ctx.fill();

    // Muscular dark wheel arch flares
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(cfg.rearWheelX * zoom, h * 0.28, zoom * 0.5, Math.PI, 0);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cfg.frontWheelX * zoom, h * 0.28, zoom * 0.5, Math.PI, 0);
    ctx.fill();

    // Roof LED trail light pod
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(-zoom * 0.08, -zoom * 1.18, zoom * 0.34, zoom * 0.12);
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(zoom * 0.2, -zoom * 1.16, zoom * 0.09, zoom * 0.08);

    // Twin projector LED headlights + glowing amber DRL bar
    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.roundRect(w * 0.42, -h * 0.2, zoom * 0.22, zoom * 0.11, 3);
    ctx.fill();
    ctx.fillStyle = '#FDE047';
    ctx.beginPath();
    ctx.arc(w * 0.46, -h * 0.15, zoom * 0.06, 0, Math.PI * 2);
    ctx.fill();

    // Sleek taillight LED bar
    ctx.fillStyle = '#FB7185';
    ctx.fillRect(-w * 0.47, -h * 0.34, zoom * 0.14, zoom * 0.09);

    // Front anodized skid bumper
    ctx.fillStyle = '#CBD5E1';
    ctx.beginPath();
    ctx.roundRect(w * 0.43, h * 0.12, zoom * 0.26, zoom * 0.14, 4);
    ctx.fill();
  }

  private drawMotoChassis(ctx: CanvasRenderingContext2D, cfg: VehicleConfig, zoom: number): void {
    // Inverted golden USD front forks
    ctx.strokeStyle = '#FBBF24';
    ctx.lineWidth = Math.max(4, zoom * 0.12);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cfg.frontWheelX * zoom * 0.62, -zoom * 0.46);
    ctx.lineTo(cfg.frontWheelX * zoom * 0.94, zoom * 0.06);
    ctx.stroke();

    // Rear swingarm & trellis frame
    ctx.strokeStyle = cfg.secondaryColor;
    ctx.lineWidth = Math.max(4.5, zoom * 0.14);
    ctx.beginPath();
    ctx.moveTo(cfg.rearWheelX * zoom * 0.95, zoom * 0.08);
    ctx.lineTo(-zoom * 0.25, -zoom * 0.12);
    ctx.lineTo(cfg.frontWheelX * zoom * 0.65, -zoom * 0.4);
    ctx.stroke();

    // Sculpted futuristic fairing + tail cowl
    ctx.fillStyle = cfg.bodyColor;
    ctx.beginPath();
    ctx.moveTo(-zoom * 0.92, -zoom * 0.34);
    ctx.lineTo(-zoom * 0.25, -zoom * 0.36);
    ctx.lineTo(zoom * 0.46, -zoom * 0.5);
    ctx.lineTo(zoom * 0.72, -zoom * 0.32);
    ctx.lineTo(zoom * 0.32, -zoom * 0.14);
    ctx.lineTo(-zoom * 0.55, -zoom * 0.2);
    ctx.closePath();
    ctx.fill();

    // Neon accent decal & LED visor headlight
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-zoom * 0.45, -zoom * 0.33, zoom * 0.78, zoom * 0.07);
    ctx.fillStyle = '#E0F2FE';
    ctx.beginPath();
    ctx.roundRect(zoom * 0.58, -zoom * 0.43, zoom * 0.18, zoom * 0.1, 3);
    ctx.fill();

    // Titanium exhaust canister
    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.roundRect(-zoom * 0.88, -zoom * 0.16, zoom * 0.46, zoom * 0.12, 4);
    ctx.fill();
  }

  private drawMonsterChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    // Tubular lifted lower frame
    ctx.fillStyle = cfg.secondaryColor;
    ctx.fillRect(-w * 0.44, h * 0.05, w * 0.88, h * 0.22);

    // Muscular trophy truck shell
    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w * 0.48, h * 0.1);
    ctx.lineTo(-w * 0.46, -h * 0.42);
    ctx.lineTo(-w * 0.14, -h * 0.42);
    ctx.lineTo(w * 0.06, -h * 0.54);
    ctx.lineTo(w * 0.44, -h * 0.36);
    ctx.lineTo(w * 0.5, h * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bold amber racing graphics
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-w * 0.44, -h * 0.18, w * 0.9, h * 0.14);

    // Armored front steel bull-bar + LED flood bar
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = Math.max(2.5, zoom * 0.08);
    ctx.beginPath();
    ctx.moveTo(w * 0.46, h * 0.14);
    ctx.lineTo(w * 0.56, -h * 0.08);
    ctx.lineTo(w * 0.47, -h * 0.28);
    ctx.stroke();

    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(w * 0.46, -h * 0.24, zoom * 0.16, zoom * 0.1);
  }

  private drawBuggyChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    // Exposed sidepod belly pan
    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = '#022C22';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w * 0.45, h * 0.22);
    ctx.lineTo(-w * 0.42, -h * 0.35);
    ctx.lineTo(w * 0.15, -h * 0.38);
    ctx.lineTo(w * 0.48, -h * 0.15);
    ctx.lineTo(w * 0.46, h * 0.2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Twin turbo rear wing
    ctx.fillStyle = cfg.secondaryColor;
    ctx.fillRect(-w * 0.48, -zoom * 0.9, zoom * 0.12, zoom * 0.65);
    ctx.fillStyle = cfg.accentColor;
    ctx.beginPath();
    ctx.roundRect(-w * 0.56, -zoom * 1.0, zoom * 0.48, zoom * 0.14, 4);
    ctx.fill();

    // Front twin rally lights
    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.arc(w * 0.46, -h * 0.12, zoom * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }

  // SPORTS CAR 1: Solstice GT-R (Sleek Long-Hood Grand Tourer Coupe)
  private drawGtCoupeChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    // Carbon front splitter, rocker aero skirt & rear diffuser
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.roundRect(-w * 0.51, h * 0.1, w * 1.05, h * 0.18, 4);
    ctx.fill();

    // Sculpted GT fastback body silhouette
    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = '#0B1120';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-w * 0.49, h * 0.12);
    ctx.lineTo(-w * 0.5, -h * 0.28); // Rear haunch
    ctx.lineTo(-w * 0.35, -h * 0.44); // Fastback deck
    ctx.lineTo(-w * 0.12, -h * 0.52); // Roofline peak
    ctx.lineTo(w * 0.1, -h * 0.34); // Swept windshield base
    ctx.lineTo(w * 0.44, -h * 0.25); // Long sculpted GT hood
    ctx.lineTo(w * 0.52, -h * 0.04); // Sharp nose grille
    ctx.lineTo(w * 0.5, h * 0.14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Champagne silver twin racing beltline & side vent
    ctx.fillStyle = cfg.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(-w * 0.46, -h * 0.08);
    ctx.lineTo(w * 0.46, -h * 0.12);
    ctx.lineTo(w * 0.46, -h * 0.02);
    ctx.lineTo(-w * 0.46, h * 0.03);
    ctx.closePath();
    ctx.fill();

    // Tinted coupe rear quarter glass
    ctx.fillStyle = '#020617';
    ctx.beginPath();
    ctx.moveTo(-w * 0.28, -h * 0.38);
    ctx.lineTo(-w * 0.08, -h * 0.48);
    ctx.lineTo(w * 0.05, -h * 0.35);
    ctx.closePath();
    ctx.fill();

    // Swan-neck carbon rear GT wing
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(-w * 0.46, -h * 0.84, zoom * 0.09, h * 0.56);
    ctx.fillStyle = cfg.accentColor;
    ctx.beginPath();
    ctx.moveTo(-w * 0.56, -h * 0.88);
    ctx.lineTo(-w * 0.32, -h * 0.8);
    ctx.lineTo(-w * 0.35, -h * 0.94);
    ctx.lineTo(-w * 0.58, -h * 0.96);
    ctx.closePath();
    ctx.fill();

    // Razor cyan-white LED blade headlights + crimson taillight
    ctx.fillStyle = '#E0F2FE';
    ctx.beginPath();
    ctx.moveTo(w * 0.38, -h * 0.2);
    ctx.lineTo(w * 0.51, -h * 0.1);
    ctx.lineTo(w * 0.42, -h * 0.06);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#F43F5E';
    ctx.fillRect(-w * 0.5, -h * 0.24, zoom * 0.16, zoom * 0.08);
  }

  // SPORTS CAR 2: Phantom V12 (Futuristic Mid-Engine Wedge Supercar)
  private drawHyperWedgeChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    // Low carbon aero undertray & aggressive front aero canard + rear diffuser
    ctx.fillStyle = '#09090B';
    ctx.beginPath();
    ctx.moveTo(-w * 0.52, h * 0.18);
    ctx.lineTo(-w * 0.44, -h * 0.06);
    ctx.lineTo(w * 0.55, h * 0.04);
    ctx.lineTo(w * 0.53, h * 0.18);
    ctx.closePath();
    ctx.fill();

    // Dramatic low-nose wedge hypercar body
    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = '#09090B';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, h * 0.06);
    ctx.lineTo(-w * 0.48, -h * 0.38); // Aggressive rear deck
    ctx.lineTo(-w * 0.15, -h * 0.44); // Mid-engine cover
    ctx.lineTo(w * 0.06, -h * 0.52); // Forward-set fighter canopy peak
    ctx.lineTo(w * 0.28, -h * 0.26); // Low swept wedge hood
    ctx.lineTo(w * 0.54, -h * 0.04); // Razor front nose tip
    ctx.lineTo(w * 0.49, h * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Sculpted satin-black scissor side air intake blade
    ctx.fillStyle = cfg.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(-w * 0.26, -h * 0.24);
    ctx.lineTo(w * 0.02, -h * 0.14);
    ctx.lineTo(-w * 0.04, h * 0.08);
    ctx.lineTo(-w * 0.3, h * 0.04);
    ctx.closePath();
    ctx.fill();

    // Electric yellow aero pinstripe along wedge shoulder
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-w * 0.44, -h * 0.34, w * 0.32, zoom * 0.055);

    // Flying-buttress twin-element active rear wing
    ctx.fillStyle = '#09090B';
    ctx.fillRect(-w * 0.48, -h * 0.82, zoom * 0.1, h * 0.46);
    ctx.fillStyle = cfg.bodyColor;
    ctx.beginPath();
    ctx.roundRect(-w * 0.58, -h * 0.92, zoom * 0.56, zoom * 0.12, 3);
    ctx.fill();

    // Glowing plasma exhaust & sharp amber LED fang headlight
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(-w * 0.52, -h * 0.02, zoom * 0.07, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FEF08A';
    ctx.beginPath();
    ctx.moveTo(w * 0.34, -h * 0.22);
    ctx.lineTo(w * 0.52, -h * 0.07);
    ctx.lineTo(w * 0.44, -h * 0.04);
    ctx.closePath();
    ctx.fill();
  }

  // SPORTS CAR 3: Aether LeMans (Futuristic Hyper-Prototype Endurance Racer)
  private drawProtoLmpChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    // Ground-effect carbon floor & splitter
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.roundRect(-w * 0.52, h * 0.08, w * 1.07, h * 0.18, 4);
    ctx.fill();

    // Sweeping LMP wheel-pod fenders + central dorsal aero shark-fin
    ctx.fillStyle = cfg.secondaryColor;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, h * 0.08);
    ctx.lineTo(-w * 0.49, -h * 0.46); // Rear LMP wheel pod
    ctx.lineTo(-w * 0.28, -h * 0.62); // Central dorsal shark fin
    ctx.lineTo(-w * 0.05, -h * 0.56); // Teardrop cockpit spine
    ctx.lineTo(w * 0.12, -h * 0.24); // Low nose tunnel
    ctx.lineTo(w * 0.28, -h * 0.42); // Sculpted front LMP fender crest
    ctx.lineTo(w * 0.52, -h * 0.26);
    ctx.lineTo(w * 0.54, h * 0.08);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Electric Teal lower aero sidepods
    ctx.fillStyle = cfg.bodyColor;
    ctx.beginPath();
    ctx.moveTo(-w * 0.46, h * 0.08);
    ctx.lineTo(-w * 0.44, -h * 0.26);
    ctx.lineTo(w * 0.48, -h * 0.22);
    ctx.lineTo(w * 0.51, h * 0.08);
    ctx.closePath();
    ctx.fill();

    // Neon Lime signature prototype racing stripes
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-w * 0.44, -h * 0.14, w * 0.92, zoom * 0.065);

    // Massive dual-plane endurance rear wing
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(-w * 0.48, -h * 0.98, zoom * 0.1, h * 0.56);
    ctx.fillStyle = cfg.bodyColor;
    ctx.fillRect(-w * 0.58, -h * 1.04, zoom * 0.62, zoom * 0.14);
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-w * 0.58, -h * 0.9, zoom * 0.56, zoom * 0.055);

    // Matrix laser headlamps + rear endurance rain light
    ctx.fillStyle = '#ECFEFF';
    ctx.fillRect(w * 0.41, -h * 0.26, zoom * 0.2, zoom * 0.09);
    ctx.fillStyle = '#A3E635';
    ctx.fillRect(w * 0.43, -h * 0.15, zoom * 0.18, zoom * 0.05);
    ctx.fillStyle = '#EF4444';
    ctx.fillRect(-w * 0.52, -h * 0.24, zoom * 0.1, zoom * 0.18);
  }

  private drawHatchChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    ctx.fillStyle = cfg.secondaryColor;
    ctx.fillRect(-w * 0.47, h * 0.1, w * 0.96, h * 0.2);

    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w * 0.48, h * 0.14);
    ctx.lineTo(-w * 0.44, -h * 0.42);
    ctx.lineTo(-w * 0.24, -h * 0.58);
    ctx.lineTo(w * 0.06, -h * 0.52);
    ctx.lineTo(w * 0.22, -h * 0.28);
    ctx.lineTo(w * 0.49, -h * 0.16);
    ctx.lineTo(w * 0.5, h * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rally hatch roof spoiler & livery accent
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-w * 0.52, -h * 0.52, zoom * 0.34, zoom * 0.1);
    ctx.fillRect(-w * 0.42, -h * 0.06, w * 0.86, zoom * 0.09);

    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(w * 0.42, -h * 0.14, zoom * 0.18, zoom * 0.1);
  }

  private drawBajaChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    ctx.fillStyle = cfg.secondaryColor;
    ctx.fillRect(-w * 0.45, h * 0.08, w * 0.9, h * 0.2);

    // Tilted desert spare tire on rear bed
    ctx.fillStyle = '#09090B';
    ctx.save();
    ctx.translate(-w * 0.36, -h * 0.28);
    ctx.rotate(-0.45);
    ctx.fillRect(-zoom * 0.32, -zoom * 0.12, zoom * 0.64, zoom * 0.24);
    ctx.restore();

    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w * 0.46, h * 0.12);
    ctx.lineTo(-w * 0.28, -h * 0.36);
    ctx.lineTo(w * 0.06, -h * 0.48);
    ctx.lineTo(w * 0.48, -h * 0.28);
    ctx.lineTo(w * 0.5, h * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-w * 0.34, -h * 0.1, w * 0.78, zoom * 0.09);
  }

  private drawSnowcatChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    ctx.fillStyle = cfg.secondaryColor;
    ctx.fillRect(-w * 0.46, h * 0.05, w * 0.92, h * 0.22);

    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w * 0.46, h * 0.1);
    ctx.lineTo(-w * 0.44, -h * 0.5);
    ctx.lineTo(w * 0.12, -h * 0.5);
    ctx.lineTo(w * 0.38, -h * 0.25);
    ctx.lineTo(w * 0.48, h * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Front snow plow blade
    ctx.fillStyle = cfg.accentColor;
    ctx.beginPath();
    ctx.moveTo(w * 0.48, -h * 0.1);
    ctx.lineTo(w * 0.58, h * 0.24);
    ctx.lineTo(w * 0.45, h * 0.24);
    ctx.closePath();
    ctx.fill();
  }

  private drawMonsterSharkChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    this.drawMonsterChassis(ctx, cfg, w, h, zoom);
    // Dorsal shark fin on roof
    ctx.fillStyle = cfg.bodyColor;
    ctx.beginPath();
    ctx.moveTo(-w * 0.16, -h * 0.42);
    ctx.lineTo(-w * 0.28, -h * 0.95);
    ctx.lineTo(w * 0.02, -h * 0.48);
    ctx.closePath();
    ctx.fill();
    // White shark teeth grille
    ctx.fillStyle = '#FFFFFF';
    for (let i = 0; i < 4; i++) {
      const tx = w * 0.32 + i * zoom * 0.12;
      ctx.beginPath();
      ctx.moveTo(tx, -h * 0.08);
      ctx.lineTo(tx + zoom * 0.05, h * 0.04);
      ctx.lineTo(tx + zoom * 0.1, -h * 0.08);
      ctx.closePath();
      ctx.fill();
    }
  }

  private drawMonsterDozerChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    this.drawMonsterChassis(ctx, cfg, w, h, zoom);
    // Heavy yellow dozer scoop blade up front
    ctx.fillStyle = cfg.accentColor;
    ctx.strokeStyle = '#09090B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.48, -h * 0.24);
    ctx.lineTo(w * 0.62, h * 0.18);
    ctx.lineTo(w * 0.46, h * 0.25);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  private drawMonsterDragonChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    this.drawMonsterChassis(ctx, cfg, w, h, zoom);
    // Flame wing dorsal horns
    ctx.fillStyle = cfg.accentColor;
    ctx.beginPath();
    ctx.moveTo(-w * 0.34, -h * 0.4);
    ctx.lineTo(-w * 0.52, -h * 0.85);
    ctx.lineTo(-w * 0.16, -h * 0.44);
    ctx.closePath();
    ctx.fill();
  }

  private drawDriftChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    this.drawGtCoupeChassis(ctx, cfg, w, h, zoom);
    // Neon underglow bar
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-w * 0.42, h * 0.22, w * 0.84, zoom * 0.06);
  }

  private drawMuscleChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    ctx.fillStyle = '#09090B';
    ctx.fillRect(-w * 0.5, h * 0.08, w, h * 0.18);

    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = '#09090B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w * 0.48, h * 0.12);
    ctx.lineTo(-w * 0.47, -h * 0.34);
    ctx.lineTo(-w * 0.14, -h * 0.48);
    ctx.lineTo(w * 0.12, -h * 0.34);
    ctx.lineTo(w * 0.49, -h * 0.26);
    ctx.lineTo(w * 0.5, h * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Supercharger chrome blower rising out of hood
    ctx.fillStyle = '#CBD5E1';
    ctx.fillRect(w * 0.18, -h * 0.55, zoom * 0.34, h * 0.24);
    ctx.fillStyle = '#F43F5E';
    ctx.fillRect(w * 0.24, -h * 0.52, zoom * 0.12, zoom * 0.09);

    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-w * 0.46, -h * 0.1, w * 0.92, zoom * 0.07);
  }

  private drawSpyderChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(-w * 0.5, h * 0.08, w, h * 0.18);

    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-w * 0.48, h * 0.1);
    ctx.lineTo(-w * 0.46, -h * 0.32);
    ctx.lineTo(-w * 0.18, -h * 0.38);
    ctx.lineTo(w * 0.12, -h * 0.26);
    ctx.lineTo(w * 0.5, -h * 0.12);
    ctx.lineTo(w * 0.52, h * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-w * 0.44, -h * 0.16, w * 0.9, zoom * 0.055);
  }

  private drawCyberChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    ctx.fillStyle = cfg.secondaryColor;
    ctx.fillRect(-w * 0.51, h * 0.08, w * 1.04, h * 0.18);

    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = cfg.accentColor;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-w * 0.49, h * 0.08);
    ctx.lineTo(-w * 0.46, -h * 0.38);
    ctx.lineTo(w * 0.02, -h * 0.54);
    ctx.lineTo(w * 0.52, -h * 0.1);
    ctx.lineTo(w * 0.5, h * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Glowing LED front-to-back visor line
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-w * 0.48, -h * 0.24, w * 0.94, zoom * 0.06);
  }

  private drawHyperExoticChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    this.drawHyperWedgeChassis(ctx, cfg, w, h, zoom);
    ctx.fillStyle = cfg.accentColor;
    ctx.beginPath();
    ctx.arc(0, -h * 0.46, zoom * 0.14, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawPlaneCarChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number,
    timeSec: number
  ): void {
    // Fuselage body
    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, -h * 0.08, w * 0.5, h * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Biplane wing struts + top wing
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-w * 0.14, -h * 0.92, w * 0.34, zoom * 0.14);
    ctx.fillStyle = cfg.secondaryColor;
    ctx.fillRect(-w * 0.04, -h * 0.9, zoom * 0.08, h * 0.6);

    // Tall airplane tail rudder
    ctx.fillStyle = cfg.bodyColor;
    ctx.beginPath();
    ctx.moveTo(-w * 0.46, -h * 0.14);
    ctx.lineTo(-w * 0.56, -h * 0.84);
    ctx.lineTo(-w * 0.32, -h * 0.24);
    ctx.closePath();
    ctx.fill();

    // Spinning nose propeller
    const propSpin = Math.sin(timeSec * 36) * zoom * 0.48;
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = Math.max(2.5, zoom * 0.08);
    ctx.beginPath();
    ctx.moveTo(w * 0.53, -h * 0.08 - propSpin);
    ctx.lineTo(w * 0.53, -h * 0.08 + propSpin);
    ctx.stroke();
  }

  private drawPogoChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    // Exposed orange twin reactor coils
    ctx.strokeStyle = cfg.accentColor;
    ctx.lineWidth = Math.max(3, zoom * 0.1);
    ctx.beginPath();
    ctx.arc(0, h * 0.05, w * 0.4, 0, Math.PI);
    ctx.stroke();

    // Rounded buggy capsule shell
    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-w * 0.46, -h * 0.48, w * 0.92, h * 0.62, zoom * 0.38);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = cfg.secondaryColor;
    ctx.beginPath();
    ctx.arc(0, -h * 0.15, zoom * 0.22, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawHovercraftChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number,
    timeSec: number
  ): void {
    // Inflated rubber air-cushion skirt
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.roundRect(-w * 0.52, -h * 0.02, w * 1.04, h * 0.34, zoom * 0.22);
    ctx.fill();

    ctx.fillStyle = cfg.bodyColor;
    ctx.beginPath();
    ctx.moveTo(-w * 0.48, 0);
    ctx.lineTo(-w * 0.36, -h * 0.36);
    ctx.lineTo(w * 0.22, -h * 0.36);
    ctx.lineTo(w * 0.5, -h * 0.08);
    ctx.lineTo(w * 0.5, h * 0.05);
    ctx.closePath();
    ctx.fill();

    // Giant rear shroud turbine fan
    ctx.fillStyle = cfg.accentColor;
    ctx.beginPath();
    ctx.arc(-w * 0.4, -h * 0.56, zoom * 0.34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0F172A';
    ctx.save();
    ctx.translate(-w * 0.4, -h * 0.56);
    ctx.rotate(timeSec * 14);
    ctx.fillRect(-zoom * 0.26, -zoom * 0.04, zoom * 0.52, zoom * 0.08);
    ctx.restore();
  }

  private drawTrainChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    // Cowcatcher front wedge
    ctx.fillStyle = cfg.secondaryColor;
    ctx.beginPath();
    ctx.moveTo(w * 0.44, h * 0.24);
    ctx.lineTo(w * 0.56, h * 0.24);
    ctx.lineTo(w * 0.44, -h * 0.08);
    ctx.closePath();
    ctx.fill();

    // Cylindrical locomotive boiler
    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-w * 0.16, -h * 0.44, w * 0.62, h * 0.62, zoom * 0.16);
    ctx.fill();
    ctx.stroke();

    // Rear conductor cabin
    ctx.fillStyle = cfg.secondaryColor;
    ctx.fillRect(-w * 0.48, -h * 0.72, w * 0.34, h * 0.9);

    // Tall brass smokestack
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(w * 0.26, -h * 0.78, zoom * 0.22, h * 0.36);
  }

  private drawRoverChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    // Gold thermal foil tub
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-w * 0.42, h * 0.02, w * 0.84, h * 0.22);

    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = cfg.secondaryColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-w * 0.46, -h * 0.34, w * 0.92, h * 0.44, zoom * 0.12);
    ctx.fill();
    ctx.stroke();

    // Parabolic high-gain dish antenna
    ctx.strokeStyle = '#F8FAFC';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w * 0.32, -h * 0.34);
    ctx.lineTo(-w * 0.38, -h * 0.78);
    ctx.stroke();
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.arc(-w * 0.38, -h * 0.82, zoom * 0.22, Math.PI * 0.7, Math.PI * 1.9);
    ctx.fill();
  }

  private drawDragsterChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    // Needle-nose fuselage
    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-w * 0.5, h * 0.14);
    ctx.lineTo(-w * 0.48, -h * 0.44);
    ctx.lineTo(-w * 0.1, -h * 0.52);
    ctx.lineTo(w * 0.56, -h * 0.04);
    ctx.lineTo(w * 0.52, h * 0.14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Giant tail fin & rocket bell
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-w * 0.48, -h * 0.98, zoom * 0.34, h * 0.56);
    ctx.fillStyle = '#334155';
    ctx.fillRect(-w * 0.55, -h * 0.2, zoom * 0.14, h * 0.34);
  }

  private drawUfoChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number,
    timeSec: number
  ): void {
    // Glass alien canopy dome behind/over driver
    ctx.fillStyle = 'rgba(56, 189, 248, 0.26)';
    ctx.strokeStyle = cfg.accentColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -h * 0.22, zoom * 0.58, Math.PI, 0);
    ctx.fill();
    ctx.stroke();

    // Glowing flying saucer disc rim
    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, w * 0.52, h * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Animated saucer perimeter lights
    for (let i = -3; i <= 3; i++) {
      const active = Math.floor(timeSec * 8 + i + 10) % 2 === 0;
      ctx.fillStyle = active ? '#FEF08A' : '#38BDF8';
      ctx.beginPath();
      ctx.arc(i * (w * 0.13), 0, zoom * 0.065, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawCrawlerChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    w: number,
    h: number,
    zoom: number
  ): void {
    // Lower rock-slider skid rails
    ctx.fillStyle = cfg.secondaryColor;
    ctx.fillRect(-w * 0.46, h * 0.06, w * 0.92, h * 0.22);

    // Sculpted 6x6 expedition rock-crawler cab + rear cargo bed
    ctx.fillStyle = cfg.bodyColor;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w * 0.48, h * 0.12);
    ctx.lineTo(-w * 0.46, -h * 0.26);
    ctx.lineTo(-w * 0.12, -h * 0.26);
    ctx.lineTo(-w * 0.06, -h * 0.56);
    ctx.lineTo(w * 0.2, -h * 0.56);
    ctx.lineTo(w * 0.32, -h * 0.34);
    ctx.lineTo(w * 0.49, -h * 0.22);
    ctx.lineTo(w * 0.5, h * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Tilted full-size bed spare tire silhouette
    ctx.fillStyle = '#0F172A';
    ctx.save();
    ctx.translate(-w * 0.32, -h * 0.38);
    ctx.rotate(-0.42);
    ctx.fillRect(-zoom * 0.36, -zoom * 0.14, zoom * 0.72, zoom * 0.28);
    ctx.restore();

    // Roof LED floodlight bar & winch bumper
    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-w * 0.45, -h * 0.1, w * 0.92, zoom * 0.08);
    ctx.fillStyle = '#FEF08A';
    ctx.fillRect(w * 0.06, -h * 0.66, zoom * 0.24, zoom * 0.11);
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(w * 0.47, -h * 0.08, zoom * 0.2, zoom * 0.18);
  }

  private drawSecretVault(
    ctx: CanvasRenderingContext2D,
    sim: GameSimulation,
    minWorldX: number,
    worldToScreenX: (x: number) => number,
    worldToScreenY: (y: number) => number,
    zoom: number,
    timeSec: number
  ): void {
    if (!sim.allowSecretVault) return;

    // Subtle golden seal shimmer on the rear wall while holding Brake + Gas
    if (!sim.terrain.secretVaultOpen && sim.secretHoldTimer > 0.25 && minWorldX < -5) {
      const sx = worldToScreenX(-10.2);
      const sy = worldToScreenY(1.4);
      const ratio = Math.min(1, sim.secretHoldTimer / 1.85);
      ctx.save();
      ctx.strokeStyle = `rgba(253, 224, 71, ${0.35 + ratio * 0.65})`;
      ctx.lineWidth = Math.max(2, zoom * 0.09);
      ctx.beginPath();
      ctx.moveTo(sx, sy + zoom * 1.1);
      ctx.lineTo(sx - zoom * 0.4, sy);
      ctx.lineTo(sx + zoom * 0.2, sy - zoom * 1.1);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (!sim.terrain.secretVaultOpen || minWorldX > -6) return;

    // Hidden Golden Vault Chamber & Coin Altar at x = -22m
    const altarX = worldToScreenX(-22);
    const altarY = worldToScreenY(sim.terrain.getHeight(-22));
    const pulse = 0.86 + 0.14 * Math.sin(timeSec * 4.5);

    ctx.save();
    // Chamber radial vault illumination
    const glow = ctx.createRadialGradient(
      altarX,
      altarY - zoom * 1.6,
      zoom * 0.5,
      altarX,
      altarY - zoom * 1.2,
      zoom * 6.5
    );
    glow.addColorStop(0, 'rgba(250, 204, 21, 0.36)');
    glow.addColorStop(0.6, 'rgba(245, 158, 11, 0.12)');
    glow.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(altarX, altarY - zoom * 1.2, zoom * 6.5, 0, Math.PI * 2);
    ctx.fill();

    // Stone Gate Pillars at passage entrance x = -11m
    const gateX = worldToScreenX(-11);
    const gateY = worldToScreenY(sim.terrain.getHeight(-11));
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(gateX - zoom * 0.45, gateY - zoom * 3.1, zoom * 0.9, zoom * 3.15, 4);
    ctx.fill();
    ctx.stroke();

    // Golden Altar Pedestal
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#FACC15';
    ctx.lineWidth = Math.max(2, zoom * 0.08);
    ctx.beginPath();
    ctx.roundRect(altarX - zoom * 1.35, altarY - zoom * 0.85, zoom * 2.7, zoom * 0.9, 6);
    ctx.fill();
    ctx.stroke();

    // Hovering giant 24K Sovereign Coin Crown above Altar
    const coinY = altarY - zoom * (1.75 + 0.18 * Math.sin(timeSec * 3.4));
    ctx.fillStyle = '#FACC15';
    ctx.strokeStyle = '#FEF08A';
    ctx.lineWidth = Math.max(2.5, zoom * 0.09);
    ctx.beginPath();
    ctx.arc(altarX, coinY, zoom * 0.72 * pulse, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#78350F';
    ctx.font = `900 ${Math.round(Math.max(14, zoom * 0.65))}px Outfit, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('$', altarX, coinY + 1);

    ctx.font = `800 ${Math.round(Math.max(11, zoom * 0.34))}px Outfit, sans-serif`;
    ctx.fillStyle = '#FEF08A';
    ctx.fillText('SECRET COIN VAULT', altarX, altarY - zoom * 2.9);
    ctx.restore();
  }

  private drawJetEffects(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    zoom: number,
    timeSec: number,
    jetFlying: boolean,
    jetThrottle: number,
    machActive: boolean
  ): void {
    const w = cfg.chassisWidth * zoom;
    ctx.save();

    if (machActive) {
      // Automatic physical Prandtl-Glauert Mach 1.0+ condensation vapor cone
      const coneAlpha = 0.5 + 0.18 * Math.sin(timeSec * 22);
      ctx.strokeStyle = `rgba(186, 230, 253, ${coneAlpha})`;
      ctx.lineWidth = Math.max(2, zoom * 0.09);
      ctx.beginPath();
      ctx.moveTo(w * 0.56, 0);
      ctx.lineTo(-w * 0.18, -zoom * 1.35);
      ctx.moveTo(w * 0.56, 0);
      ctx.lineTo(-w * 0.18, zoom * 1.15);
      ctx.stroke();

      ctx.fillStyle = 'rgba(224, 242, 254, 0.16)';
      ctx.beginPath();
      ctx.moveTo(w * 0.22, 0);
      ctx.lineTo(-w * 0.2, -zoom * 1.05);
      ctx.lineTo(-w * 0.2, zoom * 0.9);
      ctx.closePath();
      ctx.fill();
    }

    if (jetFlying && jetThrottle > 0.15) {
      // Swept wingtip aerodynamic contrail ribbons
      ctx.strokeStyle = `rgba(224, 242, 254, ${0.22 + jetThrottle * 0.3})`;
      ctx.lineWidth = Math.max(1.5, zoom * 0.055);
      ctx.beginPath();
      ctx.moveTo(-w * 0.28, -zoom * 0.34);
      ctx.lineTo(-w * 1.15, -zoom * 0.42);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawPrivateJetChassis(
    ctx: CanvasRenderingContext2D,
    cfg: VehicleConfig,
    zoom: number,
    timeSec: number,
    jetFlying: boolean,
    gearDeploy: number,
    jetThrottle: number,
    machActive: boolean,
    rearComp: number,
    frontComp: number,
    wheelAngle: number,
    headBobOffset: number,
    headTiltOffset: number,
    isRemote: boolean
  ): void {
    const w = cfg.chassisWidth * zoom;
    const h = cfg.chassisHeight * zoom;

    // 1. Retractable Landing Gear (extends firmly on terrain/landing, tucks cleanly into wheel bay)
    const deploy = Math.max(0, Math.min(1, gearDeploy));
    const drawGearUnit = (lx: number, comp: number) => {
      if (deploy <= 0.12) return;
      const mountX = lx * zoom;
      const mountY = zoom * 0.2;
      const fullDrop = (cfg.wheelRestY - comp) * zoom;
      const wheelY = mountY + (fullDrop - mountY) * deploy;
      if (deploy > 0.32) {
        ctx.strokeStyle = '#94A3B8';
        ctx.lineWidth = Math.max(3, zoom * 0.11);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(mountX, mountY);
        ctx.lineTo(mountX, wheelY);
        ctx.stroke();

        ctx.strokeStyle = '#E2E8F0';
        ctx.lineWidth = Math.max(1.8, zoom * 0.05);
        ctx.beginPath();
        ctx.moveTo(mountX, mountY + zoom * 0.1);
        ctx.lineTo(mountX - zoom * 0.12, (mountY + wheelY) * 0.5);
        ctx.lineTo(mountX, wheelY - zoom * 0.06);
        ctx.stroke();
      }
      this.drawWheel(
        ctx,
        mountX,
        wheelY,
        cfg.wheelRadius * zoom * (0.65 + deploy * 0.35),
        wheelAngle,
        cfg
      );
    };

    drawGearUnit(cfg.rearWheelX, rearComp);
    drawGearUnit(cfg.frontWheelX, frontComp);

    // 2. Twin Rear-Mounted Turbofan Engine Nacelle + Throttle-Scaled Afterburner Shock-Diamonds
    const engX = -w * 0.29;
    const engY = -h * 0.42;
    if (jetFlying || jetThrottle > 0.25) {
      const throttleScale = jetFlying ? Math.max(0.25, jetThrottle) : Math.max(0, (jetThrottle - 0.25) * 0.5);
      const flicker = 0.88 + 0.24 * Math.sin(timeSec * 46);
      const flameLen = zoom * (0.65 + throttleScale * 1.9) * flicker;
      const fGrad = ctx.createLinearGradient(engX - w * 0.14, engY, engX - w * 0.14 - flameLen, engY);
      fGrad.addColorStop(0, '#FFFFFF');
      fGrad.addColorStop(0.28, machActive ? '#38BDF8' : '#FACC15');
      fGrad.addColorStop(0.72, machActive ? '#0284C7' : '#F97316');
      fGrad.addColorStop(1, 'rgba(249, 115, 22, 0)');
      ctx.fillStyle = fGrad;
      ctx.beginPath();
      ctx.moveTo(engX - w * 0.14, engY - zoom * 0.17);
      ctx.lineTo(engX - w * 0.14 - flameLen, engY);
      ctx.lineTo(engX - w * 0.14, engY + zoom * 0.17);
      ctx.closePath();
      ctx.fill();
    }

    // 3. Sleek Swept Vertical Stabilizer & T-Tail Horizontal Plane
    ctx.fillStyle = '#0F172A';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-w * 0.28, -h * 0.26);
    ctx.lineTo(-w * 0.49, -h * 1.56);
    ctx.lineTo(-w * 0.56, -h * 1.56);
    ctx.lineTo(-w * 0.45, -h * 0.24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = cfg.accentColor;
    ctx.beginPath();
    ctx.moveTo(-w * 0.34, -h * 0.46);
    ctx.lineTo(-w * 0.47, -h * 1.48);
    ctx.lineTo(-w * 0.51, -h * 1.48);
    ctx.lineTo(-w * 0.4, -h * 0.46);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#F8FAFC';
    ctx.beginPath();
    ctx.roundRect(-w * 0.58, -h * 1.62, w * 0.22, zoom * 0.11, 3);
    ctx.fill();

    // 4. Supersonic Pressurized Pearl-White Fuselage & Needle Radome Nose
    const bodyGrad = ctx.createLinearGradient(0, -h * 0.55, 0, h * 0.35);
    bodyGrad.addColorStop(0, '#FFFFFF');
    bodyGrad.addColorStop(0.58, '#F1F5F9');
    bodyGrad.addColorStop(1, '#94A3B8');
    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-w * 0.47, -h * 0.12);
    ctx.lineTo(-w * 0.26, -h * 0.48);
    ctx.lineTo(w * 0.16, -h * 0.48);
    ctx.quadraticCurveTo(w * 0.34, -h * 0.44, w * 0.43, -h * 0.2);
    ctx.quadraticCurveTo(w * 0.6, -h * 0.02, w * 0.58, h * 0.12);
    ctx.quadraticCurveTo(w * 0.47, h * 0.28, w * 0.26, h * 0.29);
    ctx.lineTo(-w * 0.24, h * 0.28);
    ctx.lineTo(-w * 0.48, h * 0.02);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Deep Navy + Metallic Gold Signature Cheatline along Fuselage
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.moveTo(-w * 0.43, -h * 0.04);
    ctx.lineTo(w * 0.46, h * 0.02);
    ctx.lineTo(w * 0.44, h * 0.12);
    ctx.lineTo(-w * 0.42, h * 0.06);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-w * 0.36, -h * 0.07, w * 0.74, zoom * 0.055);

    // 5. Cockpit Pilot Head visible inside Wraparound Canopy Window
    const drvX = cfg.driverOffsetX * zoom;
    const drvY = cfg.driverOffsetY * zoom;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(w * 0.18, -h * 0.4);
    ctx.lineTo(w * 0.39, -h * 0.24);
    ctx.lineTo(w * 0.41, -h * 0.05);
    ctx.lineTo(w * 0.16, -h * 0.08);
    ctx.closePath();
    ctx.fillStyle = '#0B1324';
    ctx.fill();
    ctx.clip();
    this.drawDriverBodyAndHead(
      ctx,
      {...cfg, hasRollCage: false},
      drvX,
      drvY,
      headBobOffset * zoom * 0.65,
      headTiltOffset * 0.7,
      zoom * 0.78,
      isRemote
    );
    ctx.restore();

    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = Math.max(1.5, zoom * 0.05);
    ctx.beginPath();
    ctx.moveTo(w * 0.18, -h * 0.4);
    ctx.lineTo(w * 0.39, -h * 0.24);
    ctx.lineTo(w * 0.41, -h * 0.05);
    ctx.lineTo(w * 0.16, -h * 0.08);
    ctx.closePath();
    ctx.stroke();

    // 6. Illuminated VIP Oval Cabin Windows
    for (let i = 0; i < 5; i++) {
      const wx = -w * 0.18 + i * (w * 0.072);
      const wy = -h * 0.22;
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.ellipse(wx, wy, zoom * 0.09, zoom * 0.115, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FEF08A';
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.ellipse(wx, wy + zoom * 0.015, zoom * 0.06, zoom * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // 7. Rear Titanium Turbofan Engine Pod
    ctx.fillStyle = '#1E293B';
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.roundRect(engX - w * 0.14, engY - zoom * 0.18, w * 0.26, zoom * 0.36, zoom * 0.1);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#E2E8F0';
    ctx.fillRect(engX + w * 0.09, engY - zoom * 0.16, zoom * 0.08, zoom * 0.32);

    // 8. Swept Delta Main Wing + Gold-Tipped Blended Winglet + Navigation Strobe Light
    ctx.fillStyle = '#E2E8F0';
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(-w * 0.12, h * 0.08);
    ctx.lineTo(-w * 0.28, -h * 0.22);
    ctx.lineTo(-w * 0.35, -h * 0.56);
    ctx.lineTo(-w * 0.24, -h * 0.18);
    ctx.lineTo(w * 0.09, h * 0.14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = cfg.accentColor;
    ctx.fillRect(-w * 0.34, -h * 0.53, zoom * 0.14, zoom * 0.12);

    const strobeOn = Math.sin(timeSec * 9) > 0.3;
    ctx.fillStyle = strobeOn ? '#22C55E' : '#86EFAC';
    ctx.beginPath();
    ctx.arc(-w * 0.32, -h * 0.57, zoom * (strobeOn ? 0.09 : 0.055), 0, Math.PI * 2);
    ctx.fill();
  }
}
