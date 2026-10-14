/**
 * Som com Web Audio: uma voz simples de flauta (seno com harmônicos,
 * sopro no ataque e vibrato), clique de metrônomo e o tocador, que agenda
 * a linha do tempo um pouco à frente e avisa quando o cursor deve andar.
 */
import type { Note } from 'opensheetmusicdisplay';
import { Sequencer, type Timeline } from './timeline';
import type { TimeSig } from './guide';

/** Quanto à frente o som é agendado (segundos) e de quanto em quanto tempo. */
const LOOKAHEAD = 0.15;
const TICK_MS = 25;

const freqOf = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

let noiseBuffer: AudioBuffer | null = null;
function noise(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  const len = Math.floor(ctx.sampleRate * 0.5);
  noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return noiseBuffer;
}

interface VoiceOptions {
  legato?: boolean;
  accent?: boolean;
}

/** Uma nota de flauta: começa em `t0` e soa por `dur` segundos. */
export function flute(ctx: AudioContext, dest: AudioNode, midi: number, t0: number, dur: number, opts: VoiceOptions = {}): void {
  const f = freqOf(midi);
  const level = opts.accent ? 0.34 : 0.26;
  const attack = opts.legato ? 0.02 : 0.045;
  const release = 0.07;
  const stopAt = t0 + dur + release * 4;

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, t0);
  env.gain.linearRampToValueAtTime(level * (opts.accent ? 1.35 : 1.1), t0 + attack);
  env.gain.setTargetAtTime(level, t0 + attack, 0.06);
  env.gain.setTargetAtTime(0.0001, t0 + Math.max(attack, dur), release);
  env.connect(dest);

  // tom: fundamental forte, harmônicos fracos (mais fortes no grave, como na flauta)
  const brightness = midi < 72 ? 1 : midi < 84 ? 0.6 : 0.3;
  const partials: [number, number][] = [[1, 1], [2, 0.22 * brightness], [3, 0.08 * brightness]];
  const oscs: OscillatorNode[] = [];
  for (const [mult, gain] of partials) {
    const o = ctx.createOscillator();
    o.type = 'sine';
    o.frequency.value = f * mult;
    const g = ctx.createGain();
    g.gain.value = gain;
    o.connect(g).connect(env);
    oscs.push(o);
  }

  // vibrato leve, entrando aos poucos nas notas longas
  if (dur > 0.45) {
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.2;
    const depth = ctx.createGain();
    depth.gain.setValueAtTime(0, t0);
    depth.gain.setValueAtTime(0, t0 + 0.25);
    depth.gain.linearRampToValueAtTime(f * 0.005, t0 + 0.6);
    lfo.connect(depth);
    for (const o of oscs) depth.connect(o.frequency);
    lfo.start(t0);
    lfo.stop(stopAt);
  }

  // sopro no ataque (golpe de língua); nas notas ligadas, quase nada
  const breath = ctx.createBufferSource();
  breath.buffer = noise(ctx);
  const band = ctx.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.value = Math.min(8000, f * 2);
  band.Q.value = 1.2;
  const bg = ctx.createGain();
  const breathLevel = opts.legato ? 0.01 : 0.06;
  bg.gain.setValueAtTime(breathLevel, t0);
  bg.gain.exponentialRampToValueAtTime(0.004, t0 + 0.09);
  bg.gain.setTargetAtTime(0.0001, t0 + dur, release);
  breath.connect(band).connect(bg).connect(dest);
  breath.start(t0);
  breath.stop(Math.min(stopAt, t0 + 0.5));

  for (const o of oscs) {
    o.start(t0);
    o.stop(stopAt);
  }
}

/** Clique de metrônomo (mais agudo no primeiro tempo). */
export function click(ctx: AudioContext, dest: AudioNode, t0: number, strong: boolean): void {
  const o = ctx.createOscillator();
  o.type = 'sine';
  o.frequency.value = strong ? 1760 : 1175;
  const g = ctx.createGain();
  g.gain.setValueAtTime(strong ? 0.5 : 0.32, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.05);
  o.connect(g).connect(dest);
  o.start(t0);
  o.stop(t0 + 0.06);
}

export interface PlayOptions {
  from: number;
  countIn: TimeSig | null;
  factor: number;
  metronome: boolean;
}

/**
 * Toca uma linha do tempo. `onMark` é chamado quando cada nota/pausa começa
 * a soar (já descontada a latência da saída de áudio), para mover o cursor.
 */
