/**
 * Linha do tempo para tocar a partitura: o que soa, quando, e onde o cursor
 * deve estar. Também o sequenciador, que converte "tempo da partitura"
 * (em semibreves) em segundos, com o andamento ajustável.
 *
 * Nada aqui usa Web Audio: é testável em Node (o som fica em audio.ts).
 */
import type { MusicSheet, Note } from 'opensheetmusicdisplay';

type Slur = NonNullable<Note['NoteSlurs']>[number];
import { midiOf, type Step } from './notes';
import { isCompound, type TimeSig } from './guide';
import { measureContexts } from './score';

/** Uma nota que soa. Tempos em semibreves desde o começo da partitura. */
export interface SoundEvent {
  start: number;
  /** Duração escrita, já somando as notas ligadas (ligadura de valor) */
  length: number;
  /** Quanto do valor soa: staccato 0,5; normal 0,92; tenuto e dentro de ligadura de expressão 1 */
  sound: number;
  midi: number;
  /** Sem novo ataque de língua (continuação de ligadura de expressão) */
  legato: boolean;
  accent: boolean;
  /** Tempo a mais no fim da nota (fermata), em semibreves */
  hold: number;
}

export type TimelineItem =
  | { kind: 'mark'; t: number; bpm: number; note: Note }
  | { kind: 'note'; t: number; bpm: number; ev: SoundEvent }
  | { kind: 'beat'; t: number; bpm: number; strong: boolean }
  | { kind: 'hold'; t: number; bpm: number; amount: number }
  | { kind: 'end'; t: number; bpm: number };

export interface Timeline {
  /** Itens em ordem de tempo (empates: hold, beat, mark, note, end) */
  items: TimelineItem[];
  /** Fim da última nota ou pausa */
  end: number;
}

const OSMD_OCTAVE_OFFSET = 3;
const STEP_BY_ENUM: Record<number, Step> = { 0: 'C', 2: 'D', 4: 'E', 5: 'F', 7: 'G', 9: 'A', 11: 'B' };
const ORDER: Record<TimelineItem['kind'], number> = { hold: 0, beat: 1, mark: 2, note: 3, end: 4 };

function midiOfNote(note: Note): number | null {
  const p = note.Pitch;
  if (!p) return null;
  const step = STEP_BY_ENUM[p.FundamentalNote as number];
  if (!step) return null;
  return midiOf({ step, alter: p.AccidentalHalfTones, octave: p.Octave + OSMD_OCTAVE_OFFSET });
}

/** Unidade do metrônomo: o tempo do compasso (semínima pontuada no 6/8). */
export function beatUnit(time: TimeSig): number {
  return (isCompound(time) ? 3 : 1) / time.beatType;
}

/**
 * Monta a linha do tempo de uma pauta, na ordem escrita (sem fazer as
 * repetições, como o cursor). Flauta é monofônica: em acordes ou várias
 * vozes, soa a nota mais aguda de cada momento. Apojaturas não soam.
 */
