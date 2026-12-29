import './style.css';
import sampleEn from './example.en.musicxml?raw';
import samplePt from './example.pt-BR.musicxml?raw';
import { getLang, LANGS, setLang, isLang, t, translateDocument } from './i18n';
import { ScoreView, type CursorState, type Hit, type NoteInfo, type RestInfo } from './score';
import { renderFingeringSVG, renderIdleFluteSVG } from './diagram';
import { getFingering, rangeStatus } from './fingerings';
import { describeOrigin, noteName, noteNameSpoken, registerOf } from './notes';
import { explainElement, explainMarks, figureLine, figureName, type GuideCard, type ScoreElement } from './guide';
import { keyTableRows, miniScoreXml, referenceSections, type MiniScoreId } from './reference';
import {
  harmonics as harmonicsData, REGISTER_IDS, registerGuide, registerIllustrationSVG, registerLevers, registerMeters,
  registersDisclaimer, registersIntro, type RegisterId,
} from './registers';
import type { Note } from 'opensheetmusicdisplay';
import { Player } from './audio';
import { buildTimeline, type Timeline } from './timeline';
import { bytesToContent, deleteScore, describeItem, fetchScore, listScores, saveScore } from './library';

translateDocument();
const sampleXml = () => (getLang() === 'pt-BR' ? samplePt : sampleEn);

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const els = {
  title: $('title'),
  file: $<HTMLInputElement>('file'),
  library: $('btn-library'),
  libraryEmpty: $('btn-library-empty'),
  lib: $('lib'),
  libClose: $('lib-close'),
  libList: $('lib-list'),
  libStatus: $('lib-status'),
  staff: $<HTMLSelectElement>('staff-select'),
  zoomIn: $('zoom-in'),
  zoomOut: $('zoom-out'),
  help: $('btn-help'),
  scroll: $('score-scroll'),
  paper: $('score-paper'),
  score: $('score'),
  study: $('study-layer'),
  empty: $('empty'),
  error: $('error'),
  sample: $('btn-sample'),
  pInfo: $('p-info'),
  pDetail: $('p-detail'),
  regDialog: $<HTMLDialogElement>('reg-dialog'),
  pDiagram: $('p-diagram'),
  prev: $('btn-prev'),
  next: $('btn-next'),
  popover: $('popover'),
  ref: $('ref'),
  refClose: $('ref-close'),
  refNav: $('ref-nav'),
  refBody: $('ref-body'),
  refScroll: $('ref-body-wrap'),
  studyToggle: $<HTMLInputElement>('study-toggle'),
  play: $('btn-play'),
  playbar: $('playbar'),
  stop: $('btn-stop'),
  tempoDown: $('tempo-down'),
  tempoUp: $('tempo-up'),
  tempoLabel: $('tempo-label'),
  optMetronome: $<HTMLInputElement>('opt-metronome'),
  optCountIn: $<HTMLInputElement>('opt-countin'),
};

const view = new ScoreView(els.score);
// acesso para o teste de navegador (e2e/e2e.mjs)
(window as unknown as { __flauta: unknown }).__flauta = {
  view,
  get player() { return player; },
};

// ---------------------------------------------------------------------------
// Armazenamento local (pode falhar em janela privada ou página embutida)
// ---------------------------------------------------------------------------
const store = {
  get(key: string): string | null {
    try { return localStorage.getItem(key); } catch { return null; }
  },
  set(key: string, value: string): void {
    try { localStorage.setItem(key, value); } catch { /* sem armazenamento: segue sem salvar */ }
  },
};

let zoom = Number(store.get('flauta.zoom')) || (window.innerWidth < 600 ? 0.85 : 1);
zoom = Math.min(2, Math.max(0.5, zoom));

// ---------------------------------------------------------------------------
// Conteúdo do cartão da nota (usado no painel e na janelinha)
// ---------------------------------------------------------------------------
const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Nomes curtos dos sinais da nota, para o painel: "staccato · ligadura de valor". */
function marksShort(info: { marks: NoteInfo['marks'] }): string {
  return explainMarks(info.marks).map((c) => c.title.toLowerCase()).join(' · ');
}

function infoHtml(info: NoteInfo, chordSize: number, detailed: boolean): string {
  const origin = describeOrigin(info.origin, info.pitch, info.fifths);
  const chord = chordSize > 1 ? ` · ${t('note.chord')}` : '';
  const marks = marksShort(info);
  const figure = detailed
    ? `<div class="figure">${escapeHtml(figureLine(info.figure, info.time))}</div>`
    : '';
  const meta = detailed
    ? `${t('note.measure', { n: info.measure })}${chord}`
    : `${escapeHtml(figureName(info.figure))}${marks ? ' · ' + escapeHtml(marks) : ''} · ${t('note.measure', { n: info.measure })}${chord}`;
  return (
    `<div class="note-name">${escapeHtml(noteName(info.pitch))}</div>` +
    `<div class="note-pt">${escapeHtml(noteNameSpoken(info.pitch))}</div>` +
    `<div class="origin"><span class="badge ${origin.badge}">${escapeHtml(origin.label)}</span>${escapeHtml(origin.text)}</div>` +
    figure +
    `<div class="meta">${meta}</div>`
  );
}

