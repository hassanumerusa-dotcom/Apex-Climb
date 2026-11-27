import {ExpertBotController} from '../src/game/bot';
import {TRACK_ORDER, TRACKS, VEHICLE_ORDER, VEHICLES, getUpgradeCost} from '../src/game/data';
import {GameSimulation} from '../src/game/physics';
import {createDefaultSave} from '../src/game/storage';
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
assert(VEHICLE_ORDER.length === 7, 'Expected 7 vehicles including 3 unique sports cars');

// 1. Test all 7 vehicles (Default + Premium + 3 Sports Cars) on Stage 1 and Stage 2
const stage1Distances: Record<string, number> = {};

for (const stageId of ['countryside', 'desert'] as const) {
  for (const vId of VEHICLE_ORDER) {
    const sim = new GameSimulation(VEHICLES[vId], TRACKS[stageId], save.upgrades[vId], 0);
    for (let i = 0; i < 60 * 10; i++) {
      const grounded = sim.v.rearGrounded || sim.v.frontGrounded;
      const gas = grounded || sim.v.theta < 0.2;
      const brake = !grounded && sim.v.theta > 0.52;
      sim.step(1 / 60, {gas, brake});
      assert(Number.isFinite(sim.v.x) && Number.isFinite(sim.v.y), `NaN state on ${stageId}/${vId}`);
      if (sim.isGameOver) break;
    }
    if (stageId === 'countryside') {
      stage1Distances[vId] = sim.maxDistance;
    }
    console.log(
      `Stage [${stageId}] Vehicle [${vId}] (${VEHICLES[vId].category}) 10s run: distance=${sim.maxDistance}m, coins=${sim.runCoins}, fuel=${sim.v.fuel.toFixed(1)}%`
    );
    assert(
      sim.maxDistance >= 35,
      `Vehicle ${vId} on ${stageId} failed to drive >= 35m (got ${sim.maxDistance}m)`
    );
    assert(sim.runCoins > 0, `Vehicle ${vId} on ${stageId} failed to collect coins`);
  }
}

// Verify Sports Cars outperform the default car in performance specs & distance
for (const sportsId of ['gt_coupe', 'hyper_wedge', 'proto_lmp'] as const) {
  assert(
    VEHICLES[sportsId].baseTorque > VEHICLES.jeep.baseTorque &&
      VEHICLES[sportsId].maxWheelSpeed > VEHICLES.jeep.maxWheelSpeed &&
      VEHICLES[sportsId].baseGrip > VEHICLES.jeep.baseGrip,
    `Sports car ${sportsId} must have higher torque, speed & grip than default car`
  );
  assert(
    stage1Distances[sportsId] > stage1Distances.jeep,
    `Sports car ${sportsId} (${stage1Distances[sportsId]}m) should outpace default car (${stage1Distances.jeep}m)`
  );
}

// 2. Test all 4 tracks with Solstice GT-R Sports Car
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
  console.log(
    `Track [${tId}] Sports Car 12s run: distance=${sim.maxDistance}m, coins=${sim.runCoins}, flips=${sim.flips}`
  );
  assert(sim.maxDistance >= 50, `Track ${tId} failed distance check (got ${sim.maxDistance}m)`);
}

// 3. Test Smooth Progressive Difficulty across Stage 1 & Stage 2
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
  console.log(
    `Progressive Difficulty [${stageId}]: early(avgSlope=${early.avgSlope.toFixed(3)}, range=${early.range.toFixed(2)}m) -> mid(${mid.avgSlope.toFixed(3)}, ${mid.range.toFixed(2)}m) -> late(${late.avgSlope.toFixed(3)}, ${late.range.toFixed(2)}m)`
  );
  assert(
    mid.avgSlope > early.avgSlope && late.avgSlope > mid.avgSlope,
    `Stage ${stageId} slope difficulty must increase progressively`
  );
  assert(
    mid.range > early.range && late.range > mid.range,
    `Stage ${stageId} elevation range must increase progressively`
  );
}

// 4. Test Upgrade cost progression
const lvl1Cost = getUpgradeCost('engine', 1);
const lvl2Cost = getUpgradeCost('engine', 2);
const maxCost = getUpgradeCost('engine', 5);
assert(lvl1Cost > 0 && lvl2Cost > lvl1Cost && maxCost === 0, 'Upgrade cost curve invalid');

// 5. Test Crash Game Over when inverted on terrain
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

