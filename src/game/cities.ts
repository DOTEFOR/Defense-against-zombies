import { Building, CityMap, ParkZone, RoadSegment, Vec2, WaterBody } from './types';
import { findBuildingAt, isPointInWater } from './geometry';

export const WORLD_W = 2400;
export const WORLD_H = 1500;

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function generateTreesInPark(
  x: number,
  y: number,
  w: number,
  h: number,
  rand: () => number
): Array<{ x: number; y: number; r: number }> {
  const trees: Array<{ x: number; y: number; r: number }> = [];
  const count = Math.floor((w * h) / 4800);
  for (let i = 0; i < count; i++) {
    trees.push({
      x: x + 20 + rand() * Math.max(10, w - 40),
      y: y + 20 + rand() * Math.max(10, h - 40),
      r: 12 + rand() * 11,
    });
  }
  return trees;
}

function populateCityBlocks(
  colsX: number[],
  rowsY: number[],
  roadWidthsX: number[],
  roadWidthsY: number[],
  waterBodies: WaterBody[],
  roads: RoadSegment[],
  parkCoords: Set<string>,
  seed: number,
  highRiseBias = 0.35
): { buildings: Building[]; parks: ParkZone[] } {
  const rand = seededRandom(seed);
  const buildings: Building[] = [];
  const parks: ParkZone[] = [];
  let bIdx = 0;

  for (let r = 0; r < rowsY.length - 1; r++) {
    const topRoad = roadWidthsY[r] / 2 + 12;
    const botRoad = roadWidthsY[r + 1] / 2 + 12;
    const blockY = rowsY[r] + topRoad;
    const blockH = rowsY[r + 1] - botRoad - blockY;
    if (blockH < 48) continue;

    for (let c = 0; c < colsX.length - 1; c++) {
      const leftRoad = roadWidthsX[c] / 2 + 12;
      const rightRoad = roadWidthsX[c + 1] / 2 + 12;
      const blockX = colsX[c] + leftRoad;
      const blockW = colsX[c + 1] - rightRoad - blockX;
      if (blockW < 48) continue;

      const cx = blockX + blockW / 2;
      const cy = blockY + blockH / 2;
      if (isPointInWater(cx, cy, waterBodies, roads)) continue;

      const key = `${c},${r}`;
      if (parkCoords.has(key)) {
        parks.push({
          id: `park_${c}_${r}`,
          x: blockX,
          y: blockY,
          w: blockW,
          h: blockH,
          trees: generateTreesInPark(blockX, blockY, blockW, blockH, rand),
        });
        continue;
      }

      // Subdivide block into 2-4 realistic architectural parcels with inner alleys/courtyards
      const splitVert = blockW > 180 && rand() > 0.25;
      const splitHoriz = blockH > 150 && rand() > 0.3;

      const subRects: Array<{ x: number; y: number; w: number; h: number }> = [];
      if (splitVert && splitHoriz) {
        const gap = 16;
        const w1 = Math.floor(blockW * (0.42 + rand() * 0.16));
        const h1 = Math.floor(blockH * (0.42 + rand() * 0.16));
        subRects.push(
          { x: blockX, y: blockY, w: w1 - gap / 2, h: h1 - gap / 2 },
          { x: blockX + w1 + gap / 2, y: blockY, w: blockW - w1 - gap / 2, h: h1 - gap / 2 },
          { x: blockX, y: blockY + h1 + gap / 2, w: w1 - gap / 2, h: blockH - h1 - gap / 2 },
          {
            x: blockX + w1 + gap / 2,
            y: blockY + h1 + gap / 2,
            w: blockW - w1 - gap / 2,
            h: blockH - h1 - gap / 2,
          }
        );
      } else if (splitVert) {
        const gap = 16;
        const w1 = Math.floor(blockW * (0.4 + rand() * 0.2));
        subRects.push(
          { x: blockX, y: blockY, w: w1 - gap / 2, h: blockH },
          { x: blockX + w1 + gap / 2, y: blockY, w: blockW - w1 - gap / 2, h: blockH }
        );
      } else {
        subRects.push({ x: blockX, y: blockY, w: blockW, h: blockH });
      }

      for (const rect of subRects) {
        if (rect.w < 34 || rect.h < 34) continue;
        const centerWater = isPointInWater(
          rect.x + rect.w / 2,
          rect.y + rect.h / 2,
          waterBodies,
          roads
        );
        if (centerWater) continue;

        const rRoll = rand();
        const heightLevel: 1 | 2 | 3 =
          rRoll < highRiseBias * 0.5 ? 3 : rRoll < 0.55 ? 2 : 1;
        const styles: Array<Building['roofStyle']> = [
          'concrete',
          'tile',
          'industrial',
          'glass',
        ];
        const roofStyle =
          heightLevel === 3
            ? rand() > 0.4
              ? 'glass'
              : 'concrete'
            : styles[Math.floor(rand() * 3)];

        buildings.push({
          id: `b_${bIdx++}`,
          x: Math.round(rect.x),
          y: Math.round(rect.y),
          w: Math.round(rect.w),
          h: Math.round(rect.h),
          heightLevel,
          roofStyle,
          roofSeed: Math.floor(rand() * 10000),
        });
      }
    }
  }

  return { buildings, parks };
}