/**
 * Diagrama de dedilhado com lugar fixo: selo do registro em cima, a flauta no
 * meio e a linha dos alternativos embaixo. Sem nota (pausa, início), a flauta
 * aparece apagada e as linhas ficam vazias, para o painel não mudar de tamanho.
 */
/** Painel: nome da nota (fica ao lado dos botões). */
function panelHeadHtml(info: NoteInfo): string {
  return (
    `<div class="note-name">${escapeHtml(noteName(info.pitch))}</div>` +
    `<div class="note-pt">${escapeHtml(noteNameSpoken(info.pitch))}</div>`
  );
}

/** Painel: origem do acidente e figura/sinais, em largura total e altura reservada. */
function panelDetailHtml(info: NoteInfo, chordSize: number): string {
  const origin = describeOrigin(info.origin, info.pitch, info.fifths);
  const marks = marksShort(info);
  const chord = chordSize > 1 ? ` · ${t('note.chord')}` : '';
  return (
    `<div class="origin"><span class="badge ${origin.badge}">${escapeHtml(origin.label)}</span>${escapeHtml(origin.text)}</div>` +
    `<div class="meta">${escapeHtml(figureName(info.figure))}${marks ? ' · ' + escapeHtml(marks) : ''} · ${t('note.measure', { n: info.measure })}${chord}</div>`
  );
}

function fingeringHtml(info: NoteInfo | null, altIndex: number, scope: 'panel' | 'pop'): string {
  const frame = (head: string, stage: string, alts: string) =>
    `<div class="fg fg-${scope}"><div class="fg-head">${head}</div><div class="fg-stage">${stage}</div><div class="alts" data-scope="${scope}">${alts}</div></div>`;
  if (!info) return frame('', renderIdleFluteSVG(), '');

  const reg = registerOf(info.midi);
  const head =
    `<button type="button" class="reg-badge reg-${reg.id}" data-register="${reg.id}" aria-haspopup="dialog" title="${escapeHtml(t('register.howto', { label: reg.label }))}">` +
    `${escapeHtml(capitalize(reg.label))}<span class="reg-more" aria-hidden="true">?</span></button>` +
    `<span class="reg-tip">${escapeHtml(reg.hint)}</span>`;
  const message = (text: string) => frame(head, renderIdleFluteSVG() + `<div class="no-fingering">${text}</div>`, '');

  const status = rangeStatus(info.midi);
  if (status === 'below') {
    return message(escapeHtml(t('fg.below', { low: noteName({ step: 'C', alter: 0, octave: 4 }) })));
  }
  const entry = status === 'ok' ? getFingering(info.midi) : null;
  if (!entry) {
    return message(escapeHtml(t('fg.unknown', {
      low: noteName({ step: 'C', alter: 0, octave: 4 }),
      high: noteName({ step: 'C', alter: 1, octave: 6 }),
    })));
  }
  const options = [{ label: t('fg.main'), fg: entry.main }, ...entry.alts.map((a) => ({ label: a.label, fg: a.fingering }))];
  const idx = Math.min(altIndex, options.length - 1);
  const svg = renderFingeringSVG(options[idx].fg, t('fg.title', { note: noteName(info.pitch) }), reg.id);
  let alts = '';
  if (options.length > 1) {
    options.forEach((_o, i) => {
      const text = i === 0 ? t('fg.main') : options.length > 2 ? t('fg.alt.n', { n: i }) : t('fg.alt');
      alts += `<button class="chip" data-alt="${i}" aria-pressed="${i === idx}">${text}</button>`;
    });
    if (idx > 0) alts += `<span class="alt-label" title="${escapeHtml(options[idx].label)}">${escapeHtml(options[idx].label)}</span>`;
  }
  return frame(head, svg, alts);
}

/** Cartão de explicação do guia, com "saiba mais" opcional. */
function cardHtml(card: GuideCard, main: boolean): string {
  const symbol = card.symbol ? `<span class="g-symbol" aria-hidden="true">${escapeHtml(card.symbol)}</span>` : '';
  const more = card.more
    ? `<details class="g-more"><summary>${escapeHtml(t('common.more'))}</summary><p>${escapeHtml(card.more)}</p></details>`
    : '';
  const title = main
    ? `<div class="g-title main">${symbol}${escapeHtml(card.title)}</div>`
    : `<div class="g-title">${symbol}${escapeHtml(card.title)}</div>`;
  return `<div class="g-card${main ? ' main' : ''}">${title}<p class="g-text">${escapeHtml(card.text)}</p>${more}</div>`;
}

function restLine(rest: RestInfo): string {
  if (rest.wholeMeasure) return t('rest.wholeMeasure');
  return figureLine(rest.figure, rest.time, true);
}

// ---------------------------------------------------------------------------
// Painel inferior (segue o cursor)
// ---------------------------------------------------------------------------
let panelAlt = 0;
let panelNoteKey = '';

