import {gameAudio} from './audio';
import {getUpgradeCost, MAX_UPGRADE_LEVEL} from './data';
import {getDifficultyLevel, getDifficultyProgress, TerrainWorld} from './terrain';
import {
  GameOverSummary,
  HudSnapshot,
  InputState,
  TrackConfig,
  UpgradeLevels,
  VehicleConfig,
} from './types';

export interface Particle {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  kind: 'dust' | 'smoke' | 'spark' | 'coin' | 'snow';
}

export interface FloatingText {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface VehicleState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  theta: number; // radians, + is nose up (CCW in Y-up)
  omega: number;
  rearComp: number;
  frontComp: number;
  rearGrounded: boolean;
  frontGrounded: boolean;
  wheelAngle: number;
  wheelOmega: number;
  fuel: number; // 0..100
  rpmRatio: number; // 0..1
  headBobOffset: number;
  headBobVel: number;
  headTiltOffset: number;
  headTiltVel: number;
}

const MAX_PARTICLES = 140;
const MAX_POPUPS = 12;

export class GameSimulation {
  public vehicleCfg: VehicleConfig;
  public trackCfg: TrackConfig;
  public upgrades: UpgradeLevels;
  public terrain: TerrainWorld;
  public v: VehicleState;

  public particles: Particle[] = [];
  public popups: FloatingText[] = [];

  public maxDistance = 0;
  public bestDistance = 0;
  public runCoins = 0;
  public trickBonusCoins = 0;
  public flips = 0;

  private airTime = 0;
  private airAngleAccum = 0;
  private wasAirborne = false;
  private coinStreak = 0;
  private coinStreakTimer = 0;
  private outOfFuelTimer = 0;
  private upsideDownTimer = 0;
  private hitstopTimer = 0;
  public cameraShake = 0;
  private dustCooldown = 0;
  private smokeCooldown = 0;
  private snowCooldown = 0;

  // Derived upgrade stats
  private stiffness: number;
  private damping: number;
  private torque: number;
  private maxWheelSpeed: number;
  private grip: number;
  private fuelDrainMult: number;

  public isGameOver = false;
  public gameOverSummary: GameOverSummary | null = null;

