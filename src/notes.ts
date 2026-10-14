/**
 * Motor de notas: nomes, número MIDI, armadura e origem do acidente.
 * Código puro (sem DOM, sem OSMD), para ser fácil de testar.
 *
 * Convenção de oitava: científica, C4 = Dó central = MIDI 60.
 */

export type Step = 'C' | 'D' | 'E' | 'F' | 'G' | 'A' | 'B';

export interface PlainPitch {
  step: Step;
  /** Alteração efetiva: -2 bb, -1 b, 0 natural, 1 #, 2 x */
  alter: number;
  /** Oitava científica (C4 = Dó central) */
  octave: number;
}

const STEP_SEMITONE: Record<Step, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const STEP_PT: Record<Step, string> = {
  C: 'Dó', D: 'Ré', E: 'Mi', F: 'Fá', G: 'Sol', A: 'Lá', B: 'Si',
};

const SHARP_ORDER: Step[] = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER: Step[] = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

export function midiOf(p: PlainPitch): number {
  return 12 * (p.octave + 1) + STEP_SEMITONE[p.step] + p.alter;
}

export function accidentalSymbol(alter: number): string {
  switch (alter) {
    case 1: return '♯';
    case -1: return '♭';
    case 2: return '𝄪';
    case -2: return '𝄫';
    default: return '';
  }
}

/** "B♭4", "C♯5", "A5" */
export function noteName(p: PlainPitch): string {
  return `${p.step}${accidentalSymbol(p.alter)}${p.octave}`;
}

/** Nome ASCII, como se digita: "Bb4", "C#5" */
export function noteNameAscii(p: PlainPitch): string {
  const acc = p.alter > 0 ? '#'.repeat(p.alter) : 'b'.repeat(-p.alter);
  return `${p.step}${acc}${p.octave}`;
}

/** "Si bemol 4", "Dó sustenido 5", "Lá 5" */
export function noteNamePt(p: PlainPitch): string {
  const acc =
    p.alter === 1 ? ' sustenido' :
    p.alter === -1 ? ' bemol' :
    p.alter === 2 ? ' dobrado sustenido' :
    p.alter === -2 ? ' dobrado bemol' : '';
  return `${STEP_PT[p.step]}${acc} ${p.octave}`;
}

export function stepPt(step: Step): string {
  return STEP_PT[step];
}

/** Alteração que a armadura (em quintas: -7..+7) impõe a cada nota. */
export function keyAlter(fifths: number, step: Step): number {
  if (fifths > 0) return SHARP_ORDER.indexOf(step) < fifths ? 1 : 0;
  if (fifths < 0) return FLAT_ORDER.indexOf(step) < -fifths ? -1 : 0;
  return 0;
}

/** "armadura de 1 bemol (Si♭)" / "armadura de 2 sustenidos (Fá♯, Dó♯)" / "sem alterações na armadura" */
export function describeKey(fifths: number): string {
  if (fifths === 0) return 'armadura sem alterações';
  const n = Math.abs(fifths);
  const order = fifths > 0 ? SHARP_ORDER : FLAT_ORDER;
  const sym = fifths > 0 ? '♯' : '♭';
  const names = order.slice(0, n).map((s) => `${STEP_PT[s]}${sym}`).join(', ');
  const word = fifths > 0 ? (n > 1 ? 'sustenidos' : 'sustenido') : (n > 1 ? 'bemóis' : 'bemol');
  return `armadura de ${n} ${word} (${names})`;
}

// ---------------------------------------------------------------------------
// Origem do acidente
// ---------------------------------------------------------------------------

export type AccidentalOrigin =
  /** Nota natural, sem alteração nenhuma */
  | { kind: 'natural' }
  /** A alteração vem da armadura de clave */
  | { kind: 'key'; alter: number }
  /** Acidente escrito aqui. `cancels` diz o que um bequadro/outro acidente desfaz. */
  | { kind: 'written'; alter: number; cancels: 'key' | 'earlier' | null }
  /** Acidente escrito antes, no mesmo compasso, e que ainda vale */
  | { kind: 'carried'; alter: number }
  /** Continuação de uma ligadura de valor */
  | { kind: 'tied'; alter: number };

export interface AnalysisNote {
  /** Identificador livre (o chamador usa para achar o resultado) */
  id: number;
  /** Número do compasso (acidentes valem só dentro dele) */
  measure: number;
  /** Pauta (acidentes valem só na mesma pauta) */
  staff: number;
  pitch: PlainPitch;
  /** Nota ligada à anterior (ligadura de valor) */
  tiedFromPrevious: boolean;
}

