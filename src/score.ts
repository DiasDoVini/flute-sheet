import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import type { MusicSheet, Note, SourceMeasure } from 'opensheetmusicdisplay';
import {
  analyzeAccidentals,
  midiOf,
  type AccidentalOrigin,
  type AnalysisNote,
  type PlainPitch,
  type Step,
} from './notes';
import type { BarlineKind, ClefSign, Figure, FigureType, NoteMark, ScoreElement, TimeSig } from './guide';

/** Convenção do OSMD: oitava interna = oitava MusicXML - 3; MIDI = halfTone + 12 */
const OSMD_OCTAVE_OFFSET = 3;
const STEP_BY_ENUM: Record<number, Step> = { 0: 'C', 2: 'D', 4: 'E', 5: 'F', 7: 'G', 9: 'A', 11: 'B' };

export interface NoteInfo {
  note: Note;
  pitch: PlainPitch;
  midi: number;
  origin: AccidentalOrigin;
  /** Armadura (quintas) vigente nesta nota */
  fifths: number;
  measure: number;
  staffId: number;
  figure: Figure;
  time: TimeSig;
  marks: NoteMark[];
}

export interface RestInfo {
  note: Note;
  measure: number;
  staffId: number;
  figure: Figure;
  time: TimeSig;
  wholeMeasure: boolean;
  marks: NoteMark[];
}

export interface StaffOption {
  id: number;
  name: string;
}

export type CursorState =
  | { kind: 'note'; info: NoteInfo; chordSize: number }
  | { kind: 'rest'; measure: number; rest: RestInfo | null }
  | { kind: 'none' };

/** Resultado de um toque na partitura: uma nota, ou outro elemento com explicação. */
export type Hit =
  | { kind: 'note'; info: NoteInfo; rect: DOMRect; el: Element | null }
  | { kind: 'element'; element: ScoreElement; rect: DOMRect; el: Element | null; note: Note | null };

function toPlainPitch(note: Note): PlainPitch | null {
  const p = note.Pitch;
  if (!p) return null;
  const step = STEP_BY_ENUM[p.FundamentalNote as number];
  if (!step) return null;
  return { step, alter: p.AccidentalHalfTones, octave: p.Octave + OSMD_OCTAVE_OFFSET };
}

// ---------------------------------------------------------------------------
// Figuras e sinais (o NoteTypeXml do OSMD não é confiável: colcheia vem 0)
// ---------------------------------------------------------------------------

const TYPE_BY_WHOLES: [number, FigureType][] = [
  [8, 'maxima'], [4, 'long'], [2, 'breve'], [1, 'whole'], [1 / 2, 'half'], [1 / 4, 'quarter'],
  [1 / 8, 'eighth'], [1 / 16, '16th'], [1 / 32, '32nd'], [1 / 64, '64th'], [1 / 128, '128th'],
];

function figureOf(note: Note): Figure {
  // sem <type> no MusicXML (pausa de compasso inteiro), o OSMD deixa TypeLength = 0
  const typeLen = note.TypeLength?.RealValue > 0 ? note.TypeLength.RealValue : note.Length.RealValue;
  const type = TYPE_BY_WHOLES.reduce((best, cur) =>
    Math.abs(Math.log2(cur[0] / typeLen)) < Math.abs(Math.log2(best[0] / typeLen)) ? cur : best,
  )[1];
  return {
    type,
    dots: note.DotsXml ?? 0,
    tuplet: note.NoteTuplet?.TupletLabelNumber ?? null,
    length: note.Length.RealValue,
  };
}

/** ArticulationEnum do OSMD → chave em guide.json */
const ARTICULATION_ID: Record<number, string> = {
  0: 'accent', 1: 'strongaccent', 2: 'softaccent', 3: 'strongaccent', 4: 'strongaccent', 5: 'strongaccent',
  6: 'staccato', 7: 'staccatissimo', 8: 'staccatissimo', 9: 'tenuto', 10: 'fermata', 11: 'fermata',
  12: 'breathmark', 13: 'caesura', 23: 'stress', 24: 'unstress', 25: 'detachedlegato',
};
/** OrnamentEnum do OSMD → chave em guide.json */
const ORNAMENT_ID: Record<number, string> = {
  0: 'trill', 1: 'turn', 2: 'invertedturn', 3: 'turn', 4: 'invertedturn', 5: 'mordent', 6: 'invertedmordent',
};

