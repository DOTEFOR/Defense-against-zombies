export type GameScreenState = 'title' | 'playing' | 'paused' | 'gameover';
export type WavePhase = 'planning' | 'combat' | 'armory';
export type DifficultyId = 'standard' | 'tactical' | 'nightmare';

export type UnitType =
  | 'rifle'
  | 'sniper'
  | 'mg_bunker'
  | 'mortar'
  | 'barricade'
  | 'evac_station';

export type AirSupportType = 'gunship' | 'airstrike';

export type ZombieType = 'walker' | 'sprinter' | 'brute' | 'spitter';

export interface Vec2 {
  x: number;
  y: number;
}

export interface Building {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  heightLevel: 1 | 2 | 3; // 1 = low (1-2 floors), 2 = mid, 3 = high-rise
  roofStyle: 'concrete' | 'tile' | 'industrial' | 'glass';
  roofSeed: number;
}

export interface RoadSegment {
  id: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
  kind: 'avenue' | 'street' | 'alley' | 'bridge';
  name?: string;
}

export interface ParkZone {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  trees: Array<{ x: number; y: number; r: number }>;
}

export interface WaterBody {
  id: string;
  points: Vec2[];
}

export interface CityMap {
  id: string;
  name: string;
  subtitle: string;
  worldWidth: number;
  worldHeight: number;
  buildings: Building[];
  roads: RoadSegment[];
  parks: ParkZone[];
  waterBodies: WaterBody[];
  outbreakOrigins: Vec2[];
  evacZones: Vec2[];
  initialCivilians: number;
  isCustomOsm?: boolean;
}

export interface UnitSpec {
  type: UnitType;
  hotkey: string;
  name: string;
  shortName: string;
  role: string;
  cost: number;
  maxHp: number;
  range: number;
  fireRate: number; // shots per second (0 for passive structures)
  damage: number;
  splashRadius: number;
  isMobile: boolean;
  canPlaceOnRoof: boolean;
  blocksZombies: boolean;
  armorPiercing: number; // 0..1 multiplier against armored brute
}

export interface Unit {
  id: string;
  type: UnitType;
  x: number;
  y: number;
  targetX: number | null;
  targetY: number | null;
  angle: number;
  hp: number;
  maxHp: number;
  level: 1 | 2 | 3;
  cooldown: number;
  muzzleFlashTimer: number;
  recoilOffset: number;
  kills: number;
  onRooftop: boolean;
  evacuatedCount: number;
  gaitPhase: number;
}

export interface Zombie {
  id: string;
  type: ZombieType;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  speed: number;
  radius: number;
  damage: number;
  attackCooldown: number;
  windupTimer: number; // telegraph windup before heavy slam / spit
  windupTargetId: string | null;
  hitFlashTimer: number;
  gaitPhase: number;
  koTimer: number; // >0 means dying / toppling animation
  isDead: boolean;
  reward: number;
}

export interface Civilian {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  speed: number;
  panicTimer: number;
  infectionTimer: number; // >0 if bitten and turning
  gaitPhase: number;
  colorSeed: number;
  evacuated: boolean;
  dead: boolean;
}

export interface Projectile {
  id: string;
  kind: 'bullet' | 'sniper' | 'mg' | 'mortar' | 'acid';
  x: number;
  y: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  vx: number;
  vy: number;
  progress: number; // 0..1 for arced mortar/acid
  duration: number;
  damage: number;
  splashRadius: number;
  armorPiercing: number;
  fromUnitId?: string;
  done: boolean;
}

export interface AirSupportOrder {
  id: string;
  kind: AirSupportType;
  x: number;
  y: number;
  angle: number;
  timer: number;
  duration: number;
  fireCooldown: number;
  bombsDropped: number;
  done: boolean;
}

export interface Particle {
  active: boolean;
  kind: 'spark' | 'blood' | 'smoke' | 'debris' | 'ring' | 'acid' | 'casing';
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  color: string;
  alpha: number;
}

export interface Decal {
  kind: 'blood' | 'scorch' | 'rubble';
  x: number;
  y: number;
  radius: number;
  angle: number;
  alpha: number;
}

export type TechUpgradeId =
  | 'ap_rounds'
  | 'reinforced_concrete'
  | 'rapid_evac'
  | 'precision_ordnance'
  | 'extended_optics'
  | 'field_medics';

export interface TechUpgradeSpec {
  id: TechUpgradeId;
  name: string;
  desc: string;
  cost: number;
}

export interface GameSnapshot {
  cityId: string;
  cityName: string;
  difficulty: DifficultyId;
  phase: WavePhase;
  wave: number;
  maxWaves: number;
  budget: number;
  commandPoints: number;
  score: number;
  bestScore: number;
  kills: number;
  civiliansAlive: number;
  civiliansEvacuated: number;
  civiliansLost: number;
  collateralCasualties: number;
  initialCivilians: number;
  zombiesRemaining: number;
  gunshipCooldown: number;
  airstrikeCooldown: number;
  outcome: 'none' | 'victory' | 'defeat';
  defeatReason?: string;
  unlockedTech: TechUpgradeId[];
  selectedUnitId: string | null;
}

