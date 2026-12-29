/**
 * Guia dos registros da flauta: como fazer cada um, erros comuns e sons de
 * referência (textos em registers.en.json e registers.pt-BR.json) e as ilustrações em SVG.
 *
 * As ilustrações são esquemas: lábios e bocal vistos de lado, com o jato de
 * ar indo até a aresta do orifício, e a abertura dos lábios vista de frente.
 * O que muda entre os registros (abertura, velocidade, direção, cobertura)
 * vem de LEVELS, para os desenhos e os medidores dizerem a mesma coisa.
 */
import dataEn from './registers.en.json';
import dataPt from './registers.pt-BR.json';
import { pick, t } from './i18n';
import type { Register } from './notes';

type RegistersData = typeof dataPt;
const dataByLang: Record<'en' | 'pt-BR', RegistersData> = { en: dataEn as unknown as RegistersData, 'pt-BR': dataPt };
const data = (): RegistersData => pick(dataByLang);

export type RegisterId = Register['id'];
export const REGISTER_IDS: RegisterId[] = ['grave', 'medio', 'agudo'];

export interface RegisterError {
  symptom: string;
  cause: string;
  fix: string;
}

export interface RegisterGuide {
  id: RegisterId;
  title: string;
  range: string;
  summary: string;
  image: string;
  steps: string[];
  errors: RegisterError[];
  sounds: { long: number; scale: number[] };
}

export function registerGuide(id: RegisterId): RegisterGuide {
  return { id, ...data().registers[id] };
}

export const registersIntro = (): string => data().intro;
export const registersDisclaimer = (): string => data().disclaimer;
export const registerLevers = (): { title: string; text: string }[] => data().levers;
export const harmonics = (): { title: string; text: string; notes: number[] } => data().harmonics;

/** Nível de 1 a 3 de cada "alavanca" do sopro, por registro. */
interface Levels {
  aperture: 1 | 2 | 3;
  speed: 1 | 2 | 3;
  direction: 1 | 2 | 3;
  coverage: 1 | 2 | 3;
}

const LEVELS: Record<RegisterId, Levels> = {
  grave: { aperture: 3, speed: 1, direction: 1, coverage: 3 },
  medio: { aperture: 2, speed: 2, direction: 2, coverage: 2 },
  agudo: { aperture: 1, speed: 3, direction: 3, coverage: 1 },
};

export interface Meter {
  /** Qual alavanca: aperture, speed, direction ou coverage */
  id: 'aperture' | 'speed' | 'direction' | 'coverage';
  label: string;
  value: string;
  /** 1 a 3: quantos pontos acesos no medidor */
  level: number;
}

/** Medidores do sopro, com o mesmo vocabulário das ilustrações. */
export function registerMeters(id: RegisterId): Meter[] {
  const l = LEVELS[id];
  const meter = (key: Meter['id']): Meter => ({
    id: key,
    label: t(`meter.${key}`),
    value: t(`meter.${key}.${l[key]}` as 'meter.aperture.1'),
    level: l[key],
  });
  return [meter('aperture'), meter('speed'), meter('direction'), meter('coverage')];
}

// ---------------------------------------------------------------------------
// Ilustração
// ---------------------------------------------------------------------------

const W = 230;
const H = 156;
const PLATE_Y = 80; // topo da placa do bocal (onde o lábio de baixo se apoia)
const HOLE_L = 74; // borda do orifício do lado dos lábios
const HOLE_R = 106; // aresta onde o ar bate
const MOUTH_Y = 66; // altura da abertura entre os lábios

