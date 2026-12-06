import {
  AIR_SUPPORT_SPECS,
  AirSupportOrder,
  AirSupportType,
  CityMap,
  Civilian,
  Decal,
  DifficultyId,
  GameSnapshot,
  Particle,
  Projectile,
  TECH_UPGRADES,
  TechUpgradeId,
  UNIT_SPECS,
  Unit,
  UnitType,
  Vec2,
  WavePhase,
  Zombie,
  ZombieType,
} from './types';
import {
  NavGrid,
  buildNavGrid,
  clamp,
  computeFlowField,
  dist,
  distSq,
  findBuildingAt,
  findNearestWalkablePoint,
  hasLineOfSight,
  isPointInWater,
  lerpAngle,
  resolveBuildingCollisions,
  sampleFlowDirection,
  updateNavBarricades,
} from './geometry';

export interface SimulationState {
  city: CityMap;
  difficulty: DifficultyId;
  phase: WavePhase;
  wave: number;
  maxWaves: number;
  budget: number;
  commandPoints: number;
  score: number;
  bestScore: number;
  kills: number;
  civiliansEvacuated: number;
  civiliansLost: number;
  collateralCasualties: number;
  outcome: 'none' | 'victory' | 'defeat';
  defeatReason?: string;
  unlockedTech: TechUpgradeId[];
  selectedUnitId: string | null;

  units: Unit[];
  zombies: Zombie[];
  civilians: Civilian[];
  projectiles: Projectile[];
  airSupport: AirSupportOrder[];

  particles: Particle[];
  particleCursor: number;
  decals: Decal[];
  decalCursor: number;

  navGrid: NavGrid;
  evacFlowField: Float32Array;
  zombieFlowField: Float32Array;
  flowRefreshTimer: number;

  spawnQueue: Array<{ type: ZombieType; delay: number }>;
  spawnTimer: number;

  gunshipCooldown: number;
  airstrikeCooldown: number;

  hitstopTimer: number;
  trauma: number;
  elapsedTime: number;
  waveClearDelay: number;
  nextEntityId: number;
}

export interface SimSoundEvent {
  type:
    | 'rifle'
    | 'sniper'
    | 'mg'
    | 'mortar_fire'
    | 'explosion'
    | 'zombie_die'
    | 'civilian_turn'
    | 'evac'
    | 'gunship'
    | 'airstrike'
    | 'place'
    | 'upgrade'
    | 'wave_start'
    | 'victory'
    | 'defeat';
  volume?: number;
}

const MAX_PARTICLES = 450;
const MAX_DECALS = 260;

function createParticlePool(): Particle[] {
  const pool: Particle[] = [];
  for (let i = 0; i < MAX_PARTICLES; i++) {
    pool.push({
      active: false,
      kind: 'spark',
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      size: 2,
      life: 0,
      maxLife: 1,
      color: '#ffffff',
      alpha: 1,
    });
  }
  return pool;
}

function spawnParticle(
  sim: SimulationState,
  kind: Particle['kind'],
  x: number,
  y: number,
  vx: number,
  vy: number,
  size: number,
  maxLife: number,
  color: string
): void {
  const p = sim.particles[sim.particleCursor];
  sim.particleCursor = (sim.particleCursor + 1) % MAX_PARTICLES;
  p.active = true;
  p.kind = kind;
  p.x = x;
  p.y = y;
  p.vx = vx;
  p.vy = vy;
  p.size = size;
  p.life = 0;
  p.maxLife = maxLife;
  p.color = color;
  p.alpha = 1;
}

function addDecal(
  sim: SimulationState,
  kind: Decal['kind'],
  x: number,
  y: number,
  radius: number,
  angle: number
): void {
  const d: Decal = {
    kind,
    x,
    y,
    radius,
    angle,
    alpha: kind === 'scorch' ? 0.62 : 0.48,
  };
  if (sim.decals.length < MAX_DECALS) {
    sim.decals.push(d);
  } else {
    sim.decals[sim.decalCursor] = d;
    sim.decalCursor = (sim.decalCursor + 1) % MAX_DECALS;
  }
}

export function getDifficultyMultipliers(diff: DifficultyId): {
  startBudget: number;
  zombieHp: number;
  zombieCount: number;
  zombieSpeed: number;
} {
  if (diff === 'tactical') {
    return { startBudget: 580, zombieHp: 1.15, zombieCount: 1.2, zombieSpeed: 1.08 };
  }
  if (diff === 'nightmare') {
    return { startBudget: 520, zombieHp: 1.38, zombieCount: 1.45, zombieSpeed: 1.18 };
  }
  return { startBudget: 680, zombieHp: 1.0, zombieCount: 1.0, zombieSpeed: 1.0 };
}

export function createInitialSimulation(
  city: CityMap,
  difficulty: DifficultyId,
  bestScore = 0
): SimulationState {
  const navGrid = buildNavGrid(
    city.worldWidth,
    city.worldHeight,
    city.buildings,
    city.waterBodies,
    city.roads,
    40
  );
  const diffMult = getDifficultyMultipliers(difficulty);

  const sim: SimulationState = {
    city,
    difficulty,
    phase: 'planning',
    wave: 1,
    maxWaves: 5,
    budget: diffMult.startBudget,
    commandPoints: 0,
    score: 0,
    bestScore,
    kills: 0,
    civiliansEvacuated: 0,
    civiliansLost: 0,
    collateralCasualties: 0,
    outcome: 'none',
    unlockedTech: [],
    selectedUnitId: null,

    units: [],
    zombies: [],
    civilians: [],
    projectiles: [],
    airSupport: [],

    particles: createParticlePool(),
    particleCursor: 0,
    decals: [],
    decalCursor: 0,

    navGrid,
    evacFlowField: computeFlowField(navGrid, city.evacZones, false),
    zombieFlowField: computeFlowField(navGrid, city.evacZones, true),
    flowRefreshTimer: 0,

    spawnQueue: [],
    spawnTimer: 0,

    gunshipCooldown: 0,
    airstrikeCooldown: 0,

    hitstopTimer: 0,
    trauma: 0,
    elapsedTime: 0,
    waveClearDelay: 0,
    nextEntityId: 1,
  };

  spawnInitialCivilians(sim);
  return sim;
}

