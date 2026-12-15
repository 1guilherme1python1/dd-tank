import { useSyncExternalStore } from "react";

/**
 * Sintetizador procedural (Web Audio API). Sem arquivos de áudio: cada efeito é montado com
 * osciladores, ruído filtrado e envelopes. Qualquer falha vira silêncio, nunca exceção.
 */

export type ShootKind = "standard" | "boosted" | "teleport" | "ice";
export type ExplosionKind = "standard" | "boosted";
export type MatchOutcome = "win" | "loss" | "draw";

export interface SoundSettings {
  muted: boolean;
  volume: number;
}

const MUTED_KEY = "ddtank.sound.muted";
const VOLUME_KEY = "ddtank.sound.volume";
const DEFAULT_VOLUME = 0.65;

/** Faixa da barra de força: 180 Hz (força 0) a 580 Hz (força 100). */
const CHARGE_MIN_HZ = 180;
const CHARGE_MAX_HZ = 580;

const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

function readSettings(): SoundSettings {
  try {
    const muted = window.localStorage.getItem(MUTED_KEY) === "true";
    const stored = window.localStorage.getItem(VOLUME_KEY);
    const volume = stored === null || !Number.isFinite(Number(stored)) ? DEFAULT_VOLUME : clamp(Number(stored), 0, 1);
    return { muted, volume };
  } catch {
    return { muted: false, volume: DEFAULT_VOLUME };
  }
}

function writeSettings(settings: SoundSettings): void {
  try {
    window.localStorage.setItem(MUTED_KEY, String(settings.muted));
    window.localStorage.setItem(VOLUME_KEY, String(settings.volume));
  } catch {
    // Sem armazenamento: a preferência vale só nesta aba.
  }
}

let settings: SoundSettings = readSettings();
const listeners = new Set<() => void>();

/** Grafo de áudio: criado só no primeiro gesto do usuário (política de autoplay). */
interface Graph {
  ctx: AudioContext;
  master: GainNode;
  noiseBuffer: AudioBuffer;
}

let graph: Graph | null = null;
/** Navegador sem Web Audio ou falha na criação: não tentar de novo. */
let unavailable = false;

const effectiveGain = (s: SoundSettings): number => (s.muted ? 0 : s.volume);

function createGraph(): Graph | null {
  try {
    const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    const ctx = new Ctor();
    const master = ctx.createGain();
    master.gain.value = effectiveGain(settings);
    master.connect(ctx.destination);

    // Um segundo de ruído branco, reaproveitado por todos os efeitos de rajada.
    const noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    return { ctx, master, noiseBuffer };
  } catch {
    return null;
  }
}

function ensureGraph(): Graph | null {
  if (graph) return graph;
  if (unavailable) return null;
  graph = createGraph();
  if (!graph) unavailable = true;
  return graph;
}

/** Só toca com o grafo criado, o contexto rodando, o som ligado e a aba visível (sem eco entre abas). */
function voice(): Graph | null {
  if (!graph || settings.muted || document.hidden) return null;
  if (graph.ctx.state !== "running") return null;
  return graph;
}

function play(fn: (g: Graph, t: number) => void): void {
  const g = voice();
  if (!g) return;
  try {
    fn(g, g.ctx.currentTime + 0.01);
  } catch {
    // Falha de áudio nunca pode quebrar a interface.
  }
}

const lastAt = new Map<string, number>();
/** Deixa passar no máximo um efeito a cada `ms` para a mesma chave. */
function throttled(key: string, ms: number): boolean {
  const now = performance.now();
  if (now - (lastAt.get(key) ?? -Infinity) < ms) return false;
  lastAt.set(key, now);
  return true;
}

interface ToneOptions {
  type?: OscillatorType;
  /** Atraso em segundos a partir de t. */
  at?: number;
  dur: number;
  hz: number;
  /** Frequência final (rampa exponencial). */
  to?: number;
  gain: number;
  attack?: number;
}

function tone(g: Graph, t: number, o: ToneOptions): void {
  const { ctx, master } = g;
  const start = t + (o.at ?? 0);
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = o.type ?? "sine";
  osc.frequency.setValueAtTime(o.hz, start);
  if (o.to !== undefined) osc.frequency.exponentialRampToValueAtTime(o.to, start + o.dur);
  env.gain.setValueAtTime(0.0001, start);
  env.gain.exponentialRampToValueAtTime(o.gain, start + (o.attack ?? 0.006));
  env.gain.exponentialRampToValueAtTime(0.0001, start + o.dur);
  osc.connect(env).connect(master);
  osc.start(start);
  osc.stop(start + o.dur + 0.05);
}