function createHcmcDistrict1(): CityMap {
  const colsX = [100, 390, 710, 1050, 1380, 1710, 2030, 2300];
  const rowsY = [90, 340, 620, 910, 1200, 1410];
  const rWX = [46, 54, 54, 72, 54, 54, 50, 46];
  const rWY = [46, 56, 68, 56, 56, 46];

  const roads: RoadSegment[] = [];
  let rId = 0;
  for (let r = 0; r < rowsY.length; r++) {
    roads.push({
      id: `rh_${rId++}`,
      x1: 60,
      y1: rowsY[r],
      x2: WORLD_W - 60,
      y2: rowsY[r],
      width: rWY[r],
      kind: r === 2 ? 'avenue' : 'street',
      name: r === 2 ? 'Đại lộ Lê Lợi' : undefined,
    });
  }
  for (let c = 0; c < colsX.length; c++) {
    roads.push({
      id: `rv_${rId++}`,
      x1: colsX[c],
      y1: 60,
      x2: colsX[c],
      y2: WORLD_H - 60,
      width: rWX[c],
      kind: c === 3 ? 'avenue' : 'street',
      name: c === 3 ? 'Phố đi bộ Nguyễn Huệ' : undefined,
    });
  }
  // Diagonal Hàm Nghi / Trần Hưng Đạo corridor
  roads.push({
    id: `rd_diag`,
    x1: 390,
    y1: 910,
    x2: 1050,
    y2: 1200,
    width: 58,
    kind: 'avenue',
    name: 'Đường Hàm Nghi',
  });

  // Saigon River along bottom-right edge
  const waterBodies: WaterBody[] = [
    {
      id: 'saigon_river',
      points: [
        { x: 1850, y: 1500 },
        { x: 2080, y: 1230 },
        { x: 2400, y: 1020 },
        { x: 2400, y: 1500 },
      ],
    },
  ];

  // Bridge across corner river
  roads.push({
    id: 'bridge_khanh_hoi',
    x1: 1980,
    y1: 1200,
    x2: 2300,
    y2: 1200,
    width: 54,
    kind: 'bridge',
    name: 'Cầu Khánh Hội',
  });

  const parksSet = new Set(['1,2', '4,1', '2,4']);
  const { buildings, parks } = populateCityBlocks(
    colsX,
    rowsY,
    rWX,
    rWY,
    waterBodies,
    roads,
    parksSet,
    1975,
    0.4
  );

  return {
    id: 'hcmc',
    name: 'TP. Hồ Chí Minh — Quận 1',
    subtitle: 'Trục Lê Lợi · Nguyễn Huệ · Bến Bạch Đằng',
    worldWidth: WORLD_W,
    worldHeight: WORLD_H,
    buildings,
    roads,
    parks,
    waterBodies,
    outbreakOrigins: [
      { x: 390, y: 340 },
      { x: 390, y: 1200 },
    ],
    evacZones: [
      { x: 1710, y: 620 },
      { x: 2030, y: 340 },
    ],
    initialCivilians: 38,
  };
}

