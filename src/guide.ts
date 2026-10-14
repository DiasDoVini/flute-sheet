/**
 * Guia de partitura: explica em português cada elemento que aparece na
 * partitura (clave, armadura, fórmula de compasso, figuras, pausas, sinais).
 * Código puro (sem DOM, sem OSMD). Os textos ficam em guide.json.
 */
import guide from './guide.json';
import { describeKey, keyAlter, stepPt, type Step } from './notes';

export type FigureType =
  | 'maxima' | 'long' | 'breve' | 'whole' | 'half' | 'quarter'
  | 'eighth' | '16th' | '32nd' | '64th' | '128th';

export interface Figure {
  type: FigureType;
  dots: number;
  /** Número da quiáltera (3 = tercina), se a nota estiver numa */
  tuplet: number | null;
  /** Duração real em semibreves (já com pontos e quiálteras). Se faltar, é calculada. */
  length?: number;
}

export interface TimeSig {
  beats: number;
  beatType: number;
}

/** Um cartão de explicação. `more` é o "saiba mais" opcional. */
export interface GuideCard {
  title: string;
  symbol?: string;
  text: string;
  more?: string;
}

export type ClefSign = 'G' | 'F' | 'C' | 'percussion' | 'TAB';
export type BarlineKind = 'repeat-start' | 'repeat-end' | 'repeat-both' | 'final' | 'double' | 'ending';

export type ScoreElement =
  | { kind: 'clef'; sign: ClefSign; line: number; octave: number }
  | { kind: 'key'; fifths: number; mode: 'major' | 'minor' | null; courtesy: boolean; previous: number | null }
  | { kind: 'time'; time: TimeSig; symbol: 'common' | 'cut' | null }
  | { kind: 'rest'; figure: Figure; time: TimeSig; wholeMeasure: boolean; measure: number; marks: NoteMark[] }
  | { kind: 'tie' }
  | { kind: 'slur' }
  | { kind: 'tempo'; bpm: number; beatUnit: FigureType; dotted: boolean; label: string }
  | { kind: 'text'; text: string }
  | { kind: 'measureNumber'; number: number }
  | { kind: 'barline'; barline: BarlineKind };

/** Sinais presos a uma nota (ou pausa). */
export type NoteMark =
  | { kind: 'articulation'; id: string }
  | { kind: 'ornament'; id: string }
  | { kind: 'grace'; slash: boolean }
  | { kind: 'tuplet'; n: number }
  | { kind: 'tie' }
  | { kind: 'slur' };

type Entry = { title: string; text: string; more?: string; symbol?: string };
const pick = <T>(table: Record<string, T>, id: string, fallback = 'other'): T => table[id] ?? table[fallback];

// ---------------------------------------------------------------------------
// Figuras e durações
// ---------------------------------------------------------------------------

const FIGURE_WHOLES: Record<FigureType, number> = {
  maxima: 8, long: 4, breve: 2, whole: 1, half: 1 / 2, quarter: 1 / 4,
  eighth: 1 / 8, '16th': 1 / 16, '32nd': 1 / 32, '64th': 1 / 64, '128th': 1 / 128,
};

/** Figura que vale 1/n de semibreve: 1 semibreve, 2 mínima, 4 semínima, 8 colcheia… */
const FIGURE_BY_DENOMINATOR: Record<number, FigureType> = {
  1: 'whole', 2: 'half', 4: 'quarter', 8: 'eighth', 16: '16th', 32: '32nd', 64: '64th',
};

const FIGURE_SYMBOL: Partial<Record<FigureType, string>> = { half: '𝅗𝅥', quarter: '♩', eighth: '♪' };

/** Duração em semibreves, com pontos (sem quiáltera). */
export function figureWholes(type: FigureType, dots = 0): number {
  const base = FIGURE_WHOLES[type];
  return base * (2 - 1 / 2 ** dots);
}

/** "colcheia", "semínima pontuada", "mínima com dois pontos" */
export function figureName(f: Pick<Figure, 'type' | 'dots'>, rest = false): string {
  const names = guide.figures[f.type];
  const base = rest ? names.rest : names.name;
  if (f.dots === 1) return `${base} pontuada`;
  if (f.dots === 2) return `${base} com dois pontos`;
  if (f.dots > 2) return `${base} com ${f.dots} pontos`;
  return base;
}

/** Compasso composto: o tempo se divide em três (6/8, 9/8, 12/8, 6/4…). */
export function isCompound(t: TimeSig): boolean {
  return t.beats > 3 && t.beats % 3 === 0 && t.beatType >= 4;
}

