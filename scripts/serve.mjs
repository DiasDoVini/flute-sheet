// Servidor de produção do Flauta Partitura: serve o dist/ e guarda a biblioteca de partituras.
//
//   node scripts/serve.mjs [pasta-do-dist] [porta]
//
// Biblioteca: uma pasta com os arquivos .mxl/.musicxml/.xml (variável FLUTE_LIBRARY; padrão
// ~/flute-sheet-library). Fica FORA do repositório de propósito: as partituras são compradas e
// protegidas por direitos autorais, não podem ir para o git.
//
// API (mesma origem do app):
//   GET    /api/scores         -> [{ id, name, ext, size, modified }]  (mais recentes primeiro)
//   GET    /api/scores/:id     -> o arquivo
//   POST   /api/scores?name=X  -> corpo = arquivo; grava (ou substitui) e devolve o item
//   DELETE /api/scores/:id     -> apaga
//
// Escuta só em 127.0.0.1 (a exposição é feita pelo `tailscale serve`).
import { createServer } from 'node:http';
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { extname, join, resolve, sep } from 'node:path';

const root = resolve(process.argv[2] ?? 'dist');
const port = Number(process.argv[3] ?? 5174);
const library = resolve(process.env.FLUTE_LIBRARY ?? join(homedir(), 'flute-sheet-library'));
const MAX_BYTES = 25 * 1024 * 1024;
const EXTS = new Set(['.mxl', '.musicxml', '.xml']);
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.ico': 'image/x-icon',
};

await mkdir(library, { recursive: true });

/** Nome seguro para virar nome de arquivo (sem separadores, sem caracteres proibidos no Windows). */
function cleanName(raw) {
  const s = String(raw ?? '')
    .replace(/\.(mxl|musicxml|xml)$/i, '')
    .replace(/[\u0000-\u001f<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 120);
  return s;
}

async function listScores() {
  const items = [];
  for (const file of await readdir(library)) {
    const ext = extname(file).toLowerCase();
    if (!EXTS.has(ext)) continue;
    const info = await stat(join(library, file));
    if (!info.isFile()) continue;
    const name = file.slice(0, -ext.length);
    items.push({ id: name, name, ext: ext.slice(1), size: info.size, modified: info.mtimeMs });
  }
  return items.sort((a, b) => b.modified - a.modified);
}

/** Procura o arquivo pelo nome na listagem do diretório (nunca monta caminho com texto do cliente). */
async function findFile(id) {
  const wanted = cleanName(id);
  if (!wanted) return null;
  const file = (await readdir(library)).find((f) => EXTS.has(extname(f).toLowerCase()) && f.slice(0, -extname(f).length) === wanted);
  return file ? join(library, file) : null;
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BYTES) throw Object.assign(new Error('grande demais'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const json = (res, status, data) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
};

async function api(req, res, url) {
  // Bloqueia escrita vinda de outra página aberta no navegador (CSRF): a origem tem que ser a deste servidor.
  if (req.method !== 'GET') {
    const origin = req.headers.origin;
    if (origin && new URL(origin).host !== req.headers.host) return json(res, 403, { error: 'origem não permitida' });
  }
  const parts = url.pathname.split('/').filter(Boolean); // ['api', 'scores', id?]
  if (parts[1] !== 'scores') return json(res, 404, { error: 'não encontrado' });
  const id = parts[2] ? decodeURIComponent(parts[2]) : null;

  if (req.method === 'GET' && !id) return json(res, 200, await listScores());

  if (req.method === 'GET' && id) {
    const file = await findFile(id);
    if (!file) return json(res, 404, { error: 'não encontrado' });
    res.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'no-store' });
    return res.end(await readFile(file));
  }

  if (req.method === 'POST' && !id) {
    const name = cleanName(url.searchParams.get('name'));
    if (!name) return json(res, 400, { error: 'nome inválido' });
    const body = await readBody(req);
    if (body.length === 0) return json(res, 400, { error: 'arquivo vazio' });
    const ext = body[0] === 0x50 && body[1] === 0x4b ? '.mxl' : '.musicxml';
    const old = await findFile(name);
    await writeFile(join(library, name + ext), body);
    if (old && old !== join(library, name + ext)) await rm(old); // mesmo nome com outra extensão: substitui
    const saved = (await listScores()).find((s) => s.id === name);
    return json(res, 200, saved);
  }

  if (req.method === 'DELETE' && id) {
    const file = await findFile(id);
    if (!file) return json(res, 404, { error: 'não encontrado' });
    await rm(file);
    return json(res, 200, { ok: true });
  }

  return json(res, 405, { error: 'método não permitido' });
}

async function staticFile(res, pathname) {
  const decoded = decodeURIComponent(pathname);
  let file = resolve(join(root, decoded));
  if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403).end(); return; }
  if ((await stat(file).catch(() => null))?.isDirectory()) file = join(file, 'index.html');
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': types[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache', // o service worker precisa revalidar para pegar versões novas
    });
    res.end(body);
  } catch {
    res.writeHead(404).end('not found');
  }
}

createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (url.pathname.startsWith('/api/')) await api(req, res, url);
    else await staticFile(res, url.pathname);
  } catch (err) {
    if (!res.headersSent) json(res, err.status ?? 500, { error: err.status === 413 ? 'arquivo grande demais' : 'erro interno' });
    else res.end();
  }
}).listen(port, '127.0.0.1', () => console.log(`Flauta Partitura em http://127.0.0.1:${port} — biblioteca: ${library}`));
