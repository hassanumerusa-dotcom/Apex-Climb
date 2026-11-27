import {
  DEFAULT_VEHICLE_ID,
  INITIAL_NITRO_STOCK,
  MAX_NITRO_PER_GAME,
  NITRO_BOOST_COST,
  NITRO_DURATION_SEC,
  NITRO_RECHARGE_SEC,
  TRACK_ORDER,
  TRACKS,
  VEHICLE_ORDER,
  VEHICLES,
  getUpgradeCost,
} from '../src/game/data';
import {GameSimulation} from '../src/game/physics';
import {createDefaultSave, loadSaveData} from '../src/game/storage';
import {SpecialAbilityType, VehicleId} from '../src/game/types';
import {TerrainWorld, getDifficultyLevel, getDifficultyProgress, sampleTrackPreviewPoints} from '../src/game/terrain';

function assert(cond: boolean, msg: string) {
  if (!cond) {
    throw new Error(`TEST FAILED: ${msg}`);
  }
}

const save = createDefaultSave();
assert(
  save.unlockedTracks.includes('countryside') &&
    save.unlockedTracks.includes('desert') &&
    save.unlockedTracks.includes('extreme_hills'),
  'Countryside, Desert Dunes, and Extreme Hills must be unlocked by default'
);
assert(
  !('home' in TRACKS) && !TRACK_ORDER.includes('home' as never),
  'Home Panorama must be completely removed from tracks'
);
assert(!('botMode' in save), 'botMode property must be completely removed from SaveData');
assert(TRACK_ORDER.length === 11, `Expected 11 tracks total, got ${TRACK_ORDER.length}`);

// 0. Verify fleet of 24 vehicles (Summit King 6x6 added, redesigned Private Jet final at 1,000,000 coins)
assert(DEFAULT_VEHICLE_ID === 'ridge_hatch', 'Default vehicle must be ridge_hatch');
assert(
  save.selectedVehicle === 'ridge_hatch' &&
    save.unlockedVehicles.length === 1 &&
    save.unlockedVehicles[0] === 'ridge_hatch',
  'Default save must start exclusively with ridge_hatch unlocked'
);
assert(VEHICLE_ORDER.length === 24, `Expected 24 vehicles total, got ${VEHICLE_ORDER.length}`);

for (const removedId of ['jeep', 'gt_coupe', 'proto_lmp', 'tractor', 'tank'] as const) {
  assert(!(removedId in VEHICLES), `Removed vehicle ${removedId} must not remain in VEHICLES`);
}

const crawlerCfg = VEHICLES.summit_crawler;
assert(
  crawlerCfg && crawlerCfg.wheelCount === 3 && crawlerCfg.visualStyle === 'crawler',
  'Summit King 6x6 crawler must exist with 3 axles and crawler style'
);

const jetCfg = VEHICLES.private_jet;
assert(
  VEHICLE_ORDER[VEHICLE_ORDER.length - 1] === 'private_jet' &&
    jetCfg.unlockCost === 1_000_000 &&
    jetCfg.noNitro === true &&
    jetCfg.canFly === true &&
    !jetCfg.ability &&
    jetCfg.baseGrip < 1.65 &&
    jetCfg.baseGrip > VEHICLES[DEFAULT_VEHICLE_ID].baseGrip,
  'Private Jet must be final 1,000,000-coin aircraft with noNitro, canFly, zero special ability buttons, and balanced grip'
);

const loadedSave = loadSaveData();
assert(loadedSave.selectedVehicle === 'ridge_hatch', 'Fresh loadSaveData uses new default vehicle');

// 1. Test ALL 24 vehicles on Stage 1 (Countryside) and Stage 2 (Desert)
const stepPitchSafe = (sim: GameSimulation) => {
  const grounded = sim.v.rearGrounded || sim.v.frontGrounded;
  let wrapped = sim.v.theta % (Math.PI * 2);
  if (wrapped > Math.PI) wrapped -= Math.PI * 2;
  if (wrapped < -Math.PI) wrapped += Math.PI * 2;
  const gas = grounded ? wrapped < 0.45 : wrapped < -0.14;
  const brake = !grounded && wrapped > 0.14;
  sim.step(1 / 60, {gas, brake});
};