function spawnInitialCivilians(sim: SimulationState): void {
  const { city } = sim;
  const targetCount = city.initialCivilians;
  let attempts = 0;

  while (sim.civilians.length < targetCount && attempts < targetCount * 12) {
    attempts++;
    const x = 180 + ((attempts * 173 + 97) % (city.worldWidth - 360));
    const y = 140 + ((attempts * 251 + 43) % (city.worldHeight - 280));
    if (
      findBuildingAt(x, y, city.buildings, 14) ||
      isPointInWater(x, y, city.waterBodies, city.roads)
    ) {
      continue;
    }
    // Keep civilians away from immediate outbreak origin spawns (>220px)
    let tooCloseToOrigin = false;
    for (const o of city.outbreakOrigins) {
      if (dist(x, y, o.x, o.y) < 220) {
        tooCloseToOrigin = true;
        break;
      }
    }
    if (tooCloseToOrigin) continue;

    sim.civilians.push({
      id: `civ_${sim.nextEntityId++}`,
      x,
      y,
      vx: 0,
      vy: 0,
      angle: ((attempts * 47) % 360) * (Math.PI / 180),
      hp: 40,
      maxHp: 40,
      speed: 44 + (attempts % 14),
      panicTimer: 0,
      infectionTimer: 0,
      gaitPhase: (attempts * 0.7) % (Math.PI * 2),
      colorSeed: attempts % 6,
      evacuated: false,
      dead: false,
    });
  }
}

export function canPlaceUnitAt(
  sim: SimulationState,
  type: UnitType,
  x: number,
  y: number
): { ok: boolean; reason?: string; onRooftop: boolean } {
  const spec = UNIT_SPECS[type];
  if (x < 32 || x > sim.city.worldWidth - 32 || y < 32 || y > sim.city.worldHeight - 32) {
    return { ok: false, reason: 'Ngoài khu vực tác chiến', onRooftop: false };
  }
  if (isPointInWater(x, y, sim.city.waterBodies, sim.city.roads)) {
    return { ok: false, reason: 'Không thể đặt dưới nước', onRooftop: false };
  }
  const b = findBuildingAt(x, y, sim.city.buildings, 6);
  if (b) {
    if (!spec.canPlaceOnRoof) {
      return { ok: false, reason: 'Chỉ Xạ thủ mới có thể lên mái nhà', onRooftop: false };
    }
    return { ok: true, onRooftop: true };
  }
  // Prevent stacking directly on top of another unit
  for (const u of sim.units) {
    if (u.hp <= 0) continue;
    if (dist(u.x, u.y, x, y) < 28) {
      return { ok: false, reason: 'Quá gần đơn vị khác', onRooftop: false };
    }
  }
  // Prevent blocking exact outbreak origin spawn point
  for (const o of sim.city.outbreakOrigins) {
    if (dist(o.x, o.y, x, y) < 65) {
      return { ok: false, reason: 'Quá gần điểm bùng phát dịch', onRooftop: false };
    }
  }
  return { ok: true, onRooftop: false };
}

export function placeUnit(
  sim: SimulationState,
  type: UnitType,
  x: number,
  y: number
): { ok: boolean; unit?: Unit; reason?: string } {
  if (sim.outcome !== 'none') return { ok: false, reason: 'Trận đấu đã kết thúc' };
  const spec = UNIT_SPECS[type];
  if (sim.budget < spec.cost) {
    return { ok: false, reason: 'Không đủ ngân sách' };
  }
  const check = canPlaceUnitAt(sim, type, x, y);
  if (!check.ok) return { ok: false, reason: check.reason };

  const reinforcedBonus =
    sim.unlockedTech.includes('reinforced_concrete') &&
    (type === 'barricade' || type === 'mg_bunker')
      ? 1.5
      : 1;
  const maxHp = Math.round(spec.maxHp * reinforcedBonus);

  const unit: Unit = {
    id: `u_${sim.nextEntityId++}`,
    type,
    x,
    y,
    targetX: null,
    targetY: null,
    angle: Math.PI, // Facing left toward outbreak origin by default
    hp: maxHp,
    maxHp,
    level: 1,
    cooldown: 0,
    muzzleFlashTimer: 0,
    recoilOffset: 0,
    kills: 0,
    onRooftop: check.onRooftop,
    evacuatedCount: 0,
    gaitPhase: 0,
  };

  sim.budget -= spec.cost;
  sim.units.push(unit);
  sim.selectedUnitId = unit.id;
  refreshFlowFields(sim);
  return { ok: true, unit };
}

export function getUnitUpgradeCost(unit: Unit): number {
  const base = UNIT_SPECS[unit.type].cost;
  return unit.level === 1 ? Math.round(base * 0.8) : Math.round(base * 1.25);
}

export function upgradeUnit(sim: SimulationState, unitId: string): boolean {
  const unit = sim.units.find((u) => u.id === unitId && u.hp > 0);
  if (!unit || unit.level >= 3) return false;
  const cost = getUnitUpgradeCost(unit);
  if (sim.budget < cost) return false;

  sim.budget -= cost;
  unit.level = (unit.level + 1) as 1 | 2 | 3;
  const hpBoost = Math.round(unit.maxHp * 0.3);
  unit.maxHp += hpBoost;
  unit.hp = unit.maxHp;
  return true;
}

export function getUnitSellRefund(unit: Unit): number {
  const base = UNIT_SPECS[unit.type].cost;
  const totalInvested =
    unit.level === 1
      ? base
      : unit.level === 2
        ? base + Math.round(base * 0.8)
        : base + Math.round(base * 0.8) + Math.round(base * 1.25);
  return Math.round(totalInvested * 0.7);
}

export function sellUnit(sim: SimulationState, unitId: string): boolean {
  const idx = sim.units.findIndex((u) => u.id === unitId);
  if (idx === -1) return false;
  const unit = sim.units[idx];
  sim.budget += getUnitSellRefund(unit);
  sim.units.splice(idx, 1);
  if (sim.selectedUnitId === unitId) sim.selectedUnitId = null;
  refreshFlowFields(sim);
  return true;
}

export function issueMoveOrder(
  sim: SimulationState,
  unitId: string,
  tx: number,
  ty: number
): boolean {
  const unit = sim.units.find((u) => u.id === unitId && u.hp > 0);
  if (!unit) return false;
  const spec = UNIT_SPECS[unit.type];
  if (!spec.isMobile) return false;

  if (isPointInWater(tx, ty, sim.city.waterBodies, sim.city.roads)) return false;
  const b = findBuildingAt(tx, ty, sim.city.buildings, 4);
  if (b && !spec.canPlaceOnRoof) {
    const safe = findNearestWalkablePoint(
      tx,
      ty,
      sim.city.buildings,
      sim.city.waterBodies,
      sim.city.roads,
      sim.city.worldWidth,
      sim.city.worldHeight
    );
    unit.targetX = safe.x;
    unit.targetY = safe.y;
  } else {
    unit.targetX = clamp(tx, 36, sim.city.worldWidth - 36);
    unit.targetY = clamp(ty, 36, sim.city.worldHeight - 36);
  }
  return true;
}