export const UNIT_SPECS: Record<UnitType, UnitSpec> = {
  rifle: {
    type: 'rifle',
    hotkey: '1',
    name: 'Bộ binh Súng trường',
    shortName: 'Bộ binh',
    role: 'Cơ động · Bắn tự động tầm trung',
    cost: 120,
    maxHp: 140,
    range: 210,
    fireRate: 3.4,
    damage: 18,
    splashRadius: 0,
    isMobile: true,
    canPlaceOnRoof: false,
    blocksZombies: false,
    armorPiercing: 0.35,
  },
  sniper: {
    type: 'sniper',
    hotkey: '2',
    name: 'Xạ thủ Bắn tỉa',
    shortName: 'Bắn tỉa',
    role: 'Đặt mái nhà · Xuyên giáp tầm xa',
    cost: 210,
    maxHp: 90,
    range: 460,
    fireRate: 0.65,
    damage: 125,
    splashRadius: 0,
    isMobile: true,
    canPlaceOnRoof: true,
    blocksZombies: false,
    armorPiercing: 1.0,
  },
  mg_bunker: {
    type: 'mg_bunker',
    hotkey: '3',
    name: 'Ụ Súng máy',
    shortName: 'Ụ Súng máy',
    role: 'Chốt chặn · Hỏa lực áp chế dày đặc',
    cost: 260,
    maxHp: 320,
    range: 250,
    fireRate: 8.5,
    damage: 13,
    splashRadius: 0,
    isMobile: false,
    canPlaceOnRoof: false,
    blocksZombies: true,
    armorPiercing: 0.45,
  },
  mortar: {
    type: 'mortar',
    hotkey: '4',
    name: 'Tổ Súng cối',
    shortName: 'Súng cối',
    role: 'Bắn cầu vồng vượt nhà · Nổ diện rộng',
    cost: 340,
    maxHp: 130,
    range: 520,
    fireRate: 0.34,
    damage: 145,
    splashRadius: 72,
    isMobile: false,
    canPlaceOnRoof: false,
    blocksZombies: false,
    armorPiercing: 0.85,
  },
  barricade: {
    type: 'barricade',
    hotkey: '5',
    name: 'Rào chắn Bê tông',
    shortName: 'Rào chắn',
    role: 'Chặn đường · Ép hướng đàn zombie',
    cost: 65,
    maxHp: 560,
    range: 0,
    fireRate: 0,
    damage: 0,
    splashRadius: 0,
    isMobile: false,
    canPlaceOnRoof: false,
    blocksZombies: true,
    armorPiercing: 0,
  },
  evac_station: {
    type: 'evac_station',
    hotkey: '6',
    name: 'Trạm Sơ tán',
    shortName: 'Trạm Sơ tán',
    role: 'Thu gom dân thường · Thưởng ngân sách',
    cost: 160,
    maxHp: 260,
    range: 110,
    fireRate: 0,
    damage: 0,
    splashRadius: 0,
    isMobile: false,
    canPlaceOnRoof: false,
    blocksZombies: false,
    armorPiercing: 0,
  },
};

export const TECH_UPGRADES: TechUpgradeSpec[] = [
  {
    id: 'ap_rounds',
    name: 'Đạn Xuyên giáp AP',
    desc: '+30% sát thương xuyên giáp lên Khổng lồ & tăng 15% sát thương súng.',
    cost: 1,
  },
  {
    id: 'reinforced_concrete',
    name: 'Bê tông Cốt thép',
    desc: '+50% độ bền cho Rào chắn & Ụ Súng máy (hồi phục đầy máu ngay).',
    cost: 1,
  },
  {
    id: 'extended_optics',
    name: 'Kính ngắm Quang học',
    desc: '+18% tầm bắn cho Xạ thủ, Bộ binh và Ụ Súng máy.',
    cost: 1,
  },
  {
    id: 'precision_ordnance',
    name: 'Đạn Pháo Chính xác',
    desc: '-45% thiệt hại dân sự từ Cối & Không kích, +25% bán kính nổ.',
    cost: 1,
  },
  {
    id: 'rapid_evac',
    name: 'Hành lang Sơ tán Nhanh',
    desc: 'Dân thường chạy nhanh hơn +25% và thưởng thêm $18 mỗi người thoát.',
    cost: 1,
  },
  {
    id: 'field_medics',
    name: 'Quân y Chiến trường',
    desc: 'Tự động sửa chữa & hồi máu chậm cho mọi đơn vị sau mỗi giây.',
    cost: 1,
  },
];

export const AIR_SUPPORT_SPECS: Record<
  AirSupportType,
  { name: string; hotkey: string; cost: number; cooldown: number; desc: string }
> = {
  gunship: {
    name: 'Trực thăng AH-64',
    hotkey: 'Q',
    cost: 220,
    cooldown: 22,
    desc: 'Quần thảo 9 giây, bắn pháo 30mm chính xác ít gây thương vong dân sự.',
  },
  airstrike: {
    name: 'Không kích Chiến thuật',
    hotkey: 'E',
    cost: 320,
    cooldown: 32,
    desc: 'Thả chuỗi bom dọc tuyến đường — hủy diệt đàn lớn, nguy cơ trúng dân thường.',
  },
};