/**
 * Descobre, para cada nota, se a alteração vem da armadura, de um acidente
 * escrito, de um acidente que ainda vale no compasso, ou de uma ligadura.
 *
 * `notes` precisa estar em ordem temporal. `fifthsFor` devolve a armadura
 * (em quintas) vigente em cada compasso/pauta.
 */
export function analyzeAccidentals(
  notes: AnalysisNote[],
  fifthsFor: (measure: number, staff: number) => number,
): Map<number, AccidentalOrigin> {
  const result = new Map<number, AccidentalOrigin>();
  // alteração mais recente por (compasso, pauta, passo+oitava)
  const state = new Map<string, number>();

  for (const n of notes) {
    const { step, alter, octave } = n.pitch;
    const ks = keyAlter(fifthsFor(n.measure, n.staff), step);
    const key = `${n.measure}|${n.staff}|${step}${octave}`;
    const prev = state.get(key);

    let origin: AccidentalOrigin;
    if (n.tiedFromPrevious) {
      origin = { kind: 'tied', alter };
    } else if (prev !== undefined) {
      if (alter === prev) {
        origin = alter === ks
          ? (alter === 0 ? { kind: 'natural' } : { kind: 'key', alter })
          : { kind: 'carried', alter };
      } else {
        origin = { kind: 'written', alter, cancels: prev !== ks ? 'earlier' : (ks !== 0 ? 'key' : null) };
      }
    } else if (alter === ks) {
      origin = alter === 0 ? { kind: 'natural' } : { kind: 'key', alter };
    } else {
      origin = { kind: 'written', alter, cancels: alter === 0 && ks !== 0 ? 'key' : null };
    }

    state.set(key, alter);
    result.set(n.id, origin);
  }
  return result;
}

export interface OriginText {
  /** Rótulo curto para um selo: "armadura", "acidente", "bequadro"... */
  badge: string;
  /** Frase explicando por que a nota é aquela */
  text: string;
}

/** Texto em português explicando a origem do acidente. */
export function describeOrigin(origin: AccidentalOrigin, pitch: PlainPitch, fifths: number): OriginText {
  const name = `${STEP_PT[pitch.step]}${accidentalSymbol(pitch.alter)}`;
  const acc = (alter: number) => (alter > 0 ? 'sustenido' : 'bemol');

  switch (origin.kind) {
    case 'natural':
      return { badge: 'natural', text: `${name} — nota natural, sem alteração.` };

    case 'key':
      return {
        badge: 'armadura',
        text: `${name} — ${acc(origin.alter)} vindo da ${describeKey(fifths)}.`,
      };

    case 'written': {
      if (origin.alter === 0) {
        const what = origin.cancels === 'key'
          ? `cancela o ${acc(keyAlter(fifths, pitch.step))} da armadura`
          : origin.cancels === 'earlier'
            ? 'cancela o acidente escrito antes neste compasso'
            : 'cancela a alteração anterior';
        return { badge: 'bequadro', text: `${name} — bequadro (♮) escrito aqui: ${what}. Vale até o fim do compasso.` };
      }
      const extra = origin.cancels === 'earlier' ? ' Troca o acidente anterior do compasso.' : '';
      return {
        badge: 'acidente',
        text: `${name} — ${acc(origin.alter)} escrito aqui, fora da armadura. Vale até o fim do compasso.${extra}`,
      };
    }

    case 'carried':
      return origin.alter === 0
        ? { badge: 'bequadro', text: `${name} — o bequadro escrito antes neste compasso ainda vale.` }
        : { badge: 'acidente', text: `${name} — o ${acc(origin.alter)} escrito antes neste compasso ainda vale.` };

    case 'tied':
      return { badge: 'ligada', text: `${name} — ligada à nota anterior: o som continua, não toque de novo.` };
  }
}

// ---------------------------------------------------------------------------
// Registro da flauta
// ---------------------------------------------------------------------------

export interface Register {
  id: 'grave' | 'medio' | 'agudo';
  label: string;
  hint: string;
}

/** Registro (oitava) da flauta e uma dica de sopro. */
export function registerOf(midi: number): Register {
  if (midi < 72) return { id: 'grave', label: 'registro grave', hint: 'Sopro calmo e relaxado, ar mais lento.' };
  if (midi < 84) return { id: 'medio', label: 'registro médio', hint: 'Mesmo dedilhado de uma oitava abaixo; sopro mais rápido e firme.' };
  return { id: 'agudo', label: 'registro agudo', hint: 'Sopro bem rápido e focado; dedilhados mudam.' };
}
