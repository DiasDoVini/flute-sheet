import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { viteSingleFile } from 'vite-plugin-singlefile';

/**
 * Gera o service worker (sw.js) depois do build, com a lista final de
 * arquivos (inclusive os de public/) e uma versão que muda quando qualquer
 * arquivo muda. Roda em writeBundle para pegar o bundle já com o
 * vite-plugin-singlefile aplicado.
 */
function serviceWorker(): Plugin {
  let publicDir = '';
  return {
    name: 'flauta-service-worker',
    apply: 'build',
    configResolved(config) {
      publicDir = config.publicDir;
    },
    writeBundle(options, bundle) {
      const outDir = options.dir!;
      const hash = createHash('sha256');
      const files: string[] = [];
      for (const [name, item] of Object.entries(bundle).sort(([a], [b]) => a.localeCompare(b))) {
        if (name.endsWith('.map')) continue;
        files.push(name);
        hash.update(name).update(item.type === 'chunk' ? item.code : item.source);
      }
      for (const name of readdirSync(publicDir).sort()) {
        if (!files.includes(name)) files.push(name);
        hash.update(name).update(readFileSync(join(publicDir, name)));
      }
      const template = readFileSync('src/sw.template.js', 'utf-8');
      hash.update(template);
      const version = hash.digest('hex').slice(0, 12);
      const assets = ['./', ...files.map((f) => `./${f}`)];
      const sw = template
        .replace("const VERSION = '__VERSION__';", `const VERSION = '${version}';`)
        .replace('const ASSETS = __ASSETS__;', `const ASSETS = ${JSON.stringify(assets)};`);
      if (sw.includes('__VERSION__') || sw.includes('__ASSETS__')) throw new Error('sw.template.js: marcadores não trocados');
      writeFileSync(join(outDir, 'sw.js'), sw);
    },
  };
}

// `vite build --mode single` gera um único .html autocontido (bom para abrir direto no celular).
// Usa o modo do Vite em vez de variável de ambiente para funcionar também no Windows.
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [...(mode === 'single' || process.env.SINGLEFILE ? [viteSingleFile()] : []), serviceWorker()],
  build: { chunkSizeWarningLimit: 4000 },
  test: { environment: 'node', setupFiles: ['tests/setup.ts'] },
}));