const FRACTIONS: [number, string][] = [
  [1 / 8, '⅛'], [1 / 6, '⅙'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'],
  [1 / 2, '½'], [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [5 / 6, '⅚'], [7 / 8, '⅞'],
];
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6;

/**
 * Quantidade em português: (1.5, 'tempo', 'tempos', true) → "1 tempo e meio".
 * `masc` escolhe "meio"/"meia".
 */
export function amount(value: number, one: string, many: string, masc = true): string {
  const whole = Math.floor(value + 1e-9);
  const frac = value - whole;
  const half = masc ? 'meio' : 'meia';
  if (near(frac, 0)) return `${whole} ${whole === 1 ? one : many}`;
  if (near(frac, 0.5)) return whole === 0 ? `${half} ${one}` : `${whole} ${whole === 1 ? one : many} e ${half}`;
  const sym = FRACTIONS.find(([v]) => near(v, frac))?.[1];
  if (sym) return whole === 0 ? `${sym} de ${one}` : `${whole} e ${sym} ${many}`;
  return `${value.toFixed(2).replace('.', ',')} ${many}`;
}

function timeLabel(t: TimeSig): string {
  return `${t.beats}/${t.beatType}`;
}

/** "vale ½ tempo em 2/4" / "vale 3 colcheias (1 tempo) em 6/8" */
export function describeDuration(f: Figure, t: TimeSig): string {
  const wholes = f.length ?? figureWholes(f.type, f.dots);
  const units = wholes * t.beatType;
  if (isCompound(t)) {
    const unit = guide.figures[FIGURE_BY_DENOMINATOR[t.beatType] ?? 'eighth'].name;
    const units3 = units / 3;
    const beats = near(units3, Math.round(units3)) && units3 >= 1 ? ` (${amount(units3, 'tempo', 'tempos')})` : '';
    return `vale ${amount(units, unit, unit + 's', false)}${beats} em ${timeLabel(t)}`;
  }
  return `vale ${amount(units, 'tempo', 'tempos')} em ${timeLabel(t)}`;
}

/** Linha de figura para o cartão da nota: "Colcheia: vale ½ tempo em 2/4." */
export function figureLine(f: Figure, t: TimeSig, rest = false): string {
  const name = figureName(f, rest);
  return `${name[0].toUpperCase()}${name.slice(1)}: ${describeDuration(f, t)}.`;
}

// ---------------------------------------------------------------------------
// Armadura e tonalidade
// ---------------------------------------------------------------------------

const MAJOR = ['Dó♭', 'Sol♭', 'Ré♭', 'Lá♭', 'Mi♭', 'Si♭', 'Fá', 'Dó', 'Sol', 'Ré', 'Lá', 'Mi', 'Si', 'Fá♯', 'Dó♯'];
const MINOR = ['Lá♭', 'Mi♭', 'Si♭', 'Fá', 'Dó', 'Sol', 'Ré', 'Lá', 'Mi', 'Si', 'Fá♯', 'Dó♯', 'Sol♯', 'Ré♯', 'Lá♯'];

/** Tonalidades maior e menor (relativa) de uma armadura. */
export function keyNames(fifths: number): { major: string; minor: string } {
  const i = Math.max(-7, Math.min(7, fifths)) + 7;
  return { major: `${MAJOR[i]} maior`, minor: `${MINOR[i]} menor` };
}

const STEPS: Step[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];

function alteredNotes(fifths: number): string {
  const order = fifths > 0 ? STEPS : [...STEPS].reverse();
  const sym = fifths > 0 ? '♯' : '♭';
  return order
    .filter((s) => keyAlter(fifths, s) !== 0)
    .map((s) => `${stepPt(s)} → ${stepPt(s)}${sym}`)
    .join(', ');
}

function explainKey(el: Extract<ScoreElement, { kind: 'key' }>): GuideCard {
  const k = guide.key;
  const names = keyNames(el.fifths);
  const tonality =
    el.mode === 'major' ? `Tonalidade: ${names.major} (relativa: ${names.minor}).` :
    el.mode === 'minor' ? `Tonalidade: ${names.minor} (relativa: ${names.major}).` :
    `Tonalidade: ${names.major} ou ${names.minor} (a armadura sozinha não diz qual; a primeira e a última nota costumam dar a pista).`;
  const parts: string[] = [];
  if (el.courtesy) parts.push(k.courtesy);
  if (el.fifths === 0) {
    if (el.previous) parts.push(k.cancel);
    parts.push(k.none);
  } else {
    parts.push(`Valem em qualquer oitava: ${alteredNotes(el.fifths)}.`);
  }
  parts.push(tonality);
  const what = describeKey(el.fifths);
  return { title: `${k.title}`, text: `${what[0].toUpperCase()}${what.slice(1)}. ${parts.join(' ')}`, more: k.more };
}

// ---------------------------------------------------------------------------
// Fórmula de compasso
// ---------------------------------------------------------------------------

const METER = ['', '', 'binário', 'ternário', 'quaternário'];

function explainTime(el: Extract<ScoreElement, { kind: 'time' }>): GuideCard {
  const g = guide.time;
  const t = el.time;
  const unitType = FIGURE_BY_DENOMINATOR[t.beatType];
  const unit = unitType ? guide.figures[unitType].name : `1/${t.beatType} de semibreve`;
  let text: string;
  if (isCompound(t)) {
    const beats = t.beats / 3;
    const beatFig = FIGURE_BY_DENOMINATOR[t.beatType / 2];
    const beatName = beatFig ? `${guide.figures[beatFig].name} pontuada` : 'figura pontuada';
    const meter = METER[beats] ? `Compasso ${METER[beats]} composto: ` : 'Compasso composto: ';
    text = `${meter}${t.beats} ${unit}s por compasso, agrupadas em ${beats} tempos de 3. Cada tempo vale uma ${beatName}.`;
  } else {
    const meter = METER[t.beats] ? `Compasso ${METER[t.beats]}: ` : '';
    text = `${meter}${amount(t.beats, 'tempo', 'tempos')} por compasso; cada tempo vale uma ${unit}.`;
  }
  if (el.symbol === 'common') text = `${g.common} ${text}`;
  if (el.symbol === 'cut') text = `${g.cut} ${text}`;
  const title = el.symbol === 'common' ? `${g.title} C` : el.symbol === 'cut' ? `${g.title} ¢` : `${g.title} ${timeLabel(t)}`;
  return { title, text, more: g.more };
}

// ---------------------------------------------------------------------------
// Sinais presos às notas
// ---------------------------------------------------------------------------

export function explainMarks(marks: NoteMark[]): GuideCard[] {
  const cards: GuideCard[] = [];
  for (const m of marks) {
    switch (m.kind) {
      case 'articulation':
        cards.push(pick<Entry>(guide.articulations, m.id));
        break;
      case 'ornament':
        cards.push(pick<Entry>(guide.ornaments, m.id));
        break;
      case 'grace':
        cards.push(m.slash ? guide.grace.acciaccatura : guide.grace.appoggiatura);
        break;
      case 'tuplet':
        cards.push(pick<Entry>(guide.tuplet, String(m.n)));
        break;
      case 'tie':
        cards.push({ title: guide.tie.title, text: guide.tie.text });
        break;
      case 'slur':
        cards.push({ title: guide.slur.title, text: guide.slur.text });
        break;
    }
  }
  return cards;
}

// ---------------------------------------------------------------------------
// Textos escritos na partitura: dinâmicas, termos italianos, cifras
// ---------------------------------------------------------------------------

const normalize = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[.,;:!?()[\]"'’]/g, ' ').replace(/\s+/g, ' ').trim();

const WORDS = [...guide.words]
  .flatMap((w) => w.match.map((m) => ({ pattern: normalize(m), card: { title: w.title, text: w.text } as GuideCard })))
  .sort((a, b) => b.pattern.length - a.pattern.length);

const DYNAMICS = guide.dynamics as unknown as Record<string, Entry | string>;

const CHORD_RE = /^([A-G])([#♯b♭]?)((?:maj|min|dim|aug|sus|add|m|M|°|ø|\+|-|\d|\(|\)|#|♯|b|♭|\/[A-G][#♯b♭]?)*)$/;

/** Explica uma cifra (C, Am, G7, F#m7, Bb/D…). Devolve null se não parecer cifra. */
export function explainChord(text: string): GuideCard | null {
  const m = CHORD_RE.exec(text.trim());
  if (!m) return null;
  const [, root, acc, rest] = m;
  const accPt = acc === '#' || acc === '♯' ? '♯' : acc === 'b' || acc === '♭' ? '♭' : '';
  const body = rest.replace(/\/.*/, '');
  const bass = /\/([A-G])([#♯b♭]?)/.exec(rest);
  let quality = 'maior';
  if (/^(dim|°)/.test(body)) quality = 'diminuto';
  else if (/^ø/.test(body) || /^m7\(?b5/.test(body)) quality = 'meio-diminuto';
  else if (/^(aug|\+)/.test(body)) quality = 'aumentado';
  else if (/^(min|m(?!aj)|-)/.test(body)) quality = 'menor';
  else if (/^sus/.test(body)) quality = 'suspenso';
  const seventh = /(maj7|7M|M7)/.test(body) ? ' com sétima maior' : /7/.test(body) && quality !== 'meio-diminuto' ? ' com sétima' : '';
  const bassPt = bass ? `, com ${stepPt(bass[1] as Step)}${bass[2] ? (bass[2] === 'b' || bass[2] === '♭' ? '♭' : '♯') : ''} no baixo` : '';
  return {
    title: `${guide.chord.title}: ${text.trim()}`,
    text: `${stepPt(root as Step)}${accPt} ${quality}${seventh}${bassPt}. ${guide.chord.text}`,
    more: guide.chord.more,
  };
}

/**
 * Explica um texto escrito na partitura. Junta dinâmicas ("mf", "p subito")
 * e termos ("poco rit.", "D.S. al Coda"). Se nada for reconhecido, devolve um
 * cartão genérico.
 */
export function explainText(text: string): GuideCard[] {
  const chord = /^[A-G]/.test(text.trim()) ? explainChord(text) : null;
  if (chord) return [chord];

  const found: { at: number; card: GuideCard }[] = [];
  let rest = ` ${normalize(text)} `;
  for (const w of WORDS) {
    const needle = ` ${w.pattern} `;
    const at = rest.indexOf(needle);
    if (at < 0) continue;
    found.push({ at, card: w.card });
    rest = rest.slice(0, at) + ' ' + '\u0000'.repeat(needle.length - 2) + ' ' + rest.slice(at + needle.length);
  }
  // dinâmicas: tokens em minúsculas como estão escritos (mf, p, sfz)
  const original = ` ${text.replace(/[.,;:!?()]/g, ' ')} `;
  for (const tok of new Set(original.split(/\s+/).filter(Boolean))) {
    const d = DYNAMICS[tok];
    if (d && typeof d !== 'string') {
      found.push({ at: original.indexOf(` ${tok} `), card: { title: `${tok} (${d.title})`, text: d.text, more: guide.dynamics.more } });
    }
  }
  if (found.length === 0) return [{ ...guide.unknownText, text: `“${text.trim()}”. ${guide.unknownText.text}` }];
  return found.sort((a, b) => a.at - b.at).map((f) => f.card);
}

// ---------------------------------------------------------------------------
// Elementos clicáveis
// ---------------------------------------------------------------------------

function explainClef(el: Extract<ScoreElement, { kind: 'clef' }>): GuideCard {
  const c = guide.clefs as unknown as Record<string, Entry | string>;
  const id = el.sign === 'percussion' || el.sign === 'TAB' ? el.sign : `${el.sign}${el.line}`;
  const entry = (c[id] ?? c.other) as Entry;
  const octave = el.octave < 0 ? guide.clefs.octaveDown : el.octave > 0 ? guide.clefs.octaveUp : '';
  return { ...entry, text: entry.text + octave };
}

function explainRest(el: Extract<ScoreElement, { kind: 'rest' }>): GuideCard[] {
  const r = guide.rest;
  const main: GuideCard = el.wholeMeasure
    ? { title: 'Pausa de compasso inteiro', text: r.wholeMeasure, more: r.more }
    : {
        title: figureName(el.figure, true).replace(/^./, (c) => c.toUpperCase()),
        text: `${r.text} A ${figureName(el.figure, true)} ${describeDuration(el.figure, el.time)}.${el.figure.dots ? ' ' + (el.figure.dots === 1 ? guide.dot : guide.doubleDot) : ''}`,
        more: r.more,
      };
  return [main, ...explainMarks(el.marks)];
}

function explainTempo(el: Extract<ScoreElement, { kind: 'tempo' }>): GuideCard[] {
  const fig = figureName({ type: el.beatUnit, dots: el.dotted ? 1 : 0 });
  const symbol = (FIGURE_SYMBOL[el.beatUnit] ?? '') + (el.dotted ? '.' : '');
  const cards: GuideCard[] = [];
  if (el.bpm > 0) {
    cards.push({
      title: `${guide.tempo.title}: ${symbol || fig} = ${Math.round(el.bpm)}`,
      text: `${Math.round(el.bpm)} batidas por minuto, cada batida uma ${fig}. Ajuste o metrônomo em ${Math.round(el.bpm)}.`,
      more: guide.tempo.more,
    });
  }
  if (el.label.trim()) {
    const words = explainText(el.label).filter((c) => c.title !== guide.unknownText.title);
    cards.push(...words);
  }
  if (cards.length === 0) cards.push({ title: guide.tempo.title, text: 'Indicação de andamento.', more: guide.tempo.more });
  return cards;
}

/** Explica um elemento da partitura. O primeiro cartão é o principal. */
export function explainElement(el: ScoreElement): GuideCard[] {
  switch (el.kind) {
    case 'clef': return [explainClef(el)];
    case 'key': return [explainKey(el)];
    case 'time': return [explainTime(el)];
    case 'rest': return explainRest(el);
    case 'tie': return [guide.tie];
    case 'slur': return [guide.slur];
    case 'tempo': return explainTempo(el);
    case 'text': return explainText(el.text);
    case 'measureNumber':
      return [{ title: `${guide.measureNumber.title}: ${el.number}`, text: guide.measureNumber.text }];
    case 'barline': return [guide.barlines[el.barline]];
  }
}
