import test from 'node:test';
import assert from 'node:assert/strict';
import { getCityById, parseOsmToCityMap } from './cities';
import { hasLineOfSight, segmentIntersectsRect } from './geometry';
import {
  createInitialSimulation,
  getSnapshot,
  issueMoveOrder,
  placeUnit,
  sellUnit,
  spawnZombie,
  startCombatWave,
  stepSimulation,
  triggerAirSupport,
  unlockTechUpgrade,
  upgradeUnit,
} from './simulation';
import { Building, UNIT_SPECS } from './types';

test('segmentIntersectsRect and hasLineOfSight block ground fire behind buildings', () => {
  const building: Building = {
    id: 'b_test',
    x: 200,
    y: 200,
    w: 100,
    h: 100,
    heightLevel: 2,
    roofStyle: 'concrete',
    roofSeed: 1,
  };
  assert.equal(segmentIntersectsRect(100, 250, 400, 250, 200, 200, 100, 100), true);
  assert.equal(hasLineOfSight(100, 250, 400, 250, [building], false), false);
  // Rooftop sniper overlooks heightLevel < 3 buildings
  assert.equal(hasLineOfSight(250, 250, 400, 250, [building], true), true);
  // High-rise blocks rooftop LOS
  const skyscraper: Building = { ...building, id: 'sky', x: 320, heightLevel: 3 };
  assert.equal(hasLineOfSight(250, 250, 500, 250, [building, skyscraper], true), false);
});

test('unit placement enforces budget, rooftop rules, upgrade, and sell refund', () => {
  const city = getCityById('hcmc');
  const sim = createInitialSimulation(city, 'standard');
  const startBudget = sim.budget;

  // Pick a walkable road point on Le Loi
  const roadX = 710;
  const roadY = 620;
  const placed = placeUnit(sim, 'rifle', roadX, roadY);
  assert.equal(placed.ok, true);
  assert.equal(sim.budget, startBudget - UNIT_SPECS.rifle.cost);
  assert.ok(placed.unit);

  // Sniper can be placed on a building roof
  const b = city.buildings[0];
  const sniperPlaced = placeUnit(sim, 'sniper', b.x + b.w / 2, b.y + b.h / 2);
  assert.equal(sniperPlaced.ok, true);
  assert.equal(sniperPlaced.unit?.onRooftop, true);

  // Rifle cannot be placed on a building roof
  const b2 = city.buildings[1];
  const invalidRifle = placeUnit(sim, 'rifle', b2.x + b2.w / 2, b2.y + b2.h / 2);
  assert.equal(invalidRifle.ok, false);

  // Upgrade & sell
  const upgOk = upgradeUnit(sim, placed.unit!.id);
  assert.equal(upgOk, true);
  assert.equal(placed.unit!.level, 2);

  const budgetBeforeSell = sim.budget;
  const sellOk = sellUnit(sim, placed.unit!.id);
  assert.equal(sellOk, true);
  assert.ok(sim.budget > budgetBeforeSell);
});

test('mobile unit move order moves unit across simulation steps', () => {
  const city = getCityById('nyc');
  const sim = createInitialSimulation(city, 'standard');
  const res = placeUnit(sim, 'rifle', 820, 620);
  assert.equal(res.ok, true);
  const u = res.unit!;

  const ordered = issueMoveOrder(sim, u.id, 940, 620);
  assert.equal(ordered, true);
  for (let i = 0; i < 30; i++) {
    stepSimulation(sim, 0.04);
  }
  assert.ok(u.x > 870);
});

test('zombies infect civilians and air support causes collateral casualties if dropped on civilians', () => {
  const city = getCityById('hanoi');
  const sim = createInitialSimulation(city, 'standard');
  sim.budget = 1000;
  startCombatWave(sim);

  // Place a civilian and a zombie next to each other
  const civ = sim.civilians[0];
  spawnZombie(sim, 'walker', civ.x + 4, civ.y);
  for (let i = 0; i < 60; i++) {
    stepSimulation(sim, 0.04);
  }
  assert.ok(sim.civiliansLost >= 1);

  // Drop airstrike directly onto another living civilian
  const livingCiv = sim.civilians.find((c) => !c.dead && !c.evacuated && c.infectionTimer === 0);
  assert.ok(livingCiv);
  const airOk = triggerAirSupport(sim, 'airstrike', livingCiv.x, livingCiv.y);
  assert.equal(airOk.ok, true);
  for (let i = 0; i < 70; i++) {
    stepSimulation(sim, 0.04);
  }
  assert.ok(sim.collateralCasualties >= 1);
});

test('wave clear grants command point and tech unlock works', () => {
  const city = getCityById('paris');
  const sim = createInitialSimulation(city, 'standard');
  placeUnit(sim, 'rifle', 740, 360);
  startCombatWave(sim);
  // Clear spawn queue & zombies immediately to simulate wave victory
  sim.spawnQueue = [];
  sim.zombies = [];
  for (let i = 0; i < 35; i++) {
    stepSimulation(sim, 0.05);
  }
  assert.equal(sim.phase, 'armory');
  assert.equal(sim.wave, 2);
  assert.equal(sim.commandPoints, 1);

  const unlocked = unlockTechUpgrade(sim, 'ap_rounds');
  assert.equal(unlocked, true);
  assert.equal(sim.commandPoints, 0);
  assert.equal(getSnapshot(sim).unlockedTech.includes('ap_rounds'), true);
});

test('parseOsmToCityMap converts OpenStreetMap ways into playable roads and buildings', () => {
  const map = parseOsmToCityMap(
    [
      { type: 'node', id: 1, lat: 10.77, lon: 106.7 },
      { type: 'node', id: 2, lat: 10.772, lon: 106.702 },
      { type: 'node', id: 3, lat: 10.771, lon: 106.701 },
      { type: 'node', id: 4, lat: 10.771, lon: 106.7015 },
      { type: 'node', id: 5, lat: 10.7715, lon: 106.7015 },
      { type: 'node', id: 6, lat: 10.7715, lon: 106.701 },
      {
        type: 'way',
        id: 100,
        nodes: [1, 2],
        tags: { highway: 'primary', name: 'Test Ave' },
      },
      {
        type: 'way',
        id: 101,
        nodes: [3, 4, 5, 6, 3],
        tags: { building: 'yes', 'building:levels': '4' },
      },
    ],
    10.771,
    106.701,
    'Saigon Test'
  );
  assert.ok(map.roads.length >= 1);
  assert.ok(map.buildings.length >= 1);
});