export function unlockTechUpgrade(sim: SimulationState, techId: TechUpgradeId): boolean {
  if (sim.unlockedTech.includes(techId)) return false;
  const spec = TECH_UPGRADES.find((t) => t.id === techId);
  if (!spec || sim.commandPoints < spec.cost) return false;

  sim.commandPoints -= spec.cost;
  sim.unlockedTech.push(techId);

  if (techId === 'reinforced_concrete') {
    for (const u of sim.units) {
      if (u.hp > 0 && (u.type === 'barricade' || u.type === 'mg_bunker')) {
        u.maxHp = Math.round(u.maxHp * 1.5);
        u.hp = u.maxHp;
      }
    }
  }
  return true;
}

export function triggerAirSupport(
  sim: SimulationState,
  kind: AirSupportType,
  x: number,
  y: number
): { ok: boolean; reason?: string } {
  if (sim.phase !== 'combat' || sim.outcome !== 'none') {
    return { ok: false, reason: 'Chỉ gọi hỗ trợ khi đang giao tranh' };
  }
  const spec = AIR_SUPPORT_SPECS[kind];
  const cd = kind === 'gunship' ? sim.gunshipCooldown : sim.airstrikeCooldown;
  if (cd > 0) return { ok: false, reason: 'Đang hồi chiêu' };
  if (sim.budget < spec.cost) return { ok: false, reason: 'Không đủ ngân sách' };

  sim.budget -= spec.cost;
  if (kind === 'gunship') {
    sim.gunshipCooldown = spec.cooldown;
    sim.airSupport.push({
      id: `air_${sim.nextEntityId++}`,
      kind: 'gunship',
      x,
      y,
      angle: 0,
      timer: 0,
      duration: 9.0,
      fireCooldown: 0,
      bombsDropped: 0,
      done: false,
    });
  } else {
    sim.airstrikeCooldown = spec.cooldown;
    sim.airSupport.push({
      id: `air_${sim.nextEntityId++}`,
      kind: 'airstrike',
      x,
      y,
      angle: -0.25,
      timer: 0,
      duration: 2.6,
      fireCooldown: 0,
      bombsDropped: 0,
      done: false,
    });
  }
  return { ok: true };
}

export function buildWaveQueue(
  wave: number,
  difficulty: DifficultyId
): Array<{ type: ZombieType; delay: number }> {
  const mult = getDifficultyMultipliers(difficulty).zombieCount;
  const walkers = Math.round((14 + wave * 9) * mult);
  const sprinters = wave >= 1 ? Math.round((2 + wave * 4) * mult) : 0;
  const brutes = wave >= 2 ? Math.round((wave * 1.8) * mult) : 0;
  const spitters = wave >= 3 ? Math.round(((wave - 1) * 2.2) * mult) : 0;

  const queue: Array<{ type: ZombieType; delay: number }> = [];
  const total = walkers + sprinters + brutes + spitters;
  for (let i = 0; i < total; i++) {
    let type: ZombieType = 'walker';
    if (i % 7 === 3 && spitters > 0 && queue.filter((q) => q.type === 'spitter').length < spitters) {
      type = 'spitter';
    } else if (i % 8 === 5 && brutes > 0 && queue.filter((q) => q.type === 'brute').length < brutes) {
      type = 'brute';
    } else if (i % 3 === 1 && queue.filter((q) => q.type === 'sprinter').length < sprinters) {
      type = 'sprinter';
    }
    const baseDelay = Math.max(0.16, 0.52 - wave * 0.055);
    queue.push({ type, delay: i === 0 ? 0.4 : baseDelay });
  }
  return queue;
}

export function startCombatWave(sim: SimulationState): boolean {
  if (sim.phase !== 'planning' && sim.phase !== 'armory') return false;
  if (sim.outcome !== 'none') return false;
  sim.phase = 'combat';
  sim.spawnQueue = buildWaveQueue(sim.wave, sim.difficulty);
  sim.spawnTimer = 0.25;
  sim.waveClearDelay = 0;

  // Replenish a few fleeing civilians each wave so city stays alive
  if (sim.wave > 1) {
    const newCivs = 6;
    for (let i = 0; i < newCivs; i++) {
      const origin = sim.city.outbreakOrigins[i % sim.city.outbreakOrigins.length];
      const safe = findNearestWalkablePoint(
        origin.x + 260 + (i % 3) * 90,
        origin.y + ((i % 2 === 0 ? 1 : -1) * 140),
        sim.city.buildings,
        sim.city.waterBodies,
        sim.city.roads,
        sim.city.worldWidth,
        sim.city.worldHeight
      );
      sim.civilians.push({
        id: `civ_${sim.nextEntityId++}`,
        x: safe.x,
        y: safe.y,
        vx: 0,
        vy: 0,
        angle: 0,
        hp: 40,
        maxHp: 40,
        speed: 46 + (i % 8),
        panicTimer: 2,
        infectionTimer: 0,
        gaitPhase: i,
        colorSeed: i % 6,
        evacuated: false,
        dead: false,
      });
    }
  }
  refreshFlowFields(sim);
  return true;
}

export function spawnZombie(
  sim: SimulationState,
  type: ZombieType,
  x: number,
  y: number
): Zombie {
  const mult = getDifficultyMultipliers(sim.difficulty);
  const waveScale = 1 + (sim.wave - 1) * 0.14;
  let maxHp = 58 * mult.zombieHp * waveScale;
  let speed = 44 * mult.zombieSpeed;
  let radius = 9;
  let damage = 12;
  let reward = 11;

  if (type === 'sprinter') {
    maxHp = 38 * mult.zombieHp * waveScale;
    speed = 86 * mult.zombieSpeed;
    radius = 8.5;
    damage = 14;
    reward = 14;
  } else if (type === 'brute') {
    maxHp = 340 * mult.zombieHp * waveScale;
    speed = 29 * mult.zombieSpeed;
    radius = 15;
    damage = 42;
    reward = 45;
  } else if (type === 'spitter') {
    maxHp = 72 * mult.zombieHp * waveScale;
    speed = 40 * mult.zombieSpeed;
    radius = 10;
    damage = 18;
    reward = 22;
  }

  const z: Zombie = {
    id: `z_${sim.nextEntityId++}`,
    type,
    x,
    y,
    vx: 0,
    vy: 0,
    angle: 0,
    hp: Math.round(maxHp),
    maxHp: Math.round(maxHp),
    speed,
    radius,
    damage,
    attackCooldown: 0,
    windupTimer: 0,
    windupTargetId: null,
    hitFlashTimer: 0,
    gaitPhase: Math.random() * Math.PI * 2,
    koTimer: 0,
    isDead: false,
    reward,
  };
  sim.zombies.push(z);
  return z;
}