function renderPanel(state: CursorState): void {
  if (state.kind === 'note') {
    const key = `${state.info.measure}:${state.info.midi}`;
    if (key !== panelNoteKey) { panelAlt = 0; panelNoteKey = key; }
    els.pInfo.innerHTML = panelHeadHtml(state.info);
    els.pDetail.innerHTML = panelDetailHtml(state.info, state.chordSize);
    els.pDiagram.innerHTML = fingeringHtml(state.info, panelAlt, 'panel');
  } else if (state.kind === 'rest') {
    panelNoteKey = '';
    const marks = state.rest ? marksShort(state.rest) : '';
    els.pInfo.innerHTML = `<div class="note-name">${escapeHtml(t('panel.rest'))}</div>`;
    els.pDetail.innerHTML =
      `<div class="origin">${state.rest ? escapeHtml(restLine(state.rest)) : ''} ${escapeHtml(t('panel.restHint'))}</div>` +
      `<div class="meta">${marks ? escapeHtml(capitalize(marks)) + ' · ' : ''}${escapeHtml(t('note.measure', { n: state.measure }))}</div>`;
    els.pDiagram.innerHTML = fingeringHtml(null, 0, 'panel');
  } else {
    panelNoteKey = '';
    els.pInfo.innerHTML = '';
    els.pDetail.innerHTML = view.isLoaded
      ? `<div class="hint">${escapeHtml(t('panel.hintLoaded'))}</div>`
      : `<div class="hint">${escapeHtml(t('panel.hintEmpty'))}</div>`;
    els.pDiagram.innerHTML = fingeringHtml(null, 0, 'panel');
  }
}

function refreshPanel(): void {
  renderPanel(view.current());
}

els.pDiagram.addEventListener('click', (e) => {
  const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-alt]');
  if (!chip) return;
  panelAlt = Number(chip.dataset.alt);
  refreshPanel();
});

function stepCursor(dir: 1 | -1): void {
  if (!view.isLoaded) return;
  pausePlayback();
  view.step(dir);
  refreshPanel();
}
els.next.addEventListener('click', () => stepCursor(1));
els.prev.addEventListener('click', () => stepCursor(-1));

// ---------------------------------------------------------------------------
// Janelinha ao tocar numa nota ou em outro elemento
// ---------------------------------------------------------------------------
type PopContent =
  | { kind: 'note'; info: NoteInfo; source: ScoreView }
  | { kind: 'element'; element: ScoreElement; note: Note | null; source: ScoreView };

let pop: PopContent | null = null;
let popAlt = 0;
let popRect: DOMRect | null = null;

const isNarrow = () => window.matchMedia('(max-width: 719px)').matches;

function closePopover(): void {
  pop?.source.markSelected(null);
  pop = null;
  popRect = null;
  els.popover.hidden = true;
}

function renderPopover(): void {
  if (!pop) return;
  const canSeek = pop.source === view;
  const close = `<button class="btn icon" data-action="close" aria-label="${escapeHtml(t('common.close'))}">✕</button>`;
  if (pop.kind === 'note') {
    const info = pop.info;
    const marks = explainMarks(info.marks);
    els.popover.setAttribute('aria-label', t('popover.label'));
    els.popover.innerHTML =
      `<div class="pop-head"><div>${infoHtml(info, 1, true)}</div>${close}</div>` +
      `<div class="pop-diagram">${fingeringHtml(info, popAlt, 'pop')}</div>` +
      (marks.length ? `<div class="pop-cards">${marks.map((c) => cardHtml(c, false)).join('')}</div>` : '') +
      `<div class="pop-actions"><button class="btn" data-action="listen">${escapeHtml(t('common.listen'))}</button>` +
      (canSeek ? `<button class="btn" data-action="seek">${escapeHtml(t('common.seek'))}</button>` : '') +
      `</div>`;
  } else {
    const [first, ...others] = explainElement(pop.element);
    els.popover.setAttribute('aria-label', first.title);
    els.popover.innerHTML =
      `<div class="pop-head"><div>${cardHtml(first, true)}</div>${close}</div>` +
      (others.length ? `<div class="pop-cards">${others.map((c) => cardHtml(c, false)).join('')}</div>` : '') +
      (canSeek && pop.note ? `<div class="pop-actions"><button class="btn" data-action="seek">${escapeHtml(t('common.seek'))}</button></div>` : '');
  }
  els.popover.hidden = false;
  positionPopover();
}

function positionPopover(): void {
  if (isNarrow() || !popRect) {
    els.popover.style.left = '';
    els.popover.style.top = '';
    return;
  }
  const margin = 12;
  const p = els.popover.getBoundingClientRect();
  const bar = document.querySelector('.bar')!.getBoundingClientRect();
  const panel = $('panel').getBoundingClientRect();
  const minTop = bar.bottom + margin;
  const maxBottom = (els.ref.hidden ? panel.top : window.innerHeight) - margin;

  let left = popRect.left + popRect.width / 2 - p.width / 2;
  left = Math.max(margin, Math.min(left, window.innerWidth - p.width - margin));

  // prefere abaixo do elemento; se não couber, vai para cima
  let top = popRect.bottom + 14;
  if (top + p.height > maxBottom) top = popRect.top - p.height - 14;
  top = Math.max(minTop, Math.min(top, Math.max(minTop, maxBottom - p.height)));

  els.popover.style.left = `${Math.round(left)}px`;
  els.popover.style.top = `${Math.round(top)}px`;
}

els.popover.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  const chip = target.closest<HTMLElement>('[data-alt]');
  if (chip) {
    popAlt = Number(chip.dataset.alt);
    renderPopover();
    return;
  }
  const action = target.closest<HTMLElement>('[data-action]')?.dataset.action;
  if (action === 'close') closePopover();
  if (action === 'listen' && pop?.kind === 'note') player.preview(pop.info.midi);
  if (action === 'seek' && pop) {
    pausePlayback();
    const note = pop.kind === 'note' ? pop.info.note : pop.note;
    if (note) view.seekTo(note);
    closePopover();
    refreshPanel();
  }
});

