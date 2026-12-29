/**
 * Menu de referência (?): textos de reference.en.json / reference.pt-BR.json, tabela de armaduras e
 * pautas de exemplo em MusicXML (desenhadas pelo próprio OSMD, clicáveis).
 */
import referenceEn from './reference.en.json';
import referencePt from './reference.pt-BR.json';
import { guideTexts, keyNames, type GuideCard } from './guide';
import { pick, t } from './i18n';
import { describeKeyShort } from './notes';

const referenceData = { en: referenceEn, 'pt-BR': referencePt };

export interface RefSection {
  id: string;
  title: string;
  intro?: string;
  score?: MiniScoreId;
  keyTable?: boolean;
  /** Seção com conteúdo próprio, montado pela interface (ex.: guia dos registros) */
  custom?: 'registers';
  items: GuideCard[];
}

export type MiniScoreId = 'figures' | 'rests' | 'dots' | 'clefs' | 'range';

type RawItem = { title?: string; symbol?: string; text?: string; more?: string; ref?: string };

/**
 * Busca um texto em guide.*.json por caminho: "tie", "clefs.G2",
 * "articulations.staccato". Em "words.<x>", procura o termo cujo `match` tem <x>.
 */
export function resolveRef(path: string): GuideCard | null {
  const guide = guideTexts();
  const [head, ...rest] = path.split('.');
  const key = rest.join('.');
  if (head === 'words') {
    const w = guide.words.find((x) => x.match.includes(key));
    return w ? { title: w.title, text: w.text } : null;
  }
  let node: unknown = (guide as Record<string, unknown>)[head];
  if (key) node = (node as Record<string, unknown> | undefined)?.[key];
  if (!node || typeof node !== 'object' || !('text' in node)) return null;
  const n = node as GuideCard;
  return { title: n.title, symbol: n.symbol || undefined, text: n.text, more: n.more };
}

function resolveItem(raw: RawItem): GuideCard {
  const base = raw.ref ? resolveRef(raw.ref) : null;
  if (raw.ref && !base) throw new Error(`reference: missing reference "${raw.ref}"`);
  return {
    title: raw.title ?? base?.title ?? '',
    symbol: raw.symbol ?? base?.symbol,
    text: raw.text ?? base?.text ?? '',
    more: raw.more ?? base?.more,
  };
}

export function referenceSections(): RefSection[] {
  return pick(referenceData).sections.map((s) => ({
    id: s.id,
    title: s.title,
    intro: 'intro' in s ? s.intro : undefined,
    score: 'score' in s ? (s.score as MiniScoreId) : undefined,
    keyTable: 'keyTable' in s ? !!s.keyTable : false,
    custom: 'custom' in s ? (s.custom as 'registers') : undefined,
    items: (s.items as RawItem[]).map(resolveItem),
  }));
}

/** Linhas da tabela de armaduras, de 7 bemóis a 7 sustenidos. */
export function keyTableRows(): { fifths: number; label: string; major: string; minor: string }[] {
  const rows = [];
  for (let f = -7; f <= 7; f++) {
    const n = keyNames(f);
    const label = f === 0 ? t('keytable.none') : describeKeyShort(f);
    rows.push({ fifths: f, label, major: n.major, minor: n.minor });
  }
  return rows;
}

// ---------------------------------------------------------------------------
// Pautas de exemplo
// ---------------------------------------------------------------------------

type N = { step?: string; octave?: number; alter?: number; dur: number; type: string; dots?: number; extra?: string; pre?: string };

function noteXml(n: N): string {
  const dots = '<dot/>'.repeat(n.dots ?? 0);
  const body = n.step
    ? `<pitch><step>${n.step}</step>${n.alter ? `<alter>${n.alter}</alter>` : ''}<octave>${n.octave}</octave></pitch>`
    : '<rest/>';
  return `${n.pre ?? ''}<note>${body}<duration>${n.dur}</duration><type>${n.type}</type>${dots}${n.extra ?? ''}</note>`;
}

function scoreXml(divisions: number, measures: { attrs?: string; notes: N[] }[], time = '<time><beats>4</beats><beat-type>4</beat-type></time>'): string {
  const body = measures
    .map((m, i) => {
      const attrs = i === 0
        ? `<attributes><divisions>${divisions}</divisions><key><fifths>0</fifths></key>${time}<clef><sign>G</sign><line>2</line></clef></attributes>`
        : m.attrs ? `<attributes>${m.attrs}</attributes>` : '';
      return `<measure number="${i + 1}">${attrs}${m.notes.map(noteXml).join('')}</measure>`;
    })
    .join('');
  return (
    '<?xml version="1.0" encoding="UTF-8"?><score-partwise version="3.1">' +
    '<part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list>' +
    `<part id="P1">${body}</part></score-partwise>`
  );
}