function createHanoiOldQuarter(): CityMap {
  const colsX = [90, 320, 560, 820, 1090, 1360, 1630, 1910, 2290];
  const rowsY = [85, 310, 550, 810, 1090, 1390];
  const rWX = [44, 42, 46, 54, 48, 46, 52, 46, 44];
  const rWY = [44, 46, 52, 48, 52, 44];

  const roads: RoadSegment[] = [];
  let rId = 0;
  for (let r = 0; r < rowsY.length; r++) {
    roads.push({
      id: `hn_h_${rId++}`,
      x1: 60,
      y1: rowsY[r],
      x2: WORLD_W - 60,
      y2: rowsY[r],
      width: rWY[r],
      kind: r === 2 ? 'avenue' : 'street',
    });
  }
  for (let c = 0; c < colsX.length; c++) {
    roads.push({
      id: `hn_v_${rId++}`,
      x1: colsX[c],
      y1: 60,
      x2: colsX[c],
      y2: WORLD_H - 60,
      width: rWX[c],
      kind: c === 4 ? 'avenue' : 'street',
    });
  }

  // Hoan Kiem Lake in lower-center
  const waterBodies: WaterBody[] = [
    {
      id: 'hoan_kiem_lake',
      points: [
        { x: 1150, y: 860 },
        { x: 1340, y: 840 },
        { x: 1560, y: 890 },
        { x: 1580, y: 1050 },
        { x: 1410, y: 1210 },
        { x: 1180, y: 1180 },
        { x: 1120, y: 1020 },
      ],
    },
  ];

  const parksSet = new Set(['3,3', '5,3', '2,1']);
  const { buildings, parks } = populateCityBlocks(
    colsX,
    rowsY,
    rWX,
    rWY,
    waterBodies,
    roads,
    parksSet,
    1010,
    0.18
  );

  return {
    id: 'hanoi',
    name: 'Hà Nội — Phố Cổ & Hoàn Kiếm',
    subtitle: 'Phố cổ mật độ cao · Nút thắt quanh Hồ Gươm',
    worldWidth: WORLD_W,
    worldHeight: WORLD_H,
    buildings,
    roads,
    parks,
    waterBodies,
    outbreakOrigins: [
      { x: 320, y: 550 },
      { x: 560, y: 1090 },
    ],
    evacZones: [
      { x: 1910, y: 550 },
      { x: 1910, y: 1090 },
    ],
    initialCivilians: 40,
  };
}

function createNewYorkMidtown(): CityMap {
  const colsX = [100, 460, 820, 1180, 1540, 1900, 2280];
  const rowsY = [100, 360, 620, 880, 1140, 1400];
  const rWX = [56, 70, 64, 74, 64, 70, 56];
  const rWY = [52, 54, 58, 54, 54, 52];

  const roads: RoadSegment[] = [];
  let rId = 0;
  for (let r = 0; r < rowsY.length; r++) {
    roads.push({
      id: `ny_h_${rId++}`,
      x1: 60,
      y1: rowsY[r],
      x2: WORLD_W - 60,
      y2: rowsY[r],
      width: rWY[r],
      kind: r === 2 ? 'avenue' : 'street',
    });
  }
  for (let c = 0; c < colsX.length; c++) {
    roads.push({
      id: `ny_v_${rId++}`,
      x1: colsX[c],
      y1: 60,
      x2: colsX[c],
      y2: WORLD_H - 60,
      width: rWX[c],
      kind: 'avenue',
    });
  }
  // Broadway diagonal
  roads.push({
    id: 'broadway',
    x1: 460,
    y1: 100,
    x2: 1540,
    y2: 1400,
    width: 68,
    kind: 'avenue',
    name: 'Broadway',
  });

  const waterBodies: WaterBody[] = [];
  const parksSet = new Set(['2,2', '3,1']);
  const { buildings, parks } = populateCityBlocks(
    colsX,
    rowsY,
    rWX,
    rWY,
    waterBodies,
    roads,
    parksSet,
    4042,
    0.72
  );

  // Filter buildings intersecting Broadway diagonal
  const filteredBuildings = buildings.filter((b) => {
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const d =
      Math.abs((1400 - 100) * cx - (1540 - 460) * cy + 1540 * 100 - 1400 * 460) /
      Math.hypot(1400 - 100, 1540 - 460);
    return d > Math.max(b.w, b.h) * 0.45 + 36;
  });

  return {
    id: 'nyc',
    name: 'New York — Midtown Manhattan',
    subtitle: 'Đại lộ rộng · Chéo Broadway · Cao ốc dày đặc',
    worldWidth: WORLD_W,
    worldHeight: WORLD_H,
    buildings: filteredBuildings,
    roads,
    parks,
    waterBodies,
    outbreakOrigins: [
      { x: 460, y: 620 },
      { x: 460, y: 1140 },
    ],
    evacZones: [
      { x: 1900, y: 360 },
      { x: 1900, y: 1140 },
    ],
    initialCivilians: 42,
  };
}

