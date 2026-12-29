// Biblioteca de partituras guardada no servidor (scripts/serve.mjs, rota /api/scores).
// Sem o servidor (build aberto direto, modo dev sem a API) as chamadas falham e o app segue só com "Abrir".

import { locale, t } from './i18n';

export interface LibraryItem {
  id: string;
  name: string;
  ext: 'mxl' | 'musicxml' | 'xml';
  size: number;
  /** ms desde 1970 */
  modified: number;
}

const BASE = './api/scores';

/** .mxl (zip) vira string binária; .musicxml/.xml vira texto UTF-8. É o formato que o OSMD aceita. */
export function bytesToContent(buf: Uint8Array): string {
  if (buf[0] === 0x50 && buf[1] === 0x4b) {
    let s = '';
    const chunk = 0x8000;
    for (let i = 0; i < buf.length; i += chunk) s += String.fromCharCode(...buf.subarray(i, i + chunk));
    return s;
  }
  return new TextDecoder('utf-8').decode(buf);
}

async function ok(res: Response): Promise<Response> {
  if (!res.ok) throw new Error(t('lib.errorStatus', { status: res.status }));
  return res;
}

export async function listScores(): Promise<LibraryItem[]> {
  const res = await ok(await fetch(BASE, { cache: 'no-store' }));
  const data: unknown = await res.json();
  if (!Array.isArray(data)) throw new Error(t('lib.errorResponse'));
  return data as LibraryItem[];
}

export async function fetchScore(id: string): Promise<string> {
  const res = await ok(await fetch(`${BASE}/${encodeURIComponent(id)}`, { cache: 'no-store' }));
  return bytesToContent(new Uint8Array(await res.arrayBuffer()));
}

/** Grava (ou substitui, se já existe uma com o mesmo nome). */
export async function saveScore(name: string, bytes: Uint8Array): Promise<LibraryItem> {
  const res = await ok(await fetch(`${BASE}?name=${encodeURIComponent(name)}`, { method: 'POST', body: new Blob([bytes as BlobPart]) }));
  return (await res.json()) as LibraryItem;
}

export async function deleteScore(id: string): Promise<void> {
  await ok(await fetch(`${BASE}/${encodeURIComponent(id)}`, { method: 'DELETE' }));
}

export function describeItem(item: LibraryItem, loc = locale()): string {
  const kb = item.size < 1024 * 1024 ? `${Math.max(1, Math.round(item.size / 1024))} KB` : `${(item.size / 1024 / 1024).toFixed(1)} MB`;
  const date = new Date(item.modified).toLocaleDateString(loc, { day: 'numeric', month: 'short', year: 'numeric' });
  return t('lib.item', { ext: item.ext, size: kb, date });
}
