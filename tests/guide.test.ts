// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
  amount, describeDuration, explainChord, explainElement, explainMarks, explainText,
  figureLine, figureName, figureWholes, isCompound, keyNames,
} from '../src/guide';
import { keyTableRows, miniScoreXml, referenceSections, resolveRef } from '../src/reference';

const t24 = { beats: 2, beatType: 4 };
const t44 = { beats: 4, beatType: 4 };
const t68 = { beats: 6, beatType: 8 };
const t22 = { beats: 2, beatType: 2 };

describe('figuras e durações', () => {
  it('nomes das figuras, com pontos', () => {
    expect(figureName({ type: 'quarter', dots: 0 })).toBe('semínima');
    expect(figureName({ type: 'half', dots: 1 })).toBe('mínima pontuada');
    expect(figureName({ type: '16th', dots: 0 }, true)).toBe('pausa de semicolcheia');
  });

  it('valor em semibreves, com ponto de aumento', () => {
    expect(figureWholes('half', 1)).toBe(3 / 4);
    expect(figureWholes('quarter', 2)).toBe(7 / 16);
  });

  it('quantidades em português', () => {
    expect(amount(1, 'tempo', 'tempos')).toBe('1 tempo');
    expect(amount(0.5, 'tempo', 'tempos')).toBe('meio tempo');
    expect(amount(1.5, 'tempo', 'tempos')).toBe('1 tempo e meio');
    expect(amount(0.25, 'tempo', 'tempos')).toBe('¼ de tempo');
    expect(amount(0.5, 'colcheia', 'colcheias', false)).toBe('meia colcheia');
    expect(amount(1 / 3, 'tempo', 'tempos')).toBe('⅓ de tempo');
  });

  it('duração relativa à fórmula de compasso', () => {
    expect(describeDuration({ type: 'eighth', dots: 0, tuplet: null }, t24)).toBe('vale meio tempo em 2/4');
    expect(describeDuration({ type: 'quarter', dots: 1, tuplet: null }, t44)).toBe('vale 1 tempo e meio em 4/4');
    expect(describeDuration({ type: 'quarter', dots: 0, tuplet: null }, t22)).toBe('vale meio tempo em 2/2');
    // em 6/8 conta-se em colcheias, 3 por tempo
    expect(describeDuration({ type: 'quarter', dots: 1, tuplet: null }, t68)).toBe('vale 3 colcheias (1 tempo) em 6/8');
    expect(describeDuration({ type: 'eighth', dots: 0, tuplet: null }, t68)).toBe('vale 1 colcheia em 6/8');
    // tercina de colcheias: a duração real vem pronta
    expect(describeDuration({ type: 'eighth', dots: 0, tuplet: 3, length: 1 / 12 }, t24)).toBe('vale ⅓ de tempo em 2/4');
  });

  it('compasso composto', () => {
    expect(isCompound(t68)).toBe(true);
    expect(isCompound({ beats: 3, beatType: 8 })).toBe(false);
    expect(isCompound(t44)).toBe(false);
  });

  it('linha de figura do cartão', () => {
    expect(figureLine({ type: 'eighth', dots: 1, tuplet: null }, t24)).toBe('Colcheia pontuada: vale ¾ de tempo em 2/4.');
  });
});

