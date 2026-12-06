import {
  AirSupportType,
  Building,
  CityMap,
  UNIT_SPECS,
  UnitType,
  Vec2,
} from './types';
import { SimulationState, canPlaceUnitAt } from './simulation';
import { clamp, dist } from './geometry';

export interface CameraState {
  x: number; // world center x
  y: number; // world center y
  zoom: number;
}

export interface HoverState {
  worldX: number;
  worldY: number;
  activeTool: UnitType | null;
  activeAirSupport: AirSupportType | null;
}

function seededNoise(seed: number): () => number {
  let s = seed || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Builds an offscreen cached canvas containing the entire realistic aerial city terrain:
 * asphalt roads, sidewalks, crosswalks, lane markings, rivers, parks, trees, 2.5D building rooftops & sun shadows.
 */
export function buildStaticCityCanvas(city: CityMap): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = city.worldWidth;
  canvas.height = city.worldHeight;
  const ctx = canvas.getContext('2d')!;

  // 1. Urban concrete & soil ground base
  ctx.fillStyle = '#252b34';
  ctx.fillRect(0, 0, city.worldWidth, city.worldHeight);

  // Subtle ground grain texture
  const rand = seededNoise(991);
  ctx.fillStyle = 'rgba(255,255,255,0.018)';
  for (let i = 0; i < 3200; i++) {
    ctx.fillRect(
      rand() * city.worldWidth,
      rand() * city.worldHeight,
      2 + rand() * 4,
      2 + rand() * 4
    );
  }

  // 2. Parks & foliage beds
  for (const park of city.parks) {
    // Stone perimeter border
    ctx.fillStyle = '#3c424c';
    ctx.fillRect(park.x - 4, park.y - 4, park.w + 8, park.h + 8);
    // Lush realistic dark-olive park turf
    const grad = ctx.createLinearGradient(park.x, park.y, park.x + park.w, park.y + park.h);
    grad.addColorStop(0, '#2a4232');
    grad.addColorStop(1, '#223629');
    ctx.fillStyle = grad;
    ctx.fillRect(park.x, park.y, park.w, park.h);

    // Park pedestrian paths
    ctx.strokeStyle = '#6c727a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(park.x + 12, park.y + park.h / 2);
    ctx.lineTo(park.x + park.w - 12, park.y + park.h / 2);
    ctx.moveTo(park.x + park.w / 2, park.y + 12);
    ctx.lineTo(park.x + park.w / 2, park.y + park.h - 12);
    ctx.stroke();

    // Central plaza fountain circle
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(park.x + park.w / 2, park.y + park.h / 2, 18, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e4e68';
    ctx.beginPath();
    ctx.arc(park.x + park.w / 2, park.y + park.h / 2, 12, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Water bodies (Rivers / Lakes) with concrete embankments
  for (const wb of city.waterBodies) {
    if (wb.points.length < 3) continue;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(wb.points[0].x, wb.points[0].y);
    for (let i = 1; i < wb.points.length; i++) {
      ctx.lineTo(wb.points[i].x, wb.points[i].y);
    }
    ctx.closePath();
    ctx.lineWidth = 14;
    ctx.strokeStyle = '#525b66';
    ctx.stroke();

    const wGrad = ctx.createLinearGradient(0, 0, city.worldWidth, city.worldHeight);
    wGrad.addColorStop(0, '#0f2c3f');
    wGrad.addColorStop(0.5, '#133a52');
    wGrad.addColorStop(1, '#0d2536');
    ctx.fillStyle = wGrad;
    ctx.fill();

    // Subtle water wave lines
    ctx.clip();
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.08)';
    ctx.lineWidth = 1.5;
    for (let y = 0; y < city.worldHeight; y += 22) {
      ctx.beginPath();
      for (let x = 0; x < city.worldWidth; x += 60) {
        const wy = y + Math.sin(x * 0.02 + y * 0.05) * 4;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  // 4. Sidewalks under roads
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const r of city.roads) {
    ctx.strokeStyle = r.kind === 'bridge' ? '#64707d' : '#434a54';
    ctx.lineWidth = r.width + 18;
    ctx.beginPath();
    ctx.moveTo(r.x1, r.y1);
    ctx.lineTo(r.x2, r.y2);
    ctx.stroke();
  }

  // 5. Asphalt road surface
  for (const r of city.roads) {
    ctx.strokeStyle = r.kind === 'bridge' ? '#2c333e' : '#1b2028';
    ctx.lineWidth = r.width;
    ctx.beginPath();
    ctx.moveTo(r.x1, r.y1);
    ctx.lineTo(r.x2, r.y2);
    ctx.stroke();

    // Subtle worn tire track sheen in lanes
    ctx.strokeStyle = 'rgba(255,255,255,0.03)';
    ctx.lineWidth = r.width * 0.65;
    ctx.beginPath();
    ctx.moveTo(r.x1, r.y1);
    ctx.lineTo(r.x2, r.y2);
    ctx.stroke();
  }

  // 6. Road Lane Markings, Crosswalks & Bridge Parapets
  for (const r of city.roads) {
    const len = Math.hypot(r.x2 - r.x1, r.y2 - r.y1);
    const angle = Math.atan2(r.y2 - r.y1, r.x2 - r.x1);
    ctx.save();
    ctx.translate(r.x1, r.y1);
    ctx.rotate(angle);

    // Center dashed or double yellow line for avenues
    if (r.kind === 'avenue' || r.width >= 56) {
      ctx.strokeStyle = 'rgba(234, 179, 8, 0.52)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(0, -1.8);
      ctx.lineTo(len, -1.8);
      ctx.moveTo(0, 1.8);
      ctx.lineTo(len, 1.8);
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([14, 14]);
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(len, 0);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Bridge steel side rails
    if (r.kind === 'bridge') {
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, -r.width / 2 - 2);
      ctx.lineTo(len, -r.width / 2 - 2);
      ctx.moveTo(0, r.width / 2 + 2);
      ctx.lineTo(len, r.width / 2 + 2);
      ctx.stroke();
    }

    // Subtle street name label on avenues
    if (r.name) {
      ctx.fillStyle = 'rgba(226, 232, 240, 0.38)';
      ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(r.name.toUpperCase(), len * 0.5, -r.width / 2 + 12);
    }
    ctx.restore();
  }

  // 7. Tree canopies inside parks (drawn above sidewalks, below tall building shadows)
  for (const park of city.parks) {
    for (const t of park.trees) {
      // Sun shadow SE
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.arc(t.x + 6, t.y + 7, t.r * 0.95, 0, Math.PI * 2);
      ctx.fill();
      // Outer foliage
      ctx.fillStyle = '#2d5236';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2);
      ctx.fill();
      // Sunlit crown highlight NW
      ctx.fillStyle = '#3d6b47';
      ctx.beginPath();
      ctx.arc(t.x - t.r * 0.2, t.y - t.r * 0.2, t.r * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 8. Building Drop Shadows (First pass so shadows never paint over neighboring roofs)
  for (const b of city.buildings) {
    const sh = b.heightLevel * 9;
    ctx.fillStyle = 'rgba(6, 9, 14, 0.48)';
    ctx.beginPath();
    ctx.moveTo(b.x + b.w, b.y);
    ctx.lineTo(b.x + b.w + sh, b.y + sh);
    ctx.lineTo(b.x + b.w + sh, b.y + b.h + sh);
    ctx.lineTo(b.x + sh, b.y + b.h + sh);
    ctx.lineTo(b.x, b.y + b.h);
    ctx.closePath();
    ctx.fill();
  }

  // 9. 2.5D Buildings (Facade Extrusion + Detailed Rooftops)
  for (const b of city.buildings) {
    drawDetailedBuilding(ctx, b);
  }

  return canvas;
}

function drawDetailedBuilding(ctx: CanvasRenderingContext2D, b: Building): void {
  const bRand = seededNoise(b.roofSeed + 17);
  const wallDepth = b.heightLevel * 4;

  // Extruded SE 3D wall facades
  ctx.fillStyle = b.roofStyle === 'glass' ? '#1e293b' : '#2d343f';
  ctx.fillRect(b.x, b.y + b.h, b.w, wallDepth);
  ctx.fillStyle = b.roofStyle === 'glass' ? '#0f172a' : '#222831';
  ctx.fillRect(b.x + b.w, b.y, wallDepth, b.h + wallDepth);

  // Rooftop base fill
  let roofBase = '#474e59';
  let parapetColor = '#5d6673';
  if (b.roofStyle === 'tile') {
    roofBase = bRand() > 0.5 ? '#5c3c34' : '#4f3a36';
    parapetColor = '#6e4d44';
  } else if (b.roofStyle === 'industrial') {
    roofBase = '#3c4652';
    parapetColor = '#4e5b69';
  } else if (b.roofStyle === 'glass') {
    roofBase = '#2b394a';
    parapetColor = '#4b6178';
  }

  ctx.fillStyle = roofBase;
  ctx.fillRect(b.x, b.y, b.w, b.h);

  // Parapet bevel border
  ctx.strokeStyle = parapetColor;
  ctx.lineWidth = 3;
  ctx.strokeRect(b.x + 1.5, b.y + 1.5, b.w - 3, b.h - 3);

  // Inner rooftop architectural details
  if (b.roofStyle === 'tile' && b.w > 46 && b.h > 46) {
    // Pitched roof ridge line
    ctx.strokeStyle = 'rgba(0,0,0,0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    if (b.w >= b.h) {
      ctx.moveTo(b.x + 10, b.y + b.h / 2);
      ctx.lineTo(b.x + b.w - 10, b.y + b.h / 2);
    } else {
      ctx.moveTo(b.x + b.w / 2, b.y + 10);
      ctx.lineTo(b.x + b.w / 2, b.y + b.h - 10);
    }
    ctx.stroke();
  } else if (b.roofStyle === 'industrial') {
    // Corrugated steel roof ribs & skylights
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let x = b.x + 8; x < b.x + b.w - 6; x += 8) {
      ctx.beginPath();
      ctx.moveTo(x, b.y + 5);
      ctx.lineTo(x, b.y + b.h - 5);
      ctx.stroke();
    }
  } else if (b.roofStyle === 'glass' && b.w > 60 && b.h > 60) {
    // Skyscraper glass atrium grid + helipad/crown
    ctx.fillStyle = '#1d2b3a';
    ctx.fillRect(b.x + 10, b.y + 10, b.w - 20, b.h - 20);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    ctx.lineWidth = 1;
    ctx.strokeRect(b.x + 10, b.y + 10, b.w - 20, b.h - 20);
    if (b.heightLevel === 3 && b.w > 84 && b.h > 84 && bRand() > 0.55) {
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.42)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 18, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(250, 204, 21, 0.42)';
      ctx.font = 'bold 14px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('H', cx, cy + 1);
    }
  }

  // Rooftop HVAC units, water tanks & stairwell hatches
  if (b.w > 54 && b.h > 54 && b.roofStyle !== 'tile') {
    const hvacCount = b.w > 110 ? 2 : 1;
    for (let i = 0; i < hvacCount; i++) {
      const hx = b.x + 12 + i * 26 + bRand() * 14;
      const hy = b.y + 12 + bRand() * Math.max(8, b.h - 36);
      if (hx + 16 < b.x + b.w - 6 && hy + 12 < b.y + b.h - 6) {
        ctx.fillStyle = 'rgba(0,0,0,0.35)';
        ctx.fillRect(hx + 2, hy + 2, 14, 11);
        ctx.fillStyle = '#6c7582';
        ctx.fillRect(hx, hy, 14, 11);
        ctx.strokeStyle = '#38404a';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(hx + 7, hy + 5.5, 3.5, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
  }
}

export function screenToWorld(
  clientX: number,
  clientY: number,
  rect: DOMRect,
  cam: CameraState
): Vec2 {
  const sx = clientX - rect.left;
  const sy = clientY - rect.top;
  return {
    x: (sx - rect.width / 2) / cam.zoom + cam.x,
    y: (sy - rect.height / 2) / cam.zoom + cam.y,
  };
}

export function renderSimulation(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  staticCityCanvas: HTMLCanvasElement,
  sim: SimulationState,
  cam: CameraState,
  hover: HoverState | null,
  timeSec: number
): void {
  ctx.save();
  ctx.fillStyle = '#0d1015';
  ctx.fillRect(0, 0, width, height);

  // Camera shake from decaying trauma^2
  const shakeMag = sim.trauma * sim.trauma * 14;
  const shakeX = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag : 0;
  const shakeY = shakeMag > 0.1 ? (Math.random() - 0.5) * shakeMag : 0;

  ctx.translate(width / 2 + shakeX, height / 2 + shakeY);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);

  // 1. Static cached aerial city terrain (clipped to visible world viewport for blazing CPU blit)
  const halfW = width / (2 * cam.zoom) + 24;
  const halfH = height / (2 * cam.zoom) + 24;
  const sx = clamp(Math.floor(cam.x - halfW), 0, staticCityCanvas.width);
  const sy = clamp(Math.floor(cam.y - halfH), 0, staticCityCanvas.height);
  const sw = clamp(Math.ceil(cam.x + halfW) - sx, 1, staticCityCanvas.width - sx);
  const sh = clamp(Math.ceil(cam.y + halfH) - sy, 1, staticCityCanvas.height - sy);
  ctx.drawImage(staticCityCanvas, sx, sy, sw, sh, sx, sy, sw, sh);

  // 2. Persistent street decals (scorch craters & blood splatters)
  for (const d of sim.decals) {
    if (d.x < sx - 40 || d.x > sx + sw + 40 || d.y < sy - 40 || d.y > sy + sh + 40) continue;
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.angle);
    if (d.kind === 'scorch') {
      ctx.fillStyle = `rgba(18, 17, 16, ${d.alpha * 0.65})`;
      ctx.beginPath();
      ctx.arc(0, 0, d.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = `rgba(8, 8, 10, ${d.alpha * 0.85})`;
      ctx.beginPath();
      ctx.arc(0, 0, d.radius * 0.52, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = `rgba(110, 18, 18, ${d.alpha})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, d.radius, d.radius * 0.65, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 3. Outbreak Biohazard Origin Zones
  const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.5);
  for (const o of sim.city.outbreakOrigins) {
    ctx.fillStyle = 'rgba(185, 28, 28, 0.14)';
    ctx.beginPath();
    ctx.arc(o.x, o.y, 62 + pulse * 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(220, 38, 38, 0.22)';
    ctx.beginPath();
    ctx.arc(o.x, o.y, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(248, 113, 113, ${0.55 + pulse * 0.35})`;
    ctx.lineWidth = 2;
    ctx.setLineDash([7, 5]);
    ctx.beginPath();
    ctx.arc(o.x, o.y, 34, timeSec * 0.6, timeSec * 0.6 + Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#fca5a5';
    ctx.font = '700 11px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('Ổ DỊCH', o.x, o.y - 40);
  }

  // 4. Evacuation Safe Zones
  for (const ez of sim.city.evacZones) {
    ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
    ctx.beginPath();
    ctx.arc(ez.x, ez.y, 56, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(16, 185, 129, 0.24)';
    ctx.beginPath();
    ctx.arc(ez.x, ez.y, 32, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = 'rgba(52, 211, 153, 0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ez.x, ez.y, 32, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#6ee7b7';
    ctx.font = '700 12px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('SƠ TÁN', ez.x, ez.y - 38);
  }

  // 5. Fleeing Civilians
  for (const c of sim.civilians) {
    if (c.dead || c.evacuated) continue;
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate(c.angle);

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(2, 2, 5.5, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Swinging stride limbs
    const stride = Math.sin(c.gaitPhase) * 2.5;
    const jacketColors = ['#93c5fd', '#fcd34d', '#cbd5e1', '#fdba74', '#a5b4fc', '#e2e8f0'];
    ctx.fillStyle = c.infectionTimer > 0 ? '#ef4444' : jacketColors[c.colorSeed];
    ctx.beginPath();
    ctx.ellipse(0, stride * 0.3, 4.2, 5.4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Head
    ctx.fillStyle = c.infectionTimer > 0 ? '#991b1b' : '#f1c29b';
    ctx.beginPath();
    ctx.arc(1.5, 0, 3.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (c.infectionTimer > 0) {
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 9, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  // 6. Zombies (4 Distinct Silhouettes + Windup Telegraphs + KO Topple)
  for (const z of sim.zombies) {
    ctx.save();
    ctx.translate(z.x, z.y);
    if (z.isDead) {
      const koFrac = clamp(z.koTimer / 0.36, 0, 1);
      ctx.globalAlpha = koFrac;
      ctx.scale(1 + (1 - koFrac) * 0.2, 1 - (1 - koFrac) * 0.3);
    }

    // Telegraph ring for Brute slam / Spitter acid lob
    if (z.windupTimer > 0 && !z.isDead) {
      ctx.strokeStyle = z.type === 'brute' ? 'rgba(249, 115, 22, 0.85)' : 'rgba(132, 204, 22, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, z.radius + 7 + Math.sin(timeSec * 24) * 2, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.rotate(z.angle);
    // Ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(2.5, 2.5, z.radius * 0.95, z.radius * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();

    const wobble = Math.sin(z.gaitPhase) * 2.2;
    const isFlash = z.hitFlashTimer > 0;

    if (z.type === 'brute') {
      // Bulky riot-armored infected shoulders
      ctx.fillStyle = isFlash ? '#ffffff' : '#334155';
      ctx.beginPath();
      ctx.roundRect(-10, -13, 18, 26, 5);
      ctx.fill();
      ctx.fillStyle = isFlash ? '#ffffff' : '#475569';
      ctx.fillRect(-5, -10, 10, 20);
      // Outstretched heavy fists
      ctx.fillStyle = isFlash ? '#ffffff' : '#6b7280';
      ctx.fillRect(6, -11 + wobble * 0.4, 7, 5);
      ctx.fillRect(6, 6 - wobble * 0.4, 7, 5);
      // Riot helmet head
      ctx.fillStyle = isFlash ? '#ffffff' : '#1e293b';
      ctx.beginPath();
      ctx.arc(3, 0, 6.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (z.type === 'spitter') {
      // Bio-luminescent acid spitter
      ctx.fillStyle = isFlash ? '#ffffff' : '#365314';
      ctx.beginPath();
      ctx.ellipse(-1, 0, 8, 9.5, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isFlash ? '#ffffff' : '#84cc16';
      ctx.beginPath();
      ctx.arc(-2, 0, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isFlash ? '#ffffff' : '#bef264';
      ctx.beginPath();
      ctx.arc(4.5, 0, 3.8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Walker or Sprinter
      const bodyCol =
        z.type === 'sprinter'
          ? isFlash
            ? '#ffffff'
            : '#7f1d1d'
          : isFlash
            ? '#ffffff'
            : '#4b5548';
      const headCol =
        z.type === 'sprinter'
          ? isFlash
            ? '#ffffff'
            : '#b91c1c'
          : isFlash
            ? '#ffffff'
            : '#6d7c68';
      // Outstretched arms
      ctx.strokeStyle = bodyCol;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(0, -5);
      ctx.lineTo(z.radius + 1, -4 + wobble * 0.5);
      ctx.moveTo(0, 5);
      ctx.lineTo(z.radius + 1, 4 - wobble * 0.5);
      ctx.stroke();

      // Shoulders
      ctx.fillStyle = bodyCol;
      ctx.beginPath();
      ctx.ellipse(0, 0, 5.2, 7.2, 0, 0, Math.PI * 2);
      ctx.fill();
      // Head
      ctx.fillStyle = headCol;
      ctx.beginPath();
      ctx.arc(2.2, 0, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Compact HP bar for damaged Brutes / Spitters
    if (!z.isDead && z.hp < z.maxHp && (z.type === 'brute' || z.type === 'spitter')) {
      const bw = z.type === 'brute' ? 28 : 18;
      ctx.fillStyle = 'rgba(0,0,0,0.75)';
      ctx.fillRect(z.x - bw / 2, z.y - z.radius - 9, bw, 3.5);
      ctx.fillStyle = z.type === 'brute' ? '#f97316' : '#84cc16';
      ctx.fillRect(z.x - bw / 2, z.y - z.radius - 9, bw * (z.hp / z.maxHp), 3.5);
    }
  }

  // 7. Placed Tactical Units & Fortifications
  for (const u of sim.units) {
    const isSelected = sim.selectedUnitId === u.id;
    const spec = UNIT_SPECS[u.type];

    // Selected unit range ring & move target line
    if (isSelected) {
      if (spec.range > 0) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.fillStyle = 'rgba(56, 189, 248, 0.05)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(u.x, u.y, spec.range * (1 + (u.level - 1) * 0.1), 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(u.x, u.y, 19, 0, Math.PI * 2);
      ctx.stroke();

      if (u.targetX !== null && u.targetY !== null) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.75)';
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(u.x, u.y);
        ctx.lineTo(u.targetX, u.targetY);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath();
        ctx.arc(u.targetX, u.targetY, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    drawTacticalUnit(ctx, u.type, u.x, u.y, u.angle, u.recoilOffset, u.muzzleFlashTimer, u.level, u.onRooftop);

    // Unit HP bar if damaged
    if (u.hp < u.maxHp) {
      const bw = 26;
      ctx.fillStyle = 'rgba(0,0,0,0.8)';
      ctx.fillRect(u.x - bw / 2, u.y - 22, bw, 4);
      const frac = clamp(u.hp / u.maxHp, 0, 1);
      ctx.fillStyle = frac > 0.5 ? '#22c55e' : frac > 0.25 ? '#eab308' : '#ef4444';
      ctx.fillRect(u.x - bw / 2, u.y - 22, bw * frac, 4);
    }
  }

  // 8. Projectiles & Tracers
  for (const p of sim.projectiles) {
    if (p.kind === 'mortar') {
      // Ground landing target ring
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(p.targetX, p.targetY, p.splashRadius * p.progress, 0, Math.PI * 2);
      ctx.stroke();
      // Arced mortar shell height offset
      const arcH = Math.sin(p.progress * Math.PI) * 75;
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fb923c';
      ctx.beginPath();
      ctx.arc(p.x, p.y - arcH, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (p.kind === 'acid') {
      const arcH = Math.sin(p.progress * Math.PI) * 32;
      ctx.fillStyle = '#a3e635';
      ctx.beginPath();
      ctx.arc(p.x, p.y - arcH, 4, 0, Math.PI * 2);
      ctx.fill();
    } else {
      const len = p.kind === 'sniper' ? 28 : 16;
      const spd = Math.hypot(p.vx, p.vy) || 1;
      const tx = p.x - (p.vx / spd) * len;
      const ty = p.y - (p.vy / spd) * len;
      ctx.strokeStyle =
        p.kind === 'sniper' ? '#38bdf8' : p.kind === 'mg' ? '#fde047' : '#fbbf24';
      ctx.lineWidth = p.kind === 'sniper' ? 2.4 : 1.7;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }
  }

  // 9. Pooled Particles
  for (let i = 0; i < sim.particles.length; i++) {
    const p = sim.particles[i];
    if (!p.active) continue;
    ctx.save();
    ctx.globalAlpha = clamp(p.alpha, 0, 1);
    if (p.kind === 'ring') {
      ctx.strokeStyle = p.color;
      ctx.lineWidth = 3 * p.alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.25 + 0.75 * (p.life / p.maxLife)), 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 10. Air Support (AH-64 Gunship & Tactical Bomber)
  for (const air of sim.airSupport) {
    if (air.kind === 'gunship') {
      const orbitA = air.timer * 1.1;
      const gx = air.x + Math.cos(orbitA) * 145;
      const gy = air.y + Math.sin(orbitA) * 95;
      // Target corridor highlight
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.3)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(air.x, air.y, 180, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Ground shadow
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.beginPath();
      ctx.ellipse(gx + 34, gy + 44, 24, 10, air.angle, 0, Math.PI * 2);
      ctx.fill();

      // Helicopter body
      ctx.save();
      ctx.translate(gx, gy);
      ctx.rotate(air.angle);
      ctx.fillStyle = '#334155';
      ctx.fillRect(-22, -5, 38, 10);
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      ctx.ellipse(6, 0, 16, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      // Stub wings
      ctx.fillStyle = '#475569';
      ctx.fillRect(-2, -16, 8, 32);
      // Spinning rotor blur
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
      ctx.lineWidth = 2;
      const rA = timeSec * 28;
      ctx.beginPath();
      ctx.moveTo(Math.cos(rA) * 28, Math.sin(rA) * 28);
      ctx.lineTo(-Math.cos(rA) * 28, -Math.sin(rA) * 28);
      ctx.moveTo(Math.cos(rA + 1.57) * 28, Math.sin(rA + 1.57) * 28);
      ctx.lineTo(-Math.cos(rA + 1.57) * 28, -Math.sin(rA + 1.57) * 28);
      ctx.stroke();
      ctx.restore();
    } else {
      // Tactical airstrike corridor markers + jet flyby shadow
      ctx.save();
      ctx.translate(air.x, air.y);
      ctx.rotate(air.angle);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.6)';
      ctx.fillStyle = 'rgba(239, 68, 68, 0.1)';
      ctx.lineWidth = 2;
      ctx.fillRect(-210, -52, 420, 104);
      ctx.strokeRect(-210, -52, 420, 104);

      const jetX = -460 + (air.timer / air.duration) * 980;
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.moveTo(jetX + 35, 0);
      ctx.lineTo(jetX - 24, -36);
      ctx.lineTo(jetX - 14, 0);
      ctx.lineTo(jetX - 24, 36);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }
  }

  // 11. Placement / Air Support Cursor Preview Ghost
  if (hover && (hover.activeTool || hover.activeAirSupport)) {
    const { worldX, worldY, activeTool, activeAirSupport } = hover;
    if (activeAirSupport) {
      const r = activeAirSupport === 'gunship' ? 180 : 120;
      ctx.strokeStyle = 'rgba(249, 115, 22, 0.85)';
      ctx.fillStyle = 'rgba(249, 115, 22, 0.14)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(worldX, worldY, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (activeTool) {
      const check = canPlaceUnitAt(sim, activeTool, worldX, worldY);
      const spec = UNIT_SPECS[activeTool];
      const color = check.ok ? 'rgba(34, 197, 94, 0.85)' : 'rgba(239, 68, 68, 0.85)';
      if (spec.range > 0) {
        ctx.strokeStyle = check.ok ? 'rgba(56, 189, 248, 0.45)' : 'rgba(239, 68, 68, 0.35)';
        ctx.fillStyle = check.ok ? 'rgba(56, 189, 248, 0.08)' : 'rgba(239, 68, 68, 0.08)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(worldX, worldY, spec.range, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(worldX, worldY, 17, 0, Math.PI * 2);
      ctx.stroke();
      ctx.save();
      ctx.globalAlpha = 0.72;
      drawTacticalUnit(ctx, activeTool, worldX, worldY, Math.PI, 0, 0, 1, check.onRooftop);
      ctx.restore();
    }
  }

  ctx.restore();
}

function drawTacticalUnit(
  ctx: CanvasRenderingContext2D,
  type: UnitType,
  x: number,
  y: number,
  angle: number,
  recoil: number,
  muzzleFlash: number,
  level: number,
  onRooftop: boolean
): void {
  ctx.save();
  ctx.translate(x, y);

  // Rooftop elevation indicator halo
  if (onRooftop) {
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.6)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.rotate(angle);

  if (type === 'barricade') {
    // Concrete Jersey barrier with yellow/black hazard stripes
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(-7, -18, 16, 38);
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-7, -19, 14, 38);
    ctx.fillStyle = '#eab308';
    for (let yy = -17; yy < 16; yy += 8) {
      ctx.fillRect(-6, yy, 12, 3.5);
    }
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-7, -19, 14, 38);
  } else if (type === 'evac_station') {
    // Military medical/evacuation shelter tent + beacon
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    ctx.fillRect(-16, -13, 34, 28);
    ctx.fillStyle = '#1e3a34';
    ctx.fillRect(-17, -14, 34, 28);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 1.8;
    ctx.strokeRect(-17, -14, 34, 28);
    // White cross
    ctx.fillStyle = '#ecfdf5';
    ctx.fillRect(-7, -2.5, 14, 5);
    ctx.fillRect(-2.5, -7, 5, 14);
  } else if (type === 'mg_bunker') {
    // Sandbag perimeter ring
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.arc(2, 2, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#8b7355';
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * 11, Math.sin(a) * 11, 5.5, 3.5, a + Math.PI / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    // Gunner + heavy MG barrel
    ctx.fillStyle = '#3f4f3c';
    ctx.beginPath();
    ctx.arc(-2, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0 - recoil, -2, 20, 4);
  } else if (type === 'mortar') {
    // Mortar pit + tube
    ctx.fillStyle = '#786348';
    ctx.beginPath();
    ctx.arc(0, 0, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#29303b';
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#64748b';
    ctx.fillRect(-4 - recoil, -3.5, 16, 7);
    ctx.fillStyle = '#365314';
    ctx.beginPath();
    ctx.arc(-5, -6, 4.5, 0, Math.PI * 2);
    ctx.fill();
  } else if (type === 'sniper') {
    // Tactical ghillie recon sniper
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(2, 2, 9, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#365314';
    ctx.beginPath();
    ctx.ellipse(0, 0, 7, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();
    // Long precision barrel
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(2 - recoil, -1.3, 21, 2.6);
    ctx.fillStyle = '#4d7c0f';
    ctx.beginPath();
    ctx.arc(1, 0, 4.2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // Rifle squad soldier
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.arc(2, 2, 8.5, 0, Math.PI * 2);
    ctx.fill();
    // Tactical flashlight cone
    ctx.fillStyle = 'rgba(254, 240, 138, 0.09)';
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(74, -22);
    ctx.lineTo(74, 22);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#3f533c';
    ctx.beginPath();
    ctx.ellipse(0, 0, 6.5, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(2 - recoil, -1.5, 14, 3);
    // Helmet
    ctx.fillStyle = '#4d6149';
    ctx.beginPath();
    ctx.arc(1, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Muzzle flash star
  if (muzzleFlash > 0) {
    ctx.fillStyle = '#fef08a';
    ctx.beginPath();
    ctx.ellipse(type === 'sniper' ? 25 : 20, 0, 7, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Level chevrons (Lv 2 / Lv 3)
  if (level > 1) {
    ctx.rotate(-angle);
    ctx.fillStyle = '#fbbf24';
    for (let i = 0; i < level - 1; i++) {
      ctx.fillRect(-5 + i * 6, 13, 4, 3);
    }
  }

  ctx.restore();
}