function marksOf(note: Note): NoteMark[] {
  const ve = note.ParentVoiceEntry;
  const marks: NoteMark[] = [];
  if (ve?.IsGrace) marks.push({ kind: 'grace', slash: ve.GraceNoteSlash });
  if (note.NoteTuplet && note.NoteTuplet.Notes?.[0]?.includes(note)) marks.push({ kind: 'tuplet', n: note.NoteTuplet.TupletLabelNumber });
  for (const a of ve?.Articulations ?? []) {
    const id = ARTICULATION_ID[a.articulationEnum as number];
    if (id && !marks.some((m) => m.kind === 'articulation' && m.id === id)) marks.push({ kind: 'articulation', id });
  }
  const orn = ve?.OrnamentContainer?.GetOrnament;
  if (orn !== undefined && orn !== null) marks.push({ kind: 'ornament', id: ORNAMENT_ID[orn as number] ?? 'other' });
  const tie = note.NoteTie;
  if (tie && tie.StartNote === note) marks.push({ kind: 'tie' });
  if (note.NoteSlurs?.some((s) => s.StartNote === note)) marks.push({ kind: 'slur' });
  return marks;
}

// ---------------------------------------------------------------------------
// Contexto de cada compasso: clave, armadura, fórmula de compasso
// ---------------------------------------------------------------------------

export interface MeasureContext {
  clef: { sign: ClefSign; line: number; octave: number };
  fifths: number;
  mode: 'major' | 'minor' | null;
  time: TimeSig;
  timeSymbol: 'common' | 'cut' | null;
}

const CLEF_SIGN: Record<number, ClefSign> = { 0: 'G', 1: 'F', 2: 'C', 3: 'percussion', 4: 'TAB' };

const DEFAULT_CTX: MeasureContext = {
  clef: { sign: 'G', line: 2, octave: 0 }, fifths: 0, mode: null, time: { beats: 4, beatType: 4 }, timeSymbol: null,
};

/**
 * Clave, armadura e fórmula de compasso vigentes em cada compasso e pauta.
 * O OSMD só guarda essas instruções nos compassos em que são declaradas,
 * então a última é carregada até a próxima mudança.
 */
export function measureContexts(sheet: MusicSheet): Map<string, MeasureContext> {
  const out = new Map<string, MeasureContext>();
  const current = new Map<number, MeasureContext>();
  for (const m of sheet.SourceMeasures) {
    for (const s of sheet.Staves) {
      const id = s.idInMusicSheet;
      const ctx: MeasureContext = { ...(current.get(id) ?? DEFAULT_CTX) };
      applyInstructions(ctx, m.FirstInstructionsStaffEntries[id]?.Instructions);
      out.set(`${m.MeasureNumber}|${id}`, ctx);
      // troca de clave para o próximo compasso: o OSMD guarda no fim deste
      const next = { ...ctx };
      applyInstructions(next, m.LastInstructionsStaffEntries[id]?.Instructions);
      current.set(id, next);
    }
  }
  return out;
}

function applyInstructions(ctx: MeasureContext, instructions: unknown[] | undefined): void {
  for (const ins of instructions ?? []) {
    const i = ins as unknown as Record<string, unknown>;
    if ('ClefType' in i) {
      ctx.clef = { sign: CLEF_SIGN[i.ClefType as number] ?? 'G', line: Number(i.Line) || 2, octave: Number(i.OctaveOffset) || 0 };
    } else if ('Key' in i && 'Mode' in i) {
      ctx.fifths = Number(i.Key) || 0;
      ctx.mode = i.Mode === 0 ? 'major' : i.Mode === 1 ? 'minor' : null;
    } else if ('Rhythm' in i) {
      const r = i.Rhythm as { Numerator: number; Denominator: number };
      ctx.time = { beats: r.Numerator, beatType: r.Denominator };
      ctx.timeSymbol = i.SymbolEnum === 1 ? 'common' : i.SymbolEnum === 2 ? 'cut' : null;
    }
  }
}