function createTokyoShibuya(): CityMap {
  const colsX = [100, 420, 780, 1160, 1540, 1920, 2290];
  const rowsY = [100, 380, 720, 1060, 1400];
  const rWX = [50, 58, 66, 72, 60, 58, 50];
  const rWY = [50, 60, 72, 60, 50];

  const roads: RoadSegment[] = [];
  let rId = 0;
  for (let r = 0; r < rowsY.length; r++) {
    roads.push({
      id: `tk_h_${rId++}`,
      x1: 60,
      y1: rowsY[r],
      x2: WORLD_W - 60,
      y2: rowsY[r],
      width: rWY[r],
      kind: r === 2 ? 'avenue' : 'street',
    });
  }
  for (let c = 0; c < colsX.length; c++) {
    roads.push({
      id: `tk_v_${rId++}`,
      x1: colsX[c],
      y1: 60,
      x2: colsX[c],
      y2: WORLD_H - 60,
      width: rWX[c],
      kind: c === 3 ? 'avenue' : 'street',
    });
  }
  // Scramble diagonal crossing
  roads.push({
    id: 'shibuya_diag_1',
    x1: 420,
    y1: 380,
    x2: 1920,
    y2: 1060,
    width: 64,
    kind: 'avenue',
    name: 'Shibuya Scramble',
  });

  const waterBodies: WaterBody[] = [];
  const parksSet = new Set(['1,3', '4,0']);
  const { buildings, parks } = populateCityBlocks(
    colsX,
    rowsY,
    rWX,
    rWY,
    waterBodies,
    roads,
    parksSet,
    8899,
    0.58
  );

  const filteredBuildings = buildings.filter((b) => {
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const d =
      Math.abs((1060 - 380) * cx - (1920 - 420) * cy + 1920 * 380 - 1060 * 420) /
      Math.hypot(1060 - 380, 1920 - 420);
    return d > Math.max(b.w, b.h) * 0.45 + 34;
  });

  return {
    id: 'tokyo',
    name: 'Tokyo — Ngã tư Shibuya',
    subtitle: 'Giao lộ đa hướng · Đô thị mật độ cực cao',
    worldWidth: WORLD_W,
    worldHeight: WORLD_H,
    buildings: filteredBuildings,
    roads,
    parks,
    waterBodies,
    outbreakOrigins: [
      { x: 420, y: 380 },
      { x: 420, y: 1060 },
    ],
    evacZones: [
      { x: 1920, y: 380 },
      { x: 1920, y: 1060 },
    ],
    initialCivilians: 44,
  };
}

function createParisSeine(): CityMap {
  const colsX = [100, 410, 740, 1080, 1420, 1760, 2100, 2300];
  const rowsY = [100, 360, 620, 920, 1180, 1400];
  const rWX = [48, 56, 56, 62, 56, 62, 54, 48];
  const rWY = [48, 56, 58, 58, 54, 48];

  const roads: RoadSegment[] = [];
  let rId = 0;
  for (let r = 0; r < rowsY.length; r++) {
    roads.push({
      id: `pa_h_${rId++}`,
      x1: 60,
      y1: rowsY[r],
      x2: WORLD_W - 60,
      y2: rowsY[r],
      width: rWY[r],
      kind: 'street',
    });
  }
  for (let c = 0; c < colsX.length; c++) {
    const isBridgeCol = c === 2 || c === 4 || c === 6;
    roads.push({
      id: `pa_v_${rId++}`,
      x1: colsX[c],
      y1: 60,
      x2: colsX[c],
      y2: WORLD_H - 60,
      width: rWX[c],
      kind: isBridgeCol ? 'bridge' : 'avenue',
    });
  }

  // River Seine cutting horizontally through the map! Only 3 bridges cross it!
  const waterBodies: WaterBody[] = [
    {
      id: 'seine_river',
      points: [
        { x: 0, y: 690 },
        { x: 800, y: 710 },
        { x: 1600, y: 685 },
        { x: 2400, y: 715 },
        { x: 2400, y: 855 },
        { x: 1600, y: 830 },
        { x: 800, y: 855 },
        { x: 0, y: 835 },
      ],
    },
  ];

  const parksSet = new Set(['1,0', '5,3', '3,4']);
  const { buildings, parks } = populateCityBlocks(
    colsX,
    rowsY,
    rWX,
    rWY,
    waterBodies,
    roads,
    parksSet,
    1789,
    0.22
  );

  return {
    id: 'paris',
    name: 'Paris — Sông Seine & Cầu cổ',
    subtitle: 'Sông chia cắt 2 bờ · 3 cây cầu nút thắt chiến lược',
    worldWidth: WORLD_W,
    worldHeight: WORLD_H,
    buildings,
    roads,
    parks,
    waterBodies,
    outbreakOrigins: [
      { x: 410, y: 1180 },
      { x: 1420, y: 1180 },
    ],
    evacZones: [
      { x: 740, y: 360 },
      { x: 1760, y: 360 },
    ],
    initialCivilians: 36,
  };
}