function samePop(hit: Hit): boolean {
  if (!pop || els.popover.hidden) return false;
  if (hit.kind === 'note') return pop.kind === 'note' && pop.info.note === hit.info.note;
  return pop.kind === 'element' && popRect !== null && hit.rect.left === popRect.left && hit.rect.top === popRect.top;
}

/** Toque/clique numa partitura (a principal ou uma pauta da referência). */
function handleScoreClick(source: ScoreView, e: MouseEvent): void {
  if (!source.isLoaded) return;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const hit = source.hitTest(e.clientX, e.clientY, coarse ? 30 : 16);
  if (!hit) {
    closePopover();
    return;
  }
  // tocar de novo no mesmo elemento fecha
  if (samePop(hit)) {
    closePopover();
    return;
  }
  closePopover();
  pop = hit.kind === 'note'
    ? { kind: 'note', info: hit.info, source }
    : { kind: 'element', element: hit.element, note: hit.note, source };
  popAlt = 0;
  popRect = hit.rect;
  source.markSelected(hit.el);
  renderPopover();
}

els.score.addEventListener('click', (e) => handleScoreClick(view, e));

els.scroll.addEventListener('scroll', () => {
  // no desktop a janelinha flutua ao lado da nota; ao rolar ela perderia a âncora
  if (!isNarrow() && !els.popover.hidden && pop?.source === view) closePopover();
}, { passive: true });

document.addEventListener('keydown', (e) => {
  const tag = (e.target as HTMLElement).tagName;
  if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
  if (els.regDialog.open) return; // o modal cuida do Esc sozinho
  if (e.key === ' ' && tag !== 'BUTTON' && view.isLoaded) {
    e.preventDefault();
    togglePlayback();
  } else if (e.key === 'Escape') {
    if (!els.popover.hidden) closePopover();
    else if (!els.ref.hidden) closeReference();
  } else if (e.key === 'ArrowRight') { e.preventDefault(); stepCursor(1); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); stepCursor(-1); }
});

// ---------------------------------------------------------------------------
// Modo estudo: sublinha de leve o que dá para tocar e ver a explicação
// ---------------------------------------------------------------------------
let studyMode = store.get('flauta.estudo') === '1';
els.studyToggle.checked = studyMode;

function drawStudyLayer(): void {
  els.study.innerHTML = '';
  els.study.hidden = !studyMode;
  if (!studyMode || !view.isLoaded || els.paper.hidden) return;
  const base = els.paper.getBoundingClientRect();
  const ox = base.left + els.paper.clientLeft;
  const oy = base.top + els.paper.clientTop;
  const frag = document.createDocumentFragment();
  for (const r of view.studyRects()) {
    const d = document.createElement('div');
    d.className = 'study-mark';
    d.style.left = `${Math.round(r.left - ox - 2)}px`;
    d.style.top = `${Math.round(r.top - oy - 2)}px`;
    d.style.width = `${Math.round(r.width + 4)}px`;
    d.style.height = `${Math.round(r.height + 4)}px`;
    frag.appendChild(d);
  }
  els.study.appendChild(frag);
}

els.studyToggle.addEventListener('change', () => {
  studyMode = els.studyToggle.checked;
  store.set('flauta.estudo', studyMode ? '1' : '0');
  drawStudyLayer();
});

// ---------------------------------------------------------------------------
// Guia dos registros (seção da referência e modal do selo)
// ---------------------------------------------------------------------------
function registerBadgeHtml(id: RegisterId, asButton: boolean): string {
  const g = registerGuide(id);
  return asButton
    ? `<button type="button" class="reg-badge reg-${id}" data-register="${id}" aria-haspopup="dialog">${escapeHtml(g.title)}<span class="reg-more" aria-hidden="true">?</span></button>`
    : `<span class="reg-badge reg-${id}">${escapeHtml(g.title)}</span>`;
}

function soundButtons(id: RegisterId): string {
  return (
    `<div class="reg-sounds" role="group" aria-label="${escapeHtml(t('register.sounds'))}">` +
    `<button type="button" class="btn" data-sound="long" data-reg="${id}">${escapeHtml(t('register.longNote'))}</button>` +
    `<button type="button" class="btn" data-sound="scale" data-reg="${id}">${escapeHtml(t('register.scale'))}</button>` +
    `</div>`
  );
}