export interface SheetAnalysis {
  notes: Map<Note, NoteInfo>;
  rests: Map<Note, RestInfo>;
  contexts: Map<string, MeasureContext>;
}

/**
 * Percorre a partitura inteira e descobre, para cada nota, nome, MIDI, a
 * origem do acidente, a figura e os sinais. Usa só o modelo da partitura
 * (não precisa renderizar).
 */
export function analyzeScore(sheet: MusicSheet): SheetAnalysis {
  const contexts = measureContexts(sheet);
  const ctxOf = (measure: number, staff: number) => contexts.get(`${measure}|${staff}`) ?? DEFAULT_CTX;

  const flat: { note: Note; analysis: AnalysisNote; staffId: number; measure: number }[] = [];
  const rests = new Map<Note, RestInfo>();
  let nextId = 0;

  for (const m of sheet.SourceMeasures) {
    for (const container of m.VerticalSourceStaffEntryContainers) {
      for (const se of container.StaffEntries) {
        if (!se) continue;
        const staffId = se.ParentStaff.idInMusicSheet;
        for (const ve of se.VoiceEntries) {
          for (const note of ve.Notes) {
            if (note.isRest()) {
              rests.set(note, {
                note,
                measure: m.MeasureNumber,
                staffId,
                figure: figureOf(note),
                time: ctxOf(m.MeasureNumber, staffId).time,
                // pausa de compasso inteiro: <rest measure="yes"/>, pausa sem <type>, ou semibreve
                // ocupando um compasso que não é 4/4
                wholeMeasure: !!note.IsWholeMeasureRest ||
                  (note.Length.RealValue === m.Duration.RealValue &&
                    (!(note.TypeLength?.RealValue > 0) || (figureOf(note).type === 'whole' && m.Duration.RealValue !== 1))),
                marks: marksOf(note),
              });
              continue;
            }
            const pitch = toPlainPitch(note);
            if (!pitch) continue;
            const tie = note.NoteTie;
            flat.push({
              note,
              staffId,
              measure: m.MeasureNumber,
              analysis: {
                id: nextId++,
                measure: m.MeasureNumber,
                staff: staffId,
                pitch,
                tiedFromPrevious: !!tie && tie.StartNote !== note,
              },
            });
          }
        }
      }
    }
  }

  const fifthsFor = (measure: number, staff: number) => ctxOf(measure, staff).fifths;
  const origins = analyzeAccidentals(flat.map((x) => x.analysis), fifthsFor);

  const notes = new Map<Note, NoteInfo>();
  for (const x of flat) {
    notes.set(x.note, {
      note: x.note,
      pitch: x.analysis.pitch,
      midi: midiOf(x.analysis.pitch),
      origin: origins.get(x.analysis.id)!,
      fifths: fifthsFor(x.measure, x.staffId),
      measure: x.measure,
      staffId: x.staffId,
      figure: figureOf(x.note),
      time: ctxOf(x.measure, x.staffId).time,
      marks: marksOf(x.note),
    });
  }
  return { notes, rests, contexts };
}

/** Só as notas com altura (compatível com a versão anterior). */
export function analyzeSheet(sheet: MusicSheet): Map<Note, NoteInfo> {
  return analyzeScore(sheet).notes;
}

// ---------------------------------------------------------------------------
// Mapa de cliques
// ---------------------------------------------------------------------------

interface ClickTarget {
  /** null = vale para qualquer pauta (textos soltos) */
  staffId: number | null;
  rects: () => DOMRect[];
  el: Element | null;
  note: Note | null;
  element: ScoreElement | null;
}

interface VFStave {
  getX(): number;
  getWidth(): number;
  getNoteStartX(): number;
  getYForLine(line: number): number;
}

const BARLINE_BY_END: Record<number, BarlineKind> = { 1: 'double', 2: 'final', 4: 'repeat-end', 5: 'repeat-both' };

export class ScoreView {
  readonly osmd: OpenSheetMusicDisplay;
  private infos = new Map<Note, NoteInfo>();
  private rests = new Map<Note, RestInfo>();
  private contexts = new Map<string, MeasureContext>();
  private staffId = 0;
  private targets: ClickTarget[] = [];
  private selectedEl: Element | null = null;
  private loaded = false;
  private readonly cursorEnabled: boolean;

