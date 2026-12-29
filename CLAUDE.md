# Flauta Partitura

Web app (Vite + TypeScript + OpenSheetMusicDisplay) para quem já lê música e quer aprender flauta transversal em Dó, pé em Dó (sem conhecer a flauta). O app mostra a partitura MusicXML com cursor, o nome da nota (com a origem do acidente) e o dedilhado.

Leia o `README.md` antes de mexer: ele tem o blueprint, o roadmap e os riscos.

## Idioma e tom

- A interface tem **inglês (padrão) e português do Brasil**. Todo texto visível vem de `src/locales/*.ts` (via `t()`) ou de `src/{guide,reference,registers}.{en,pt-BR}.json`; nunca deixe texto fixo em `index.html` (use `data-i18n*`) nem em `main.ts`. Ao mudar um texto, mude os dois idiomas (um teste confere chaves e marcadores).
- Comentários e conversa em **português do Brasil**; README em inglês (`README.md`) e português (`README.pt-BR.md`).
- Nomes de código (funções, variáveis, arquivos) em inglês ou como já estão no projeto.
- Uso principal é no **celular e tablet** (60 a 70%), depois desktop. Todo trabalho de interface começa pelo celular (390px de largura).

## Comandos

```bash
npm install
npm run dev            # servidor local
npm test               # vitest: notes, fingerings, guide, score, timeline (OSMD + jsdom)
npm run build          # tsc --noEmit + vite build
npm run build:single   # um único .html autocontido em dist-single/ (usa --mode single; funciona no Windows)
```

Rode `npx tsc --noEmit` e `npm test` antes de dar qualquer tarefa por terminada.

## Estrutura

- `src/notes.ts`: nomes, MIDI, armadura, origem do acidente. Código puro, sem DOM nem OSMD.
- `src/fingerings.ts`: tabela nota → dedilhado (C4 a C♯6).
- `src/diagram.ts`: SVG do diagrama (cores por variáveis CSS).
- `src/score.ts`: adaptador do OSMD (análise da partitura, contexto de cada compasso, cursor, mapa de cliques de notas e símbolos).
- `src/i18n.ts` + `src/locales/{en,pt-BR}.ts`: idioma (padrão `en`, escolha em `localStorage` `flauta.lang`; trocar recarrega a página), `t()` e `translateDocument()`. Os testes rodam em pt-BR (`tests/setup.ts`); `tests/i18n.test.ts` cobre o inglês e a paridade.
- `src/guide.ts` + `src/guide.{en,pt-BR}.json`: guia de partitura. Código puro que monta as explicações; textos nos JSON.
- `src/reference.ts` + `src/reference.{en,pt-BR}.json`: menu de referência (?), tabela de armaduras e pautas de exemplo geradas em MusicXML. Itens com `"ref"` reaproveitam textos do guia (um teste confere que todas as referências existem).
- `src/registers.ts` + `src/registers.{en,pt-BR}.json`: guia dos registros (como fazer, erros comuns com causa e correção, sons de referência, exercício de harmônicos) e a ilustração em SVG (perfil dos lábios e bocal + abertura de frente). Os níveis de abertura/velocidade/direção/cobertura ficam em `LEVELS` e alimentam o desenho e os medidores. Aparece no modal do selo do registro e na seção "Registros: como tocar" da referência. Texto de técnica de sopro: conferir com um professor antes de mudar.
- `src/timeline.ts`: linha do tempo do playback (marcas de cursor, notas que soam, cliques, fermatas) e `Sequencer` (tempo da partitura → segundos, andamento ajustável). Código puro, testado.
- `src/audio.ts`: Web Audio (voz de flauta, clique) e `Player`, que agenda ~150 ms à frente e chama `onMark` quando cada nota soa, descontando a latência da saída.
- `src/library.ts` + `scripts/serve.mjs`: biblioteca de partituras. O servidor de produção serve o `dist/` e guarda os arquivos em `FLUTE_LIBRARY` (padrão `~/flute-sheet-library`, **fora do repo** por direitos autorais) com a API `/api/scores` (GET lista, GET/:id, POST ?name=, DELETE/:id). Escuta só em 127.0.0.1 (pode ficar atrás de um proxy HTTPS, como `tailscale serve`). Sem o servidor (dev, .html solto) a biblioteca mostra aviso e o "Enviar partitura" continua abrindo arquivos. O service worker não intercepta `/api/`.
- `src/sw.template.js`: service worker. O plugin em `vite.config.ts` (`writeBundle`) troca a versão e a lista de arquivos e grava `sw.js` no build. Só registra em produção (`import.meta.env.PROD`).
- `scripts/icons.mjs`: gera os PNG de `public/` a partir de `icon.svg` (no Windows, rodar pelo PowerShell).
- `src/main.ts`: interface (painel, janelinha, referência, modo estudo, tocar, arquivos, zoom, redimensionamento). Expõe `window.__flauta.view` e `.player` para o e2e.
- `src/style.css`: tema claro/escuro e layout responsivo.
- `src/example.{en,pt-BR}.musicxml`: peça original de teste (o app carrega a do idioma atual).
- `e2e/e2e.mjs`: teste de navegador (ver abaixo).

