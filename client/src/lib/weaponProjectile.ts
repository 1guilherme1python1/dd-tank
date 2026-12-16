import { POWER_PROJECTILE_SCALE, type WeaponFamily } from "@ddtank/shared";

type Canvas = CanvasRenderingContext2D;
const ink = "#321d32";
const paths = new Map<string, Path2D>();

// Os desenhos apontam para a direita. Reutiliza os mesmos contornos a cada quadro.
function shape(ctx: Canvas, d: string, fill: string, outline = false) {
  let path = paths.get(d);
  if (!path) {
    path = new Path2D(d);
    paths.set(d, path);
  }
  ctx.fillStyle = fill;
  ctx.fill(path);
  if (outline) ctx.stroke(path);
}

function orb(ctx: Canvas, radius: number, light: string, mid: string, dark: string) {
  const gradient = ctx.createRadialGradient(-3, -4, 0, 0, 0, radius);
  gradient.addColorStop(0, light);
  gradient.addColorStop(0.6, mid);
  gradient.addColorStop(1, dark);
  ctx.fillStyle = gradient;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  shape(ctx, "M-6 -2Q-5 -7 0 -6Q-4 -4 -6 -2", "white");
}

function cannon(ctx: Canvas) {
  orb(ctx, 8.5, "#eefaff", "#435875", "#101323");
  shape(ctx, "M-2 7Q5 6 7 0Q7 7 -2 7", "#91b6de");
}

function plunger(ctx: Canvas, angle: number) {
  ctx.rotate(angle);
  shape(ctx, "M-16 -2H0V2H-16Q-19 0 -16 -2Z", "#c27236", true);
  shape(ctx, "M-16 -1.4H-3V0H-16Z", "#ffe690");
  shape(ctx, "M-5 -3L-1 -4Q1 -10 10 -10V10Q1 10 -1 4L-5 3Z", "#ed2940", true);
  shape(ctx, "M-4 1Q3 1 9 5V9Q2 9 -1 3L-4 2Z", "#960f3a");
  shape(ctx, "M0 -3Q3 -9 8 -8L8 -6Z", "#ffb6a1");
  shape(ctx, "M8 -11Q10 -13 13 -11V11Q10 13 8 11Z", "#ff4851", true);
}

function boomerang(ctx: Canvas, angle: number, time: number) {
  ctx.rotate(angle + time * 15);
  shape(ctx, "M-10 -13Q-9 -16 -5 -14L8 -4Q12 0 8 4L-5 14Q-9 16 -10 13L1 0Z", "#ffcb32", true);
  shape(ctx, "M-9 -13L5 0L-9 13L1 0Z", "#c3560c");
  shape(ctx, "M-7 -13L7 -3L3 -4Z", "#fffdd2");
  shape(ctx, "M1 0L5 -4L9 0L5 4Z", "#26c5ff", true);
  shape(ctx, "M3 0L5 -2L6 0Z", "white");
}

function dragon(ctx: Canvas, angle: number, time: number) {
  ctx.rotate(angle);
  ctx.save();
  ctx.scale(1 + 0.14 * Math.sin(time * 32), 1);
  shape(ctx, "M0 -6L-18 -8L-13 -4L-24 0L-11 3L-17 8L0 6Z", "#ff5619");
  shape(ctx, "M0 -4L-17 0L0 4Z", "#fff487");
  ctx.restore();
  shape(ctx, "M-9 -11L3 -6L8 -5L9 -2L15 -1L13 5L2 8L-9 6L-5 1L-12 -4L-4 -3Z", "#dc2831", true);
  shape(ctx, "M-9 -11L3 -6L-2 -4Z M-7 5L2 4L13 2L12 5L2 7Z", "#ffce45");
  shape(ctx, "M-2 -3L6 -1L2 2Z", "#45ffeb", true);
  shape(ctx, "M10 0H13L11 2Z", ink);
}

function pearl(ctx: Canvas, _angle: number, time: number) {
  orb(ctx, 9, "white", "#92f6ff", "#9961d6");
  shape(ctx, "M-7 3Q0 10 7 2Q2 12 -7 3", "#ffcaee");
  ctx.rotate(time * 3);
  shape(ctx, "M-14 0L-11 -1L-10 -5L-9 -1L-6 0L-9 1L-10 5L-11 1Z M6 0L10 -1L11 -6L12 -1L16 0L12 1L11 6L10 1Z", "white");
}

const designs = {
  cannon_classic: { draw: cannon, trail: "#fed7aa" },
  plunger_fun: { draw: plunger, trail: "#ff5964" },
  boomerang_gold: { draw: boomerang, trail: "#ffdc47" },
  bazooka_dragon: { draw: dragon, trail: "#ff6726" },
  weapon_pearl: { draw: pearl, trail: "#7ffaff" },
} satisfies Record<WeaponFamily, { draw: (ctx: Canvas, angle: number, time: number) => void; trail: string }>;

export function drawWeaponProjectile(
  ctx: Canvas, family: WeaponFamily, angle: number, time: number, power: boolean, boosted: boolean,
) {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineWidth = 1.7;
  ctx.strokeStyle = ink;
  if (power) ctx.scale(POWER_PROJECTILE_SCALE, POWER_PROJECTILE_SCALE);
  if (power || boosted) {
    const radius = (power ? 19 : 15) + Math.sin(time * 24);
    const halo = ctx.createRadialGradient(0, 0, 6, 0, 0, radius);
    halo.addColorStop(0, "#fff795");
    halo.addColorStop(0.55, power ? "#ff9e16" : "#fa334a");
    halo.addColorStop(1, "#ff381000");
    ctx.fillStyle = halo;
    ctx.fillRect(-radius, -radius, radius * 2, radius * 2);
  }
  designs[family].draw(ctx, angle, time);
  ctx.restore();
}

export function trailColor(family: WeaponFamily) {
  return designs[family].trail;
}
