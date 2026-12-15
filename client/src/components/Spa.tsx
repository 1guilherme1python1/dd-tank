import { useEffect, useRef, useState } from "react";
import * as T from "three";
import type { AvatarId, EquippedLoadout } from "@ddtank/shared";
import { createGarden, immersion, walkingLimit } from "../spa/scene";
import { GameButton, Plaque } from "./gameTheme";
import { directionForKey } from "../lib/directionKeys";

interface Props {
  avatarId: AvatarId;
  equipped?: EquippedLoadout;
  onExit(): void;
}
const damp = T.MathUtils.damp;
const clamp = T.MathUtils.clamp;
export default function Spa({ avatarId, equipped, onExit }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const input = useRef({ x: 0, y: 0, jump: false, wave: false, sit: false, reset: false });
  const [inWater, setInWater] = useState(false);
  const [resting, setResting] = useState(false);
  const [error, setError] = useState(false);
  const pointer = useRef<number | null>(null);
  const stick = useRef<HTMLSpanElement>(null);
  const exit = useRef(onExit);
  exit.current = onExit;
  useEffect(() => {
    const canvas = ref.current!;
    if (!canvas.getContext("webgl2", { antialias: true })) {
      setError(true);
      return;
    }
    const renderer = new T.WebGLRenderer({ canvas, antialias: true });
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(57, 1, 0.065, 135);
    const garden = createGarden(scene, avatarId, equipped ?? {});
    const resize = () => {
      const { clientWidth: w, clientHeight: h } = canvas;
      renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio, 1500 / Math.max(1, w)));
      renderer.setSize(w, h, false);
      camera.aspect = w / Math.max(1, h);
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    setResting(false);
    setInWater(false);
    const keys = new Set<string>(),
      buttons = input.current;
    const down = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key === "escape") {
        exit.current();
        return;
      }
      if (!directionForKey(key) && ![" ", "e", "f", "q", "r", "c"].includes(key)) return;
      e.preventDefault();
      if (e.repeat) return;
      keys.add(key);
      if (key === " ") buttons.jump = true;
      if (key === "e") buttons.sit = true;
      if (key === "f") buttons.wave = true;
      if (key === "c") buttons.reset = true;
    };
    const up = (e: KeyboardEvent) => {
      keys.delete(e.key.toLowerCase());
    };
    function blur() {
      keys.clear();
      buttons.x = buttons.y = 0;
      pointer.current = null;
      if (stick.current) stick.current.style.transform = "";
      drag = null;
    }
    let yaw = 0,
      pitch = 0.16,
      distance = 5.3;
    let drag: { id: number; x: number; y: number } | null = null;
    const start = (e: PointerEvent) => {
      canvas.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    };
    const orbit = (e: PointerEvent) => {
      if (!drag || drag.id !== e.pointerId) return;
      yaw -= (e.clientX - drag.x) * 0.006;
      pitch = clamp(pitch + (e.clientY - drag.y) * 0.005, 0.07, 1.01);
      drag.x = e.clientX;
      drag.y = e.clientY;
    };
    const stop = () => {
      drag = null;
    };
    const zoom = (e: WheelEvent) => {
      distance = clamp(distance + e.deltaY * 0.003, 3.1, 7.2);
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    canvas.addEventListener("pointerdown", start);
    canvas.addEventListener("pointermove", orbit);
    canvas.addEventListener("lostpointercapture", stop);
    canvas.addEventListener("wheel", zoom);
    let x = 0,
      z = 7.18,
      facing = 0.4,
      walk = 0,
      sit = 0,
      jump = 0,
      velocity = 0,
      wave = 0,
      until = 0;
    let wet = false,
      sitting = false,
      prev = performance.now(),
      t = 0,
      raf = 0;
    function draw(now: number) {
      const dt = clamp((now - prev) / 1000, 0, 0.065);
      prev = now;
      t += dt;
      if (buttons.reset) {
        yaw = facing - Math.PI;
        pitch = 0.16;
        distance = 5.3;
        buttons.reset = false;
      }
      yaw += (+keys.has("q") - +keys.has("r")) * dt * 1.85;
      const dirs = new Set(Array.from(keys, directionForKey));
      const dx = buttons.x + +dirs.has("right") - +dirs.has("left");
      const dz = buttons.y + +dirs.has("down") - +dirs.has("up");
      const magnitude = Math.hypot(dx, dz),
        moving = magnitude > 0.12;
      const wasSitting = sitting;
      if (buttons.sit && !jump) sitting = !sitting;
      if (moving || buttons.jump) sitting = false;
      if (wasSitting !== sitting) setResting(sitting);
      if (buttons.wave) until = t + 1.65;
      if (buttons.jump && jump === 0) velocity = 4.6;
      buttons.wave = buttons.jump = buttons.sit = false;
      velocity -= dt * 12;
      jump = Math.max(0, jump + velocity * dt);
      if (!jump) velocity = 0;
      const sin = Math.sin(yaw),
        cos = Math.cos(yaw);
      let travel = 0;
      const speed = wet ? 1.65 : 2.65;
      if (moving) {
        const previousX = x,
          previousZ = z;
        const vx = dx * cos + dz * sin,
          vz = dz * cos - dx * sin;
        const distanceStep = (dt * speed) / Math.max(magnitude, 1);
        x += vx * distanceStep;
        z += vz * distanceStep;
        const limit = Math.max(1, Math.hypot(x, z) / walkingLimit);
        x /= limit;
        z /= limit;
        travel = Math.hypot(x - previousX, z - previousZ);
        const delta = Math.atan2(vx, vz) - facing;
        facing += clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -dt * 10, dt * 10);
      }
      const depth = immersion(x, z);
      const submerged = depth > 0.5;
      if (wet !== submerged) {
        wet = submerged;
        setInWater(wet);
      }
      walk = damp(walk, Math.min(travel / Math.max(0.0001, speed * dt), 1) * (1 - jump), 15, dt);
      sit = damp(sit, sitting ? 1 : 0, 7, dt);
      wave = damp(wave, t < until ? 1 : 0, 11, dt);

      const target = 1.3 - depth * 0.42 - 0.17 * sit + jump * 0.52;
      // Keep the camera inside the fence, including when walking backwards.
      const along = x * sin + z * cos;
      const edge = Math.sqrt(Math.max(0, along * along + 11.05 ** 2 - x * x - z * z)) - along;
      const reach = Math.min(distance * Math.cos(pitch), edge);
      camera.position.set(
        x + sin * reach,
        target + distance * Math.sin(pitch) + Math.max(0, 3.35 - reach) * 1.46,
        z + cos * reach,
      );
      camera.lookAt(x, target, z);
      const elevation = Math.atan2(camera.position.y - target, reach);
      garden.update(t, travel, x, z, facing, yaw, elevation, walk, sit, jump, wave);
      renderer.render(scene, camera);
      raf = requestAnimationFrame(draw);
    }
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      blur();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      canvas.removeEventListener("pointerdown", start);
      canvas.removeEventListener("pointermove", orbit);
      canvas.removeEventListener("lostpointercapture", stop);
      canvas.removeEventListener("wheel", zoom);
      garden.dispose();
      renderer.dispose();
    };
  }, [avatarId, equipped]);
  function joystick(e: React.PointerEvent<HTMLDivElement>) {
    if (pointer.current !== e.pointerId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left - rect.width * 0.5,
      y = e.clientY - rect.top - rect.height * 0.5;
    const max = Math.max(32, Math.hypot(x, y));
    input.current.x = x / max;
    input.current.y = y / max;
    stick.current!.style.transform = "translate(" + (32 * x) / max + "px," + (32 * y) / max + "px)";
  }
  return (
    <section className="fixed inset-0 touch-none select-none overflow-hidden bg-[#331d25] text-amber-50">
      <canvas
        aria-label="Spa em terceira pessoa"
        ref={ref}
        className="block h-full w-full cursor-grab touch-none active:cursor-grabbing"
      />
      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-1 bg-gradient-to-b from-black/40 to-transparent p-3 pb-10 md:p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Plaque className="text-base md:text-xl">Spa das Cerejeiras</Plaque>
          <span
            role="status"
            className="rounded-full border border-orange-200/40 bg-[#291622d9] px-3 py-1 text-xs font-bold text-orange-100"
          >
            {resting ? "Relaxando" : inWater ? "Águas termais" : "Deck de madeira"}
          </span>
        </div>
        <GameButton tone="ruby" className="pointer-events-auto" onClick={onExit}>
          Sair
        </GameButton>
      </div>
      {error ? (
        <p role="alert" className="absolute inset-x-6 top-1/2 text-center">
          O spa precisa de WebGL 2. Ative a aceleração gráfica do navegador para entrar.
        </p>
      ) : (
        <>
          <div
            className="absolute bottom-5 left-5 grid h-28 w-28 touch-none place-items-center rounded-full border-2 border-amber-100/60 bg-[#321c24a6] text-amber-100 shadow-xl md:bottom-8 md:left-8"
            aria-label="Controle de movimento"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              pointer.current = e.pointerId;
              joystick(e);
            }}
            onPointerMove={joystick}
            onLostPointerCapture={(e) => {
              if (pointer.current !== e.pointerId) return;
              pointer.current = null;
              input.current.x = input.current.y = 0;
              stick.current!.style.transform = "";
            }}
          >
            <span className="absolute top-0">▲</span>
            <span className="absolute bottom-0">▼</span>
            <span className="absolute left-0">◀</span>
            <span className="absolute right-0">▶</span>
            <span
              ref={stick}
              className="h-11 w-11 rounded-full border-2 border-orange-100 bg-gradient-to-b from-yellow-200 to-amber-600 shadow-lg"
            />
          </div>
          <div className="absolute bottom-5 right-4 flex flex-col items-end gap-3 md:bottom-8 md:right-8">
            <GameButton
              small
              tone="royal"
              onClick={() => {
                input.current.wave = true;
              }}
            >
              Acenar · F
            </GameButton>
            <GameButton
              small
              tone="green"
              onClick={() => {
                input.current.jump = true;
              }}
            >
              Pular · Espaço
            </GameButton>
            <GameButton
              small
              onClick={() => {
                input.current.sit = true;
              }}
            >
              {resting ? "Levantar" : "Relaxar"} · E
            </GameButton>
          </div>
          <button
            className="absolute right-4 top-24 rounded-full border border-amber-100/60 bg-[#281620bc] px-3 py-2 text-xs font-bold md:right-6"
            onClick={() => {
              input.current.reset = true;
            }}
          >
            Centrar câmera · C
          </button>
          <div className="pointer-events-none absolute inset-x-0 bottom-8 hidden justify-center md:flex">
            <div className="rounded-full border border-orange-200/50 bg-[#281620d9] px-5 py-2.5 text-center text-xs font-bold text-amber-100 shadow-lg">
              WASD ou setas para andar · Arraste ou use Q/R para girar
            </div>
          </div>
        </>
      )}
    </section>
  );
}