## Armadilhas já descobertas (não redescubra)

- **OSMD, oitava e MIDI**: `Pitch.Octave` do OSMD é a oitava MusicXML **menos 3**; o MIDI é `getHalfTone() + 12`. Conferido em Node (C4 → octave 1, halfTone 48).
- **OSMD, armadura**: `SourceMeasure.getKeyInstruction(staff)` só devolve a armadura nos compassos em que ela é **declarada**. É preciso carregar a última até a próxima mudança (já feito em `analyzeSheet`). Um teste cobre isso.
- **Cursor nas pontas**: ao passar da última ou da primeira posição, o iterador entra num estado sem notas. `ScoreView.step` volta uma posição nesses casos. Não simplifique.
- **.mxl**: o OSMD reconhece o zip se o conteúdo chegar como string binária começando com `PK`. `readFile` em `main.ts` faz isso.
- **Layout da grade**: `#app` precisa de `grid-template-columns: minmax(0, 1fr)`, senão o conteúdo largo do OSMD estica a coluna e corta a barra e o botão ▶ no celular.
- **Mapa de cliques**: `getSVGGElement()` e `getNoteheadSVGs()` existem só no backend SVG (VexFlow). A área de toque é maior que a cabeça da nota de propósito.
- **Testes com jsdom**: não use `import.meta.url` com `readFileSync` (esquema de URL inválido no jsdom); use caminho relativo à raiz.
- **OSMD, figura da nota**: `Note.NoteTypeXml` não é confiável (colcheia vem 0). Use `TypeLength` (figura sem ponto) + `DotsXml`; `Length` é a duração real (com ponto e quiáltera). Sem `<type>` no MusicXML (pausa de compasso inteiro do MuseScore), `TypeLength` vem 0.
- **OSMD, troca de clave**: fica em `LastInstructionsStaffEntries` do compasso **anterior** e é desenhada no fim dele. `measureContexts` carrega para o próximo; no clique, clave na metade direita do compasso usa o contexto do próximo.
- **SVG do OSMD/VexFlow**: grupos com classe `vf-clef`, `vf-keysignature`, `vf-timesignature`, `vf-stavetempo` ficam dentro de `.vf-measure` (id = número do compasso; id negativo = compasso de aviso no fim da linha, vale para o próximo). `vf-stavetie` (ligadura de valor), `vf-curve` (de expressão), `vf-text` (dinâmicas, termos, título; `measure-number` tem classe própria). O `.staffline` tem id `${instrumento.Name}${instrumento.Id}-${pauta.Id}`. Barras de compasso não têm grupo: a área vem de `getVFStave()` convertida com `svg.getScreenCTM()`.
- **Título**: o OSMD não quebra o título em linhas; `ScoreView.fitTitle` diminui a fonte no celular.
- **OSMD, ligadura de expressão**: `Note.NoteSlurs` só aparece na primeira e na última nota da ligadura. `buildTimeline` mantém o conjunto de ligaduras abertas para saber das notas do meio.
- **OSMD, andamento**: `SourceMeasure.TempoInBPM` está em semínimas por minuto quando há `<sound tempo>` (o MuseScore sempre grava) e também converte semínima pontuada; metrônomo em colcheia sem `<sound>` **não** é convertido.
- **Web Audio**: o `AudioContext` só pode nascer/retomar dentro de um toque. Um `.click()` vindo de script (ferramenta de JS do navegador interno) não conta como gesto; use um clique de verdade (`computer` com `ref`). No Puppeteer, `page.click` conta.
- **Cursor durante o playback**: use `ScoreView.advanceTo` (anda poucos passos), não `seekTo` (volta ao começo a cada nota).
- **No celular cada linha costuma ter um compasso**, então clave e armadura aparecem em todo compasso. Não é bug.

