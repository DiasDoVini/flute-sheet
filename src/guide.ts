/**
 * Guia de partitura: explica (em inglês ou português) cada elemento que aparece na
 * partitura (clave, armadura, fórmula de compasso, figuras, pausas, sinais).
 * Código puro (sem DOM, sem OSMD). Os textos ficam em guide.en.json e guide.pt-BR.json.
 */
import guideEn from './guide.en.json';
import guidePt from './guide.pt-BR.json';
import { getLang, pick, t as tr } from './i18n';
import { describeKey, keyAlter, stepLabel, type Step } from './notes';

type GuideData = typeof guidePt;
const guideData: Record<'en' | 'pt-BR', GuideData> = { en: guideEn as unknown as GuideData, 'pt-BR': guidePt };
/** Textos do guia no idioma atual (JSON por idioma). */
export const guideTexts = (): GuideData => pick(guideData);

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
const lookup = <T>(table: Record<string, T>, id: string, fallback = 'other'): T => table[id] ?? table[fallback];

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
  const names = guideTexts().figures[f.type];
  const base = rest ? names.rest : names.name;
  if (f.dots === 1) return tr('figure.dotted1', { base });
  if (f.dots === 2) return tr('figure.dotted2', { base });
  if (f.dots > 2) return tr('figure.dottedN', { base, n: f.dots });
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
 * Quantidade por extenso: em português (1.5, 'tempo', 'tempos', true) → "1 tempo e meio"
 * (`masc` escolhe "meio"/"meia"); em inglês (1.5, 'beat', 'beats') → "1½ beats".
 */
export function amount(value: number, one: string, many: string, masc = true): string {
  const whole = Math.floor(value + 1e-9);
  const frac = value - whole;
  if (getLang() === 'en') {
    // inglês: "1 beat", "½ beat", "1½ beats", "⅓ beat"
    if (near(frac, 0)) return `${whole} ${whole === 1 ? one : many}`;
    const sym = near(frac, 0.5) ? '½' : FRACTIONS.find(([v]) => near(v, frac))?.[1];
    if (sym) return whole === 0 ? `${sym} ${one}` : `${whole}${sym} ${many}`;
    return `${value.toFixed(2)} ${many}`;
  }
  const half = masc ? 'meio' : 'meia';
  if (near(frac, 0)) return `${whole} ${whole === 1 ? one : many}`;
  if (near(frac, 0.5)) return whole === 0 ? `${half} ${one}` : `${whole} ${whole === 1 ? one : many} e ${half}`;
  const sym = FRACTIONS.find(([v]) => near(v, frac))?.[1];
  if (sym) return whole === 0 ? `${sym} de ${one}` : `${whole} e ${sym} ${many}`;
  return `${value.toFixed(2).replace('.', ',')} ${many}`;
}

const beatWord = () => tr('amount.beat');
const beatsWord = () => tr('amount.beats');

const capitalizeFirst = (s: string) => (getLang() === 'en' ? s.charAt(0).toUpperCase() + s.slice(1) : s);

function timeLabel(t: TimeSig): string {
  return `${t.beats}/${t.beatType}`;
}

/** "vale ½ tempo em 2/4" / "vale 3 colcheias (1 tempo) em 6/8" */
export function describeDuration(f: Figure, t: TimeSig): string {
  const wholes = f.length ?? figureWholes(f.type, f.dots);
  const units = wholes * t.beatType;
  if (isCompound(t)) {
    const unit = guideTexts().figures[FIGURE_BY_DENOMINATOR[t.beatType] ?? 'eighth'].name;
    const units3 = units / 3;
    const beats = near(units3, Math.round(units3)) && units3 >= 1 ? ` (${amount(units3, beatWord(), beatsWord())})` : '';
    return tr('duration.lastsCompound', { amount: amount(units, unit, unit + 's', false), beats, time: timeLabel(t) });
  }
  return tr('duration.lasts', { amount: amount(units, beatWord(), beatsWord()), time: timeLabel(t) });
}

