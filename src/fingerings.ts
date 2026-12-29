import { t } from './i18n';
/**
 * Dedilhados da flauta transversal Boehm em Dó, pé em Dó (G♯ fechado).
 * Extensão cadastrada: C4 (MIDI 60) até C♯6 (MIDI 85).
 *
 * Fontes cruzadas (consulta em 05/10/2026): flutefingeringchart.org (cita o
 * guia da Yamaha e o Woodwind Fingering Guide), tunableapp.com, notagen.ai e
 * theonlinemetronome.com. Elas divergem em alguns pontos (ex.: uma lista o
 * Si4 só com o polegar). Onde divergiram, prevaleceu o que flutefingeringchart.org
 * e tunableapp.com indicam e que bate com o padrão dos métodos de flauta.
 * Vale conferir com a tabela do seu método ou com sua professora.
 *
 * Fora desta tabela (D6 em diante, e B3 do pé em Si), as fontes divergem ou
 * os dedilhados dependem muito do instrumento; o app mostra "não cadastrado"
 * em vez de arriscar um dedilhado errado.
 *
 * Modelo simplificado, só o que muda entre as notas:
 *  - polegar esquerdo: chave de Si (B), alavanca de Si♭ (Bb) ou solto
 *  - indicador, médio e anelar de cada mão
 *  - mindinho esquerdo: chave de Sol♯
 *  - mindinho direito: chave de Mi♭ (fica apertada na maior parte das notas),
 *    ou as chaves do pé: Dó♯ e Dó
 */

export type Thumb = 'B' | 'Bb' | null;
export type Pinky = 'Eb' | 'C#' | 'C' | null;
export type Fingers = [boolean, boolean, boolean];

export interface Fingering {
  thumb: Thumb;
  left: Fingers;
  /** Mindinho esquerdo na chave de Sol♯ */
  gSharp: boolean;
  right: Fingers;
  pinky: Pinky;
}

export interface FingeringAlt {
  label: string;
  fingering: Fingering;
}

export interface FingeringEntry {
  main: Fingering;
  alts: FingeringAlt[];
}

export const FLUTE_MIN_MIDI = 60; // C4
export const FLUTE_MAX_MIDI = 85; // C#6 (limite do que está cadastrado)

const fingers = (s: string): Fingers => [s.includes('1'), s.includes('2'), s.includes('3')];

const f = (thumb: Thumb, left: string, right: string, pinky: Pinky, gSharp = false): Fingering => ({
  thumb,
  left: fingers(left),
  gSharp,
  right: fingers(right),
  pinky,
});

const entry = (main: Fingering, alts: FingeringAlt[] = []): FingeringEntry => ({ main, alts });

// Primeira oitava (C4 a B4). Entre E4 e B4 o mindinho direito fica na chave de Mi♭.
const oct1: Record<number, FingeringEntry> = {
  60: entry(f('B', '123', '123', 'C')),            // C4
  61: entry(f('B', '123', '123', 'C#')),           // C#4
  62: entry(f('B', '123', '123', null)),           // D4
  63: entry(f('B', '123', '123', 'Eb')),           // Eb4
  64: entry(f('B', '123', '12', 'Eb')),            // E4
  65: entry(f('B', '123', '1', 'Eb')),             // F4
  66: entry(f('B', '123', '3', 'Eb'), [            // F#4
    { get label() { return t('fg.alt.fsharp'); }, fingering: f('B', '123', '2', 'Eb') },
  ]),
  67: entry(f('B', '123', '', 'Eb')),              // G4
  68: entry(f('B', '123', '', 'Eb', true)),        // G#4
  69: entry(f('B', '12', '', 'Eb')),               // A4
  70: entry(f('B', '1', '1', 'Eb'), [              // Bb4 ("um e um")
    { get label() { return t('fg.alt.bflat'); }, fingering: f('Bb', '1', '', 'Eb') },
  ]),
  71: entry(f('B', '1', '', 'Eb')),                // B4
};

const shift = (e: FingeringEntry): FingeringEntry => e; // segunda oitava reaproveita o dedilhado

export const FINGERINGS: Record<number, FingeringEntry> = { ...oct1 };

// Segunda oitava (C5 a C#6): mesmo dedilhado, com sopro mais rápido.
FINGERINGS[72] = entry(f(null, '1', '', 'Eb'));        // C5
FINGERINGS[73] = entry(f(null, '', '', 'Eb'));         // C#5
// D5 e Mi♭5: o mesmo de D4/Mi♭4, mas com o indicador esquerdo levantado.
FINGERINGS[74] = entry(f('B', '23', '123', null));     // D5
FINGERINGS[75] = entry(f('B', '23', '123', 'Eb'));     // Eb5
for (let m = 76; m <= 83; m++) FINGERINGS[m] = shift(oct1[m - 12]); // E5 a B5
FINGERINGS[84] = shift(FINGERINGS[72]);                // C6
FINGERINGS[85] = shift(FINGERINGS[73]);                // C#6

/** Dedilhado de uma nota, pelo número MIDI. `null` se não estiver cadastrada. */
export function getFingering(midi: number): FingeringEntry | null {
  return FINGERINGS[midi] ?? null;
}

export type RangeStatus = 'ok' | 'below' | 'above';

export function rangeStatus(midi: number): RangeStatus {
  if (midi < FLUTE_MIN_MIDI) return 'below';
  if (midi > FLUTE_MAX_MIDI) return 'above';
  return 'ok';
}

/** Descrição em texto (acessibilidade e conferência sem olhar o desenho). */
export function describeFingering(fg: Fingering): string {
  const left: string[] = [];
  if (fg.thumb === 'B') left.push(t('fg.desc.thumbB'));
  if (fg.thumb === 'Bb') left.push(t('fg.desc.thumbBb'));
  fg.left.forEach((on, i) => on && left.push(t('fg.desc.finger', { n: i + 1 })));
  if (fg.gSharp) left.push(t('fg.desc.pinkyG#'));

  const right: string[] = [];
  fg.right.forEach((on, i) => on && right.push(t('fg.desc.finger', { n: i + 1 })));
  if (fg.pinky === 'Eb') right.push(t('fg.desc.pinkyEb'));
  if (fg.pinky === 'C#') right.push(t('fg.desc.pinkyC#'));
  if (fg.pinky === 'C') right.push(t('fg.desc.pinkyC'));

  const none = t('fg.desc.none');
  return `${t('fg.desc.left')}: ${left.join(', ') || none}. ${t('fg.desc.right')}: ${right.join(', ') || none}.`;
}
