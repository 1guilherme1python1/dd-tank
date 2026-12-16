import { WORLD_HEIGHT as H, WORLD_WIDTH as W, type MapId } from "@ddtank/shared";
import { hash01 as noise } from "./pixelAssets";

type Context = CanvasRenderingContext2D;
type Point = [number, number];

function polygon(c: Context, points: Point[], color: string | CanvasGradient, stroke?: string, width = 1) {
  c.beginPath();
  for (const [x, y] of points) c.lineTo(x, y);
  c.closePath();
  c.fillStyle = color;
  c.fill();
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = width;
    c.stroke();
  }
}
function gradient(c: Context, y: number, end: number, ...colors: string[]) {
  const g = c.createLinearGradient(0, y, 0, end);
  colors.forEach((color, i) => g.addColorStop(i / (colors.length - 1), color));
  return g;
}

// Contornos compartilhados entre pedras vizinhas. A textura é recortada pela máscara do servidor.
function rocks(c: Context, canyon: boolean) {
  const width = canyon ? 108 : 63,
    height = canyon ? 47 : 53;
  function vertex(i: number, j: number): Point {
    const x = (i + noise(i, j) * 0.62) * width;
    const y = (j + noise(j, i + 170) * 0.45) * height + Math.sin(x * 0.009 + j * 0.54) * 15;
    return [x, y];
  }
  for (let j = 3; j * height < H + height; j++) {
    for (let i = -2; i * width < W + width; i++) {
      const a = vertex(i, j),
        b = vertex(i + 1, j),
        d = vertex(i, j + 1),
        e = vertex(i + 1, j + 1);
      const n = noise(i + 97, j);
      const u: Point = [a[0] + (b[0] - a[0]) * (0.3 + n * 0.4), a[1] + (b[1] - a[1]) * 0.5 + 3];
      const p: Point = [(a[0] + e[0]) * 0.5, (a[1] + e[1]) * 0.5 + (n - 0.5) * 16];
      if (canyon) {
        const seam = gradient(c, a[1], e[1], "#f28a48", "#b44e36", "#953840", "#742841");
        polygon(c, [a, u, b, e, d], seam, "#672137", 2);
        const angle = b[1] - a[1],
          len = b[0] - a[0];
        c.save();
        c.translate(...a);
        c.transform(len / 100, angle / 100, 0, 1, 0, 0);
        polygon(
          c,
          [
            [0, 0],
            [100, 0],
            [91, 6],
            [42, 4],
            [14, 11],
            [2, 8],
          ],
          "#ffcc7755",
        );
        polygon(
          c,
          [
            [0, 0],
            [9, 6],
            [12, 18],
            [25, 29],
            [5, 26],
          ],
          "#5f132f59",
        );
        for (let k = 1; k < 7; k++) {
          const left = 12 + noise(k + i, j) * 50;
          const y = 5 + k * 4 + noise(i, j + k) * 7;
          polygon(
            c,
            [
              [left, y],
              [left + 14, y - 1],
              [95, y - 2 + 3 * noise(k, j)],
              [76, y + 1],
              [left + 5, y + noise(i, k) * 3],
            ],
            k % 2 ? "#731c3338" : "#ffce7438",
          );
        }
        if (n > 0.58)
          polygon(
            c,
            [
              [92, 1],
              [83, 14],
              [89, 24],
              [80, 33],
              [86, 24],
              [80, 13],
            ],
            "#53142f8a",
          );
        c.restore();
        continue;
      }
      const fill = gradient(c, a[1], e[1], "#615994", "#43386f", "#231e50");
      polygon(c, [a, u, b, e, d], fill, "#211c48", 2);
      polygon(c, [a, u, b, p], "#9ba7ff40");
      polygon(c, [b, e, d, p], n > 0.5 ? "#230e3738" : "#1e10375a");
      polygon(c, [a, u, b, [b[0] - 8, b[1] + 6], [u[0] - 5, u[1] + 5], [a[0] + 4, a[1] + 9]], "#adb7ff50");
      if (n > 0.42) polygon(c, [a, d, p], "#22163535");
    }
  }
  c.fillStyle = canyon
    ? gradient(c, 320, 820, "#e8441111", "#58153859", "#2d1025b8")
    : gradient(c, 300, 775, "#331f6712", "#28124042", "#0e0d35a0");
  c.fillRect(0, 0, W, H);
}

function crystal(c: Context, x: number, y: number, h: number, angle: number) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  c.scale(h / 38, h / 38);
  polygon(
    c,
    [
      [-7, 0],
      [-9, -23],
      [0, -38],
      [8, -23],
      [6, 0],
    ],
    "#0b716f",
    "#15163e",
    2,
  );
  polygon(
    c,
    [
      [0, -38],
      [-1, -20],
      [-7, 0],
      [-9, -23],
    ],
    "#83fff3",
  );
  polygon(
    c,
    [
      [0, -38],
      [8, -23],
      [-1, -20],
    ],
    "#efffff",
  );
  polygon(
    c,
    [
      [-1, -20],
      [8, -23],
      [1, -5],
      [-7, 0],
    ],
    "#26dcf6",
  );
  c.restore();
}