export function buildTimeline(sheet: MusicSheet, staffId: number): Timeline {
  const contexts = measureContexts(sheet);
  const items: TimelineItem[] = [];
  const open = new Map<number, SoundEvent>(); // última nota soando por altura (para emendar ligaduras)
  // ligaduras de expressão abertas: o OSMD só liga a ligadura à primeira e à última nota
  const slurs = new Set<Slur>();
  let end = 0;

  for (const m of sheet.SourceMeasures) {
    const m0 = m.AbsoluteTimestamp.RealValue;
    const bpm = m.TempoInBPM || sheet.DefaultStartTempoInBpm || 100;
    const time = contexts.get(`${m.MeasureNumber}|${staffId}`)?.time ?? { beats: 4, beatType: 4 };

    // metrônomo: um clique por tempo, o primeiro forte
    const unit = beatUnit(time);
    const dur = m.Duration.RealValue;
    for (let k = 0; k * unit < dur - 1e-9; k++) items.push({ kind: 'beat', t: m0 + k * unit, bpm, strong: k === 0 });

    for (const container of m.VerticalSourceStaffEntryContainers) {
      const t = m0 + container.Timestamp.RealValue;
      const notes: Note[] = [];
      for (const se of container.StaffEntries) {
        if (!se || se.ParentStaff.idInMusicSheet !== staffId) continue;
        for (const ve of se.VoiceEntries) if (!ve.IsGrace) notes.push(...ve.Notes);
      }
      if (notes.length === 0) continue;

      const sounding = notes
        .filter((n) => !n.isRest())
        .map((n) => ({ n, midi: midiOfNote(n) }))
        .filter((x): x is { n: Note; midi: number } => x.midi !== null);
      const top = sounding.reduce<{ n: Note; midi: number } | null>((a, b) => (!a || b.midi > a.midi ? b : a), null);
      const markNote = top?.n ?? notes[0];
      items.push({ kind: 'mark', t, bpm, note: markNote });
      end = Math.max(end, t + markNote.Length.RealValue);
      // fermata (em nota ou pausa): segura o tempo no fim dela
      const markArts = (markNote.ParentVoiceEntry?.Articulations ?? []).map((a) => a.articulationEnum as number);
      if (markArts.includes(10) || markArts.includes(11)) {
        const len = markNote.Length.RealValue;
        items.push({ kind: 'hold', t: t + len, bpm, amount: len * 0.75 });
      }
      if (!top) continue;

      const { n, midi } = top;
      const length = n.Length.RealValue;
      const legato = slurs.size > 0; // já havia uma ligadura aberta: sem novo golpe de língua
      for (const sl of n.NoteSlurs ?? []) if (sl.StartNote === n) slurs.add(sl);
      for (const sl of n.NoteSlurs ?? []) if (sl.EndNote === n) slurs.delete(sl);
      const insideSlur = slurs.size > 0; // a ligadura continua depois desta nota: emenda na próxima
      const tie = n.NoteTie;
      const prev = open.get(midi);
      if (tie && tie.StartNote !== n && prev && Math.abs(prev.start + prev.length - t) < 1e-6) {
        // continuação de ligadura de valor: só estica a nota que já soa
        prev.length += length;
        continue;
      }

      const arts = new Set((n.ParentVoiceEntry?.Articulations ?? []).map((a) => a.articulationEnum as number));
      const fermata = arts.has(10) || arts.has(11);
      let sound = 0.92;
      if (arts.has(7) || arts.has(8)) sound = 0.35; // staccatissimo, spiccato
      else if (arts.has(6)) sound = 0.5; // staccato
      else if (arts.has(9) || insideSlur) sound = 1; // tenuto, ligadura de expressão
      const ev: SoundEvent = {
        start: t,
        length,
        sound,
        midi,
        legato,
        accent: arts.has(0) || arts.has(1) || arts.has(3) || arts.has(4),
        hold: fermata ? length * 0.75 : 0,
      };
      open.set(midi, ev);
      items.push({ kind: 'note', t, bpm, ev });
    }
  }

  items.push({ kind: 'end', t: end, bpm: items.at(-1)?.bpm ?? 100 });
  items.sort((a, b) => a.t - b.t || ORDER[a.kind] - ORDER[b.kind]);
  return { items, end };
}

// ---------------------------------------------------------------------------
// Sequenciador: tempo da partitura → segundos
// ---------------------------------------------------------------------------

export interface Scheduled {
  item: TimelineItem;
  /** Segundos desde o início da reprodução */
  time: number;
  /** Para notas: quanto tempo soa, em segundos */
  duration?: number;
  /** Clique da contagem antes de começar */
  countIn?: boolean;
}

/**
 * Anda pela linha do tempo devolvendo cada item com o horário em segundos.
 * O andamento (`factor`, 1 = como escrito) pode mudar no meio: vale a partir
 * do próximo item. Com `countIn`, começa com um compasso de cliques.
 */
export class Sequencer {
  factor = 1;
  private idx: number;
  private lastT: number;
  private lastBpm: number;
  private clock = 0;
  private readonly queue: TimelineItem[] = [];

  constructor(private readonly items: TimelineItem[], from: number, countIn: TimeSig | null) {
    this.idx = items.findIndex((it) => it.t >= from - 1e-9 && it.kind !== 'hold');
    if (this.idx < 0) this.idx = items.length;
    const first = items[this.idx];
    this.lastT = first?.t ?? from;
    this.lastBpm = first?.bpm ?? 100;
    if (countIn && first) {
      const unit = beatUnit(countIn);
      const beats = isCompound(countIn) ? countIn.beats / 3 : countIn.beats;
      for (let k = beats; k >= 1; k--) {
        this.queue.push({ kind: 'beat', t: first.t - k * unit, bpm: first.bpm, strong: k === beats });
      }
      this.lastT = first.t - beats * unit;
    }
  }

  /** Semibreves por segundo num andamento em semínimas por minuto. */
  private rate(bpm: number): number {
    return (bpm * this.factor) / 240;
  }

  next(): Scheduled | null {
    const counting = this.queue.length > 0;
    const item = this.queue.shift() ?? this.items[this.idx++];
    if (!item) return null;
    this.clock += (item.t - this.lastT) / this.rate(this.lastBpm);
    this.lastT = item.t;
    this.lastBpm = item.bpm;
    if (item.kind === 'hold') {
      this.clock += item.amount / this.rate(item.bpm);
      return { item, time: this.clock };
    }
    if (item.kind === 'note') {
      const ev = item.ev;
      const seconds = (ev.length + ev.hold) / this.rate(item.bpm);
      return { item, time: this.clock, duration: seconds * ev.sound };
    }
    return { item, time: this.clock, countIn: counting };
  }
}
