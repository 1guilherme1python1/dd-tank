import * as T from "three";

// Build a closed, rounded solid from the silhouette of a painted equipment part.
// The front and back share UVs. The distance to the outline controls thickness.
export function relief(canvas: HTMLCanvasElement, width: number, height: number, depth: number, curve: number) {
  const cols = Math.ceil(width * 1.35),
    rows = Math.ceil(height * 1.35);
  const sample = document.createElement("canvas");
  sample.width = cols;
  sample.height = rows;
  const ctx = sample.getContext("2d")!;
  ctx.drawImage(canvas, 0, 0, cols, rows);
  const pixels = ctx.getImageData(0, 0, cols, rows).data;
  const distance = new Float32Array(rows * cols);
  for (let i = 0; i < distance.length; i++) distance[i] = pixels[4 * i + 3] > 64 ? 100 : 0;
  for (let i = 0; i < distance.length; i++)
    distance[i] = Math.min(distance[i], (distance[i - 1] ?? 0) + 1, (distance[i - cols] ?? 0) + 1);
  for (let i = distance.length - 1; i >= 0; i--)
    distance[i] = Math.min(distance[i], (distance[i + 1] ?? 0) + 1, (distance[i + cols] ?? 0) + 1);
  const positions: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const points = new Map<number, number>();
  const corner = (x: number, y: number) => {
    const key = y * (cols + 1) + x;
    const found = points.get(key);
    if (found !== undefined) return found;
    const index = positions.length / 3;
    const u = x / cols,
      v = y / rows,
      px = (u - 0.5) * width,
      py = (0.5 - v) * height;
    const d = Math.min(1, (distance[y * cols + x] || 0) / (depth * 1.6));
    const radius = depth * (0.29 + 0.71 * Math.sqrt(d * (2 - d)));
    const z = -curve * (2 * u - 1) ** 2;
    positions.push(px, py, z + radius, px, py, z - radius);
    uv.push(u, 1 - v, u, 1 - v);
    points.set(key, index);
    return index;
  };
  function wall(a: number, b: number) {
    indices.push(a, a + 1, b, b, a + 1, b + 1);
  }
  for (let y = 0; y < rows; y++)
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      if (!distance[i]) continue;
      const a = corner(x, y),
        b = corner(x + 1, y),
        d = corner(x, y + 1),
        e = corner(x + 1, y + 1);
      indices.push(a, d, e, a, e, b, a + 1, e + 1, d + 1, a + 1, b + 1, e + 1);
      if (!distance[i - cols]) wall(b, a);
      if (!distance[i + cols]) wall(d, e);
      if (!x || !distance[i - 1]) wall(a, d);
      if (x === cols - 1 || !distance[i + 1]) wall(e, b);
    }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
