import { afterEach, describe, expect, it } from 'vitest';
import en from '../src/locales/en';
import ptBR from '../src/locales/pt-BR';
import guideEn from '../src/guide.en.json';
import guidePt from '../src/guide.pt-BR.json';
import referenceEn from '../src/reference.en.json';
import referencePt from '../src/reference.pt-BR.json';
import registersEn from '../src/registers.en.json';
import registersPt from '../src/registers.pt-BR.json';
import { DEFAULT_LANG, getLang, setLang, t } from '../src/i18n';
import { amount, describeDuration, explainChord, explainElement, explainText, figureLine, figureName, keyNames } from '../src/guide';
import { describeKey, describeOrigin, noteNameSpoken, registerOf } from '../src/notes';
import { describeFingering, getFingering } from '../src/fingerings';
import { referenceSections, keyTableRows } from '../src/reference';
import { registerGuide, registerMeters } from '../src/registers';
import { describeItem } from '../src/library';

afterEach(() => setLang('pt-BR', false));

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

/** Every dotted path of a JSON tree, plus the array lengths, so both languages must have the same shape. */
function shape(node: unknown, path = ''): string[] {
  if (Array.isArray(node)) return [`${path}[${node.length}]`, ...node.flatMap((n, i) => shape(n, `${path}[${i}]`))];
  if (node && typeof node === 'object') {
    return Object.entries(node).flatMap(([k, v]) => shape(v, path ? `${path}.${k}` : k));
  }
  return [path];
}

describe('catálogo de mensagens', () => {
  it('inglês é o idioma padrão', () => {
    expect(DEFAULT_LANG).toBe('en');
  });

  it('as duas línguas têm as mesmas chaves e os mesmos {marcadores}', () => {
    expect(Object.keys(ptBR).sort()).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(placeholders(ptBR[key]), key).toEqual(placeholders(en[key]));
      expect(en[key].trim(), key).not.toBe('');
    }
  });

  it('JSON de conteúdo: mesma estrutura em inglês e português', () => {
    for (const [a, b] of [[guideEn, guidePt], [referenceEn, referencePt], [registersEn, registersPt]] as const) {
      expect(shape(a)).toEqual(shape(b));
    }
    // termos italianos (match) e referências ("ref") são os mesmos nos dois idiomas
    expect(guideEn.words.map((w) => w.match)).toEqual(guidePt.words.map((w) => w.match));
    const refs = (r: typeof referencePt) => r.sections.flatMap((s) => s.items.map((i) => ('ref' in i ? i.ref : null)));
    expect(refs(referenceEn)).toEqual(refs(referencePt));
  });

  it('textos em inglês não têm resto de português acentuado', () => {
    const text = JSON.stringify([guideEn, referenceEn, registersEn, en]);
    expect(text).not.toMatch(/[ãõçêô]/i);
  });
});

describe('idioma', () => {
  it('t() troca de idioma e substitui marcadores', () => {
    setLang('en', false);
    expect(getLang()).toBe('en');
    expect(t('common.close')).toBe('Close');
    expect(t('note.measure', { n: 3 })).toBe('measure 3');
    setLang('pt-BR', false);
    expect(t('note.measure', { n: 3 })).toBe('compasso 3');
  });
});

