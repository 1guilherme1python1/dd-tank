import { drawWeaponProjectile, trailColor } from "./weaponProjectile";
import { drawMonster, monsterColor } from "./monsters";
import { CharacterMotion } from "./characterMotion";
import { levelColor } from "./levelColors";
import {
  MAX_LEVEL,
  PLAYER_RADIUS,
  PROJECTILE_RADIUS,
  EQUIPMENT_CATALOG,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type MapId,
  type MatchPlayerState,
  type MatchState,
  type TrajectoryPoint,
} from "@ddtank/shared";
import type { EffectsFrame, Fx, ShotAnim } from "./effects";
import {
  DEBRIS_GRAVITY,
  DEBRIS_MS,
  EMBER_MS,
  EXPLOSION_MS,
  FLASH_MS,
  FLOAT_MS,
  HIT_MS,
  MUZZLE_MS,
  RING_MS,
  SHOCK_MS,
  SMOKE_MS,
  SPARK_MS,
} from "./shotDirector";
import { pirateRenderer } from "./pirate";
import { CHARACTER_HEIGHT, PIXEL, type PixelAssets } from "./pixelAssets";
import { syncTerrainLayer, type TerrainLayer } from "./terrainLayer";

const reducedMotion = typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)");
const R = PLAYER_RADIUS;
const TAU = Math.PI * 2;
/** Segundos de rastro atrás do projétil. */
const TRAIL_SECONDS = 0.4;
/**
 * Distância da boca do canhão até o centro do personagem. Igual ao MUZZLE_OFFSET do servidor
 * (shared/src/physics.ts), que é de onde sai o projétil. Desenhar a boca aqui alinha tudo.
 */
const MUZZLE_OFFSET = R + 4;
/** Comprimento da linha de mira, a partir da boca do canhão. */
const AIM_LENGTH_PX = 165;
/** Raio do arco que mostra o intervalo de mira permitido no terreno atual. */
const AIM_ARC_RADIUS = 52;
const AIM_INK = "#1a0c06";
const AIM_GOLD = "#fde047";
const AIM_FIRE = "#fb923c";
const AIM_FIRE_CORE = "#fef08a";

/**
 * Mira de alto contraste, estilo DDTank: traços pixel art que correm da boca do canhão até a ponta,
 * retícula pulsante na ponta, arco com o intervalo permitido e o ângulo atual. Só o jogador da vez vê.
 */