export function refreshFlowFields(sim: SimulationState): void {
  updateNavBarricades(sim.navGrid, sim.units);
  const evacTargets: Vec2[] = [...sim.city.evacZones];
  for (const u of sim.units) {
    if (u.hp > 0 && u.type === 'evac_station') {
      evacTargets.push({ x: u.x, y: u.y });
    }
  }
  sim.evacFlowField = computeFlowField(sim.navGrid, evacTargets, false);

  const zombieTargets: Vec2[] = [...sim.city.evacZones];
  for (const u of sim.units) {
    if (u.hp > 0 && u.type !== 'barricade' && !u.onRooftop) {
      zombieTargets.push({ x: u.x, y: u.y });
    }
  }
  sim.zombieFlowField = computeFlowField(sim.navGrid, zombieTargets, true);
}

function getEffectiveUnitStats(sim: SimulationState, u: Unit) {
  const spec = UNIT_SPECS[u.type];
  const lvlMult = 1 + (u.level - 1) * 0.28;
  const opticsMult =
    sim.unlockedTech.includes('extended_optics') &&
    (u.type === 'rifle' || u.type === 'sniper' || u.type === 'mg_bunker')
      ? 1.18
      : 1;
  const apDmgMult = sim.unlockedTech.includes('ap_rounds') ? 1.15 : 1;
  const apPierceBonus = sim.unlockedTech.includes('ap_rounds') ? 0.3 : 0;
  const precisionSplashMult =
    sim.unlockedTech.includes('precision_ordnance') && u.type === 'mortar' ? 1.25 : 1;

  return {
    range: spec.range * (1 + (u.level - 1) * 0.1) * opticsMult,
    damage: spec.damage * lvlMult * apDmgMult,
    fireRate: spec.fireRate * (1 + (u.level - 1) * 0.16),
    splashRadius: spec.splashRadius * precisionSplashMult,
    armorPiercing: Math.min(1, spec.armorPiercing + apPierceBonus),
  };
}

function applyExplosion(
  sim: SimulationState,
  x: number,
  y: number,
  radius: number,
  damage: number,
  armorPiercing: number,
  sourceUnitId: string | undefined,
  collateralFactor: number,
  sounds: SimSoundEvent[]
): void {
  sounds.push({ type: 'explosion', volume: 0.7 });
  sim.trauma = Math.min(1, sim.trauma + 0.32);
  sim.hitstopTimer = Math.max(sim.hitstopTimer, 0.035);
  addDecal(sim, 'scorch', x, y, radius * 0.58, Math.random() * Math.PI * 2);

  // Visual ring + smoke + sparks
  spawnParticle(sim, 'ring', x, y, 0, 0, radius, 0.38, '#fb923c');
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + Math.random() * 0.3;
    const spd = 45 + Math.random() * 140;
    spawnParticle(
      sim,
      i % 3 === 0 ? 'smoke' : 'spark',
      x,
      y,
      Math.cos(a) * spd,
      Math.sin(a) * spd,
      i % 3 === 0 ? 11 : 3.5,
      i % 3 === 0 ? 0.85 : 0.35,
      i % 3 === 0 ? '#334155' : '#f97316'
    );
  }

  for (const z of sim.zombies) {
    if (z.isDead) continue;
    const d = dist(x, y, z.x, z.y);
    if (d <= radius + z.radius) {
      const falloff = 1 - Math.max(0, d - z.radius) / (radius + 1);
      const armorMult = z.type === 'brute' ? 0.45 + 0.55 * armorPiercing : 1;
      const dmg = damage * (0.45 + 0.55 * falloff) * armorMult;
      damageZombie(sim, z, dmg, sourceUnitId, Math.atan2(z.y - y, z.x - x), sounds);
    }
  }

  // Realistic collateral damage to civilians caught in blast radius
  const precisionReduction = sim.unlockedTech.includes('precision_ordnance') ? 0.55 : 1;
  for (const c of sim.civilians) {
    if (c.dead || c.evacuated) continue;
    const d = dist(x, y, c.x, c.y);
    if (d <= radius * 0.85) {
      const dmg = damage * 0.5 * collateralFactor * precisionReduction;
      c.hp -= dmg;
      if (c.hp <= 0) {
        c.dead = true;
        sim.collateralCasualties++;
        sim.civiliansLost++;
        sim.score = Math.max(0, sim.score - 90);
        addDecal(sim, 'blood', c.x, c.y, 12, 0);
      }
    }
  }
}

function damageZombie(
  sim: SimulationState,
  z: Zombie,
  rawDamage: number,
  sourceUnitId: string | undefined,
  hitAngle: number,
  sounds: SimSoundEvent[]
): void {
  if (z.isDead) return;
  z.hp -= rawDamage;
  z.hitFlashTimer = 0.06;
  // Subtle knockback impulse
  const kb = z.type === 'brute' ? 8 : 26;
  z.x += Math.cos(hitAngle) * kb * 0.14;
  z.y += Math.sin(hitAngle) * kb * 0.14;

  for (let i = 0; i < 4; i++) {
    const a = hitAngle + (Math.random() - 0.5) * 0.9;
    const spd = 40 + Math.random() * 80;
    spawnParticle(
      sim,
      'blood',
      z.x,
      z.y,
      Math.cos(a) * spd,
      Math.sin(a) * spd,
      2.6,
      0.32,
      '#991b1b'
    );
  }

  if (z.hp <= 0) {
    z.hp = 0;
    z.isDead = true;
    z.koTimer = 0.36;
    sim.kills++;
    sim.budget += z.reward;
    sim.score += z.reward * 5;
    if (sim.score > sim.bestScore) sim.bestScore = sim.score;
    addDecal(sim, 'blood', z.x, z.y, z.type === 'brute' ? 18 : 11, hitAngle);
    if (sourceUnitId) {
      const u = sim.units.find((unit) => unit.id === sourceUnitId);
      if (u) u.kills++;
    }
    if (z.type === 'brute') {
      sim.hitstopTimer = Math.max(sim.hitstopTimer, 0.045);
      sim.trauma = Math.min(1, sim.trauma + 0.18);
    }
    sounds.push({ type: 'zombie_die', volume: 0.35 });
  }
}

