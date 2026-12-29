import puppeteer from 'puppeteer-core';
import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const OUT = process.env.OUT ?? fileURLToPath(new URL('./out', import.meta.url));
mkdirSync(OUT, { recursive: true });

// Navegador: CHROME_PATH, um Chrome/Edge instalado, ou o Chromium empacotado do @sparticuz/chromium (Linux)
const LOCAL = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean).find((p) => existsSync(p));
async function launch() {
  if (LOCAL) return puppeteer.launch({ executablePath: LOCAL, headless: true, args: ['--no-sandbox'] });
  const chromium = (await import('@sparticuz/chromium')).default;
  return puppeteer.launch({ args: [...chromium.args, '--no-sandbox'], executablePath: await chromium.executablePath(), headless: 'shell' });
}
const browser = await launch();

// A interface é inglesa por padrão; este roteiro confere textos em português, então fixa o idioma
// (UI_LANG=en roda só as verificações que não dependem de texto: veja o bloco de idioma no fim).
const UI_LANG = process.env.UI_LANG ?? 'pt-BR';
const pinLang = (p) => p.evaluateOnNewDocument((l) => { try { localStorage.setItem('flauta.lang', l); } catch { /* sem storage */ } }, UI_LANG);

const failures = [];
const check = (ok, what) => { if (!ok) failures.push(what); console.log(ok ? 'ok  ' : 'FALHA', what); };
const page = await browser.newPage();
await pinLang(page);
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
await page.goto('' + (process.env.BASE_URL ?? 'http://localhost:4173') + '/index.html', { waitUntil: 'load' });
await page.click('#btn-sample');
await page.waitForSelector('#score svg', { timeout: 20000 });
await new Promise((r) => setTimeout(r, 800));

const read = () => page.evaluate(() => ({
  name: document.querySelector('#p-info .note-name')?.textContent,
  pt: document.querySelector('#p-info .note-pt')?.textContent,
  badge: document.querySelector('#p-detail .badge')?.textContent,
  origin: document.querySelector('#p-detail .origin')?.textContent,
  meta: document.querySelector('#p-detail .meta')?.textContent,
  register: document.querySelector('#p-diagram .reg-badge')?.firstChild?.textContent,
  diagramHeight: document.getElementById('p-diagram').offsetHeight,
  diagram: !!document.querySelector('#p-diagram svg'),
  on: document.querySelectorAll('#p-diagram .k.on').length,
}));

const seq = [];
seq.push(await read());
for (let i = 0; i < 30; i++) {
  await page.click('#btn-next');
  const s = await read();
  seq.push(s);
  if (s.name === 'Pausa') break;
}
console.log('SEQ', seq.map((s) => s.name).join(' '));
// o diagrama guarda o mesmo lugar em todas as notas e na pausa; o selo mostra o registro
const panelHeights = new Set(seq.map((s) => s.diagramHeight));
console.log('ALTURAS DO DIAGRAMA', [...panelHeights].join(','));
const regs = Object.fromEntries(seq.filter((s) => s.register).map((s) => [s.name, s.register]));
check(panelHeights.size === 1, 'diagrama com altura fixa entre notas e na pausa');
check(regs.D4 === 'Registro grave' && regs.D5 === 'Registro médio', `selo do registro (${regs.D4}, ${regs.D5})`);
check(!seq.find((s) => s.name === 'Pausa')?.register, 'pausa sem selo de registro');
console.log('first', JSON.stringify(seq[0]));
const bb = seq.find((s) => s.name === 'B♭4');
console.log('Bb4', JSON.stringify(bb));
const nat = seq.filter((s) => s.badge === 'bequadro').slice(0, 2);
console.log('bequadro', JSON.stringify(nat.map((s) => s.origin)));
console.log('tied', JSON.stringify(seq.find((s) => s.badge === 'ligada')));