function createDaNangHanRiver(): CityMap {
  const colsX = [100, 380, 680, 1020, 1460, 1780, 2060, 2300];
  const rowsY = [100, 360, 660, 960, 1240, 1410];
  const rWX = [46, 52, 54, 62, 62, 54, 50, 46];
  const rWY = [46, 56, 62, 56, 56, 46];

  const roads: RoadSegment[] = [];
  let rId = 0;
  for (let r = 0; r < rowsY.length; r++) {
    const isBridgeRow = r === 1 || r === 2 || r === 4;
    roads.push({
      id: `dn_h_${rId++}`,
      x1: 60,
      y1: rowsY[r],
      x2: WORLD_W - 60,
      y2: rowsY[r],
      width: rWY[r],
      kind: isBridgeRow ? 'bridge' : 'street',
      name: r === 2 ? 'Cầu Rồng · Sông Hàn' : undefined,
    });
  }
  for (let c = 0; c < colsX.length; c++) {
    roads.push({
      id: `dn_v_${rId++}`,
      x1: colsX[c],
      y1: 60,
      x2: colsX[c],
      y2: WORLD_H - 60,
      width: rWX[c],
      kind: c === 3 || c === 4 ? 'avenue' : 'street',
      name: c === 3 ? 'Đường Bạch Đằng' : undefined,
    });
  }

  // Han River cutting vertically between west & east banks
  const waterBodies: WaterBody[] = [
    {
      id: 'han_river',
      points: [
        { x: 1130, y: 0 },
        { x: 1340, y: 0 },
        { x: 1360, y: 750 },
        { x: 1320, y: 1500 },
        { x: 1110, y: 1500 },
        { x: 1150, y: 750 },
      ],
    },
  ];

  const parksSet = new Set(['2,3', '5,1', '1,1']);
  const { buildings, parks } = populateCityBlocks(
    colsX,
    rowsY,
    rWX,
    rWY,
    waterBodies,
    roads,
    parksSet,
    5110,
    0.34
  );

  return {
    id: 'danang',
    name: 'Đà Nẵng — Sông Hàn & Cầu Rồng',
    subtitle: 'Bạch Đằng · Sông Hàn · 3 cây cầu vượt sông',
    worldWidth: WORLD_W,
    worldHeight: WORLD_H,
    buildings,
    roads,
    parks,
    waterBodies,
    outbreakOrigins: [
      { x: 380, y: 360 },
      { x: 380, y: 1240 },
    ],
    evacZones: [
      { x: 2060, y: 360 },
      { x: 2060, y: 1240 },
    ],
    initialCivilians: 38,
  };
}

export const PRESET_CITIES: CityMap[] = [
  createHcmcDistrict1(),
  createHanoiOldQuarter(),
  createDaNangHanRiver(),
  createNewYorkMidtown(),
  createTokyoShibuya(),
  createParisSeine(),
];

export function getCityById(id: string): CityMap {
  return PRESET_CITIES.find((c) => c.id === id) ?? PRESET_CITIES[0];
}

/**
 * Generates a realistic custom city sector deterministically from any city name
 * (used as instant fallback when offline or if Overpass API times out).
 */