  constructor(
    vehicleCfg: VehicleConfig,
    trackCfg: TrackConfig,
    upgrades: UpgradeLevels,
    bestDistance: number
  ) {
    this.vehicleCfg = vehicleCfg;
    this.trackCfg = trackCfg;
    this.upgrades = upgrades;
    this.bestDistance = bestDistance;
    this.terrain = new TerrainWorld(trackCfg);

    const engLvl = Math.min(MAX_UPGRADE_LEVEL, Math.max(1, upgrades.engine)) - 1;
    const suspLvl = Math.min(MAX_UPGRADE_LEVEL, Math.max(1, upgrades.suspension)) - 1;
    const tireLvl = Math.min(MAX_UPGRADE_LEVEL, Math.max(1, upgrades.tires)) - 1;
    const fuelLvl = Math.min(MAX_UPGRADE_LEVEL, Math.max(1, upgrades.fuel)) - 1;

    this.torque = vehicleCfg.baseTorque * (1 + engLvl * 0.14);
    this.maxWheelSpeed = vehicleCfg.maxWheelSpeed * (1 + engLvl * 0.08);
    this.stiffness = vehicleCfg.baseStiffness * (1 + suspLvl * 0.07);
    this.damping = vehicleCfg.baseDamping * (1 + suspLvl * 0.15);
    this.grip = vehicleCfg.baseGrip * trackCfg.surfaceGrip * (1 + tireLvl * 0.14);
    this.fuelDrainMult = 1 / (1 + fuelLvl * 0.16);

    const startY = this.terrain.getHeight(2) + vehicleCfg.wheelRestY + vehicleCfg.wheelRadius - 0.05;
    this.v = {
      x: 2,
      y: startY,
      vx: 0,
      vy: 0,
      theta: 0,
      omega: 0,
      rearComp: 0.08,
      frontComp: 0.08,
      rearGrounded: true,
      frontGrounded: true,
      wheelAngle: 0,
      wheelOmega: 0,
      fuel: 100,
      rpmRatio: 0.15,
      headBobOffset: 0,
      headBobVel: 0,
      headTiltOffset: 0,
      headTiltVel: 0,
    };

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 0.1,
        color: '#fff',
        kind: 'dust',
      });
    }
    for (let i = 0; i < MAX_POPUPS; i++) {
      this.popups.push({
        active: false,
        x: 0,
        y: 0,
        vy: 0,
        text: '',
        color: '#fff',
        life: 0,
        maxLife: 1,
      });
    }
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    color: string,
    kind: Particle['kind']
  ): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) {
        p.active = true;
        p.x = x;
        p.y = y;
        p.vx = vx;
        p.vy = vy;
        p.size = size;
        p.life = maxLife;
        p.maxLife = maxLife;
        p.color = color;
        p.kind = kind;
        return;
      }
    }
  }

  private spawnPopup(x: number, y: number, text: string, color: string): void {
    for (let i = 0; i < MAX_POPUPS; i++) {
      const pop = this.popups[i];
      if (!pop.active) {
        pop.active = true;
        pop.x = x;
        pop.y = y;
        pop.vy = 1.8;
        pop.text = text;
        pop.color = color;
        pop.life = 1.25;
        pop.maxLife = 1.25;
        return;
      }
    }
  }

  public step(dt: number, input: InputState): void {
    this.cameraShake = Math.max(0, this.cameraShake - dt * 2.6);
    this.updateParticles(dt);
    this.updatePopups(dt);

    if (this.isGameOver) {
      gameAudio.updateEngine(0, false);
      return;
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    if (this.coinStreakTimer > 0) {
      this.coinStreakTimer -= dt;
      if (this.coinStreakTimer <= 0) this.coinStreak = 0;
    }

    const v = this.v;
    const cfg = this.vehicleCfg;
    const grav = this.trackCfg.gravity;

    // Generate upcoming terrain ahead of vehicle
    this.terrain.ensureGeneratedUntil(v.x + 140);
    this.terrain.pruneBehind(v.x - 90);

    // Fuel consumption
    const hasFuel = v.fuel > 0;
    const throttleActive = hasFuel && input.gas;
    const brakeActive = hasFuel && input.brake;

    if (hasFuel) {
      const burnFactor = throttleActive ? 1.0 : brakeActive ? 0.45 : 0.16;
      v.fuel = Math.max(0, v.fuel - cfg.fuelBurnRate * this.fuelDrainMult * burnFactor * dt);
    }

    if (v.fuel > 0 && v.fuel < 22) {
      gameAudio.playLowFuelBeep(dt);
    }

    const cosT = Math.cos(v.theta);
    const sinT = Math.sin(v.theta);

    let fxTotal = 0;
    const aeroDownforce =
      cfg.category === 'sports' ? cfg.mass * Math.min(7.5, Math.abs(v.vx) * 0.28) : 0;
    let fyTotal = -cfg.mass * grav - aeroDownforce;
    let tauTotal = 0;

    // Helper for solving a wheel-suspension unit
    const solveWheel = (
      localWheelX: number,
      isDriven: boolean
    ): {comp: number; grounded: boolean; normalForce: number; worldX: number; worldY: number} => {
      const restLocalY = -cfg.wheelRestY;
      const rx = localWheelX * cosT - restLocalY * sinT;
      const ry = localWheelX * sinT + restLocalY * cosT;
      const restX = v.x + rx;
      const restY = v.y + ry;

      const groundY = this.terrain.getHeight(restX);
      const norm = this.terrain.getNormal(restX);
      const effectiveGroundY = groundY + cfg.wheelRadius / Math.max(0.52, norm.ny);
      const rawPen = effectiveGroundY - restY;

      if (rawPen <= 0) {
        return {comp: 0, grounded: false, normalForce: 0, worldX: restX, worldY: restY};
      }

      const comp = Math.min(rawPen, cfg.suspensionTravel + 0.38);
      // Velocity at wheel contact
      const velX = v.vx - v.omega * ry;
      const velY = v.vy + v.omega * rx;
      const vNormal = velX * norm.nx + velY * norm.ny;

      // Extra stiff bump stop when compressed beyond suspensionTravel
      const bumpExcess = Math.max(0, rawPen - cfg.suspensionTravel);
      const fSpring =
        comp * this.stiffness + bumpExcess * this.stiffness * 2.8 - vNormal * this.damping;
      const fNormal = Math.max(0, fSpring);

      fxTotal += fNormal * norm.nx;
      fyTotal += fNormal * norm.ny;
      tauTotal += rx * (fNormal * norm.ny) - ry * (fNormal * norm.nx);

      // Terrain tangent pointing forward (rightward)
      const tx = norm.ny;
      const ty = -norm.nx;
      const vTangent = velX * tx + velY * ty;

      // Drive / Brake forces along tangent
      let fTangent = 0;
      if (throttleActive && isDriven) {
        const speedRatio = Math.min(1, Math.max(0, vTangent / (this.maxWheelSpeed * cfg.wheelRadius)));
        const availTorque = this.torque * (1.12 - speedRatio * 0.72);
        fTangent += availTorque / cfg.wheelRadius;
      } else if (brakeActive) {
        if (vTangent > 1.2) {
          // Strong braking
          fTangent -= 26;
        } else if (isDriven) {
          // Reverse gear
          const revRatio = Math.min(1, Math.max(0, -vTangent / (this.maxWheelSpeed * 0.45 * cfg.wheelRadius)));
          fTangent -= this.torque * 0.58 * (1 - revRatio * 0.7) / cfg.wheelRadius;
        }
      } else {
        // Gentle rolling friction
        fTangent -= vTangent * 0.45;
      }

      // Clamp tangent force by tire traction (smoothly demands more throttle control at high distance)
      const diffFactor = getDifficultyProgress(this.maxDistance);
      const effectiveGrip = this.grip * (1 - diffFactor * 0.14);
      const maxTraction = fNormal * effectiveGrip * 1.45;
      fTangent = Math.max(-maxTraction, Math.min(maxTraction, fTangent));

      fxTotal += fTangent * tx;
      fyTotal += fTangent * ty;
      // Use realistic low center-of-mass lever arm (0.38) so accelerating pops controlled wheelies without instant flat-ground flips
      tauTotal += rx * (fTangent * ty) - (ry * 0.38) * (fTangent * tx);

      // Visual wheel hub pushed up along local up axis (-sinT, cosT)
      const visualComp = Math.min(comp, cfg.suspensionTravel);
      const worldX = restX - visualComp * sinT;
      const worldY = restY + visualComp * cosT;

      return {comp: visualComp, grounded: true, normalForce: fNormal, worldX, worldY};
    };

    const rear = solveWheel(cfg.rearWheelX, true);
    const front = solveWheel(cfg.frontWheelX, cfg.driveType === '4WD');

    const prevGrounded = v.rearGrounded || v.frontGrounded;
    v.rearComp = rear.comp;
    v.frontComp = front.comp;
    v.rearGrounded = rear.grounded;
    v.frontGrounded = front.grounded;
    const anyGrounded = rear.grounded || front.grounded;

    // Hard landing impact feedback
    if (!prevGrounded && anyGrounded && v.vy < -4.2) {
      const impact = Math.min(1, (-v.vy - 4.2) / 10);
      gameAudio.playBump(impact);
      this.cameraShake = Math.max(this.cameraShake, impact * 0.35);
      for (let i = 0; i < 6; i++) {
        this.spawnParticle(
          v.x + (Math.random() - 0.5) * 1.5,
          this.terrain.getHeight(v.x),
          (Math.random() - 0.5) * 4,
          1 + Math.random() * 2.5,
          0.09 + Math.random() * 0.08,
          0.35 + Math.random() * 0.25,
          this.trackCfg.particleColor,
          'dust'
        );
      }
    }

    // Air control & flip tracking
    if (!anyGrounded) {
      this.airTime += dt;
      this.wasAirborne = true;
      if (throttleActive) {
        tauTotal += cfg.airPitchTorque; // pitch nose UP (backflip)
      }
      if (brakeActive) {
        tauTotal -= cfg.airPitchTorque; // pitch nose DOWN (frontflip)
      }
      this.airAngleAccum += v.omega * dt;
      if (Math.abs(this.airAngleAccum) >= Math.PI * 1.85) {
        const isBackflip = this.airAngleAccum > 0;
        this.airAngleAccum -= Math.sign(this.airAngleAccum) * Math.PI * 2;
        this.flips++;
        this.trickBonusCoins += 1000;
        this.runCoins += 1000;
        gameAudio.playFlip();
        this.spawnPopup(
          v.x,
          v.y + 1.8,
          isBackflip ? 'BACKFLIP +1000' : 'FRONTFLIP +1000',
          '#FDE047'
        );
      }
    } else {
      if (this.wasAirborne && this.airTime > 1.15) {
        const bonus = Math.min(750, Math.round(this.airTime * 150 / 25) * 25);
        this.trickBonusCoins += bonus;
        this.runCoins += bonus;
        this.spawnPopup(v.x, v.y + 1.4, `AIRTIME +${bonus}`, '#38BDF8');
      }
      this.airTime = 0;
      this.airAngleAccum = 0;
      this.wasAirborne = false;
    }

    // Aerodynamic drag & angular damping (slightly looser air damping at higher difficulty)
    const diffFactor = getDifficultyProgress(this.maxDistance);
    fxTotal -= v.vx * Math.abs(v.vx) * 0.018 + v.vx * 0.14;
    fyTotal -= v.vy * 0.12;
    tauTotal -= v.omega * (anyGrounded ? 2.4 : Math.max(0.55, 0.9 - diffFactor * 0.25));

    // Integrate linear & angular motion
    v.vx += (fxTotal / cfg.mass) * dt;
    v.vy += (fyTotal / cfg.mass) * dt;
    v.omega += (tauTotal / cfg.inertia) * dt;

    v.x += v.vx * dt;
    v.y += v.vy * dt;
    v.theta += v.omega * dt;

    // Rear boundary guard
    if (v.x < -8) {
      v.x = -8;
      v.vx = Math.max(0, v.vx);
    }

    // Keep chassis bottom from tunneling deeply on massive drops
    const minBodyHeight = this.terrain.getHeight(v.x) + 0.34;
    if (v.y < minBodyHeight) {
      v.y = minBodyHeight;
      if (v.vy < 0) v.vy *= -0.15;
    }

    // Wheel spin visual + RPM calculation
    const targetWheelOmega = anyGrounded
      ? v.vx / cfg.wheelRadius + (throttleActive ? 3.5 : 0)
      : throttleActive
        ? this.maxWheelSpeed * 0.85
        : brakeActive
          ? -12
          : v.wheelOmega * 0.97;
    v.wheelOmega += (targetWheelOmega - v.wheelOmega) * Math.min(1, dt * 10);
    v.wheelAngle += v.wheelOmega * dt;

    const targetRpm = throttleActive
      ? Math.min(1, 0.35 + Math.abs(v.wheelOmega) / this.maxWheelSpeed)
      : Math.min(0.6, 0.12 + Math.abs(v.vx) / 26);
    v.rpmRatio += (targetRpm - v.rpmRatio) * Math.min(1, dt * 8);
    gameAudio.updateEngine(v.rpmRatio, throttleActive);

    // Driver head spring-damper physics (subtle vertical & tilt bobble only)
    const bobForce = -110 * v.headBobOffset - 11 * v.headBobVel - (fyTotal / cfg.mass + grav) * 0.012;
    v.headBobVel += bobForce * dt;
    v.headBobOffset = Math.max(-0.14, Math.min(0.14, v.headBobOffset + v.headBobVel * dt));

    const tiltForce = -85 * v.headTiltOffset - 9 * v.headTiltVel - (fxTotal / cfg.mass) * 0.014;
    v.headTiltVel += tiltForce * dt;
    v.headTiltOffset = Math.max(-0.22, Math.min(0.22, v.headTiltOffset + v.headTiltVel * dt));

    // Tire spray & exhaust smoke particles
    this.dustCooldown -= dt;
    if (anyGrounded && Math.abs(v.vx) > 3.2 && this.dustCooldown <= 0) {
      this.dustCooldown = 0.045;
      const sprayX = rear.grounded ? rear.worldX : front.worldX;
      const sprayY = (rear.grounded ? rear.worldY : front.worldY) - cfg.wheelRadius * 0.85;
      this.spawnParticle(
        sprayX,
        sprayY,
        -v.vx * 0.25 + (Math.random() - 0.5) * 1.5,
        0.6 + Math.random() * 1.4,
        0.08 + Math.random() * 0.08,
        0.38,
        this.trackCfg.particleColor,
        'dust'
      );
    }

    this.smokeCooldown -= dt;
    if (throttleActive && this.smokeCooldown <= 0) {
      this.smokeCooldown = 0.075;
      const exhLocalX = -cfg.chassisWidth * 0.45;
      const exhLocalY = -0.1;
      const ex = v.x + exhLocalX * cosT - exhLocalY * sinT;
      const ey = v.y + exhLocalX * sinT + exhLocalY * cosT;
      this.spawnParticle(
        ex,
        ey,
        -cosT * 2.2 + (Math.random() - 0.5) * 0.6,
        0.9 + Math.random() * 0.8,
        0.11 + Math.random() * 0.08,
        0.55,
        'rgba(226, 232, 240, 0.7)',
        'smoke'
      );
    }

    if (this.trackCfg.weatherType === 'snow') {
      this.snowCooldown -= dt;
      if (this.snowCooldown <= 0) {
        this.snowCooldown = 0.04;
        this.spawnParticle(
          v.x + (Math.random() - 0.25) * 28,
          v.y + 11,
          -1.8 - Math.random() * 1.2,
          -3.2 - Math.random() * 1.5,
          0.07 + Math.random() * 0.06,
          3.2,
          '#FFFFFF',
          'snow'
        );
      }
    }

    // Track max distance
    const currentMeters = Math.max(0, Math.floor(v.x - 2));
    if (currentMeters > this.maxDistance) {
      this.maxDistance = currentMeters;
    }

    // Collect coins & fuel cans
    const nearby = this.terrain.getItemsInRange(v.x - 3.5, v.x + 3.5);
    for (let i = 0; i < nearby.length; i++) {
      const item = nearby[i];
      const dx = item.x - v.x;
      const dy = item.y - v.y;
      const distSq = dx * dx + dy * dy;
      const pickRadius = item.kind === 'fuel' ? 1.85 : 1.55;
      if (distSq <= pickRadius * pickRadius) {
        item.collected = true;
        if (item.kind === 'coin') {
          this.runCoins += item.value;
          this.coinStreak++;
          this.coinStreakTimer = 0.85;
          gameAudio.playCoin(this.coinStreak);
          for (let k = 0; k < 5; k++) {
            const ang = (k / 5) * Math.PI * 2;
            this.spawnParticle(
              item.x,
              item.y,
              Math.cos(ang) * 3.2,
              Math.sin(ang) * 3.2 + 1.2,
              0.09,
              0.35,
              '#FACC15',
              'coin'
            );
          }
        } else {
          v.fuel = 100;
          gameAudio.playFuel();
          this.spawnPopup(item.x, item.y + 0.8, 'FUEL FULL!', '#EF4444');
          for (let k = 0; k < 8; k++) {
            const ang = (k / 8) * Math.PI * 2;
            this.spawnParticle(
              item.x,
              item.y,
              Math.cos(ang) * 3.8,
              Math.sin(ang) * 3.8 + 1.5,
              0.11,
              0.42,
              '#F87171',
              'spark'
            );
          }
        }
      }
    }

    // Driver head crash detection
    const driverUpY = -cfg.driverOffsetY + 0.35;
    const headX = v.x + cfg.driverOffsetX * cosT - driverUpY * sinT;
    const headY = v.y + cfg.driverOffsetX * sinT + driverUpY * cosT;
    const headGroundY = this.terrain.getHeight(headX);

    const inverted = Math.cos(v.theta) < 0.08;
    if (inverted && headY - cfg.headClearanceRadius <= headGroundY) {
      this.upsideDownTimer += dt;
      // Instant crash if hard strike or without rollcage, brief grace on rollcage scrape
      const threshold = cfg.hasRollCage ? 0.14 : 0.03;
      if (this.upsideDownTimer >= threshold || v.vy < -3.0) {
        this.triggerGameOver('crash', headX, headGroundY);
        return;
      }
    } else {
      this.upsideDownTimer = 0;
    }

    // Out of fuel check: only ends run once vehicle comes nearly to rest
    if (v.fuel <= 0 && Math.abs(v.vx) < 0.65 && Math.abs(v.vy) < 0.65) {
      this.outOfFuelTimer += dt;
      if (this.outOfFuelTimer >= 1.15) {
        this.triggerGameOver('out_of_fuel', v.x, v.y);
      }
    } else {
      this.outOfFuelTimer = 0;
    }
  }

  private triggerGameOver(reason: 'crash' | 'out_of_fuel', fxX: number, fxY: number): void {
    this.isGameOver = true;
    gameAudio.stopEngine();

    if (reason === 'crash') {
      gameAudio.playCrash();
      this.hitstopTimer = 0.055;
      this.cameraShake = 0.85;
      for (let i = 0; i < 16; i++) {
        const ang = Math.random() * Math.PI;
        const spd = 2 + Math.random() * 6;
        this.spawnParticle(
          fxX,
          fxY + 0.1,
          Math.cos(ang) * spd,
          Math.sin(ang) * spd + 1.5,
          0.08 + Math.random() * 0.07,
          0.55,
          i % 2 === 0 ? '#F97316' : '#FDE047',
          'spark'
        );
      }
    }

    const isNewBest = this.maxDistance > this.bestDistance;
    const finalBest = Math.max(this.bestDistance, this.maxDistance);
    this.gameOverSummary = {
      reason,
      distance: this.maxDistance,
      bestDistance: finalBest,
      isNewBest,
      runCoins: this.runCoins,
      trickBonusCoins: this.trickBonusCoins,
      flips: this.flips,
    };
  }

  private updateParticles(dt: number): void {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      if (p.kind === 'dust' || p.kind === 'spark' || p.kind === 'coin') {
        p.vy -= 9.5 * dt;
      } else if (p.kind === 'smoke') {
        p.vy += 1.2 * dt;
        p.size += 0.25 * dt;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  private updatePopups(dt: number): void {
    for (let i = 0; i < MAX_POPUPS; i++) {
      const pop = this.popups[i];
      if (!pop.active) continue;
      pop.life -= dt;
      if (pop.life <= 0) {
        pop.active = false;
        continue;
      }
      pop.y += pop.vy * dt;
      pop.vy *= 0.94;
    }
  }

  public getHudSnapshot(totalCoins: number): HudSnapshot {
    return {
      distance: this.maxDistance,
      bestDistance: Math.max(this.bestDistance, this.maxDistance),
      runCoins: this.runCoins,
      totalCoins,
      fuel: Math.round(this.v.fuel),
      rpmRatio: this.v.rpmRatio,
      speedKmh: Math.round(Math.abs(this.v.vx) * 3.6),
      airtimeActive: this.airTime > 0.6,
      flipsInRun: this.flips,
      lowFuel: this.v.fuel > 0 && this.v.fuel < 22,
      difficultyLevel: getDifficultyLevel(this.maxDistance),
    };
  }
}

export {getUpgradeCost};
