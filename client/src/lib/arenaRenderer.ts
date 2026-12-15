import {
  PLAYER_RADIUS,
  PROJECTILE_RADIUS,
  POWER_PROJECTILE_SCALE,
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
import { PIXEL, avatarSprite, type PixelAssets, type PixelSprite } from "./pixelAssets";
import { syncTerrainLayer, type TerrainLayer } from "./terrainLayer";

const R = PLAYER_RADIUS;
const TAU = Math.PI * 2;
/** Segundos de rastro atrás do projétil. */
const TRAIL_SECONDS = 0.4;
/**
 * Distância da boca do canhão até o centro do personagem. Igual ao MUZZLE_OFFSET do servidor
 * (shared/src/physics.ts), que é de onde sai o projétil. Desenhar a boca aqui alinha tudo.
 */
const MUZZLE_OFFSET = R + 4;
/** Recuo do canhão no disparo (px) e duração do retorno (ms). */
const RECOIL_PX = 7;
/** Quanto o canhão desce na tela (px) para ficar na altura das mãos dos avatares chibi. */
const CANNON_DROP_PX = 6;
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
/** Tempo que o personagem continua "andando" depois de mudar de posição. */
const WALK_HOLD_MS = 160;

/** Inclinação visual de cada personagem (radianos), suavizada quadro a quadro. */
const visualTilt = new Map<string, number>();
/** Última posição X vista de cada personagem, para detectar movimento. */
const lastX = new Map<string, number>();
/** Até quando o personagem é considerado andando (relógio de Date.now + offset). */
const walkUntil = new Map<string, number>();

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
  fortress: ["#64748b", "#cbd5e1"],
  skyruins: ["#0f766e", "#99f6e4"],
  volcano: ["#7f1d1d", "#fb923c"],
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
  const mapBg = mapId === "meadow" ? assets.meadowBg : (assets.mapBgs[mapId] ?? null);
  if (mapBg) {
    // Fundo pintado à mão, com as nuvens já desenhadas nele: ocupa o quadro inteiro, sem nuvens procedurais por cima.
    ctx.drawImage(mapBg, 0, 0, WORLD_WIDTH, WORLD_HEIGHT);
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

/** Como desenhar um personagem neste quadro: sprites ou procedural, pose e recuo. */
interface PlayerDraw {
  sprite: PixelSprite | null;
  cannon: PixelSprite | null;
  /** Inclinação da rampa (radianos), com balanço de caminhada. */
  tilt: number;
  /** Escala vertical do boneco (respiração parada). */
  squash: number;
  /** Deslocamento vertical do pulinho ao andar (px, negativo = para cima). */
  bob: number;
  /** Recuo do canhão no disparo (px). */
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
  const topY = d.sprite ? feetY - d.sprite.height : y - R;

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

    const tipY = barY - 10 + 3 * Math.sin(nowMs / 250);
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

  // Sombra sob os pés: plana, não gira com a rampa.
  drawPixelShadow(ctx, x, feetY + 1, R * 0.9);

  // 2v2: anel na cor do time sob os pés, para não confundir aliado e adversário com o mesmo avatar.
  if (p.team) {
    ctx.beginPath();
    ctx.ellipse(x, feetY + 3, R + 4, 5, 0, 0, TAU);
    ctx.strokeStyle = p.color;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  if (d.sprite) {
    drawSpriteBody(ctx, x, feetY, dir, d);
  } else {
    drawProceduralBody(ctx, p, dir, d.tilt);
  }
  drawCannon(ctx, p, dir, d);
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
  ctx.strokeText(p.nickname, x, nameY);
  ctx.fillText(p.nickname, x, nameY);

  // Barra de HP.
  const barWidth = 44;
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

/** Boneco em sprite, com pés no chão, respiração parada, pulinho ao andar e espelho para a esquerda. */
function drawSpriteBody(
  ctx: CanvasRenderingContext2D,
  x: number,
  feetY: number,
  dir: number,
  d: PlayerDraw,
): void {
  const sprite = d.sprite;
  if (!sprite) return;
  ctx.save();
  rotateAroundFeet(ctx, x, feetY - R, d.tilt);
  // Origem no meio dos pés: o escalonamento vertical cresce a partir do chão.
  ctx.translate(x, feetY + d.bob);
  ctx.scale(dir, d.squash);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sprite.canvas, -sprite.width / 2, -sprite.height);
  ctx.restore();
}

/** Boneco procedural (fallback quando o sprite não carrega): corpo, capacete e olhos. */
function drawProceduralBody(ctx: CanvasRenderingContext2D, p: MatchPlayerState, dir: number, tilt: number): void {
  const { x, y } = p;
  ctx.save();
  rotateAroundFeet(ctx, x, y, tilt);
  const shine = ctx.createRadialGradient(x - 5, y - 8, 2, x, y, R);
  shine.addColorStop(0, "rgba(255,255,255,0.55)");
  shine.addColorStop(0.45, p.color);
  shine.addColorStop(1, "rgba(15,23,42,0.45)");
  ctx.beginPath();
  ctx.arc(x, y, R, 0, TAU);
  ctx.fillStyle = shine;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#0f172a";
  ctx.stroke();

  // Faixa de batalha dourada no capacete.
  ctx.beginPath();
  ctx.arc(x, y, R - 3, Math.PI * 1.12, Math.PI * 1.88);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#fbbf24";
  ctx.stroke();

  // Bochechas rosadas.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(x + side * 9, y + 4, 3, 2, 0, 0, TAU);
    ctx.fillStyle = "rgba(251,113,133,0.55)";
    ctx.fill();
  }

  // Olhos olhando para a direção do personagem.
  for (const offset of [-5, 5]) {
    const ex = x + dir * 3 + offset;
    ctx.beginPath();
    ctx.arc(ex, y - 4, 5, 0, TAU);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
    ctx.beginPath();
    ctx.arc(ex + dir * 1.5, y - 4, 2.4, 0, TAU);
    ctx.fillStyle = "#0f172a";
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Canhão articulado. O pivô fica no centro do personagem e o canhão gira com aimAngle.
 * O espelho horizontal (scale(dir, 1)) mantém a imagem na vertical; não há inversão vertical.
 * A boca cai exatamente em MUZZLE_OFFSET, onde o servidor cria o projétil.
 */
function drawCannon(ctx: CanvasRenderingContext2D, p: MatchPlayerState, dir: number, d: PlayerDraw): void {
  const a = (p.aimAngle * Math.PI) / 180;
  ctx.save();
  // Desce o canhão para a altura das mãos dos chibis: o cano não cobre o rosto.
  ctx.translate(p.x, p.y + CANNON_DROP_PX);
  ctx.scale(dir, 1);
  ctx.rotate(-a);
  ctx.translate(-d.recoil, 0);
  if (d.cannon) {
    // A âncora é o punho (20% da largura, meio da altura): a boca fica em 0.8 × largura à frente.
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(d.cannon.canvas, -0.2 * d.cannon.width, -0.5 * d.cannon.height);
  } else {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(MUZZLE_OFFSET, 0);
    ctx.lineCap = "round";
    ctx.lineWidth = 8;
    ctx.strokeStyle = "#1e293b";
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(MUZZLE_OFFSET, 0);
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#94a3b8";
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(MUZZLE_OFFSET, 0, 4, 0, TAU);
    ctx.fillStyle = "#0f172a";
    ctx.fill();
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

function drawProjectile(ctx: CanvasRenderingContext2D, shot: ShotAnim, now: number): void {
  const { projectile, startedAt, power } = shot;
  const elapsed = Math.max(0, now - startedAt) / 1000;
  const head = locate(projectile.trajectory, elapsed);

  // Rastro: pontos dos últimos TRAIL_SECONDS, até a cabeça.
  const trail = projectile.trajectory.filter((p) => p.t <= elapsed && p.t >= elapsed - TRAIL_SECONDS);
  ctx.save();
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
    // Tiros: rastro de blocos quadrados, laranja (ou vermelho com +50% de dano).
    ctx.fillStyle = projectile.kind === "boosted" ? "#fb923c" : "#fed7aa";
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
    if (power) {
      // Munição do Power: ~50% maior, núcleo incandescente e halo de fogo que oscila.
      const r = (PROJECTILE_RADIUS + 3) * POWER_PROJECTILE_SCALE;
      const flicker = 1 + 0.15 * Math.sin(elapsed * 40);
      pixelDisc(ctx, head.x, head.y, r * 1.5 * flicker, [
        [0.5, "#fde047"],
        [1, "#ef4444"],
      ]);
      pixelDisc(ctx, head.x, head.y, r, [
        [0.45, "#ffffff"],
        [0.8, "#fde047"],
        [1, "#f97316"],
      ]);
    } else {
      // Bala de canhão em pixel art: núcleo escuro metálico com brilho branco; boosted é avermelhada.
      const boosted = projectile.kind === "boosted";
      pixelDisc(ctx, head.x, head.y, PROJECTILE_RADIUS + 3, [
        [0.45, boosted ? "#fecdd3" : "#ffffff"],
        [1, boosted ? "#9f1239" : "#1e293b"],
      ]);
    }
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
    return RECOIL_PX * (1 - easeOut(age / RECOIL_MS));
  }
  return 0;
}

/** Pose do personagem neste quadro: respiração, pulinho ao andar e recuo do disparo. */
function poseFor(
  p: MatchPlayerState,
  nowMs: number,
  effects: EffectsFrame,
  assets: PixelAssets,
): PlayerDraw {
  // Fase própria de cada jogador, para que não respirem todos juntos.
  let h = 0;
  for (const ch of p.playerId) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0;
  const phase = ((h >>> 0) % 1000) / 1000 * TAU;

  // Movimento: se x mudou desde o último quadro, fica "andando" por WALK_HOLD_MS.
  const prev = lastX.get(p.playerId);
  if (prev !== undefined && Math.abs(p.x - prev) > 0.05) walkUntil.set(p.playerId, nowMs + WALK_HOLD_MS);
  lastX.set(p.playerId, p.x);
  const walking = nowMs < (walkUntil.get(p.playerId) ?? 0);

  // Sprite do avatar escolhido. O time aparece em anel e barra (cor do time), não no sprite.
  const sprite = avatarSprite(assets, p.avatarId);

  const wobble = walking ? 3 * (Math.PI / 180) * Math.sin(nowMs / 110 + phase) : 0;
  return {
    sprite,
    cannon: assets.cannon,
    tilt: smoothTilt(p.playerId, p.slopeAngle) + wobble,
    squash: walking ? 1 : 1.015 + 0.015 * Math.sin((nowMs / 1800) * TAU + phase),
    bob: walking ? -3 * Math.abs(Math.sin(nowMs / 110 + phase)) : 0,
    recoil: recoilFor(p, effects),
  };
}

/** Desenha a arena inteira no mundo 1600x900 (o canvas é escalado pelo CSS). */
export function renderArena(
  ctx: CanvasRenderingContext2D,
  state: MatchState,
  layer: TerrainLayer,
  localPlayerId: string | null,
  nowMs: number,
  effects: EffectsFrame,
  assets: PixelAssets,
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
  drawAbyss(ctx);
  ctx.drawImage(layer.canvas, 0, 0);

  // Fumaça fica atrás dos personagens.
  for (const fx of effects.fx) {
    if (fx.kind === "smoke") drawSmoke(ctx, fx, effects.now - fx.at);
  }

  for (const player of state.players) {
    if (!player.alive && player.y <= WORLD_HEIGHT) drawDeadMarker(ctx, player);
  }
  const viewer = state.players.find((p) => p.playerId === localPlayerId) ?? null;
  for (const player of state.players) {
    if (!player.alive) continue;
    // Invisível: inimigo não aparece nada (nem aura, nem nome). Aliado e o próprio jogador veem translúcido.
    const ghost = player.invisibleTurns > 0;
    const friendly =
      viewer !== null && (player.playerId === viewer.playerId || (viewer.team !== null && player.team === viewer.team));
    if (ghost && !friendly) continue;
    const draw = poseFor(player, nowMs, effects, assets);
    const isLocal = player.playerId === localPlayerId;
    const isActive = player.playerId === state.activePlayerId && state.turnPhase === "AIMING";
    if (player.powerArmed) drawPowerAura(ctx, player, nowMs);
    drawPlayer(ctx, player, isLocal, isActive, nowMs, draw, ghost);
    drawHitFlash(ctx, player, effects);
  }

  for (const shot of effects.shots) drawProjectile(ctx, shot, effects.now);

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