interface NoiseOptions {
  at?: number;
  dur: number;
  gain: number;
  filter: BiquadFilterType;
  /** Frequência do filtro ao longo do tempo: [hz, segundos a partir do início]. */
  sweep: [number, number][];
  q?: number;
}

function noise(g: Graph, t: number, o: NoiseOptions): void {
  const { ctx, master, noiseBuffer } = g;
  const start = t + (o.at ?? 0);
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  const filter = ctx.createBiquadFilter();
  filter.type = o.filter;
  filter.Q.value = o.q ?? 0.8;
  const [first, ...rest] = o.sweep;
  filter.frequency.setValueAtTime(first[0], start);
  for (const [hz, offset] of rest) filter.frequency.exponentialRampToValueAtTime(hz, start + offset);
  const env = ctx.createGain();
  env.gain.setValueAtTime(o.gain, start);
  env.gain.exponentialRampToValueAtTime(0.0001, start + o.dur);
  src.connect(filter).connect(env).connect(master);
  src.start(start, Math.random() * 0.5, o.dur + 0.05);
}

// ---------------------------------------------------------------------------
// Interface: praça, lobby
// ---------------------------------------------------------------------------

export function playUiHover(): void {
  if (!throttled("hover", 80)) return;
  play((g, t) => tone(g, t, { type: "triangle", dur: 0.03, hz: 1500, gain: 0.03 }));
}

export function playUiClick(): void {
  play((g, t) => {
    tone(g, t, { type: "square", dur: 0.05, hz: 900, to: 700, gain: 0.05 });
    noise(g, t, { dur: 0.02, gain: 0.03, filter: "highpass", sweep: [[2500, 0]] });
  });
}

export function playReadyStamp(): void {
  play((g, t) => {
    noise(g, t, { dur: 0.1, gain: 0.35, filter: "lowpass", sweep: [[1400, 0], [600, 0.08]] });
    tone(g, t, { type: "sine", dur: 0.12, hz: 220, to: 110, gain: 0.35 });
    tone(g, t, { type: "square", dur: 0.04, hz: 660, gain: 0.05 });
  });
}

export function playMatchStart(): void {
  play((g, t) => {
    [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) =>
      tone(g, t, { type: "triangle", at: i * 0.12, dur: 0.3, hz, gain: 0.2 }),
    );
    tone(g, t, { type: "sine", at: 0.48, dur: 0.5, hz: 1046.5, gain: 0.12 });
  });
}

// ---------------------------------------------------------------------------
// Turnos, movimento e mira
// ---------------------------------------------------------------------------

export function playYourTurn(): void {
  play((g, t) => {
    tone(g, t, { type: "triangle", dur: 0.16, hz: 1318.5, gain: 0.2 });
    tone(g, t, { type: "triangle", at: 0.12, dur: 0.3, hz: 1760, gain: 0.2 });
  });
}

/** Tique-taque dos últimos 5 s. Nos últimos 2 s, mais agudo e firme. */
export function playCountdownTick(urgent: boolean): void {
  play((g, t) => {
    tone(g, t, { type: "square", dur: 0.025, hz: urgent ? 1900 : 1100, gain: urgent ? 0.08 : 0.05 });
    noise(g, t, { dur: 0.01, gain: 0.02, filter: "highpass", sweep: [[4000, 0]] });
  });
}

export function playFootstep(): void {
  if (!throttled("step", 130)) return;
  play((g, t) => noise(g, t, { dur: 0.05, gain: 0.09, filter: "lowpass", sweep: [[500, 0], [200, 0.05]] }));
}

export function playAimTick(): void {
  if (!throttled("aim", 75)) return;
  play((g, t) => tone(g, t, { type: "sine", dur: 0.012, hz: 2200, gain: 0.02 }));
}

// ---------------------------------------------------------------------------
// Barra de força (contínuo)
// ---------------------------------------------------------------------------

interface ChargeVoice {
  ctx: AudioContext;
  osc: OscillatorNode;
  gain: GainNode;
}

let charge: ChargeVoice | null = null;

/** Começa o zumbido da carga. Idempotente. */
export function startPowerCharge(): void {
  if (charge) return;
  const g = voice();
  if (!g) return;
  try {
    const { ctx, master } = g;
    const osc = ctx.createOscillator();
    osc.type = "sawtooth";
    osc.frequency.value = CHARGE_MIN_HZ;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 900;
    filter.Q.value = 3;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.04, ctx.currentTime + 0.08);
    osc.connect(filter).connect(gain).connect(master);
    osc.start();
    charge = { ctx, osc, gain };
  } catch {
    charge = null;
  }
}