function drawAimGuide(ctx: CanvasRenderingContext2D, p: MatchPlayerState, dir: number, nowMs: number): void {
  const aim = (p.aimAngle * Math.PI) / 180;
  const m = muzzlePoint(p);
  const ex = m.x + dir * Math.cos(aim) * AIM_LENGTH_PX;
  const ey = m.y - Math.sin(aim) * AIM_LENGTH_PX;
  const fire = p.powerArmed;
  const body = fire ? AIM_FIRE : AIM_GOLD;
  const core = fire ? AIM_FIRE_CORE : "#ffffff";

  ctx.save();
  // Arco: intervalo de mira permitido neste terreno (cone clampado pelo servidor).
  const bounds = { min: p.minAimAngle, max: p.maxAimAngle };
  const arcPoint = (deg: number) => {
    const t = (deg * Math.PI) / 180;
    return { x: p.x + dir * Math.cos(t) * AIM_ARC_RADIUS, y: p.y - Math.sin(t) * AIM_ARC_RADIUS };
  };
  ctx.beginPath();
  for (let i = 0; i <= 24; i++) {
    const pt = arcPoint(bounds.min + ((bounds.max - bounds.min) * i) / 24);
    if (i === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  }
  ctx.strokeStyle = "rgba(190,242,100,0.55)";
  ctx.lineWidth = 3;
  ctx.stroke();
  for (const deg of [bounds.min, bounds.max]) {
    const a1 = arcPoint(deg);
    const a2 = { x: p.x + dir * Math.cos((deg * Math.PI) / 180) * (AIM_ARC_RADIUS + 7), y: p.y - Math.sin((deg * Math.PI) / 180) * (AIM_ARC_RADIUS + 7) };
    ctx.beginPath();
    ctx.moveTo(a1.x, a1.y);
    ctx.lineTo(a2.x, a2.y);
    ctx.strokeStyle = AIM_INK;
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.strokeStyle = "#d9f99d";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // Linha de mira: contorno escuro grosso por baixo, traços vibrantes e núcleo claro por cima.
  const dash = [10, 6];
  const march = -((nowMs / 28) % 16);
  ctx.beginPath();
  ctx.moveTo(m.x, m.y);
  ctx.lineTo(ex, ey);
  ctx.lineCap = "butt";
  ctx.setLineDash(dash);
  ctx.lineDashOffset = march;
  ctx.strokeStyle = AIM_INK;
  ctx.lineWidth = 8;
  ctx.stroke();
  ctx.strokeStyle = body;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.setLineDash([4, 10]);
  ctx.lineDashOffset = march;
  ctx.strokeStyle = core;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.setLineDash([]);

  // Retícula pixel art na ponta: pulsa em passos, com contorno escuro espesso.
  const s = 8 + Math.round(2 * Math.sin(nowMs / 150));
  const rx = snap(ex) - s / 2;
  const ry = snap(ey) - s / 2;
  ctx.fillStyle = AIM_INK;
  ctx.fillRect(rx - 2, ry - 2, s + 4, s + 4);
  ctx.fillStyle = body;
  ctx.fillRect(rx, ry, s, s);
  ctx.fillStyle = core;
  ctx.fillRect(snap(ex) - 1, snap(ey) - 1, 2, 2);

  // Badge com o ângulo atual, sempre na horizontal, com contorno escuro.
  const label = `${Math.round(p.aimAngle)}°`;
  ctx.font = "bold 13px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  const bx = ex + dir * 12;
  const by = ey - 14;
  ctx.lineWidth = 4;
  ctx.strokeStyle = AIM_INK;
  ctx.strokeText(label, bx, by);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(label, bx, by);
  ctx.restore();
}

const RECOIL_MS = 180;
/** Fração do caminho até a inclinação-alvo percorrida a cada quadro. */
const TILT_EASE = 0.2;
/** Inclinação visual de cada personagem (radianos), suavizada quadro a quadro. */
const visualTilt = new Map<string, number>();
/** Aproxima a inclinação visual do alvo (graus do servidor) e devolve o valor em radianos. */
function smoothTilt(playerId: string, targetDeg: number): number {
  const target = (targetDeg * Math.PI) / 180;
  const current = visualTilt.get(playerId) ?? target;
  const next = current + (target - current) * TILT_EASE;
  visualTilt.set(playerId, next);
  return next;
}

/** Gira o contexto em torno dos pés do personagem (x, y + R). Use ctx.save/restore em volta. */
function rotateAroundFeet(ctx: CanvasRenderingContext2D, x: number, y: number, rad: number): void {
  ctx.translate(x, y + R);
  ctx.rotate(rad);
  ctx.translate(-x, -(y + R));
}

/** Cores do céu por mapa (também usadas na prévia do lobby). */
export const SKY: Record<MapId, [string, string]> = {
  meadow: ["#7dd3fc", "#e0f2fe"],
  canyon: ["#f97316", "#fde68a"],
  islands: ["#1e3a8a", "#38bdf8"],
};

/** Nuvens fixas (mesma posição em todos os mapas). */
const CLOUDS = [
  { x: 220, y: 120, s: 1 },
  { x: 760, y: 80, s: 1.3 },
  { x: 1260, y: 160, s: 0.9 },
  { x: 1480, y: 90, s: 1.1 },
];

/** Quantiza um valor para a grade de pixel. */
function snap(v: number): number {
  return Math.round(v / PIXEL) * PIXEL;
}

/**
 * Disco feito de blocos 4×4. Cada bloco recebe a cor da primeira faixa cujo limite (fração do raio)
 * ele não ultrapassa. Substitui os gradientes suaves por pixel art.
 */
function pixelDisc(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  bands: ReadonlyArray<readonly [number, string]>,
): void {
  if (r <= 0) return;
  const x0 = Math.floor((cx - r) / PIXEL) * PIXEL;
  const y0 = Math.floor((cy - r) / PIXEL) * PIXEL;
  for (let gy = y0; gy <= cy + r; gy += PIXEL) {
    for (let gx = x0; gx <= cx + r; gx += PIXEL) {
      const d = Math.hypot(gx + PIXEL / 2 - cx, gy + PIXEL / 2 - cy) / r;
      if (d > 1) continue;
      let color = bands[bands.length - 1][1];
      for (const [limit, c] of bands) {
        if (d <= limit) {
          color = c;
          break;
        }
      }
      ctx.fillStyle = color;
      ctx.fillRect(gx, gy, PIXEL, PIXEL);
    }
  }
}

function drawSky(ctx: CanvasRenderingContext2D, mapId: MapId, assets: PixelAssets): void {
  const background = assets.backgrounds[mapId];
  if (background) {
    ctx.drawImage(background, 0, 0, WORLD_WIDTH, WORLD_HEIGHT);
    return;
  }

  const [top, bottom] = SKY[mapId];
  const sky = ctx.createLinearGradient(0, 0, 0, WORLD_HEIGHT);
  sky.addColorStop(0, top);
  sky.addColorStop(1, bottom);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

  // Silhuetas distantes, uma por tipo de mapa.
  ctx.save();
  if (mapId === "meadow") {
    ctx.fillStyle = "#86efac";
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.ellipse(400, 800, 760, 200, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = "#4ade80";
    ctx.globalAlpha = 0.5;
    ctx.beginPath();
    ctx.ellipse(1200, 820, 820, 210, 0, 0, TAU);
    ctx.fill();
  } else if (mapId === "canyon") {
    ctx.fillStyle = "#9a3412";
    ctx.globalAlpha = 0.35;
    ctx.fillRect(60, 430, 260, 330);
    ctx.fillRect(1280, 380, 300, 380);
    ctx.fillRect(700, 520, 180, 200);
  } else {
    ctx.fillStyle = "#e0f2fe";
    ctx.globalAlpha = 0.25;
    ctx.beginPath();
    ctx.ellipse(800, 120, 140, 26, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();

  ctx.save();
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  for (const cloud of CLOUDS) {
    ctx.beginPath();
    ctx.ellipse(cloud.x, cloud.y, 70 * cloud.s, 26 * cloud.s, 0, 0, TAU);
    ctx.ellipse(cloud.x + 50 * cloud.s, cloud.y + 8, 50 * cloud.s, 20 * cloud.s, 0, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

/** Partículas atrás do terreno e dos personagens. */
function drawMotes(ctx: CanvasRenderingContext2D, mapId: MapId, ms: number) {
  const night = mapId === "islands";
  ctx.save();
  ctx.fillStyle = night ? "#afffff" : mapId === "meadow" ? "#fff997" : "#ffce6a";
  for (let i = 1; i <= 52; i++) {
    const t = i * 7.31 + ms * 0.001;
    const x = (i * 361 + ms * (0.007 + (i % 3) * 0.003)) % WORLD_WIDTH;
    const y = 120 + ((i * 173 + ms * 0.009) % 600) + Math.sin(t) * 11;
    const radius = 1 + (i % 3) * 0.55;
    ctx.globalAlpha = 0.45 + 0.38 * Math.sin(t * 1.8);
    ctx.beginPath();
    ctx.ellipse(x, y, radius, night ? radius : radius * 0.63, t, 0, TAU);
    ctx.fill();
    if (night) {
      ctx.globalAlpha *= 0.19;
      ctx.beginPath();
      ctx.arc(x, y, radius * 3, 0, TAU);
      ctx.fill();
    }
  }
  ctx.restore();
}

/** Faixa avermelhada na borda inferior: indica a zona de abismo. Fica atrás do terreno. */
function drawAbyss(ctx: CanvasRenderingContext2D): void {
  const top = WORLD_HEIGHT - 140;
  const gradient = ctx.createLinearGradient(0, top, 0, WORLD_HEIGHT);
  gradient.addColorStop(0, "rgba(127,29,29,0)");
  gradient.addColorStop(1, "rgba(127,29,29,0.85)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, top, WORLD_WIDTH, 140);

  ctx.save();
  ctx.font = "600 16px system-ui, sans-serif";
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  ctx.fillStyle = "rgba(254,226,226,0.7)";
  ctx.fillText("ABISMO", WORLD_WIDTH - 24, WORLD_HEIGHT - 14);
  ctx.restore();
}

/** Posição da boca do canhão: de onde sai o projétil (mesma conta do servidor). */
function muzzlePoint(p: MatchPlayerState): { x: number; y: number } {
  const dir = p.facing === "right" ? 1 : -1;
  const a = (p.aimAngle * Math.PI) / 180;
  return { x: p.x + dir * Math.cos(a) * MUZZLE_OFFSET, y: p.y - Math.sin(a) * MUZZLE_OFFSET };
}

interface PlayerDraw {
  /** Inclinação da rampa (radianos), com balanço de caminhada. */
  tilt: number;
  step: number;
  walk: number;
  brace: number;
  /** Intensidade do recuo (0 a 1). */
  recoil: number;
}

/** Sombra oval pixelada sob os pés (três faixas de blocos). */
function drawPixelShadow(ctx: CanvasRenderingContext2D, cx: number, cy: number, halfW: number): void {
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  const rows: ReadonlyArray<readonly [number, number]> = [
    [cy - PIXEL, 0.6],
    [cy, 1],
    [cy + PIXEL, 0.6],
  ];
  for (const [ry, f] of rows) {
    const w = halfW * 2 * f;
    ctx.fillRect(snap(cx - w / 2), snap(ry), Math.max(PIXEL, snap(w)), PIXEL);
  }
}

/** Invisível visto por aliado ou pelo próprio jogador: translúcido, não some. */
const GHOST_ALPHA = 0.38;

/** Texto pequeno com contorno escuro, para as etiquetas CONGELADO e INVISÍVEL. */
function drawTag(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  baseline: CanvasTextBaseline,
): void {
  ctx.font = "bold 11px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = baseline;
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(15,23,42,0.9)";
  ctx.strokeText(text, x, y);
  ctx.fillStyle = color;
  ctx.fillText(text, x, y);
}

/** Anel tracejado lilás e ciano em volta de quem está invisível (só visível para aliados). */
function drawGhostRing(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.beginPath();
  ctx.arc(x, y, R + 9, 0, TAU);
  ctx.setLineDash([3, 4]);
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#c084fc";
  ctx.stroke();
  ctx.lineDashOffset = 3.5;
  ctx.strokeStyle = "#67e8f9";
  ctx.stroke();
  ctx.lineDashOffset = 0;
  ctx.setLineDash([]);
}

/** Bloco de gelo translúcido em volta do personagem congelado, com brilhos em pixel. */
function drawIceBlock(ctx: CanvasRenderingContext2D, x: number, topY: number, feetY: number): void {
  const left = x - R - 10;
  const top = topY - 6;
  const w = 2 * (R + 10);
  const h = feetY - top + 8;
  ctx.fillStyle = "rgba(186,230,253,0.38)";
  ctx.fillRect(left, top, w, h);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#7dd3fc";
  ctx.strokeRect(left, top, w, h);
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.fillRect(left + 4, top + 4, 6, 6);
  ctx.fillRect(left + 12, top + 4, 3, 3);
  ctx.fillRect(left + w - 10, top + h - 14, 4, 4);
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  p: MatchPlayerState,
  isLocal: boolean,
  isActive: boolean,
  nowMs: number,
  d: PlayerDraw,
  ghost: boolean,
): void {
  const { x, y } = p;
  const dir = p.facing === "right" ? 1 : -1;
  const feetY = y + R;
  // Topo do boneco: usado para posicionar nome, HP e a seta acima da cabeça.
  const boss = p.monster === "kraken";
  const monsterHeight = boss ? 108 : 70;
  const topY = feetY - (p.monster ? monsterHeight : CHARACTER_HEIGHT - 16 * d.walk);

  ctx.save();
  ctx.globalAlpha = (p.connected ? 1 : 0.45) * (ghost ? GHOST_ALPHA : 1);

  if (isLocal) {
    ctx.beginPath();
    ctx.arc(x, y, R + 6, 0, TAU);
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const barY = topY - 12;
  if (isActive) {
    // Anel pulsante e seta acima da cabeça: quem está jogando agora.
    ctx.beginPath();
    ctx.arc(x, y, R + 7 + 2 * Math.sin(nowMs / 200), 0, TAU);
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 3;
    ctx.stroke();

    const tipY = barY - 25 + 3 * Math.sin(nowMs / 250);
    ctx.beginPath();
    ctx.moveTo(x, tipY);
    ctx.lineTo(x - 7, tipY - 12);
    ctx.lineTo(x + 7, tipY - 12);
    ctx.closePath();
    ctx.fillStyle = "#fde047";
    ctx.fill();

    // Mira de alto contraste: só para quem está jogando (e para ninguém mais).
    if (isLocal) drawAimGuide(ctx, p, dir, nowMs);
  }

  // A sombra acompanha a inclinação do corpo durante o rastejo.
  ctx.save();
  rotateAroundFeet(ctx, x, y, d.tilt * d.walk);
  drawPixelShadow(ctx, x, feetY + 1, R * (0.9 + 0.42 * d.walk));

  ctx.restore();

  // 2v2: anel na cor do time sob os pés, para não confundir aliado e adversário com o mesmo avatar.
  if (p.team) {
    ctx.beginPath();
    ctx.ellipse(x, feetY + 3, R + 4, 5, 0, 0, TAU);
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  ctx.save();
  rotateAroundFeet(ctx, x, y, d.tilt);
  ctx.translate(x, feetY);
  if (p.monster) {
    const scale = monsterHeight / 145;
    ctx.scale(dir * scale, scale);
    drawMonster(ctx, p.monster, (reducedMotion && reducedMotion.matches) || p.frozenTurns ? 0 : nowMs, d.brace, d.recoil, boss && p.hp <= p.maxHp / 2);
  } else {
    const scale = CHARACTER_HEIGHT / 180;
    ctx.scale(dir * scale, scale);
    ctx.translate(-184, -304);
    const resting = !p.equipped?.weapon && d.brace < 0.02 && !d.recoil;
    pirateRenderer(ctx, p.avatarId, p.equipped).draw(nowMs, {
      battle: true,
      empty: resting,
      step: d.step,
      walk: d.walk,
      brace: d.brace,
      kick: d.recoil,
      aim: (p.aimAngle * Math.PI) / 180 + dir * d.tilt,
    });
  }
  ctx.restore();
  if (ghost) drawGhostRing(ctx, x, y);
  if (p.frozenTurns > 0) drawIceBlock(ctx, x, topY, feetY);

  // Apelido e barra de HP ficam sempre na horizontal, fora da rotação.
  const nameY = barY - 4;
  ctx.font = "bold 13px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(15,23,42,0.9)";
  ctx.fillStyle = isLocal ? "#fde047" : "#f8fafc";
  const level = p.level ?? 1;
  const label = p.monster ? "" : "Nv." + level + " ";
  const prefixWidth = ctx.measureText(label).width;
  const nickWidth = ctx.measureText(p.nickname).width;
  ctx.strokeText(p.nickname, x + prefixWidth/2, nameY);
  ctx.fillText(p.nickname, x + prefixWidth/2, nameY);
  const tint = levelColor(level);
  const pulse = reducedMotion && reducedMotion.matches ? 0.5 : (1 + Math.sin(nowMs * 0.003 + level)) / 2;
  ctx.save();
  ctx.shadowColor = tint.mid;
  ctx.shadowBlur = (3 + 5 * pulse) * (level === MAX_LEVEL ? 1.5 : 1);
  ctx.strokeText(label, x - nickWidth / 2, nameY);
  ctx.fillStyle = tint.light;
  ctx.fillText(label, x - nickWidth / 2, nameY);
  ctx.restore();

  // Barra de HP.
  const barWidth = boss ? 96 : 44;
  const barHeight = 6;
  const barX = x - barWidth / 2;
  const ratio = Math.max(0, Math.min(1, p.hp / p.maxHp));
  ctx.fillStyle = "#334155";
  ctx.fillRect(barX, barY, barWidth, barHeight);
  ctx.fillStyle = ratio > 0.5 ? "#22c55e" : ratio > 0.25 ? "#eab308" : "#ef4444";
  ctx.fillRect(barX, barY, barWidth * ratio, barHeight);
  // Contorno da barra na cor do time (2v2): mesmo com avatares iguais, o time fica visível.
  ctx.strokeStyle = p.team ? p.color : "#0f172a";
  ctx.lineWidth = p.team ? 2 : 1;
  ctx.strokeRect(barX, barY, barWidth, barHeight);

  if (p.frozenTurns > 0) drawTag(ctx, `CONGELADO (${p.frozenTurns})`, x, barY - 20, "#e0f2fe", "bottom");
  if (ghost) drawTag(ctx, `INVISÍVEL (${p.invisibleTurns})`, x, feetY + 16, "#e9d5ff", "top");

  if (!p.connected) {
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#fca5a5";
    ctx.fillText("desconectado", x, feetY + 6);
  }
  ctx.restore();
}

/** Posição do projétil no instante t (segundos), interpolada entre os pontos da trajetória. */
function locate(points: readonly TrajectoryPoint[], t: number): { x: number; y: number } {
  const last = points.length - 1;
  if (t >= points[last].t) return points[last];
  let i = 0;
  while (i < last - 1 && points[i + 1].t <= t) i++;
  const a = points[i];
  const b = points[i + 1];
  const k = b.t === a.t ? 0 : (t - a.t) / (b.t - a.t);
  return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
}

const POWER_FIRE_COLORS = ["#fde047", "#fb923c", "#ef4444", "#7f1d1d"];
const POWER_AURA_COLORS = ["#fde047", "#fb923c", "#ef4444"];
/** Rastro do Power é mais longo que o do tiro comum. */
const POWER_TRAIL_SECONDS = 0.8;

/** Rastro de fogo em blocos 4x4 e 6x6, com faíscas soltas. Mais quente perto da cabeça. */
function drawFireTrail(
  ctx: CanvasRenderingContext2D,
  trail: ReadonlyArray<{ x: number; y: number }>,
  elapsed: number,
): void {
  const n = trail.length;
  const shift = Math.floor(elapsed * 20);
  trail.forEach((p, i) => {
    const heat = (i + 1) / (n + 1);
    const size = heat > 0.5 ? 6 : 4;
    ctx.globalAlpha = 0.3 + heat * 0.6;
    ctx.fillStyle = POWER_FIRE_COLORS[(i + shift) % POWER_FIRE_COLORS.length];
    ctx.fillRect(snap(p.x) - size / 2, snap(p.y) - size / 2 - (i % 2) * 2, size, size);
    if (i % 3 === 0) {
      ctx.fillStyle = "#fef3c7";
      ctx.fillRect(snap(p.x + ((i * 7) % 9) - 4), snap(p.y - 6 - ((i * 5) % 8)), PIXEL, PIXEL);
    }
  });
  ctx.globalAlpha = 1;
}

/** Aura do Power armado: brasas pixel art subindo pela borda do personagem. Desenhada antes dele. */
function drawPowerAura(ctx: CanvasRenderingContext2D, p: MatchPlayerState, nowMs: number): void {
  const count = 12;
  const shift = Math.floor(nowMs / 120);
  ctx.save();
  for (let i = 0; i < count; i++) {
    const phase = (nowMs / 700 + i / count) % 1;
    const angle = (i / count) * TAU;
    const x = p.x + Math.cos(angle) * (R + 4);
    const y = p.y + Math.sin(angle) * (R + 4) - phase * 26;
    const size = i % 3 === 0 ? 6 : 4;
    ctx.globalAlpha = (1 - phase) * 0.9;
    ctx.fillStyle = POWER_AURA_COLORS[(i + shift) % POWER_AURA_COLORS.length];
    ctx.fillRect(snap(x) - size / 2, snap(y) - size / 2, size, size);
  }
  ctx.restore();
}

function drawProjectile(ctx: CanvasRenderingContext2D, shot: ShotAnim, now: number, caster?: MatchPlayerState): void {
  const monster = caster?.monster;
  const weapon = caster?.equipped?.weapon;
  const family = (weapon && EQUIPMENT_CATALOG[weapon]?.family) ?? "cannon_classic";
  const { projectile, startedAt, power } = shot;
  const elapsed = Math.max(0, now - startedAt) / 1000;
  const head = locate(projectile.trajectory, elapsed);

  // Rastro: pontos dos últimos TRAIL_SECONDS, até a cabeça.
  const trail = projectile.trajectory.filter((p) => p.t <= elapsed && p.t >= elapsed - TRAIL_SECONDS);
  ctx.save();
  if (monster) {
    const color = monsterColor[monster];
    const r = monster === "kraken" ? 13 : 9;
    ctx.fillStyle = color;
    for (let i = 0; i < trail.length; i += 2) {
      const f = (i + 1) / trail.length;
      ctx.globalAlpha = f * 0.75;
      ctx.beginPath();
      ctx.arc(trail[i].x, trail[i].y, r * f * 0.75, 0, TAU);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.shadowColor = color;
    ctx.shadowBlur = 12;
    ctx.translate(head.x, head.y);
    ctx.rotate(elapsed * 8);
    ctx.scale(r / 10, r / 10);
    const orb = ctx.createRadialGradient(-2, -3, 0, 0, 0, 11);
    orb.addColorStop(0, "white");
    orb.addColorStop(0.65, color);
    orb.addColorStop(1, "#351841");
    ctx.fillStyle = orb;
    ctx.beginPath();
    if (monster === "bud") {
      ctx.moveTo(0, -13);
      ctx.bezierCurveTo(25, 17, -25, 17, 0, -13);
    } else if (monster === "frost") {
      for (let i = 0; i < 12; i++) {
        const size = i % 2 ? 6 : 14;
        ctx.lineTo(size * Math.cos(i * TAU / 12), size * Math.sin(i * TAU / 12));
      }
      ctx.closePath();
    } else {
      ctx.arc(0, 0, 10, 0, TAU);
    }
    ctx.fill();
    ctx.strokeStyle = "#fff6cd";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (power && projectile.kind !== "teleport") {
    const fireTrail = projectile.trajectory.filter((p) => p.t <= elapsed && p.t >= elapsed - POWER_TRAIL_SECONDS);
    drawFireTrail(ctx, fireTrail, elapsed);
  }
  if (projectile.kind === "teleport" && trail.length > 1) {
    // Avião: rastro branco-ciano contínuo.
    ctx.beginPath();
    ctx.moveTo(trail[0].x, trail[0].y);
    for (const p of trail) ctx.lineTo(p.x, p.y);
    ctx.lineTo(head.x, head.y);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(224,242,254,0.85)";
    ctx.stroke();
  } else if (projectile.kind === "ice") {
    // Gelo: rastro de flocos azuis em blocos de 4 px, alternando dois tons.
    for (const [i, p] of trail.entries()) {
      ctx.globalAlpha = 0.75;
      ctx.fillStyle = i % 2 ? "#e0f2fe" : "#38bdf8";
      ctx.fillRect(snap(p.x) - PIXEL / 2, snap(p.y) - PIXEL / 2, PIXEL, PIXEL);
    }
    ctx.globalAlpha = 1;
  } else if (projectile.kind !== "teleport") {
    ctx.fillStyle = projectile.kind === "boosted" ? "#fb923c" : trailColor(family);
    for (const p of trail) {
      ctx.globalAlpha = 0.6;
      ctx.fillRect(snap(p.x) - PIXEL / 2, snap(p.y) - PIXEL / 2, PIXEL, PIXEL);
    }
    ctx.globalAlpha = 1;
  }

  if (head.y < 0) {
    // Fora do topo do mapa: seta indicando a altura em metros (pixels do mundo).
    const x = Math.min(WORLD_WIDTH - 40, Math.max(40, head.x));
    ctx.beginPath();
    ctx.moveTo(x, 40);
    ctx.lineTo(x - 9, 60);
    ctx.lineTo(x + 9, 60);
    ctx.closePath();
    ctx.fillStyle = "#fde047";
    ctx.fill();
    ctx.font = "bold 16px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillStyle = "#fef9c3";
    ctx.fillText(`▲ ${Math.round(-head.y)}m`, x, 36);
  } else if (projectile.kind === "teleport") {
    // Avião de papel orientado pela direção do voo (última parte da trajetória).
    const before = locate(projectile.trajectory, Math.max(0, elapsed - 0.04));
    const angle = Math.atan2(head.y - before.y, head.x - before.x);
    ctx.translate(head.x, head.y);
    ctx.rotate(angle);
    ctx.shadowColor = "#7dd3fc";
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-10, -8);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-10, 8);
    ctx.closePath();
    ctx.fillStyle = "#f8fafc";
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2;
    ctx.fill();
    ctx.stroke();
  } else if (projectile.kind === "ice") {
    // Cristal de gelo: disco azul claro com núcleo branco, sem a bala de canhão.
    pixelDisc(ctx, head.x, head.y, PROJECTILE_RADIUS + 3, [
      [0.45, "#ffffff"],
      [1, "#38bdf8"],
    ]);
  } else {
    const before = locate(projectile.trajectory, Math.max(0, elapsed - 0.02));
    const after = locate(projectile.trajectory, elapsed + 0.02);
    const angle = Math.atan2(after.y - before.y, after.x - before.x);
    ctx.translate(head.x, head.y);
    drawWeaponProjectile(ctx, family, angle, reducedMotion && reducedMotion.matches ? 0 : elapsed,
      power, projectile.kind === "boosted");
  }
  ctx.restore();
}

function easeOut(p: number): number {
  return 1 - (1 - p) * (1 - p);
}

/** Clarão e fumaça na boca do canhão, na direção do disparo. */
function drawMuzzle(ctx: CanvasRenderingContext2D, fx: Extract<Fx, { kind: "muzzle" }>, age: number): void {
  if (age < 0) return;
  const p = Math.min(1, age / MUZZLE_MS);
  const e = easeOut(p);
  ctx.save();

  const fxX = fx.x + fx.dx * 6;
  const fxY = fx.y + fx.dy * 6;
  const flareR = 26 * (1 - p) + 10;
  ctx.globalAlpha = 1 - p;
  pixelDisc(ctx, fxX, fxY, flareR, [
    [0.4, "#ffffff"],
    [0.7, "#fde047"],
    [1, "#fb923c"],
  ]);

  // Três ou quatro puffs de fumaça branca saindo do cano.
  for (let i = 0; i < 4; i++) {
    const d = 12 + i * 9 + 26 * e;
    const side = (i % 2 ? 1 : -1) * 5 * e;
    const px = fx.x + fx.dx * d - fx.dy * side;
    const py = fx.y + fx.dy * d + fx.dx * side - 4 * e * (i + 1);
    ctx.globalAlpha = 0.55 * (1 - p);
    pixelDisc(ctx, px, py, 4 + 7 * e + i, [[1, "#f1f5f9"]]);
  }
  ctx.restore();
}

/** Flash branco-amarelo do epicentro, em blocos. */
function drawFlash(ctx: CanvasRenderingContext2D, fx: Extract<Fx, { kind: "flash" }>, age: number): void {
  if (age < 0) return;
  const p = Math.min(1, age / FLASH_MS);
  ctx.save();
  ctx.globalAlpha = 1 - p;
  pixelDisc(ctx, fx.x, fx.y, 70, [
    [0.5, "#ffffff"],
    [1, "#fef08a"],
  ]);
  ctx.restore();
}

/** Bola de fogo em blocos 4×4: núcleo branco-amarelo, miolo laranja e borda vermelho-escura. */
function drawFireball(ctx: CanvasRenderingContext2D, fx: Extract<Fx, { kind: "fireball" }>, age: number): void {
  if (age < 0) return;
  const p = Math.min(1, age / EXPLOSION_MS);
  const r = fx.radius * (0.35 + 0.9 * easeOut(p));
  ctx.save();
  ctx.globalAlpha = 1 - p;
  pixelDisc(ctx, fx.x, fx.y, r, [
    [0.3, "#fffff0"],
    [0.55, "#fde047"],
    [0.8, "#f97316"],
    [1, "#991b1b"],
  ]);
  ctx.restore();
}

/** Onda de choque: anel fino que mostra a área de dano. */
function drawShockwave(ctx: CanvasRenderingContext2D, fx: Extract<Fx, { kind: "shockwave" }>, age: number): void {
  if (age < 0) return;
  const p = Math.min(1, age / SHOCK_MS);
  ctx.save();
  ctx.globalAlpha = 0.9 * (1 - p);
  ctx.strokeStyle = "#fef9c3";
  ctx.lineWidth = 3 * (1 - p) + 1;
  ctx.beginPath();
  ctx.arc(fx.x, fx.y, fx.radius * easeOut(p), 0, TAU);
  ctx.stroke();
  ctx.restore();
}

/** Fragmento de terreno em arco parabólico, girando. */
function drawDebris(ctx: CanvasRenderingContext2D, fx: Extract<Fx, { kind: "debris" }>, age: number): void {
  if (age < 0 || age >= DEBRIS_MS) return;
  const t = age / 1000;
  const px = fx.x + fx.vx * t;
  const py = fx.y + fx.vy * t + 0.5 * DEBRIS_GRAVITY * t * t;
  ctx.save();
  ctx.globalAlpha = 1 - age / DEBRIS_MS;
  ctx.translate(px, py);
  ctx.rotate(t * 9 + fx.size);
  ctx.fillStyle = fx.color;
  ctx.fillRect(-fx.size / 2, -fx.size / 2, fx.size, fx.size);
  ctx.restore();
}

/** Nuvem de fumaça em blocos: sobe devagar e se expande enquanto some. */
function drawSmoke(ctx: CanvasRenderingContext2D, fx: Extract<Fx, { kind: "smoke" }>, age: number): void {
  if (age < 0 || age >= SMOKE_MS) return;
  const p = age / SMOKE_MS;
  ctx.save();
  ctx.globalAlpha = 0.38 * (1 - p);
  pixelDisc(ctx, fx.x, fx.y - 50 * easeOut(p), fx.r * (1 + 0.9 * p), [[1, "#44403c"]]);
  ctx.restore();
}

/** Faísca de explosão com gravidade: um bloco 4×4. */
function drawEmber(ctx: CanvasRenderingContext2D, fx: Extract<Fx, { kind: "ember" }>, age: number): void {
  if (age < 0 || age >= EMBER_MS) return;
  const t = age / 1000;
  const px = fx.x + fx.vx * t;
  const py = fx.y + fx.vy * t + 0.5 * DEBRIS_GRAVITY * t * t;
  ctx.save();
  ctx.globalAlpha = 1 - age / EMBER_MS;
  ctx.fillStyle = fx.color;
  ctx.fillRect(snap(px) - PIXEL / 2, snap(py) - PIXEL / 2, PIXEL, PIXEL);
  ctx.restore();
}

/** Anel de flash (partida e chegada do avião): expande, esmaece e deixa um núcleo que some rápido. */
function drawRing(ctx: CanvasRenderingContext2D, fx: Extract<Fx, { kind: "ring" }>, age: number): void {
  if (age < 0) return;
  const p = Math.min(1, age / RING_MS);
  const e = easeOut(p);
  ctx.save();
  ctx.globalAlpha = 1 - p;
  ctx.shadowColor = fx.color;
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(fx.x, fx.y, 10 + 40 * e, 0, TAU);
  ctx.strokeStyle = fx.color;
  ctx.lineWidth = 4 - 2 * p;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(fx.x, fx.y, 8 * (1 - p) + 2, 0, TAU);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();
}

/** Partícula da cura: bloco que sai do ponto de origem, sobe e some. */
function drawSpark(ctx: CanvasRenderingContext2D, fx: Extract<Fx, { kind: "spark" }>, age: number): void {
  if (age < 0) return;
  const p = Math.min(1, age / SPARK_MS);
  const e = easeOut(p);
  const px = fx.x + fx.dx * e;
  const py = fx.y + fx.dy * e;
  ctx.save();
  ctx.globalAlpha = 1 - p;
  ctx.fillStyle = fx.color;
  ctx.fillRect(snap(px) - PIXEL / 2, snap(py) - PIXEL / 2, PIXEL, PIXEL);
  ctx.restore();
}

/** Texto flutuante com pop de entrada (1.35 → 1.0) e contorno escuro. */
function drawFloatText(ctx: CanvasRenderingContext2D, fx: Extract<Fx, { kind: "float" }>, age: number): void {
  if (age < 0) return;
  const p = Math.min(1, age / FLOAT_MS);
  const pop = age < 120 ? 1.35 - 0.35 * easeOut(age / 120) : 1;
  const y = -40 * easeOut(p);
  ctx.save();
  ctx.translate(fx.x, fx.y + y);
  ctx.scale(pop, pop);
  ctx.globalAlpha = 1 - p * p;
  ctx.font = `900 ${fx.critical ? 28 : 22}px system-ui, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = fx.critical ? 6 : 4;
  ctx.strokeStyle = "rgba(15,23,42,0.95)";
  ctx.fillStyle = fx.color;
  ctx.strokeText(fx.text, 0, 0);
  ctx.fillText(fx.text, 0, 0);
  ctx.restore();
}

/** Marcador discreto (X) para jogadores eliminados que ficaram no mapa. */
function drawDeadMarker(ctx: CanvasRenderingContext2D, p: MatchPlayerState): void {
  const s = 9;
  ctx.save();
  ctx.strokeStyle = "rgba(148,163,184,0.85)";
  ctx.lineWidth = 3;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(p.x - s, p.y - s);
  ctx.lineTo(p.x + s, p.y + s);
  ctx.moveTo(p.x + s, p.y - s);
  ctx.lineTo(p.x - s, p.y + s);
  ctx.stroke();
  ctx.restore();
}

/** Flash de dano sobre o personagem: branco (ou vermelho se eliminado), esmaecendo em HIT_MS. */
function drawHitFlash(ctx: CanvasRenderingContext2D, p: MatchPlayerState, effects: EffectsFrame): void {
  for (const fx of effects.fx) {
    if (fx.kind !== "hit" || fx.playerId !== p.playerId) continue;
    const age = effects.now - fx.at;
    if (age < 0 || age >= HIT_MS) continue;
    ctx.save();
    ctx.globalAlpha = 0.75 * (1 - age / HIT_MS);
    ctx.beginPath();
    ctx.arc(p.x, p.y, R + 2, 0, TAU);
    ctx.fillStyle = fx.color;
    ctx.fill();
    ctx.restore();
  }
}

/** Tremor de tela: amplitude decai durante a duração do efeito. Retorna o deslocamento em pixels. */
function shakeOffset(effects: EffectsFrame): [number, number] {
  for (const fx of effects.fx) {
    if (fx.kind !== "shake") continue;
    const age = effects.now - fx.at;
    if (age < 0 || age >= fx.ms) continue;
    const amp = fx.amount * (1 - age / fx.ms);
    return [amp * Math.sin(age * 0.09), amp * 0.6 * Math.cos(age * 0.13)];
  }
  return [0, 0];
}

/** Recuo do canhão do jogador: a última boca de fogo que caiu na posição dele, nos primeiros RECOIL_MS. */
function recoilFor(p: MatchPlayerState, effects: EffectsFrame): number {
  const m = muzzlePoint(p);
  for (const fx of effects.fx) {
    if (fx.kind !== "muzzle") continue;
    const age = effects.now - fx.at;
    if (age < 0 || age >= RECOIL_MS) continue;
    if (Math.hypot(fx.x - m.x, fx.y - m.y) > 6) continue;
    return 1 - easeOut(age / RECOIL_MS);
  }
  return 0;
}

export function renderArena(
  ctx: CanvasRenderingContext2D,
  state: MatchState,
  layer: TerrainLayer,
  localPlayerId: string | null,
  nowMs: number,
  effects: EffectsFrame,
  assets: PixelAssets,
  motions: Map<string, CharacterMotion>,
  charging: boolean,
): void {
  // Refaz o terreno se os assets pixel carregaram depois da partida começar.
  syncTerrainLayer(layer, assets);

  const [dx, dy] = shakeOffset(effects);
  ctx.setTransform(1, 0, 0, 1, dx, dy);
  // Pixel art: nada de suavização nas imagens desenhadas.
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(-40, -40, WORLD_WIDTH + 80, WORLD_HEIGHT + 80);
  // Faixa de fundo maior que a tela: o tremor não deixa borda vazia.
  ctx.fillStyle = "#020617";
  ctx.fillRect(-40, -40, WORLD_WIDTH + 80, WORLD_HEIGHT + 80);
  drawSky(ctx, state.mapId, assets);
  if (state.mapId !== "meadow") drawAbyss(ctx);
  drawMotes(ctx, state.mapId, reducedMotion && reducedMotion.matches ? 0 : nowMs);
  ctx.drawImage(layer.canvas, 0, 0);

  // Fumaça fica atrás dos personagens.
  for (const fx of effects.fx) {
    if (fx.kind === "smoke") drawSmoke(ctx, fx, effects.now - fx.at);
  }

  for (const player of state.players) {
    if (!player.alive && player.y <= WORLD_HEIGHT) drawDeadMarker(ctx, player);
  }
  const viewer = state.players.find((p) => p.playerId === localPlayerId) ?? null;
  for (const confirmed of state.players) {
    if (!confirmed.alive) continue;
    const isLocal = confirmed.playerId === localPlayerId;
    const isActive = confirmed.playerId === state.activePlayerId && state.turnPhase === "AIMING";
    const motion = motions.get(confirmed.playerId) ?? new CharacterMotion();
    motions.set(confirmed.playerId, motion);
    const preparing = isLocal ? charging : confirmed.charging === true;
    const pose = motion.sample(confirmed, effects.now, isActive, isActive && preparing);
    const player = { ...confirmed, x: pose.x, y: pose.y };
    // Invisível: inimigo não aparece nada (nem aura, nem nome). Aliado e o próprio jogador veem translúcido.
    const ghost = player.invisibleTurns > 0;
    const friendly =
      viewer !== null && (player.playerId === viewer.playerId || (viewer.team !== null && player.team === viewer.team));
    if (ghost && !friendly) continue;
    const draw = {
      ...pose,
      tilt: smoothTilt(player.playerId, player.slopeAngle),
      recoil: recoilFor(confirmed, effects),
    };
    if (player.powerArmed) drawPowerAura(ctx, player, nowMs);
    drawPlayer(ctx, player, isLocal, isActive, nowMs, draw, ghost);
    drawHitFlash(ctx, player, effects);
  }

  for (const shot of effects.shots) {
    const caster = state.players.find((p) => p.playerId === shot.shooterId);
    drawProjectile(ctx, shot, effects.now, caster);
  }

  // Efeitos que ficam por cima de tudo.
  for (const fx of effects.fx) {
    const age = effects.now - fx.at;
    switch (fx.kind) {
      case "muzzle":
        drawMuzzle(ctx, fx, age);
        break;
      case "flash":
        drawFlash(ctx, fx, age);
        break;
      case "fireball":
        drawFireball(ctx, fx, age);
        break;
      case "shockwave":
        drawShockwave(ctx, fx, age);
        break;
      case "debris":
        drawDebris(ctx, fx, age);
        break;
      case "ember":
        drawEmber(ctx, fx, age);
        break;
      case "ring":
        drawRing(ctx, fx, age);
        break;
      case "spark":
        drawSpark(ctx, fx, age);
        break;
      case "float":
        drawFloatText(ctx, fx, age);
        break;
      default:
        break;
    }
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
