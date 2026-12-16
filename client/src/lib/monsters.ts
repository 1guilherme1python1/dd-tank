import type { MonsterId } from "@ddtank/shared";

export const monsterColor = { bud: "#b3ff43", ember: "#ff6824", frost: "#52efff", kraken: "#d774ff" };
type Paint = string | CanvasGradient;
const shapes = new Map<string, Path2D>();

// Origem no chão, com a mesma ilustração na seleção e na arena.
export function drawMonster(
  c: CanvasRenderingContext2D,
  id: MonsterId,
  ms: number,
  charge = 0,
  kick = 0,
  rage = false,
) {
  const t = ms / 1000,
    boss = id === "kraken",
    bud = id === "bud",
    ice = id === "frost";
  const ink = bud ? "#173e2d" : id === "ember" ? "#4a1023" : "#201438";
  const light = rage ? "#ff603d" : monsterColor[id];
  const wave = Math.sin(t * (boss ? 3 : 4));
  c.save();
  c.lineJoin = c.lineCap = "round";
  function grad(y: number, bottom: number, ...colors: string[]) {
    const g = c.createLinearGradient(0, y, 0, bottom);
    colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
    return g;
  }
  function fill(p: Path2D, paint: Paint | null, stroke = ink, width = 3) {
    if (paint) {
      c.fillStyle = paint;
      c.fill(p);
    }
    if (width) {
      c.strokeStyle = stroke;
      c.lineWidth = width;
      c.stroke(p);
    }
  }
  function path(d: string, paint: Paint | null, stroke = ink, width = 3) {
    let p = shapes.get(d);
    if (!p) {
      p = new Path2D(d);
      shapes.set(d, p);
    }
    fill(p, paint, stroke, width);
  }
  function oval(x: number, y: number, w: number, h: number, paint: Paint, stroke = ink, width = 0) {
    const p = new Path2D();
    p.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
    fill(p, paint, stroke, width);
  }
  function pair(draw: (side: number) => void) {
    for (const side of [-1, 1]) {
      c.save();
      c.scale(side, 1);
      draw(side);
      c.restore();
    }
  }
  const gold = grad(-135, -94, "#fff5a1", "#ffba25", "#aa4610", "#ffde48");
  const blink = Math.sin(t * 2.6 + id.length) > 0.991;
  const beat = Math.sin(t * 8 + (ice ? 2 : 0));
  const rise = bud ? Math.max(0, wave) ** 3 * 8 : boss ? 0 : 14 + beat * 4;
  c.translate(-kick * 7, -rise);
  c.scale(1 + charge * 0.09 - kick * 0.05, 1 - charge * 0.1 + kick * 0.1 + wave * 0.024);
  if (rage || charge > 0.1) {
    c.save();
    c.globalAlpha = rage ? 0.7 : charge * 0.65;
    c.shadowBlur = 10;
    c.shadowColor = light;
    for (let i = 0; i < 10; i++) {
      const f = (t * 1.7 + i * 0.37) % 1;
      oval(Math.cos(i * 1.88) * 63, -10 - 95 * f, 2, 5 * (1 - f), light);
    }
    c.restore();
  }
  if (bud) {
    // Broto com folhas independentes e gotas de orvalho.
    c.save();
    c.translate(0, -84);
    c.rotate(0.12 * wave);
    path("M-3 3Q0-18-10-28L-4-31Q7-18 4 3Z", "#5fac23");
    pair((side) => {
      c.rotate(side === 1 ? -0.24 : 0.15);
      path("M0-15Q4-45 45-41Q40-9 0-15Z", grad(-44, -14, "#faff7c", "#86d92f", "#138846"));
      path("M3-17Q16-29 35-36M17-27L28-25", null, "#347029", 2);
      path("M8-30Q18-41 36-39", null, "#f6ffc2", 2.5);
    });
    oval(-4, -25, 6, 6, "#ff6e41", ink, 2);
    oval(-6, -27, 2, 2, "white");
    c.restore();
    path(
      "M-58-28Q-60-40-45-60Q-30-93-9-94Q4-100 23-89Q39-78 48-56Q65-38 58-21Q53-2 20-3Q-5 1-29-4Q-56-3-58-28Z",
      grad(-94, -3, "#eeff80", "#a3f532", "#31cd62", "#0e8f69"),
    );
    path("M-49-19Q-37-11-26-22Q-13-33 2-25Q23-11 43-25L54-31Q50-4 13-7Q-36-2-49-19Z", "#96f283", ink, 0);
    path("M-37-64Q-20-96 1-87Q-19-81-24-67Q-28-57-37-64Z", "#fffec1", ink, 0);
    oval(-41, -53, 4, 5, "#ffffd6");
    oval(36, -64, 3, 4, "#fff9ac");
    pair(() => {
      oval(38, -30, 8, 4, "#ff9a68");
      oval(45, -38, 3, 3, "#ecff4a");
    });
  } else if (!boss) {
    const skin = ice
      ? grad(-90, -15, "#cefdff", "#41cbff", "#3352c4", "#382265")
      : grad(-90, -15, "#fff179", "#ff932a", "#ed3636", "#841d50");
    const membrane = ice ? "#4468b3" : "#a41f47";
    pair((side) => {
      c.translate(24, -55);
      c.rotate(beat * 0.33 + side * 0.05);
      path("M-3 4Q12-36 54-40L49-30L62-25Q45-14 53 11Q34-2 31 21Q18 10 8 26Z", skin);
      path("M4 8Q20-18 48-27Q38-12 49 5Q32-4 30 16Q14 7 10 19Z", membrane, ink, 1.8);
      path("M7 9Q27-13 31 16M27-11Q37-14 48 4", null, light, 2);
      path("M12-10Q27-32 48-36", null, "#fff7c6", 2);
    });
    oval(0, -33, 26, 27, skin, ink, 3);
    oval(0, -29, 15, 18, ice ? "#d8fcff" : "#ffdf87");
    pair((side) => {
      c.translate(12, -10);
      c.rotate(0.3 + side * beat * 0.14);
      path("M-8-3Q-3-13 8-6L10 3L4 0L0 6L-3 1L-8 4Z", "#ffe3ae", ink, 2);
    });
    pair(() => {
      path("M16-80Q29-105 53-108L46-96L50-93Q49-71 33-58Z", skin);
      path("M25-78L45-99L35-69Z", membrane, ink, 2);
    });
    path(
      "M-39-53Q-45-78-19-86L-21-95L-9-90L0-105L10-90L21-94L18-86Q44-78 39-52L45-45L32-45Q22-31 0-32Q-21-29-32-45L-45-46Z",
      skin,
    );
    path("M-13-78L0-95L14-78L0-66Z", light, ink, 2);
    path("M0-94L0-70L-9-78Z", "#fffcee", ink, 0);
  } else {
    // Couraça e tentáculos articulados do kraken.
    const skin = grad(-108, -14, "#b893ff", "#7d43d6", "#462586", "#181842");
    pair((side) => {
      c.translate(31, -39);
      c.rotate(0.19 * Math.sin(t * 3 + side));
      path(
        "M-7-4Q27 7 26-19C22-55 66-54 63-29Q61-17 52-20Q60-36 48-35Q41-34 45-14Q48 15 13 25L-6 19Z",
        grad(-46, 22, "#c983ff", "#7d43d6", "#281761"),
      );
      path("M9 12Q35 7 33-16Q31-48 54-40", null, "#51e1cd", 4);
      for (let i = 0; i < 4; i++) oval(40 - i * i * 1.4, -19 + i * 10, 3, 3, "#ffadbf", ink, 1.4);
    });
    path("M-41-34C-66-70-43-112 0-109C46-112 64-65 41-34Q2-13-41-34Z", skin);
    path("M-43-71Q-35-92-18-95M-44-64L-44-61", null, "#d7adff", 4);
    path("M-34-93L-41-125L-19-110L0-139L18-110L41-125L34-93Q0-85-34-93Z", gold);
    path("M-34-100Q0-94 34-100L34-91Q0-85-34-91Z", "#ffce48", ink, 2);
    path("M0-126L11-110L0-97L-11-110Z", rage ? "#ff4322" : "#41fff0", ink, 2);
    path("M0-122L0-104L-7-110Z", "white", ink, 0);
    pair(() => {
      oval(40, -124, 4, 4, "#ffda55", ink, 2);
      oval(23, -104, 3, 3, "#d73956", ink, 1.5);
      path("M5-69Q22-72 39-82Q34-44 10-54Z", rage ? "#ff8020" : "#fff479");
      oval(20, -64, 4, 8, ink);
      oval(21, -68, 2, 2, "white");
      path("M5-69L40-83L34-75L9-64Z", "#40eed0", ink, 2);
    });
    for (let row = 0; row < 2; row++)
      pair((side) => {
        c.translate(row ? 10 : 29, row ? -39 : -32);
        c.rotate(0.16 * Math.sin(4 * t + side + row * 4));
        c.scale(row ? 0.84 : 1, row ? 1.06 : 0.87);
        path(
          "M-10-3C-19 25 17 50 33 26Q37 17 27 16Q25 26 15 21Q7 18 11-3Z",
          grad(-6, 35, "#a26aff", "#6130bf", "#341b63"),
        );
        path("M-6 6Q-4 25 14 29", null, "#48ead5", 4);
        oval(5, 24, 3, 3, "#ffabc3", ink, 1);
      });
    path("M-14-48L0-54L14-48L0-29Z", gold);
  }
  if (!boss) {
    const y = bud ? -46 : -57;
    pair(() => {
      c.translate(bud ? 21 : 19, y);
      if (blink) {
        path("M-8 0Q0-6 8 0", null, ink, 4);
        return;
      }
      if (bud) {
        oval(0, 0, 8, 12, "#14313d", ink, 2);
        oval(1, 5, 5, 4, "#2d8575");
      } else {
        path("M-12-6L11-12Q13 11-5 8Q-12 5-12-6Z", "#ffffcf", ink, 2.6);
        oval(-2, 0, 5, 7, ink);
      }
      oval(-2, -4, bud ? 3 : 2, bud ? 4 : 2, "white");
      if (bud) oval(3, 4, 1.6, 1.6, "#ecffff");
    });
    c.save();
    c.translate(0, y + 10);
    c.scale(1, 1 + charge * 0.45 + kick * 0.6);
    path("M-10-1Q0 3 10-1Q7 15 0 13Q-8 13-10-1Z", "#581835", ink, 2);
    oval(0, 9, 4.6, 2.7, "#ff7290");
    path("M-9 0L-3 1L-6 6ZM9 0L3 1L6 6Z", "white", ink, 1);
    c.restore();
  }
  if (charge > 0.05) {
    c.save();
    c.globalAlpha = charge;
    c.shadowBlur = 14;
    c.shadowColor = light;
    oval(21, -35, 13 * charge, 13 * charge, light);
    oval(21, -35, 7 * charge, 7 * charge, "#fffde1");
    c.restore();
  }
  c.restore();
}