export function stepSimulation(
  sim: SimulationState,
  rawDt: number
): SimSoundEvent[] {
  const sounds: SimSoundEvent[] = [];
  const dt = Math.min(rawDt, 0.05);
  if (dt <= 0 || sim.outcome !== 'none') return sounds;

  sim.elapsedTime += dt;
  sim.trauma = Math.max(0, sim.trauma - dt * 1.45);

  if (sim.gunshipCooldown > 0) sim.gunshipCooldown = Math.max(0, sim.gunshipCooldown - dt);
  if (sim.airstrikeCooldown > 0) sim.airstrikeCooldown = Math.max(0, sim.airstrikeCooldown - dt);

  // Update particles in real dt even during hitstop
  for (let i = 0; i < sim.particles.length; i++) {
    const p = sim.particles[i];
    if (!p.active) continue;
    p.life += dt;
    if (p.life >= p.maxLife) {
      p.active = false;
      continue;
    }
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vx *= 0.92;
    p.vy *= 0.92;
    p.alpha = 1 - p.life / p.maxLife;
  }

  if (sim.hitstopTimer > 0) {
    sim.hitstopTimer = Math.max(0, sim.hitstopTimer - dt);
    return sounds;
  }

  // Periodically refresh street flow fields
  sim.flowRefreshTimer -= dt;
  if (sim.flowRefreshTimer <= 0) {
    sim.flowRefreshTimer = 0.85;
    refreshFlowFields(sim);
  }

  // Spawn queued wave zombies from outbreak origins
  if (sim.phase === 'combat' && sim.spawnQueue.length > 0) {
    sim.spawnTimer -= dt;
    if (sim.spawnTimer <= 0) {
      const next = sim.spawnQueue.shift()!;
      const origins = sim.city.outbreakOrigins;
      const origin = origins[sim.nextEntityId % origins.length];
      const jitterX = (Math.random() - 0.5) * 42;
      const jitterY = (Math.random() - 0.5) * 42;
      const pos = resolveBuildingCollisions(
        origin.x + jitterX,
        origin.y + jitterY,
        12,
        sim.city.buildings,
        sim.city.worldWidth,
        sim.city.worldHeight
      );
      spawnZombie(sim, next.type, pos.x, pos.y);
      sim.spawnTimer = sim.spawnQueue.length > 0 ? sim.spawnQueue[0].delay : 0;
    }
  }

  // Update Units (movement, medic regen, target acquisition & firing)
  const medicsActive = sim.unlockedTech.includes('field_medics');
  for (const u of sim.units) {
    if (u.hp <= 0) continue;
    if (u.muzzleFlashTimer > 0) u.muzzleFlashTimer = Math.max(0, u.muzzleFlashTimer - dt);
    if (u.recoilOffset > 0) u.recoilOffset = Math.max(0, u.recoilOffset - dt * 16);
    if (u.cooldown > 0) u.cooldown = Math.max(0, u.cooldown - dt);
    if (medicsActive && u.hp < u.maxHp) {
      u.hp = Math.min(u.maxHp, u.hp + 4.5 * dt);
    }

    // Mobile unit repositioning
    if (u.targetX !== null && u.targetY !== null) {
      const d = dist(u.x, u.y, u.targetX, u.targetY);
      if (d < 8) {
        u.targetX = null;
        u.targetY = null;
      } else {
        const moveSpd = u.type === 'sniper' ? 76 : 92;
        const a = Math.atan2(u.targetY - u.y, u.targetX - u.x);
        u.angle = lerpAngle(u.angle, a, Math.min(1, dt * 10));
        const nx = u.x + Math.cos(a) * moveSpd * dt;
        const ny = u.y + Math.sin(a) * moveSpd * dt;
        if (!isPointInWater(nx, ny, sim.city.waterBodies, sim.city.roads)) {
          if (u.onRooftop || UNIT_SPECS[u.type].canPlaceOnRoof) {
            const b = findBuildingAt(nx, ny, sim.city.buildings, 2);
            u.onRooftop = b !== null;
            u.x = nx;
            u.y = ny;
          } else {
            const res = resolveBuildingCollisions(
              nx,
              ny,
              12,
              sim.city.buildings,
              sim.city.worldWidth,
              sim.city.worldHeight
            );
            u.x = res.x;
            u.y = res.y;
          }
          u.gaitPhase += moveSpd * dt * 0.16;
        }
      }
    }

    if (sim.phase !== 'combat') continue;
    const spec = UNIT_SPECS[u.type];
    if (spec.fireRate <= 0) continue;

    const eff = getEffectiveUnitStats(sim, u);
    const rangeSq = eff.range * eff.range;

    // Acquire best zombie target in range & LOS
    let bestTarget: Zombie | null = null;
    let bestScore = -Infinity;

    for (const z of sim.zombies) {
      if (z.isDead) continue;
      const d2 = distSq(u.x, u.y, z.x, z.y);
      if (d2 > rangeSq) continue;
      if (u.type !== 'mortar') {
        if (!hasLineOfSight(u.x, u.y, z.x, z.y, sim.city.buildings, u.onRooftop)) {
          continue;
        }
      }
      // Snipers prioritize Brutes/Spitters; others prioritize closest threat
      let priority = -Math.sqrt(d2);
      if (u.type === 'sniper' && (z.type === 'brute' || z.type === 'spitter')) {
        priority += 260;
      }
      if (priority > bestScore) {
        bestScore = priority;
        bestTarget = z;
      }
    }

    if (bestTarget) {
      const targetAngle = Math.atan2(bestTarget.y - u.y, bestTarget.x - u.x);
      u.angle = lerpAngle(u.angle, targetAngle, Math.min(1, dt * 14));

      if (u.cooldown <= 0) {
        u.cooldown = 1 / eff.fireRate;
        u.muzzleFlashTimer = 0.06;
        u.recoilOffset = u.type === 'sniper' ? 5.5 : u.type === 'mortar' ? 6 : 2.5;

        const muzzleX = u.x + Math.cos(u.angle) * 14;
        const muzzleY = u.y + Math.sin(u.angle) * 14;

        if (u.type === 'mortar') {
          sim.projectiles.push({
            id: `p_${sim.nextEntityId++}`,
            kind: 'mortar',
            x: muzzleX,
            y: muzzleY,
            startX: muzzleX,
            startY: muzzleY,
            targetX: bestTarget.x + bestTarget.vx * 0.4,
            targetY: bestTarget.y + bestTarget.vy * 0.4,
            vx: 0,
            vy: 0,
            progress: 0,
            duration: 0.78,
            damage: eff.damage,
            splashRadius: eff.splashRadius,
            armorPiercing: eff.armorPiercing,
            fromUnitId: u.id,
            done: false,
          });
          sounds.push({ type: 'mortar_fire', volume: 0.45 });
        } else {
          const spread = u.type === 'mg_bunker' ? (Math.random() - 0.5) * 0.14 : u.type === 'rifle' ? (Math.random() - 0.5) * 0.06 : 0;
          const fireAngle = u.angle + spread;
          const spd = u.type === 'sniper' ? 1280 : 880;
          sim.projectiles.push({
            id: `p_${sim.nextEntityId++}`,
            kind: u.type === 'sniper' ? 'sniper' : u.type === 'mg_bunker' ? 'mg' : 'bullet',
            x: muzzleX,
            y: muzzleY,
            startX: muzzleX,
            startY: muzzleY,
            targetX: bestTarget.x,
            targetY: bestTarget.y,
            vx: Math.cos(fireAngle) * spd,
            vy: Math.sin(fireAngle) * spd,
            progress: 0,
            duration: 0.9,
            damage: eff.damage,
            splashRadius: 0,
            armorPiercing: eff.armorPiercing,
            fromUnitId: u.id,
            done: false,
          });
          // Eject brass shell casing particle
          const ejectAngle = u.angle + Math.PI * 0.55;
          spawnParticle(
            sim,
            'casing',
            u.x,
            u.y,
            Math.cos(ejectAngle) * (25 + Math.random() * 20),
            Math.sin(ejectAngle) * (25 + Math.random() * 20),
            2,
            0.45,
            '#eab308'
          );
          sounds.push({
            type: u.type === 'sniper' ? 'sniper' : u.type === 'mg_bunker' ? 'mg' : 'rifle',
            volume: 0.25,
          });
        }
      }
    }
  }

  // Update Air Support
  for (const air of sim.airSupport) {
    if (air.done) continue;
    air.timer += dt;
    if (air.kind === 'gunship') {
      const orbitA = air.timer * 1.1;
      const gx = air.x + Math.cos(orbitA) * 145;
      const gy = air.y + Math.sin(orbitA) * 95;
      air.angle = orbitA + Math.PI * 0.5;
      air.fireCooldown -= dt;
      if (air.fireCooldown <= 0) {
        air.fireCooldown = 0.14;
        // Find zombie near gunship target area
        let target: Zombie | null = null;
        let bestD = 320;
        for (const z of sim.zombies) {
          if (z.isDead) continue;
          const d = dist(air.x, air.y, z.x, z.y);
          if (d < bestD) {
            bestD = d;
            target = z;
          }
        }
        if (target) {
          const hitX = target.x + (Math.random() - 0.5) * 20;
          const hitY = target.y + (Math.random() - 0.5) * 20;
          sim.projectiles.push({
            id: `p_${sim.nextEntityId++}`,
            kind: 'mg',
            x: gx,
            y: gy,
            startX: gx,
            startY: gy,
            targetX: hitX,
            targetY: hitY,
            vx: ((hitX - gx) / 0.12),
            vy: ((hitY - gy) / 0.12),
            progress: 0,
            duration: 0.12,
            damage: 42,
            splashRadius: 24,
            armorPiercing: 0.85,
            done: false,
          });
          sounds.push({ type: 'gunship', volume: 0.25 });
        }
      }
      if (air.timer >= air.duration) air.done = true;
    } else {
      // Tactical Airstrike drops 5 sequential heavy bombs along vector
      const bombIndex = Math.floor((air.timer - 0.65) / 0.24);
      if (air.timer >= 0.65 && air.bombsDropped <= bombIndex && air.bombsDropped < 5) {
        const offset = (air.bombsDropped - 2) * 85;
        const bx = clamp(air.x + Math.cos(air.angle) * offset, 40, sim.city.worldWidth - 40);
        const by = clamp(air.y + Math.sin(air.angle) * offset, 40, sim.city.worldHeight - 40);
        air.bombsDropped++;
        applyExplosion(sim, bx, by, 105, 290, 1.0, undefined, 0.85, sounds);
      }
      if (air.timer >= air.duration) air.done = true;
    }
  }
  sim.airSupport = sim.airSupport.filter((a) => !a.done);

  // Update Projectiles
  for (const p of sim.projectiles) {
    if (p.done) continue;
    if (p.kind === 'mortar' || p.kind === 'acid') {
      p.progress += dt / p.duration;
      p.x = p.startX + (p.targetX - p.startX) * p.progress;
      p.y = p.startY + (p.targetY - p.startY) * p.progress;
      if (p.progress >= 1) {
        p.done = true;
        if (p.kind === 'mortar') {
          applyExplosion(
            sim,
            p.targetX,
            p.targetY,
            p.splashRadius,
            p.damage,
            p.armorPiercing,
            p.fromUnitId,
            0.55,
            sounds
          );
        } else {
          // Acid impact on unit/barricade
          spawnParticle(sim, 'ring', p.targetX, p.targetY, 0, 0, 32, 0.35, '#84cc16');
          for (const u of sim.units) {
            if (u.hp <= 0 || u.onRooftop) continue;
            if (dist(u.x, u.y, p.targetX, p.targetY) <= 36) {
              u.hp -= p.damage;
            }
          }
        }
      }
    } else {
      p.duration -= dt;
      if (p.duration <= 0) {
        p.done = true;
        continue;
      }
      const nextX = p.x + p.vx * dt;
      const nextY = p.y + p.vy * dt;

      // Building obstruction stops ground bullets
      if (p.kind !== 'sniper' && findBuildingAt(nextX, nextY, sim.city.buildings, 0)) {
        p.done = true;
        spawnParticle(sim, 'spark', p.x, p.y, -p.vx * 0.1, -p.vy * 0.1, 2.2, 0.2, '#cbd5e1');
        continue;
      }
      p.x = nextX;
      p.y = nextY;

      // Check zombie hit
      for (const z of sim.zombies) {
        if (z.isDead) continue;
        if (distSq(p.x, p.y, z.x, z.y) <= (z.radius + 5) * (z.radius + 5)) {
          p.done = true;
          const armorMult = z.type === 'brute' ? 0.28 + 0.72 * p.armorPiercing : 1;
          damageZombie(
            sim,
            z,
            p.damage * armorMult,
            p.fromUnitId,
            Math.atan2(p.vy, p.vx),
            sounds
          );
          if (p.splashRadius > 0) {
            applyExplosion(sim, p.x, p.y, p.splashRadius, p.damage * 0.6, p.armorPiercing, undefined, 0.2, sounds);
          }
          break;
        }
      }
    }
  }
  sim.projectiles = sim.projectiles.filter((p) => !p.done);

  // Update Civilians (fleeing, evacuation, infection turning)
  const evacSpeedBoost = sim.unlockedTech.includes('rapid_evac') ? 1.25 : 1;
  const evacReward = sim.unlockedTech.includes('rapid_evac') ? 36 : 18;
  for (const c of sim.civilians) {
    if (c.dead || c.evacuated) continue;
    if (c.infectionTimer > 0) {
      c.infectionTimer -= dt;
      if (c.infectionTimer <= 0) {
        c.dead = true;
        sim.civiliansLost++;
        spawnZombie(sim, 'walker', c.x, c.y);
        sounds.push({ type: 'civilian_turn', volume: 0.45 });
      }
      continue;
    }

    // Check Evac Zones & placed Evac Stations
    let evacuatedNow = false;
    for (const ez of sim.city.evacZones) {
      if (dist(c.x, c.y, ez.x, ez.y) < 48) {
        evacuatedNow = true;
        break;
      }
    }
    if (!evacuatedNow) {
      for (const u of sim.units) {
        if (u.hp > 0 && u.type === 'evac_station' && dist(c.x, c.y, u.x, u.y) < 42) {
          evacuatedNow = true;
          u.evacuatedCount++;
          break;
        }
      }
    }
    if (evacuatedNow) {
      c.evacuated = true;
      sim.civiliansEvacuated++;
      sim.budget += evacReward;
      sim.score += 75;
      if (sim.score > sim.bestScore) sim.bestScore = sim.score;
      sounds.push({ type: 'evac', volume: 0.3 });
      continue;
    }

    // Follow street flow-field toward evacuation, repelled by close zombies
    const flow = sampleFlowDirection(sim.navGrid, sim.evacFlowField, c.x, c.y);
    let moveX = flow.x;
    let moveY = flow.y;
    let panicked = false;

    for (const z of sim.zombies) {
      if (z.isDead) continue;
      const d = dist(c.x, c.y, z.x, z.y);
      if (d < 170 && d > 1) {
        panicked = true;
        const awayX = (c.x - z.x) / d;
        const awayY = (c.y - z.y) / d;
        const w = (170 - d) / 170;
        moveX += awayX * w * 1.8;
        moveY += awayY * w * 1.8;
      }
    }

    const len = Math.hypot(moveX, moveY);
    if (len > 0.01) {
      const spd = c.speed * (panicked ? 1.48 : 0.72) * evacSpeedBoost;
      c.vx = (moveX / len) * spd;
      c.vy = (moveY / len) * spd;
      c.angle = lerpAngle(c.angle, Math.atan2(c.vy, c.vx), Math.min(1, dt * 8));
      const next = resolveBuildingCollisions(
        c.x + c.vx * dt,
        c.y + c.vy * dt,
        7,
        sim.city.buildings,
        sim.city.worldWidth,
        sim.city.worldHeight
      );
      if (!isPointInWater(next.x, next.y, sim.city.waterBodies, sim.city.roads)) {
        c.x = next.x;
        c.y = next.y;
      }
      c.gaitPhase += spd * dt * 0.18;
    }
  }

  // Update Zombies with Attack Token Pool & 4 Distinct Behavior Policies
  let activeAttackTokens = 5;
  for (const z of sim.zombies) {
    if (z.isDead) {
      z.koTimer -= dt;
      continue;
    }
    if (z.hitFlashTimer > 0) z.hitFlashTimer = Math.max(0, z.hitFlashTimer - dt);
    if (z.attackCooldown > 0) z.attackCooldown = Math.max(0, z.attackCooldown - dt);

    // Find closest direct ground target (civilian or non-rooftop unit/barricade)
    let targetUnit: Unit | null = null;
    let targetUnitDist = Infinity;
    for (const u of sim.units) {
      if (u.hp <= 0 || u.onRooftop || u.type === 'evac_station') continue;
      const d = dist(z.x, z.y, u.x, u.y);
      if (d < targetUnitDist) {
        targetUnitDist = d;
        targetUnit = u;
      }
    }

    let targetCiv: Civilian | null = null;
    let targetCivDist = Infinity;
    for (const c of sim.civilians) {
      if (c.dead || c.evacuated || c.infectionTimer > 0) continue;
      const d = dist(z.x, z.y, c.x, c.y);
      if (d < targetCivDist) {
        targetCivDist = d;
        targetCiv = c;
      }
    }

    // Spitter ranged behavior (keeps 170-240px distance & telegraphs acid lob)
    if (z.type === 'spitter' && targetUnit && targetUnitDist < 245 && hasLineOfSight(z.x, z.y, targetUnit.x, targetUnit.y, sim.city.buildings)) {
      z.angle = lerpAngle(z.angle, Math.atan2(targetUnit.y - z.y, targetUnit.x - z.x), dt * 8);
      if (z.windupTimer > 0) {
        z.windupTimer -= dt;
        if (z.windupTimer <= 0) {
          sim.projectiles.push({
            id: `p_${sim.nextEntityId++}`,
            kind: 'acid',
            x: z.x,
            y: z.y,
            startX: z.x,
            startY: z.y,
            targetX: targetUnit.x,
            targetY: targetUnit.y,
            vx: 0,
            vy: 0,
            progress: 0,
            duration: 0.65,
            damage: z.damage,
            splashRadius: 34,
            armorPiercing: 1,
            done: false,
          });
          z.attackCooldown = 3.2;
        }
        continue;
      } else if (z.attackCooldown <= 0) {
        z.windupTimer = 0.55;
        z.windupTargetId = targetUnit.id;
        continue;
      }
      if (targetUnitDist > 155) {
        // Hold firing position
        continue;
      }
    }

    // Melee strike against barricade / unit
    if (targetUnit && targetUnitDist <= z.radius + (targetUnit.type === 'barricade' ? 24 : 16)) {
      z.angle = lerpAngle(z.angle, Math.atan2(targetUnit.y - z.y, targetUnit.x - z.x), dt * 10);
      if (z.type === 'brute') {
        if (z.windupTimer > 0) {
          z.windupTimer -= dt;
          if (z.windupTimer <= 0) {
            targetUnit.hp -= z.damage;
            z.attackCooldown = 1.45;
            spawnParticle(sim, 'debris', targetUnit.x, targetUnit.y, 0, 0, 8, 0.35, '#94a3b8');
          }
          continue;
        } else if (z.attackCooldown <= 0) {
          z.windupTimer = 0.45;
          continue;
        }
      } else if (z.attackCooldown <= 0 && activeAttackTokens > 0) {
        activeAttackTokens--;
        targetUnit.hp -= z.damage;
        z.attackCooldown = 0.95;
        spawnParticle(sim, 'spark', targetUnit.x, targetUnit.y, (Math.random() - 0.5) * 40, (Math.random() - 0.5) * 40, 2.5, 0.2, '#f87171');
      }
      continue;
    }

    // Infect caught civilian
    if (targetCiv && targetCivDist <= z.radius + 11) {
      targetCiv.infectionTimer = 1.4;
      z.attackCooldown = 1.0;
      spawnParticle(sim, 'blood', targetCiv.x, targetCiv.y, 0, 0, 4, 0.35, '#dc2626');
      continue;
    }

    // Movement policy per archetype
    let dirX = 0;
    let dirY = 0;
    const seekCiv = targetCiv && targetCivDist < 230 && hasLineOfSight(z.x, z.y, targetCiv.x, targetCiv.y, sim.city.buildings);
    const seekUnit = targetUnit && targetUnitDist < 240 && hasLineOfSight(z.x, z.y, targetUnit.x, targetUnit.y, sim.city.buildings);

    if (seekCiv && (!seekUnit || targetCivDist < targetUnitDist)) {
      const a = Math.atan2(targetCiv!.y - z.y, targetCiv!.x - z.x);
      dirX = Math.cos(a);
      dirY = Math.sin(a);
    } else if (seekUnit) {
      const a = Math.atan2(targetUnit!.y - z.y, targetUnit!.x - z.x);
      dirX = Math.cos(a);
      dirY = Math.sin(a);
    } else {
      const flow = sampleFlowDirection(sim.navGrid, sim.zombieFlowField, z.x, z.y);
      dirX = flow.x;
      dirY = flow.y;
    }

    // Soft separation from neighboring zombies so hordes spread organically across road width
    for (let j = 0; j < sim.zombies.length; j++) {
      const oz = sim.zombies[j];
      if (oz === z || oz.isDead) continue;
      const dx = z.x - oz.x;
      const dy = z.y - oz.y;
      const d2 = dx * dx + dy * dy;
      const minD = z.radius + oz.radius + 2;
      if (d2 > 0.01 && d2 < minD * minD) {
        const d = Math.sqrt(d2);
        dirX += (dx / d) * 0.45;
        dirY += (dy / d) * 0.45;
      }
    }

    const len = Math.hypot(dirX, dirY);
    if (len > 0.01) {
      // Sprinter bursts faster when charging straight along street
      const spdMult = z.type === 'sprinter' && (seekCiv || seekUnit) ? 1.22 : 1.0;
      const spd = z.speed * spdMult;
      z.vx = (dirX / len) * spd;
      z.vy = (dirY / len) * spd;
      z.angle = lerpAngle(z.angle, Math.atan2(z.vy, z.vx), Math.min(1, dt * 8));

      const next = resolveBuildingCollisions(
        z.x + z.vx * dt,
        z.y + z.vy * dt,
        z.radius,
        sim.city.buildings,
        sim.city.worldWidth,
        sim.city.worldHeight
      );
      if (!isPointInWater(next.x, next.y, sim.city.waterBodies, sim.city.roads)) {
        z.x = next.x;
        z.y = next.y;
      }
      z.gaitPhase += spd * dt * 0.16;
    }
  }

  // Remove finished KO zombies and destroyed units
  const hadDestroyedBlockingUnit = sim.units.some(
    (u) => u.hp <= 0 && (u.type === 'barricade' || u.type === 'mg_bunker')
  );
  sim.zombies = sim.zombies.filter((z) => !(z.isDead && z.koTimer <= 0));
  sim.units = sim.units.filter((u) => u.hp > 0);
  if (hadDestroyedBlockingUnit) refreshFlowFields(sim);

  // Check Wave Clear & Victory / Defeat conditions
  const aliveZombies = sim.zombies.filter((z) => !z.isDead).length;
  const civiliansAlive = sim.civilians.filter((c) => !c.dead && !c.evacuated).length;

  // Defeat condition: Zero civilians saved & zero alive, OR all defense units destroyed with insufficient budget to deploy even a rifle squad while zombies remain
  if (civiliansAlive === 0 && sim.civiliansEvacuated === 0 && sim.civiliansLost > 0) {
    sim.outcome = 'defeat';
    sim.defeatReason = 'Toàn bộ dân thường trong khu vực đã thiệt mạng hoặc bị lây nhiễm.';
    sounds.push({ type: 'defeat', volume: 0.7 });
    return sounds;
  }

  const activeDefenseUnits = sim.units.filter(
    (u) => u.type !== 'barricade' && u.type !== 'evac_station'
  ).length;
  if (
    sim.phase === 'combat' &&
    activeDefenseUnits === 0 &&
    sim.budget < UNIT_SPECS.rifle.cost &&
    (aliveZombies > 0 || sim.spawnQueue.length > 0) &&
    sim.airSupport.length === 0
  ) {
    sim.outcome = 'defeat';
    sim.defeatReason = 'Toàn bộ lực lượng phòng thủ đã thất thủ và ngân sách đã cạn kiệt.';
    sounds.push({ type: 'defeat', volume: 0.7 });
    return sounds;
  }

  if (sim.phase === 'combat' && sim.spawnQueue.length === 0 && aliveZombies === 0) {
    sim.waveClearDelay += dt;
    if (sim.waveClearDelay >= 1.1) {
      if (sim.wave >= sim.maxWaves) {
        // Wave 5 cleared -> Victory!
        sim.score += sim.civiliansEvacuated * 40 + civiliansAlive * 25;
        if (sim.score > sim.bestScore) sim.bestScore = sim.score;
        sim.outcome = 'victory';
        sounds.push({ type: 'victory', volume: 0.8 });
      } else {
        sim.wave++;
        sim.budget += 180 + sim.wave * 35;
        sim.commandPoints += 1;
        sim.phase = 'armory';
      }
    }
  }

  return sounds;
}

