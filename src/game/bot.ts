import {MAX_UPGRADE_LEVEL} from './data';
import {GameSimulation} from './physics';
import {getDifficultyProgress} from './terrain';
import {InputState} from './types';

function normalizeAngle(rad: number): number {
  let a = rad;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function clamp(val: number, min: number, max: number): number {
  return val < min ? min : val > max ? max : val;
}

interface VehiclePhysicsProfile {
  effTorque: number;
  effMaxWheelSpeed: number;
  effMaxSpeed: number;
  effStiffness: number;
  effDamping: number;
  effGrip: number;
  effGrav: number;
  airAlpha: number;
  airDampingRate: number;
  susCapacity: number;
  isRwd: boolean;
  isSports: boolean;
  isHeavyTruck: boolean;
  isBike: boolean;
  isBuggy: boolean;
  isLowGravity: boolean;
  hasRollCage: boolean;
  wheelbase: number;
  headClearNeeded: number;
  flipTimeBuffer: number;
  minFlipTime: number;
  wheeliePitchLimit: number;
  crestTolerance: number;
}

interface AirPlan {
  tLand: number;
  landX: number;
  landVy: number;
  baseTargetAngle: number;
  minClearance: number;
  maxClearance: number;
}

/**
 * ULTIMATE EXPERT AI DRIVING BOT for Apex Climb.
 * Engineered from the exact vehicle & terrain physics for:
 *  - Aggressive acceleration & near-max-speed pacing per vehicle class
 *  - Spectacular multi-flip midair stunts (1x–4x+) using exact angular rollouts
 *  - Zero-crash landing comparator (never brakes into a roof-down landing)
 *  - Slope-relative climb torque & multi-hill run-up recovery (never stalls on 55° walls)
 *  - Ballistic fuel-canister intercept & missed-fuel recovery (never runs out of fuel)
 */
export class ExpertBotController {
  private reverseEscapeTimer = 0;
  private reverseStartX = 0;
  private reverseTargetX = 0;
  private reverseValleyX = 0;
  private reverseProgressX = 0;
  private reverseStallTimer = 0;
  private chargeBoostTimer = 0;
  private stallTimer = 0;
  private noProgressTimer = 0;
  private stallAnchorX = 0;
  private stallZoneMaxX = -999;
  private lastLaunchX = -999;
  private repeatStallCount = 0;
  private fuelGrabTargetX: number | null = null;
  private fuelGrabTimer = 0;
  private fuelGrabStuckTimer = 0;
  private blockedFuelX: number | null = null;
  private committedFlipDir: -1 | 0 | 1 = 0;
  private flipGoalTheta = 0;
  private flipGoalSlopeBase = 0;
  private wasAirborne = false;

  public reset(): void {
    this.reverseEscapeTimer = 0;
    this.reverseStartX = 0;
    this.reverseTargetX = 0;
    this.reverseValleyX = 0;
    this.reverseProgressX = 0;
    this.reverseStallTimer = 0;
    this.chargeBoostTimer = 0;
    this.stallTimer = 0;
    this.noProgressTimer = 0;
    this.stallAnchorX = 0;
    this.stallZoneMaxX = -999;
    this.lastLaunchX = -999;
    this.repeatStallCount = 0;
    this.fuelGrabTargetX = null;
    this.fuelGrabTimer = 0;
    this.fuelGrabStuckTimer = 0;
    this.blockedFuelX = null;
    this.committedFlipDir = 0;
    this.flipGoalTheta = 0;
    this.flipGoalSlopeBase = 0;
    this.wasAirborne = false;
  }

  private buildProfile(sim: GameSimulation): VehiclePhysicsProfile {
    const cfg = sim.vehicleCfg;
    const track = sim.trackCfg;
    const engLvl = Math.min(MAX_UPGRADE_LEVEL, Math.max(1, sim.upgrades.engine)) - 1;
    const suspLvl = Math.min(MAX_UPGRADE_LEVEL, Math.max(1, sim.upgrades.suspension)) - 1;
    const tireLvl = Math.min(MAX_UPGRADE_LEVEL, Math.max(1, sim.upgrades.tires)) - 1;

    const effTorque = cfg.baseTorque * (1 + engLvl * 0.14);
    const effMaxWheelSpeed = cfg.maxWheelSpeed * (1 + engLvl * 0.08);
    const effMaxSpeed = effMaxWheelSpeed * cfg.wheelRadius;
    const effStiffness = cfg.baseStiffness * (1 + suspLvl * 0.07);
    const effDamping = cfg.baseDamping * (1 + suspLvl * 0.15);
    const diffFactor = getDifficultyProgress(sim.maxDistance);
    const effGrip = cfg.baseGrip * track.surfaceGrip * (1 + tireLvl * 0.14) * (1 - diffFactor * 0.14);

    const isSports = cfg.category === 'sports' || cfg.category === 'supercar';
    const effGrav = track.gravity + (isSports ? Math.min(7.5, Math.abs(sim.v.vx) * 0.28) : 0);
    const airAlpha = cfg.airPitchTorque / cfg.inertia;
    const airDampingRate = Math.max(0.55, 0.9 - diffFactor * 0.25) / cfg.inertia;
    const susCapacity =
      Math.sqrt((cfg.suspensionTravel * effStiffness) / cfg.mass) * (1 + suspLvl * 0.06);

    const isRwd = cfg.driveType === 'RWD';
    const isHeavyTruck = cfg.category === 'monster' || cfg.wheelRadius >= 0.62;
    const isBike = cfg.id === 'bike';
    const isBuggy = cfg.id === 'buggy' || cfg.visualStyle === 'pogo' || cfg.visualStyle === 'baja';
    const isLowGravity = track.gravity < 8.0;
    const wheelbase = cfg.frontWheelX - cfg.rearWheelX;
    const headClearNeeded = -cfg.driverOffsetY + 0.35 + cfg.headClearanceRadius + 0.42;

    const flipTimeBuffer = isBike
      ? 0.35
      : isBuggy
        ? 0.31
        : isSports
          ? 0.32
          : isHeavyTruck
            ? 0.37
            : 0.32;
    const minFlipTime = isBike ? 0.78 : isBuggy ? 0.88 : isHeavyTruck ? 1.24 : 0.94;
    const wheeliePitchLimit = isBike ? 0.46 : isHeavyTruck ? 0.58 : isSports ? 0.52 : 0.56;
    const crestTolerance = isHeavyTruck
      ? 1.42
      : isBuggy
        ? 1.28
        : isSports
          ? 1.20 + suspLvl * 0.04
          : isBike
            ? 1.12
            : 1.18;

    return {
      effTorque,
      effMaxWheelSpeed,
      effMaxSpeed,
      effStiffness,
      effDamping,
      effGrip,
      effGrav,
      airAlpha,
      airDampingRate,
      susCapacity,
      isRwd,
      isSports,
      isHeavyTruck,
      isBike,
      isBuggy,
      isLowGravity,
      hasRollCage: cfg.hasRollCage,
      wheelbase,
      headClearNeeded,
      flipTimeBuffer,
      minFlipTime,
      wheeliePitchLimit,
      crestTolerance,
    };
  }

  /**
   * Simulates ballistic flight with aero downforce and drag to predict exact
   * landing time, landing position, body clearance, and slope-matched angle.
   */
  private predictAirTrajectory(sim: GameSimulation, p: VehiclePhysicsProfile): AirPlan {
    const v = sim.v;
    const cfg = sim.vehicleCfg;
    const terrain = sim.terrain;

    const curWrap = normalizeAngle(v.theta);
    // Clamp orientation used for wheel landing envelope when mid-flip so sideways/inverted wheels
    // don't prematurely truncate predicted flight time tLand before a spin finishes!
    const envTheta = clamp(curWrap, -0.85, 0.85);
    const cosApprox = Math.cos(envTheta);
    const sinApprox = Math.sin(envTheta);
    const restLocalY = -cfg.wheelRestY;

    const rearOffX = cfg.rearWheelX * cosApprox - restLocalY * sinApprox;
    const rearOffY = cfg.rearWheelX * sinApprox + restLocalY * cosApprox;
    const frontOffX = cfg.frontWheelX * cosApprox - restLocalY * sinApprox;
    const frontOffY = cfg.frontWheelX * sinApprox + restLocalY * cosApprox;

    let px = v.x;
    let py = v.y;
    let pvx = v.vx;
    let pvy = v.vy;
    let tLand = 0.05;
    let minClearance = Math.max(0, py - terrain.getHeight(px));
    let maxClearance = minClearance;

    const stepDt = 0.025;
    for (let t = stepDt; t <= 4.0; t += stepDt) {
      const fxDrag = (-pvx * Math.abs(pvx) * 0.018 - pvx * 0.14) / cfg.mass;
      const fyDrag = (-pvy * 0.12) / cfg.mass;
      const dynGrav =
        sim.trackCfg.gravity + (p.isSports ? Math.min(7.5, Math.abs(pvx) * 0.28) : 0);
      pvx += fxDrag * stepDt;
      pvy += (-dynGrav + fyDrag) * stepDt;
      px += pvx * stepDt;
      py += pvy * stepDt;

      const groundH = terrain.getHeight(px);
      const bodyClear = py - groundH;
      if (bodyClear < minClearance) minClearance = bodyClear;
      if (bodyClear > maxClearance) maxClearance = bodyClear;

      // Check actual front and rear wheel contact heights (exact match to physics.ts solveWheel!)
      const rxW = px + rearOffX;
      const ryW = py + rearOffY;
      const rNorm = terrain.getNormal(rxW);
      const rContactY = terrain.getHeight(rxW) + cfg.wheelRadius / Math.max(0.52, rNorm.ny);

      const fxW = px + frontOffX;
      const fyW = py + frontOffY;
      const fNorm = terrain.getNormal(fxW);
      const fContactY = terrain.getHeight(fxW) + cfg.wheelRadius / Math.max(0.52, fNorm.ny);

      if (ryW <= rContactY || fyW <= fContactY || py <= groundH + cfg.wheelRestY * 0.85) {
        tLand = t;
        break;
      }
      tLand = t;
    }

    // Exact wheelbase terrain secant angle at predicted touchdown X (prevents front/rear single-wheel slams!)
    const rearAxleX = px + cfg.rearWheelX * 0.92;
    const frontAxleX = px + cfg.frontWheelX * 0.92;
    const secantSlope =
      (terrain.getHeight(frontAxleX) - terrain.getHeight(rearAxleX)) /
      Math.max(0.5, frontAxleX - rearAxleX);
    const frontMidSlope = terrain.getSlope(px + cfg.frontWheelX * 1.15);
    const aheadSlope = terrain.getSlope(px + clamp(pvx * 0.18, 1.5, 4.0));
    let rawTargetSlope = secantSlope;

    // On very steep descents, match exact axle secant slope (with extra convex look-ahead for sports cars in deep drops)
    if (pvy < -8.0 && secantSlope < -0.25 && frontMidSlope < secantSlope) {
      const lookBlend = p.isSports && pvy < -9.5 && secantSlope < -0.35 ? 0.32 : 0.20;
      rawTargetSlope = secantSlope * (1 - lookBlend) + frontMidSlope * lookBlend;
    } else if (pvy < -6.5 && secantSlope < -0.22) {
      rawTargetSlope = secantSlope * 0.85 + Math.min(secantSlope, frontMidSlope) * 0.15;
    }

    // Only lead into an upcoming wall on gentle low valley skims (never pitch nose UP while dropping fast!)
    if (
      tLand < 0.22 &&
      pvy > -5.5 &&
      pvx > 6.0 &&
      secantSlope > -0.18 &&
      aheadSlope > secantSlope + 0.28
    ) {
      rawTargetSlope = secantSlope * 0.48 + aheadSlope * 0.52;
    }

    const heavyBias =
      secantSlope < -0.10 || pvy < -4.5
        ? 0.0
        : p.isHeavyTruck
          ? 0.025
          : 0.0;
    const baseTargetAngle = clamp(Math.atan(rawTargetSlope) + heavyBias, -1.08, 0.94);

    return {
      tLand,
      landX: px,
      landVy: pvy,
      baseTargetAngle,
      minClearance,
      maxClearance,
    };
  }

  /**
   * Computes exact ground wheel-tangent torque from physics.ts for gas/brake/coast
   * and picks the optimal input to pull nose DOWN (upright from wheelie) or UP (recover endo).
   */
  private chooseGroundTorqueInput(
    sim: GameSimulation,
    p: VehiclePhysicsProfile,
    wantNoseDown: boolean
  ): InputState {
    const v = sim.v;
    const cfg = sim.vehicleCfg;
    const cosT = Math.cos(v.theta);
    const sinT = Math.sin(v.theta);
    const restLocalY = -cfg.wheelRestY;

    const wheelSpecs: Array<{localX: number; isDriven: boolean; grounded: boolean}> = [
      {localX: cfg.rearWheelX, isDriven: true, grounded: v.rearGrounded},
      {localX: cfg.frontWheelX, isDriven: cfg.driveType === '4WD', grounded: v.frontGrounded},
    ];

    const scoreMode = (gas: boolean, brake: boolean): number => {
      let tau = 0;
      for (const w of wheelSpecs) {
        if (!w.grounded) continue;
        const rx = w.localX * cosT - restLocalY * sinT;
        const ry = w.localX * sinT + restLocalY * cosT;
        const norm = sim.terrain.getNormal(v.x + rx);
        const tx = norm.ny;
        const ty = -norm.nx;
        const velX = v.vx - v.omega * ry;
        const velY = v.vy + v.omega * rx;
        const vTan = velX * tx + velY * ty;

        let fT = 0;
        if (gas && w.isDriven) {
          const speedRatio = clamp(vTan / p.effMaxSpeed, 0, 1);
          fT = (p.effTorque * (1.12 - speedRatio * 0.72)) / cfg.wheelRadius;
        } else if (brake) {
          if (vTan > 1.2) {
            fT = -26;
          } else if (w.isDriven) {
            const revRatio = clamp(-vTan / (p.effMaxSpeed * 0.45), 0, 1);
            fT = (-p.effTorque * 0.58 * (1 - revRatio * 0.7)) / cfg.wheelRadius;
          }
        } else {
          fT = -vTan * 0.45;
        }

        const approxMaxTrac = (cfg.mass * p.effGrav * p.effGrip * 1.45) / (v.rearGrounded && v.frontGrounded ? 2 : 1);
        fT = clamp(fT, -approxMaxTrac, approxMaxTrac);
        tau += rx * (fT * ty) - ry * 0.38 * (fT * tx);
      }
      return tau;
    };

    const candidates: Array<{inp: InputState; tau: number}> = [
      {inp: {gas: false, brake: true}, tau: scoreMode(false, true)},
      {inp: {gas: false, brake: false}, tau: scoreMode(false, false)},
      {inp: {gas: true, brake: false}, tau: scoreMode(true, false)},
    ];

    let best = candidates[0];
    for (let i = 1; i < candidates.length; i++) {
      if (wantNoseDown ? candidates[i].tau < best.tau : candidates[i].tau > best.tau) {
        best = candidates[i];
      }
    }
    return best.inp;
  }

  /**
   * Simulates ballistic ground+air path to check if driving at `speedCap`
   * would vault over an upcoming fuel canister (`y > fuelY + maxClear`).
   */
  private willJumpOverFuel(
    sim: GameSimulation,
    p: VehiclePhysicsProfile,
    speedCap: number,
    fuelX: number,
    fuelY: number,
    maxClearAboveCan: number
  ): boolean {
    const v = sim.v;
    const cfg = sim.vehicleCfg;
    const stepX = 1.0;
    let px = v.x;
    let py = Math.max(v.y, sim.terrain.getHeight(px) + cfg.wheelRestY + cfg.wheelRadius * 1.0);
    // Account for realistic braking distance instead of teleporting current speed down to speedCap immediately
    let pvx = Math.max(4.0, v.vx > 3 ? v.vx : speedCap);
    let pvy = v.rearGrounded || v.frontGrounded ? pvx * sim.terrain.getSlope(px) : v.vy;
    const maxDecel = Math.max(6.0, p.effGrav * p.effGrip * 0.85);

    const maxSteps = Math.min(100, Math.ceil((fuelX - px) / stepX));
    for (let i = 0; i < maxSteps; i++) {
      const targetVx =
        pvx > speedCap
          ? Math.max(speedCap, Math.sqrt(Math.max(16, pvx * pvx - 2 * maxDecel * stepX)))
          : Math.max(4.0, pvx);
      const dtStep = stepX / targetVx;
      px += stepX;
      pvy -= p.effGrav * dtStep;
      py += pvy * dtStep;

      const groundH = sim.terrain.getHeight(px);
      const rideH = groundH + cfg.wheelRestY + cfg.wheelRadius * 0.88;
      if (py <= rideH) {
        py = rideH;
        const slp = sim.terrain.getSlope(px);
        const crestVy = targetVx * slp;
        if (crestVy > pvy) {
          pvy = crestVy;
        }
      }
      pvx = targetVx;

      if (px >= fuelX - 1.4 && px <= fuelX + 1.4) {
        if (py > fuelY + maxClearAboveCan) {
          return true;
        }
      }
    }
    return py > fuelY + maxClearAboveCan;
  }

  /**
   * Exact 1D angular rollout: calculates angle & time needed to arrest
   * current spin using counter-torque `brakeDir`.
   */
  private computeStopState(
    theta0: number,
    omega0: number,
    brakeDir: -1 | 1,
    airAlpha: number,
    airDampingRate: number
  ): {stopTheta: number; stopTime: number} {
    if (omega0 * brakeDir >= 0) {
      return {stopTheta: theta0, stopTime: 0};
    }
    let th = theta0;
    let om = omega0;
    let t = 0;
    const step = 0.015;
    for (let i = 0; i < 160; i++) {
      const alpha = brakeDir * airAlpha - om * airDampingRate;
      const nextOm = om + alpha * step;
      if (nextOm * brakeDir >= 0) {
        const frac = Math.abs(om) / Math.max(0.001, Math.abs(nextOm - om));
        th += om * 0.5 * step * frac;
        t += step * frac;
        break;
      }
      th += (om + nextOm) * 0.5 * step;
      om = nextOm;
      t += step;
    }
    return {stopTheta: th, stopTime: t};
  }

  /**
   * Simulates angular angle reached after `duration` seconds under constant torque `dir`.
   */
  private predictAngleAtTime(
    theta0: number,
    omega0: number,
    dir: -1 | 1,
    duration: number,
    airAlpha: number,
    airDampingRate: number
  ): number {
    let th = theta0;
    let om = omega0;
    const steps = Math.max(1, Math.round(duration / 0.02));
    const step = duration / steps;
    for (let i = 0; i < steps; i++) {
      om += (dir * airAlpha - om * airDampingRate) * step;
      th += om * step;
    }
    return th;
  }

  /**
   * Exact 1D bang-bang flip rollout: determines shortest time to rotate
   * monotonically from `theta0` to unwrapped `targetTotalAngle` and arrest spin.
   */
  private simulateBangBangFlipTime(
    theta0: number,
    omega0: number,
    targetTotalAngle: number,
    dir: -1 | 1,
    airAlpha: number,
    airDampingRate: number
  ): {totalTime: number; reached: boolean} {
    let th = theta0;
    let om = omega0;
    let t = 0;
    const step = 0.02;

    for (let i = 0; i < 180; i++) {
      const rem = (targetTotalAngle - th) * dir;
      if (rem <= 0.14 && Math.abs(om) <= 2.4) {
        return {totalTime: t, reached: true};
      }
      const counterDir = (dir === 1 ? -1 : 1) as -1 | 1;
      const {stopTheta, stopTime} = this.computeStopState(
        th,
        om,
        counterDir,
        airAlpha,
        airDampingRate
      );
      const stopDist = (stopTheta - th) * dir;

      let torqueDir: -1 | 1 = dir;
      if (om * dir > 0 && stopDist >= rem - 0.08) {
        torqueDir = counterDir;
        if (stopDist >= rem - 0.14 && om * dir <= 1.4) {
          return {totalTime: t + stopTime, reached: true};
        }
      }

      const alpha = torqueDir * airAlpha - om * airDampingRate;
      om += alpha * step;
      th += om * step;
      t += step;

      if ((th - targetTotalAngle) * dir > 0.38 && om * dir <= 2.0) {
        return {totalTime: t, reached: true};
      }
    }
    return {totalTime: 99, reached: false};
  }

  public computeInput(sim: GameSimulation, dt: number): InputState {
    if (sim.isGameOver) {
      return {gas: false, brake: false};
    }

    const v = sim.v;
    const cfg = sim.vehicleCfg;
    const terrain = sim.terrain;
    const p = this.buildProfile(sim);

    const wrappedTheta = normalizeAngle(v.theta);
    const omega = v.omega;
    const groundedRear = v.rearGrounded;
    const groundedFront = v.frontGrounded;
    const anyGrounded = groundedRear || groundedFront;

    const curSlope = terrain.getSlope(v.x);
    const curGroundAngle = Math.atan(curSlope);
    const pitchAboveGround = normalizeAngle(wrappedTheta - curGroundAngle);

    if (this.chargeBoostTimer > 0) {
      this.chargeBoostTimer = Math.max(0, this.chargeBoostTimer - dt);
    }

    if (anyGrounded) {
      this.committedFlipDir = 0;
      this.flipGoalTheta = 0;
      this.wasAirborne = false;
    } else if (!this.wasAirborne) {
      this.wasAirborne = true;
    }

    // ------------------------------------------------------------------
    // 0A. EMERGENCY MISSED-FUEL RECOVERY (only when safe & not trapped behind a wall!)
    // ------------------------------------------------------------------
    if (this.blockedFuelX !== null && v.x > this.blockedFuelX + 45) {
      this.blockedFuelX = null;
    }
    const fuelBackThreshold = p.isLowGravity ? 68 : 54;
    if (this.fuelGrabTargetX !== null) {
      this.fuelGrabTimer -= dt;
      if (anyGrounded && v.vx > -1.0 && curSlope < -0.42) {
        this.fuelGrabStuckTimer += dt;
      } else {
        this.fuelGrabStuckTimer = Math.max(0, this.fuelGrabStuckTimer - dt * 2.0);
      }
      const nearbyFuel = terrain.getItemsInRange(
        this.fuelGrabTargetX - 2.5,
        this.fuelGrabTargetX + 2.5
      );
      const stillUncollected = nearbyFuel.some(
        (it) => it.kind === 'fuel' && !it.collected && Math.abs(it.x - (this.fuelGrabTargetX ?? 0)) < 3.0
      );
      if (
        !stillUncollected ||
        v.fuel > 90 ||
        this.fuelGrabTimer <= 0 ||
        this.fuelGrabStuckTimer > 2.2 ||
        v.x < this.fuelGrabTargetX - 2.8 ||
        (curSlope > 0.85 && v.fuel > 30)
      ) {
        if (stillUncollected && (this.fuelGrabTimer <= 0 || this.fuelGrabStuckTimer > 2.2)) {
          this.blockedFuelX = this.fuelGrabTargetX;
        }
        this.fuelGrabTargetX = null;
        this.fuelGrabTimer = 0;
        this.fuelGrabStuckTimer = 0;
        this.chargeBoostTimer = Math.max(this.chargeBoostTimer, 5.0);
      } else {
        if (!anyGrounded) {
          if (pitchAboveGround > 0.25 || omega > 0.8) return {gas: false, brake: true};
          if (pitchAboveGround < -0.25 || omega < -0.8) return {gas: true, brake: false};
          return {gas: false, brake: false};
        }
        if (pitchAboveGround > 0.48 || wrappedTheta > Math.max(0.95, curGroundAngle + 0.50)) {
          return this.chooseGroundTorqueInput(sim, p, true);
        }
        if (
          wrappedTheta < -0.68 ||
          (!groundedRear && groundedFront && (pitchAboveGround < -0.35 || omega < -0.75))
        ) {
          if (p.isRwd && !groundedRear) return {gas: false, brake: false};
          return this.chooseGroundTorqueInput(sim, p, false);
        }
        const targetFuelRev = curSlope < -0.22 ? -9.5 : -6.2;
        if (v.vx < targetFuelRev - 0.8) return {gas: true, brake: false};
        if (v.vx < targetFuelRev) return {gas: false, brake: false};
        return {gas: false, brake: true};
      }
    } else if (
      v.fuel < fuelBackThreshold &&
      this.reverseEscapeTimer <= 0 &&
      this.chargeBoostTimer <= 0 &&
      anyGrounded &&
      (curSlope < 0.35 || v.fuel < 34)
    ) {
      const lookBack = v.fuel < (p.isLowGravity ? 60 : 44) ? 64 : 26;
      const behind = terrain.getItemsInRange(v.x - lookBack, v.x - 1.2);
      for (let i = behind.length - 1; i >= 0; i--) {
        if (
          behind[i].kind === 'fuel' &&
          !behind[i].collected &&
          (this.blockedFuelX === null || Math.abs(behind[i].x - this.blockedFuelX) > 6.0)
        ) {
          this.fuelGrabTargetX = behind[i].x;
          this.fuelGrabTimer = 9.0;
          this.fuelGrabStuckTimer = 0;
          break;
        }
      }
    }

    // ------------------------------------------------------------------
    // 0B. PROGRESS-BASED STALL & BOUNCE-TRAP DETECTION & RUN-UP ESCAPE
    // ------------------------------------------------------------------
    if (
      v.x > this.stallAnchorX + 4.8 ||
      (anyGrounded && v.vx > 6.5 && curSlope >= -0.15 && v.x > this.stallAnchorX + 2.2) ||
      (anyGrounded && v.vx > 2.8 && v.x > this.stallAnchorX + 0.5)
    ) {
      this.stallAnchorX = Math.max(this.stallAnchorX, v.x);
      this.stallTimer = Math.max(0, this.stallTimer - dt * 4.5);
      this.noProgressTimer = 0;
    } else if (anyGrounded && v.vx > 1.8 && v.x > this.stallAnchorX - 3.0) {
      this.stallTimer = Math.max(0, this.stallTimer - dt * 2.0);
      this.noProgressTimer = Math.max(0, this.noProgressTimer - dt * 0.5);
    } else if (
      this.reverseEscapeTimer <= 0 &&
      this.fuelGrabTargetX === null &&
      !(v.vx > 3.5 && v.x < this.stallAnchorX - 1.0)
    ) {
      if (this.chargeBoostTimer > 0) {
        // Only count stall during active boost if pinned immobile on a steep wall after initial acceleration
        if (
          this.chargeBoostTimer < 6.5 &&
          anyGrounded &&
          Math.abs(v.vx) < 0.65 &&
          curSlope > 0.35 &&
          v.x < this.stallAnchorX + 1.0
        ) {
          this.stallTimer += dt * 1.4;
        }
      } else {
        // Track sustained lack of forward progress (and catch Moon/desert airborne pogo-bounce loops quickly!)
        const pogoBounceLoop = !anyGrounded && (Math.abs(v.vx) < 4.5 || v.vx < 0.5);
        const steadySlowClimb = anyGrounded && v.vx >= 0.35 && curSlope > 0.20;
        this.noProgressTimer += pogoBounceLoop ? dt * 1.9 : steadySlowClimb ? dt * 0.20 : dt;

        if (
          (anyGrounded &&
            ((v.vx < 0.28 && curSlope > 0.16) || Math.abs(v.vx) < 0.30)) ||
          (!anyGrounded &&
            ((p.isLowGravity && Math.abs(v.vx) < 2.2 && curSlope > 0.0) ||
              (!p.isLowGravity && Math.abs(v.vx) < 2.2 && Math.abs(v.vy) < 4.8 && this.noProgressTimer > 1.1)))
        ) {
          this.stallTimer += dt;
        } else if (v.vx > 4.5) {
          this.stallTimer = Math.max(0, this.stallTimer - dt * 0.8);
        }
      }
    }

    if (this.reverseEscapeTimer > 0) {
      // Slow timer decay while stuck airborne-bouncing so reverse escape never times out in midair
      const timerDecay = !anyGrounded && Math.abs(v.vx) < 4.5 ? dt * 0.25 : dt;
      this.reverseEscapeTimer = Math.max(0, this.reverseEscapeTimer - timerDecay);

      if (this.reverseEscapeTimer <= 0) {
        this.reverseEscapeTimer = 0;
        this.noProgressTimer = 0;
        this.lastLaunchX = v.x;
        this.chargeBoostTimer = Math.max(
          this.chargeBoostTimer,
          Math.min(12.0, 7.5 + this.repeatStallCount * 1.5)
        );
        if (anyGrounded) return {gas: true, brake: false};
      } else if (anyGrounded) {
        if (pitchAboveGround > 0.48 || wrappedTheta > Math.max(1.02, curGroundAngle + 0.50)) {
          return this.chooseGroundTorqueInput(sim, p, true);
        }
        if (
          wrappedTheta < -0.68 ||
          (!groundedRear && groundedFront && (pitchAboveGround < -0.35 || omega < -0.75))
        ) {
          if (p.isRwd && !groundedRear) {
            return {gas: false, brake: false};
          }
          return this.chooseGroundTorqueInput(sim, p, false);
        }

        if (v.x < this.reverseProgressX - 0.8) {
          this.reverseProgressX = v.x;
          this.reverseStallTimer = 0;
        } else if (v.vx > -1.35) {
          this.reverseStallTimer += dt;
        } else {
          this.reverseStallTimer = Math.max(0, this.reverseStallTimer - dt * 1.5);
        }

        const reachedTarget = v.x <= this.reverseTargetX;
        const canEarlyOppositeLaunch =
          this.repeatStallCount <= 1 ||
          v.x <= this.reverseTargetX + 8.0 ||
          (this.lastLaunchX > 0 && v.x < this.lastLaunchX - 6.0);
        const climbedOppositeBank =
          canEarlyOppositeLaunch &&
          v.x < this.reverseValleyX - 3.0 &&
          curSlope < -0.28 &&
          v.vx > -0.30 &&
          this.reverseEscapeTimer < 15.5;
        const stalledReverseOnBump =
          (this.reverseEscapeTimer < 13.0 &&
            v.x < this.reverseValleyX - 2.0 &&
            curSlope < -0.02 &&
            v.vx > -0.25 &&
            v.vx < 0.95) ||
          (this.reverseStallTimer > 1.9 && v.x < this.reverseValleyX + 2.5 && curSlope < 0.08);

        // If we reached reverseTargetX but still carry fast backward velocity on level/downhill, brake cleanly before boost
        if (reachedTarget && v.vx < -2.2 && curSlope >= -0.25) {
          return {gas: true, brake: false};
        }

        if (reachedTarget || climbedOppositeBank || stalledReverseOnBump) {
          this.reverseEscapeTimer = 0;
          this.reverseStallTimer = 0;
          this.noProgressTimer = 0;
          this.lastLaunchX = v.x;
          this.chargeBoostTimer = Math.min(12.0, 7.5 + this.repeatStallCount * 1.5);
          return {gas: true, brake: false};
        }

        // Decelerate smoothly as we reach the target launch spot so we never slide backward down the far side
        const distLeft = v.x - this.reverseTargetX;
        if (distLeft < 4.5 && v.vx < -2.6 && curSlope >= -0.22) {
          return {gas: true, brake: false};
        }

        // Never hit forward gas while reversing uphill on an opposite slope — keep all momentum!
        const revUphillCoast = p.isLowGravity ? -9.0 : -11.5;
        if (curSlope < -0.22) {
          if (v.vx < revUphillCoast) return {gas: false, brake: false};
          return {gas: false, brake: true};
        }
        // Build strong reverse momentum downhill without launching stiff sports cars airborne backward!
        const maxRevSpeed =
          curSlope > 0.12
            ? p.isLowGravity
              ? -8.2
              : p.isSports
                ? -7.8
                : -11.0
            : p.isLowGravity
              ? -7.0
              : p.isSports
                ? -6.0
                : -8.6;
        if (v.vx < maxRevSpeed - 0.8) return {gas: true, brake: false};
        if (v.vx < maxRevSpeed) return {gas: false, brake: false};
        return {gas: false, brake: true};
      } else {
        // Pre-engage reverse gear just before touchdown when pogo-bouncing during reverse escape
        const revAir = this.predictAirTrajectory(sim, p);
        if (
          revAir.tLand < 0.095 &&
          Math.abs(normalizeAngle(v.theta - revAir.baseTargetAngle)) < 0.34 &&
          Math.abs(omega) < 2.2
        ) {
          return {gas: false, brake: true};
        }
      }
      // Otherwise fall through to Section 1 Precision Air Landing Controller (with stunts disabled)!
    }

    // ------------------------------------------------------------------
    // 1. AIRBORNE STUNT MULTI-FLIP PLANNER & ZERO-CRASH LANDING COMPARATOR
    // ------------------------------------------------------------------
    if (!anyGrounded) {
      const air = this.predictAirTrajectory(sim, p);
      const tLand = air.tLand;
      const baseTarget = air.baseTargetAngle;

      const relToBase = normalizeAngle(v.theta - baseTarget);
      const nearestUprightTheta = v.theta - relToBase;

      const planStunts = (): {dir: -1 | 0 | 1; goalTheta: number} => {
        const minFlipVx = p.isLowGravity ? 9.8 : 8.2;
        const safetyMargin = p.isLowGravity || p.isHeavyTruck ? 0.12 : 0.04;
        const minFlipFuel = p.isLowGravity ? 46 : 30;
        if (
          this.reverseEscapeTimer > 0 ||
          tLand < p.minFlipTime + safetyMargin ||
          air.maxClearance < p.headClearNeeded * 1.05 ||
          v.fuel < minFlipFuel ||
          v.vx < minFlipVx ||
          this.chargeBoostTimer > 0 ||
          this.stallTimer > 0.25
        ) {
          return {dir: 0, goalTheta: nearestUprightTheta};
        }

        const dirs: Array<-1 | 1> =
          omega < -1.8 || relToBase < -0.5 ? [-1, 1] : [1, -1];
        let bestDir: -1 | 0 | 1 = 0;
        let bestCount = 0;
        let bestGoal = nearestUprightTheta;

        for (const dir of dirs) {
          for (let count = 4; count >= 1; count--) {
            const firstUprightInDir =
              dir === 1
                ? relToBase >= -0.25
                  ? nearestUprightTheta + Math.PI * 2
                  : nearestUprightTheta
                : relToBase <= 0.25
                  ? nearestUprightTheta - Math.PI * 2
                  : nearestUprightTheta;
            const candidateGoal = firstUprightInDir + dir * (count - 1) * Math.PI * 2;
            const {totalTime, reached} = this.simulateBangBangFlipTime(
              v.theta,
              omega,
              candidateGoal,
              dir,
              p.airAlpha,
              p.airDampingRate
            );
            const marginNeeded = p.flipTimeBuffer + (count - 1) * 0.08;
            if (reached && totalTime + marginNeeded <= tLand) {
              if (count > bestCount) {
                bestCount = count;
                bestDir = dir;
                bestGoal = candidateGoal;
              }
              break;
            }
          }
        }
        return {dir: bestDir, goalTheta: bestGoal};
      };

      if (this.committedFlipDir === 0) {
        // CRITICAL SAFETY COMPARATOR:
        // If spinning fast or deep in rotation, NEVER brake into an inverted landing when
        // spinning forward to the next upright angle lands cleaner!
        const spinDir = (omega >= 0 ? 1 : -1) as -1 | 1;
        const counterDir = (spinDir === 1 ? -1 : 1) as -1 | 1;
        const stopState = this.computeStopState(
          v.theta,
          omega,
          counterDir,
          p.airAlpha,
          p.airDampingRate
        );
        const overshootPastBase = (stopState.stopTheta - nearestUprightTheta) * spinDir;

        let engagedEmergencyFinish = false;
        if (Math.abs(omega) > 2.2 || Math.abs(relToBase) > 1.25) {
          const finishDir = (
            Math.abs(omega) > 2.5 ? spinDir : relToBase >= 0 ? 1 : -1
          ) as -1 | 1;
          const finishGoal = nearestUprightTheta + finishDir * Math.PI * 2;
          const finishCheck = this.simulateBangBangFlipTime(
            v.theta,
            omega,
            finishGoal,
            finishDir,
            p.airAlpha,
            p.airDampingRate
          );

          const landThetaBrake = this.predictAngleAtTime(
            v.theta,
            omega,
            counterDir,
            tLand,
            p.airAlpha,
            p.airDampingRate
          );
          const landThetaSpin = this.predictAngleAtTime(
            v.theta,
            omega,
            finishDir,
            tLand,
            p.airAlpha,
            p.airDampingRate
          );
          const cosBrake = Math.cos(normalizeAngle(landThetaBrake - baseTarget));
          const cosSpin = Math.cos(normalizeAngle(landThetaSpin - baseTarget));

          const brakeIsInverted = cosBrake < 0.45 && overshootPastBase > 1.55;
          const spinLandsSafer =
            cosSpin > 0.65 &&
            cosSpin > cosBrake + 0.20 &&
            air.minClearance > p.headClearNeeded * 0.90 &&
            ((tLand > 0.44 && air.maxClearance >= p.headClearNeeded * 0.95) ||
              (cosBrake < 0.25 && cosSpin > cosBrake + 0.38 && tLand > 0.36));
          const brakeFatalRoofSave =
            omega > 3.4 &&
            relToBase > 1.28 &&
            cosBrake < -0.15 &&
            cosSpin > Math.max(0.05, cosBrake + 0.35);
          const exactFinishFits =
            finishCheck.reached &&
            finishCheck.totalTime <= tLand - 0.12 &&
            tLand > 0.38 &&
            air.minClearance > p.headClearNeeded * 0.90 &&
            (Math.abs(relToBase) > 2.15 || overshootPastBase > 1.70);

          if (exactFinishFits || (brakeIsInverted && spinLandsSafer) || brakeFatalRoofSave) {
            this.committedFlipDir = finishDir;
            this.flipGoalTheta = finishGoal;
            this.flipGoalSlopeBase = baseTarget;
            engagedEmergencyFinish = true;
          }
        }

        if (!engagedEmergencyFinish) {
          const plan = planStunts();
          if (plan.dir !== 0) {
            this.committedFlipDir = plan.dir;
            this.flipGoalTheta = plan.goalTheta;
            this.flipGoalSlopeBase = baseTarget;
          }
        }
      } else {
        const slopeShift = normalizeAngle(baseTarget - this.flipGoalSlopeBase);
        this.flipGoalTheta += slopeShift;
        this.flipGoalSlopeBase = baseTarget;

        const dir = this.committedFlipDir as -1 | 1;
        const remToGoal = (this.flipGoalTheta - v.theta) * dir;

        if (remToGoal <= 0.24) {
          const extraGoal = this.flipGoalTheta + dir * Math.PI * 2;
          const extraCheck = this.simulateBangBangFlipTime(
            v.theta,
            omega,
            extraGoal,
            dir,
            p.airAlpha,
            p.airDampingRate
          );
          if (
            extraCheck.reached &&
            extraCheck.totalTime + p.flipTimeBuffer + 0.10 <= tLand &&
            air.minClearance > p.headClearNeeded * 0.90 &&
            v.fuel >= 22
          ) {
            this.flipGoalTheta = extraGoal;
          } else {
            this.committedFlipDir = 0;
          }
        } else {
          const finishSim = this.simulateBangBangFlipTime(
            v.theta,
            omega,
            this.flipGoalTheta,
            dir,
            p.airAlpha,
            p.airDampingRate
          );
          if (!finishSim.reached || finishSim.totalTime > tLand + 0.04) {
            const oneLessGoal = this.flipGoalTheta - dir * Math.PI * 2;
            if ((oneLessGoal - v.theta) * dir > -0.35) {
              this.flipGoalTheta = oneLessGoal;
            } else if (
              Math.cos(wrappedTheta) > 0.45 &&
              relToBase * dir < 1.05 &&
              omega * dir < 1.8
            ) {
              const abortDir = (nearestUprightTheta >= v.theta ? 1 : -1) as -1 | 1;
              const abortSim = this.simulateBangBangFlipTime(
                v.theta,
                omega,
                nearestUprightTheta,
                abortDir,
                p.airAlpha,
                p.airDampingRate
              );
              if (abortSim.reached && abortSim.totalTime < finishSim.totalTime) {
                this.committedFlipDir = 0;
              }
            }
          }
        }
      }

      // Execute Flip OR Precision Landing
      if (this.committedFlipDir !== 0) {
        const dir = this.committedFlipDir as -1 | 1;
        const remToGoal = (this.flipGoalTheta - v.theta) * dir;
        const counterDir = (dir === 1 ? -1 : 1) as -1 | 1;
        const {stopTheta} = this.computeStopState(
          v.theta,
          omega,
          counterDir,
          p.airAlpha,
          p.airDampingRate
        );
        const stopAdvance = (stopTheta - v.theta) * dir;

        if (remToGoal > 0.44) {
          if (stopAdvance >= remToGoal - 0.10 && omega * dir > 0.9) {
            return dir === 1 ? {gas: false, brake: true} : {gas: true, brake: false};
          }
          return dir === 1 ? {gas: true, brake: false} : {gas: false, brake: true};
        }
      }

      // SMART PRECISION LANDING CONTROLLER
      const brakeStop = this.computeStopState(v.theta, omega, -1, p.airAlpha, p.airDampingRate);
      const gasStop = this.computeStopState(v.theta, omega, 1, p.airAlpha, p.airDampingRate);

      const angleErr = nearestUprightTheta - v.theta;
      const upperSafe = Math.min(0.88, baseTarget + 0.36);
      const lowerSafe = Math.max(-0.98, baseTarget - 0.36);

      if (
        relToBase > upperSafe - baseTarget ||
        (brakeStop.stopTheta - nearestUprightTheta > upperSafe - baseTarget && omega > 0.35)
      ) {
        return {gas: false, brake: true};
      }
      if (
        relToBase < lowerSafe - baseTarget ||
        (gasStop.stopTheta - nearestUprightTheta < lowerSafe - baseTarget && omega < -0.35)
      ) {
        return {gas: true, brake: false};
      }

      // Pre-engage throttle right before touchdown when stuck in a low-speed pogo bounce OR shallow gentle hop
      const pogoTouchdownGas =
        tLand < 0.075 &&
        Math.abs(v.vx) < 6.0 &&
        Math.abs(angleErr) < 0.24 &&
        Math.abs(omega) < 1.8 &&
        angleErr > -0.10;
      const shallowHopGas =
        tLand < 0.065 &&
        v.vy > -3.5 &&
        baseTarget > -0.18 &&
        Math.abs(angleErr) < 0.14 &&
        Math.abs(omega) < 0.85 &&
        angleErr > -0.05 &&
        v.vx > 4.0;
      if (pogoTouchdownGas || shallowHopGas) {
        return {gas: true, brake: false};
      }

      const leadTime = clamp(tLand * 0.45, 0.09, 0.32);
      const desiredOmega = clamp(angleErr / leadTime, -5.0, 5.0);
      const omegaErr = desiredOmega - omega;
      const projAngle = omega >= 0 ? brakeStop.stopTheta : gasStop.stopTheta;
      const projErr = nearestUprightTheta - projAngle;

      // Save fuel (0.16x burn) in long aligned midair glides when no flip is planned!
      if (
        this.committedFlipDir === 0 &&
        tLand > 0.18 &&
        Math.abs(angleErr) < 0.16 &&
        Math.abs(omega) < 0.65 &&
        v.fuel < (p.isLowGravity ? 82 : 60)
      ) {
        return {gas: false, brake: false};
      }

      const nearGroundWeight = tLand < 0.22 ? 1.18 : 0.78;
      const controlScore = omegaErr * nearGroundWeight + projErr * 2.55;

      if (controlScore > 0.13) return {gas: true, brake: false};
      if (controlScore < -0.13) return {gas: false, brake: true};
      return {gas: false, brake: false};
    }

    // ------------------------------------------------------------------
    // 2. HORIZON TERRAIN, DROP-DEPTH & FUEL TRAJECTORY SCAN (GROUNDED)
    // ------------------------------------------------------------------
    const speed = Math.max(8, Math.abs(v.vx));
    const lookDist = clamp(speed * 1.55 + 14, 24, 56);
    const curHeight = terrain.getHeight(v.x);

    let maxSlopeAhead = curSlope;
    let nearMaxSlope = curSlope;
    let minSlopeAhead = curSlope;
    let maxDropDepth = 0;
    let peakHeightAhead = curHeight;
    let postPeakMinHeight = curHeight;
    let maxCrestCurv = 0;
    let maxValleyImpact = 0;
    let roughnessSum = 0;
    let prevSlope = curSlope;
    let sharpCrestX = -1;
    let firstDropDist = Infinity;
    let steepClimbDist = Infinity;

    const sampleStep = 1.6;
    let sampleCount = 0;
    const slopeHist: number[] = [curSlope];

    for (let dx = sampleStep; dx <= lookDist; dx += sampleStep) {
      const sx = v.x + dx;
      const s = terrain.getSlope(sx);
      const h = terrain.getHeight(sx);
      slopeHist.push(s);

      if (s > maxSlopeAhead) maxSlopeAhead = s;
      if (firstDropDist === Infinity && dx <= 22 && s > nearMaxSlope) {
        nearMaxSlope = s;
      }
      if (s < minSlopeAhead) minSlopeAhead = s;
      if (dx <= 28 && curHeight - h > maxDropDepth) {
        maxDropDepth = curHeight - h;
      }
      if (dx <= 24 && h > peakHeightAhead) {
        peakHeightAhead = h;
      }
      if (firstDropDist < Infinity && dx <= firstDropDist + 22 && h < postPeakMinHeight) {
        postPeakMinHeight = h;
      }
      if (s > 0.45 && steepClimbDist === Infinity) steepClimbDist = dx;

      const dSlope = prevSlope - s;
      roughnessSum += Math.abs(dSlope);
      sampleCount++;

      const prev3 = slopeHist[Math.max(0, slopeHist.length - 4)];
      const crestArc = prev3 - s;
      const effCrest = Math.max(dSlope * 1.45, crestArc);

      if ((effCrest > 0.32 || s < -0.48) && firstDropDist === Infinity) {
        firstDropDist = dx;
        postPeakMinHeight = h;
      }
      if (effCrest > maxCrestCurv && dx <= 30) {
        maxCrestCurv = effCrest;
        sharpCrestX = sx;
      }

      const valleyTurn = s - prev3;
      if (valleyTurn > maxValleyImpact && dx <= 34 && prev3 < -0.22) {
        maxValleyImpact = valleyTurn;
      }

      prevSlope = s;
    }
    const avgRoughness = sampleCount > 0 ? roughnessSum / sampleCount : 0;
    const peakDropRelief = firstDropDist <= 30 ? Math.max(0, peakHeightAhead - postPeakMinHeight) : 0;

    // Ballistic Fuel-Canister Intercept (never jump over canisters on fast sports cars or low-gravity!)
    let fuelCapSpeed = Infinity;
    const fuelPriorityThresh = p.isLowGravity || p.isSports ? 96 : 90;
    const fuelScanRange = p.isLowGravity || p.isSports ? 92 : 82;
    const mustGrabFuel = v.fuel < (p.isLowGravity ? 78 : 66);
    const blockFuelSlowForWall =
      !mustGrabFuel &&
      v.fuel > 85 &&
      ((maxSlopeAhead > 0.65 && steepClimbDist < firstDropDist + 5) || curSlope > 0.34);
    if (v.fuel < fuelPriorityThresh && (this.chargeBoostTimer <= 0 || mustGrabFuel) && !blockFuelSlowForWall) {
      const items = terrain.getItemsInRange(v.x - 1, v.x + fuelScanRange);
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        if (it.kind === 'fuel' && !it.collected) {
          const distToFuel = it.x - v.x;
          if (distToFuel > 0.5 && distToFuel < fuelScanRange) {
            if (!mustGrabFuel && v.fuel > 85 && maxSlopeAhead > 0.70 && steepClimbDist < distToFuel - 4) {
              break;
            }
            const maxClearAboveCan = p.isLowGravity
              ? v.fuel < 82
                ? 0.68
                : 0.88
              : v.fuel < 74
                ? 0.84
                : 1.05;
            const probeSpeeds =
              distToFuel <= 44 && v.fuel < (p.isLowGravity ? 82 : 74)
                ? p.isLowGravity
                  ? [p.effMaxSpeed * 0.85, 13.8, 10.6, 8.2, 6.2, 4.8]
                  : [p.effMaxSpeed, 18.0, 14.0, 11.2, 8.5, 6.8]
                : p.isLowGravity
                  ? [p.effMaxSpeed * 0.88, 15.2, 12.6, 10.0, 7.8, 6.0]
                  : [p.effMaxSpeed, 21.0, 17.5, 14.5, 11.2, 8.8];
            let safeSpeed = probeSpeeds[probeSpeeds.length - 1];
            for (let sIdx = 0; sIdx < probeSpeeds.length; sIdx++) {
              const cand = probeSpeeds[sIdx];
              if (!this.willJumpOverFuel(sim, p, cand, it.x, it.y, maxClearAboveCan)) {
                safeSpeed = cand;
                break;
              }
            }
            if (safeSpeed < p.effMaxSpeed * 0.96) {
              fuelCapSpeed = Math.min(fuelCapSpeed, safeSpeed);
            }
          }
          break;
        }
      }
    }

    // ------------------------------------------------------------------
    // 3. PHYSICS-EXACT GROUND UPRIGHTING & WHEELIE / ENDO PROTECTION
    // ------------------------------------------------------------------
    const bothGrounded = groundedRear && groundedFront;

    // Slope-relative uprighting before CG passes behind rear wheel (never let wTh pass ~1.12 rad on climbs!)
    const climbPitchGrace = curSlope > 0.30 || maxSlopeAhead > 0.72 ? 0.68 : 0.56;
    if (
      !bothGrounded &&
      (wrappedTheta > Math.max(1.04, curGroundAngle + 0.52) ||
        pitchAboveGround > climbPitchGrace ||
        (pitchAboveGround > 0.42 && omega > 1.15) ||
        (pitchAboveGround > 0.24 && omega > 2.9))
    ) {
      // Explosive concave-bowl rebound: if braking stops upside down on roof, commit to finishing the backflip!
      if (!groundedFront && omega > 5.0 && pitchAboveGround > 0.35) {
        const stopChk = this.computeStopState(v.theta, omega, -1, p.airAlpha, p.airDampingRate);
        if (Math.cos(normalizeAngle(stopChk.stopTheta - curGroundAngle)) < -0.10) {
          return {gas: true, brake: false};
        }
      }
      return this.chooseGroundTorqueInput(sim, p, true);
    }

    // Prevent nose-dive endo BEFORE reverse/forward drive checks
    if (wrappedTheta < -0.70 || (pitchAboveGround < -0.45 && omega < -0.65)) {
      if (
        !groundedRear &&
        groundedFront &&
        wrappedTheta < -1.10 &&
        v.vx > 13.5 &&
        curSlope > 0.02 &&
        curSlope < 0.48
      ) {
        return {gas: false, brake: true};
      }
      if (p.isRwd && !groundedRear && groundedFront && wrappedTheta < -0.95) {
        return {gas: false, brake: false};
      }
      return this.chooseGroundTorqueInput(sim, p, false);
    }

    // Instant backward-roll recovery when upright on slope
    if (v.vx < -0.25 && pitchAboveGround <= 0.60 && wrappedTheta <= Math.max(1.10, curGroundAngle + 0.56)) {
      return {gas: true, brake: false};
    }

    // Controlled RWD / wheelie modulation during fast acceleration
    if (!groundedFront && groundedRear && v.vx > 1.5) {
      const climbAllowance =
        curSlope > 0.26 && !p.isLowGravity
          ? 0.36
          : this.chargeBoostTimer > 0 && curSlope > 0.12
            ? 0.28
            : curSlope > 0.16 && v.vx < 16.0
              ? 0.18
              : 0;
      const softCap = p.wheeliePitchLimit + climbAllowance;
      const projPitch = pitchAboveGround + Math.max(0, omega) * (p.isBike ? 0.11 : 0.10);
      if (wrappedTheta > Math.min(1.52, curGroundAngle + 0.72) || pitchAboveGround > softCap || projPitch > softCap + 0.08) {
        if (omega > 3.6 && v.vx > 2.8) {
          return this.chooseGroundTorqueInput(sim, p, true);
        }
        return {gas: false, brake: false};
      }
    }

    // ------------------------------------------------------------------
    // 4. VALLEY-CROSSING LAUNCH-CREST STALL RECOVERY
    // ------------------------------------------------------------------
    if (this.stallTimer > 1.10 || this.noProgressTimer > 6.2) {
      if (v.x <= this.stallZoneMaxX + 5.0) {
        this.repeatStallCount++;
      } else {
        this.repeatStallCount = 0;
        this.lastLaunchX = -999;
      }
      this.stallZoneMaxX = Math.max(this.stallZoneMaxX, v.x);
      this.stallAnchorX = v.x;
      this.reverseStartX = v.x;
      this.noProgressTimer = 0;

      if (curSlope <= 0.16 && Math.abs(v.vx) < 0.5 && this.stallTimer > 1.15) {
        // Stalled on mild/flat terrain: short hop back
        this.reverseValleyX = Math.max(0, v.x - 6);
        this.reverseTargetX = Math.max(0, v.x - (14 + this.repeatStallCount * 8));
      } else {
        // Step 1: Locate the valley floor below the stalled climb so we never stop mid-uphill!
        let valleyX = Math.max(0, v.x - 18);
        let valleyH = Infinity;
        const valleyScanLimit = Math.max(0, v.x - 75);
        for (let sx = v.x - 2; sx >= valleyScanLimit; sx -= 2.0) {
          const sh = terrain.getHeight(sx);
          if (sh < valleyH) {
            valleyH = sh;
            valleyX = sx;
          }
          if (sx < v.x - 8 && sh > valleyH + 1.8 && terrain.getSlope(sx) < -0.05) {
            break;
          }
        }
        this.reverseValleyX = valleyX;

        // Step 2: Pick launch point behind the valley floor (anchored within 58m of valleyX so retries never chase 155m back!).
        const maxBack = Math.max(0, valleyX - Math.min(58, 28 + this.repeatStallCount * 10));
        const scanStart = Math.max(
          maxBack + 4,
          this.repeatStallCount >= 2 && this.lastLaunchX > maxBack + 6 && this.lastLaunchX < valleyX + 2
            ? this.lastLaunchX - 6
            : Math.max(0, valleyX - 4)
        );
        const minBack = Math.max(maxBack, scanStart - 6);

        let bestLaunchX = minBack;
        let bestLaunchH = -Infinity;
        for (let sx = scanStart; sx >= maxBack; sx -= 2.0) {
          const sh = terrain.getHeight(sx);
          const sSlp = terrain.getSlope(sx);
          if (sh > bestLaunchH) {
            bestLaunchH = sh;
            bestLaunchX = sx;
          }
          if (
            this.repeatStallCount <= 1 &&
            sx <= scanStart - 8 &&
            bestLaunchH > valleyH + 1.5 &&
            sh < bestLaunchH - 0.8 &&
            sSlp > 0.10
          ) {
            break;
          }
        }
        // Step just behind the launch crest peak so we carry strong forward run-up speed over it!
        if (bestLaunchH > valleyH + 1.2) {
          bestLaunchX = Math.max(maxBack, bestLaunchX - (this.repeatStallCount === 0 ? 3 : 5));
        }
        // Never leave reverseTargetX parked on a steep uphill slope (>0.22) where launch cannot accelerate!
        while (bestLaunchX > maxBack + 2 && terrain.getSlope(bestLaunchX) > 0.22) {
          bestLaunchX -= 2.0;
        }
        if (bestLaunchX > v.x - 14) {
          bestLaunchX = Math.max(0, v.x - 22);
        }
        this.reverseTargetX = bestLaunchX;
      }

      this.chargeBoostTimer = 0;
      const distToRev = Math.max(12, v.x - this.reverseTargetX);
      this.reverseEscapeTimer = clamp(distToRev / 4.2 + 2.5, 4.5, 18.0);
      this.reverseProgressX = v.x;
      this.reverseStallTimer = 0;
      this.stallTimer = 0;
      if (pitchAboveGround > 0.48 || wrappedTheta > Math.max(0.95, curGroundAngle + 0.50)) {
        return this.chooseGroundTorqueInput(sim, p, true);
      }
      if (wrappedTheta < -0.68 || (!groundedRear && groundedFront && (pitchAboveGround < -0.35 || omega < -0.75))) {
        if (p.isRwd && !groundedRear) return {gas: false, brake: false};
        return this.chooseGroundTorqueInput(sim, p, false);
      }
      return {gas: false, brake: true};
    }

    // ------------------------------------------------------------------
    // 5. MAXIMUM-PERFORMANCE VEHICLE-SPECIFIC SPEED ENVELOPE
    // ------------------------------------------------------------------
    let targetSpeed = p.isLowGravity
      ? Math.min(p.effMaxSpeed * 0.78, 18.2 + (p.effMaxSpeed - 19) * 0.28)
      : p.effMaxSpeed * 1.02;

    if (p.isSports && !p.isLowGravity) {
      targetSpeed = Math.max(targetSpeed, p.effMaxSpeed * 1.02);
    } else if (p.isHeavyTruck && !p.isLowGravity) {
      targetSpeed = Math.max(targetSpeed, p.effMaxSpeed * 1.0);
    } else if (p.isBuggy && !p.isLowGravity) {
      targetSpeed = Math.max(targetSpeed, p.effMaxSpeed * 1.01);
    }

    if (avgRoughness > 0.28 && !p.isLowGravity) {
      const roughTrim = clamp((avgRoughness - 0.28) / 0.28, 0, 1);
      targetSpeed -= roughTrim * (p.isHeavyTruck ? 2.0 : 4.2);
    }
    if (p.effMaxSpeed > 28 && !p.isLowGravity && avgRoughness > 0.25 && curSlope < 0.16 && this.chargeBoostTimer <= 0) {
      targetSpeed = Math.min(targetSpeed, 26.5);
    }

    // Distinguish IMMEDIATE climbs vs far walls beyond an immediate cliff drop!
    const razorPeakDrop =
      firstDropDist <= 18.0 && maxDropDepth > 4.2 && minSlopeAhead < -0.52;
    const hugeWallAhead =
      !razorPeakDrop &&
      ((nearMaxSlope > 0.85 && firstDropDist > 14) ||
        (curSlope > 0.30 && maxSlopeAhead > 0.85));
    const crestImminent = firstDropDist <= 19.0 && !hugeWallAhead;
    const steepClimbAhead =
      !crestImminent &&
      ((steepClimbDist < firstDropDist && steepClimbDist <= 22 && curSlope > -0.22) ||
        (curSlope > 0.18 && nearMaxSlope > 0.44 && !razorPeakDrop) ||
        hugeWallAhead);

    if (this.chargeBoostTimer > 0 || hugeWallAhead || steepClimbAhead) {
      let boostTarget = p.effMaxSpeed * (p.isLowGravity ? 0.94 : 1.06);
      if (
        this.chargeBoostTimer > 0 &&
        p.effMaxSpeed > 26 &&
        !p.isLowGravity &&
        nearMaxSlope < 0.90 &&
        (maxValleyImpact > 0.35 || avgRoughness > 0.28)
      ) {
        boostTarget = Math.min(boostTarget, 24.5);
      }
      targetSpeed = Math.max(targetSpeed, boostTarget);
    }

    // Pre-valley crest control during run-up AND normal approach:
    // don't vault OVER the valley acceleration bowl straight into the middle of a vertical wall!
    const crossingCrestIntoWall =
      firstDropDist < steepClimbDist &&
      firstDropDist <= 18.0 &&
      steepClimbDist <= 34.0 &&
      curSlope < 0.28 &&
      maxSlopeAhead > 0.72 &&
      (maxDropDepth > 1.6 || maxCrestCurv > 0.28);

    if (
      this.chargeBoostTimer > 0 &&
      curSlope > -0.15 &&
      firstDropDist <= 14.0 &&
      (crossingCrestIntoWall ||
        (v.x < this.reverseValleyX - 3.5 && firstDropDist < steepClimbDist && maxSlopeAhead > 0.65))
    ) {
      let preValleyCrestCap: number;
      if (p.isLowGravity) {
        preValleyCrestCap =
          this.repeatStallCount === 1 ? 8.4 : this.repeatStallCount === 2 ? 10.6 : 9.2;
      } else if (p.isBike) {
        preValleyCrestCap =
          this.repeatStallCount === 0
            ? 10.6
            : this.repeatStallCount === 1
              ? 10.0
              : this.repeatStallCount === 2
                ? 12.8
                : this.repeatStallCount % 2 === 1
                  ? 14.4
                  : 10.2;
      } else {
        preValleyCrestCap =
          this.repeatStallCount === 0
            ? 13.8
            : this.repeatStallCount === 1
              ? 11.4
              : this.repeatStallCount === 2
                ? 14.4
                : this.repeatStallCount % 2 === 1
                  ? 15.8
                  : 11.6;
      }
      targetSpeed = Math.min(targetSpeed, preValleyCrestCap);
    } else if (crossingCrestIntoWall && v.vx > (p.isLowGravity ? 10.2 : p.isBike ? 11.8 : 15.6)) {
      targetSpeed = Math.min(
        targetSpeed,
        p.isLowGravity ? 9.5 : p.isBike ? 10.8 : 14.8
      );
    }

    // Steep ramp-to-sky launch cap: never blast 50°+ ramps at 25 m/s into a 25m vertical freefall!
    if (
      !p.isLowGravity &&
      p.effMaxSpeed > 25 &&
      (curSlope > 0.42 || nearMaxSlope > 0.75) &&
      minSlopeAhead < -0.22 &&
      peakDropRelief > 4.2 &&
      firstDropDist <= 22
    ) {
      targetSpeed = Math.min(targetSpeed, p.isSports ? 16.2 : 17.5);
    }

    // Gap-free Abyss / Deep Drop-Depth & Peak-Launch Guard (never disabled by distant hills beyond the drop!)
    const deepDropAhead =
      (maxDropDepth > (p.isHeavyTruck ? 3.8 : 4.4) || peakDropRelief > (p.isHeavyTruck ? 5.2 : 6.5)) &&
      minSlopeAhead < (p.isHeavyTruck ? -0.40 : -0.44) &&
      firstDropDist <= 26;
    const extremeCrestRisk = maxCrestCurv > 0.46 && maxValleyImpact > 0.38 && firstDropDist <= 22;
    const extremeCliff = minSlopeAhead < -0.56 && (sharpCrestX >= v.x - 2.0 || firstDropDist <= 18);
    const boostDownhillDanger =
      this.chargeBoostTimer > 0 && curSlope <= 0.12 && maxDropDepth > 4.6 && firstDropDist <= 18;

    // Also prevent launching wildly off a bump 4..12m ahead of a steep wall climb on lower-grip / RWD vehicles
    const bumpBeforeClimb =
      (p.isRwd || p.isLowGravity) &&
      curSlope > -0.10 &&
      curSlope < 0.32 &&
      maxSlopeAhead > 0.58 &&
      steepClimbDist > 4.5 &&
      steepClimbDist < 22.0 &&
      v.vx > (p.isLowGravity ? 10.2 : 12.2) &&
      (terrain.getSlope(v.x + 4.5) < -0.04 || terrain.getSlope(v.x + 7.5) < -0.06);

    if (bumpBeforeClimb) {
      targetSpeed = Math.min(targetSpeed, p.isLowGravity ? 9.5 : 11.4);
    }

    // Prevent launching off a small crest straight into the middle of a vertical mega-wall
    if (
      !p.isLowGravity &&
      maxCrestCurv > 0.56 &&
      maxSlopeAhead > 0.85 &&
      firstDropDist <= 14.0 &&
      steepClimbDist > firstDropDist &&
      v.vx > 14.6
    ) {
      targetSpeed = Math.min(targetSpeed, 14.0);
    }

    if (
      (this.chargeBoostTimer <= 0 || boostDownhillDanger) &&
      (!steepClimbAhead || peakDropRelief > (p.isHeavyTruck ? 5.2 : 6.8) || maxDropDepth > 4.8) &&
      (deepDropAhead || extremeCrestRisk || extremeCliff) &&
      !(p.isRwd && v.vx < 15.0 && maxDropDepth < 5.6)
    ) {
      const depthSeverity = clamp((Math.max(maxDropDepth, peakDropRelief * 0.78) - 3.8) / 8.0, 0, 1);
      const slopeSeverity = clamp(
        Math.max((maxCrestCurv - 0.44) / 0.62, (-minSlopeAhead - 0.44) / 0.62),
        0,
        1
      );
      const severity = Math.max(depthSeverity, slopeSeverity);
      const megaWallBeyondValley = maxSlopeAhead > 0.78 && !p.isLowGravity;
      const minDropFloor = p.isLowGravity ? 8.6 : p.isHeavyTruck ? 10.2 : megaWallBeyondValley ? 13.8 : 11.4;
      const truckTrim = p.isHeavyTruck && (peakDropRelief > 5.0 || maxDropDepth > 3.8) ? 0.78 : 1.0;
      const safeLandingPace = p.isLowGravity
        ? 11.8 - severity * 3.0
        : (14.0 + p.susCapacity * 0.24 * p.crestTolerance) * (1 - severity * 0.34) * truckTrim;
      targetSpeed = Math.min(targetSpeed, Math.max(minDropFloor, safeLandingPace));
    }

    // Never crawl on climbs
    if (v.vx < 15.0 && curSlope >= -0.05 && !p.isLowGravity) {
      targetSpeed = Math.max(targetSpeed, Math.min(p.effMaxSpeed, 20.0));
    }

    // Apply Fuel Trajectory Cap when a canister is ahead (mustGrabFuel overrides chargeBoostTimer!)
    if ((this.chargeBoostTimer <= 0 || mustGrabFuel) && !blockFuelSlowForWall) {
      targetSpeed = Math.min(targetSpeed, fuelCapSpeed);
    }

    // ------------------------------------------------------------------
    // 6. AGGRESSIVE THROTTLE, FUEL ECONOMY COASTING & MODULATION
    // ------------------------------------------------------------------
    const speedErr = targetSpeed - v.vx;

    // Smart Fuel-Saving Coast on downhills when tank needs conservation (uses 0.16x vs 1.0x fuel!)
    if (
      v.fuel < (p.isLowGravity ? 70 : 48) &&
      this.chargeBoostTimer <= 0 &&
      !hugeWallAhead &&
      !steepClimbAhead &&
      curSlope < -0.22 &&
      v.vx > (p.isLowGravity ? 9.0 : 13.0) &&
      pitchAboveGround > -0.20
    ) {
      return {gas: false, brake: false};
    }

    // Ground brake if overspeeding a cliff OR approaching a fuel canister that would be jumped over
    if (
      bothGrounded &&
      ((speedErr < -3.4 && v.vx > 9.5 && curSlope <= 0.14) ||
        (fuelCapSpeed < p.effMaxSpeed * 0.95 && speedErr < -2.2 && v.vx > 8.0 && curSlope <= 0.28))
    ) {
      return {gas: false, brake: true};
    }

    if (speedErr < -0.9) {
      return {gas: false, brake: false};
    }

    // Feather throttle slightly only if front wheels lift aggressively right before a downhill crest
    if (
      !steepClimbAhead &&
      !hugeWallAhead &&
      this.chargeBoostTimer <= 0 &&
      curSlope < 0.08 &&
      !groundedFront &&
      pitchAboveGround > (p.isBike ? 0.34 : 0.46) &&
      omega > 1.8 &&
      v.vx > 15.0
    ) {
      return {gas: false, brake: false};
    }

    // FULL THROTTLE!
    return {gas: true, brake: false};
  }
}