const stage1Distances: Record<string, number> = {};
for (const stageId of ['countryside', 'desert'] as const) {
  for (const vId of VEHICLE_ORDER) {
    const sim = new GameSimulation(VEHICLES[vId], TRACKS[stageId], save.upgrades[vId], 0);
    for (let i = 0; i < 60 * 10; i++) {
      stepPitchSafe(sim);
      assert(
        Number.isFinite(sim.v.x) && Number.isFinite(sim.v.y) && Number.isFinite(sim.v.vx),
        `NaN state on ${stageId}/${vId}`
      );
      if (sim.isGameOver) break;
    }
    if (stageId === 'countryside') {
      stage1Distances[vId] = sim.maxDistance;
    }
    assert(
      sim.maxDistance >= 30,
      `Vehicle ${vId} on ${stageId} failed to drive >= 30m (got ${sim.maxDistance}m)`
    );
  }
}
console.log(`All ${VEHICLE_ORDER.length} vehicles verified on Countryside & Desert (no NaNs, healthy drive distances).`);

// Verify top supercars outpace the default starter car
for (const fastId of ['hyper_wedge', 'hyper_sovereign'] as const) {
  assert(
    VEHICLES[fastId].baseTorque > VEHICLES[DEFAULT_VEHICLE_ID].baseTorque &&
      VEHICLES[fastId].maxWheelSpeed > VEHICLES[DEFAULT_VEHICLE_ID].maxWheelSpeed,
    `Fast vehicle ${fastId} must have higher torque & wheel speed than default starter`
  );
  assert(
    stage1Distances[fastId] > stage1Distances[DEFAULT_VEHICLE_ID],
    `Fast vehicle ${fastId} (${stage1Distances[fastId]}m) should outpace starter (${stage1Distances[DEFAULT_VEHICLE_ID]}m)`
  );
}

// 2. Test ALL 11 maps individually + Terrain Previews + Extreme Hills & Summit King 6x6
for (const tId of TRACK_ORDER) {
  const preview = sampleTrackPreviewPoints(TRACKS[tId], 44, 185);
  assert(
    preview.length === 44 && preview.every((pt) => Number.isFinite(pt)),
    `Track ${tId} preview curve generation failed`
  );

  const testVehicle = tId === 'extreme_hills' ? VEHICLES.summit_crawler : VEHICLES.hyper_wedge;
  const sim = new GameSimulation(
    testVehicle,
    TRACKS[tId],
    {engine: 3, suspension: 3, tires: 3, fuel: 3},
    0
  );
  for (let i = 0; i < 60 * 14; i++) {
    stepPitchSafe(sim);
    if (sim.isGameOver) break;
  }
  assert(sim.maxDistance >= 45, `Track ${tId} failed distance check (got ${sim.maxDistance}m)`);
}

{
  // Verify Extreme Hills has taller/longer peaks than Countryside, and Summit King 6x6 climbs further than starter
  const countryTerrain = new TerrainWorld(TRACKS.countryside);
  const extremeTerrain = new TerrainWorld(TRACKS.extreme_hills);
  const measureMaxRange = (t: TerrainWorld) => {
    let minH = Infinity;
    let maxH = -Infinity;
    for (let x = 30; x <= 600; x += 2) {
      const h = t.getHeight(x);
      minH = Math.min(minH, h);
      maxH = Math.max(maxH, h);
    }
    return maxH - minH;
  };
  const countrySpan = measureMaxRange(countryTerrain);
  const extremeSpan = measureMaxRange(extremeTerrain);
  assert(
    extremeSpan > countrySpan * 1.8,
    `Extreme Hills vertical span (${extremeSpan.toFixed(1)}m) must be dramatically taller than Countryside (${countrySpan.toFixed(1)}m)`
  );

  const starterHills = new GameSimulation(VEHICLES[DEFAULT_VEHICLE_ID], TRACKS.extreme_hills, {engine: 1, suspension: 1, tires: 1, fuel: 1}, 0);
  const crawlerHills = new GameSimulation(VEHICLES.summit_crawler, TRACKS.extreme_hills, {engine: 1, suspension: 1, tires: 1, fuel: 1}, 0);
  for (let i = 0; i < 60 * 16; i++) {
    starterHills.step(1 / 60, {gas: true, brake: false});
    crawlerHills.step(1 / 60, {gas: true, brake: false});
  }
  assert(
    crawlerHills.maxDistance > starterHills.maxDistance,
    `Summit King 6x6 (${crawlerHills.maxDistance}m) must climb Extreme Hills further than starter (${starterHills.maxDistance}m)`
  );
  console.log(`All ${TRACK_ORDER.length} maps + Extreme Hills (span=${extremeSpan.toFixed(1)}m) + Summit King 6x6 verified.`);
}

