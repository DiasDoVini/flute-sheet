// Gera os ícones PNG a partir de public/icon.svg (o iOS não aceita SVG na tela inicial).
// Uso: npm i --no-save puppeteer-core && node scripts/icons.mjs   (no Windows, pelo PowerShell)
import puppeteer from 'puppeteer-core';
import { existsSync, readFileSync } from 'node:fs';

const svg = readFileSync('public/icon.svg', 'utf-8');
// versão sem cantos arredondados: o iOS e o Android (maskable) recortam o ícone sozinhos
const square = svg.replace(/(<rect width="128" height="128") rx="\d+"/, '$1');

const exe = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
].filter(Boolean).find((p) => existsSync(p));
if (!exe) throw new Error('Nenhum Chrome/Edge encontrado (defina CHROME_PATH).');

const browser = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
const jobs = [
  ['public/apple-touch-icon.png', 180, square],
  ['public/icon-192.png', 192, svg],
  ['public/icon-512.png', 512, svg],
  ['public/icon-maskable-512.png', 512, square],
];
for (const [file, size, source] of jobs) {
  await page.setViewport({ width: size, height: size, deviceScaleFactor: 1 });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${source.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`,
  );
  await page.screenshot({ path: file, omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  console.log(file, size);
}
await browser.close();
