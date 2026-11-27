import {gameAudio} from './audio';
import {
  getUpgradeCost,
  MAX_NITRO_PER_GAME,
  MAX_UPGRADE_LEVEL,
  NITRO_BOOST_COST,
  NITRO_DURATION_SEC,
  NITRO_RECHARGE_SEC,
  INITIAL_NITRO_STOCK,
} from './data';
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
  kind: 'dust' | 'smoke' | 'spark' | 'coin' | 'snow' | 'nitro' | 'ability';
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

const MAX_PARTICLES = 180;
const MAX_POPUPS = 14;

export interface NitroTriggerResult {
  activated: boolean;
  bankDeducted: number;
  reason?: string;
}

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

  // Nitro Boost state
  public nitroStock = INITIAL_NITRO_STOCK;
  public nitroCollectedTotal = INITIAL_NITRO_STOCK;
  public nitroUsed = 0;
  public nitroActiveTimer = 0;
  public nitroRechargeRemaining = 0;
  private nitroPendingRecharge = false;

  // Vehicle Special Ability state
  public abilityActiveTimer = 0;
  public abilityCooldownRemaining = 0;
  private shockSlamPending = false;

  // Private Jet Supersonic Flight & Aircraft Cockpit state
  public isFlying = false;
  public jetFacing: 1 | -1 = 1;
  public jetYawVisual = 1;
  public jetThrottle = 0.85; // 0..1 pilot thrust lever
  public jetPitch = 0; // radians relative to heading
  public gearDeploy = 1; // 1 = extended, 0 = retracted in wheel well

  // Hidden Secret Coin Vault state (Single-Player Stage 1 only)
  public allowSecretVault = false;
  public secretHoldTimer = 0;
  public secretVaultStage: 'locked' | 'open' | 'claimed' = 'locked';
  public secretVaultRequested = false;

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
  private fxCooldown = 0;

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

    if (vehicleCfg.noNitro) {
      this.nitroStock = 0;
      this.nitroCollectedTotal = 0;
    }
    if (vehicleCfg.canFly) {
      this.jetThrottle = 0.85;
      this.gearDeploy = 1;
    }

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

  public setSinglePlayerMode(isSinglePlayer: boolean): void {
    this.allowSecretVault = isSinglePlayer && this.trackCfg.id === 'countryside';
  }

  public get isNitroActive(): boolean {
    return this.nitroActiveTimer > 0;
  }

  public get isAbilityActive(): boolean {
    return this.abilityActiveTimer > 0;
  }

  public canRechargeNitro(): boolean {
    return (
      !this.vehicleCfg.noNitro &&
      !this.isGameOver &&
      this.v.fuel > 0 &&
      this.nitroUsed < MAX_NITRO_PER_GAME &&
      this.nitroStock > 0
    );
  }

  public setJetThrottle(value: number): void {
    if (!this.vehicleCfg.canFly) return;
    this.jetThrottle = Math.max(0, Math.min(1, value));
  }

  public turnJet(): boolean {
    if (!this.vehicleCfg.canFly || !this.isFlying || this.isGameOver || this.v.fuel <= 0) {
      return false;
    }
    this.jetFacing = this.jetFacing === 1 ? -1 : 1;
    this.v.vx *= 0.35;
    gameAudio.playClick();
    this.spawnPopup(
      this.v.x,
      this.v.y + 1.85,
      this.jetFacing === 1 ? 'HEADING EAST →' : 'HEADING WEST ←',
      '#38BDF8'
    );
    return true;
  }

  public toggleFlight(): boolean {
    if (!this.vehicleCfg.canFly || this.isGameOver || this.v.fuel <= 0) return false;
    if (!this.isFlying) {
      this.isFlying = true;
      this.jetThrottle = Math.max(0.75, this.jetThrottle);
      this.v.vy = Math.max(this.v.vy + 8.5, 9.5);
      this.v.vx = this.jetFacing * Math.max(Math.abs(this.v.vx), 24);
      this.v.omega *= 0.15;
      this.jetPitch = 0.22;
      gameAudio.playJetTakeoff();
      this.spawnPopup(this.v.x, this.v.y + 1.85, 'ROTATE · GEAR UP!', '#38BDF8');
      for (let i = 0; i < 12; i++) {
        this.spawnParticle(
          this.v.x - this.jetFacing * 1.6,
          this.v.y - 0.12,
          -this.jetFacing * (8 + Math.random() * 6),
          -1.5 + (Math.random() - 0.5) * 2.5,
          0.14,
          0.38,
          i % 2 === 0 ? '#38BDF8' : '#FACC15',
          'nitro'
        );
      }
    } else {
      this.isFlying = false;
      this.jetFacing = 1;
      this.jetPitch = 0;
      this.v.omega *= 0.2;
      gameAudio.playClick();
      this.spawnPopup(this.v.x, this.v.y + 1.65, 'GEAR DOWN · LANDING', '#FDE047');
    }
    return true;
  }

  public triggerNitro(bankCoins: number): NitroTriggerResult {
    if (this.vehicleCfg.noNitro) {
      return {activated: false, bankDeducted: 0, reason: 'no_nitro'};
    }
    if (this.isGameOver) {
      return {activated: false, bankDeducted: 0, reason: 'game_over'};
    }
    if (this.nitroUsed >= MAX_NITRO_PER_GAME) {
      return {activated: false, bankDeducted: 0, reason: 'max_used'};
    }
    if (this.nitroActiveTimer > 0) {
      return {activated: false, bankDeducted: 0, reason: 'active'};
    }
    if (this.nitroRechargeRemaining > 0) {
      return {activated: false, bankDeducted: 0, reason: 'recharging'};
    }
    if (this.v.fuel <= 0) {
      return {activated: false, bankDeducted: 0, reason: 'no_fuel'};
    }
    if (this.nitroStock <= 0) {
      return {activated: false, bankDeducted: 0, reason: 'no_stock'};
    }

    const totalAvailable = Math.max(0, bankCoins) + this.runCoins;
    if (totalAvailable < NITRO_BOOST_COST) {
      return {activated: false, bankDeducted: 0, reason: 'no_coins'};
    }

    const bankDeducted = Math.min(Math.max(0, bankCoins), NITRO_BOOST_COST);
    const runDeducted = NITRO_BOOST_COST - bankDeducted;
    if (runDeducted > 0) {
      this.runCoins = Math.max(0, this.runCoins - runDeducted);
    }

    this.nitroUsed++;
    this.nitroStock--;
    this.nitroActiveTimer = NITRO_DURATION_SEC;
    this.nitroPendingRecharge = this.nitroUsed < MAX_NITRO_PER_GAME;
    this.cameraShake = Math.max(this.cameraShake, 0.28);
    gameAudio.playNitro();
    this.spawnPopup(this.v.x, this.v.y + 1.5, `NITRO! -$${NITRO_BOOST_COST}`, '#38BDF8');

    for (let i = 0; i < 12; i++) {
      this.spawnParticle(
        this.v.x - Math.cos(this.v.theta) * 1.1,
        this.v.y - Math.sin(this.v.theta) * 1.1,
        -Math.cos(this.v.theta) * (6 + Math.random() * 5),
        -Math.sin(this.v.theta) * 4 + (Math.random() - 0.5) * 2.5,
        0.13 + Math.random() * 0.08,
        0.38,
        i % 2 === 0 ? '#38BDF8' : '#F97316',
        'nitro'
      );
    }

    return {activated: true, bankDeducted};
  }

  public triggerAbility(): boolean {
    const ab = this.vehicleCfg.ability;
    if (!ab || this.isGameOver || this.v.fuel <= 0) return false;
    if (this.abilityActiveTimer > 0 || this.abilityCooldownRemaining > 0) return false;

    this.abilityActiveTimer = ab.durationSec;
    this.abilityCooldownRemaining = 0;
    this.spawnPopup(this.v.x, this.v.y + 1.65, ab.name.toUpperCase() + '!', '#A7F3D0');

    if (ab.type === 'POWER_JUMP') {
      gameAudio.playAbility();
      const gravScale = this.trackCfg.gravity < 8 ? 0.65 : 1.0;
      const jumpImpulse = (9.2 * gravScale) / Math.sqrt(Math.max(0.75, this.vehicleCfg.mass));
      this.v.vy = Math.max(this.v.vy + jumpImpulse * 0.72, jumpImpulse);
      this.v.vx += 2.2;
      this.v.omega *= 0.45;
      this.cameraShake = Math.max(this.cameraShake, 0.22);
      for (let k = 0; k < 12; k++) {
        const ang = Math.PI + (k / 11) * Math.PI;
        this.spawnParticle(
          this.v.x,
          this.v.y - 0.35,
          Math.cos(ang) * 4.5,
          Math.sin(ang) * 2.4,
          0.11,
          0.42,
          '#FACC15',
          'ability'
        );
      }
    } else if (ab.type === 'SHOCK_SLAM') {
      gameAudio.playAbility();
      this.shockSlamPending = true;
      if (this.v.rearGrounded || this.v.frontGrounded) {
        this.executeShockSlamImpact();
      } else {
        this.v.vy = Math.min(this.v.vy - 9.5, -10.5);
      }
    } else {
      gameAudio.playAbility();
      for (let k = 0; k < 10; k++) {
        const ang = (k / 10) * Math.PI * 2;
        this.spawnParticle(
          this.v.x,
          this.v.y,
          Math.cos(ang) * 3.6,
          Math.sin(ang) * 3.6,
          0.1,
          0.38,
          this.vehicleCfg.accentColor,
          'ability'
        );
      }
    }

    return true;
  }

  private executeShockSlamImpact(): void {
    this.shockSlamPending = false;
    this.cameraShake = Math.max(this.cameraShake, 0.72);
    gameAudio.playBump(1);
    this.v.vx += 4.2;

    const quakeCoins = this.terrain.getItemsInRange(this.v.x - 9.5, this.v.x + 9.5);
    let scooped = 0;
    for (let i = 0; i < quakeCoins.length; i++) {
      const it = quakeCoins[i];
      if (!it.collected && it.kind === 'coin') {
        it.collected = true;
        this.runCoins += it.value;
        scooped += it.value;
      }
    }
    if (scooped > 0) {
      gameAudio.playCoin(3);
      this.spawnPopup(this.v.x, this.v.y + 2.0, `SLAM SCOOP +$${scooped}`, '#FDE047');
    } else {
      this.spawnPopup(this.v.x, this.v.y + 1.8, 'SEISMIC QUAKE!', '#FB923C');
    }

    for (let i = 0; i < 14; i++) {
      const side = i % 2 === 0 ? 1 : -1;
      this.spawnParticle(
        this.v.x + side * (0.4 + Math.random() * 1.4),
        this.terrain.getHeight(this.v.x) + 0.15,
        side * (3 + Math.random() * 5),
        1.2 + Math.random() * 3.5,
        0.13,
        0.48,
        '#FB923C',
        'ability'
      );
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
    const prevX = v.x;
    const prevY = v.y;
    const cfg = this.vehicleCfg;
    const grav = this.trackCfg.gravity;
    const abType = cfg.ability?.type ?? null;

    // Update Nitro active & conditional recharge timers (skipped for noNitro vehicles)
    if (!cfg.noNitro) {
      if (this.nitroActiveTimer > 0) {
        this.nitroActiveTimer = Math.max(0, this.nitroActiveTimer - dt);
        if (this.nitroActiveTimer <= 0 && this.nitroPendingRecharge) {
          this.nitroPendingRecharge = false;
          this.nitroRechargeRemaining = NITRO_RECHARGE_SEC;
        }
      } else if (this.nitroRechargeRemaining > 0 && this.canRechargeNitro()) {
        this.nitroRechargeRemaining = Math.max(0, this.nitroRechargeRemaining - dt);
      }
    }

    // Update Special Ability active & cooldown timers
    if (this.abilityActiveTimer > 0) {
      this.abilityActiveTimer = Math.max(0, this.abilityActiveTimer - dt);
      if (this.abilityActiveTimer <= 0) {
        this.abilityCooldownRemaining = cfg.ability?.cooldownSec ?? 5;
        this.shockSlamPending = false;
      }
    } else if (this.abilityCooldownRemaining > 0 && v.fuel > 0) {
      this.abilityCooldownRemaining = Math.max(0, this.abilityCooldownRemaining - dt);
    }

    const nitroOn = this.nitroActiveTimer > 0;
    const abilityOn = this.abilityActiveTimer > 0;

    // Generate upcoming terrain ahead of vehicle (scales generously for supersonic jet flight)
    const lookAhead = Math.max(160, Math.abs(v.vx) * 2.2 + 120);
    this.terrain.ensureGeneratedUntil(v.x + lookAhead);
    this.terrain.pruneBehind(v.x - Math.max(95, Math.abs(v.vx) * 0.4 + 60));

    // Fuel consumption & Secret Vault dual-pedal ritual clamp
    const hasFuel = v.fuel > 0;
    const holdingVaultRitual =
      this.allowSecretVault &&
      this.secretVaultStage === 'locked' &&
      !this.isFlying &&
      v.x <= -5.8 &&
      input.brake &&
      input.gas;
    const throttleActive = hasFuel && input.gas && !holdingVaultRitual;
    const brakeActive = hasFuel && input.brake && !holdingVaultRitual;
    const ascendActive = hasFuel && Boolean(input.ascend);
    const descendActive = hasFuel && Boolean(input.descend);

    if (typeof input.throttleTarget === 'number' && cfg.canFly) {
      this.jetThrottle = Math.max(0, Math.min(1, input.throttleTarget));
    }

    if (cfg.canFly && !this.isFlying && ascendActive) {
      this.toggleFlight();
    }
    if (cfg.canFly && this.isFlying && !hasFuel) {
      this.isFlying = false;
      this.jetFacing = 1;
    }

    // Retract / extend jet landing gear smoothly
    if (cfg.canFly) {
      const targetGear = this.isFlying ? 0 : 1;
      this.gearDeploy += (targetGear - this.gearDeploy) * Math.min(1, dt * 4.5);
    }

    if (hasFuel) {
      const flightBurn = cfg.canFly && this.isFlying ? 0.38 + this.jetThrottle * 0.55 : 0;
      const burnFactor = nitroOn
        ? 1.15
        : cfg.canFly && this.isFlying
          ? Math.max(0.42, flightBurn)
          : throttleActive
            ? 1.0
            : brakeActive || ascendActive
              ? 0.65
              : 0.16;
      v.fuel = Math.max(0, v.fuel - cfg.fuelBurnRate * this.fuelDrainMult * burnFactor * dt);
    }

    if (v.fuel > 0 && v.fuel < 22) {
      gameAudio.playLowFuelBeep(dt);
    }

    // Smooth visual yaw banking for the Private Jet (1 = flying/facing right, -1 = left)
    if (!cfg.canFly || !this.isFlying) {
      this.jetFacing = 1;
    }
    this.jetYawVisual += (this.jetFacing - this.jetYawVisual) * Math.min(1, dt * 8.5);

    const cosT = Math.cos(v.theta);
    const sinT = Math.sin(v.theta);

    let fxTotal = 0;
    const isLowDragAero = cfg.category === 'sports' || cfg.category === 'supercar';
    const aeroDownforce =
      isLowDragAero &&
      !(abilityOn && (abType === 'GLIDE_WINGS' || abType === 'THRUSTER_FLIGHT' || abType === 'TIME_FLOAT'))
        ? cfg.mass * Math.min(8.2, Math.abs(v.vx) * 0.3)
        : 0;
    let fyTotal = -cfg.mass * grav - aeroDownforce;
    let tauTotal = 0;

    // Ability-based torque & wheel speed multipliers
    const overdriveOn = abilityOn && abType === 'OVERDRIVE_SURGE';
    const magGripOn = abilityOn && abType === 'MAG_GRIP';
    const torqueMult = (nitroOn ? 1.85 : 1.0) * (overdriveOn ? 1.62 : 1.0);
    const wheelSpeedMult = (nitroOn ? 1.48 : 1.0) * (overdriveOn ? 1.38 : 1.0);
    const gripBonusMult = magGripOn ? 1.85 : 1.0;

    // Direct Nitro Boost forward propulsion
    if (nitroOn) {
      const thrustMag = cfg.mass * 16.5;
      const forwardPitch = Math.max(-0.35, Math.min(0.45, v.theta));
      fxTotal += thrustMag * Math.cos(forwardPitch);
      fyTotal += thrustMag * Math.sin(forwardPitch) * 0.65;
    }

    // Active Special Ability forces
    if (abilityOn) {
      if (abType === 'THRUSTER_FLIGHT') {
        const pitch = Math.max(-0.25, Math.min(0.45, v.theta));
        fxTotal += cfg.mass * (9.5 + Math.cos(pitch) * 6.5);
        fyTotal += cfg.mass * (grav * 1.18);
      } else if (abType === 'TIME_FLOAT') {
        fyTotal += cfg.mass * grav * 0.52;
        fxTotal += cfg.mass * 3.8;
      } else if (abType === 'HOVER_CUSHION') {
        const groundH = this.terrain.getHeight(v.x);
        const clearance = v.y - groundH;
        if (clearance < 2.2) {
          const targetH = 1.55;
          const hoverErr = targetH - clearance;
          fyTotal += cfg.mass * Math.max(0, grav * 0.95 + hoverErr * 18 - v.vy * 4.2);
          fxTotal += cfg.mass * 5.2;
        }
      } else if (abType === 'MAG_GRIP') {
        const groundH = this.terrain.getHeight(v.x);
        if (v.y - groundH < 2.4) {
          const gNorm = this.terrain.getNormal(v.x);
          fxTotal -= gNorm.nx * cfg.mass * 14.5;
          fyTotal -= gNorm.ny * cfg.mass * 14.5;
        }
      }
    }

    let rear = {comp: 0, grounded: false, normalForce: 0, worldX: v.x, worldY: v.y};
    let front = {comp: 0, grounded: false, normalForce: 0, worldX: v.x, worldY: v.y};
    let anyGrounded = false;

    if (cfg.canFly && this.isFlying) {
      // SUPERSONIC AIRCRAFT FLIGHT PHYSICS FOR PRIVATE JET (Target: >= 1,000m in 3.0s at Full Thrust)
      // Pilot Throttle & Airbrake / Reverse handling:
      // - Holding Thrust (Gas/D/->) pushes throttle to 100% and headings right (+1)
      // - Holding Airbrake (Brake/A/<-) applies speedbrakes first, then reverses heading (-1) if held
      // - Holding Climb (W/Up) / Dive (S/Down) smoothly pitches the nose & climbs/descends along vector
      if (throttleActive && !brakeActive) {
        this.jetFacing = 1;
        this.jetThrottle = Math.min(1, this.jetThrottle + dt * 1.8);
      } else if (brakeActive && !throttleActive) {
        if (this.jetFacing === 1 && v.vx > 18) {
          // Strong speedbrakes before reversing heading
          this.jetThrottle = Math.max(0, this.jetThrottle - dt * 2.8);
          fxTotal -= v.vx * cfg.mass * 2.6;
        } else {
          this.jetFacing = -1;
          this.jetThrottle = Math.min(1, Math.max(0.75, this.jetThrottle + dt * 1.4));
        }
      }

      // Flight attitude pitch input (Climb / Dive)
      const pitchRate = 1.65;
      if (ascendActive && !descendActive) {
        this.jetPitch = Math.min(0.56, this.jetPitch + pitchRate * dt);
      } else if (descendActive && !ascendActive) {
        this.jetPitch = Math.max(-0.56, this.jetPitch - pitchRate * dt);
      } else {
        // Gentle fly-by-wire pitch stability toward level flight
        this.jetPitch += (0 - this.jetPitch) * Math.min(1, dt * 3.2);
      }

      // Active thrust acceleration along aircraft heading & pitch vector
      // Full 100% throttle: 685 m/s^2 vs 1.46/s aero damping -> ~469 m/s top speed (~1,085m in 3.0s)
      const activeThrust = hasFuel
        ? throttleActive || brakeActive
          ? Math.max(this.jetThrottle, 1.0)
          : this.jetThrottle
        : 0;
      const engPowerMult = 1 + (Math.min(MAX_UPGRADE_LEVEL, Math.max(1, this.upgrades.engine)) - 1) * 0.04;
      const maxThrustAccel = 685 * activeThrust * engPowerMult;

      fxTotal += this.jetFacing * cfg.mass * maxThrustAccel * Math.cos(this.jetPitch * 0.35);

      // Neutral aerodynamic lift cancels gravity while airborne, modulated by Climb/Dive pitch & vertical speed
      const speedMag = Math.abs(v.vx);
      const liftRatio = Math.min(1.06, 0.72 + speedMag * 0.025);
      fyTotal += cfg.mass * grav * liftRatio;

      if (ascendActive && !descendActive) {
        fyTotal += cfg.mass * (24 + Math.min(26, speedMag * 0.08));
      } else if (descendActive && !ascendActive) {
        fyTotal -= cfg.mass * (24 + Math.min(24, speedMag * 0.08));
      } else {
        // Vertical lift proportional to nose pitch angle + smooth altitude-hold damping
        fyTotal += cfg.mass * (this.jetPitch * 42 - v.vy * 4.6);
      }

      // Fly-by-wire attitude controller: v.theta mirrors nose pitch smoothly
      const targetTheta = this.jetPitch;
      tauTotal += (targetTheta - v.theta) * 42 - v.omega * 11.5;

      // Retracted wheel indicators
      v.rearComp = cfg.suspensionTravel * 0.78;
      v.frontComp = cfg.suspensionTravel * 0.78;
      v.rearGrounded = false;
      v.frontGrounded = false;

      // Ground cushion & soft touch protection while in flight mode
      const groundAtJet = this.terrain.getHeight(v.x);
      const minFlyHeight = groundAtJet + cfg.wheelRestY + cfg.wheelRadius * 0.85;
      if (v.y < minFlyHeight) {
        v.y = minFlyHeight;
        if (v.vy < 0) v.vy = Math.max(0, -v.vy * 0.12);
      }
      if (v.y > groundAtJet + 52 && v.vy > 0) {
        fyTotal -= v.vy * cfg.mass * 5.2;
      }
    } else {
      // WHEEL-SUSPENSION GROUND & TERRAIN DRIVING
      const axleSpringScale = cfg.wheelCount === 3 ? 0.74 : 1.0;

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
        // 3-point smoothed tire contact footprint normal for stable hill climbing
        const nL = this.terrain.getNormal(restX - 0.14);
        const nC = this.terrain.getNormal(restX);
        const nR = this.terrain.getNormal(restX + 0.14);
        const avgNx = nL.nx * 0.25 + nC.nx * 0.5 + nR.nx * 0.25;
        const avgNy = nL.ny * 0.25 + nC.ny * 0.5 + nR.ny * 0.25;
        const avgLen = Math.hypot(avgNx, avgNy) || 1;
        const norm = {nx: avgNx / avgLen, ny: avgNy / avgLen};

        const effectiveGroundY = groundY + cfg.wheelRadius / Math.max(0.5, norm.ny);
        const rawPen = effectiveGroundY - restY;

        const velX = v.vx - v.omega * ry;
        const velY = v.vy + v.omega * rx;
        const vNormal = velX * norm.nx + velY * norm.ny;

        // Subtle tire compliance droop (-0.09m) maintains grip over micro-crests
        const inDroopContact = rawPen <= 0 && rawPen > -0.09 && vNormal < 3.2;
        if (rawPen <= 0 && !inDroopContact) {
          return {comp: 0, grounded: false, normalForce: 0, worldX: restX, worldY: restY};
        }

        const comp = Math.max(0, Math.min(rawPen, cfg.suspensionTravel + 0.38));
        const bumpExcess = Math.max(0, rawPen - cfg.suspensionTravel);
        const effStiff = this.stiffness * axleSpringScale;
        const effDamp = this.damping * axleSpringScale * (vNormal < 0 ? 1.06 : 0.76);
        const fSpring = inDroopContact
          ? (rawPen + 0.09) * effStiff * 0.45 - vNormal * effDamp * 0.45
          : comp * effStiff + bumpExcess * effStiff * 2.8 - vNormal * effDamp;
        const fNormal = Math.max(0, fSpring);

        fxTotal += fNormal * norm.nx;
        fyTotal += fNormal * norm.ny;
        tauTotal += rx * (fNormal * norm.ny) - ry * (fNormal * norm.nx);

        const tx = norm.ny;
        const ty = -norm.nx;
        const vTangent = velX * tx + velY * ty;

        let fTangent = 0;
        const effMaxWheel = this.maxWheelSpeed * wheelSpeedMult;
        const effTorque = this.torque * torqueMult * axleSpringScale;

        if ((throttleActive || nitroOn) && isDriven) {
          const speedRatio = Math.min(1, Math.max(0, vTangent / (effMaxWheel * cfg.wheelRadius)));
          const availTorque = effTorque * (1.14 - speedRatio * 0.7);
          fTangent += availTorque / cfg.wheelRadius;
        } else if (brakeActive) {
          if (vTangent > 1.2) {
            fTangent -= 28 * axleSpringScale;
          } else if (isDriven) {
            const revRatio = Math.min(1, Math.max(0, -vTangent / (this.maxWheelSpeed * 0.45 * cfg.wheelRadius)));
            fTangent -= (this.torque * axleSpringScale * 0.58 * (1 - revRatio * 0.7)) / cfg.wheelRadius;
          }
        } else {
          fTangent -= vTangent * 0.42;
        }

        const diffFactor = getDifficultyProgress(this.maxDistance);
        const effectiveGrip = this.grip * gripBonusMult * (1 - diffFactor * 0.1);
        const maxTraction = fNormal * effectiveGrip * 1.66;
        fTangent = Math.max(-maxTraction, Math.min(maxTraction, fTangent));

        fxTotal += fTangent * tx;
        fyTotal += fTangent * ty;
        tauTotal += rx * (fTangent * ty) - ry * 0.34 * (fTangent * tx);

        const visualComp = Math.min(comp, cfg.suspensionTravel);
        const worldX = restX - visualComp * sinT;
        const worldY = restY + visualComp * cosT;

        return {comp: visualComp, grounded: true, normalForce: fNormal, worldX, worldY};
      };

      rear = solveWheel(cfg.rearWheelX, true);
      const mid =
        cfg.wheelCount === 3
          ? solveWheel(0, true)
          : {comp: 0, grounded: false, normalForce: 0, worldX: v.x, worldY: v.y};
      front = solveWheel(cfg.frontWheelX, cfg.driveType === '4WD');

      const prevGrounded = v.rearGrounded || v.frontGrounded;
      v.rearComp = rear.comp;
      v.frontComp = front.comp;
      v.rearGrounded = rear.grounded;
      v.frontGrounded = front.grounded;
      anyGrounded = rear.grounded || front.grounded || mid.grounded;

      // Ground handling stabilizer for Private Jet (stronger than ordinary cars, keeps dual landing gear planted without over-gluing)
      if (cfg.canFly) {
        const slopePitch = Math.atan(this.terrain.getSlope(v.x));
        const spoilerDownforce = cfg.mass * (5.4 + Math.min(12.5, Math.abs(v.vx) * 0.58));
        fyTotal -= spoilerDownforce;
        // Landing airbrake gently settles supersonic velocity once on touchdown approach
        if (Math.abs(v.vx) > 65) {
          fxTotal -= v.vx * cfg.mass * 1.65;
        }
        if (v.vy > 1.4 && (rear.grounded || front.grounded)) {
          fyTotal -= (v.vy - 1.4) * cfg.mass * 8.5;
        }
        if (rear.grounded && front.grounded) {
          tauTotal += (slopePitch - v.theta) * 28 - v.omega * 7.5;
        } else {
          tauTotal += (slopePitch - v.theta) * 22 - v.omega * 5.8;
        }
      }

      // Hard landing impact feedback + Shock Slam landing trigger
      if (!prevGrounded && anyGrounded) {
        if (this.shockSlamPending) {
          this.executeShockSlamImpact();
        } else if (v.vy < -4.2) {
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
      }

      // Air control, gliding wings, stunt gyro & flip tracking
      if (!anyGrounded) {
        this.airTime += dt;
        this.wasAirborne = true;

        const gyroMult = abilityOn && abType === 'STUNT_GYRO' ? 2.15 : 1.0;
        const effAirPitch = cfg.airPitchTorque * gyroMult;

        if (abilityOn && abType === 'GLIDE_WINGS') {
          if (v.vy < 0) {
            const glideLift = Math.min(
              cfg.mass * grav * 0.86,
              -v.vy * cfg.mass * 4.2 + Math.abs(v.vx) * 0.28
            );
            fyTotal += glideLift;
          }
          fxTotal += cfg.mass * 2.4;
          if (!throttleActive && !brakeActive) {
            tauTotal += (0.06 - v.theta) * 4.5;
          }
        }

        if (cfg.canFly) {
          const slopePitch = Math.atan(this.terrain.getSlope(v.x));
          tauTotal += (slopePitch - v.theta) * 18 - v.omega * 5.0;
        } else {
          if (throttleActive) {
            tauTotal += effAirPitch;
          }
          if (brakeActive) {
            tauTotal -= effAirPitch;
          }
        }
        this.airAngleAccum += v.omega * dt;
        if (Math.abs(this.airAngleAccum) >= Math.PI * 1.85) {
          const isBackflip = this.airAngleAccum > 0;
          this.airAngleAccum -= Math.sign(this.airAngleAccum) * Math.PI * 2;
          this.flips++;
          const gyroBonus = abilityOn && abType === 'STUNT_GYRO' ? 350 : 0;
          const flipCoins = 1000 + gyroBonus;
          this.trickBonusCoins += flipCoins;
          this.runCoins += flipCoins;
          gameAudio.playFlip();
          this.spawnPopup(
            v.x,
            v.y + 1.8,
            isBackflip ? `BACKFLIP +${flipCoins}` : `FRONTFLIP +${flipCoins}`,
            '#FDE047'
          );
        }
      } else {
        if (this.wasAirborne && this.airTime > 1.15) {
          const bonus = Math.min(750, Math.round((this.airTime * 150) / 25) * 25);
          this.trickBonusCoins += bonus;
          this.runCoins += bonus;
          this.spawnPopup(v.x, v.y + 1.4, `AIRTIME +${bonus}`, '#38BDF8');
        }
        this.airTime = 0;
        this.airAngleAccum = 0;
        this.wasAirborne = false;
      }
    }

    // Aerodynamic drag & angular damping
    const diffFactor = getDifficultyProgress(this.maxDistance);
    if (cfg.canFly && this.isFlying) {
      // Tuned supersonic aircraft drag (linear + very light high-speed wave drag -> ~469 m/s max)
      fxTotal -= v.vx * cfg.mass * 1.46;
      fyTotal -= v.vy * cfg.mass * 0.25;
    } else {
      const dragFactor = nitroOn ? 0.012 : 0.018;
      fxTotal -= v.vx * Math.abs(v.vx) * dragFactor + v.vx * 0.14;
      fyTotal -= v.vy * 0.12;
    }
    const airAngDamp =
      abilityOn && abType === 'STUNT_GYRO' ? 0.3 : Math.max(0.55, 0.9 - diffFactor * 0.25);
    tauTotal -= v.omega * (this.isFlying ? 4.8 : anyGrounded ? 2.4 : airAngDamp);

    // Integrate linear & angular motion
    v.vx += (fxTotal / cfg.mass) * dt;
    v.vy += (fyTotal / cfg.mass) * dt;
    v.omega += (tauTotal / cfg.inertia) * dt;

    v.x += v.vx * dt;
    v.y += v.vy * dt;
    v.theta += v.omega * dt;

    if (cfg.canFly && this.isFlying) {
      v.theta = Math.max(-0.58, Math.min(0.58, v.theta));
    }

    // HIDDEN SECRET COIN VAULT TRIGGER (Stage 1 Countryside · Single-Player Only)
    if (holdingVaultRitual) {
      fxTotal -= v.vx * cfg.mass * 10;
    }
    if (this.allowSecretVault && this.secretVaultStage === 'locked' && !this.isFlying) {
      if (v.x <= -5.8 && input.brake && input.gas) {
        this.secretHoldTimer += dt;
        if (this.secretHoldTimer > 0.25 && Math.random() < 0.35) {
          this.spawnParticle(
            -8.2,
            0.6 + Math.random() * 1.4,
            1.2 + Math.random() * 1.5,
            1.2 + Math.random() * 2.0,
            0.12,
            0.45,
            '#FDE047',
            'coin'
          );
        }
        if (this.secretHoldTimer >= 1.85) {
          this.secretVaultStage = 'open';
          this.terrain.secretVaultOpen = true;
          this.cameraShake = Math.max(this.cameraShake, 0.45);
          gameAudio.playSecretUnlock();
          this.spawnPopup(-8.5, v.y + 1.8, 'SECRET PASSAGE OPENED!', '#FDE047');
        }
      } else {
        this.secretHoldTimer = Math.max(0, this.secretHoldTimer - dt * 1.5);
      }
    }

    // Rear boundary guard (expands into Hidden Golden Vault Chamber when unlocked)
    const rearMinX = this.terrain.secretVaultOpen ? -28.5 : -8;
    if (v.x < rearMinX) {
      v.x = rearMinX;
      v.vx = Math.max(0, v.vx);
    }

    // Enter Golden Altar trigger inside the Secret Vault Chamber (x = -19.5 .. -26)
    if (this.allowSecretVault && this.terrain.secretVaultOpen) {
      if (this.secretVaultStage === 'open' && v.x <= -19.8 && v.x >= -26.5) {
        this.secretVaultStage = 'claimed';
        this.secretVaultRequested = true;
        v.vx *= 0.2;
        gameAudio.playSecretUnlock();
      } else if (this.secretVaultStage === 'claimed' && v.x > -17.5) {
        this.secretVaultStage = 'open';
      }
    }

    // Keep chassis bottom from tunneling deeply on massive drops
    const minBodyHeight = this.terrain.getHeight(v.x) + 0.34;
    if (v.y < minBodyHeight) {
      v.y = minBodyHeight;
      if (v.vy < 0) v.vy *= -0.15;
    }

    // Wheel spin visual + RPM calculation
    const effMaxWheel = this.maxWheelSpeed * wheelSpeedMult;
    const targetWheelOmega = this.isFlying
      ? 0
      : anyGrounded
        ? v.vx / cfg.wheelRadius + (throttleActive || nitroOn ? 3.5 : 0)
        : throttleActive || nitroOn
          ? effMaxWheel * 0.85
          : brakeActive
            ? -12
            : v.wheelOmega * 0.97;
    v.wheelOmega += (targetWheelOmega - v.wheelOmega) * Math.min(1, dt * 10);
    v.wheelAngle += v.wheelOmega * dt;

    const targetRpm = nitroOn
      ? 1.0
      : this.isFlying
        ? Math.min(1, 0.25 + this.jetThrottle * 0.75)
        : throttleActive
          ? Math.min(1, 0.35 + Math.abs(v.wheelOmega) / effMaxWheel)
          : Math.min(0.6, 0.12 + Math.abs(v.vx) / 26);
    v.rpmRatio += (targetRpm - v.rpmRatio) * Math.min(1, dt * 8);
    gameAudio.updateEngine(
      v.rpmRatio,
      throttleActive || nitroOn || (this.isFlying && hasFuel && this.jetThrottle > 0.1)
    );

    // Driver head spring-damper physics
    const bobForce = -110 * v.headBobOffset - 11 * v.headBobVel - (fyTotal / cfg.mass + grav) * 0.012;
    v.headBobVel += bobForce * dt;
    v.headBobOffset = Math.max(-0.14, Math.min(0.14, v.headBobOffset + v.headBobVel * dt));

    const tiltForce = -85 * v.headTiltOffset - 9 * v.headTiltVel - (fxTotal / cfg.mass) * 0.014;
    v.headTiltVel += tiltForce * dt;
    v.headTiltOffset = Math.max(-0.22, Math.min(0.22, v.headTiltOffset + v.headTiltVel * dt));

    // Continuous Nitro, Jet Afterburner, & Ability particles
    this.fxCooldown -= dt;
    if ((nitroOn || abilityOn || this.isFlying) && this.fxCooldown <= 0) {
      this.fxCooldown = 0.032;
      if (nitroOn) {
        const exhX = v.x - cfg.chassisWidth * 0.48 * cosT;
        const exhY = v.y - cfg.chassisWidth * 0.48 * sinT;
        this.spawnParticle(
          exhX,
          exhY,
          -cosT * (7 + Math.random() * 4),
          -sinT * 4 + (Math.random() - 0.5) * 1.4,
          0.14 + Math.random() * 0.08,
          0.26,
          Math.random() > 0.4 ? '#38BDF8' : '#FB923C',
          'nitro'
        );
      }
      if (this.isFlying && hasFuel && this.jetThrottle > 0.08) {
        const tailX = v.x - this.jetFacing * 1.7;
        const tailY = v.y - 0.06;
        const mach = Math.abs(v.vx) >= 340;
        this.spawnParticle(
          tailX,
          tailY,
          -this.jetFacing * (8 + this.jetThrottle * 14),
          (Math.random() - 0.5) * 1.2,
          mach ? 0.17 : 0.12,
          0.26,
          mach ? '#38BDF8' : '#FB923C',
          'nitro'
        );
      }
      if (abilityOn && (abType === 'THRUSTER_FLIGHT' || abType === 'GLIDE_WINGS' || abType === 'TIME_FLOAT')) {
        this.spawnParticle(
          v.x - cosT * 0.8 + (Math.random() - 0.5) * 0.5,
          v.y - sinT * 0.8 - 0.2,
          -cosT * 3 + (Math.random() - 0.5) * 1.5,
          -1.5 + Math.random() * 1.5,
          0.11,
          0.32,
          cfg.accentColor,
          'ability'
        );
      }
    }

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
    if (throttleActive && !nitroOn && !cfg.canFly && this.smokeCooldown <= 0) {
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

    const wType = this.trackCfg.weatherType;
    if (wType === 'snow' || wType === 'ash' || wType === 'rain' || wType === 'aurora') {
      this.snowCooldown -= dt;
      if (this.snowCooldown <= 0) {
        this.snowCooldown = wType === 'rain' ? 0.025 : 0.045;
        const color =
          wType === 'ash'
            ? Math.random() > 0.4
              ? '#FB923C'
              : '#94A3B8'
            : wType === 'rain'
              ? '#93C5FD'
              : wType === 'aurora'
                ? '#A7F3D0'
                : '#FFFFFF';
        this.spawnParticle(
          v.x + (Math.random() - 0.25) * 30,
          v.y + 11,
          wType === 'ash' ? (Math.random() - 0.5) * 2.5 : -1.8 - Math.random() * 1.4,
          wType === 'ash' ? 1.4 + Math.random() * 1.8 : wType === 'rain' ? -9.5 : -3.2 - Math.random() * 1.5,
          wType === 'rain' ? 0.04 : 0.07 + Math.random() * 0.06,
          wType === 'rain' ? 1.3 : 3.0,
          color,
          'snow'
        );
      }
    }

    // Track max distance
    const currentMeters = Math.max(0, Math.floor(v.x - 2));
    if (currentMeters > this.maxDistance) {
      this.maxDistance = currentMeters;
    }

    // Collect coins (with Coin Magnet & high-speed swept segment collision), fuel cans & nitro canisters
    const magnetActive = abilityOn && abType === 'COIN_MAGNET';
    const magnetRange = magnetActive ? 12.0 : 3.6;
    const sweepMinX = Math.min(prevX, v.x) - magnetRange;
    const sweepMaxX = Math.max(prevX, v.x) + magnetRange;
    const nearby = this.terrain.getItemsInRange(sweepMinX, sweepMaxX);
    const segDx = v.x - prevX;
    const segDy = v.y - prevY;
    const segLenSq = segDx * segDx + segDy * segDy;

    for (let i = 0; i < nearby.length; i++) {
      const item = nearby[i];
      if (magnetActive && item.kind === 'coin') {
        const mdx = v.x - item.x;
        const mdy = v.y - item.y;
        const mDist = Math.hypot(mdx, mdy);
        if (mDist > 0.2 && mDist < magnetRange - 0.4) {
          const pull = Math.min(mDist, 22 * dt);
          item.x += (mdx / mDist) * pull;
          item.y += (mdy / mDist) * pull;
        }
      }

      let distSq: number;
      if (segLenSq > 0.01) {
        const t = Math.max(0, Math.min(1, ((item.x - prevX) * segDx + (item.y - prevY) * segDy) / segLenSq));
        const closestX = prevX + t * segDx;
        const closestY = prevY + t * segDy;
        const dx = item.x - closestX;
        const dy = item.y - closestY;
        distSq = dx * dx + dy * dy;
      } else {
        const dx = item.x - v.x;
        const dy = item.y - v.y;
        distSq = dx * dx + dy * dy;
      }
      const pickRadius = item.kind === 'fuel' || item.kind === 'nitro' ? 2.15 : 1.85;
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
        } else if (item.kind === 'nitro') {
          if (cfg.noNitro) {
            v.fuel = Math.min(100, v.fuel + 15);
            this.runCoins += 250;
            gameAudio.playCoin(3);
            this.spawnPopup(item.x, item.y + 0.9, 'JET BONUS +$250', '#FDE047');
          } else if (this.nitroCollectedTotal < MAX_NITRO_PER_GAME) {
            this.nitroCollectedTotal++;
            this.nitroStock++;
            gameAudio.playNitroPickup();
            this.spawnPopup(
              item.x,
              item.y + 0.9,
              `NITRO +1 (${this.nitroStock} READY)`,
              '#38BDF8'
            );
          } else {
            this.runCoins += 100;
            gameAudio.playCoin(3);
            this.spawnPopup(item.x, item.y + 0.9, 'NITRO MAX · +$100', '#FDE047');
          }
          for (let k = 0; k < 8; k++) {
            const ang = (k / 8) * Math.PI * 2;
            this.spawnParticle(
              item.x,
              item.y,
              Math.cos(ang) * 3.8,
              Math.sin(ang) * 3.8 + 1.4,
              0.11,
              0.42,
              '#38BDF8',
              'nitro'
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

    // Driver head crash detection (fly-by-wire protects airborne flight from false triggers)
    if (!this.isFlying) {
      const driverUpY = -cfg.driverOffsetY + 0.35;
      const headX = v.x + cfg.driverOffsetX * cosT - driverUpY * sinT;
      const headY = v.y + cfg.driverOffsetX * sinT + driverUpY * cosT;
      const headGroundY = this.terrain.getHeight(headX);

      const inverted = Math.cos(v.theta) < 0.08;
      if (inverted && headY - cfg.headClearanceRadius <= headGroundY) {
        this.upsideDownTimer += dt;
        const threshold = cfg.hasRollCage ? 0.14 : 0.03;
        if (this.upsideDownTimer >= threshold || v.vy < -3.0) {
          this.triggerGameOver('crash', headX, headGroundY);
          return;
        }
      } else {
        this.upsideDownTimer = 0;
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
    this.isFlying = false;
    this.nitroActiveTimer = 0;
    this.abilityActiveTimer = 0;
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
      nitroUsedCount: this.nitroUsed,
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
    const ab = this.vehicleCfg.ability;
    const nitroEnabled = !this.vehicleCfg.noNitro;
    const nitroActiveRatio =
      nitroEnabled && this.nitroActiveTimer > 0
        ? Math.min(1, this.nitroActiveTimer / NITRO_DURATION_SEC)
        : 0;
    const nitroRechargeRatio =
      nitroEnabled && this.nitroRechargeRemaining > 0
        ? Math.max(0, 1 - this.nitroRechargeRemaining / NITRO_RECHARGE_SEC)
        : 1;

    let nitroBlockedReason: HudSnapshot['nitroBlockedReason'] = 'ready';
    if (!nitroEnabled) {
      nitroBlockedReason = 'no_nitro';
    } else if (this.nitroUsed >= MAX_NITRO_PER_GAME) {
      nitroBlockedReason = 'max_used';
    } else if (this.nitroActiveTimer > 0) {
      nitroBlockedReason = 'active';
    } else if (this.v.fuel <= 0) {
      nitroBlockedReason = 'no_fuel';
    } else if (this.nitroStock <= 0) {
      nitroBlockedReason = 'no_stock';
    } else if (this.nitroRechargeRemaining > 0) {
      nitroBlockedReason = 'recharging';
    } else if (totalCoins < NITRO_BOOST_COST) {
      nitroBlockedReason = 'no_coins';
    }

    const hasAbility = Boolean(ab);
    const abilityActiveRatio =
      ab && this.abilityActiveTimer > 0
        ? Math.min(1, this.abilityActiveTimer / Math.max(0.1, ab.durationSec))
        : 0;
    const abilityCooldownRatio =
      ab && this.abilityCooldownRemaining > 0
        ? Math.max(0, 1 - this.abilityCooldownRemaining / Math.max(0.1, ab.cooldownSec))
        : 1;

    const groundH = this.terrain.getHeight(this.v.x);
    const altitudeMeters = Math.max(0, Math.round(this.v.y - groundH));
    const speedMs = Math.hypot(this.v.vx, this.v.vy);
    const machNumber = Number((speedMs / 340).toFixed(2));

    return {
      distance: this.maxDistance,
      bestDistance: Math.max(this.bestDistance, this.maxDistance),
      runCoins: this.runCoins,
      totalCoins,
      fuel: Math.round(this.v.fuel),
      rpmRatio: this.v.rpmRatio,
      speedKmh: Math.round(speedMs * 3.6),
      airtimeActive: this.airTime > 0.6 || this.isFlying,
      flipsInRun: this.flips,
      lowFuel: this.v.fuel > 0 && this.v.fuel < 22,
      difficultyLevel: getDifficultyLevel(this.maxDistance),
      nitroEnabled,
      nitroStock: this.nitroStock,
      nitroUsed: this.nitroUsed,
      nitroMaxPerGame: MAX_NITRO_PER_GAME,
      nitroCollectedTotal: this.nitroCollectedTotal,
      nitroCost: NITRO_BOOST_COST,
      nitroActiveRatio,
      nitroRechargeRatio,
      nitroCanRecharge: this.canRechargeNitro(),
      nitroBlockedReason,
      hasAbility,
      abilityName: ab?.name ?? '',
      abilityType: ab?.type ?? null,
      abilityActiveRatio,
      abilityCooldownRatio,
      abilityReady:
        hasAbility &&
        !this.isGameOver &&
        this.v.fuel > 0 &&
        this.abilityActiveTimer <= 0 &&
        this.abilityCooldownRemaining <= 0,
      canFly: Boolean(this.vehicleCfg.canFly),
      isFlying: this.isFlying,
      jetHeading: this.jetFacing,
      altitudeMeters,
      jetThrottle: this.jetThrottle,
      jetPitchDeg: Math.round((this.jetPitch * 180) / Math.PI),
      machNumber,
      gearDown: this.gearDeploy > 0.45,
    };
  }
}

export {getUpgradeCost};
