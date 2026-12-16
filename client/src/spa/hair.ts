import * as T from "three";

// Hairline landmarks in local coordinates of the original illustration.
// The curve continues beyond each temple around the ears and down the nape.
const bangs = [
  [
    [-38, -3],
    [-31, -6],
    [-25, -3],
    [-22, -6],
    [-18, -15],
    [-12, 1],
    [-11, -6],
    [-3, -3],
    [5, 5],
    [7, -9],
    [11, -1],
    [16, 5],
    [19, 12],
    [23, 4],
    [30, -3],
    [31, 8],
    [36, 3],
    [38, 10],
  ],
  [
    [-38, 3],
    [-34, -2],
    [-26, 6],
    [-22, -9],
    [-11, 12],
    [-10, 3],
    [7, 13],
    [13, 0],
    [20, 11],
    [33, -2],
    [34, 9],
    [38, 4],
  ],
  [
    [-38, -3],
    [-32, -5],
    [-28, -8],
    [-23, -14],
    [-19, -16],
    [-18, -6],
    [-15, 0],
    [-10, 5],
    [-9, 1],
    [0, 3],
    [9, 6],
    [17, 11],
    [21, 16],
    [28, 9],
    [32, -5],
    [38, 6],
  ],
  [
    [-38, -23],
    [-30, -19],
    [-25, 3],
    [-17, 4],
    [-14, 13],
    [-12, 4],
    [8, 5],
    [11, 15],
    [14, 6],
    [23, 6],
    [28, -9],
    [35, -17],
    [38, -24],
  ],
];

function interpolate(points: number[][], x: number) {
  for (let i = 1; i < points.length; i++) {
    const [b, v] = points[i];
    if (x <= b) {
      const [a, u] = points[i - 1];
      return T.MathUtils.lerp(u, v, (x - a) / (b - a));
    }
  }
  return points[points.length - 1][1];
}

// Sweep a single surface from crown to tips. The last rings turn inward so
// the lower edge has a thin ink contour, even from underneath or in profile.
export function hairGeometry(style: number, covered: boolean) {
  const bob = style === 3,
    spiky = style === 1;
  const cols = 192,
    rows = 44;
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [],
    colors: number[] = [];
  const fringe = bangs[style].map(([x, y]) => [Math.asin(x / 40), y]);
  const temple = fringe[fringe.length - 1][0];
  const nape = bob
    ? [
        [temple, -24],
        [1.7, -26],
        [2.2, -29],
        [Math.PI, -27],
      ]
    : [
        [temple, 1],
        [1.36, -11],
        [1.5, -5],
        [1.63, -8],
        [1.78, -7],
        [1.96, -14],
        [2.04, -10],
        [2.28, -21],
        [2.36, -16],
        [2.62, -25],
        [2.75, -20],
        [2.99, -28],
        [Math.PI, -24],
      ];
  for (let col = 0; col <= cols; col++) {
    const angle = Math.PI * ((2 * col) / cols - 1),
      a = Math.abs(angle);
    const side = Math.sin(angle),
      front = Math.cos(angle);
    const back = interpolate(nape, a) + (spiky ? 3 : 0);
    const bottom =
      a <= temple
        ? interpolate(fringe, angle)
        : T.MathUtils.lerp(
            interpolate(fringe, Math.sign(angle) * temple),
            back,
            T.MathUtils.smoothstep(a, temple, 1.44),
          );
    const ridge = Math.max(0, 1 - Math.abs(a - 1.78) / 0.6);
    const rear = T.MathUtils.smoothstep(a, 1.3, 2.4);
    for (let row = 0; row <= rows; row++) {
      const slope = (Math.min(1, row / 23) * Math.PI) / 2;
      const t = T.MathUtils.clamp((row - 23) / 16, 0, 1);
      const lip = Math.max(0, row - 39);
      let y = 15 + 35 * Math.cos(slope) + (bottom - 15) * t;
      const fold = 1 - Math.abs(((a * 3.5) % 1) * 2 - 1);
      let radius = Math.sin(slope) * (39.6 + rear * 1.5);
      if (bob) radius += t * t * 2;
      else {
        radius -= t * t * (3 + rear * 5);
        radius += rear * t * fold * 3;
        const spike = Math.max(0, 1 - Math.abs(y - 9) / 8, 1 - Math.abs(y + 2) / 7);
        radius += ridge * spike * (spiky ? 13 : 7);
      }
      radius -= [0, 0.8, 3, 8, 16, 26][lip];
      y += [0, 0, 1, 3, 6, 9][lip];
      let x = side * radius,
        z = front * radius - 2;
      // Sculpt the pointed silhouettes directly into the crown.
      if (!covered && y > 15) {
        if (spiky) {
          const d = Math.max(0, 1 - Math.abs(z - 9) / 24);
          const peak = Math.max(0, 1 - Math.abs(Math.abs(x) - 15) / 15, 1 - Math.abs(Math.abs(x) - 33) / 12);
          const height = d * peak * T.MathUtils.smoothstep(y, 15, 30);
          x += Math.sign(x) * height * 7;
          y += height * 21;
        } else if (style === 0) {
          const peak = Math.max(0, 1 - Math.hypot((x + 9) / 10, (z - 6) / 14));
          x -= peak * 14;
          y += peak * 9;
        }
      }
      positions.push(x, y, z);
      // The back samples the unpainted margins of the same gradient.
      const u =
        front > 0
          ? x
          : Math.sign(angle) *
            Math.min(54, Math.abs(x) + Math.max(0, 54 - Math.abs(x)) * T.MathUtils.smoothstep(-z, 2, 9));
      uv.push(0.5 + u / 110, (y + 36 + 4 * T.MathUtils.smoothstep(y, 14, 36)) / 110);
      const shade = lip > 0 ? 0.05 : row === 39 ? 0.15 : 1;
      colors.push(shade, shade, shade);
      if (col && row) {
        const i = positions.length / 3 - 1,
          j = i - rows - 1;
        indices.push(j - 1, j, i, i, i - 1, j - 1);
      }
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

// A bent, tapered tail with its own UVs, attached behind the left temple.
export function ponytailGeometry() {
  const geometry = new T.SphereGeometry(1, 32, 36);
  const p = geometry.getAttribute("position"),
    uv = geometry.getAttribute("uv");
  const glint = [];
  for (let i = 0; i < p.count; i++) {
    const t = 1 - uv.getY(i);
    const arc = Math.sin(Math.PI * t);
    const width = 1.18 - 0.68 * t;
    const x = -43 - 9 * arc + 5 * t + 16 * width * p.getX(i);
    const y = 38 - 67 * (1 - Math.cos(Math.PI * t)) * 0.5;
    const z = -21 - 6 * t + 15 * width * p.getZ(i);
    const light =
      T.MathUtils.smoothstep(p.getZ(i), 0.4, 0.6) *
      T.MathUtils.smoothstep(t, 0.17, 0.21) *
      (1 - T.MathUtils.smoothstep(t, 0.45, 0.48)) *
      Math.max(0, 1 - Math.abs(p.getX(i) + 0.43) * 6);
    glint.push(1 + light * 8, 1 + light * 2, 1 + light);
    p.setXYZ(i, x, y, z);
    uv.setXY(i, 0.95, 0.91 - 0.88 * t);
  }
  geometry.setAttribute("color", new T.Float32BufferAttribute(glint, 3));
  geometry.computeVertexNormals();
  return geometry;
}