// passar do fim: tem que ficar na ultima posicao
for (let i = 0; i < 4; i++) await page.click('#btn-next');
console.log('after end x4', (await read()).name);
// voltar ao inicio e passar do comeco
for (let i = 0; i < 40; i++) await page.click('#btn-prev');
console.log('after back x40', (await read()).name);
await page.click('#btn-next');
console.log('then next', (await read()).name);
await page.click('#btn-prev');
console.log('then prev', (await read()).name);

await page.screenshot({ path: OUT + '/mobile-start.png' });

// clicar numa nota da partitura: pega o centro da 3a cabeca de nota
const target = await page.evaluate(() => {
  const heads = [...document.querySelectorAll('#score .vf-notehead')];
  const r = heads[2]?.getBoundingClientRect();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2, n: heads.length } : null;
});
console.log('heads', target?.n);
await page.touchscreen.tap(target.x, target.y);
await new Promise((r) => setTimeout(r, 300));
const pop = await page.evaluate(() => ({
  hidden: document.getElementById('popover').hidden,
  text: document.getElementById('popover').innerText.replace(/\n+/g, ' | '),
  selected: document.querySelectorAll('.note-selected').length,
}));
console.log('POP', JSON.stringify(pop));
await page.screenshot({ path: OUT + '/mobile-popover.png' });

await page.click('[data-action="seek"]');
await new Promise((r) => setTimeout(r, 300));
console.log('after seek', JSON.stringify(await read()), 'popoverHidden', await page.evaluate(() => document.getElementById('popover').hidden));

