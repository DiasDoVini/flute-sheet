// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { analyzeScore, analyzeSheet } from '../src/score';
import { miniScoreXml } from '../src/reference';
import { noteName } from '../src/notes';

const xml = readFileSync('src/example.pt-BR.musicxml', 'utf-8');

async function loadSample() {
  const osmd = new OpenSheetMusicDisplay(document.createElement('div'), { autoResize: false });
  await osmd.load(xml);
  return analyzeSheet(osmd.Sheet);
}

describe('arquivo de exemplo lido pelo OSMD', () => {
  it('traz nome, MIDI e origem do acidente de cada nota, na ordem da partitura', async () => {
    const infos = [...(await loadSample()).values()];
    const rows = infos.map((i) => `${i.measure}:${noteName(i.pitch)}:${i.midi}:${i.origin.kind}${'cancels' in i.origin && i.origin.cancels ? '(' + i.origin.cancels + ')' : ''}`);

    expect(rows).toEqual([
      // c1: Ré menor, tudo natural
      '1:D4:62:natural', '1:E4:64:natural', '1:F4:65:natural', '1:G4:67:natural',
      // c2: Si♭ vem da armadura
      '2:A4:69:natural', '2:B♭4:70:key', '2:A4:69:natural',
      // c3: bequadro cancela a armadura, continua valendo, bemol volta escrito
      '3:B4:71:written(key)', '3:C5:72:natural', '3:B4:71:carried', '3:B♭4:70:written(earlier)',
      // c4: Dó♯ escrito, Ré natural, Dó♯ ainda valendo, bequadro cancela
      '4:C♯5:73:written', '4:D5:74:natural', '4:C♯5:73:carried', '4:C5:72:written(earlier)',
      // c5: Ré maior: Fá♯ vem da armadura; Fá bequadro cancela a armadura
      '5:F♯4:66:key', '5:A4:69:natural', '5:F4:65:written(key)',
      // c6: sincope
      '6:E4:64:natural', '6:F♯4:66:key', '6:G4:67:natural',
      // c7 e c8: ligadura de valor
      '7:B4:71:natural', '7:A4:69:natural', '8:A4:69:tied',
    ]);
  });

  it('a armadura muda do compasso 4 para o 5', async () => {
    const infos = [...(await loadSample()).values()];
    expect(infos.find((i) => i.measure === 2)!.fifths).toBe(-1);
    expect(infos.find((i) => i.measure === 5)!.fifths).toBe(2);
  });
});

describe('figuras, sinais e contexto de cada compasso', () => {
  async function analyzeSample() {
    const osmd = new OpenSheetMusicDisplay(document.createElement('div'), { autoResize: false });
    await osmd.load(xml);
    return analyzeScore(osmd.Sheet);
  }

  it('figura, pontos e sinais de cada nota', async () => {
    const { notes } = await analyzeSample();
    const rows = [...notes.values()].map((i) =>
      `${i.figure.type}${'.'.repeat(i.figure.dots)}${i.marks.length ? '[' + i.marks.map((m) => ('id' in m ? m.id : m.kind)).join(',') + ']' : ''}`);
    expect(rows).toEqual([
      'eighth.[slur]', '16th', 'eighth', 'eighth',
      'quarter', 'eighth', 'eighth',
      'eighth', 'eighth', 'eighth', 'eighth',
      'eighth[staccato]', 'eighth[staccato]', 'eighth[accent]', 'eighth[tenuto]',
      'quarter', 'eighth', 'eighth',
      'eighth', 'quarter', 'eighth',
      'quarter', 'quarter[tie]', 'quarter',
    ]);
    const first = [...notes.values()][0];
    expect(first.figure.length).toBe(3 / 16);
    expect(first.time).toEqual({ beats: 2, beatType: 4 });
  });

  it('pausa final com fermata', async () => {
    const { rests } = await analyzeSample();
    const [rest] = [...rests.values()];
    expect(rest.measure).toBe(8);
    expect(rest.figure.type).toBe('quarter');
    expect(rest.wholeMeasure).toBe(false);
    expect(rest.marks).toEqual([{ kind: 'articulation', id: 'fermata' }]);
  });

  it('clave, armadura, modo e fórmula de compasso carregados até a próxima mudança', async () => {
    const { contexts } = await analyzeSample();
    expect(contexts.get('1|0')).toMatchObject({ clef: { sign: 'G', line: 2 }, fifths: -1, mode: 'minor', time: { beats: 2, beatType: 4 } });
    expect(contexts.get('4|0')).toMatchObject({ fifths: -1, mode: 'minor', time: { beats: 2, beatType: 4 } });
    expect(contexts.get('5|0')).toMatchObject({ fifths: 2, mode: 'major', time: { beats: 2, beatType: 4 } });
  });

  it('pautas de exemplo da referência abrem no OSMD', async () => {
    for (const id of ['figures', 'rests', 'dots', 'clefs', 'range'] as const) {
      const osmd = new OpenSheetMusicDisplay(document.createElement('div'), { autoResize: false });
      await osmd.load(miniScoreXml(id));
      const a = analyzeScore(osmd.Sheet);
      if (id === 'rests') expect(a.rests.size).toBe(15);
      if (id === 'range') {
        const names = [...a.notes.values()].map((i) => noteName(i.pitch));
        expect(names[0]).toBe('C4');
        expect(names.at(-1)).toBe('C7');
        expect(names).toHaveLength(22);
      }
      if (id === 'clefs') {
        expect([...a.notes.values()].map((i) => i.midi)).toEqual([60, 60, 60]);
        expect(a.contexts.get('2|0')!.clef).toMatchObject({ sign: 'F', line: 4 });
        expect(a.contexts.get('3|0')!.clef).toMatchObject({ sign: 'C', line: 3 });
      }
      if (id === 'dots') {
        const tuplets = [...a.notes.values()].filter((i) => i.figure.tuplet === 3);
        expect(tuplets).toHaveLength(6);
        expect(tuplets[0].figure.length).toBeCloseTo(1 / 12);
      }
    }
  });
});