/** Como fazer um registro: ilustração, medidores, passos, sons e erros comuns. */
function registerGuideHtml(id: RegisterId): string {
  const g = registerGuide(id);
  const meters = registerMeters(id)
    .map((m) =>
      `<div class="meter"><span class="m-label">${escapeHtml(m.label)}</span>` +
      `<span class="m-dots reg-${id}" aria-hidden="true">${[1, 2, 3].map((n) => `<i class="${n <= m.level ? 'on' : ''}"></i>`).join('')}</span>` +
      `<span class="m-value">${escapeHtml(m.value)}</span></div>`)
    .join('');
  const steps = g.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('');
  const errors = g.errors
    .map((e) =>
      `<details class="reg-error"><summary>${escapeHtml(e.symptom)}</summary>` +
      `<p><strong>${escapeHtml(t('register.cause'))}</strong> ${escapeHtml(e.cause)}</p>` +
      `<p><strong>${escapeHtml(t('register.fix'))}</strong> ${escapeHtml(e.fix)}</p></details>`)
    .join('');
  return (
    `<div class="reg-guide">` +
    `<p class="reg-summary">${escapeHtml(g.summary)}</p>` +
    `<figure class="reg-figure">${registerIllustrationSVG(id, t('register.figure', { title: g.title.toLowerCase() }))}` +
    `<figcaption>${escapeHtml(g.image)}</figcaption></figure>` +
    `<div class="meters">${meters}</div>` +
    `<h4>${escapeHtml(t('register.steps'))}</h4><ol class="reg-steps">${steps}</ol>` +
    `<h4>${escapeHtml(t('register.sounds'))}</h4>${soundButtons(id)}` +
    `<h4>${escapeHtml(t('register.errors'))}</h4><div class="reg-errors">${errors}</div>` +
    `</div>`
  );
}

function harmonicsHtml(): string {
  const harmonics = harmonicsData();
  return (
    `<div class="g-card reg-harmonics"><div class="g-title">${escapeHtml(harmonics.title)}</div>` +
    `<p class="g-text">${escapeHtml(harmonics.text)}</p>` +
    `<div class="reg-sounds"><button type="button" class="btn" data-sound="harmonics">${escapeHtml(t('register.playHarmonics'))}</button></div></div>`
  );
}

function registersSectionHtml(): string {
  const levers = registerLevers().map((l) => cardHtml({ title: l.title, text: l.text }, false)).join('');
  const blocks = REGISTER_IDS.map((id) => {
    const g = registerGuide(id);
    return `<div class="reg-block"><div class="reg-block-head">${registerBadgeHtml(id, false)}<span class="reg-range">${escapeHtml(g.range)}</span></div>${registerGuideHtml(id)}</div>`;
  }).join('');
  return (
    `<p class="ref-intro">${escapeHtml(registersIntro())}</p>` +
    `<h4>${escapeHtml(t('register.levers'))}</h4>${levers}` +
    blocks +
    harmonicsHtml() +
    `<p class="reg-note">${escapeHtml(registersDisclaimer())}</p>`
  );
}

function openRegisterDialog(id: RegisterId): void {
  const g = registerGuide(id);
  els.regDialog.innerHTML =
    `<div class="rd-head">${registerBadgeHtml(id, false)}` +
    `<h2 id="reg-dialog-title">${escapeHtml(t('register.dialogTitle', { label: g.title.toLowerCase() }))}</h2>` +
    `<button type="button" class="btn icon" data-action="close-reg" aria-label="${escapeHtml(t('common.close'))}">✕</button></div>` +
    `<div class="rd-body"><p class="reg-range">${escapeHtml(g.range)}</p>${registerGuideHtml(id)}` +
    (id !== 'agudo' ? harmonicsHtml() : '') +
    `<p class="reg-note">${escapeHtml(registersDisclaimer())}</p>` +
    `<div class="rd-foot"><button type="button" class="btn" data-action="all-registers">${escapeHtml(t('register.seeAll'))}</button></div></div>`;
  pausePlayback();
  if (!els.regDialog.open) els.regDialog.showModal();
  els.regDialog.querySelector<HTMLElement>('.rd-body')?.scrollTo(0, 0);
}

function closeRegisterDialog(): void {
  player.stopPreview();
  if (els.regDialog.open) els.regDialog.close();
}

// cliques: selo do registro (painel, janelinha) e botões de som (modal, referência)
document.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  const badge = target.closest<HTMLElement>('button[data-register]');
  if (badge) {
    openRegisterDialog(badge.dataset.register as RegisterId);
    return;
  }
  const sound = target.closest<HTMLElement>('[data-sound]');
  if (sound) {
    const kind = sound.dataset.sound;
    if (kind === 'harmonics') player.previewSequence(harmonicsData().notes, 1.1);
    else {
      const g = registerGuide(sound.dataset.reg as RegisterId);
      if (kind === 'long') player.previewSequence([g.sounds.long], 3);
      if (kind === 'scale') player.previewSequence(g.sounds.scale, 0.42, 0.04);
    }
  }
});

els.regDialog.addEventListener('click', (e) => {
  const target = e.target as HTMLElement;
  // toque no fundo escuro (fora da caixa) fecha
  if (target === els.regDialog) { closeRegisterDialog(); return; }
  const action = target.closest<HTMLElement>('[data-action]')?.dataset.action;
  if (action === 'close-reg') closeRegisterDialog();
  if (action === 'all-registers') {
    closeRegisterDialog();
    openReference('registros');
  }
});
els.regDialog.addEventListener('close', () => player.stopPreview());

// ---------------------------------------------------------------------------
// Referência (?)
// ---------------------------------------------------------------------------
const miniViews = new Map<MiniScoreId, { view: ScoreView; width: number }>();
let refBuilt = false;