describe('elementos da partitura', () => {
  it('clave de Sol e de Fá', () => {
    const [sol] = explainElement({ kind: 'clef', sign: 'G', line: 2, octave: 0 });
    expect(sol.title).toBe('Clave de Sol');
    expect(sol.text).toContain('Sol4');
    const [fa] = explainElement({ kind: 'clef', sign: 'F', line: 4, octave: 0 });
    expect(fa.title).toBe('Clave de Fá');
    expect(fa.more).toContain('troque a pauta');
    const [oct] = explainElement({ kind: 'clef', sign: 'G', line: 2, octave: -1 });
    expect(oct.text).toContain('oitava abaixo');
  });

  it('armadura com modo, sem modo e de aviso', () => {
    const [dm] = explainElement({ kind: 'key', fifths: -1, mode: 'minor', courtesy: false, previous: null });
    expect(dm.text).toContain('1 bemol (Si♭)');
    expect(dm.text).toContain('Si → Si♭');
    expect(dm.text).toContain('Tonalidade: Ré menor (relativa: Fá maior)');
    const [d] = explainElement({ kind: 'key', fifths: 2, mode: null, courtesy: true, previous: -1 });
    expect(d.text).toContain('muda no próximo compasso');
    expect(d.text).toContain('Ré maior ou Si menor');
    const [c] = explainElement({ kind: 'key', fifths: 0, mode: 'major', courtesy: false, previous: 2 });
    expect(c.text).toContain('bequadros');
  });

  it('tonalidades de todas as armaduras', () => {
    expect(keyNames(0)).toEqual({ major: 'Dó maior', minor: 'Lá menor' });
    expect(keyNames(-3)).toEqual({ major: 'Mi♭ maior', minor: 'Dó menor' });
    expect(keyNames(7)).toEqual({ major: 'Dó♯ maior', minor: 'Lá♯ menor' });
    expect(keyNames(-7)).toEqual({ major: 'Dó♭ maior', minor: 'Lá♭ menor' });
  });

  it('fórmulas de compasso simples, compostas, C e C cortado', () => {
    expect(explainElement({ kind: 'time', time: t24, symbol: null })[0].text)
      .toBe('Compasso binário: 2 tempos por compasso; cada tempo vale uma semínima.');
    expect(explainElement({ kind: 'time', time: t68, symbol: null })[0].text)
      .toContain('6 colcheias por compasso, agrupadas em 2 tempos de 3. Cada tempo vale uma semínima pontuada.');
    expect(explainElement({ kind: 'time', time: t44, symbol: 'common' })[0].title).toBe('Fórmula de compasso C');
    expect(explainElement({ kind: 'time', time: t22, symbol: 'cut' })[0].text).toContain('alla breve');
  });

  it('pausas', () => {
    const [r] = explainElement({
      kind: 'rest', figure: { type: 'quarter', dots: 0, tuplet: null }, time: t24, wholeMeasure: false, measure: 1, marks: [],
    });
    expect(r.title).toBe('Pausa de semínima');
    expect(r.text).toContain('vale 1 tempo em 2/4');
    const [whole, fermata] = explainElement({
      kind: 'rest', figure: { type: 'whole', dots: 0, tuplet: null }, time: { beats: 3, beatType: 4 }, wholeMeasure: true, measure: 1,
      marks: [{ kind: 'articulation', id: 'fermata' }],
    });
    expect(whole.title).toBe('Pausa de compasso inteiro');
    expect(fermata.title).toBe('Fermata');
  });

  it('andamento com número e com palavra', () => {
    const cards = explainElement({ kind: 'tempo', bpm: 72, beatUnit: 'quarter', dotted: false, label: 'Andante' });
    expect(cards[0].title).toBe('Andamento (metrônomo): ♩ = 72');
    expect(cards[1].title).toBe('Andante');
    const dotted = explainElement({ kind: 'tempo', bpm: 60, beatUnit: 'quarter', dotted: true, label: '' });
    expect(dotted[0].text).toContain('semínima pontuada');
  });

  it('barras, ligaduras e número de compasso', () => {
    expect(explainElement({ kind: 'barline', barline: 'repeat-end' })[0].title).toBe('Fim de repetição (ritornelo)');
    expect(explainElement({ kind: 'tie' })[0].title).toBe('Ligadura de valor');
    expect(explainElement({ kind: 'slur' })[0].title).toBe('Ligadura de expressão');
    expect(explainElement({ kind: 'measureNumber', number: 17 })[0].title).toBe('Número do compasso: 17');
  });

  it('sinais presos às notas', () => {
    const titles = explainMarks([
      { kind: 'articulation', id: 'staccato' },
      { kind: 'ornament', id: 'trill' },
      { kind: 'grace', slash: true },
      { kind: 'tuplet', n: 3 },
      { kind: 'tuplet', n: 7 },
      { kind: 'articulation', id: 'nao-existe' },
    ]).map((c) => c.title);
    expect(titles).toEqual(['Staccato', 'Trinado', 'Apojatura breve (acciaccatura)', 'Tercina (quiáltera)', 'Quiáltera', 'Articulação']);
  });
});