// 3. Test Nitro Boost: coin cost, boost speed/distance, conditional recharge, pickup, and 10-use limit
{
  const baseSim = new GameSimulation(
    VEHICLES[DEFAULT_VEHICLE_ID],
    TRACKS.countryside,
    save.upgrades[DEFAULT_VEHICLE_ID],
    0
  );
  const nitroSim = new GameSimulation(
    VEHICLES[DEFAULT_VEHICLE_ID],
    TRACKS.countryside,
    save.upgrades[DEFAULT_VEHICLE_ID],
    0
  );

  // Insufficient coins rejected
  const denied = nitroSim.triggerNitro(NITRO_BOOST_COST - 1);
  assert(!denied.activated && denied.reason === 'no_coins', 'Nitro must require $150 coins');

  // Activate #1 with bank coins
  const res1 = nitroSim.triggerNitro(1000);
  assert(res1.activated && res1.bankDeducted === NITRO_BOOST_COST, 'Nitro #1 should deduct $150');
  assert(nitroSim.nitroUsed === 1 && nitroSim.nitroStock === INITIAL_NITRO_STOCK - 1, 'Nitro #1 counters updated');

  // Double activation blocked while active
  const duringActive = nitroSim.triggerNitro(1000);
  assert(!duringActive.activated && duringActive.reason === 'active', 'Cannot stack Nitro while active');

  const driveSmart = (sim: GameSimulation) => {
    const grounded = sim.v.rearGrounded || sim.v.frontGrounded;
    let wrapped = sim.v.theta % (Math.PI * 2);
    if (wrapped > Math.PI) wrapped -= Math.PI * 2;
    if (wrapped < -Math.PI) wrapped += Math.PI * 2;
    const gas = grounded || wrapped < -0.15;
    const brake = !grounded && wrapped > 0.15;
    sim.step(1 / 60, {gas, brake});
  };

  // Step both sims across boost duration
  for (let i = 0; i < Math.ceil(NITRO_DURATION_SEC * 60) + 5; i++) {
    driveSmart(baseSim);
    driveSmart(nitroSim);
  }
  assert(!nitroSim.isGameOver, `nitroSim ended unexpectedly: ${nitroSim.gameOverSummary?.reason}`);
  assert(
    nitroSim.v.x > baseSim.v.x + 4,
    `Nitro must visibly boost speed & distance (nitro x=${nitroSim.v.x.toFixed(1)} vs base x=${baseSim.v.x.toFixed(1)})`
  );
  assert(nitroSim.nitroRechargeRemaining > 0, 'Nitro must enter recharge phase after active duration ends');

  // Verify blocked recharge when fuel === 0 (conditional recharge mechanic)
  const dryRecharge = nitroSim.nitroRechargeRemaining;
  nitroSim.v.fuel = 0;
  for (let i = 0; i < 45; i++) {
    nitroSim.step(1 / 60, {gas: false, brake: false});
  }
  assert(
    !nitroSim.canRechargeNitro() && Math.abs(nitroSim.nitroRechargeRemaining - dryRecharge) < 1e-6,
    'Nitro recharge must pause when game mechanics disallow it (fuel === 0)'
  );

  // Restore fuel and complete recharge
  nitroSim.v.fuel = 95;
  for (let i = 0; i < Math.ceil(NITRO_RECHARGE_SEC * 60) + 15; i++) {
    driveSmart(nitroSim);
  }
  assert(!nitroSim.isGameOver, `nitroSim crashed during recharge: ${nitroSim.gameOverSummary?.reason}`);
  assert(
    nitroSim.nitroRechargeRemaining === 0,
    `Nitro recharge must complete once fueled & in stock (remaining=${nitroSim.nitroRechargeRemaining})`
  );

  // Activate #2 -> verify nitroStock decrements
  const stockBefore2 = nitroSim.nitroStock;
  const res2 = nitroSim.triggerNitro(1000);
  assert(
    res2.activated && nitroSim.nitroStock === stockBefore2 - 1 && nitroSim.nitroUsed === 2,
    'Nitro #2 consumed 1 reserve canister'
  );
  nitroSim.nitroActiveTimer = 0;
  nitroSim.nitroRechargeRemaining = 0;
  nitroSim.nitroStock = 0;
  const noStockCheck = nitroSim.triggerNitro(1000);
  assert(!noStockCheck.activated && noStockCheck.reason === 'no_stock', 'Cannot fire Nitro with 0 stock');

  // Verify max 10 per run enforcement
  const capSim = new GameSimulation(VEHICLES.hyper_wedge, TRACKS.countryside, {engine: 3, suspension: 3, tires: 3, fuel: 3}, 0);
  let uses = 0;
  for (let cycle = 0; cycle < 12; cycle++) {
    if (capSim.nitroStock === 0 && capSim.nitroCollectedTotal < MAX_NITRO_PER_GAME) {
      capSim.nitroStock++;
      capSim.nitroCollectedTotal++;
    }
    capSim.v.fuel = 100;
    capSim.nitroActiveTimer = 0;
    capSim.nitroRechargeRemaining = 0;
    const r = capSim.triggerNitro(5000);
    if (r.activated) uses++;
  }
  assert(uses === MAX_NITRO_PER_GAME, `Expected exactly ${MAX_NITRO_PER_GAME} nitro uses max per run, got ${uses}`);
  assert(capSim.triggerNitro(5000).reason === 'max_used', '11th nitro trigger must be blocked with max_used');
  console.log('Nitro Boost (cost=$150, 10/game cap, speed boost, conditional recharge) tests passed.');
}