function buildReference(): void {
  const sections = referenceSections();
  els.refNav.innerHTML = sections
    .map((s) => `<a class="chip" href="#ref-${s.id}" data-target="ref-${s.id}">${escapeHtml(s.title)}</a>`)
    .join('');
  els.refBody.innerHTML = sections
    .map((s) => {
      let html = `<section class="ref-section" id="ref-${s.id}"><h3>${escapeHtml(s.title)}</h3>`;
      if (s.intro) html += `<p class="ref-intro">${escapeHtml(s.intro)}</p>`;
      if (s.score) html += `<div class="mini-score" data-score="${s.score}"><div class="mini-inner"></div></div>`;
      if (s.keyTable) {
        html +=
          `<div class="key-table" role="table" aria-label="${escapeHtml(t('keytable.label'))}">` +
          `<div role="row" class="kt-head"><span role="columnheader">${escapeHtml(t('keytable.sig'))}</span><span role="columnheader">${escapeHtml(t('keytable.major'))}</span><span role="columnheader">${escapeHtml(t('keytable.minor'))}</span></div>` +
          keyTableRows()
            .map((r) => `<div role="row"${r.fifths === 0 ? ' class="kt-zero"' : ''}><span role="cell">${escapeHtml(r.label)}</span><span role="cell">${escapeHtml(r.major)}</span><span role="cell">${escapeHtml(r.minor)}</span></div>`)
            .join('') +
          `</div>`;
      }
      html += s.items.map((c) => cardHtml(c, false)).join('');
      if (s.custom === 'registers') html += registersSectionHtml();
      return html + `</section>`;
    })
    .join('');
  refBuilt = true;
}

async function renderMiniScores(): Promise<void> {
  for (const box of els.refBody.querySelectorAll<HTMLElement>('.mini-score')) {
    const id = box.dataset.score as MiniScoreId;
    const inner = box.querySelector<HTMLElement>('.mini-inner')!;
    const width = inner.clientWidth;
    let mv = miniViews.get(id);
    if (mv && mv.width === width) continue;
    if (!mv) {
      const v = new ScoreView(inner, { cursor: false, title: false });
      inner.addEventListener('click', (e) => handleScoreClick(v, e));
      try {
        await v.load(miniScoreXml(id));
      } catch (err) {
        console.error(err);
        box.hidden = true;
        continue;
      }
      mv = { view: v, width };
      miniViews.set(id, mv);
    }
    mv.width = width;
    mv.view.setZoom(isNarrow() ? 0.7 : 0.8);
    mv.view.render();
  }
}

function openReference(section?: string): void {
  if (!refBuilt) buildReference();
  closePopover();
  els.ref.hidden = false;
  document.body.classList.add('ref-open');
  els.refClose.focus();
  if (section) document.getElementById(`ref-${section}`)?.scrollIntoView();
  void renderMiniScores();
}

function closeReference(): void {
  closePopover();
  els.ref.hidden = true;
  document.body.classList.remove('ref-open');
  els.help.focus();
}