  constructor(private readonly container: HTMLElement, options: { cursor?: boolean; title?: boolean } = {}) {
    const cursor = options.cursor ?? true;
    this.cursorEnabled = cursor;
    this.osmd = new OpenSheetMusicDisplay(container, {
      autoResize: false,
      backend: 'svg',
      drawTitle: options.title ?? true,
      drawComposer: options.title ?? true,
      drawPartNames: false,
      drawMeasureNumbers: options.title ?? true,
      followCursor: cursor,
      disableCursor: !cursor,
      cursorsOptions: [{ type: 0, color: '#e8590c', alpha: 0.45, follow: true }],
    });
  }

  get isLoaded(): boolean {
    return this.loaded;
  }

  get title(): string {
    return this.osmd.Sheet?.TitleString ?? '';
  }

  /** `content`: texto MusicXML, ou o conteúdo binário de um .mxl como string. */
  async load(content: string): Promise<void> {
    this.loaded = false;
    await this.osmd.load(content);
    const a = analyzeScore(this.osmd.Sheet);
    this.infos = a.notes;
    this.rests = a.rests;
    this.contexts = a.contexts;
    this.staffId = this.staffOptions()[0]?.id ?? 0;
    this.loaded = true;
  }

  staffOptions(): StaffOption[] {
    const used = new Set<number>();
    for (const info of this.infos.values()) used.add(info.staffId);
    return this.osmd.Sheet.Staves.filter((s) => used.has(s.idInMusicSheet)).map((s, i) => ({
      id: s.idInMusicSheet,
      name: `${s.ParentInstrument?.Name || 'Instrumento'} (pauta ${i + 1})`,
    }));
  }

  get selectedStaff(): number {
    return this.staffId;
  }

  setStaff(id: number): void {
    this.staffId = id;
  }

  setZoom(z: number): void {
    this.osmd.Zoom = z;
  }

  /** Desenha a partitura (e refaz o mapa de cliques). */
  render(): void {
    if (!this.loaded) return;
    this.fitTitle();
    this.osmd.render();
    if (this.cursorEnabled) this.osmd.cursor.show();
    this.buildTargets();
  }

  /** O OSMD não quebra o título em linhas: no celular, diminui a fonte para caber. */
  private fitTitle(): void {
    const rules = this.osmd.EngravingRules;
    const title = this.title;
    const units = this.container.clientWidth / (10 * (this.osmd.Zoom || 1));
    // largura média de um caractere ≈ 0,5 × altura da fonte
    const fit = title ? (units * 0.9) / (title.length * 0.5) : 4;
    rules.SheetTitleHeight = Math.max(1.6, Math.min(4, fit));
  }

  // ----- cursor ------------------------------------------------------------

  private entriesAtCursor(): Note[] {
    return this.osmd.cursor.NotesUnderCursor().filter((n) => n.ParentStaff?.idInMusicSheet === this.staffId);
  }

  current(): CursorState {
    if (!this.loaded) return { kind: 'none' };
    const here = this.entriesAtCursor();
    const sounding = here
      .filter((n) => !n.isRest())
      .map((n) => this.infos.get(n))
      .filter((i): i is NoteInfo => !!i);
    if (sounding.length > 0) {
      const top = sounding.reduce((a, b) => (b.midi > a.midi ? b : a));
      return { kind: 'note', info: top, chordSize: sounding.length };
    }
    if (here.length > 0) {
      return { kind: 'rest', measure: here[0].SourceMeasure.MeasureNumber, rest: this.rests.get(here[0]) ?? null };
    }
    return { kind: 'none' };
  }

  /** Vai para o início e para na primeira posição que tem algo na pauta escolhida. */
  start(): void {
    const c = this.osmd.cursor;
    c.reset();
    c.show();
    if (this.entriesAtCursor().length === 0) this.step(1);
  }