/** Sobe a frequência conforme a força (0..100). */
export function updatePowerCharge(power: number): void {
  if (!charge) return;
  const hz = CHARGE_MIN_HZ + (clamp(power, 0, 100) / 100) * (CHARGE_MAX_HZ - CHARGE_MIN_HZ);
  charge.osc.frequency.setTargetAtTime(hz, charge.ctx.currentTime, 0.03);
}

/** Para o zumbido na hora (com fade curto para não estalar). Chamável à vontade. */
export function stopPowerCharge(): void {
  const c = charge;
  if (!c) return;
  charge = null;
  try {
    const t = c.ctx.currentTime;
    c.gain.gain.cancelScheduledValues(t);
    c.gain.gain.setValueAtTime(Math.max(c.gain.gain.value, 0.0001), t);
    c.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
    c.osc.stop(t + 0.08);
  } catch {
    // Já parado: nada a fazer.
  }
}

// ---------------------------------------------------------------------------
// Itens
// ---------------------------------------------------------------------------

/** Armar (tom subindo) ou desarmar (tom descendo) um modificador. */
export function playItemToggle(armed: boolean): void {
  play((g, t) => tone(g, t, { type: "sine", dur: 0.14, hz: armed ? 600 : 1200, to: armed ? 1200 : 600, gain: 0.15 }));
}

/** Kit Médico: arpejo ascendente com acorde suave. */
export function playHeal(): void {
  play((g, t) => {
    [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) =>
      tone(g, t, { type: "sine", at: i * 0.07, dur: 0.5, hz, gain: 0.14 }),
    );
    tone(g, t, { type: "triangle", at: 0.25, dur: 0.6, hz: 783.99, gain: 0.06 });
  });
}

/** Invisibilidade: sopro que some para o alto, com um brilho agudo no fim. */
export function playInvisibility(): void {
  play((g, t) => {
    noise(g, t, { dur: 0.6, gain: 0.2, filter: "bandpass", sweep: [[2400, 0], [300, 0.6]], q: 1.5 });
    tone(g, t, { type: "sine", at: 0.45, dur: 0.35, hz: 1568, to: 2093, gain: 0.08 });
  });
}

/** Congelar: estalo de gelo e tinido descendente. */
export function playFreeze(): void {
  play((g, t) => {
    noise(g, t, { dur: 0.12, gain: 0.3, filter: "highpass", sweep: [[3000, 0], [6000, 0.1]], q: 0.8 });
    tone(g, t, { type: "sine", at: 0.05, dur: 0.4, hz: 2093, to: 1174.7, gain: 0.1 });
  });
}

/** Gelo quebrando: estilhaços agudos. */
export function playIceBreak(): void {
  play((g, t) => {
    noise(g, t, { dur: 0.35, gain: 0.45, filter: "highpass", sweep: [[2500, 0], [5000, 0.12]], q: 0.7 });
    [1864.7, 1396.9, 1046.5].forEach((hz, i) =>
      tone(g, t, { type: "triangle", at: 0.06 + i * 0.05, dur: 0.22, hz, gain: 0.07 }),
    );
  });
}

// ---------------------------------------------------------------------------
// Disparos, explosões e impactos
// ---------------------------------------------------------------------------

export function playShoot(kind: ShootKind, power = false): void {
  play((g, t) => {
    if (kind === "ice") {
      // Cristal de gelo: um tinido leve, sem o thump de canhão.
      tone(g, t, { type: "sine", dur: 0.2, hz: 1400, to: 2200, gain: 0.1 });
      noise(g, t, { dur: 0.15, gain: 0.12, filter: "highpass", sweep: [[3000, 0], [5000, 0.1]], q: 0.8 });
      return;
    }
    if (power && kind !== "teleport") {
      // Canhão do Power: thump mais grave e um chiado de fogo por cima.
      tone(g, t, { type: "sine", dur: 0.3, hz: 110, to: 45, gain: 0.7 });
      tone(g, t, { type: "square", dur: 0.09, hz: 900, to: 220, gain: 0.1 });
      noise(g, t, { dur: 0.35, gain: 0.35, filter: "bandpass", sweep: [[1400, 0], [600, 0.3]], q: 0.8 });
      return;
    }
    if (kind === "teleport") {
      // Whoosh de papel e vento.
      noise(g, t, { dur: 0.5, gain: 0.25, filter: "bandpass", sweep: [[400, 0], [2400, 0.4]], q: 1.2 });
      return;
    }
    if (kind === "boosted") {
      tone(g, t, { type: "sine", dur: 0.3, hz: 120, to: 40, gain: 0.6 });
      tone(g, t, { type: "square", dur: 0.07, hz: 1800, to: 400, gain: 0.12 });
      noise(g, t, { dur: 0.2, gain: 0.4, filter: "lowpass", sweep: [[1200, 0], [200, 0.15]] });
      return;
    }
    // Thump clássico de canhão.
    tone(g, t, { type: "sine", dur: 0.18, hz: 180, to: 60, gain: 0.5 });
    noise(g, t, { dur: 0.1, gain: 0.35, filter: "lowpass", sweep: [[900, 0], [300, 0.08]] });
  });
}