const rep = (count: number, n: N): N[] => Array.from({ length: count }, () => ({ ...n }));
const B4 = { step: 'B', octave: 4 };

function rangeNotes(): N[] {
  const steps = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const out: N[] = [];
  for (let oct = 4; oct <= 6; oct++) for (const step of steps) out.push({ step, octave: oct, dur: 1, type: 'quarter' });
  out.push({ step: 'C', octave: 7, dur: 1, type: 'quarter' });
  return out;
}

/** MusicXML de cada pauta de exemplo. Peças de teste, sem melodia nenhuma de terceiros. */
export function miniScoreXml(id: MiniScoreId): string {
  switch (id) {
    case 'figures':
      return scoreXml(4, [
        { notes: [{ ...B4, dur: 16, type: 'whole' }] },
        { notes: rep(2, { ...B4, dur: 8, type: 'half' }) },
        { notes: rep(4, { ...B4, dur: 4, type: 'quarter' }) },
        { notes: rep(8, { ...B4, dur: 2, type: 'eighth' }) },
        { notes: rep(16, { ...B4, dur: 1, type: '16th' }) },
      ]);
    case 'rests':
      return scoreXml(2, [
        { notes: [{ dur: 8, type: 'whole' }] },
        { notes: rep(2, { dur: 4, type: 'half' }) },
        { notes: rep(4, { dur: 2, type: 'quarter' }) },
        { notes: rep(8, { dur: 1, type: 'eighth' }) },
      ]);
    case 'dots': {
      const t = (type: 'start' | 'stop') => `<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification><notations><tuplet type="${type}"/></notations>`;
      const mid = '<time-modification><actual-notes>3</actual-notes><normal-notes>2</normal-notes></time-modification>';
      return scoreXml(12, [
        { notes: [{ step: 'G', octave: 4, dur: 36, type: 'half', dots: 1 }, { step: 'G', octave: 4, dur: 12, type: 'quarter' }] },
        {
          notes: [
            { step: 'A', octave: 4, dur: 18, type: 'quarter', dots: 1 },
            { step: 'B', octave: 4, dur: 6, type: 'eighth' },
            { step: 'C', octave: 5, dur: 24, type: 'half', extra: '<tie type="start"/><notations><tied type="start"/></notations>' },
          ],
        },
        {
          notes: [
            { step: 'C', octave: 5, dur: 24, type: 'half', extra: '<tie type="stop"/><notations><tied type="stop"/></notations>' },
            { step: 'D', octave: 5, dur: 12, type: 'quarter', extra: '<notations><slur type="start" number="1"/></notations>' },
            { step: 'E', octave: 5, dur: 12, type: 'quarter', extra: '<notations><slur type="stop" number="1"/></notations>' },
          ],
        },
        {
          notes: [
            { step: 'B', octave: 4, dur: 4, type: 'eighth', extra: t('start') },
            { step: 'C', octave: 5, dur: 4, type: 'eighth', extra: mid },
            { step: 'D', octave: 5, dur: 4, type: 'eighth', extra: t('stop') },
            { step: 'C', octave: 5, dur: 4, type: 'eighth', extra: t('start') },
            { step: 'B', octave: 4, dur: 4, type: 'eighth', extra: mid },
            { step: 'A', octave: 4, dur: 4, type: 'eighth', extra: t('stop') },
            { step: 'G', octave: 4, dur: 24, type: 'half' },
          ],
        },
      ]);
    }
    case 'clefs':
      return scoreXml(1, [
        { notes: [{ step: 'C', octave: 4, dur: 4, type: 'whole' }] },
        { attrs: '<clef><sign>F</sign><line>4</line></clef>', notes: [{ step: 'C', octave: 4, dur: 4, type: 'whole' }] },
        { attrs: '<clef><sign>C</sign><line>3</line></clef>', notes: [{ step: 'C', octave: 4, dur: 4, type: 'whole' }] },
      ]);
    case 'range': {
      const notes = rangeNotes();
      const measures: { notes: N[] }[] = [];
      for (let i = 0; i < notes.length; i += 4) measures.push({ notes: notes.slice(i, i + 4) });
      const last = measures[measures.length - 1].notes;
      if (last.length === 2) last.push({ dur: 2, type: 'half' });
      return scoreXml(1, measures);
    }
  }
}
