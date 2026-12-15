import * as T from "three";
import { pirateRenderer } from "../lib/pirate";
import type { AvatarId, EquippedLoadout } from "@ddtank/shared";

const tau = Math.PI * 2;
export const poolRadius = 6;
export const walkingLimit = 9.1;
export function immersion(x: number, z: number) {
  return T.MathUtils.smoothstep(poolRadius - Math.hypot(x, z), 0, 1.25);
}

// Shared geometry and materials keep the garden inexpensive to draw.
export function createGarden(scene: T.Scene, id: AvatarId, gear: EquippedLoadout) {
  let seed = 13;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const sphere = new T.SphereGeometry(1, 20, 14);
  const rock = new T.DodecahedronGeometry(1, 0);
  const cube = new T.BoxGeometry();
  const cylinder = new T.CylinderGeometry(1, 1, 1, 24);
  const cone = new T.ConeGeometry(1, 1, 12);
  const mats = new Map<string, T.Material>();
  const staticParts = new Map<T.BufferGeometry, Map<T.Material, T.Mesh[]>>();
  const garden = new T.Group();
  function mesh(
    parent: T.Object3D,
    shape: T.BufferGeometry,
    paint: string | T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    let material: T.Material;
    if (typeof paint === "string") {
      if (!mats.has(paint))
        mats.set(
          paint,
          paint.startsWith("!")
            ? new T.MeshBasicMaterial({ color: paint.slice(1) })
            : new T.MeshStandardMaterial({ color: paint, roughness: 0.78 }),
        );
      material = mats.get(paint)!;
    } else material = paint;
    const m = new T.Mesh(shape, material);
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    parent.add(m);
    if (parent === garden) {
      if (!staticParts.has(shape)) staticParts.set(shape, new Map());
      const parts = staticParts.get(shape)!;
      if (!parts.has(material)) parts.set(material, []);
      parts.get(material)!.push(m);
    }
    return m;
  }
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, color: string) =>
    mesh(garden, cube, color, x, y, z, w, h, d);
  const stone = (x: number, y: number, z: number, r: number, color: string) => {
    const b = mesh(garden, rock, color, x, y, z, r, r * (0.62 + rand() * 0.46), r * 0.85);
    b.rotation.set(rand(), rand() * tau, rand() * 0.7);
    return b;
  };
  const timber = "#813935",
    dark = "#492438",
    gold = "#f6af54",
    roof = "#2a3951";
  scene.fog = new T.FogExp2("#f9a293", 0.025);
  const sky = mesh(
    scene,
    new T.SphereGeometry(92, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 v;void main(){v=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec3 v;
    void main(){vec3 n=normalize(v);float h=max(n.y,0.);
      vec3 color=mix(vec3(1.,.73,.39),vec3(.99,.30,.37),smoothstep(.0,.31,h));
      color=mix(color,vec3(.17,.13,.44),smoothstep(.24,.78,h));
      float s=distance(n,normalize(vec3(.36,.235,-1.)));
      color+=vec3(1.,.74,.39)*(.6*exp(-s*8.)+1.-smoothstep(.068,.072,s));
      gl_FragColor=vec4(color,1.);
      #include <colorspace_fragment>
    }`,
    }),
    0,
    0,
    0,
    1,
    1,
    1,
  );
  scene.add(new T.HemisphereLight("#fff0dd", "#ce9db2", 1.85));
  const sun = new T.DirectionalLight("#ffdcad", 2.15);
  sun.position.set(5, 8, -4);
  scene.add(sun);
  const fill = new T.DirectionalLight("#dafaff", 0.68);
  fill.position.set(-4, 5, 6);
  scene.add(fill);
  // Outer ridges, cypresses and the timber promenade.
  for (let i = 0; i < 66; i++) {
    const a = (tau * i) / 66,
      r = 26 + rand() * 24;
    const m = stone(Math.cos(a) * r, -3, Math.sin(a) * r, 5 + rand() * 6, i % 2 ? "#655078" : "#856187");
    m.scale.y = 5 + rand() * 7;
  }
  for (let i = 0; i < 80; i++) {
    const a = rand() * tau,
      r = 16 + rand() * 9;
    const x = r * Math.cos(a),
      z = r * Math.sin(a),
      h = 2 + rand() * 4;
    mesh(garden, cone, i % 2 ? "#195358" : "#324259", x, h * 0.35, z, 0.95, h * 1.6, 0.95);
  }
  mesh(garden, cylinder, "#374753", 0, -0.35, 0, 15, 0.5, 15);
  for (let i = -27; i <= 27; i++) {
    const z = i * 0.46;
    const width = 2 * Math.sqrt(13 * 13 - z * z);
    box(0, -0.091, z, width, 0.18, 0.452, ["#bf704d", "#cb8359", "#ad5941", "#c67b52"][((i % 4) + 4) & 3]);
    for (let j = -2; j <= 2; j++) {
      const x = j * 5.2 + (i % 3) * 1.37;
      if (Math.abs(x) < width / 2) box(x, 0.001, z, 0.016, 0.003, 0.45, dark);
    }
  }
  for (let i = 0; i < 54; i++) {
    const a = (i * tau) / 54,
      x = Math.cos(a),
      z = Math.sin(a);
    const tile = box(x * 6, 0.044, z * 6, 0.711, 0.098, 0.49, i % 3 ? "#ceb192" : "#ead2ad");
    tile.rotation.y = -a - Math.PI / 2;
    const rim = box(x * 6.28, 0.021, z * 6.28, 0.72, 0.05, 0.075, dark);
    rim.rotation.y = tile.rotation.y;
    if (i % 2 === 0) {
      box(11.65 * x, 0.58, 11.65 * z, 0.22, 1.16, 0.22, timber);
      box(11.65 * x, 1.19, 11.65 * z, 0.28, 0.1, 0.28, gold);
      for (const y of [0.44, 0.94]) {
        const b = a + tau / 54;
        box(11.57 * Math.cos(b), y, 11.57 * Math.sin(b), 2.74, 0.13, 0.14, timber).rotation.y = -b - Math.PI / 2;
      }
    }
    const r = 12.9 + rand() * 1.3;
    stone(r * x, 0.1, r * z, 1.15 + rand(), i % 2 ? "#504154" : "#605364");
    stone((r - 0.3) * x, 1.04, (r - 0.3) * z, 0.95, "#658046");
  }
  const clock = { value: 0 };
  const water = new T.ShaderMaterial({
    uniforms: { time: clock },
    vertexShader: `varying vec2 uvWorld;void main(){
      uvWorld=position.xz*5.82;
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 uvWorld;uniform float time;
    void main(){
      vec2 p=uvWorld;float t=time*.72;
      float d=length(p);
      float a=sin(p.x*2.7+sin(p.y*3.+t)+t)+sin(p.y*3.4+cos(p.x*3.1-t));
      float b=sin(p.y*11.+a*2.+t)+cos(p.x*4.+a-t);
      vec3 c=mix(vec3(.018,.29,.36),vec3(.09,.74,.63),smoothstep(0.,6.,d+.34*a));
      c+=.027*a+.016*b;
      c+=vec3(.21,.28,.27)*smoothstep(1.61,2.,b);
      c+=vec3(.42,.29,.13)*smoothstep(1.25,2.,b)*exp(-abs(p.x-1.9)*.95);
      c+=.26*smoothstep(5.57,5.82,d+.045*a);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`,
  });
  mesh(scene, cylinder, water, 0, 0.018, 0, 5.82, 0.07, 5.82);
  // Lanterns and flowering trees around the perimeter.
  function glowTexture() {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 128;
    const ctx = canvas.getContext("2d")!,
      grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, "#ffffffeb");
    grad.addColorStop(0.34, "#ffffff5c");
    grad.addColorStop(1, "#ffffff00");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);
    return new T.CanvasTexture(canvas);
  }
  const lightMap = glowTexture();
  const glow = new T.SpriteMaterial({
    map: lightMap,
    color: "#ffac44",
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  });
  function lantern(x: number, y: number, z: number) {
    const lamp = mesh(garden, sphere, "!#ff933b", x, y, z, 0.32, 0.46, 0.32);
    for (const dy of [-0.42, -0.27, 0, 0.27, 0.42]) {
      const width = Math.abs(dy) > 0.4 ? 0.18 : 0.325 * Math.sqrt(1 - (dy / 0.46) ** 2);
      mesh(garden, cylinder, Math.abs(dy) > 0.4 ? dark : "!#f96527", x, y + dy, z, width, 0.052, width);
    }
    box(x, y - 0.59, z, 0.06, 0.27, 0.06, "#df3426");
    const halo = new T.Sprite(glow);
    halo.position.copy(lamp.position);
    halo.scale.setScalar(2.45);
    scene.add(halo);
  }
  for (let i = 0; i < 14; i++) {
    const a = ((i + 0.5) * tau) / 14,
      x = 11.4 * Math.cos(a),
      z = 11.4 * Math.sin(a);
    box(x, 0.92, z, 0.17, 1.96, 0.17, dark);
    box(x, 1.94, z, 0.48, 0.1, 0.48, gold);
    lantern(x, 2.41, z);
  }
  for (let i = 0; i < 11; i++) {
    const a = ((i + 0.14) * tau) / 11,
      r = 13 + rand() * 2,
      x = r * Math.cos(a),
      z = r * Math.sin(a);
    const y = 3.1 + rand() * 1.9;
    mesh(garden, cylinder, dark, x, y / 2, z, 0.36, y, 0.37).rotation.z = 0.12;
    for (let k = -1; k < 2; k++) {
      mesh(garden, cylinder, dark, x + k * 0.94, y - 0.6, z, 0.19, 3, 0.18).rotation.z = -k * 0.89;
      for (let n = 0; n < 10; n++) {
        const b = stone(
          x + k * 1.85 + rand() * 2 - 1,
          y + rand() * 1.95,
          z + rand() * 3 - 1.5,
          1 + rand(),
          ["#ff9fb7", "#ef628c", "#ffccd0", "#d94d7d"][n % 4],
        );
        b.scale.y *= 0.66;
      }
    }
  }
  for (const [x, z] of [
    [-9, -13],
    [13, -5],
    [-12, 10],
  ]) {
    for (let level = 0; level < 3; level++) {
      const y = level * 2.35,
        w = 4 - level * 0.68;
      box(x, y + 1.1, z, w, 2.2, w, "#ffd3a0");
      for (const side of [-1, 1])
        for (const sign of [-1, 1]) box(x + side * w * 0.5, y + 1, z + sign * w * 0.5, 0.25, 2.2, 0.25, timber);
      for (let j = -2; j <= 2; j++) box(x + j * w * 0.16, y + 1.26, z + w * 0.506, w * 0.115, 1, 0.1, "!#ffae50");
      for (let j = 0; j < 5; j++) {
        const width = w * 1.58 - j * 0.53;
        box(x, y + 2.1 + j * 0.22, z, width, 0.26, width, j === 0 ? timber : roof);
      }
    }
    mesh(garden, cone, gold, x, 8.4, z, 0.17, 1.6, 0.17);
  }
  // Lótus flutuantes agrupados junto à borda.
  for (const a of [-2.3, -1.8, -0.5, 0.2, 0.9, 2.32, 3.05]) {
    const x = 5.35 * Math.cos(a),
      z = 5.35 * Math.sin(a);
    for (const offset of [-0.3, 0.28]) {
      mesh(garden, sphere, "#469863", x + offset, 0.063, z, 0.34, 0.015, 0.24);
    }
    for (let j = 0; j < 9; j++) {
      const b = (tau * j) / 9;
      const petal = mesh(
        garden,
        sphere,
        j % 2 ? "#ff76a7" : "#ffbaca",
        x + 0.12 * Math.cos(b),
        0.145,
        z + 0.12 * Math.sin(b),
        0.135,
        0.044,
        0.061,
      );
      petal.rotation.order = "YXZ";
      petal.rotation.y = -b;
      petal.rotation.z = 0.46;
    }
    mesh(garden, sphere, "!#ffdf78", x, 0.19, z, 0.075, 0.07, 0.075);
  }
  for (const [shape, groups] of staticParts)
    for (const [material, parts] of groups) {
      const batch = new T.InstancedMesh(shape, material, parts.length);
      parts.forEach((part, i) => {
        part.updateMatrix();
        batch.setMatrixAt(i, part.matrix);
      });
      scene.add(batch);
    }
  garden.clear();
  staticParts.clear();

  // Mesmo desenho vetorial da mochila e do combate, com os pés na origem
  // do plano vertical. O teste de profundidade oculta o corpo sob a água.
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  const art = pirateRenderer(ctx, id, gear);
  const texture = new T.CanvasTexture(canvas);
  texture.colorSpace = T.SRGBColorSpace;
  texture.minFilter = T.LinearFilter;
  texture.generateMipmaps = false;
  const plane = new T.PlaneGeometry(2.72, 2.72);
  plane.translate(0, 2.72 * (472 / 512 - 0.5), 0);
  const hero = new T.Mesh(
    plane,
    new T.MeshBasicMaterial({
      map: texture,
      transparent: true,
      alphaTest: 0.012,
      depthWrite: false,
      fog: false,
    }),
  );
  scene.add(hero);
  let lastDraw = -1;
  const shadow = mesh(
    scene,
    new T.PlaneGeometry(1.55, 1.12),
    new T.MeshBasicMaterial({ map: lightMap, color: "#361637", transparent: true, opacity: 0.84, depthWrite: false }),
    0,
    0.012,
    0,
    1,
    1,
    1,
  );
  shadow.rotation.x = -Math.PI / 2;
  const rings = [0, 1, 2].map(() => {
    const m = mesh(
      scene,
      new T.RingGeometry(0.965, 1, 64),
      new T.MeshBasicMaterial({ color: "#d4ffef", transparent: true, depthWrite: false }),
      0,
      0.063,
      0,
      1,
      1,
      1,
    );
    m.rotation.x = -Math.PI / 2;
    return m;
  });
  const mistMat = new T.SpriteMaterial({
    map: lightMap,
    opacity: 0.21,
    color: "#fffafa",
    transparent: true,
    depthWrite: false,
  });
  const mist = Array.from({ length: 24 }, (_, i) => {
    const m = new T.Sprite(mistMat);
    scene.add(m);
    const r = 2 + rand() * 3.3,
      a = i * 2.4;
    return { m, x: r * Math.cos(a), z: r * Math.sin(a), offset: rand() };
  });
  const petals = new T.InstancedMesh(new T.SphereGeometry(1, 6, 4), new T.MeshBasicMaterial({ color: "#ffb4c6" }), 160);
  const dummy = new T.Object3D();
  scene.add(petals);
  petals.frustumCulled = false;
  const seeds = Array.from({ length: petals.count }, () => [rand() * 26 - 13, rand() * 10, rand() * 26 - 13]);
  let step = 0;
  return {
    update(
      t: number,
      travel: number,
      x: number,
      z: number,
      facing: number,
      yaw: number,
      elevation: number,
      walk: number,
      sit: number,
      jump: number,
      wave: number,
    ) {
      const depth = immersion(x, z);
      clock.value = t;
      // A passada acompanha a distância, inclusive ao andar devagar na água.
      step += (travel * tau) / 1.15;
      const radius = Math.hypot(x, z);
      const rim = 1 - T.MathUtils.smoothstep(Math.abs(radius - 6), 0.21, 0.37);
      hero.position.set(x, 0.016 + 0.087 * rim - 0.54 * depth + jump, z);
      // Inclinação parcial preserva a silhueta ao olhar de cima.
      hero.rotation.set(-Math.max(0, elevation - 0.28) * 0.82, yaw, 0, "YXZ");

      if (t - lastDraw >= 1 / 40) {
        lastDraw = t;
        ctx.resetTransform();
        ctx.clearRect(0, 0, 512, 512);
        ctx.translate(256, 472);
        ctx.scale(2, 2);
        ctx.translate(-184, -304);
        art.draw(t * 1000, {
          view: facing - yaw,
          walk,
          step,
          rest: sit,
          wave,
          leap: jump,
        });
        texture.needsUpdate = true;
      }
      shadow.position.set(x, 0.012 + 0.094 * rim, z);
      shadow.visible = depth < 0.13;
      rings.forEach((r, i) => {
        const k = (t * 0.65 + i / 3) % 1;
        r.position.set(x, 0.061, z);
        r.scale.setScalar(0.31 + k * (0.63 + 0.62 * walk));
        (r.material as T.MeshBasicMaterial).opacity = depth * (1 - k) * 0.62;
      });
      for (const { m, x, z, offset } of mist) {
        const k = (t * 0.17 + offset) % 1;
        m.position.set(x + Math.sin(t + offset * 15) * 0.32, k * 1.58, z);
        m.scale.set(2.82, 1.88, 1).multiplyScalar(Math.sin(k * Math.PI));
      }
      seeds.forEach(([px, py, pz], i) => {
        dummy.position.set(px + Math.sin(t + i) * 0.73, 10 - ((py + t * 0.65) % 10), pz + 0.52 * Math.cos(t * 0.7 + i));
        dummy.rotation.set(i + t * 2, i, t * 1.3);
        dummy.scale.set(0.065, 0.018, 0.035);
        dummy.updateMatrix();
        petals.setMatrixAt(i, dummy.matrix);
      });
      petals.instanceMatrix.needsUpdate = true;
      sky.position.set(x, 0, z);
    },
    dispose() {
      lightMap.dispose();
      texture.dispose();
      const materials = new Set<T.Material>(),
        geometries = new Set<T.BufferGeometry>();
      scene.traverse((m) => {
        if (m instanceof T.InstancedMesh) m.dispose();
        if (m instanceof T.Mesh || m instanceof T.Sprite) {
          if (m instanceof T.Mesh) geometries.add(m.geometry);
          materials.add(m.material);
        }
      });
      materials.forEach((m) => m.dispose());
      geometries.forEach((g) => g.dispose());
    },
  };
}
