import { describe, expect, it } from 'vitest';
import { bytesToContent, describeItem } from '../src/library';

describe('library', () => {
  it('.mxl (zip, começa com PK) vira string binária sem alterar os bytes', () => {
    const zip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0x80, 0x00]);
    const s = bytesToContent(zip);
    expect(Array.from(s, (c) => c.charCodeAt(0))).toEqual(Array.from(zip));
  });

  it('.musicxml vira texto UTF-8', () => {
    const xml = '<?xml version="1.0"?><título>Saudade</título>';
    expect(bytesToContent(new TextEncoder().encode(xml))).toBe(xml);
  });

  it('descreve o item com extensão e tamanho', () => {
    const text = describeItem({ id: 'a', name: 'a', ext: 'mxl', size: 85 * 1024, modified: Date.UTC(2026, 9, 9, 12) });
    expect(text).toContain('mxl');
    expect(text).toContain('85 KB');
  });
});
