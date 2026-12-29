// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { OpenSheetMusicDisplay } from 'opensheetmusicdisplay';
import { beatUnit, buildTimeline, Sequencer, type TimelineItem } from '../src/timeline';

const xml = readFileSync('src/example.pt-BR.musicxml', 'utf-8');

async function sampleTimeline() {
  const osmd = new OpenSheetMusicDisplay(document.createElement('div'), { autoResize: false });
  await osmd.load(xml);
  return buildTimeline(osmd.Sheet, 0);
}

const of = <K extends TimelineItem['kind']>(items: TimelineItem[], kind: K) =>
  items.filter((i): i is Extract<TimelineItem, { kind: K }> => i.kind === kind);

describe('linha do tempo do exemplo', () => {
  it('uma marca de cursor por nota/pausa e um som por nota (a ligada emenda)', async () => {
    const { items, end } = await sampleTimeline();
    expect(of(items, 'mark')).toHaveLength(25);
    const notes = of(items, 'note');
    expect(notes).toHaveLength(23);
    const tied = notes.at(-1)!.ev;
    expect(tied.midi).toBe(69);
    expect(tied.length).toBe(0.5); // semínima + semínima ligada
    expect(end).toBe(4); // 8 compassos de 2/4
  });

  it('metrônomo: 2 tempos por compasso, o primeiro forte', async () => {
    const beats = of((await sampleTimeline()).items, 'beat');
    expect(beats).toHaveLength(16);
    expect(beats.slice(0, 3).map((b) => [b.t, b.strong])).toEqual([[0, true], [0.25, false], [0.5, true]]);
  });

  it('articulação muda quanto da nota soa', async () => {
    const notes = of((await sampleTimeline()).items, 'note').map((n) => n.ev);
    // compasso 1: ligadura de expressão do Ré ao Sol
    expect(notes.slice(0, 4).map((e) => [e.sound, e.legato])).toEqual([[1, false], [1, true], [1, true], [0.92, true]]);
    expect(notes[0].length).toBe(3 / 16); // colcheia pontuada
    // compasso 4: staccato, staccato, acento, tenuto
    expect(notes.slice(11, 15).map((e) => e.sound)).toEqual([0.5, 0.5, 0.92, 1]);
    expect(notes[13].accent).toBe(true);
  });

  it('fermata na pausa final segura o tempo', async () => {
    const holds = of((await sampleTimeline()).items, 'hold');
    expect(holds).toEqual([expect.objectContaining({ t: 4, amount: 0.1875 })]);
  });

  it('andamento de 72 semínimas por minuto', async () => {
    const tl = await sampleTimeline();
    const seq = new Sequencer(tl.items, 0, null);
    const out: { kind: string; time: number; duration?: number }[] = [];
    for (let s = seq.next(); s; s = seq.next()) out.push({ kind: s.item.kind, time: s.time, duration: s.duration });
    const notes = out.filter((o) => o.kind === 'note');
    expect(notes[0].time).toBe(0);
    expect(notes[0].duration).toBeCloseTo(0.625); // 3/16 de semibreve a 0,3 semibreve/s
    expect(notes[1].time).toBeCloseTo(0.625);
    expect(out.at(-1)!.kind).toBe('end');
    // 4 semibreves a 0,3/s + a fermata (0,1875 / 0,3)
    expect(out.at(-1)!.time).toBeCloseTo(4 / 0.3 + 0.1875 / 0.3);
  });

  it('contagem de um compasso antes e começo no meio da peça', async () => {
    const tl = await sampleTimeline();
    const seq = new Sequencer(tl.items, 0.5, { beats: 2, beatType: 4 });
    const first = [seq.next()!, seq.next()!, seq.next()!, seq.next()!];
    expect(first.map((s) => [s.item.kind, s.countIn])).toEqual([['beat', true], ['beat', true], ['beat', false], ['mark', false]]);
    expect(first[0].time).toBe(0);
    expect(first[1].time).toBeCloseTo(60 / 72);
    expect(first[2].time).toBeCloseTo(120 / 72); // primeiro tempo do compasso 2
    expect((first[3].item as { t: number }).t).toBe(0.5);
  });
});

describe('sequenciador', () => {
  const items: TimelineItem[] = [
    { kind: 'note', t: 0, bpm: 60, ev: { start: 0, length: 0.25, sound: 1, midi: 60, legato: false, accent: false, hold: 0 } },
    { kind: 'note', t: 0.25, bpm: 60, ev: { start: 0.25, length: 0.25, sound: 0.5, midi: 62, legato: false, accent: false, hold: 0.1875 } },
    { kind: 'hold', t: 0.5, bpm: 60, amount: 0.1875 },
    { kind: 'note', t: 0.5, bpm: 120, ev: { start: 0.5, length: 0.25, sound: 1, midi: 64, legato: false, accent: false, hold: 0 } },
    { kind: 'end', t: 0.75, bpm: 120 },
  ];

  it('converte para segundos, com fermata e mudança de andamento', () => {
    const seq = new Sequencer(items, 0, null);
    const times = [];
    for (let s = seq.next(); s; s = seq.next()) times.push([s.item.kind, +s.time.toFixed(3), s.duration && +s.duration.toFixed(3)]);
    expect(times).toEqual([
      ['note', 0, 1], // semínima a 60 = 1 s
      ['note', 1, 0.875], // staccato: metade de (1 + 0,75 da fermata)
      ['hold', 2.75, undefined],
      ['note', 2.75, 0.5], // a 120, semínima = 0,5 s
      ['end', 3.25, undefined],
    ]);
  });

  it('o andamento ajustado vale a partir do próximo item', () => {
    const seq = new Sequencer(items, 0, null);
    seq.next();
    seq.factor = 0.5;
    expect(seq.next()!.time).toBe(2); // o intervalo até a 2ª nota já sai na metade do andamento
  });

  it('unidade do metrônomo', () => {
    expect(beatUnit({ beats: 4, beatType: 4 })).toBe(0.25);
    expect(beatUnit({ beats: 6, beatType: 8 })).toBe(0.375);
    expect(beatUnit({ beats: 2, beatType: 2 })).toBe(0.5);
  });
});
