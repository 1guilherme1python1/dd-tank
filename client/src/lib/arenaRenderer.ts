import {
  PLAYER_RADIUS,
  PROJECTILE_RADIUS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
  type MapId,
  type MatchPlayerState,
  type MatchState,
  type TrajectoryPoint,
} from "@ddtank/shared";
import type { EffectsFrame, Fx, ShotAnim } from "./effects";
import { EXPLOSION_MS, FLOAT_MS, SHAKE_MS } from "./shotDirector";
import type { TerrainLayer } from "./terrainLayer";

const R = PLAYER_RADIUS;
const TAU = Math.PI * 2;
/** Segundos de rastro atrás do projétil. */
const TRAIL_SECONDS = 0.4;

const SKY: Record<MapId, [string, string]> = {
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

function drawSky(ctx: CanvasRenderingContext2D, mapId: MapId): void {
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

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  p: MatchPlayerState,
  isLocal: boolean,
  isActive: boolean,
  nowMs: number,
): void {
  const { x, y } = p;
  const dir = p.facing === "right" ? 1 : -1;

  ctx.save();
  if (!p.connected) ctx.globalAlpha = 0.45;

  if (isLocal) {
    ctx.beginPath();
    ctx.arc(x, y, R + 6, 0, TAU);
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 3]);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  if (isActive) {
    // Anel pulsante e seta acima da cabeça: quem está jogando agora.
    ctx.beginPath();
    ctx.arc(x, y, R + 7 + 2 * Math.sin(nowMs / 200), 0, TAU);
    ctx.strokeStyle = "#fde047";
    ctx.lineWidth = 3;
    ctx.stroke();

    const tipY = y - R - 48 + 3 * Math.sin(nowMs / 250);
    ctx.beginPath();
    ctx.moveTo(x, tipY);
    ctx.lineTo(x - 7, tipY - 12);
    ctx.lineTo(x + 7, tipY - 12);
    ctx.closePath();
    ctx.fillStyle = "#fde047";
    ctx.fill();

    // Guia de mira: linha pontilhada na direção real do canhão.
    const aim = (p.aimAngle * Math.PI) / 180;
    ctx.beginPath();
    ctx.moveTo(x + dir * Math.cos(aim) * 34, y - Math.sin(aim) * 34);
    ctx.lineTo(x + dir * Math.cos(aim) * 120, y - Math.sin(aim) * 120);
    ctx.setLineDash([4, 6]);
    ctx.strokeStyle = "rgba(253,224,71,0.85)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Canhão: sai do centro e aponta para aimAngle (graus, positivo = para cima).
  const angle = (p.aimAngle * Math.PI) / 180;
  const barrelLength = 28;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + dir * Math.cos(angle) * barrelLength, y - Math.sin(angle) * barrelLength);
  ctx.lineCap = "round";
  ctx.lineWidth = 7;
  ctx.strokeStyle = "#1e293b";
  ctx.stroke();

  // Corpo, desenhado por cima do canhão.
  ctx.beginPath();
  ctx.arc(x, y, R, 0, TAU);
  ctx.fillStyle = p.color;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#0f172a";
  ctx.stroke();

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

  // Apelido.
  ctx.font = "bold 13px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(15,23,42,0.9)";
  ctx.fillStyle = isLocal ? "#fde047" : "#f8fafc";
  ctx.strokeText(p.nickname, x, y - R - 20);
  ctx.fillText(p.nickname, x, y - R - 20);

  // Barra de HP.
  const barWidth = 44;
  const barHeight = 6;
  const barX = x - barWidth / 2;
  const barY = y - R - 16;
  const ratio = Math.max(0, Math.min(1, p.hp / p.maxHp));
  ctx.fillStyle = "#334155";
  ctx.fillRect(barX, barY, barWidth, barHeight);
  ctx.fillStyle = ratio > 0.5 ? "#22c55e" : ratio > 0.25 ? "#eab308" : "#ef4444";
  ctx.fillRect(barX, barY, barWidth * ratio, barHeight);
  ctx.strokeStyle = "#0f172a";
  ctx.lineWidth = 1;
  ctx.strokeRect(barX, barY, barWidth, barHeight);

  if (!p.connected) {
    ctx.font = "600 11px system-ui, sans-serif";
    ctx.textBaseline = "top";
    ctx.fillStyle = "#fca5a5";
    ctx.fillText("desconectado", x, y + R + 6);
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

function drawProjectile(ctx: CanvasRenderingContext2D, shot: ShotAnim, now: number): void {
  const { payload, startedAt } = shot;
  const elapsed = Math.max(0, now - startedAt) / 1000;
  const head = locate(payload.trajectory, elapsed);

  // Rastro: pontos dos últimos TRAIL_SECONDS, até a cabeça.
  const trail = payload.trajectory.filter((p) => p.t <= elapsed && p.t >= elapsed - TRAIL_SECONDS);
  ctx.save();
  if (trail.length > 1) {
    ctx.beginPath();
    ctx.moveTo(trail[0].x, trail[0].y);
    for (const p of trail) ctx.lineTo(p.x, p.y);
    ctx.lineTo(head.x, head.y);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(254,215,170,0.55)";
    ctx.stroke();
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
  } else {
    // Projétil com brilho.
    ctx.shadowColor = "#fb923c";
    ctx.shadowBlur = 18;
    ctx.beginPath();
    ctx.arc(head.x, head.y, PROJECTILE_RADIUS, 0, TAU);
    ctx.fillStyle = "#fef08a";
    ctx.fill();
  }
  ctx.restore();
}

function easeOut(p: number): number {
  return 1 - (1 - p) * (1 - p);
}

function drawExplosion(ctx: CanvasRenderingContext2D, fx: Extract<Fx, { kind: "explosion" }>, age: number): void {
  const p = Math.min(1, age / EXPLOSION_MS);
  const e = easeOut(p);
  const { x, y } = fx;
  ctx.save();

  // Onda: núcleo amarelo, anel laranja, borda que se apaga.
  const r = fx.radius * (0.35 + 0.9 * e);
  const wave = ctx.createRadialGradient(x, y, 0, x, y, r);
  wave.addColorStop(0, `rgba(254,252,232,${1 - p})`);
  wave.addColorStop(0.45, `rgba(251,146,60,${0.85 * (1 - p)})`);
  wave.addColorStop(1, "rgba(120,53,15,0)");
  ctx.fillStyle = wave;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
  ctx.fill();

  // Faíscas: saem do centro e caem com a gravidade.
  ctx.globalAlpha = 1 - p;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + (i % 3) * 0.3;
    const d = (20 + 90 * e) * (0.6 + ((i * 37) % 10) / 25);
    const sx = x + Math.cos(a) * d;
    const sy = y + Math.sin(a) * d + 40 * p * p;
    ctx.fillStyle = i % 2 ? "#fde047" : "#fb923c";
    ctx.beginPath();
    ctx.arc(sx, sy, 3 * (1 - p) + 0.5, 0, TAU);
    ctx.fill();
  }

  // Fumaça: bolhas cinzas que sobem e se dissipam.
  for (let i = 0; i < 5; i++) {
    ctx.globalAlpha = 0.35 * (1 - p);
    ctx.fillStyle = "#475569";
    ctx.beginPath();
    ctx.arc(x + (i - 2) * 18 * (0.4 + p), y - 10 - 40 * p - i * 4, 14 + 26 * p, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawFloatText(ctx: CanvasRenderingContext2D, fx: Extract<Fx, { kind: "float" }>, age: number): void {
  const p = Math.min(1, age / FLOAT_MS);
  ctx.save();
  ctx.globalAlpha = 1 - p * p;
  ctx.font = "900 22px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 4;
  ctx.strokeStyle = "rgba(15,23,42,0.95)";
  ctx.fillStyle = fx.color;
  const y = fx.y - 40 * easeOut(p);
  ctx.strokeText(fx.text, fx.x, y);
  ctx.fillText(fx.text, fx.x, y);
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

/** Tremor de tela: amplitude decai durante SHAKE_MS. Retorna o deslocamento em pixels. */
function shakeOffset(effects: EffectsFrame): [number, number] {
  for (const fx of effects.fx) {
    if (fx.kind !== "shake") continue;
    const age = effects.now - fx.at;
    if (age < 0 || age >= SHAKE_MS) continue;
    const amp = fx.amount * (1 - age / SHAKE_MS);
    return [amp * Math.sin(age * 0.09), amp * 0.6 * Math.cos(age * 0.13)];
  }
  return [0, 0];
}

/** Desenha a arena inteira no mundo 1600x900 (o canvas é escalado pelo CSS). */
export function renderArena(
  ctx: CanvasRenderingContext2D,
  state: MatchState,
  layer: TerrainLayer,
  localPlayerId: string | null,
  nowMs: number,
  effects: EffectsFrame,
): void {
  const [dx, dy] = shakeOffset(effects);
  ctx.setTransform(1, 0, 0, 1, dx, dy);
  ctx.clearRect(-40, -40, WORLD_WIDTH + 80, WORLD_HEIGHT + 80);
  // Faixa de fundo maior que a tela: o tremor não deixa borda vazia.
  ctx.fillStyle = "#020617";
  ctx.fillRect(-40, -40, WORLD_WIDTH + 80, WORLD_HEIGHT + 80);
  drawSky(ctx, state.mapId);
  drawAbyss(ctx);
  ctx.drawImage(layer.canvas, 0, 0);

  for (const player of state.players) {
    if (!player.alive && player.y <= WORLD_HEIGHT) drawDeadMarker(ctx, player);
  }
  for (const player of state.players) {
    if (!player.alive) continue;
    drawPlayer(
      ctx,
      player,
      player.playerId === localPlayerId,
      player.playerId === state.activePlayerId && state.turnPhase === "AIMING",
      nowMs,
    );
  }

  if (effects.shot) drawProjectile(ctx, effects.shot, effects.now);
  for (const fx of effects.fx) {
    const age = effects.now - fx.at;
    if (fx.kind === "explosion") drawExplosion(ctx, fx, age);
    else if (fx.kind === "float") drawFloatText(ctx, fx, age);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}