els.help.addEventListener('click', () => (els.ref.hidden ? openReference() : closeReference()));
els.refClose.addEventListener('click', closeReference);
els.refNav.addEventListener('click', (e) => {
  const a = (e.target as HTMLElement).closest<HTMLAnchorElement>('[data-target]');
  if (!a) return;
  e.preventDefault();
  document.getElementById(a.dataset.target!)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
els.refScroll.addEventListener('scroll', () => {
  if (!isNarrow() && !els.popover.hidden && pop?.source !== view) closePopover();
}, { passive: true });

// ---------------------------------------------------------------------------
// Tocar a partitura (andamento ajustável, metrônomo e contagem)
// ---------------------------------------------------------------------------
const player = new Player();
let timeline: Timeline | null = null;
let tempoFactor = Math.min(1.5, Math.max(0.3, Number(store.get('flauta.tempo')) || 1));
els.optMetronome.checked = store.get('flauta.metronomo') === '1';
els.optCountIn.checked = store.get('flauta.contagem') !== '0';
let wakeLock: { release(): Promise<void> } | null = null;

// Safari (iOS): toca mesmo com a chave de silencioso ligada
try {
  const nav = navigator as Navigator & { audioSession?: { type: string } };
  if (nav.audioSession) nav.audioSession.type = 'playback';
} catch { /* sem suporte: segue */ }

function currentTimeSig() {
  const cur = view.current();
  if (cur.kind === 'note') return cur.info.time;
  if (cur.kind === 'rest' && cur.rest) return cur.rest.time;
  return { beats: 4, beatType: 4 };
}

function currentBpm(): number {
  const t = view.cursorTime();
  const m = view.sheet.SourceMeasures.find((sm) => t >= sm.AbsoluteTimestamp.RealValue - 1e-9 &&
    t < sm.AbsoluteTimestamp.RealValue + sm.Duration.RealValue - 1e-9);
  return m?.TempoInBPM || view.sheet.DefaultStartTempoInBpm || 100;
}

function updateTempoLabel(): void {
  if (!view.isLoaded) return;
  const bpm = Math.round(currentBpm() * tempoFactor);
  els.tempoLabel.textContent = `♩ = ${bpm} (${Math.round(tempoFactor * 100)}%)`;
}

function setPlayingUI(playing: boolean): void {
  els.play.setAttribute('aria-pressed', String(playing));
  els.play.setAttribute('aria-label', playing ? t('play.pause') : t('play.start'));
  els.play.classList.toggle('playing', playing);
  if (playing) els.playbar.hidden = false;
  updateTempoLabel();
  if (playing && 'wakeLock' in navigator) {
    // tela acesa enquanto toca (a partitura fica na estante)
    (navigator as Navigator & { wakeLock: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock
      .request('screen').then((l) => { wakeLock = l; }).catch(() => {});
  } else if (!playing && wakeLock) {
    void wakeLock.release().catch(() => {});
    wakeLock = null;
  }
}

function startPlayback(): void {
  if (!view.isLoaded) return;
  closePopover();
  timeline ??= buildTimeline(view.sheet, view.selectedStaff);
  let from = view.cursorTime();
  if (from >= timeline.end - 1e-9 || view.current().kind === 'none') {
    view.start();
    from = view.cursorTime();
  }
  player.play(timeline, {
    from,
    countIn: els.optCountIn.checked ? currentTimeSig() : null,
    factor: tempoFactor,
    metronome: els.optMetronome.checked,
  });
  setPlayingUI(true);
}

function pausePlayback(): void {
  if (!player.playing) return;
  player.stop();
  setPlayingUI(false);
}

/** Para. Com `rewind`, volta o cursor ao começo e esconde a barra. */
function stopPlayback(rewind: boolean): void {
  player.stop();
  setPlayingUI(false);
  els.playbar.hidden = true;
  if (rewind && view.isLoaded) {
    view.start();
    refreshPanel();
  }
}

function togglePlayback(): void {
  if (player.playing) pausePlayback();
  else startPlayback();
}

player.onMark = (note) => {
  view.advanceTo(note);
  refreshPanel();
  updateTempoLabel();
};
player.onEnd = () => {
  setPlayingUI(false);
  view.start();
  refreshPanel();
};

els.play.addEventListener('click', togglePlayback);
els.stop.addEventListener('click', () => stopPlayback(true));

function changeTempo(delta: number): void {
  tempoFactor = Math.min(1.5, Math.max(0.3, Math.round((tempoFactor + delta) * 10) / 10));
  store.set('flauta.tempo', String(tempoFactor));
  player.factor = tempoFactor;
  updateTempoLabel();
}
els.tempoDown.addEventListener('click', () => changeTempo(-0.1));
els.tempoUp.addEventListener('click', () => changeTempo(0.1));
els.optMetronome.addEventListener('change', () => {
  store.set('flauta.metronomo', els.optMetronome.checked ? '1' : '0');
  player.metronomeOn = els.optMetronome.checked;
});
els.optCountIn.addEventListener('change', () => {
  store.set('flauta.contagem', els.optCountIn.checked ? '1' : '0');
});

// ---------------------------------------------------------------------------
// Carregar arquivos
// ---------------------------------------------------------------------------
function showError(message: string | null): void {
  els.error.hidden = !message;
  els.error.textContent = message ?? '';
}

function fillStaffSelect(): void {
  const options = view.staffOptions();
  els.staff.innerHTML = options.map((o) => `<option value="${o.id}">${escapeHtml(o.name)}</option>`).join('');
  els.staff.value = String(view.selectedStaff);
  els.staff.hidden = options.length < 2;
}

/** Devolve true se a partitura abriu. */
async function openContent(content: string, name: string, persist: boolean): Promise<boolean> {
  showError(null);
  closePopover();
  stopPlayback(false);
  timeline = null;
  try {
    await view.load(content);
  } catch (err) {
    console.error(err);
    showError(t('load.error'));
    // o OSMD pode ter ficado pela metade: volta para a tela inicial em vez de manter uma partitura inconsistente
    els.paper.hidden = true;
    els.empty.hidden = false;
    els.staff.hidden = true;
    els.title.textContent = t('app.name');
    drawStudyLayer();
    refreshPanel();
    return false;
  }
  currentName = name;
  els.empty.hidden = true;
  els.paper.hidden = false;
  els.title.textContent = view.title || name;
  document.title = `${view.title || name} · ${t('app.name')}`;
  fillStaffSelect();
  view.setZoom(zoom);
  view.render();
  view.start();
  els.scroll.scrollTop = 0;
  drawStudyLayer();
  refreshPanel();
  if (persist) store.set('flauta.last', JSON.stringify({ name, content }));
  return true;
}

// ---------------------------------------------------------------------------
// Biblioteca de partituras (guardada no servidor; veja scripts/serve.mjs)
// ---------------------------------------------------------------------------
let currentName = '';

function setLibStatus(message: string | null): void {
  els.libStatus.hidden = !message;
  els.libStatus.textContent = message ?? '';
}

async function refreshLibrary(): Promise<void> {
  setLibStatus(t('lib.loading'));
  try {
    const items = await listScores();
    setLibStatus(items.length ? null : t('lib.empty'));
    els.libList.replaceChildren(...items.map((item) => {
      const li = document.createElement('li');
      li.className = 'lib-item' + (item.name === currentName ? ' current' : '');
      const open = document.createElement('button');
      open.className = 'lib-open';
      open.innerHTML = `<strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(describeItem(item))}</small>`;
      open.addEventListener('click', async () => {
        setLibStatus(t('lib.opening'));
        try {
          const content = await fetchScore(item.id);
          if (await openContent(content, item.name, true)) closeLibrary();
          else setLibStatus(null);
        } catch (err) {
          console.error(err);
          setLibStatus(t('lib.fetchFailed'));
        }
      });
      const del = document.createElement('button');
      del.className = 'btn icon lib-del';
      del.textContent = t('lib.delete');
      del.setAttribute('aria-label', t('lib.deleteAria', { name: item.name }));
      del.addEventListener('click', async () => {
        if (!window.confirm(t('lib.deleteConfirm', { name: item.name }))) return;
        try {
          await deleteScore(item.id);
          await refreshLibrary();
        } catch (err) {
          console.error(err);
          setLibStatus(t('lib.deleteFailed'));
        }
      });
      li.append(open, del);
      return li;
    }));
  } catch (err) {
    console.error(err);
    els.libList.replaceChildren();
    setLibStatus(t('lib.unavailable'));
  }
}

function openLibrary(): void {
  closePopover();
  if (!els.ref.hidden) closeReference();
  els.lib.hidden = false;
  els.libClose.focus();
  void refreshLibrary();
}

function closeLibrary(): void {
  els.lib.hidden = true;
  els.library.focus();
}

els.library.addEventListener('click', () => (els.lib.hidden ? openLibrary() : closeLibrary()));
els.libraryEmpty.addEventListener('click', openLibrary);
els.libClose.addEventListener('click', closeLibrary);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !els.lib.hidden) closeLibrary(); });

els.file.addEventListener('change', async () => {
  const file = els.file.files?.[0];
  if (!file) return;
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const name = file.name.replace(/\.[^.]+$/, '');
    if (!(await openContent(bytesToContent(bytes), name, true))) {
      setLibStatus(null);
      return;
    }
    closeLibrary();
    try {
      const saved = await saveScore(name, bytes);
      currentName = saved.name;
      toast(t('lib.saved'));
    } catch (err) {
      console.error(err);
      toast(t('lib.saveFailed'));
    }
  } finally {
    els.file.value = '';
  }
});