## Regras do domínio

- **Dedilhados**: não invente. Conferir em fonte confiável (Yamaha, Woodwind Fingering Guide) e dizer a fonte. Quando faltar certeza, a nota fica **fora da tabela** e o app mostra "não cadastrado". As fontes online divergem entre si, então toda alteração na tabela precisa de teste e de aviso ao dono do projeto para conferir com um professor ou o método.
- **Direitos autorais**: não transcreva melodias protegidas (como Chega de Saudade). O repositório só traz peça original. Use arquivos próprios exportados do MuseScore.
- **Acidentes**: valem no mesmo compasso, na mesma pauta e na mesma oitava. A origem (armadura, escrito, ainda valendo, bequadro, ligada) é a função principal do app, porque ele quer treinar a leitura.

## Teste de navegador (e2e)

`npm i --no-save puppeteer-core`, `npm run build:single`, servir `dist-single/` em `http://localhost:4173` (`npx vite preview --outDir dist-single --port 4173`) e rodar `node e2e/e2e.mjs` (variáveis opcionais: `BASE_URL`, `OUT`, `CHROME_PATH`, `UI_LANG`; o roteiro fixa a interface em pt-BR porque confere textos em português, e no fim confere o padrão em inglês e o seletor). O script usa um Chrome/Edge instalado (no Windows, o Edge em `C:/Program Files (x86)/Microsoft/Edge`); sem nenhum, cai no `@sparticuz/chromium` (só Linux, instale com `npm i --no-save @sparticuz/chromium`). **No Windows, rode o e2e pelo PowerShell**: pelo Bash do Claude Code o Edge sai na hora sem abrir.

O script percorre o exemplo no tamanho de celular, confere a sequência de notas, as pontas do cursor, o toque numa nota, "Mover cursor até aqui", os alvos do guia (clave, fórmula, mf, rit.), a referência com as pautas de exemplo, o modo estudo, tocar/pausar/parar, o desktop e, num contexto anônimo, o service worker e o uso sem rede. Grava capturas de tela em `e2e/out/` e sai com código 1 se algum `check` falhar.

Ao trocar de celular para desktop no Puppeteer, use uma **página nova** (trocar `isMobile` recarrega a página e perde o estado).

Ainda não coberto por teste automático: abrir `.mxl` pelo seletor de arquivo (foi verificado à mão), recarregar com arquivo salvo, arquivo inválido volta à tela inicial, o som em si (só o sinal foi medido com `OfflineAudioContext`).

O app guarda o último arquivo aberto no `localStorage` e o reabre ao recarregar a página. Bom para testar com arquivo real; não publique nem copie o conteúdo de partituras protegidas.

## Estado e próximos passos

Fases 1 (MVP), 2 (guia, referência, modo estudo) e 3 (playback, andamento, metrônomo) prontas, e o app funciona offline. Próximo, na ordem do roadmap do README:

1. Fase 4: fileira de mini-diagramas alinhada sob cada nota.
2. Restos da fase 3: dinâmicas no volume, fazer as repetições no playback e no cursor.
3. Restos da fase 2: grampos de crescendo/diminuendo, segno/coda desenhados, cifras com arquivo real.

Pendências conhecidas:

- Dedilhados de Ré6 em diante.
- Testar com um arquivo real do MuseScore (várias vozes, repetições, cifras) e em aparelho de verdade (Safari/iOS).
- Verificar como o cursor do OSMD se comporta com repetições.