export function generateDeterministicCityFromName(cityName: string): CityMap {
  const seed = hashString(cityName.trim().toLowerCase() || 'custom');
  const rand = seededRandom(seed);

  const colsX = [100];
  let curX = 100;
  while (curX < WORLD_W - 360) {
    curX += 250 + Math.floor(rand() * 140);
    colsX.push(Math.min(curX, WORLD_W - 100));
  }
  if (colsX[colsX.length - 1] < WORLD_W - 160) colsX.push(WORLD_W - 100);

  const rowsY = [100];
  let curY = 100;
  while (curY < WORLD_H - 320) {
    curY += 230 + Math.floor(rand() * 110);
    rowsY.push(Math.min(curY, WORLD_H - 100));
  }
  if (rowsY[rowsY.length - 1] < WORLD_H - 150) rowsY.push(WORLD_H - 100);

  const rWX = colsX.map((_, i) => (i === 2 ? 66 : 46 + Math.floor(rand() * 16)));
  const rWY = rowsY.map((_, i) => (i === 2 ? 64 : 46 + Math.floor(rand() * 14)));

  const roads: RoadSegment[] = [];
  rowsY.forEach((y, r) =>
    roads.push({
      id: `c_h_${r}`,
      x1: 60,
      y1: y,
      x2: WORLD_W - 60,
      y2: y,
      width: rWY[r],
      kind: r === 2 ? 'avenue' : 'street',
    })
  );
  colsX.forEach((x, c) =>
    roads.push({
      id: `c_v_${c}`,
      x1: x,
      y1: 60,
      x2: x,
      y2: WORLD_H - 60,
      width: rWX[c],
      kind: c === 2 ? 'avenue' : 'street',
    })
  );

  const parksSet = new Set<string>(['1,1', '3,2']);
  const { buildings, parks } = populateCityBlocks(
    colsX,
    rowsY,
    rWX,
    rWY,
    [],
    roads,
    parksSet,
    seed,
    0.35
  );

  return {
    id: `custom_${seed}`,
    name: cityName.trim(),
    subtitle: 'Khu vực đô thị tạo theo tọa độ địa phương',
    worldWidth: WORLD_W,
    worldHeight: WORLD_H,
    buildings,
    roads,
    parks,
    waterBodies: [],
    outbreakOrigins: [
      { x: colsX[1], y: rowsY[1] },
      { x: colsX[1], y: rowsY[Math.max(1, rowsY.length - 2)] },
    ],
    evacZones: [
      { x: colsX[Math.max(1, colsX.length - 2)], y: rowsY[1] },
      { x: colsX[Math.max(1, colsX.length - 2)], y: rowsY[Math.max(1, rowsY.length - 2)] },
    ],
    initialCivilians: 38,
    isCustomOsm: true,
  };
}

export interface OsmElement {
  type: 'node' | 'way';
  id: number;
  lat?: number;
  lon?: number;
  nodes?: number[];
  tags?: Record<string, string>;
}

/**
 * Pure parser converting OpenStreetMap Overpass JSON into a playable CityMap.
 */
