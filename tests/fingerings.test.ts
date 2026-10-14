import { describe, expect, it } from 'vitest';
import { describeFingering, FINGERINGS, FLUTE_MAX_MIDI, FLUTE_MIN_MIDI, getFingering, rangeStatus } from '../src/fingerings';
import { renderFingeringSVG, renderIdleFluteSVG } from '../src/diagram';

describe('tabela de dedilhados', () => {
  it('cobre todas as notas cromáticas de C4 a C♯6 sem buracos', () => {
    for (let m = FLUTE_MIN_MIDI; m <= FLUTE_MAX_MIDI; m++) expect(getFingering(m), `MIDI ${m}`).not.toBeNull();
    expect(Object.keys(FINGERINGS).length).toBe(FLUTE_MAX_MIDI - FLUTE_MIN_MIDI + 1);
  });

  it('não existe dedilhado fora da extensão cadastrada', () => {
    expect(getFingering(59)).toBeNull();
    expect(getFingering(86)).toBeNull();
    expect(rangeStatus(59)).toBe('below');
    expect(rangeStatus(86)).toBe('above');
    expect(rangeStatus(70)).toBe('ok');
  });

  it('dedilhados conferidos nas fontes (spot checks)', () => {
    const t = (m: number) => describeFingering(getFingering(m)!.main);
    expect(t(62)).toBe('Mão esquerda: polegar na chave de Si, dedo 1, dedo 2, dedo 3. Mão direita: dedo 1, dedo 2, dedo 3.'); // D4
    expect(t(67)).toBe('Mão esquerda: polegar na chave de Si, dedo 1, dedo 2, dedo 3. Mão direita: mindinho em Mi♭.');          // G4
    expect(t(71)).toBe('Mão esquerda: polegar na chave de Si, dedo 1. Mão direita: mindinho em Mi♭.');                           // B4
    expect(getFingering(70)!.main.right[0]).toBe(true);                                                                           // Si♭ "um e um"
    expect(getFingering(70)!.alts.length).toBe(1);
    expect(getFingering(66)!.alts.length).toBe(1);                                                                                // Fá♯ alternativo
  });

  it('D4 e Mi♭4 diferem só pelo mindinho direito', () => {
    const d = getFingering(62)!.main;
    const eb = getFingering(63)!.main;
    expect({ ...d, pinky: null }).toEqual({ ...eb, pinky: null });
    expect(d.pinky).toBeNull();
    expect(eb.pinky).toBe('Eb');
  });

  it('segunda oitava reaproveita a primeira de E até Si', () => {
    for (let m = 64; m <= 71; m++) expect(FINGERINGS[m + 12].main).toEqual(FINGERINGS[m].main);
  });

  it('Ré5 levanta o indicador esquerdo em relação a Ré4', () => {
    expect(getFingering(74)!.main.left).toEqual([false, true, true]);
    expect(getFingering(62)!.main.left).toEqual([true, true, true]);
  });

  it('enarmônicos compartilham o dedilhado (mesmo MIDI)', () => {
    expect(getFingering(68)).toBe(getFingering(68)); // Sol♯4 = Lá♭4
    expect(getFingering(68)!.main.gSharp).toBe(true);
  });
});

describe('diagrama SVG', () => {
  const count = (svg: string, cls: string) => (svg.match(new RegExp(`class="k ${cls}`, 'g')) ?? []).length;

  it('desenha 11 chaves e marca as apertadas', () => {
    const svg = renderFingeringSVG(getFingering(62)!.main); // D4: 6 furos + polegar
    expect(count(svg, 'on')).toBe(7);
    expect(count(svg, 'off')).toBe(11 - 7);
    expect(svg).toContain('role="img"');
    expect(svg).toContain('aria-label');
  });

  it('chaves na cor do registro', () => {
    expect(renderFingeringSVG(getFingering(62)!.main, 'Ré4', 'grave')).toContain('class="fingering reg-grave"');
    expect(renderFingeringSVG(getFingering(84)!.main, 'Dó6', 'agudo')).toContain('class="fingering reg-agudo"');
  });

  it('flauta apagada guarda o lugar, sem chave apertada e escondida do leitor de tela', () => {
    const svg = renderIdleFluteSVG();
    expect(count(svg, 'on')).toBe(0);
    expect(count(svg, 'off')).toBe(11);
    expect(svg).toContain('class="fingering idle"');
    expect(svg).toContain('aria-hidden="true"');
  });

  it('Si♭ pelo polegar mostra B♭ na chave do polegar', () => {
    const svg = renderFingeringSVG(getFingering(70)!.alts[0].fingering);
    expect(svg).toContain('B♭');
  });
});