// 4. Test Redesigned Private Jet: NO Nitro, NO Legacy Abilities, Aircraft Cockpit Controls, & 1,000m in 3s
{
  const jetSim = new GameSimulation(jetCfg, TRACKS.countryside, {engine: 3, suspension: 3, tires: 3, fuel: 3}, 0);
  const hudStart = jetSim.getHudSnapshot(2000);
  assert(
    !hudStart.nitroEnabled && hudStart.canFly && !hudStart.hasAbility && hudStart.abilityType === null,
    'Redesigned Jet HUD must disable Nitro and special ability buttons'
  );

  const noNitro = jetSim.triggerNitro(999999);
  assert(!noNitro.activated && noNitro.reason === 'no_nitro', 'Private Jet must NOT have Nitro Boost');
  assert(!jetSim.triggerAbility(), 'Private Jet must NOT have special ability triggers');

  // Ground taxi stability check: wheels stay connected & level
  let groundedFrames = 0;
  for (let i = 0; i < 180; i++) {
    jetSim.step(1 / 60, {gas: true, brake: false});
    if (jetSim.v.rearGrounded && jetSim.v.frontGrounded) groundedFrames++;
    assert(!jetSim.isGameOver, 'Private Jet crashed while taxiing on flat/gentle hills');
  }
  assert(groundedFrames >= 120, `Private Jet ground wheel contact ratio too low (${groundedFrames}/180)`);

  // Takeoff & Climb & Retracted Gear
  assert(jetSim.toggleFlight(), 'Private Jet takeoff must succeed');
  assert(jetSim.isFlying, 'Private Jet should be airborne after toggleFlight()');
  const yBeforeClimb = jetSim.v.y;
  for (let i = 0; i < 90; i++) {
    jetSim.step(1 / 60, {gas: true, brake: false, ascend: true, descend: false});
    assert(Number.isFinite(jetSim.v.x) && Number.isFinite(jetSim.v.y), 'NaN during jet climb');
  }
  assert(jetSim.v.y > yBeforeClimb + 5, `Private Jet must climb smoothly (dy=${(jetSim.v.y - yBeforeClimb).toFixed(2)})`);
  assert(jetSim.gearDeploy < 0.2, 'Landing gear must retract smoothly in flight');

  // Speed benchmark: 1,000m in 3.0 seconds at max speed / full throttle!
  const xStartSprint = jetSim.v.x;
  for (let i = 0; i < 180; i++) {
    jetSim.step(1 / 60, {gas: true, brake: false, ascend: false, descend: false});
  }
  const distIn3Sec = jetSim.v.x - xStartSprint;
  assert(
    distIn3Sec >= 1000,
    `Private Jet 3-second supersonic sprint must cover >= 1000m (covered ${distIn3Sec.toFixed(1)}m)`
  );

  // Turn heading smoothly via cockpit turn control
  assert(jetSim.turnJet(), 'Cockpit turnJet() must switch heading');
  for (let i = 0; i < 60; i++) {
    jetSim.step(1 / 60, {gas: false, brake: false, ascend: false, descend: false, throttleTarget: 0.75});
  }
  assert(jetSim.jetFacing === -1 && jetSim.v.vx < 0, 'Private Jet must fly West after Turn command');

  // Turn back East & Dive
  assert(jetSim.turnJet(), 'Cockpit turnJet() must switch heading back East');
  const yBeforeDive = jetSim.v.y;
  for (let i = 0; i < 45; i++) {
    jetSim.step(1 / 60, {gas: true, brake: false, ascend: false, descend: true});
  }
  assert(jetSim.jetFacing === 1 && jetSim.v.y < yBeforeDive - 2, 'Private Jet must descend & turn back East');

  // Land cleanly & verify gear extends
  assert(jetSim.toggleFlight(), 'Cockpit toggleFlight() must command landing descent');
  assert(!jetSim.isFlying && jetSim.gearDeploy > 0, 'Landing mode must begin extending landing gear');

  console.log(`Redesigned Private Jet (1000m/3s=${distIn3Sec.toFixed(0)}m, throttle/pitch/turn/gear) verified.`);
}