// 6. Test Out of Fuel Game Over
const drySim = new GameSimulation(VEHICLES.jeep, TRACKS.countryside, save.upgrades.jeep, 0);
drySim.v.fuel = 0.05;
for (let i = 0; i < 60 * 5; i++) {
  drySim.step(1 / 60, {gas: false, brake: false});
  if (drySim.isGameOver) break;
}
assert(
  drySim.isGameOver && drySim.gameOverSummary?.reason === 'out_of_fuel',
  'Expected out_of_fuel game over when fuel hits 0 and vehicle stops'
);

// 7. Test ExpertBotController across all 7 vehicles x Stage 1 & 2 x LV1 & LV5 (60s each, 0 crashes, high speed + flips)
const upgradeConfigs = [
  {label: 'LV1', level: {engine: 1, suspension: 1, tires: 1, fuel: 1}},
  {label: 'LV5', level: {engine: 5, suspension: 5, tires: 5, fuel: 5}},
];

const peakKmhByVehicle: Record<string, number> = {};
let botTotalFlips = 0;

for (const {label, level} of upgradeConfigs) {
  for (const stageId of ['countryside', 'desert'] as const) {
    for (const vId of VEHICLE_ORDER) {
      const bot = new ExpertBotController();
      const sim = new GameSimulation(VEHICLES[vId], TRACKS[stageId], level, 0);
      let maxKmh = 0;
      for (let i = 0; i < 60 * 60; i++) {
        const input = bot.computeInput(sim, 1 / 60);
        sim.step(1 / 60, input);
        const kmh = Math.abs(sim.v.vx) * 3.6;
        if (kmh > maxKmh) maxKmh = kmh;
        assert(
          Number.isFinite(sim.v.x) && Number.isFinite(sim.v.y),
          `Bot produced NaN state on ${label}/${stageId}/${vId}`
        );
        if (sim.isGameOver) break;
      }
      peakKmhByVehicle[vId] = Math.max(peakKmhByVehicle[vId] ?? 0, maxKmh);
      botTotalFlips += sim.flips;
      console.log(
        `Bot [${label}] Stage [${stageId}] Vehicle [${vId}] 60s: distance=${sim.maxDistance}m, max=${maxKmh.toFixed(0)}km/h, flips=${sim.flips}, coins=${sim.runCoins}, reason=${sim.gameOverSummary?.reason ?? 'running'}`
      );
      assert(
        sim.gameOverSummary?.reason !== 'crash',
        `Bot crashed on ${label}/${stageId}/${vId} at ${sim.maxDistance}m`
      );
      assert(
        sim.maxDistance >= 300,
        `Bot distance too low on ${label}/${stageId}/${vId}: ${sim.maxDistance}m`
      );
    }
  }
}

assert(peakKmhByVehicle.jeep >= 90, `Expected jeep peak >= 90 km/h, got ${peakKmhByVehicle.jeep.toFixed(1)}`);
assert(peakKmhByVehicle.bike >= 88, `Expected bike peak >= 88 km/h, got ${peakKmhByVehicle.bike.toFixed(1)}`);
assert(peakKmhByVehicle.monster >= 110, `Expected monster peak >= 110 km/h, got ${peakKmhByVehicle.monster.toFixed(1)}`);
assert(peakKmhByVehicle.buggy >= 108, `Expected buggy peak >= 108 km/h, got ${peakKmhByVehicle.buggy.toFixed(1)}`);
assert(peakKmhByVehicle.gt_coupe >= 115, `Expected gt_coupe peak >= 115 km/h, got ${peakKmhByVehicle.gt_coupe.toFixed(1)}`);
assert(peakKmhByVehicle.hyper_wedge >= 125, `Expected hyper_wedge peak >= 125 km/h, got ${peakKmhByVehicle.hyper_wedge.toFixed(1)}`);
assert(peakKmhByVehicle.proto_lmp >= 130, `Expected proto_lmp peak >= 130 km/h, got ${peakKmhByVehicle.proto_lmp.toFixed(1)}`);
assert(botTotalFlips >= 40, `Expected bot to perform many midair flips, got ${botTotalFlips}`);