/** Linha de figura para o cartão da nota: "Colcheia: vale ½ tempo em 2/4." */
export function figureLine(f: Figure, t: TimeSig, rest = false): string {
  const name = figureName(f, rest);
  return `${name[0].toUpperCase()}${name.slice(1)}: ${describeDuration(f, t)}.`;
}

// ---------------------------------------------------------------------------
// Armadura e tonalidade
// ---------------------------------------------------------------------------

// Tonalidade maior e relativa menor de cada armadura (-7..+7), em letras; o nome sai no idioma da interface.
const MAJOR: [Step, number][] = [['C', -1], ['G', -1], ['D', -1], ['A', -1], ['E', -1], ['B', -1], ['F', 0], ['C', 0], ['G', 0], ['D', 0], ['A', 0], ['E', 0], ['B', 0], ['F', 1], ['C', 1]];
const MINOR: [Step, number][] = [['A', -1], ['E', -1], ['B', -1], ['F', 0], ['C', 0], ['G', 0], ['D', 0], ['A', 0], ['E', 0], ['B', 0], ['F', 1], ['C', 1], ['G', 1], ['D', 1], ['A', 1]];
const tonicName = ([step, alter]: [Step, number]) => `${stepLabel(step)}${alter > 0 ? '♯' : alter < 0 ? '♭' : ''}`;

/** Tonalidades maior e menor (relativa) de uma armadura. */
export function keyNames(fifths: number): { major: string; minor: string } {
  const i = Math.max(-7, Math.min(7, fifths)) + 7;
  return { major: tr('key.major', { name: tonicName(MAJOR[i]) }), minor: tr('key.minor', { name: tonicName(MINOR[i]) }) };
}

const STEPS: Step[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];

function alteredNotes(fifths: number): string {
  const order = fifths > 0 ? STEPS : [...STEPS].reverse();
  const sym = fifths > 0 ? '♯' : '♭';
  return order
    .filter((s) => keyAlter(fifths, s) !== 0)
    .map((s) => `${stepLabel(s)} → ${stepLabel(s)}${sym}`)
    .join(', ');
}

function explainKey(el: Extract<ScoreElement, { kind: 'key' }>): GuideCard {
  const k = guideTexts().key;
  const names = keyNames(el.fifths);
  const tonality =
    el.mode === 'major' ? tr('key.tonality', { name: names.major, other: names.minor }) :
    el.mode === 'minor' ? tr('key.tonality', { name: names.minor, other: names.major }) :
    tr('key.tonalityUnknown', { major: names.major, minor: names.minor });
  const parts: string[] = [];
  if (el.courtesy) parts.push(k.courtesy);
  if (el.fifths === 0) {
    if (el.previous) parts.push(k.cancel);
    parts.push(k.none);
  } else {
    parts.push(tr('key.altered', { list: alteredNotes(el.fifths) }));
  }
  parts.push(tonality);
  const what = describeKey(el.fifths);
  return { title: `${k.title}`, text: `${what[0].toUpperCase()}${what.slice(1)}. ${parts.join(' ')}`, more: k.more };
}


function explainTime(el: Extract<ScoreElement, { kind: 'time' }>): GuideCard {
  const g = guideTexts().time;
  const ts = el.time;
  const unitType = FIGURE_BY_DENOMINATOR[ts.beatType];
  const unit = unitType ? guideTexts().figures[unitType].name : tr('time.beatFallback', { n: ts.beatType });
  const meterWord = (beats: number) => (beats >= 2 && beats <= 4 ? tr(`time.meter.${beats as 2 | 3 | 4}`) : '');
  let text: string;
  if (isCompound(ts)) {
    const beats = ts.beats / 3;
    const beatFig = FIGURE_BY_DENOMINATOR[ts.beatType / 2];
    const beat = beatFig ? figureName({ type: beatFig, dots: 1 }) : tr('time.dottedFallback');
    const w = meterWord(beats);
    const meter = w ? tr('time.compound', { meter: w }) : tr('time.compoundPlain');
    text = tr('time.compoundText', { meter, count: ts.beats, unit: `${unit}s`.replace(/^(.*)$/, '$1'), beats, beat });
  } else {
    const w = meterWord(ts.beats);
    const meter = w ? tr('time.simple', { meter: capitalizeFirst(w) }) : '';
    text = tr('time.simpleText', { meter, amount: amount(ts.beats, beatWord(), beatsWord()), unit });
  }
  if (el.symbol === 'common') text = `${g.common} ${text}`;
  if (el.symbol === 'cut') text = `${g.cut} ${text}`;
  const title = el.symbol === 'common' ? `${g.title} C` : el.symbol === 'cut' ? `${g.title} ¢` : `${g.title} ${timeLabel(ts)}`;
  return { title, text, more: g.more };
}


