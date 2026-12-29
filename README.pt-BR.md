[English](README.md) | **Português (Brasil)**

# Flauta Partitura

Web app para quem está aprendendo **flauta transversal** (em Dó, pé em Dó) e já lê música: mostra a partitura com um cursor, o **nome da nota** (com a origem do acidente) e o **dedilhado** da nota atual.

Feito para celular e tablet na estante de partitura (uso principal), e também para o computador.

---

## Status

| Fase | O que entrega | Estado |
|---|---|---|
| 1 | MVP: partitura, cursor, painel com nome/acidente/dedilhado, clique na nota | **pronta** |
| 2 | Guia de partitura (clicar em qualquer elemento) e menu de referência | **pronta** (ver pendências) |
| 3 | Playback com andamento ajustável e metrônomo | **pronta** |
| 4 | Fileira de mini-diagramas alinhada sob cada nota | a fazer |
| 5 | Microfone: detecta a nota tocada e diz se acertou | a fazer |
| 6 | PDF → MusicXML (Audiveris ou IA) | a fazer |

## Idioma

A interface e todo o conteúdo explicativo existem em **inglês (padrão)** e **português do Brasil**. Use o seletor de idioma na tela inicial ou no topo do painel de Referência (**?**): a escolha fica salva no aparelho (`localStorage`, chave `flauta.lang`) e a página recarrega para aplicar. A partitura de exemplo também segue o idioma. Os nomes de botões citados neste README (Partituras, Enviar partitura, Carregar exemplo…) são os da interface em português.

Para mexer nos textos: strings da interface em `src/locales/en.ts` e `src/locales/pt-BR.ts` (mesmas chaves, marcadores `{nome}`; um teste confere), e o conteúdo longo em `src/guide.*.json`, `src/reference.*.json` e `src/registers.*.json`. O código lê os textos por `t()` / `guideTexts()` de `src/i18n.ts`.

## Rodando

```bash
npm install
npm run dev            # servidor local (http://localhost:5173)
npm test               # testes (motor de notas, dedilhados, leitura do exemplo)
npm run build          # build normal em dist/
npm run build:single   # um único .html autocontido em dist-single/ (abre direto no celular)
```

Teste de navegador (e2e): veja a seção no `CLAUDE.md`. Em resumo: `npm i --no-save puppeteer-core`, `npm run build:single`, `npx vite preview --outDir dist-single --port 4173` e `node e2e/e2e.mjs`. No Windows ele usa o Edge instalado.

Para usar: **Partituras → Enviar partitura** → escolha um `.musicxml` / `.xml` / `.mxl` (no MuseScore: *Arquivo → Exportar → MusicXML*). Sem arquivo à mão, **Carregar exemplo** abre uma peça curta e original que cobre armadura, bequadros, sincope, ligadura e mudança de tom.

O último arquivo aberto fica salvo no aparelho e volta sozinho ao reabrir.

Toque em qualquer símbolo da partitura (clave, armadura, fórmula de compasso, pausa, ligadura, dinâmica, "rit.", número do compasso, barra final ou de repetição) para ver o que ele quer dizer. O botão laranja do painel **toca** a partitura a partir do cursor, com o cursor andando junto (a barra de espaço também toca e pausa). Durante a reprodução aparece a barra com andamento (− e +, de 30% a 150%), metrônomo e contagem de um compasso antes de começar. Na janelinha de cada nota, **Ouvir** toca só aquela nota.

O app funciona **sem internet** depois da primeira visita (quando servido por http/https) e pode ser adicionado à tela inicial do celular.

O botão **?** abre a referência (figuras, pausas, claves, armaduras, acidentes, articulações, dinâmica, andamento, repetições, extensão da flauta) e o **modo estudo**, que sublinha de leve tudo o que dá para tocar.

---

# Blueprint

## Decisões