export function parseOsmToCityMap(
  elements: OsmElement[],
  centerLat: number,
  centerLon: number,
  cityName: string,
  spanDeg = 0.0045
): CityMap {
  const nodes = new Map<number, { lat: number; lon: number }>();
  for (const el of elements) {
    if (el.type === 'node' && el.lat !== undefined && el.lon !== undefined) {
      nodes.set(el.id, { lat: el.lat, lon: el.lon });
    }
  }

  const latSpan = spanDeg * 0.72;
  const lonSpan = spanDeg;
  const project = (lat: number, lon: number): Vec2 => {
    const nx = (lon - (centerLon - lonSpan)) / (lonSpan * 2);
    const ny = 1 - (lat - (centerLat - latSpan)) / (latSpan * 2);
    return {
      x: Math.round(nx * WORLD_W),
      y: Math.round(ny * WORLD_H),
    };
  };

  const roads: RoadSegment[] = [];
  const buildings: Building[] = [];
  let rCount = 0;
  let bCount = 0;

  for (const el of elements) {
    if (el.type !== 'way' || !el.nodes || !el.tags) continue;
    const pts = el.nodes
      .map((nid) => nodes.get(nid))
      .filter((p): p is { lat: number; lon: number } => Boolean(p))
      .map((p) => project(p.lat, p.lon));
    if (pts.length < 2) continue;

    if (el.tags.highway) {
      const hw = el.tags.highway;
      const isMain = hw === 'primary' || hw === 'secondary' || hw === 'trunk';
      const width = isMain ? 62 : hw === 'tertiary' ? 48 : 36;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        if (
          (a.x < -100 && b.x < -100) ||
          (a.x > WORLD_W + 100 && b.x > WORLD_W + 100) ||
          (a.y < -100 && b.y < -100) ||
          (a.y > WORLD_H + 100 && b.y > WORLD_H + 100)
        ) {
          continue;
        }
        roads.push({
          id: `osm_r_${rCount++}`,
          x1: a.x,
          y1: a.y,
          x2: b.x,
          y2: b.y,
          width,
          kind: isMain ? 'avenue' : 'street',
          name: el.tags.name,
        });
      }
    } else if (el.tags.building && buildings.length < 180) {
      let minX = Infinity,
        minY = Infinity,
        maxX = -Infinity,
        maxY = -Infinity;
      for (const p of pts) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const w = maxX - minX;
      const h = maxY - minY;
      if (w >= 26 && h >= 26 && w <= 340 && h <= 340 && minX > 40 && maxX < WORLD_W - 40 && minY > 40 && maxY < WORLD_H - 40) {
        const levels = Number(el.tags['building:levels'] ?? 2);
        const heightLevel: 1 | 2 | 3 = levels >= 6 ? 3 : levels >= 3 ? 2 : 1;
        buildings.push({
          id: `osm_b_${bCount++}`,
          x: Math.round(minX),
          y: Math.round(minY),
          w: Math.round(w),
          h: Math.round(h),
          heightLevel,
          roofStyle: heightLevel === 3 ? 'glass' : heightLevel === 2 ? 'concrete' : 'tile',
          roofSeed: el.id % 10000,
        });
      }
    }
  }

  // Fallback to deterministic generator if Overpass returned sparse data
  if (roads.length < 6 || buildings.length < 8) {
    return generateDeterministicCityFromName(cityName);
  }

  const pickWalkable = (tx: number, ty: number): Vec2 => {
    if (!findBuildingAt(tx, ty, buildings, 16)) return { x: tx, y: ty };
    for (const r of roads) {
      const mx = (r.x1 + r.x2) / 2;
      const my = (r.y1 + r.y2) / 2;
      if (Math.hypot(mx - tx, my - ty) < 420 && !findBuildingAt(mx, my, buildings, 14)) {
        return { x: mx, y: my };
      }
    }
    return { x: tx, y: ty };
  };

  return {
    id: `osm_${hashString(cityName)}`,
    name: `${cityName} (OpenStreetMap)`,
    subtitle: 'Dữ liệu đường phố & công trình thực tế từ OpenStreetMap',
    worldWidth: WORLD_W,
    worldHeight: WORLD_H,
    buildings,
    roads,
    parks: [],
    waterBodies: [],
    outbreakOrigins: [pickWalkable(360, 420), pickWalkable(380, 1080)],
    evacZones: [pickWalkable(1980, 420), pickWalkable(1960, 1080)],
    initialCivilians: 38,
    isCustomOsm: true,
  };
}

export async function fetchOsmCitySector(query: string): Promise<{
  city: CityMap;
  source: 'osm' | 'procedural';
}> {
  const trimmed = query.trim();
  if (!trimmed) {
    return { city: PRESET_CITIES[0], source: 'procedural' };
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5500);
    const nomRes = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(trimmed)}`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!nomRes.ok) throw new Error('Nominatim failed');
    const places = (await nomRes.json()) as Array<{
      lat: string;
      lon: string;
      display_name: string;
    }>;
    if (!places.length) {
      return { city: generateDeterministicCityFromName(trimmed), source: 'procedural' };
    }
    const lat = parseFloat(places[0].lat);
    const lon = parseFloat(places[0].lon);
    const span = 0.0042;
    const bbox = `${lat - span * 0.72},${lon - span},${lat + span * 0.72},${lon + span}`;
    const overpassQuery = `[out:json][timeout:6];(way["highway"~"^(primary|secondary|tertiary|residential)$"](${bbox});way["building"](${bbox}););(._;>;);out body;`;

    const opController = new AbortController();
    const opTimer = setTimeout(() => opController.abort(), 6500);
    const opRes = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      body: `data=${encodeURIComponent(overpassQuery)}`,
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      signal: opController.signal,
    });
    clearTimeout(opTimer);
    if (!opRes.ok) throw new Error('Overpass failed');
    const opJson = (await opRes.json()) as { elements?: OsmElement[] };
    const shortName = places[0].display_name.split(',')[0] || trimmed;
    const parsed = parseOsmToCityMap(opJson.elements ?? [], lat, lon, shortName, span);
    return {
      city: parsed,
      source: parsed.buildings.length > 10 ? 'osm' : 'procedural',
    };
  } catch {
    return {
      city: generateDeterministicCityFromName(trimmed),
      source: 'procedural',
    };
  }
}