// 8. Test ExpertBotController on Arctic & Moon at LV5 across all 7 vehicles (60s crash-free)
for (const stageId of ['arctic', 'moon'] as const) {
  for (const vId of VEHICLE_ORDER) {
    const bot = new ExpertBotController();
    const sim = new GameSimulation(
      VEHICLES[vId],
      TRACKS[stageId],
      {engine: 5, suspension: 5, tires: 5, fuel: 5},
      0
    );
    let maxKmh = 0;
    for (let i = 0; i < 60 * 60; i++) {
      const input = bot.computeInput(sim, 1 / 60);
      sim.step(1 / 60, input);
      const kmh = Math.abs(sim.v.vx) * 3.6;
      if (kmh > maxKmh) maxKmh = kmh;
      if (sim.isGameOver) break;
    }
    botTotalFlips += sim.flips;
    console.log(
      `Bot [LV5] Stage [${stageId}] Vehicle [${vId}] 60s: distance=${sim.maxDistance}m, max=${maxKmh.toFixed(0)}km/h, flips=${sim.flips}, reason=${sim.gameOverSummary?.reason ?? 'running'}`
    );
    assert(
      sim.gameOverSummary?.reason !== 'crash',
      `Bot crashed on LV5/${stageId}/${vId} at ${sim.maxDistance}m`
    );
    assert(
      sim.maxDistance >= 200,
      `Bot distance too low on LV5/${stageId}/${vId}: ${sim.maxDistance}m`
    );
  }
}

// 9. Test immediate mid-run Human <-> Bot mode switching without resetting run state
{
  const switchSim = new GameSimulation(
    VEHICLES.hyper_wedge,
    TRACKS.countryside,
    {engine: 3, suspension: 3, tires: 3, fuel: 3},
    0
  );
  const bot = new ExpertBotController();

  // Phase A: Human drives for 3s
  for (let i = 0; i < 60 * 3; i++) {
    switchSim.step(1 / 60, {gas: true, brake: false});
  }
  const distAfterHuman1 = switchSim.maxDistance;
  const coinsAfterHuman1 = switchSim.runCoins;
  const xAfterHuman1 = switchSim.v.x;
  assert(distAfterHuman1 > 10, 'Human phase 1 should advance distance');

  // Phase B: Switch to Bot mid-run for 10s (state preserved, no restart)
  bot.reset();
  for (let i = 0; i < 60 * 10; i++) {
    const input = bot.computeInput(switchSim, 1 / 60);
    switchSim.step(1 / 60, input);
    assert(!switchSim.isGameOver, 'Mid-run Bot phase B should not game over');
  }
  assert(
    switchSim.v.x > xAfterHuman1 &&
      switchSim.maxDistance > distAfterHuman1 &&
      switchSim.runCoins >= coinsAfterHuman1,
    'Switching to Bot mid-run must continue seamlessly without resetting progress'
  );
  const distAfterBot1 = switchSim.maxDistance;
  const xAfterBot1 = switchSim.v.x;

  // Phase C: Switch back to Human for 2s (using visual wrapped orientation just like a human player)
  for (let i = 0; i < 60 * 2; i++) {
    const grounded = switchSim.v.rearGrounded || switchSim.v.frontGrounded;
    let wrapped = switchSim.v.theta % (Math.PI * 2);
    if (wrapped > Math.PI) wrapped -= Math.PI * 2;
    if (wrapped < -Math.PI) wrapped += Math.PI * 2;
    const gas = grounded ? switchSim.v.vx < 14 : wrapped < -0.15;
    const brake = !grounded && wrapped > 0.15;
    switchSim.step(1 / 60, {gas, brake});
    assert(!switchSim.isGameOver, 'Mid-run Human phase C should not game over');
  }
  assert(switchSim.v.x > xAfterBot1, 'Switching back to Human must preserve position and momentum');
  const distAfterHuman2 = switchSim.maxDistance;

  // Phase D: Switch back to Bot for 10s
  bot.reset();
  for (let i = 0; i < 60 * 10; i++) {
    const input = bot.computeInput(switchSim, 1 / 60);
    switchSim.step(1 / 60, input);
    assert(!switchSim.isGameOver, 'Mid-run Bot phase D should not game over');
  }
  assert(
    switchSim.maxDistance > distAfterHuman2 && switchSim.maxDistance > distAfterBot1,
    `Second Bot switch must continue seamlessly (final distance=${switchSim.maxDistance}m)`
  );
  console.log(
    `Mid-run Mode Switch test passed: Human1=${distAfterHuman1}m -> Bot1=${distAfterBot1}m -> Human2=${distAfterHuman2}m -> Bot2=${switchSim.maxDistance}m (total bot flips tested=${botTotalFlips})`
  );
}

console.log(
  'ALL 7 VEHICLES, SPORTS CARS, STAGES, PROGRESSIVE DIFFICULTY, ULTRA PRO MAX BOT MODE, MODE SWITCHING, CRASH & FUEL TESTS PASSED!'
);