- **Web app (PWA)**, funciona no celular, tablet e computador. Backend mínimo só para a biblioteca de partituras salvas (`scripts/serve.mjs`); o resto roda no aparelho.
- **Entrada: MusicXML**, não MIDI. O MIDI só guarda "qual nota, quando, quanto tempo": não tem armadura, ligaduras nem grafia (Si♭ vs Lá♯), então a partitura sairia errada. O MuseScore exporta MusicXML direto, e o OMR (Audiveris) também gera MusicXML. MIDI entra depois só para tocar o som.
- **Flauta em Dó, pé em Dó**: extensão C4–C7, sem transposição (a nota escrita é a nota real).
- **Nome da nota é função principal**, não extra: o objetivo é também treinar a leitura. Por isso o app explica *por que* a nota é aquela (armadura, acidente escrito, bequadro, acidente que ainda vale no compasso, ligadura).
- **Diagrama simplificado**: 6 furos, polegar, Sol♯ e mindinho direito. Cheio = apertado, vazio = solto. As chaves apertadas ficam na cor do registro (verde = grave, azul = médio, rosa = agudo), com um selo "Registro …" em cima da flauta.
- **Como fazer cada registro**: tocar no selo do registro abre um modal com ilustração (lábios e bocal de lado, abertura de frente), medidores de abertura/velocidade/direção/cobertura, passo a passo, sons de referência (nota longa e escala, sintetizados) e erros comuns com causa e correção. A referência (?) tem a seção "Registros: como tocar" com os três e o exercício de harmônicos.
- **Painel estável**: o lugar do diagrama, da linha dos alternativos e da explicação da nota é reservado; na pausa e antes de começar aparece a flauta apagada. O painel não muda de altura entre uma nota e outra.

## Tela

```
┌──────────────────────────────────────────┐
│ Título             [pauta] A− A+ ? Abrir │  barra
├──────────────────────────────────────────┤
│  partitura (OSMD) com cursor             │  rola; toque numa nota ou símbolo abre a janelinha
├──────────────────────────────────────────┤
│ B♭4   ◀ ▶ ⏵   [diagrama de dedilhado]    │  painel: segue o cursor; ⏵ toca
│ Si bemol 4                               │
│ ARMADURA Si♭ — bemol vindo da armadura…  │
└──────────────────────────────────────────┘
```

Três formas de ver a explicação, sem poluir a partitura:

1. **Painel inferior** segue o cursor (◀ ▶, ou setas do teclado).
2. **Janelinha** ao tocar numa nota (ou em qualquer outro símbolo, ver "Guia de partitura"): nome, origem do acidente, dedilhado (e alternativo, quando existe) e "Mover cursor até aqui". Fecha tocando fora, no ✕, em Esc ou tocando a mesma nota de novo.
   - Desktop/tablet: flutua junto da nota.
   - Celular: vira um cartão fixo no topo (flutuar sob o dedo atrapalha).
   - A área de toque é bem maior que a cabeça da nota.
3. **Referência (?)**: tela cheia no celular, painel lateral no tablet/desktop (em telas a partir de 1000 px a partitura se redesenha ao lado, sem ficar coberta). As pautas de exemplo da referência também são clicáveis e mostram nome e dedilhado.

Responsividade: layout fluido, alvos de toque de 44 px ou mais, funciona em retrato e paisagem (no celular deitado o painel vira duas colunas), tema claro/escuro automático (a partitura fica sempre em fundo branco).

## Stack