  /** Move o cursor uma posição que tenha nota/pausa na pauta escolhida. Devolve false se não andou. */
  step(dir: 1 | -1): boolean {
    const c = this.osmd.cursor;
    for (let guard = 0; guard < 100000; guard++) {
      if (dir === 1) {
        if (c.Iterator.EndReached) return false;
        c.next();
        if (c.Iterator.EndReached) {
          // passou da última posição: volta para ela
          c.previous();
          return false;
        }
      } else {
        if (c.Iterator.FrontReached) return false;
        c.previous();
        if (c.Iterator.FrontReached) {
          // passou da primeira posição: volta para ela
          c.next();
          return false;
        }
      }
      if (this.entriesAtCursor().length > 0) return true;
    }
    return false;
  }

  /** Leva o cursor até uma nota (ou pausa) específica. */
  seekTo(target: Note): boolean {
    const c = this.osmd.cursor;
    c.reset();
    let guard = 0;
    while (guard++ < 100000) {
      if (c.NotesUnderCursor().includes(target)) return true;
      if (c.Iterator.EndReached) break;
      c.next();
    }
    c.reset();
    return false;
  }

  /**
   * Anda para a frente até a nota (durante a reprodução, a próxima nota está
   * a poucos passos). Se não achar logo, procura desde o começo.
   */
  advanceTo(target: Note): boolean {
    const c = this.osmd.cursor;
    for (let i = 0; i < 64; i++) {
      if (c.NotesUnderCursor().includes(target)) return true;
      if (c.Iterator.EndReached) break;
      c.next();
    }
    return this.seekTo(target);
  }

  /** Posição do cursor na partitura, em semibreves desde o começo (ordem escrita). */
  cursorTime(): number {
    return this.osmd.cursor?.Iterator?.CurrentSourceTimestamp?.RealValue ?? 0;
  }

  get sheet(): MusicSheet {
    return this.osmd.Sheet;
  }

  infoOf(note: Note): NoteInfo | undefined {
    return this.infos.get(note);
  }

  private ctx(measure: number, staff: number): MeasureContext {
    return this.contexts.get(`${measure}|${staff}`) ?? DEFAULT_CTX;
  }

  // ----- cliques -----------------------------------------------------------

  private buildTargets(): void {
    this.targets = [];
    this.selectedEl = null;
    this.buildNoteTargets();
    const svg = this.container.querySelector('svg');
    if (svg) {
      this.buildSvgGroupTargets(svg);
      this.buildBarlineTargets(svg);
    }
  }

  private buildNoteTargets(): void {
    const measures = this.osmd.GraphicSheet?.MeasureList ?? [];
    for (const row of measures) {
      for (const gm of row) {
        if (!gm) continue;
        for (const se of gm.staffEntries) {
          for (const gve of se.graphicalVoiceEntries) {
            for (const gn of gve.notes) {
              const note = gn.sourceNote;
              if (!note) continue;
              const info = this.infos.get(note);
              const rest = this.rests.get(note);
              if (!info && !rest) continue;
              // métodos do backend SVG (VexFlow); podem não existir em outros backends
              const g = gn as unknown as {
                getSVGGElement?: () => Element | undefined;
                getNoteheadSVGs?: () => Element[];
              };
              const el = g.getSVGGElement?.() ?? null;
              const heads = info ? (g.getNoteheadSVGs?.() ?? []) : [];
              this.targets.push({
                staffId: info?.staffId ?? rest!.staffId,
                note,
                el,
                element: rest
                  ? { kind: 'rest', figure: rest.figure, time: rest.time, wholeMeasure: rest.wholeMeasure, measure: rest.measure, marks: rest.marks }
                  : null,
                rects: () => {
                  const rs = heads.filter(Boolean).map((h) => h.getBoundingClientRect());
                  if (rs.length > 0) return rs;
                  return el ? [el.getBoundingClientRect()] : [];
                },
              });
            }
          }
        }
      }
    }
  }

  /** Pauta de um grupo `.staffline` (o OSMD monta o id com instrumento e pauta). */
  private staffOfLine(line: Element | null): number | null {
    if (!line) return null;
    for (const s of this.osmd.Sheet.Staves) {
      const inst = s.ParentInstrument;
      if (line.id === `${inst?.Name}${inst?.Id}-${s.Id}`) return s.idInMusicSheet;
    }
    return null;
  }