/** Lábios e bocal de lado + abertura de frente, para um registro. */
export function registerIllustrationSVG(id: RegisterId, title = ''): string {
  const l = LEVELS[id];
  // quanto mais grave, mais o lábio de baixo avança sobre o orifício
  const lowFront = HOLE_L + [2, 6, 10][l.coverage - 1];
  const upFront = lowFront - 2;
  // perfil do rosto, olhando para a direita: testa, nariz, lábios, queixo
  const face =
    `M0 0 H34 C38 10 40 18 44 26 L62 44 Q64 48 58 50 L52 52 ` +
    `Q${upFront - 6} 52 ${upFront} ${MOUTH_Y - 4} Q${upFront} ${MOUTH_Y - 1} ${upFront - 4} ${MOUTH_Y - 1} ` +
    `L${lowFront - 6} ${MOUTH_Y + 1} Q${lowFront + 1} ${MOUTH_Y + 2} ${lowFront} ${MOUTH_Y + 8} ` +
    `Q${lowFront - 2} ${PLATE_Y} ${lowFront - 12} ${PLATE_Y} L50 ${PLATE_Y} ` +
    `Q46 ${PLATE_Y + 14} 54 104 Q50 122 30 128 L0 128 Z`;
  const upperLip = `M52 52 Q${upFront - 6} 52 ${upFront} ${MOUTH_Y - 4} Q${upFront} ${MOUTH_Y - 1} ${upFront - 4} ${MOUTH_Y - 1} L50 ${MOUTH_Y - 1} Z`;
  const lowerLip = `M50 ${MOUTH_Y + 1} L${lowFront - 6} ${MOUTH_Y + 1} Q${lowFront + 1} ${MOUTH_Y + 2} ${lowFront} ${MOUTH_Y + 8} Q${lowFront - 2} ${PLATE_Y} ${lowFront - 12} ${PLATE_Y} L50 ${PLATE_Y} Z`;

  // jato de ar: sai entre os lábios e vai até a aresta, mais para dentro (grave) ou mais rente (agudo)
  const jet = [2.5, 3.8, 5.5][l.aperture - 1];
  const start = { x: upFront - 1, y: MOUTH_Y };
  const target = { x: HOLE_R, y: PLATE_Y + [8, 4, 1][l.direction - 1] };
  const ang = Math.atan2(target.y - start.y, target.x - start.x);
  const tip = { x: target.x - 2 * Math.cos(ang), y: target.y - 2 * Math.sin(ang) };
  const head = (x: number, y: number, a: number, sz: number) =>
    `${x},${y} ${x - sz * Math.cos(a - 0.5)},${y - sz * Math.sin(a - 0.5)} ${x - sz * Math.cos(a + 0.5)},${y - sz * Math.sin(a + 0.5)}`;
  // velocidade: tracinhos mais curtos e juntos = ar mais rápido
  const dash = ['7 4', '5 3', '3 2.5'][l.speed - 1];

  // abertura dos lábios vista de frente
  const fx = 184;
  const fy = 30;
  const [orx, ory] = [[6, 1.8], [9, 2.8], [12, 4]][l.aperture - 1];

  const a11y = title ? `role="img" aria-label="${title}"` : 'aria-hidden="true"';
  return (
    `<svg class="reg-art reg-${id}" viewBox="0 0 ${W} ${H}" ${a11y} xmlns="http://www.w3.org/2000/svg">` +
    (title ? `<title>${title}</title>` : '') +
    `<path class="face" d="${face}"/>` +
    `<path class="lip" d="${upperLip}"/><path class="lip" d="${lowerLip}"/>` +
    // bocal: placa, paredes do orifício e o tubo em corte
    `<path class="tube" d="M${HOLE_L} ${PLATE_Y + 8} A30 30 0 1 0 ${HOLE_R} ${PLATE_Y + 8}"/>` +
    `<path class="metal" d="M48 ${PLATE_Y + 1} H${HOLE_L} V${PLATE_Y + 8} M${HOLE_R} ${PLATE_Y + 8} V${PLATE_Y + 1} H150"/>` +
    `<circle class="edge" cx="${HOLE_R}" cy="${PLATE_Y + 1}" r="2.5"/>` +
    `<line class="jet" x1="${start.x}" y1="${start.y}" x2="${tip.x}" y2="${tip.y}" stroke-width="${jet}" stroke-dasharray="${dash}"/>` +
    `<polygon class="jet-head" points="${head(tip.x, tip.y, ang, 7)}"/>` +
    // na aresta o ar se divide: parte entra no tubo, parte sai
    `<path class="split" d="M${HOLE_R - 1} ${PLATE_Y + 4} q-1 9 -7 16 M${HOLE_R + 2} ${PLATE_Y - 1} q7 -3 14 -11"/>` +
    `<ellipse class="lip" cx="${fx}" cy="${fy}" rx="26" ry="11"/>` +
    `<ellipse class="mouth" cx="${fx}" cy="${fy}" rx="${orx}" ry="${ory}"/>` +
    // legendas
    `<text class="cap" x="${fx}" y="${fy + 24}" text-anchor="middle">${t('illus.mouth')}</text>` +
    `<text class="cap" x="${upFront + 6}" y="${MOUTH_Y - 12}">${t('illus.lips')}</text>` +
    `<text class="cap" x="${(start.x + target.x) / 2 + 2}" y="${(start.y + target.y) / 2 - 6}">${t('illus.air')}</text>` +
    `<text class="cap" x="${HOLE_R + 18}" y="${PLATE_Y - 6}">${t('illus.edge')}</text>` +
    `<text class="cap" x="${HOLE_R + 8}" y="${PLATE_Y + 15}">${t('illus.plate')}</text>` +
    `<text class="cap" x="${(HOLE_L + HOLE_R) / 2}" y="${PLATE_Y + 42}" text-anchor="middle">${t('illus.tube')}</text>` +
    `</svg>`
  );
}
