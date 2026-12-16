import * as T from "three";
import { characterLook, type AvatarId, type EquippedLoadout } from "@ddtank/shared";
import { pirateRenderer, type ModelPart } from "../lib/pirate";
import { hairGeometry, ponytailGeometry } from "./hair";
import { relief } from "./relief";

const pi = Math.PI;

// One model unit corresponds to one unit in the character's vector drawing.
// +Y is up, +Z is forward. No body part needs the camera orientation.
export function createCharacter(id: AvatarId, gear: EquippedLoadout) {
  const look = characterLook(id, gear);
  const root = new T.Group();
  root.name = "Personagem";
  root.scale.setScalar(2.72 / 256);
  const sparks: T.Mesh[] = [];
  if (look.glow) {
    const aura = new T.MeshBasicMaterial({
      color: look.glow,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      blending: T.AdditiveBlending,
    });
    const ring = new T.Mesh(new T.TorusGeometry(40, 1.05, 6, 64), aura);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 1.6;
    root.add(ring);
    const ember = new T.OctahedronGeometry(1.35);
    for (let i = 0; i < look.forgeLevel * 2; i++) {
      const spark = new T.Mesh(ember, aura);
      root.add(spark);
      sparks.push(spark);
    }
  }
  const paper = document.createElement("canvas");
  const art = pirateRenderer(paper.getContext("2d")!, id, gear);

  const armor = art.armorColors;
  const [high, mid, low, trim, gem] = armor ?? ["#fff6e1", "#eff3ff", "#8397bc", "#dadfee", "#ffecad"];
  const skin = "#ffdaae",
    ink = "#392029";
  const sphere = new T.SphereGeometry(1, 24, 16);
  const materials = new Map<string, T.Material>();
  const textures = new Set<T.Texture>();
  const outline = new T.MeshBasicMaterial({ color: ink, side: T.BackSide });
  function group(parent: T.Object3D, x = 0, y = 0, z = 0) {
    const g = new T.Group();
    parent.add(g);
    g.position.set(x, y, z);
    return g;
  }
  function surface(color: string) {
    if (!materials.has(color))
      materials.set(color, new T.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.32 }));
    return materials.get(color)!;
  }
  function solid(
    parent: T.Object3D,
    g: T.BufferGeometry,
    paint: T.Material | string,
    x: number,
    y: number,
    z: number,
    w = 1,
    h = 1,
    d = 1,
    border = 0,
  ) {
    const m = new T.Mesh(g, typeof paint === "string" ? surface(paint) : paint);
    m.position.set(x, y, z);
    m.scale.set(w, h, d);
    parent.add(m);
    if (border) {
      const line = new T.Mesh(g, outline);
      line.scale.set(1 + border / w, 1 + border / h, 1 + border / d);
      m.add(line);
    }
    return m;
  }
  const oval = (
    parent: T.Object3D,
    color: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    border = 0,
  ) => solid(parent, sphere, color, x, y, z, w, h, d, border);
  const round = (parent: T.Object3D, color: string, y: number, top: number, bottom: number, h: number, depth = 1) =>
    solid(parent, new T.CylinderGeometry(top, bottom, h, 24), color, 0, y, 0, 1, 1, depth);
  function texture(canvas: HTMLCanvasElement) {
    const tex = new T.CanvasTexture(canvas);
    tex.colorSpace = T.SRGBColorSpace;
    textures.add(tex);
    return tex;
  }
  const pieces = new Map<ModelPart, T.Mesh>();
  function piece(
    parent: T.Object3D,
    part: ModelPart,
    cx: number,
    cy: number,
    w: number,
    h: number,
    depth: number,
    bend: number,
    x: number,
    y: number,
    z: number,
  ) {
    let m = pieces.get(part);
    if (m) m = m.clone();
    else {
      const canvas = document.createElement("canvas");
      canvas.width = w * 4;
      canvas.height = h * 4;
      const ctx = canvas.getContext("2d")!;
      ctx.setTransform(4, 0, 0, 4, 4 * (w / 2 - cx), 4 * (h / 2 - cy));
      pirateRenderer(ctx, id, gear).modelPart(part);
      const g = relief(canvas, w, h, depth, bend);
      // Close the sides of the sampled outline with the same ink as the drawing.
      ctx.resetTransform();
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = ink;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      const map = texture(canvas);
      const material = new T.MeshLambertMaterial({
        map,
        emissiveMap: map,
        emissive: 0xffffff,
        emissiveIntensity: 0.36,
        alphaTest: 0.05,
      });
      m = new T.Mesh(g, material);
      m.name = part;
      pieces.set(part, m);
    }
    parent.add(m);
    m.position.set(x, y, z);
    return m;
  }
  const pelvis = group(root, 0, 40, 0),
    torso = group(pelvis);
  const head = group(torso, 0, 71.5, 1);
  const faceCanvas = document.createElement("canvas");
  faceCanvas.width = 832;
  faceCanvas.height = 416;
  const ctx = faceCanvas.getContext("2d")!;
  const faceArt = pirateRenderer(ctx, id, gear),
    faceMap = texture(faceCanvas);
  const faceMaterial = new T.MeshLambertMaterial({
    map: faceMap,
    emissiveMap: faceMap,
    emissive: 0xffffff,
    emissiveIntensity: 0.53,
  });
  const skull = new T.SphereGeometry(1, 56, 36, -pi / 2);
  // Broader cheeks and a shallow chin match the illustrated jaw.
  const cheeks = skull.getAttribute("position");
  for (let i = 0; i < cheeks.count; i++) {
    const y = cheeks.getY(i);
    if (y < 0) {
      const width = 1 + 0.31 * y * y;
      cheeks.setXYZ(i, cheeks.getX(i) * width, y * (1 - 0.12 * y * y), cheeks.getZ(i) * width);
    }
  }
  skull.computeVertexNormals();
  solid(head, skull, faceMaterial, 0, 0, 0, 32, 32, 30, 1.4);
  let lastOpen = -1;
  function expression(open: number) {
    const quantized = Math.round(open * 8) / 8;
    if (lastOpen === quantized) return;
    lastOpen = quantized;
    ctx.resetTransform();
    const tint = ctx.createLinearGradient(0, 158, 0, 338);
    tint.addColorStop(0, "#dc865f");
    tint.addColorStop(0.49, "#ffdeb8");
    tint.addColorStop(1, "#ffebd0");
    ctx.fillStyle = tint;
    ctx.fillRect(0, 0, 832, 416);
    ctx.setTransform(4.06, 0, 0, 4.23, 416 - 184 * 4.06, 208 - 191 * 4.23);
    faceArt.modelPart("face", quantized);
    faceMap.needsUpdate = true;
  }
  expression(1);
  for (const s of [-1, 1]) {
    oval(head, skin, s * 30, -13, 1, 5.6, 7, 5, 1);
    oval(head, "#d47c59", s * 32, -13, 5, 2.3, 3.3, 1);
  }
  // Share the palette, shine and flower placement with the inventory artwork.
  const hairRoot = group(head, 0, 0, 0);
  const style = look.style;
  const strands = document.createElement("canvas");
  strands.width = strands.height = 440;
  const brush = strands.getContext("2d")!;
  brush.setTransform(4, 0, 0, 4, -129 * 4, -119 * 4);
  pirateRenderer(brush, id, gear).modelPart("fringe");
  const dye = texture(strands);
  const shell = hairGeometry(style, look.hat);
  const finish = new T.MeshLambertMaterial({
    map: dye,
    vertexColors: true,
    emissiveMap: dye,
    emissive: 0xffffff,
    emissiveIntensity: 0.32,
    side: T.DoubleSide,
  });
  hairRoot.rotation.y = -0.23;
  solid(hairRoot, shell, finish, 0, 0, 0);
  solid(hairRoot, shell, outline, 0, 0, 0, 1.034, 1.03, 1.034);
  if (style === 2) {
    oval(hairRoot, "#bd2136", -36, 24, -15, 9, 10, 10, 1);
    const tail = ponytailGeometry();
    solid(hairRoot, tail, finish, 0, 0, 0);
    solid(hairRoot, tail, outline, 3.6, 0, 1.8, 1.075, 1.04, 1.075);
  }
  if (gear.glasses) {
    piece(head, "glasses", 194, 200, 74, 34, 1.4, 24, 0, -10, 34.5);
    for (const s of [-1, 1]) {
      const e = oval(head, ink, s * 29, -10, 15, 1.35, 1.3, 16);
      e.rotation.y = -s * 0.34;
    }
  }
  if (gear.hat) {
    const hat = group(head, 0, 0, 0);
    const large = gear.hat === "hat_pirate" || gear.hat === "hat_aviator";
    if (large) {
      oval(hat, gear.hat === "hat_pirate" ? "#332029" : "#a4532c", 0, 36, -2, 43, 30, 43, 1.2);
      round(hat, gear.hat === "hat_pirate" ? "#a51d2c" : "#342331", 33, 46, 46, 8, 0.97);
      if (gear.hat === "hat_pirate") oval(hat, "#412429", 0, 33, -1, 50, 5, 46, 1);
    } else {
      if (gear.hat === "hat_moon") {
        round(hat, "#b6ccff", 30, 42, 43, 8, 0.96);
        round(hat, "#51379f", 30, 43, 43.5, 4, 0.96);
        for (let i = -3; i <= 3; i++)
          oval(hat, "#a3ecff", 43 * Math.sin(i * 0.64), 30, -42 * Math.cos(i * 0.64), 2.3, 2.3, 2.3, 0.7);
      } else round(hat, gear.hat === "hat_lotus" ? "#ff9bac" : "#ffce62", 31, 41, 43, 6, 0.96);
      if (gear.hat === "hat_crown") {
        round(hat, "#fdb530", 41, 41, 42, 17, 0.96);
        for (let i = -3; i <= 3; i++) {
          const a = i * 0.64;
          const x = 39 * Math.sin(a),
            z = -38 * Math.cos(a);
          solid(hat, new T.ConeGeometry(10, 16, 5), "#ffce62", x, 55, z);
          oval(hat, "#ffbf32", x, 63, z, 2.9, 2.9, 2.9, 0.85);
          oval(hat, "#42cdf5", x * 1.065, 38, z * 1.065, 2.8, 2.8, 2.8, 0.85);
        }
      }
    }
    const decoration = piece(hat, "hat", 185, 155, 114, 90, 3, 0, 0, 33, 0);
    decoration.rotation.y = -0.26;
    const contour = decoration.geometry.getAttribute("position");
    for (let i = 0; i < contour.count; i++) {
      const x = contour.getX(i),
        y = contour.getY(i);
      const arch = large ? 46 : 43;
      contour.setZ(i, contour.getZ(i) + Math.sqrt(Math.max(100, arch ** 2 - x * x - 0.89 * y * y)));
    }
    decoration.geometry.computeVertexNormals();
  }

  // Torso, layered plates, waist, and the rear of the cape.
  oval(torso, skin, 0, 21, 0, 16, 24, 11.6, 1.2);
  if (armor) round(pelvis, low, 1, 16, 20, 15, 0.72);
  else {
    oval(pelvis, "#f2f5ff", 0, 3, 0, 18.3, 9.8, 13, 0.58);
    for (const s of [-1, 1]) {
      const hem = group(pelvis, s * 9, 0, 0);
      hem.rotation.z = s * 0.31;
      round(hem, "#f1f6ff", 0, 8.6, 10.9, 13, 1.1);
      round(hem, "#a9b6cc", -6, 10.7, 10.9, 1.7, 1.1);
    }
    oval(torso, "#b8644c", 0, 14.8, 11.2, 1.14, 0.6, 0.4);
  }
  round(pelvis, armor ? trim : "#b7c9e4", 10, 16.5, 17, 3, 0.76);
  const cape = group(torso, 0, 36, -10);
  if (armor) {
    oval(torso, low, 0, 22, 0, 20, 21, 15, 0.85);
    piece(torso, "chest", 184, 238, 46, 38, 3, 9, 0, 26, 15);
    piece(pelvis, "belt", 183, 263, 60, 37, 3, 12, 0, 1, 15);
    // The hem widens into points. Its stripe and the folds follow the same surface.
    const folds = new T.PlaneGeometry(1, 1, 32, 20);
    const pos = folds.getAttribute("position");
    const colors = [];
    const base = new T.Color(low),
      sheen = new T.Color(mid),
      piping = new T.Color(trim);
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) * 2,
        t = 0.5 - pos.getY(i);
      const ripple = Math.cos(5 * pi * u);
      const drop = 54 + 4 * Math.cos(4 * pi * u);
      pos.setXYZ(i, u * (15 + 19 * t * t), -drop * t, -12 * (1 - u * u) - 2 * t * ripple);
      const color =
        t > 0.99
          ? new T.Color(ink)
          : t > 0.89 && t < 0.94
            ? piping
            : base.clone().lerp(sheen, 0.32 + 0.23 * ripple + 0.26 * t);
      colors.push(color.r, color.g, color.b);
    }
    folds.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    folds.computeVertexNormals();
    solid(cape, folds, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide }), 0, 0, 0);
    piece(cape, "crest", 0, 0, 22, 22, 1, 0, 0, -28, -14).rotation.y = pi;
  }
  const wings = gear.wings
    ? [-1, 1].map((s) => {
        const hinge = group(torso, s * 4, 24, style === 3 ? -25 : -18);
        piece(hinge, "wing", 229, 226, 88, 100, 2.5, 0, 42, 14, 0);
        hinge.scale.x = s;
        return hinge;
      })
    : [];
  // Articulated legs. The ankle stays over its contact point while the knee bends.
  const legs = [-1, 1].map((s) => {
    const thigh = group(pelvis, s * 9, 0, 0),
      shin = group(thigh, 0, -17, 0),
      foot = group(shin, 0, -18, 0);
    oval(thigh, armor ? low : skin, 0, -8, 0, 7.5, 12, 7.5, 1);
    oval(shin, armor ? mid : skin, 0, -8, 0, 6, 12, 6.3, 1);
    if (!armor) {
      oval(shin, skin, 0, 0, 1, 6.8, 7, 6.9, 0.6);
      oval(shin, "#ffeac8", -1, 1, 7.5, 2.8, 1.3, 0.6);
      oval(shin, skin, 0, -14, 0, 5.5, 6, 5.5, 0.8);
    }
    oval(foot, armor ? low : skin, 0, 0, 2.9, 8.3, 5.1, 10.4, 0.82);
    if (armor) {
      round(shin, trim, -11, 7, 7, 2);
      oval(shin, mid, 0, 0, 2, 9.3, 8, 7.5, 0.85);
      piece(shin, "greave", 165, 282, 28, 26, 2, 9, 0, -4, 9).scale.x = -s;
      piece(foot, "boot", 159, 299, 24, 14, 2.5, 9, 0, 0, 12).scale.x = -s;
      round(foot, low, -4, 9, 9, 2, 1.32).position.z = 3;
      oval(foot, high, 0, 2.6, 6, 7, 3.8, 7);
      oval(foot, trim, 0, -2, 4, 8.6, 1.1, 10);
    } else {
      round(foot, skin, -3, 8, 7.8, 3, 1.25).position.z = 3;
      for (let j = 0; j < 4; j++)
        oval(foot, skin, s * (j * 3 - 4), -0.8, 11 - j * 0.5, 2.1 - j * 0.16, 2.6 - j * 0.25, 2.8, 0.28);
    }
    return { s, thigh, shin, foot };
  });
  const arms = [-1, 1].map((s) => {
    const upper = group(torso, s * 17, 33, 0),
      fore = group(upper, 0, -17, 0),
      hand = group(fore, 0, -16, 0);
    oval(upper, skin, 0, -8, 0, 6.25, 12, 6.2, 1.12);
    oval(fore, skin, 0, -7, 0, 5.9, 11, 6.2, 1.06);
    oval(hand, skin, 0, -2, 0, 7, 7.6, 6, 1.08);
    for (let j = 0; j < 4; j++) oval(hand, skin, 0, -5.7, j * 2.8 - 4, 6.8, 3.7, 1.75, 0.4);
    oval(hand, skin, -s * 3, 0, 4, 3.2, 4, 3.6, 0.53);
    oval(fore, skin, 0, 0, 0, 6.1, 6.1, 6.1, 0.6);
    const cuff = group(fore);
    const pauldron = group(upper);
    if (armor) {
      oval(upper, mid, 0, -1, 0, 11, 10, 10, 0.85);
      piece(pauldron, "shoulder", 165, 229, 42, 38, 3, 9, 0, 0, 10).scale.x = -s;
      round(fore, low, -7, 8, 7, 12);
      round(fore, trim, -12, 7.5, 7.5, 2);
      const guard = piece(cuff, "bracer", 171, 246, 26, 22, 1.6, 5, 0, -7, 8);
      guard.rotation.z = pi / 2;
      guard.scale.set(0.79, 0.97, 1);
      oval(fore, gem, 0, -7, -7, 3.3, 3.3, 2);
    }
    if (s === -1) {
      if (gear.offhand) piece(fore, "offhand", 0, 0, 28, 28, 2, 0, -4, -7, 8).scale.setScalar(0.77);
      if (gear.ring) piece(hand, "ring", 0, 0, 26, 26, 1, 0, 0, -4, 6).scale.setScalar(0.36);
    }
    return { s, upper, fore, hand, cuff, pauldron };
  });
  const prop = group(torso);
  const supportLift = look.gear.weapon === "boomerang_gold" ? 9 : look.gear.weapon === "plunger_fun" ? 3 : 0;
  if (gear.weapon) {
    piece(prop, "weapon", 224, 233, 94, 70, 5, 0, 0, 0, 0);
    // The painted fingertips wrap over the same object as the articulated palms.
    piece(prop, "grip", 192, 241, 24, 26, 2.4, 3, -22, -6, 6);
    piece(prop, "support", 222, 244, 32, 24, 2.4, 4, 9, -7 + supportLift, 6).scale.x = 0.81;
  }
  const target = new T.Vector3();
  function update(time: number, step: number, walk: number, sit: number, jump: number, wave: number) {
    sparks.forEach((m, i) => {
      const rise = (time * 0.73 + i * 0.618) % 1,
        a = i * 2.4 + time;
      m.position.set(39 * Math.sin(a), 3 + rise * 86, 39 * Math.cos(a));
      const k = Math.sin(rise * pi);
      m.scale.set(k, k * (look.forgeLevel === 12 ? 5 : 1.7), k);
    });
    const stride = Math.sin(step) * walk;
    const landing = Math.abs(stride);
    const breath = Math.sin(time * 2.55);
    pelvis.position.y = 39 - 5.9 * landing - 22 * sit + 2 * jump;
    pelvis.rotation.y = 0.105 * stride;
    torso.rotation.set(0.09 * walk - 0.08 * sit, -0.23 * stride, 0.04 * stride);
    torso.position.y = 0.65 * breath;
    head.rotation.set(
      -0.25 + 0.035 * breath - 0.105 * sit,
      0.12 * stride + 0.075 * Math.sin(time * 1.5),
      -0.059 * stride + 0.024 * Math.sin(time * 2),
    );
    hairRoot.rotation.x = 0.014 * breath + 0.025 * landing;
    expression((1 - sit) * Math.min(1, Math.abs(((time + 1.2) % 3.7) - 1.85) * 11));
    cape.rotation.x = 0.19 + 0.29 * walk + 0.075 * Math.sin(time * 4) + 0.94 * sit;
    wings.forEach((w, i) => {
      w.rotation.y = (i ? 1 : -1) * (0.36 + 0.19 * Math.sin(time * 3));
      w.rotation.z = (i ? 1 : -1) * (0.062 * breath);
    });
    for (const { s, thigh, shin, foot } of legs) {
      const lift = Math.max(0, s * Math.cos(step)) * walk;
      const z = 21 * s * stride + 31 * sit + 6 * jump * s;
      const y = pelvis.position.y - 5.7 - 12 * lift - jump * (12 + 6 * s);
      const out = s * (11 - 8 * walk + 4 * sit);
      const vertical = Math.hypot(y, out);
      const len = T.MathUtils.clamp(Math.hypot(vertical, z), 2, 34.99);
      const knee = Math.acos((len * len - 17 * 17 - 18 * 18) / (2 * 17 * 18));
      const angle = -Math.atan2(z, vertical) - Math.atan2(18 * Math.sin(knee), 17 + 18 * Math.cos(knee));
      thigh.rotation.set(angle, 0, Math.atan2(out, y), "ZXY");
      shin.rotation.x = knee;
      foot.quaternion.copy(thigh.quaternion).multiply(shin.quaternion).invert();
      foot.rotateY(s * (0.33 - 0.23 * walk));
      foot.rotateX(0.26 * lift);
    }
    const carrying = !!gear.weapon && wave < 0.1;
    prop.visible = carrying;
    prop.position.set(19, 26 + breath, 21);
    prop.rotation.set(0, -0.27, 0.04 * stride);
    for (const { s, upper, fore, hand, cuff, pauldron } of arms) {
      hand.scale.setScalar(carrying ? 0.84 : 1);
      if (carrying) {
        target
          .set(s < 0 ? -27 : 6, -8 + (s > 0 ? supportLift : 0), 1)
          .applyQuaternion(prop.quaternion)
          .add(prop.position);
        target.sub(upper.position);
        const elbow = Math.acos(T.MathUtils.clamp((target.lengthSq() - 17 * 17 - 16 * 16) / (2 * 17 * 16), -1, 1));
        upper.rotation.set(
          -Math.atan2(Math.hypot(target.x, target.z), -target.y) +
            Math.atan2(16 * Math.sin(elbow), 17 + 16 * Math.cos(elbow)),
          Math.atan2(target.x, target.z),
          0,
          "YXZ",
        );
        fore.rotation.set(-elbow, 0, 0);
        cuff.rotation.y = s * 1.38;
        pauldron.rotation.y = s * 0.48;
        hand.rotation.x = 0.22;
      } else {
        const greet = s < 0 ? wave : 0;
        upper.rotation.set(
          -0.12 + s * stride * 0.7 - 0.45 * sit,
          0,
          s * (0.25 + 0.55 * jump + greet * (1.8 + 0.31 * Math.sin(time * 13))),
        );
        fore.rotation.x = -0.18 - 0.25 * walk - 0.42 * sit - 0.38 * greet;
        const rest = s > 0 && !gear.weapon ? (1 - walk) * (1 - sit) * (1 - jump) : 0;
        upper.rotation.z += rest * 0.54;
        fore.rotation.set(fore.rotation.x - rest * 0.5, 0, -rest * 1.91, "ZXY");
        cuff.rotation.y = 0;
        pauldron.rotation.y = 0;
        hand.rotation.x = -0.15 * greet;
      }
    }
  }
  return {
    root,
    update,
    dispose() {
      textures.forEach((tex) => tex.dispose());
    },
  };
}