export class Player {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private seq: Sequencer | null = null;
  private timer = 0;
  private raf = 0;
  private t0 = 0;
  private marks: { time: number; note: Note }[] = [];
  private endTime = Infinity;
  private metronome = false;
  onMark: (note: Note) => void = () => {};
  onEnd: () => void = () => {};

  get playing(): boolean {
    return this.seq !== null;
  }

  /** Cria o contexto de áudio. Precisa ser chamado dentro de um toque/clique (regra dos navegadores). */
  private audio(): AudioContext {
    if (!this.ctx) {
      const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx({ latencyHint: 'interactive' });
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
    return this.ctx;
  }

  private newMaster(ctx: AudioContext): GainNode {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -12;
    comp.connect(ctx.destination);
    const g = ctx.createGain();
    g.gain.value = 0.9;
    g.connect(comp);
    return g;
  }

  set factor(f: number) {
    if (this.seq) this.seq.factor = f;
  }

  set metronomeOn(on: boolean) {
    this.metronome = on;
  }

  play(timeline: Timeline, opts: PlayOptions): void {
    this.stop();
    const ctx = this.audio();
    this.master = this.newMaster(ctx);
    this.seq = new Sequencer(timeline.items, opts.from, opts.countIn);
    this.seq.factor = opts.factor;
    this.metronome = opts.metronome;
    this.t0 = ctx.currentTime + 0.12;
    this.marks = [];
    this.endTime = Infinity;
    this.schedule();
    this.timer = window.setInterval(() => this.schedule(), TICK_MS);
    const loop = () => {
      this.follow();
      if (this.seq) this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  private schedule(): void {
    const ctx = this.ctx!;
    const seq = this.seq;
    if (!seq || !this.master) return;
    const horizon = ctx.currentTime + LOOKAHEAD;
    for (;;) {
      const s = seq.next();
      if (!s) {
        if (this.endTime === Infinity) this.endTime = this.t0;
        break;
      }
      const at = this.t0 + s.time;
      const item = s.item;
      if (item.kind === 'note') {
        flute(ctx, this.master, item.ev.midi, at, s.duration!, { legato: item.ev.legato, accent: item.ev.accent });
      } else if (item.kind === 'beat') {
        // a contagem inicial sempre soa; durante a música, só com o metrônomo ligado
        if (this.metronome || s.countIn) click(ctx, this.master, at, item.strong);
      } else if (item.kind === 'mark') {
        this.marks.push({ time: at, note: item.note });
      } else if (item.kind === 'end') {
        this.endTime = at;
      }
      if (at > horizon) break;
    }
  }

  private follow(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const latency = (ctx as AudioContext & { outputLatency?: number }).outputLatency ?? ctx.baseLatency ?? 0;
    const heard = ctx.currentTime - latency;
    while (this.marks.length && this.marks[0].time <= heard) this.onMark(this.marks.shift()!.note);
    if (heard >= this.endTime + 0.05) {
      this.stop();
      this.onEnd();
    }
  }

  stop(): void {
    window.clearInterval(this.timer);
    cancelAnimationFrame(this.raf);
    this.seq = null;
    this.marks = [];
    if (this.master && this.ctx) {
      // silencia o que já estava agendado
      const g = this.master;
      g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015);
      window.setTimeout(() => g.disconnect(), 200);
    }
    this.master = null;
  }

  private previewMaster: GainNode | null = null;

  /** Toca uma nota sozinha (botão "Ouvir"). */
  preview(midi: number, seconds = 1.2): void {
    this.previewSequence([midi], seconds);
  }

  /**
   * Toca notas em sequência, cada uma por `seconds` (guia dos registros:
   * nota longa, escala, harmônicos). Tocar de novo corta a anterior.
   */
  previewSequence(midis: number[], seconds: number, gap = 0.08): void {
    const ctx = this.audio();
    this.stopPreview();
    const g = this.newMaster(ctx);
    this.previewMaster = g;
    let t = ctx.currentTime + 0.05;
    for (const midi of midis) {
      flute(ctx, g, midi, t, seconds);
      t += seconds + gap;
    }
    const total = t - ctx.currentTime;
    window.setTimeout(() => {
      if (this.previewMaster === g) this.previewMaster = null;
      g.disconnect();
    }, (total + 1) * 1000);
  }

  stopPreview(): void {
    const g = this.previewMaster;
    if (!g || !this.ctx) return;
    g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.015);
    window.setTimeout(() => g.disconnect(), 200);
    this.previewMaster = null;
  }
}
