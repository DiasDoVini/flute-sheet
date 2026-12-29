import { describe, expect, it } from 'vitest';
import { harmonics, REGISTER_IDS, registerGuide, registerIllustrationSVG, registerMeters } from '../src/registers';
import { registerOf } from '../src/notes';

describe('guia dos registros', () => {
  it('cada registro tem passos, erros com causa e correção, e sons dentro do próprio registro', () => {
    for (const id of REGISTER_IDS) {
      const g = registerGuide(id);
      expect(g.steps.length, id).toBeGreaterThanOrEqual(3);
      expect(g.errors.length, id).toBeGreaterThanOrEqual(3);
      for (const e of g.errors) {
        expect(e.symptom && e.cause && e.fix, `${id}: ${e.symptom}`).toBeTruthy();
      }
      expect(registerOf(g.sounds.long).id, `${id}: nota longa`).toBe(id);
      // a escala começa no registro (a última nota pode ser o Dó de cima)
      expect(registerOf(g.sounds.scale[0]).id, `${id}: escala`).toBe(id);
    }
  });

  it('harmônicos do Dó grave: Dó4, Dó5, Sol5, Dó6', () => {
    expect(harmonics().notes).toEqual([60, 72, 79, 84]);
  });

  it('medidores vão do grave ao agudo na direção certa', () => {
    const level = (id: 'grave' | 'medio' | 'agudo', label: string) => registerMeters(id).find((m) => m.label === label)!.level;
    expect(level('grave', 'Abertura dos lábios')).toBeGreaterThan(level('agudo', 'Abertura dos lábios'));
    expect(level('grave', 'Velocidade do ar')).toBeLessThan(level('agudo', 'Velocidade do ar'));
    expect(level('grave', 'Lábio cobrindo o bocal')).toBeGreaterThan(level('agudo', 'Lábio cobrindo o bocal'));
    expect(registerMeters('grave').find((m) => m.label === 'Velocidade do ar')!.value).toBe('lenta');
  });

  it('ilustração: jato de ar mais fino e abertura menor no agudo', () => {
    const width = (svg: string) => Number(/class="jet"[^>]*stroke-width="([\d.]+)"/.exec(svg)![1]);
    const mouth = (svg: string) => Number(/class="mouth"[^>]*rx="([\d.]+)"/.exec(svg)![1]);
    const grave = registerIllustrationSVG('grave', 'Esquema');
    const agudo = registerIllustrationSVG('agudo');
    expect(width(grave)).toBeGreaterThan(width(agudo));
    expect(mouth(grave)).toBeGreaterThan(mouth(agudo));
    expect(grave).toContain('role="img"');
    expect(agudo).toContain('aria-hidden="true"');
  });
});