export function playExplosion(kind: ExplosionKind): void {
  play((g, t) => {
    const boosted = kind === "boosted";
    const dur = boosted ? 0.8 : 0.55;
    // Sub-grave caindo de 140 Hz para 32 Hz.
    tone(g, t, { type: "sine", dur, hz: 140, to: 32, gain: boosted ? 1.0 : 0.8, attack: 0.003 });
    // Estrondo: filtro abrindo e fechando.
    noise(g, t, {
      dur,
      gain: boosted ? 0.9 : 0.7,
      filter: "lowpass",
      sweep: [[300, 0], [2200, 0.06], [180, dur * 0.9]],
    });
    // Detritos: estalo curto.
    noise(g, t, { at: 0.01, dur: 0.09, gain: 0.3, filter: "highpass", sweep: [[3000, 0], [900, 0.08]] });
    if (boosted) tone(g, t, { type: "triangle", dur: 0.9, hz: 90, to: 28, gain: 0.5 });
  });
}

/** Explosão do Power: mais grave e longa que a comum, com crepitar de brasas. */
export function playPowerBoom(): void {
  play((g, t) => {
    tone(g, t, { type: "sine", dur: 1.1, hz: 110, to: 24, gain: 1.0, attack: 0.003 });
    tone(g, t, { type: "triangle", dur: 1.0, hz: 80, to: 30, gain: 0.55 });
    noise(g, t, { dur: 1.0, gain: 1.0, filter: "lowpass", sweep: [[380, 0], [2600, 0.08], [160, 0.9]] });
    for (let i = 0; i < 5; i++) {
      noise(g, t, { at: 0.1 + i * 0.09, dur: 0.05, gain: 0.18, filter: "highpass", sweep: [[3500, 0], [1500, 0.04]] });
    }
  });
}

/** Ignição do Power: subida rápida e um estalo de chama ao armar o medalhão. */
export function playPowerIgnite(): void {
  play((g, t) => {
    tone(g, t, { type: "sawtooth", dur: 0.35, hz: 220, to: 880, gain: 0.12 });
    noise(g, t, { dur: 0.3, gain: 0.3, filter: "bandpass", sweep: [[800, 0], [3200, 0.25]], q: 1.4 });
    [1046.5, 1318.5, 1568].forEach((hz, i) => tone(g, t, { type: "square", at: 0.22 + i * 0.06, dur: 0.12, hz, gain: 0.08 }));
  });
}

export function playTeleportArrive(): void {
  play((g, t) => {
    [1318.5, 1760, 2349.3, 2637].forEach((hz, i) => tone(g, t, { type: "sine", at: i * 0.05, dur: 0.25, hz, gain: 0.1 }));
    noise(g, t, { dur: 0.2, gain: 0.05, filter: "bandpass", sweep: [[4000, 0], [6000, 0.15]] });
  });
}

/** Impacto em um jogador. `killed` deixa o som mais dramático. */
export function playDamageHit(killed: boolean): void {
  play((g, t) => {
    noise(g, t, { dur: 0.12, gain: 0.35, filter: "bandpass", sweep: [[900, 0], [400, 0.1]], q: 1.5 });
    tone(g, t, { type: "sine", dur: 0.15, hz: 220, to: 90, gain: 0.3 });
    if (killed) {
      tone(g, t, { type: "triangle", at: 0.04, dur: 0.45, hz: 600, to: 120, gain: 0.3 });
      noise(g, t, { at: 0.03, dur: 0.35, gain: 0.3, filter: "lowpass", sweep: [[2000, 0], [300, 0.3]] });
    }
  });
}

/** Assobio descendente de quem cai no abismo. */
export function playFallAbyss(): void {
  play((g, t) => tone(g, t, { type: "triangle", dur: 0.6, hz: 800, to: 200, gain: 0.18 }));
}

