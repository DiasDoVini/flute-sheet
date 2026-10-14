import { describe, expect, it } from 'vitest';
import {
  analyzeAccidentals, describeKey, describeOrigin, keyAlter, midiOf,
  noteName, noteNameAscii, noteNamePt, registerOf, type AnalysisNote, type PlainPitch,
} from '../src/notes';

const p = (step: PlainPitch['step'], alter: number, octave: number): PlainPitch => ({ step, alter, octave });

describe('nomes e MIDI', () => {
  it('Dó central é MIDI 60 e Lá4 é 69', () => {
    expect(midiOf(p('C', 0, 4))).toBe(60);
    expect(midiOf(p('A', 0, 4))).toBe(69);
    expect(midiOf(p('B', -1, 4))).toBe(70);
    expect(midiOf(p('C', 1, 6))).toBe(85);
  });
  it('formata nomes', () => {
    expect(noteName(p('B', -1, 3))).toBe('B♭3');
    expect(noteNameAscii(p('B', -1, 3))).toBe('Bb3');
    expect(noteNamePt(p('A', 0, 5))).toBe('Lá 5');
    expect(noteNamePt(p('C', 1, 5))).toBe('Dó sustenido 5');
    expect(noteNamePt(p('B', -1, 3))).toBe('Si bemol 3');
  });
  it('enarmônicos têm o mesmo MIDI mas nomes diferentes', () => {
    expect(midiOf(p('G', 1, 4))).toBe(midiOf(p('A', -1, 4)));
    expect(noteName(p('G', 1, 4))).not.toBe(noteName(p('A', -1, 4)));
  });
});

describe('armadura', () => {
  it('Ré menor (1 bemol) altera só o Si', () => {
    expect(keyAlter(-1, 'B')).toBe(-1);
    expect(keyAlter(-1, 'E')).toBe(0);
  });
  it('Ré maior (2 sustenidos) altera Fá e Dó', () => {
    expect(keyAlter(2, 'F')).toBe(1);
    expect(keyAlter(2, 'C')).toBe(1);
    expect(keyAlter(2, 'G')).toBe(0);
  });
  it('descreve a armadura', () => {
    expect(describeKey(-1)).toBe('armadura de 1 bemol (Si♭)');
    expect(describeKey(2)).toBe('armadura de 2 sustenidos (Fá♯, Dó♯)');
    expect(describeKey(0)).toBe('armadura sem alterações');
  });
});

describe('origem do acidente', () => {
  const run = (notes: Omit<AnalysisNote, 'id'>[], fifths: number) => {
    const withId = notes.map((n, id) => ({ ...n, id }));
    const out = analyzeAccidentals(withId, () => fifths);
    return withId.map((n) => out.get(n.id)!);
  };
  const n = (measure: number, pitch: PlainPitch, tied = false) => ({ measure, staff: 0, pitch, tiedFromPrevious: tied });

  it('Si♭ em Ré menor vem da armadura', () => {
    const [o] = run([n(1, p('B', -1, 4))], -1);
    expect(o).toEqual({ kind: 'key', alter: -1 });
  });

  it('o caso do Si: bequadro cancela a armadura, continua valendo, e o bemol volta escrito', () => {
    const o = run([
      n(1, p('B', 0, 4)),   // bequadro escrito
      n(1, p('C', 0, 5)),
      n(1, p('B', 0, 4)),   // bequadro ainda vale
      n(1, p('B', -1, 4)),  // bemol escrito de volta
    ], -1);
    expect(o[0]).toEqual({ kind: 'written', alter: 0, cancels: 'key' });
    expect(o[1]).toEqual({ kind: 'natural' });
    expect(o[2]).toEqual({ kind: 'carried', alter: 0 });
    expect(o[3]).toEqual({ kind: 'written', alter: -1, cancels: 'earlier' });
  });

  it('no compasso seguinte o acidente deixa de valer e volta a armadura', () => {
    const o = run([n(1, p('B', 0, 4)), n(2, p('B', -1, 4))], -1);
    expect(o[1]).toEqual({ kind: 'key', alter: -1 });
  });

  it('acidente vale só na mesma oitava', () => {
    const o = run([n(1, p('C', 1, 5)), n(1, p('C', 0, 4))], 0);
    expect(o[1]).toEqual({ kind: 'natural' });
  });

  it('sustenido fora da armadura, que continua valendo e depois é cancelado', () => {
    const o = run([n(1, p('C', 1, 5)), n(1, p('C', 1, 5)), n(1, p('C', 0, 5))], 0);
    expect(o[0]).toEqual({ kind: 'written', alter: 1, cancels: null });
    expect(o[1]).toEqual({ kind: 'carried', alter: 1 });
    expect(o[2]).toEqual({ kind: 'written', alter: 0, cancels: 'earlier' });
  });

  it('nota ligada é continuação', () => {
    const o = run([n(1, p('A', 0, 4)), n(2, p('A', 0, 4), true)], 2);
    expect(o[1]).toEqual({ kind: 'tied', alter: 0 });
  });

  it('as pautas não se misturam', () => {
    const notes: AnalysisNote[] = [
      { id: 0, measure: 1, staff: 0, pitch: p('F', 1, 4), tiedFromPrevious: false },
      { id: 1, measure: 1, staff: 1, pitch: p('F', 0, 4), tiedFromPrevious: false },
    ];
    const out = analyzeAccidentals(notes, () => 0);
    expect(out.get(1)).toEqual({ kind: 'natural' });
  });

  it('texto em português para cada caso', () => {
    expect(describeOrigin({ kind: 'key', alter: -1 }, p('B', -1, 4), -1).text)
      .toBe('Si♭ — bemol vindo da armadura de 1 bemol (Si♭).');
    expect(describeOrigin({ kind: 'written', alter: 0, cancels: 'key' }, p('B', 0, 4), -1).badge).toBe('bequadro');
    expect(describeOrigin({ kind: 'tied', alter: 0 }, p('A', 0, 4), 0).badge).toBe('ligada');
  });
});

describe('registro', () => {
  it('separa grave, médio e agudo', () => {
    expect(registerOf(60).id).toBe('grave');
    expect(registerOf(71).id).toBe('grave');
    expect(registerOf(72).id).toBe('medio');
    expect(registerOf(84).id).toBe('agudo');
  });
});
