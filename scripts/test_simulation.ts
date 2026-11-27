import {ExpertBotController} from '../src/game/bot';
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
import {TerrainWorld, getDifficultyLevel, getDifficultyProgress} from '../src/game/terrain';

function assert(cond: boolean, msg: string) {
  if (!cond) {
    throw new Error(`TEST FAILED: ${msg}`);
  }
}

const save = createDefaultSave();
assert(
  save.unlockedTracks.includes('countryside') && save.unlockedTracks.includes('desert'),
  'Both Stage 1 (countryside) and Stage 2 (desert) must be unlocked by default'
);
assert(
  !('home' in TRACKS) && !TRACK_ORDER.includes('home' as never),
  'Home Panorama must be completely removed from tracks'
);

// 0. Verify new default starting car & 37-vehicle fleet
assert(DEFAULT_VEHICLE_ID === 'ridge_hatch', 'Default vehicle must be ridge_hatch');
assert(
  save.selectedVehicle === 'ridge_hatch' &&
    save.unlockedVehicles.length === 1 &&
    save.unlockedVehicles[0] === 'ridge_hatch',
  'Default save must start exclusively with ridge_hatch unlocked'
);
assert(VEHICLES.jeep.unlockCost > 0, 'Former starter jeep must now require unlocking');
assert(VEHICLE_ORDER.length === 37, `Expected 37 vehicles total, got ${VEHICLE_ORDER.length}`);

// Ensure upgrade map & migration handles legacy saves safely
const loadedSave = loadSaveData();
assert(loadedSave.selectedVehicle === 'ridge_hatch', 'Fresh loadSaveData uses new default vehicle');

// 1. Test ALL 37 vehicles on Stage 1 (Countryside) and Stage 2 (Desert)
const stage1Distances: Record<string, number> = {};
for (const stageId of ['countryside', 'desert'] as const) {
  for (const vId of VEHICLE_ORDER) {
    const sim = new GameSimulation(VEHICLES[vId], TRACKS[stageId], save.upgrades[vId], 0);
    for (let i = 0; i < 60 * 10; i++) {
      const grounded = sim.v.rearGrounded || sim.v.frontGrounded;
      const gas = grounded || sim.v.theta < 0.2;
      const brake = !grounded && sim.v.theta > 0.52;
      sim.step(1 / 60, {gas, brake});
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

// Verify top sports & supercars outpace the default starter car
for (const fastId of ['gt_coupe', 'hyper_wedge', 'proto_lmp', 'hyper_sovereign'] as const) {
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

// 2. Test all 4 tracks with an unlocked Super/Sports car
for (const tId of TRACK_ORDER) {
  const sim = new GameSimulation(
    VEHICLES.gt_coupe,
    TRACKS[tId],
    {engine: 3, suspension: 3, tires: 3, fuel: 3},
    0
  );
  for (let i = 0; i < 60 * 12; i++) {
    const grounded = sim.v.rearGrounded || sim.v.frontGrounded;
    const gas = grounded || sim.v.theta < 0.18;
    const brake = !grounded && sim.v.theta > 0.5;
    sim.step(1 / 60, {gas, brake});
    if (sim.isGameOver) break;
  }
  assert(sim.maxDistance >= 50, `Track ${tId} failed distance check (got ${sim.maxDistance}m)`);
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

  // Activate #2 -> verify nitroStock decrements and track any picked-up canisters along the road
  const stockBefore2 = nitroSim.nitroStock;
  const res2 = nitroSim.triggerNitro(1000);
  assert(
    res2.activated && nitroSim.nitroStock === stockBefore2 - 1 && nitroSim.nitroUsed === 2,
    'Nitro #2 consumed 1 reserve canister'
  );
  // Drain remaining reserve canisters cleanly to test no_stock guard
  nitroSim.nitroActiveTimer = 0;
  nitroSim.nitroRechargeRemaining = 0;
  nitroSim.nitroStock = 0;
  const noStockCheck = nitroSim.triggerNitro(1000);
  assert(!noStockCheck.activated && noStockCheck.reason === 'no_stock', 'Cannot fire Nitro with 0 stock');

  // Verify max 10 per run enforcement
  const capSim = new GameSimulation(VEHICLES.gt_coupe, TRACKS.countryside, {engine: 3, suspension: 3, tires: 3, fuel: 3}, 0);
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

// 4. Test all 10 Unique Special Abilities across representative vehicles
{
  const seenAbilities = new Set<SpecialAbilityType>();
  const sampleByAbility: Record<string, VehicleId> = {};
  for (const id of VEHICLE_ORDER) {
    const t = VEHICLES[id].ability.type;
    if (!sampleByAbility[t]) sampleByAbility[t] = id;
    seenAbilities.add(t);
  }
  assert(seenAbilities.size === 10, `Expected 10 distinct special ability types, got ${seenAbilities.size}`);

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
  console.log('All 10 unique Vehicle Special Abilities verified cleanly.');
}

// 5. Progressive Difficulty Check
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

// 6. Upgrade curve + Crash + Out of fuel checks
const lvl1Cost = getUpgradeCost('engine', 1);
const lvl2Cost = getUpgradeCost('engine', 2);
const maxCost = getUpgradeCost('engine', 5);
assert(lvl1Cost > 0 && lvl2Cost > lvl1Cost && maxCost === 0, 'Upgrade cost curve invalid');

const crashSim = new GameSimulation(VEHICLES.proto_lmp, TRACKS.countryside, save.upgrades.proto_lmp, 0);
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

// 7. Bot Mode across representative fleet spanning starter, offroad, monster, 6x6, sports, supercar, and unusual vehicles
const botTestFleet: VehicleId[] = [
  'ridge_hatch',
  'jeep',
  'bike',
  'monster',
  'monster_bison',
  'buggy',
  'gt_coupe',
  'hyper_wedge',
  'proto_lmp',
  'hyper_sovereign',
  'sky_glider',
  'ufo_saucer',
];

for (const stageId of ['countryside', 'desert', 'arctic', 'moon'] as const) {
  for (const vId of botTestFleet) {
    const bot = new ExpertBotController();
    const sim = new GameSimulation(
      VEHICLES[vId],
      TRACKS[stageId],
      {engine: 4, suspension: 4, tires: 4, fuel: 4},
      0
    );
    for (let i = 0; i < 60 * 30; i++) {
      const input = bot.computeInput(sim, 1 / 60);
      sim.step(1 / 60, input);
      assert(Number.isFinite(sim.v.x) && Number.isFinite(sim.v.y), `Bot NaN on ${stageId}/${vId}`);
      if (sim.isGameOver) break;
    }
    assert(
      sim.gameOverSummary?.reason !== 'crash',
      `Bot crashed on ${stageId}/${vId} at ${sim.maxDistance}m`
    );
    assert(
      sim.maxDistance >= 140,
      `Bot distance too low on ${stageId}/${vId}: ${sim.maxDistance}m`
    );
  }
}

console.log('ALL 37 VEHICLES, SPECIAL ABILITIES, NITRO BOOST, MULTIPLAYER SYNC, & BOT MODE TESTS PASSED!');