function bridge(c: Context, start: number, end: number, y: number) {
  const mid = (start + end) / 2;
  c.save();
  c.translate(mid, y);
  c.rotate(Math.atan2((mid - 800) * 0.0035, 1));
  const w = (end - start) / 2 + 4;
  polygon(
    c,
    [
      [-w, -8],
      [w, -8],
      [w, 27],
      [-w, 27],
    ],
    gradient(c, 0, 22, "#ffdd8d", "#cb7742", "#984530", "#522538"),
    "#4e1d26",
    3,
  );
  c.fillStyle = "#ffefaa";
  c.fillRect(-w, 1, w * 2, 3);
  c.fillStyle = "#ffc571";
  c.fillRect(-w, 15, w * 2, 2);
  for (const x of [-w + 6, w - 7]) {
    c.fillStyle = "#532532";
    c.fillRect(x - 2, -5, 4, 35);
    c.fillStyle = "#ffe9a5";
    c.fillRect(x + 2, 2, 1, 14);
  }
  c.fillStyle = "#592740";
  c.beginPath();
  c.arc(0, 10, 3, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "#ffcc64";
  c.fillRect(-1, 8, 2, 2);
  c.restore();
}

function turf(c: Context, x: number, y: number, map: MapId) {
  const n = noise(x, y),
    island = map === "islands";
  const depth = 10 + n * 11 + Math.sin(x * 0.06) * 4;
  const rim = island
    ? ["#0f213e", "#195666", "#158886", "#4adcb5", "#d6ffb9"]
    : ["#352519", "#22492d", "#38832c", "#8bc92e", "#ebfc74"];
  for (let i = 0; i < rim.length; i++) {
    const d = [depth + 8, depth + 4, depth, depth * 0.48, 3][i];
    c.fillStyle = rim[i];
    c.fillRect(x, y, 1, Math.round(d));
  }
  if (n > 0.85) {
    c.fillStyle = island ? "#b5fff4" : "#d4ee3f";
    c.fillRect(x, y + 4, 2, 2);
  }
}

// Desenha cada faixa sólida separadamente, inclusive quando há duas ilhas na mesma coluna.
export function finishTerrain(c: Context, mask: Uint8Array, map: MapId) {
  const canyon = map === "canyon",
    island = map === "islands";
  c.save();
  c.lineJoin = "round";
  c.globalCompositeOperation = "source-atop";
  if (map !== "meadow") rocks(c, canyon);
  const tops: Point[] = [];
  for (let x = 0; x < W; x++) {
    for (let y = 1; y < H; y++) {
      const i = y * W + x;
      if (!mask[i] || mask[i - W]) continue;
      if (canyon) {
        if (!mask[i + 30 * W]) {
          if (x % 26 === 0) bridge(c, x - 13, x + 13, y);
        } else {
          const d = Math.floor(noise(Math.floor(x / 13), 5) * 9 + Math.sin(x * 0.048) * 4);
          for (const [color, depth] of [
            ["#63202a", 43],
            ["#ab4930", 36],
            ["#ea7737", 29],
            ["#feb34b", 15],
            ["#ffe193", 6],
          ] as const) {
            c.fillStyle = color;
            c.fillRect(x, y, 1, depth + (depth > 10 ? d : 0));
          }
        }
      } else turf(c, x, y, map);
      if (mask[i + 55 * W] && x > 16 && x < W - 16 && mask[i + 20 * W - 10] && mask[i + 20 * W + 10]) tops.push([x, y]);
    }
  }
  if (canyon) {
    for (const side of [-1, 1]) {
      c.save();
      c.translate(side < 0 ? 540 : 1060, 0);
      c.scale(side, 1);
      const shade = c.createLinearGradient(0, 0, 95, 0);
      shade.addColorStop(0, "#330e2aa8");
      shade.addColorStop(1, "#330e2a00");
      c.fillStyle = shade;
      c.fillRect(0, 330, 95, H);
      c.fillStyle = "#ffb961";
      c.fillRect(0, 330, 3, H);
      c.restore();
    }
    // Fendas e lascas da borda de arenito.
    for (const [x, y] of tops) {
      if (noise(x, 88) < 0.92) continue;
      const w = 2 + noise(x, 9) * 11;
      polygon(
        c,
        [
          [x, y + 6],
          [x + w, y + 7],
          [x + w + 3, y + 11],
          [x - 3, y + 12],
        ],
        "#c16231",
      );
    }
    for (let x = 0; x < W; x += 45) {
      const y = 376 + noise(x, 16) * 60;
      polygon(
        c,
        [
          [x, 345],
          [x + 9, 361],
          [x + 4, 386],
          [x + 17, y],
          [x + 1, 388],
          [x + 4, 361],
        ],
        "#45173296",
      );
    }
  } else {
    for (const [x, y] of tops) {
      if (noise(x, 411) < 0.956) continue;
      const len = 14 + noise(x, 20) * 39;
      polygon(
        c,
        [
          [x - 4, y + 14],
          [x + 4, y + 12],
          [x + 1, y + len],
        ],
        island ? "#12577e" : "#305424",
      );
      for (let k = 20; k < len; k += 7) {
        const w = k % 2 ? 7 : -7;
        polygon(
          c,
          [
            [x, y + k],
            [x + w, y + k - 4],
            [x + w * 0.65, y + k + 4],
            [x, y + k + 7],
          ],
          island ? "#39b9a6" : "#75ae34",
        );
      }
    }
    if (island) {
      for (const [x, y] of tops) {
        if (noise(x, 51) < 0.991) continue;
        c.save();
        c.shadowBlur = 18;
        c.shadowColor = "#1ceafc";
        for (let i = -1; i <= 1; i++) crystal(c, x + i * 8, y + 89, 20 + noise(x, i) * 22, i * 0.46);
        c.restore();
      }
    }
  }
  c.restore();
}
