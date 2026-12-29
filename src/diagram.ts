import { t } from './i18n';
import { describeFingering, type Fingering } from './fingerings';
import type { Register } from './notes';

/**
 * Diagrama simplificado da flauta: corpo na horizontal, cabeça à esquerda.
 * Círculo cheio = apertado/tampado. Círculo vazio = aberto/solto.
 * As cores vêm de variáveis CSS (ver style.css), então funciona nos dois temas.
 * As chaves apertadas ficam na cor do registro (grave, médio, agudo).
 */

const W = 360;
const H = 150;
const BODY_Y = 62;

const LEFT_X = [52, 88, 124];
const RIGHT_X = [196, 232, 268];

function key(x: number, y: number, r: number, on: boolean, label: string, cls = ''): string {
  return (
    `<g class="k ${on ? 'on' : 'off'} ${cls}">` +
    `<circle cx="${x}" cy="${y}" r="${r}"/>` +
    `<text x="${x}" y="${y}" dy="0.35em">${label}</text>` +
    `</g>`
  );
}

/** Flauta sem nenhuma chave apertada. */
const IDLE: Fingering = { thumb: null, left: [false, false, false], gSharp: false, right: [false, false, false], pinky: null };

export function renderFingeringSVG(fg: Fingering, title = t('fg.titleDefault'), register?: Register['id']): string {
  return svg(fg, register ? `reg-${register}` : '', title, describeFingering(fg));
}

/** Flauta apagada, só para guardar o lugar do diagrama (pausa, sem nota, sem dedilhado). */
export function renderIdleFluteSVG(): string {
  return svg(IDLE, 'idle', '', '');
}

function svg(fg: Fingering, cls: string, title: string, desc: string): string {
  const parts: string[] = [];

  // corpo da flauta
  parts.push(`<rect class="body" x="12" y="${BODY_Y - 9}" width="336" height="18" rx="9"/>`);
  // cabeça (bocal)
  parts.push(`<rect class="head" x="12" y="${BODY_Y - 9}" width="22" height="18" rx="9"/>`);

  // rótulos das mãos
  parts.push(`<text class="hand" x="88" y="26" text-anchor="middle">${t('fg.leftHand')}</text>`);
  parts.push(`<text class="hand" x="232" y="26" text-anchor="middle">${t('fg.rightHand')}</text>`);

  // furos principais
  LEFT_X.forEach((x, i) => parts.push(key(x, BODY_Y, 15, fg.left[i], String(i + 1))));
  RIGHT_X.forEach((x, i) => parts.push(key(x, BODY_Y, 15, fg.right[i], String(i + 1))));

  // polegar esquerdo (fica atrás da flauta; desenhado embaixo)
  const thumbLabel = fg.thumb === 'Bb' ? 'B♭' : 'B';
  parts.push(key(70, 118, 13, fg.thumb !== null, thumbLabel, 'thumb'));
  parts.push(`<text class="cap" x="70" y="142" text-anchor="middle">${t('fg.thumb')}</text>`);

  // mindinho esquerdo: Sol♯
  parts.push(key(160, 104, 11, fg.gSharp, 'G♯', 'small'));
  parts.push(`<text class="cap" x="160" y="132" text-anchor="middle">${t('fg.pinky')}</text>`);

  // mindinho direito: Mi♭, Dó♯ e Dó (pé da flauta)
  parts.push(key(214, 104, 11, fg.pinky === 'Eb', 'E♭', 'small'));
  parts.push(key(248, 104, 11, fg.pinky === 'C#', 'C♯', 'small'));
  parts.push(key(282, 104, 11, fg.pinky === 'C', 'C', 'small'));
  parts.push(`<text class="cap" x="248" y="132" text-anchor="middle">${t('fg.rightPinky')}</text>`);

  const a11y = title ? `role="img" aria-label="${title}. ${desc}"` : 'aria-hidden="true"';
  return (
    `<svg class="fingering ${cls}" viewBox="0 0 ${W} ${H}" ${a11y} xmlns="http://www.w3.org/2000/svg">` +
    (title ? `<title>${title}</title>` : '') +
    parts.join('') +
    `</svg>`
  );
}