// 5. Test all Unique Special Abilities across the 23 ground vehicles
{
  const seenAbilities = new Set<SpecialAbilityType>();
  const sampleByAbility: Record<string, VehicleId> = {};
  for (const id of VEHICLE_ORDER) {
    const ab = VEHICLES[id].ability;
    if (!ab) continue;
    if (!sampleByAbility[ab.type]) sampleByAbility[ab.type] = id;
    seenAbilities.add(ab.type);
  }
  assert(seenAbilities.size === 10, `Expected 10 distinct car ability types across ground fleet, got ${seenAbilities.size}`);

  for (const [abilityType, vId] of Object.entries(sampleByAbility)) {
    const abSim = new GameSimulation(VEHICLES[vId], TRACKS.countryside, save.upgrades[vId], 0);
    const vyBefore = abSim.v.vy;
    const ok = abSim.triggerAbility();
    assert(ok, `Special ability ${abilityType} on ${vId} failed to trigger`);
    assert(!abSim.triggerAbility(), `Special ability ${abilityType} allowed double activation during active/cooldown`);
    if (abilityType === 'POWER_JUMP') {
      assert(abSim.v.vy > vyBefore + 3, `POWER_JUMP on ${vId} must impart strong upward velocity`);
    }
    for (let i = 0; i < 60 * 8; i++) {
      abSim.step(1 / 60, {gas: true, brake: false});
      assert(Number.isFinite(abSim.v.x) && Number.isFinite(abSim.v.y), `Ability ${abilityType} produced NaN`);
      if (abSim.isGameOver) break;
    }
  }
  console.log('All 10 unique Car Special Abilities verified cleanly.');
}

// 6. Test Secret Coin Location (Single-Player Stage 1 Only)
{
  // Multiplayer must NEVER allow Secret Vault
  const mpSim = new GameSimulation(VEHICLES[DEFAULT_VEHICLE_ID], TRACKS.countryside, save.upgrades[DEFAULT_VEHICLE_ID], 0);
  mpSim.setSinglePlayerMode(false);
  mpSim.v.x = -6.5;
  for (let i = 0; i < 60 * 3; i++) {
    mpSim.step(1 / 60, {gas: true, brake: true});
  }
  assert(!mpSim.terrain.secretVaultOpen && mpSim.secretVaultStage === 'locked', 'Secret Vault must remain locked in multiplayer');

  // Single-Player on Stage 1 opens Secret Vault when reversing to barrier (<= -6.2m) and holding Brake + Gas ~1.85s
  const spSim = new GameSimulation(VEHICLES[DEFAULT_VEHICLE_ID], TRACKS.countryside, save.upgrades[DEFAULT_VEHICLE_ID], 0);
  spSim.setSinglePlayerMode(true);
  spSim.v.x = -6.5;
  spSim.v.y = spSim.terrain.getHeight(-6.5) + VEHICLES[DEFAULT_VEHICLE_ID].wheelRestY + VEHICLES[DEFAULT_VEHICLE_ID].wheelRadius;
  for (let i = 0; i < 60 * 2.1; i++) {
    spSim.step(1 / 60, {gas: true, brake: true});
  }
  assert(
    spSim.terrain.secretVaultOpen && spSim.secretVaultStage === 'open',
    'Secret Vault must open in Single-Player Stage 1 after holding Gas+Brake at rear barrier'
  );

  // Drive into chamber altar around x = -22m
  for (let i = 0; i < 60 * 6; i++) {
    spSim.step(1 / 60, {gas: false, brake: true});
    if (spSim.secretVaultRequested) break;
  }
  assert(spSim.secretVaultRequested, 'Reversing onto the Golden Coin Altar at x=-22m must request the Secret Coin Vault prompt');
  console.log('Secret Coin Vault (Single-Player Stage 1 only, dual-pedal barrier unlock & altar trigger) verified.');
}