  private buildSvgGroupTargets(svg: SVGSVGElement): void {
    const sheet = this.osmd.Sheet;
    const box = (el: Element) => () => [el.getBoundingClientRect()];
    const push = (el: Element, staffId: number | null, element: ScoreElement) =>
      this.targets.push({ staffId, el, note: null, element, rects: box(el) });

    // clave, armadura, fórmula de compasso e andamento ficam dentro do grupo do compasso
    for (const line of svg.querySelectorAll('.staffline')) {
      const staffId = this.staffOfLine(line);
      if (staffId === null) continue;
      let lastNumber = 0;
      for (const mg of line.querySelectorAll('.vf-measure')) {
        let number = Number(mg.id);
        // compasso de aviso no fim da linha (o OSMD usa número negativo): vale para o próximo
        const courtesy = !Number.isFinite(number) || number < 0;
        if (courtesy) number = lastNumber + 1;
        else lastNumber = number;
        const ctx = this.ctx(number, staffId);
        const prev = this.contexts.get(`${number - 1}|${staffId}`);

        // clave na metade direita do compasso = troca de clave que vale a partir do próximo
        const mr = mg.getBoundingClientRect();
        for (const el of mg.querySelectorAll(':scope > .vf-clef')) {
          const r = el.getBoundingClientRect();
          const atEnd = !courtesy && r.left + r.width / 2 > mr.left + mr.width / 2;
          push(el, staffId, { kind: 'clef', ...(atEnd ? this.ctx(number + 1, staffId) : ctx).clef });
        }
        for (const el of mg.querySelectorAll(':scope > .vf-keysignature')) {
          push(el, staffId, {
            kind: 'key', fifths: ctx.fifths, mode: ctx.mode, courtesy,
            previous: prev && prev.fifths !== ctx.fifths ? prev.fifths : null,
          });
        }
        for (const el of mg.querySelectorAll(':scope > .vf-timesignature')) {
          push(el, staffId, { kind: 'time', time: ctx.time, symbol: ctx.timeSymbol });
        }
        for (const el of mg.querySelectorAll(':scope > .vf-stavetempo')) {
          const sm = sheet.SourceMeasures.find((m) => m.MeasureNumber === number);
          push(el, staffId, { kind: 'tempo', ...tempoOf(sm) });
        }
      }
    }

    const staffOf = (el: Element) => this.staffOfLine(el.closest('.staffline'));
    for (const el of svg.querySelectorAll('.vf-stavetie')) push(el, staffOf(el), { kind: 'tie' });
    for (const el of svg.querySelectorAll('.vf-curve')) push(el, staffOf(el), { kind: 'slur' });

    // textos soltos: número de compasso, dinâmicas, termos, cifras (título e letra ficam de fora)
    const skip = new Set(
      [sheet.TitleString, sheet.SubtitleString, sheet.ComposerString, sheet.LyricistString, sheet.CopyrightString]
        .filter(Boolean)
        .map((s) => s.trim()),
    );
    for (const el of svg.querySelectorAll('.vf-text')) {
      if (el.closest('.lyrics, .vf-stavetempo')) continue;
      const text = (el.textContent ?? '').trim();
      if (!text) continue;
      if (el.classList.contains('measure-number')) {
        push(el, null, { kind: 'measureNumber', number: Number(text) });
        continue;
      }
      if (skip.has(text)) continue;
      push(el, null, { kind: 'text', text });
    }
  }

