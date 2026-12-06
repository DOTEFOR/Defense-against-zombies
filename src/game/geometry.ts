import { Building, RoadSegment, Unit, Vec2, WaterBody } from './types';

export function distSq(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return dx * dx + dy * dy;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function lerpAngle(a: number, b: number, t: number): number {
  const diff = normalizeAngle(b - a);
  return a + diff * t;
}

export function pointInRect(
  px: number,
  py: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  pad = 0
): boolean {
  return (
    px >= rx - pad &&
    px <= rx + rw + pad &&
    py >= ry - pad &&
    py <= ry + rh + pad
  );
}

export function pointToSegmentDistance(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { dist: number; cx: number; cy: number } {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const lenSq = vx * vx + vy * vy;
  if (lenSq === 0) {
    return { dist: Math.hypot(px - x1, py - y1), cx: x1, cy: y1 };
  }
  const t = clamp(((px - x1) * vx + (py - y1) * vy) / lenSq, 0, 1);
  const cx = x1 + t * vx;
  const cy = y1 + t * vy;
  return { dist: Math.hypot(px - cx, py - cy), cx, cy };
}

/**
 * Liang-Barsky line segment vs axis-aligned rectangle intersection test.
 */
export function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): boolean {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let t0 = 0;
  let t1 = 1;

  const p = [-dx, dx, -dy, dy];
  const q = [x1 - rx, rx + rw - x1, y1 - ry, ry + rh - y1];

  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-8) {
      if (q[i] < 0) return false;
    } else {
      const r = q[i] / p[i];
      if (p[i] < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

export function pointInPolygon(px: number, py: number, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isPointOnBridge(px: number, py: number, roads: RoadSegment[]): boolean {
  for (const r of roads) {
    if (r.kind !== 'bridge') continue;
    const { dist: d } = pointToSegmentDistance(px, py, r.x1, r.y1, r.x2, r.y2);
    if (d <= r.width * 0.6) return true;
  }
  return false;
}

export function isPointInWater(
  px: number,
  py: number,
  waterBodies: WaterBody[],
  roads: RoadSegment[]
): boolean {
  if (isPointOnBridge(px, py, roads)) return false;
  for (const w of waterBodies) {
    if (pointInPolygon(px, py, w.points)) return true;
  }
  return false;
}

export function findBuildingAt(
  px: number,
  py: number,
  buildings: Building[],
  pad = 0
): Building | null {
  for (const b of buildings) {
    if (pointInRect(px, py, b.x, b.y, b.w, b.h, pad)) return b;
  }
  return null;
}

/**
 * Checks whether an observer at (x1, y1) has direct line-of-sight to (x2, y2).
 * Rooftop units (e.g. Snipers on buildings) ignore low/mid buildings along the ray,
 * only blocked by high-rise buildings (heightLevel === 3) other than the one they stand on.
 */
export function hasLineOfSight(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  buildings: Building[],
  fromRooftop = false
): boolean {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);

  for (const b of buildings) {
    if (b.x > maxX || b.x + b.w < minX || b.y > maxY || b.y + b.h < minY) continue;
    if (fromRooftop) {
      if (pointInRect(x1, y1, b.x, b.y, b.w, b.h, 2)) continue;
      if (b.heightLevel < 3) continue;
    }
    if (segmentIntersectsRect(x1, y1, x2, y2, b.x, b.y, b.w, b.h)) {
      return false;
    }
  }
  return true;
}

/**
 * Resolves circle vs building AABB collision, pushing the actor gently out onto the sidewalk.
 */
export function resolveBuildingCollisions(
  x: number,
  y: number,
  radius: number,
  buildings: Building[],
  worldW: number,
  worldH: number
): Vec2 {
  let nx = clamp(x, radius + 8, worldW - radius - 8);
  let ny = clamp(y, radius + 8, worldH - radius - 8);

  for (const b of buildings) {
    const closestX = clamp(nx, b.x, b.x + b.w);
    const closestY = clamp(ny, b.y, b.y + b.h);
    const dx = nx - closestX;
    const dy = ny - closestY;
    const dSq = dx * dx + dy * dy;

    if (dSq < radius * radius) {
      if (dSq > 1e-4) {
        const d = Math.sqrt(dSq);
        const push = radius - d;
        nx += (dx / d) * push;
        ny += (dy / d) * push;
      } else {
        // Inside rect center fallback: push toward nearest edge
        const left = nx - b.x;
        const right = b.x + b.w - nx;
        const top = ny - b.y;
        const bottom = b.y + b.h - ny;
        const m = Math.min(left, right, top, bottom);
        if (m === left) nx = b.x - radius;
        else if (m === right) nx = b.x + b.w + radius;
        else if (m === top) ny = b.y - radius;
        else ny = b.y + b.h + radius;
      }
    }
  }
  return { x: nx, y: ny };
}

/**
 * Lightweight 2D Navigation Grid & Flow Field for realistic street routing around buildings & water.
 */
export interface NavGrid {
  cellSize: number;
  cols: number;
  rows: number;
  blocked: Uint8Array; // 1 = building or water, 0 = walkable street/park
  barricadeCost: Uint8Array; // >0 = barricade/bunker slowing/blocking path
}

export function buildNavGrid(
  worldW: number,
  worldH: number,
  buildings: Building[],
  waterBodies: WaterBody[],
  roads: RoadSegment[],
  cellSize = 40
): NavGrid {
  const cols = Math.ceil(worldW / cellSize);
  const rows = Math.ceil(worldH / cellSize);
  const blocked = new Uint8Array(cols * rows);
  const barricadeCost = new Uint8Array(cols * rows);

  for (let r = 0; r < rows; r++) {
    const cy = r * cellSize + cellSize * 0.5;
    for (let c = 0; c < cols; c++) {
      const cx = c * cellSize + cellSize * 0.5;
      const idx = r * cols + c;
      if (
        findBuildingAt(cx, cy, buildings, -4) !== null ||
        isPointInWater(cx, cy, waterBodies, roads)
      ) {
        blocked[idx] = 1;
      }
    }
  }

  return { cellSize, cols, rows, blocked, barricadeCost };
}

export function updateNavBarricades(grid: NavGrid, units: Unit[]): void {
  grid.barricadeCost.fill(0);
  for (const u of units) {
    if (u.hp <= 0) continue;
    if (u.type === 'barricade' || u.type === 'mg_bunker') {
      const c = clamp(Math.floor(u.x / grid.cellSize), 0, grid.cols - 1);
      const r = clamp(Math.floor(u.y / grid.cellSize), 0, grid.rows - 1);
      grid.barricadeCost[r * grid.cols + c] = u.type === 'barricade' ? 6 : 4;
    }
  }
}

/**
 * Computes a fast BFS distance field from a list of target points.
 * Used so civilians flee smoothly around city blocks to Evac Zones,
 * and zombies funnel through city streets toward targets/barricades.
 */
export function computeFlowField(
  grid: NavGrid,
  targets: Vec2[],
  respectBarricades: boolean
): Float32Array {
  const { cols, rows, blocked, barricadeCost, cellSize } = grid;
  const distField = new Float32Array(cols * rows);
  distField.fill(1e6);

  const queue: number[] = [];
  for (const t of targets) {
    const c = clamp(Math.floor(t.x / cellSize), 0, cols - 1);
    const r = clamp(Math.floor(t.y / cellSize), 0, rows - 1);
    const idx = r * cols + c;
    if (blocked[idx] === 0 && distField[idx] > 0) {
      distField[idx] = 0;
      queue.push(idx);
    }
  }

  // Simple priority-like 4/8-neighbor relaxation queue
  let head = 0;
  const dirs = [
    [-1, 0, 1],
    [1, 0, 1],
    [0, -1, 1],
    [0, 1, 1],
    [-1, -1, 1.414],
    [1, -1, 1.414],
    [-1, 1, 1.414],
    [1, 1, 1.414],
  ];

  while (head < queue.length) {
    const curr = queue[head++];
    const cr = Math.floor(curr / cols);
    const cc = curr % cols;
    const baseDist = distField[curr];

    for (const [dc, dr, step] of dirs) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const nidx = nr * cols + nc;
      if (blocked[nidx] === 1) continue;
      // Prevent diagonal corner cutting through buildings
      if (dc !== 0 && dr !== 0) {
        if (blocked[cr * cols + nc] === 1 || blocked[nr * cols + cc] === 1) {
          continue;
        }
      }
      const extra = respectBarricades ? barricadeCost[nidx] * 2.5 : 0;
      const nd = baseDist + step + extra;
      if (nd < distField[nidx]) {
        distField[nidx] = nd;
        queue.push(nidx);
      }
    }
  }
  return distField;
}

export function sampleFlowDirection(
  grid: NavGrid,
  flowField: Float32Array,
  x: number,
  y: number
): Vec2 {
  const { cols, rows, cellSize } = grid;
  const c = clamp(Math.floor(x / cellSize), 0, cols - 1);
  const r = clamp(Math.floor(y / cellSize), 0, rows - 1);
  let bestVal = flowField[r * cols + c];
  let bestDx = 0;
  let bestDy = 0;

  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dc === 0 && dr === 0) continue;
      const nc = c + dc;
      const nr = r + dr;
      if (nc < 0 || nc >= cols || nr < 0 || nr >= rows) continue;
      const v = flowField[nr * cols + nc];
      if (v < bestVal) {
        bestVal = v;
        bestDx = dc;
        bestDy = dr;
      }
    }
  }
  const len = Math.hypot(bestDx, bestDy);
  if (len < 1e-4) return { x: 0, y: 0 };
  return { x: bestDx / len, y: bestDy / len };
}

export function findNearestWalkablePoint(
  x: number,
  y: number,
  buildings: Building[],
  waterBodies: WaterBody[],
  roads: RoadSegment[],
  worldW: number,
  worldH: number
): Vec2 {
  const cx = clamp(x, 40, worldW - 40);
  const cy = clamp(y, 40, worldH - 40);
  if (
    !findBuildingAt(cx, cy, buildings, 14) &&
    !isPointInWater(cx, cy, waterBodies, roads)
  ) {
    return { x: cx, y: cy };
  }
  for (let r = 24; r <= 300; r += 24) {
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
      const tx = clamp(cx + Math.cos(a) * r, 40, worldW - 40);
      const ty = clamp(cy + Math.sin(a) * r, 40, worldH - 40);
      if (
        !findBuildingAt(tx, ty, buildings, 14) &&
        !isPointInWater(tx, ty, waterBodies, roads)
      ) {
        return { x: tx, y: ty };
      }
    }
  }
  return { x: cx, y: cy };
}