els.sample.addEventListener('click', () => {
  void openContent(sampleXml(), t('sample.name'), false);
});

els.staff.addEventListener('change', () => {
  stopPlayback(false);
  timeline = null;
  view.setStaff(Number(els.staff.value));
  closePopover();
  view.start();
  drawStudyLayer();
  refreshPanel();
});

// ---------------------------------------------------------------------------
// Zoom e redimensionamento
// ---------------------------------------------------------------------------
/** Redesenha mantendo o cursor na mesma nota. */
function rerender(): void {
  if (!view.isLoaded || els.paper.hidden) return;
  const cur = view.current();
  closePopover();
  view.setZoom(zoom);
  view.render();
  if (cur.kind === 'note') view.seekTo(cur.info.note);
  else if (cur.kind === 'rest' && cur.rest) view.seekTo(cur.rest.note);
  else view.start();
  drawStudyLayer();
  refreshPanel();
}

function changeZoom(delta: number): void {
  zoom = Math.min(2, Math.max(0.5, Math.round((zoom + delta) * 10) / 10));
  store.set('flauta.zoom', String(zoom));
  rerender();
}
els.zoomIn.addEventListener('click', () => changeZoom(0.1));
els.zoomOut.addEventListener('click', () => changeZoom(-0.1));

let lastWidth = 0;
let resizeTimer = 0;
new ResizeObserver(() => {
  const w = els.scroll.clientWidth;
  if (w === lastWidth) return;
  lastWidth = w;
  window.clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    rerender();
    if (!els.ref.hidden) void renderMiniScores();
  }, 250);
}).observe(els.scroll);

window.addEventListener('resize', () => { if (!els.popover.hidden) positionPopover(); });

// ---------------------------------------------------------------------------
// Idioma (EN padrão; a escolha fica salva e a página recarrega para aplicar)
// ---------------------------------------------------------------------------
document.querySelectorAll<HTMLSelectElement>('select.lang-select').forEach((select) => {
  select.innerHTML = LANGS.map((l) => `<option value="${l.id}">${l.label}</option>`).join('');
  select.value = getLang();
  select.addEventListener('change', () => {
    if (!isLang(select.value)) return;
    setLang(select.value);
    window.location.reload();
  });
});

// ---------------------------------------------------------------------------
// Início
// ---------------------------------------------------------------------------
els.paper.hidden = true;
renderPanel({ kind: 'none' });

(async () => {
  const saved = store.get('flauta.last');
  if (saved) {
    try {
      const { name, content } = JSON.parse(saved) as { name: string; content: string };
      await openContent(content, name, false);
      return;
    } catch { /* arquivo salvo inválido: mostra a tela inicial */ }
  }
})();

// ---------------------------------------------------------------------------
// Uso offline (service worker, só no build: em dev ele guardaria arquivos velhos)
// ---------------------------------------------------------------------------
function toast(message: string): void {
  const el = document.createElement('div');
  el.className = 'toast';
  el.setAttribute('role', 'status');
  el.textContent = message;
  document.body.appendChild(el);
  window.setTimeout(() => el.remove(), 4500);
}

if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
  const firstInstall = !navigator.serviceWorker.controller;
  navigator.serviceWorker
    .register('./sw.js')
    .then((reg) => {
      if (!firstInstall) return;
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'activated') toast(t('offline.ready'));
      });
    })
    .catch((err) => console.warn(t('offline.failed'), err));
}