describe('conteúdo em inglês', () => {
  it('notas, armaduras e origem do acidente', () => {
    setLang('en', false);
    expect(noteNameSpoken({ step: 'B', alter: -1, octave: 4 })).toBe('B flat 4');
    expect(noteNameSpoken({ step: 'C', alter: 1, octave: 5 })).toBe('C sharp 5');
    expect(describeKey(0)).toBe('key signature with no changes');
    expect(describeKey(-1)).toBe('key signature of 1 flat (B♭)');
    expect(describeKey(2)).toBe('key signature of 2 sharps (F♯, C♯)');
    expect(keyNames(-3)).toEqual({ major: 'E♭ major', minor: 'C minor' });
    const o = describeOrigin({ kind: 'key', alter: -1 }, { step: 'B', alter: -1, octave: 4 }, -1);
    expect(o.badge).toBe('armadura');
    expect(o.label).toBe('key sig.');
    expect(o.text).toBe('B♭ — flat from the key signature of 1 flat (B♭).');
    expect(registerOf(60).label).toBe('low register');
  });

  it('figuras e durações', () => {
    setLang('en', false);
    const t24 = { beats: 2, beatType: 4 };
    const t68 = { beats: 6, beatType: 8 };
    expect(figureName({ type: 'quarter', dots: 0 })).toBe('quarter note');
    expect(figureName({ type: 'half', dots: 1 })).toBe('dotted half note');
    expect(figureName({ type: '16th', dots: 0 }, true)).toBe('16th rest');
    expect(amount(1, 'beat', 'beats')).toBe('1 beat');
    expect(amount(0.5, 'beat', 'beats')).toBe('½ beat');
    expect(amount(1.5, 'beat', 'beats')).toBe('1½ beats');
    expect(amount(0.25, 'beat', 'beats')).toBe('¼ beat');
    expect(describeDuration({ type: 'eighth', dots: 0, tuplet: null }, t24)).toBe('lasts ½ beat in 2/4');
    expect(describeDuration({ type: 'quarter', dots: 1, tuplet: null }, t68)).toBe('lasts 3 eighth notes (1 beat) in 6/8');
    expect(figureLine({ type: 'eighth', dots: 1, tuplet: null }, t24)).toBe('Dotted eighth note: lasts ¾ beat in 2/4.');
  });

  it('cartões do guia', () => {
    setLang('en', false);
    const sol = explainElement({ kind: 'clef', sign: 'G', line: 2, octave: 0 })[0];
    expect(sol.title).toBe('Treble clef (G clef)');
    const dm = explainElement({ kind: 'key', fifths: -1, mode: 'minor', courtesy: false, previous: null })[0];
    expect(dm.text).toContain('Key: D minor (relative: F major).');
    expect(dm.text).toContain('B → B♭');
    const time = explainElement({ kind: 'time', time: { beats: 6, beatType: 8 }, symbol: null })[0];
    expect(time.text).toBe('Compound duple time: 6 eighth notes per measure, grouped into 2 beats of 3. Each beat is one dotted quarter note.');
    expect(explainElement({ kind: 'time', time: { beats: 3, beatType: 4 }, symbol: null })[0].text)
      .toBe('Triple time: 3 beats per measure; each beat is one quarter note.');
    const rest = explainElement({ kind: 'rest', figure: { type: 'quarter', dots: 0, tuplet: null }, time: { beats: 2, beatType: 4 }, wholeMeasure: false, measure: 1, marks: [] })[0];
    expect(rest.title).toBe('Quarter rest');
    expect(rest.text).toContain('The quarter rest lasts 1 beat in 2/4.');
    expect(explainText('D.S. al Coda').map((c) => c.title)).toEqual(['D.S. (dal segno)', 'al Coda']);
    expect(explainText('p subito').map((c) => c.title)).toEqual(['p (piano)', 'subito']);
    expect(explainText('with soul')[0].title).toBe('Written instruction');
    expect(explainChord('Am')!.text).toMatch(/^A minor\./);
    expect(explainChord('Bb/D')!.text).toMatch(/^B♭ major, with D in the bass\./);
    expect(explainChord('Cmaj7')!.text).toMatch(/^C major with a major seventh\./);
  });

  it('referência, registros e dedilhados', () => {
    setLang('en', false);
    const sections = referenceSections();
    expect(sections[0].title).toBe('Note names');
    expect(sections.find((s) => s.id === 'claves')!.items[0].title).toBe('Treble clef');
    expect(sections.find((s) => s.id === 'ponto')!.items[1].title).toBe('Tie');
    expect(keyTableRows()[7]).toMatchObject({ label: 'none', major: 'C major', minor: 'A minor' });
    expect(keyTableRows()[6]).toMatchObject({ label: '1 flat (B♭)', major: 'F major', minor: 'D minor' });
    expect(registerGuide('grave').title).toBe('Low register');
    expect(registerMeters('grave').find((m) => m.id === 'speed')).toMatchObject({ label: 'Air speed', value: 'slow' });
    expect(describeFingering(getFingering(67)!.main)).toBe('Left hand: thumb on the B key, finger 1, finger 2, finger 3. Right hand: pinky on E♭.');
    expect(getFingering(66)!.alts[0].label).toBe('Alternate F♯ (right middle finger)');
  });

  it('datas da biblioteca seguem o idioma', () => {
    const item = { id: 'x', name: 'x', ext: 'mxl' as const, size: 2048, modified: Date.UTC(2026, 0, 15, 12) };
    setLang('en', false);
    expect(describeItem(item, 'en')).toMatch(/^mxl · 2 KB · saved on Jan 15, 2026$/);
    setLang('pt-BR', false);
    expect(describeItem(item, 'pt-BR')).toMatch(/^mxl · 2 KB · salva em 15 de jan\.? de 2026$/);
  });
});