// ---------------------------------------------------------------- guia de partitura
const summary = await page.evaluate(() => window.__flauta.view.targetSummary());
console.log('ALVOS', JSON.stringify(summary));
for (const k of ['note', 'rest', 'clef', 'key', 'time', 'tempo', 'tie', 'slur', 'text', 'measureNumber', 'barline']) {
  check(summary[k] > 0, `alvo clicável: ${k}`);
}
const closePop = () => page.evaluate(() => document.querySelector('#popover [data-action=close]')?.click());
async function tapEl(selector, filterText) {
  const box = await page.evaluate((sel, txt) => {
    const el = [...document.querySelectorAll(sel)].find((e) => !txt || e.textContent === txt);
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, selector, filterText ?? null);
  if (!box) return null;
  await new Promise((r) => setTimeout(r, 150));
  const again = await page.evaluate((sel, txt) => {
    const el = [...document.querySelectorAll(sel)].find((e) => !txt || e.textContent === txt);
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }, selector, filterText ?? null);
  await page.touchscreen.tap(again.x, again.y);
  await new Promise((r) => setTimeout(r, 250));
  return page.evaluate(() => {
    const p = document.getElementById('popover');
    return p.hidden ? null : p.innerText.split('\n')[0];
  });
}
check((await tapEl('#score .vf-clef')) === 'Clave de Sol', 'toque na clave');
await closePop();
check((await tapEl('#score .vf-timesignature')) === 'Fórmula de compasso 2/4', 'toque na fórmula de compasso');
await page.screenshot({ path: OUT + '/mobile-guia-compasso.png' });
await closePop();
check((await tapEl('#score .vf-text', 'mf')) === 'mf (mezzo-forte)', 'toque na dinâmica mf');
await closePop();
check((await tapEl('#score .vf-text', 'rit.')) === 'ritardando (rit.)', 'toque no rit.');
await closePop();

// referência (?) e modo estudo
await page.click('#btn-help');
await page.waitForFunction(() => document.querySelectorAll('.mini-score svg').length === 5, { timeout: 20000 });
check(true, 'referência abre com as 5 pautas de exemplo');
await page.screenshot({ path: OUT + '/mobile-referencia.png' });
const rangeNote = await page.evaluate(() => {
  const box = document.querySelector('.mini-score[data-score=range]');
  box.scrollIntoView({ block: 'center' });
  const h = box.querySelectorAll('.vf-notehead')[7];
  const r = h.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
});
await page.touchscreen.tap(rangeNote.x, rangeNote.y);
await new Promise((r) => setTimeout(r, 250));
const refPop = await page.evaluate(() => ({
  first: document.getElementById('popover').innerText.split('\n')[0],
  diagram: !!document.querySelector('#popover svg.fingering'),
  seek: !!document.querySelector('#popover [data-action=seek]'),
}));
check(refPop.first === 'C5' && refPop.diagram && !refPop.seek, `nota da pauta de extensão (${refPop.first})`);
await page.screenshot({ path: OUT + '/mobile-referencia-nota.png' });
await closePop();
await page.click('#study-toggle');
await page.click('#ref-close');
await new Promise((r) => setTimeout(r, 300));
const marks = await page.evaluate(() => document.querySelectorAll('.study-mark').length);
check(marks > 10, `modo estudo sublinha elementos (${marks})`);
await page.evaluate(() => document.getElementById('score-scroll').scrollTo(0, 0));
await page.screenshot({ path: OUT + '/mobile-estudo.png' });

// ---------------------------------------------------------------- tocar
await page.click('#btn-stop').catch(() => {});
await page.evaluate(() => { document.getElementById('opt-countin').checked = false; });
const before = (await read()).name;
await page.click('#btn-play');
await new Promise((r) => setTimeout(r, 2200));
const during = await page.evaluate(() => ({
  playing: window.__flauta.player.playing,
  bar: !document.getElementById('playbar').hidden,
  label: document.getElementById('tempo-label').textContent,
  name: document.querySelector('#p-info .note-name')?.textContent,
}));
check(during.playing && during.bar, 'tocar: começa e mostra a barra de andamento');
check(during.label === '♩ = 72 (100%)', `tocar: andamento do exemplo (${during.label})`);
check(during.name !== before, `tocar: o cursor anda junto com o som (${before} → ${during.name})`);
await page.screenshot({ path: OUT + '/mobile-tocando.png' });
await page.click('#btn-play'); // pausa
const paused = await page.evaluate(() => window.__flauta.player.playing);
check(!paused, 'tocar: pausa');
await page.click('#btn-stop');
check((await read()).name === 'D4', 'parar volta ao começo');

// ---------------------------------------------------------------- guia dos registros (modal do selo)
await page.click('#p-diagram button.reg-badge');
await page.waitForSelector('#reg-dialog[open]', { timeout: 5000 });
const dlg = await page.evaluate(() => ({
  title: document.getElementById('reg-dialog-title')?.textContent,
  art: !!document.querySelector('#reg-dialog svg.reg-art'),
  errors: document.querySelectorAll('#reg-dialog .reg-error').length,
  steps: document.querySelectorAll('#reg-dialog .reg-steps li').length,
}));
check(dlg.title === 'Como fazer o registro grave' && dlg.art && dlg.errors >= 3 && dlg.steps >= 3, `modal do registro (${dlg.title})`);
await page.screenshot({ path: OUT + '/mobile-registro.png' });
await page.click('#reg-dialog [data-sound="long"]');
const previewing = await page.evaluate(() => !!window.__flauta.player.previewMaster);
check(previewing, 'som de referência toca');
await page.click('#reg-dialog [data-action="close-reg"]');
const closed = await page.evaluate(() => !document.getElementById('reg-dialog').open && !window.__flauta.player.previewMaster);
check(closed, 'fechar o modal para o som');
await page.click('#btn-help');
await page.waitForSelector('#ref-registros');
const refRegs = await page.evaluate(() => {
  const s = document.getElementById('ref-registros');
  s.scrollIntoView();
  return { arts: s.querySelectorAll('svg.reg-art').length, sounds: s.querySelectorAll('[data-sound]').length };
});
check(refRegs.arts === 3 && refRegs.sounds === 7, `referência: seção dos registros (${JSON.stringify(refRegs)})`);
await page.screenshot({ path: OUT + '/mobile-referencia-registros.png' });
await page.click('#ref-close');

// desktop em pagina nova (trocar isMobile recarrega a pagina)
const page2 = await browser.newPage();
await pinLang(page2);
page2.on('console', (m) => { if (m.type() === 'error') errors.push('p2 ' + m.text()); });
page2.on('pageerror', (e) => errors.push('p2 pageerror: ' + e.message));
await page2.setViewport({ width: 1280, height: 800, deviceScaleFactor: 1 });
await page2.goto('' + (process.env.BASE_URL ?? 'http://localhost:4173') + '/index.html', { waitUntil: 'load' });
await page2.click('#btn-sample');
await page2.waitForSelector('#score svg', { timeout: 20000 });
await new Promise((r) => setTimeout(r, 800));
await page2.screenshot({ path: OUT + '/desktop.png' });
const t2 = await page2.evaluate(() => {
  const heads = [...document.querySelectorAll('#score .vf-notehead')];
  const r = heads[5]?.getBoundingClientRect();
  return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null;
});
await page2.mouse.click(t2.x, t2.y);
await new Promise((r) => setTimeout(r, 300));
console.log('DESKTOP POP', JSON.stringify(await page2.evaluate(() => {
  const p = document.getElementById('popover'); const b = p.getBoundingClientRect();
  return { hidden: p.hidden, left: Math.round(b.left), top: Math.round(b.top), w: Math.round(b.width), h: Math.round(b.height), text: p.innerText.split('\n')[0] };
})));
await page2.screenshot({ path: OUT + '/desktop-popover.png' });
// ---------------------------------------------------------------- uso offline (service worker)
// contexto anônimo: sem service worker de antes, para ver o aviso da primeira instalação
const ctx3 = await browser.createBrowserContext();
const page3 = await ctx3.newPage();
await pinLang(page3);
page3.on('pageerror', (e) => errors.push('p3 pageerror: ' + e.message));
await page3.goto('' + (process.env.BASE_URL ?? 'http://localhost:4173') + '/index.html', { waitUntil: 'load' });
const swReady = await page3.evaluate(async () => {
  if (!('serviceWorker' in navigator)) return false;
  const reg = await Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(r, 15000, null))]);
  return !!reg?.active;
});
check(swReady, 'service worker instalado');
const toastText = await page3.waitForSelector('.toast', { timeout: 10000 }).then((el) => el.evaluate((e) => e.textContent)).catch(() => null);
check(toastText === 'Pronto para usar sem internet.', 'aviso de pronto para uso offline');
await page3.setOfflineMode(true);
await page3.reload({ waitUntil: 'load' });
await page3.click('#btn-sample');
const offlineOk = await page3.waitForSelector('#score svg', { timeout: 20000 }).then(() => true).catch(() => false);
check(offlineOk, 'sem internet: app abre e carrega o exemplo');
await page3.screenshot({ path: OUT + '/offline.png' });
await page3.setOfflineMode(false);