- Vite + TypeScript (sem framework: o app é pequeno)
- [OpenSheetMusicDisplay](https://opensheetmusicdisplay.org/) para ler MusicXML, desenhar a partitura (SVG) e o cursor
- Diagramas em SVG gerados por código, com cores em variáveis CSS
- Vitest (+ jsdom) para os testes
- Web Audio direto (sem Tone.js) para o som da flauta e o metrônomo
- Service worker escrito à mão, gerado no build com a lista de arquivos (sem plugin)

## Estrutura

```
src/
  notes.ts        nomes, MIDI, armadura, origem do acidente (código puro, testado)
  fingerings.ts   tabela nota → dedilhado (C4 a C♯6) e descrição em texto
  diagram.ts      SVG do diagrama
  score.ts        adaptador do OSMD: análise da partitura, cursor, mapa de cliques (notas e símbolos)
  guide.ts        guia de partitura: monta as explicações de cada elemento (código puro, testado)
  guide.en.json / guide.pt-BR.json   textos do guia (claves, figuras, sinais, dinâmicas, termos italianos…)
  reference.ts    menu de referência: seções, tabela de armaduras, pautas de exemplo em MusicXML
  reference.en.json / reference.pt-BR.json   textos da referência (reaproveitam os do guia com "ref")
  registers.ts + registers.en.json / registers.pt-BR.json   guia dos registros e ilustrações
  i18n.ts         idioma, t(), tradução do HTML estático (inglês é o padrão)
  locales/        textos da interface: en.ts e pt-BR.ts
  timeline.ts     linha do tempo para tocar (o que soa e quando) e sequenciador (código puro, testado)
  audio.ts        som: voz de flauta, clique do metrônomo, tocador que move o cursor
  sw.template.js  service worker (o build troca a versão e a lista de arquivos)
  main.ts         interface: painel, janelinha, referência, modo estudo, tocar, arquivos, zoom
  style.css       tema, layout responsivo
  example.en.musicxml / example.pt-BR.musicxml   peça original de teste (título em cada idioma)
tests/            notes, fingerings, guide, score, timeline (carregam o exemplo e as pautas da referência no OSMD)
scripts/icons.mjs gera os ícones PNG a partir de public/icon.svg
e2e/e2e.mjs       teste de navegador (celular e desktop)
```

## Como o nome da nota é calculado

O OSMD entrega a nota com a alteração efetiva (o que realmente soa). O app percorre a partitura inteira uma vez e, para cada nota, compara com a armadura vigente e com o que já apareceu **no mesmo compasso, na mesma pauta e na mesma oitava**:

| Caso | Selo no app |
|---|---|
| nota sem alteração | natural |
| alteração igual à da armadura | armadura |
| acidente fora da armadura (♯, ♭) | acidente |
| bequadro, ou acidente que desfaz outro | bequadro / acidente |
| acidente escrito antes, ainda valendo | acidente / bequadro (valendo) |
| nota ligada à anterior | ligada |

A armadura é carregada de um compasso para o seguinte até a próxima mudança de tom.

## Guia de partitura

Cada toque na partitura procura o alvo mais próximo: notas primeiro, depois os outros símbolos (quando dois alvos cobrem o ponto, ganha o menor, como o número do compasso em cima da clave).

| Elemento | De onde vem | O que o app explica |
|---|---|---|
| Nota | modelo do OSMD | nome, origem do acidente, **figura e duração na fórmula do compasso** (ex.: "colcheia pontuada: vale ¾ de tempo em 2/4"), sinais (staccato, tenuto, acento, fermata, trinado, apojatura, quiáltera, início de ligadura), dedilhado |
| Pausa | modelo do OSMD | figura e duração, pausa de compasso inteiro, fermata |
| Clave | grupo `vf-clef` do SVG + modelo | qual nota fica em cada linha; clave de Fá/Dó avisa que não é da flauta |
| Armadura | grupo `vf-keysignature` + modelo | sustenidos/bemóis, notas alteradas, tonalidade maior/menor, aviso de mudança no fim da linha |
| Fórmula de compasso | grupo `vf-timesignature` + modelo | tempos por compasso, figura do tempo, simples/composto, C e ¢ |
| Andamento | grupo `vf-stavetempo` | metrônomo e termo italiano |
| Ligaduras | grupos `vf-stavetie` e `vf-curve` | ligadura de valor × de expressão |
| Textos | grupos `vf-text` | dinâmicas (pp…ff, sfz, fp), termos (rit., a tempo, dolce, D.S. al Coda…), cifras (Am7, Bb/D), número do compasso |
| Barras | pauta do VexFlow (sem grupo próprio) | barra final, dupla, início/fim de repetição, casas 1 e 2 |

Os textos ficam em `src/guide.en.json` / `src/guide.pt-BR.json` e `src/reference.*.json`. Um termo novo é uma linha em `words` de cada arquivo do guia (a lista `match` é igual nos dois idiomas).

## Tocar

- Toca a pauta escolhida **na ordem escrita, sem fazer as repetições** (igual ao cursor).
- A flauta é monofônica: em acordes ou várias vozes, soa a nota mais aguda de cada momento. Apojaturas não soam.
- O som é sintetizado (seno com harmônicos, sopro no ataque, vibrato leve nas notas longas): serve para conferir altura e ritmo, não imita uma flauta de verdade.
- Articulação: staccato soa pela metade; tenuto e notas dentro de ligadura de expressão emendam na próxima (sem novo ataque de língua); acento ataca mais forte; notas com ligadura de valor soam uma vez só. Fermata segura 75% a mais.
- Andamento: o da partitura (semínimas por minuto; o MuseScore grava assim) vezes a porcentagem escolhida. Mudar no meio vale a partir da próxima nota.
- O metrônomo clica em cada tempo (no 6/8, em cada semínima pontuada), mais agudo no primeiro. A contagem é sempre de um compasso.
- Enquanto toca, a tela fica acesa (onde o navegador permite). No iPhone, o app pede para tocar mesmo com a chave de silencioso ligada (Safari 16.4+).

## Dedilhados

A tabela cobre **C4 (Dó central) até C♯6**, nota por nota, montada a partir de quatro fontes (flutefingeringchart.org, que cita o guia da Yamaha e o Woodwind Fingering Guide; tunableapp.com; notagen.ai; theonlinemetronome.com). **As fontes divergem em alguns pontos** (por exemplo, uma lista o Si4 só com o polegar). Onde divergiram, prevaleceu o que flutefingeringchart.org e tunableapp.com indicam e que bate com o padrão dos métodos de flauta. Mesmo assim, **vale conferir com a tabela do seu método ou com sua professora**. Os pontos que pesaram:

- **Fá♯**: principal com o anelar direito; alternativo com o médio direito.
- **Si♭**: principal "um e um" (polegar em Si, indicador esquerdo e indicador direito); alternativo com a alavanca de Si♭ do polegar.
- **Mindinho direito**: fica na chave de Mi♭ na maior parte das notas; levanta em Ré4 e Ré5, e usa Dó♯/Dó nas notas graves.
- **Ré5 e Mi♭5**: mesmo dedilhado de Ré4/Mi♭4, com o indicador esquerdo levantado.

**Ainda fora da tabela:** de Ré6 em diante (terceira oitava) as fontes divergem e os dedilhados dependem do instrumento. O app mostra "dedilhado ainda não cadastrado" em vez de arriscar um errado. Se a sua professora ou a tabela do seu método discordar de algum dedilhado, a correção é uma linha em `src/fingerings.ts`.

## Roadmap

1. **MVP** (pronto): carregar MusicXML, escolher a pauta, partitura com cursor, painel com nome + origem do acidente + dedilhado, clique na nota, tabela C4–C♯6.
2. **Guia de partitura** (pronto): clave, armadura, fórmula de compasso, figuras e pausas, ponto de aumento, ligaduras, fermata, articulações, ornamentos, quiálteras, barras de repetição, casas, dinâmicas, termos italianos, D.S./D.C./coda, cifras e número do compasso abrem a janelinha com a explicação. Menu **?** com referência (nomes das notas, figuras, pausas, ponto e quiálteras, compasso, claves com pauta interativa, tabela de armaduras, acidentes, articulações, dinâmica, andamento, repetições, extensão da flauta) e "modo estudo". Textos em JSON em português.
   - Falta: grampos de crescendo/diminuendo, sinais de segno/coda desenhados (o texto "D.S." já funciona) e trinados/acentos clicáveis à parte da nota (hoje aparecem na janelinha da nota). Cifras só foram testadas por código, não com um arquivo real.
3. **Playback** (pronto): som com Web Audio, cursor acompanhando, andamento ajustável, metrônomo, contagem, "Ouvir" uma nota.
   - Falta: dinâmicas no volume (p, f, crescendo), fazer as repetições (casas 1/2, D.C., D.S.), som mais realista.
4. **Fileira de diagramas** alinhada sob cada nota (estilo tablatura). Reaproveita o mapa de posições que o clique já usa.
5. **Microfone**: detecção de pitch; o app ouve você e diz se acertou. A flauta é monofônica e de som limpo, o que ajuda.
6. **PDF → MusicXML**: Audiveris (OMR open source) ou IA.

## Riscos e pontos de atenção

- Alinhar a fileira de diagramas (fase 4) depende das posições internas do OSMD.
- Dedilhados alternativos podem confundir iniciante; o painel mostra o principal e o alternativo fica a um toque.
- Guia: a área de toque das barras de repetição e das casas 1/2 é calculada pela pauta do VexFlow (não há grupo SVG próprio), então é aproximada. Os nomes de grupo do SVG (`vf-clef`, `vf-text`…) são do VexFlow 1.2.93 que vem no OSMD 2.2: atualizar o OSMD pode mudar isso (o teste e2e pega).
- Partituras com várias pautas ou vozes: há um seletor de pauta; em acordes o app mostra a nota mais aguda.
- Repetições e casas 1/2: o cursor anda pela partitura na ordem escrita; ainda não foi verificado como o OSMD se comporta com repetições em arquivos reais.
- Offline: o service worker guarda o app na primeira visita (só funciona servido por http/https; abrindo o `.html` direto como arquivo, ele já está todo no aparelho de qualquer jeito). Versão nova assume na próxima abertura com internet.
- Andamento: se a partitura tiver metrônomo em colcheia (♪ = 120) sem o `<sound tempo>` do MusicXML, o OSMD não converte para semínimas e o app toca no dobro da velocidade. O MuseScore sempre grava o `<sound tempo>`.
- Som no iPhone: o Web Audio só começa depois de um toque (regra do Safari); a chave de silencioso pode calar o som em versões antigas do iOS.
- Direitos autorais: o repositório só traz uma peça de teste original. Partituras de terceiros (como Chega de Saudade) devem vir do seu próprio MuseScore.

## Verificação feita

- Testes automáticos passando (nomes/MIDI, armaduras, todos os casos de acidente, tabela de dedilhados, diagrama, guia de partitura, referência, linha do tempo e sequenciador do playback, e o exemplo carregado no OSMD com as 24 notas conferidas uma a uma, com figura e sinais).
- Teste de navegador (Edge headless, celular 390×844 e desktop 1280×800): cursor, toque em nota, clave, fórmula de compasso, dinâmica, "rit.", referência com as 5 pautas de exemplo, nota da pauta de extensão, modo estudo, tocar/pausar/parar, service worker e uso sem rede, sem erros no console.
- Guia conferido à mão com um arquivo real exportado do MuseScore (4/4, pausas de compasso inteiro, ligaduras, mudança de tom no meio).
- Playback: tempos conferidos no exemplo (semicolcheia a ♩ = 72 ≈ 0,21 s, colcheia ≈ 0,42 s, a 50% o dobro); com o arquivo real do MuseScore (113 compassos, 533 posições), o cursor acompanhou todas as notas. Sinal medido sem distorção (pico 0,46). O som em si **não foi ouvido** num aparelho de verdade.
- Offline: no e2e, o app instala o service worker, mostra o aviso e abre sem rede.
- Testado em Chromium headless (celular 390×844 e desktop 1280×800): cursor nas duas pontas, clique/toque numa nota, "Mover cursor até aqui", arquivo `.mxl` compactado, arquivo salvo ao recarregar, arquivo inválido, sem erros no console.
- **Não testado** em aparelho real (toque de verdade, Safari/iOS) nem com um arquivo grande exportado do MuseScore.