// 7. Progressive Difficulty Check
assert(
  getDifficultyProgress(0) === 0 &&
    getDifficultyProgress(200) < getDifficultyProgress(600) &&
    getDifficultyProgress(600) < getDifficultyProgress(1400),
  'getDifficultyProgress must increase smoothly with distance'
);
assert(
  getDifficultyLevel(0) === 1 &&
    getDifficultyLevel(300) >= 3 &&
    getDifficultyLevel(1200) >= 7,
  'getDifficultyLevel must scale smoothly from 1 toward 10'
);

for (const stageId of ['countryside', 'desert'] as const) {
  const terrain = new TerrainWorld(TRACKS[stageId]);
  const measureBand = (minX: number, maxX: number) => {
    let slopeSum = 0;
    let count = 0;
    let minH = Infinity;
    let maxH = -Infinity;
    for (let x = minX; x <= maxX; x += 1) {
      const h = terrain.getHeight(x);
      minH = Math.min(minH, h);
      maxH = Math.max(maxH, h);
      slopeSum += Math.abs(terrain.getSlope(x));
      count++;
    }
    return {avgSlope: slopeSum / count, range: maxH - minH};
  };

  const early = measureBand(30, 150);
  const mid = measureBand(400, 600);
  const late = measureBand(1000, 1300);
  assert(
    mid.avgSlope > early.avgSlope && late.avgSlope > mid.avgSlope,
    `Stage ${stageId} slope difficulty must increase progressively`
  );
  assert(
    mid.range > early.range && late.range > mid.range,
    `Stage ${stageId} elevation range must increase progressively`
  );
}

// 8. Upgrade curve + Crash + Out of fuel checks
const lvl1Cost = getUpgradeCost('engine', 1);
const lvl2Cost = getUpgradeCost('engine', 2);
const maxCost = getUpgradeCost('engine', 5);
assert(lvl1Cost > 0 && lvl2Cost > lvl1Cost && maxCost === 0, 'Upgrade cost curve invalid');

const crashSim = new GameSimulation(VEHICLES.hyper_wedge, TRACKS.countryside, save.upgrades.hyper_wedge, 0);
crashSim.v.theta = Math.PI;
crashSim.v.y = crashSim.terrain.getHeight(crashSim.v.x) + 0.3;
crashSim.v.vy = -5;
for (let i = 0; i < 60 * 2; i++) {
  crashSim.step(1 / 60, {gas: false, brake: false});
  if (crashSim.isGameOver) break;
}
assert(
  crashSim.isGameOver && crashSim.gameOverSummary?.reason === 'crash',
  'Expected crash game over when upside down hitting terrain'
);

const drySim = new GameSimulation(VEHICLES[DEFAULT_VEHICLE_ID], TRACKS.countryside, save.upgrades[DEFAULT_VEHICLE_ID], 0);
drySim.v.fuel = 0.05;
for (let i = 0; i < 60 * 5; i++) {
  drySim.step(1 / 60, {gas: false, brake: false});
  if (drySim.isGameOver) break;
}
assert(
  drySim.isGameOver && drySim.gameOverSummary?.reason === 'out_of_fuel',
  'Expected out_of_fuel game over when fuel hits 0 and vehicle stops'
);

console.log('ALL 24 VEHICLES, 11 MAPS, PRIVATE JET, SECRET COIN VAULT, SPECIAL ABILITIES, & NITRO TESTS PASSED!');