// ---------------------------------------------------------------- idioma: inglês é o padrão, português é opcional
const ctx4 = await browser.createBrowserContext();
const page4 = await ctx4.newPage();
page4.on('pageerror', (e) => errors.push('p4 pageerror: ' + e.message));
await page4.goto('' + (process.env.BASE_URL ?? 'http://localhost:4173') + '/index.html', { waitUntil: 'load' });
const en = await page4.evaluate(() => ({ lang: document.documentElement.lang, button: document.getElementById('btn-library').textContent, select: document.getElementById('empty-lang').value }));
check(en.lang === 'en' && en.button === 'Scores' && en.select === 'en', `idioma padrão é inglês (${JSON.stringify(en)})`);
await Promise.all([page4.waitForNavigation({ waitUntil: 'load' }), page4.select('#empty-lang', 'pt-BR')]);
const pt = await page4.evaluate(() => ({ lang: document.documentElement.lang, button: document.getElementById('btn-library').textContent, saved: localStorage.getItem('flauta.lang') }));
check(pt.lang === 'pt-BR' && pt.button === 'Partituras' && pt.saved === 'pt-BR', `seletor troca para português e lembra (${JSON.stringify(pt)})`);
await ctx4.close();

console.log('ERRORS', JSON.stringify(errors));
check(errors.length === 0, 'sem erros no console');
await browser.close();
if (failures.length) {
  console.log(`\n${failures.length} falha(s):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