export function getSnapshot(sim: SimulationState): GameSnapshot {
  const civiliansAlive = sim.civilians.filter((c) => !c.dead && !c.evacuated).length;
  const zombiesRemaining =
    sim.spawnQueue.length + sim.zombies.filter((z) => !z.isDead).length;

  return {
    cityId: sim.city.id,
    cityName: sim.city.name,
    difficulty: sim.difficulty,
    phase: sim.phase,
    wave: sim.wave,
    maxWaves: sim.maxWaves,
    budget: Math.round(sim.budget),
    commandPoints: sim.commandPoints,
    score: Math.round(sim.score),
    bestScore: Math.round(sim.bestScore),
    kills: sim.kills,
    civiliansAlive,
    civiliansEvacuated: sim.civiliansEvacuated,
    civiliansLost: sim.civiliansLost,
    collateralCasualties: sim.collateralCasualties,
    initialCivilians: sim.city.initialCivilians,
    zombiesRemaining,
    gunshipCooldown: Number(sim.gunshipCooldown.toFixed(1)),
    airstrikeCooldown: Number(sim.airstrikeCooldown.toFixed(1)),
    outcome: sim.outcome,
    defeatReason: sim.defeatReason,
    unlockedTech: [...sim.unlockedTech],
    selectedUnitId: sim.selectedUnitId,
  };
}