/** Pop curto de balão de fala: um estalo agudo que cai. */
export function playQuickChatPop(): void {
  play((g, t) => tone(g, t, { type: "sine", dur: 0.12, hz: 980, to: 520, gain: 0.12 }));
}

/** Arpejo curto de conquista: sobe uma quinta e termina no agudo. */
export function playLevelUp(): void {
  play((g, t) => {
    [523.3, 659.3, 784.0, 1046.5].forEach((hz, i) =>
      tone(g, t, { type: "square", at: i * 0.09, dur: 0.16, hz, gain: 0.07 }),
    );
    tone(g, t, { type: "triangle", at: 0.36, dur: 0.4, hz: 1046.5, gain: 0.09 });
  });
}

export function playMatchEnd(outcome: MatchOutcome): void {
  play((g, t) => {
    if (outcome === "win") {
      [523.25, 659.25, 783.99, 1046.5].forEach((hz, i) =>
        tone(g, t, { type: "triangle", at: i * 0.15, dur: 0.35, hz, gain: 0.2 }),
      );
      tone(g, t, { type: "triangle", at: 0.6, dur: 0.6, hz: 1046.5, gain: 0.2 });
    } else if (outcome === "loss") {
      tone(g, t, { type: "sine", dur: 0.9, hz: 220, gain: 0.18 });
      tone(g, t, { type: "sine", dur: 0.9, hz: 165, gain: 0.16 });
      tone(g, t, { type: "sine", at: 0.3, dur: 0.7, hz: 110, to: 90, gain: 0.14 });
    } else {
      tone(g, t, { type: "sine", dur: 0.5, hz: 330, gain: 0.15 });
      tone(g, t, { type: "sine", at: 0.25, dur: 0.5, hz: 392, gain: 0.12 });
    }
  });
}

// ---------------------------------------------------------------------------
// Preferências (mudo e volume) e ciclo de vida
// ---------------------------------------------------------------------------

function applySettings(next: SoundSettings): void {
  settings = next;
  writeSettings(next);
  if (graph) graph.master.gain.setTargetAtTime(effectiveGain(next), graph.ctx.currentTime, 0.02);
  if (next.muted) stopPowerCharge();
  for (const listener of listeners) listener();
}

export function setSoundSettings(patch: Partial<SoundSettings>): void {
  applySettings({
    muted: patch.muted ?? settings.muted,
    volume: clamp(patch.volume ?? settings.volume, 0, 1),
  });
}

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const getSnapshot = (): SoundSettings => settings;

/** Mudo e volume (persistidos). Mexer no volume com som desligado religa o som. */
export function useSoundSettings() {
  const current = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return {
    muted: current.muted,
    volume: current.volume,
    toggleMute: () => setSoundSettings({ muted: !settings.muted }),
    setVolume: (volume: number) => setSoundSettings({ volume, muted: volume > 0 ? false : settings.muted }),
  };
}

/**
 * Liga o som no primeiro gesto (clique ou tecla), dispara os sons de interface
 * (hover e clique em botões) e silencia o zumbido ao esconder a aba. Retorna a limpeza.
 */
export function installSoundHooks(): () => void {
  const unlock = () => {
    const g = ensureGraph();
    if (g && g.ctx.state === "suspended") void g.ctx.resume().catch(() => {});
  };

  const onOver = (event: PointerEvent) => {
    const el = (event.target as Element | null)?.closest?.("button, [data-sound-hover]");
    if (!el || (el as HTMLButtonElement).disabled) return;
    // Mover entre filhos do mesmo botão não conta como um novo hover.
    const from = event.relatedTarget as Node | null;
    if (from && el.contains(from)) return;
    playUiHover();
  };

  const onClick = (event: MouseEvent) => {
    const el = (event.target as Element | null)?.closest?.("button");
    // O botão ATIRAR tem som próprio (carga e disparo), então fica de fora.
    if (!el || (el as HTMLButtonElement).disabled || el.closest(".btn-round")) return;
    playUiClick();
  };

  const onVisibility = () => {
    if (document.hidden) stopPowerCharge();
  };

  window.addEventListener("pointerdown", unlock, { capture: true });
  window.addEventListener("keydown", unlock, { capture: true });
  document.addEventListener("pointerover", onOver);
  document.addEventListener("click", onClick, true);
  document.addEventListener("visibilitychange", onVisibility);
  window.addEventListener("blur", stopPowerCharge);
  return () => {
    window.removeEventListener("pointerdown", unlock, { capture: true });
    window.removeEventListener("keydown", unlock, { capture: true });
    document.removeEventListener("pointerover", onOver);
    document.removeEventListener("click", onClick, true);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("blur", stopPowerCharge);
  };
}