// ---------------------------------------------------------------------------
// Sinais presos às notas
// ---------------------------------------------------------------------------

export function explainMarks(marks: NoteMark[]): GuideCard[] {
  const guide = guideTexts();
  const cards: GuideCard[] = [];
  for (const m of marks) {
    switch (m.kind) {
      case 'articulation':
        cards.push(lookup<Entry>(guide.articulations, m.id));
        break;
      case 'ornament':
        cards.push(lookup<Entry>(guide.ornaments, m.id));
        break;
      case 'grace':
        cards.push(m.slash ? guide.grace.acciaccatura : guide.grace.appoggiatura);
        break;
      case 'tuplet':
        cards.push(lookup<Entry>(guide.tuplet, String(m.n)));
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

type WordPattern = { pattern: string; card: GuideCard };
const wordCache = new Map<string, WordPattern[]>();

/** Termos italianos (e outros) do guia, do mais longo ao mais curto, no idioma atual. */
function words(): WordPattern[] {
  const lang = getLang();
  let list = wordCache.get(lang);
  if (!list) {
    list = [...guideTexts().words]
      .flatMap((w) => w.match.map((m) => ({ pattern: normalize(m), card: { title: w.title, text: w.text } as GuideCard })))
      .sort((a, b) => b.pattern.length - a.pattern.length);
    wordCache.set(lang, list);
  }
  return list;
}

const dynamics = () => guideTexts().dynamics as unknown as Record<string, Entry | string>;

const CHORD_RE = /^([A-G])([#♯b♭]?)((?:maj|min|dim|aug|sus|add|m|M|°|ø|\+|-|\d|\(|\)|#|♯|b|♭|\/[A-G][#♯b♭]?)*)$/;

/** Explica uma cifra (C, Am, G7, F#m7, Bb/D…). Devolve null se não parecer cifra. */
export function explainChord(text: string): GuideCard | null {
  const m = CHORD_RE.exec(text.trim());
  if (!m) return null;
  const [, root, acc, rest] = m;
  const accSym = (a: string) => (a === '#' || a === '♯' ? '♯' : a === 'b' || a === '♭' ? '♭' : '');
  const body = rest.replace(/\/.*/, '');
  const bass = /\/([A-G])([#♯b♭]?)/.exec(rest);
  let quality = tr('chord.major');
  if (/^(dim|°)/.test(body)) quality = tr('chord.dim');
  else if (/^ø/.test(body) || /^m7\(?b5/.test(body)) quality = tr('chord.halfdim');
  else if (/^(aug|\+)/.test(body)) quality = tr('chord.aug');
  else if (/^(min|m(?!aj)|-)/.test(body)) quality = tr('chord.minor');
  else if (/^sus/.test(body)) quality = tr('chord.sus');
  const seventh = /(maj7|7M|M7)/.test(body) ? tr('chord.maj7') : /7/.test(body) && quality !== tr('chord.halfdim') ? tr('chord.7') : '';
  const bassText = bass ? tr('chord.bass', { note: `${stepLabel(bass[1] as Step)}${accSym(bass[2])}` }) : '';
  return {
    title: `${guideTexts().chord.title}: ${text.trim()}`,
    text: tr('chord.card', {
      root: `${stepLabel(root as Step)}${accSym(acc)}`, quality, seventh, bass: bassText, text: guideTexts().chord.text,
    }),
    more: guideTexts().chord.more,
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
  for (const w of words()) {
    const needle = ` ${w.pattern} `;
    const at = rest.indexOf(needle);
    if (at < 0) continue;
    found.push({ at, card: w.card });
    rest = rest.slice(0, at) + ' ' + '\u0000'.repeat(needle.length - 2) + ' ' + rest.slice(at + needle.length);
  }
  // dinâmicas: tokens em minúsculas como estão escritos (mf, p, sfz)
  const original = ` ${text.replace(/[.,;:!?()]/g, ' ')} `;
  for (const tok of new Set(original.split(/\s+/).filter(Boolean))) {
    const d = dynamics()[tok];
    if (d && typeof d !== 'string') {
      found.push({ at: original.indexOf(` ${tok} `), card: { title: `${tok} (${d.title})`, text: d.text, more: guideTexts().dynamics.more } });
    }
  }
  if (found.length === 0) return [{ ...guideTexts().unknownText, text: `“${text.trim()}”. ${guideTexts().unknownText.text}` }];
  return found.sort((a, b) => a.at - b.at).map((f) => f.card);
}

// ---------------------------------------------------------------------------
// Elementos clicáveis
// ---------------------------------------------------------------------------

function explainClef(el: Extract<ScoreElement, { kind: 'clef' }>): GuideCard {
  const c = guideTexts().clefs as unknown as Record<string, Entry | string>;
  const id = el.sign === 'percussion' || el.sign === 'TAB' ? el.sign : `${el.sign}${el.line}`;
  const entry = (c[id] ?? c.other) as Entry;
  const octave = el.octave < 0 ? guideTexts().clefs.octaveDown : el.octave > 0 ? guideTexts().clefs.octaveUp : '';
  return { ...entry, text: entry.text + octave };
}

function explainRest(el: Extract<ScoreElement, { kind: 'rest' }>): GuideCard[] {
  const r = guideTexts().rest;
  const main: GuideCard = el.wholeMeasure
    ? { title: tr('rest.wholeTitle'), text: r.wholeMeasure, more: r.more }
    : {
        title: figureName(el.figure, true).replace(/^./, (c) => c.toUpperCase()),
        text: tr('rest.text', { text: r.text, fig: figureName(el.figure, true), duration: describeDuration(el.figure, el.time) }) +
          (el.figure.dots ? ' ' + (el.figure.dots === 1 ? guideTexts().dot : guideTexts().doubleDot) : ''),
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
      title: `${guideTexts().tempo.title}: ${symbol || fig} = ${Math.round(el.bpm)}`,
      text: tr('tempo.text', { bpm: Math.round(el.bpm), fig }),
      more: guideTexts().tempo.more,
    });
  }
  if (el.label.trim()) {
    const known = explainText(el.label).filter((c) => c.title !== guideTexts().unknownText.title);
    cards.push(...known);
  }
  if (cards.length === 0) cards.push({ title: guideTexts().tempo.title, text: tr('tempo.generic'), more: guideTexts().tempo.more });
  return cards;
}

/** Explica um elemento da partitura. O primeiro cartão é o principal. */
export function explainElement(el: ScoreElement): GuideCard[] {
  switch (el.kind) {
    case 'clef': return [explainClef(el)];
    case 'key': return [explainKey(el)];
    case 'time': return [explainTime(el)];
    case 'rest': return explainRest(el);
    case 'tie': return [guideTexts().tie];
    case 'slur': return [guideTexts().slur];
    case 'tempo': return explainTempo(el);
    case 'text': return explainText(el.text);
    case 'measureNumber':
      return [{ title: `${guideTexts().measureNumber.title}: ${el.number}`, text: guideTexts().measureNumber.text }];
    case 'barline': return [guideTexts().barlines[el.barline]];
  }
}