  /** Barras de repetição, barra final e casas: o VexFlow não agrupa, então a área vem da pauta. */
  private buildBarlineTargets(svg: SVGSVGElement): void {
    const toScreen = (x: number, y: number, w: number, h: number): DOMRect => {
      const m = svg.getScreenCTM();
      if (!m) return new DOMRect();
      const a = new DOMPoint(x, y).matrixTransform(m);
      const b = new DOMPoint(x + w, y + h).matrixTransform(m);
      return new DOMRect(a.x, a.y, b.x - a.x, b.y - a.y);
    };
    for (const row of this.osmd.GraphicSheet?.MeasureList ?? []) {
      for (const gm of row) {
        if (!gm || gm.MeasureNumber < 0) continue;
        const sm = gm.parentSourceMeasure;
        const stave = (gm as unknown as { getVFStave?: () => VFStave }).getVFStave?.();
        if (!sm || !stave) continue;
        const staffId = gm.ParentStaff.idInMusicSheet;
        const top = stave.getYForLine(0);
        const height = stave.getYForLine(4) - top;
        const right = stave.getX() + stave.getWidth();
        const add = (barline: BarlineKind, rect: () => DOMRect) =>
          this.targets.push({ staffId, el: null, note: null, element: { kind: 'barline', barline }, rects: () => [rect()] });

        const end = BARLINE_BY_END[sm.endingBarStyleEnum as number];
        if (end) add(end, () => toScreen(right - 10, top, 12, height));
        if (sm.beginsWithLineRepetition()) add('repeat-start', () => toScreen(stave.getNoteStartX() - 14, top, 12, height));
        if (sm.beginsRepetitionEnding()) add('ending', () => toScreen(stave.getX(), top - 34, Math.min(80, stave.getWidth()), 26));
      }
    }
  }

  /**
   * Acha o que está mais perto de um toque/clique. `maxDist` em pixels: o
   * alvo é bem maior que a cabeça da nota para facilitar o toque no celular.
   * Só considera a pauta escolhida (textos soltos valem para todas).
   * Notas têm preferência quando a distância é parecida.
   */
  hitTest(clientX: number, clientY: number, maxDist: number): Hit | null {
    let best: { t: ClickTarget; score: number; rect: DOMRect } | null = null;
    for (const t of this.targets) {
      if (t.staffId !== null && t.staffId !== this.staffId) continue;
      const isNote = !t.element;
      for (const r of t.rects()) {
        if (r.width === 0 && r.height === 0) continue;
        const dx = Math.max(r.left - clientX, 0, clientX - r.right);
        const dy = Math.max(r.top - clientY, 0, clientY - r.bottom);
        const d = Math.hypot(dx, dy);
        if (d > maxDist) continue;
        // quando dois alvos cobrem o ponto (número do compasso em cima da clave), ganha o menor
        const score = d + (isNote ? 0 : 6) + Math.min(r.width * r.height, 1e5) * 1e-5;
        if (!best || score < best.score) best = { t, score, rect: r };
      }
    }
    if (!best) return null;
    const { t, rect } = best;
    if (t.element) return { kind: 'element', element: t.element, rect, el: t.el, note: t.note };
    return { kind: 'note', info: this.infos.get(t.note!)!, rect, el: t.el };
  }

  /** Áreas dos elementos explicáveis (não notas) da pauta escolhida, para o modo estudo. */
  studyRects(): DOMRect[] {
    const out: DOMRect[] = [];
    for (const t of this.targets) {
      if (!t.element) continue;
      if (t.staffId !== null && t.staffId !== this.staffId) continue;
      for (const r of t.rects()) if (r.width > 0 || r.height > 0) out.push(r);
    }
    return out;
  }

  /** Quantos alvos de cada tipo existem (usado nos testes de navegador). */
  targetSummary(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const t of this.targets) {
      const k = t.element ? t.element.kind : 'note';
      out[k] = (out[k] ?? 0) + 1;
    }
    return out;
  }

  markSelected(el: Element | null): void {
    this.selectedEl?.classList.remove('note-selected');
    this.selectedEl = el;
    el?.classList.add('note-selected');
  }
}

function tempoOf(sm: SourceMeasure | undefined): { bpm: number; beatUnit: FigureType; dotted: boolean; label: string } {
  const exprs = sm?.TempoExpressions ?? [];
  for (const e of exprs) {
    const t = e.InstantaneousTempo;
    if (t && (t.TempoInBpm > 0 || t.beatUnit)) {
      const unit = (t.beatUnit ?? 'quarter') as FigureType;
      return { bpm: t.TempoInBpm || sm!.TempoInBPM, beatUnit: unit, dotted: !!t.dotted, label: t.Label ?? '' };
    }
  }
  return { bpm: sm?.TempoInBPM ?? 0, beatUnit: 'quarter', dotted: false, label: '' };
}