describe('textos escritos na partitura', () => {
  const titles = (s: string) => explainText(s).map((c) => c.title);

  it('dinâmicas', () => {
    expect(titles('mf')).toEqual(['mf (mezzo-forte)']);
    expect(titles('p subito')).toEqual(['p (piano)', 'subito']);
    expect(titles('sfz')).toEqual(['sfz (sforzando)']);
  });

  it('termos italianos, com abreviação e acento', () => {
    expect(titles('rit.')).toEqual(['ritardando (rit.)']);
    expect(titles('poco rit.')).toEqual(['poco', 'ritardando (rit.)']);
    expect(titles('Più mosso')[0]).toBe('più');
    expect(titles('D.S. al Coda')).toEqual(['D.S. (dal segno)', 'al Coda']);
    expect(titles('D.C. al Fine')).toEqual(['D.C. (da capo)', 'al Fine']);
    expect(titles('To Coda')).toEqual(['To Coda']);
    expect(titles('cresc. poco a poco')).toEqual(['crescendo (cresc.)', 'poco a poco']);
    expect(titles('Allegro')).toEqual(['Allegro']);
    expect(titles('a tempo')).toEqual(['a tempo']);
  });

  it('cifras', () => {
    expect(explainChord('Am')!.text).toMatch(/^Lá menor\./);
    expect(explainChord('G7')!.text).toMatch(/^Sol maior com sétima\./);
    expect(explainChord('F#m7')!.text).toMatch(/^Fá♯ menor com sétima\./);
    expect(explainChord('Bb/D')!.text).toMatch(/^Si♭ maior, com Ré no baixo\./);
    expect(explainChord('Cmaj7')!.text).toMatch(/^Dó maior com sétima maior\./);
    expect(explainChord('Bdim')!.text).toMatch(/^Si diminuto\./);
    expect(explainChord('Fine')).toBeNull();
    expect(titles('Em7')).toEqual(['Cifra: Em7']);
  });

  it('texto desconhecido vira indicação escrita', () => {
    expect(titles('com alma')).toEqual(['Indicação escrita']);
  });
});

describe('referência', () => {
  it('todas as referências de reference.json existem', () => {
    const sections = referenceSections();
    expect(sections.length).toBeGreaterThan(8);
    for (const s of sections) {
      for (const item of s.items) {
        expect(item.title, `${s.id}: título`).not.toBe('');
        expect(item.text, `${s.id}/${item.title}: texto`).not.toBe('');
      }
    }
  });

  it('busca textos do guia por caminho', () => {
    expect(resolveRef('articulations.staccato')!.title).toBe('Staccato');
    expect(resolveRef('words.rit')!.title).toBe('ritardando (rit.)');
    expect(resolveRef('words.d c')!.title).toBe('D.C. (da capo)');
    expect(resolveRef('clefs.G2')!.title).toBe('Clave de Sol');
    expect(resolveRef('nada.disso')).toBeNull();
  });

  it('tabela de armaduras de 7 bemóis a 7 sustenidos', () => {
    const rows = keyTableRows();
    expect(rows).toHaveLength(15);
    expect(rows[7]).toMatchObject({ fifths: 0, label: 'nenhuma', major: 'Dó maior', minor: 'Lá menor' });
    expect(rows[9].label).toBe('2 sustenidos (Fá♯, Dó♯)');
  });

  it('pautas de exemplo são MusicXML bem formado', () => {
    for (const id of ['figures', 'rests', 'dots', 'clefs', 'range'] as const) {
      const xml = miniScoreXml(id);
      const doc = new DOMParser().parseFromString(xml, 'application/xml');
      expect(doc.getElementsByTagName('parsererror'), id).toHaveLength(0);
      expect(doc.getElementsByTagName('measure').length, id).toBeGreaterThan(0);
    }
  });
});
