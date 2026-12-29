**English** | [Português (Brasil)](README.pt-BR.md)

# Flauta Partitura

Web app for people learning the **concert flute** (in C, C foot joint) who already read music: it shows the score with a cursor, the **note name** (with the origin of the accidental) and the **fingering** for the current note.

Built for phones and tablets on a music stand (main use), and also for the computer.

---

## Status

| Phase | What it delivers | State |
|---|---|---|
| 1 | MVP: score, cursor, panel with name/accidental/fingering, click on a note | **done** |
| 2 | Score guide (click any element) and reference menu | **done** (see pending items) |
| 3 | Playback with adjustable tempo and metronome | **done** |
| 4 | Row of mini-diagrams aligned under each note | to do |
| 5 | Microphone: detects the note played and says whether it was right | to do |
| 6 | PDF → MusicXML (Audiveris or AI) | to do |

## Language

The interface and all explanatory content are available in **English (default)** and **Brazilian Portuguese**. Use the language selector on the start screen or at the top of the Reference (**?**) panel: the choice is saved on the device (`localStorage`, key `flauta.lang`) and the page reloads to apply it. The example score also follows the language.

Adding or fixing text: UI strings live in `src/locales/en.ts` and `src/locales/pt-BR.ts` (same keys, `{name}` placeholders; a test checks they match), and the long-form content in `src/guide.*.json`, `src/reference.*.json` and `src/registers.*.json`. Code reads text through `t()` / `guideTexts()` from `src/i18n.ts`, so a new language is a new locale file plus three JSON files.

## Running

```bash
npm install
npm run dev            # local server (http://localhost:5173)
npm test               # tests (note engine, fingerings, example parsing)
npm run build          # regular build into dist/
npm run build:single   # a single self-contained .html in dist-single/ (opens directly on a phone)
```

Browser test (e2e): see the section in `CLAUDE.md`. In short: `npm i --no-save puppeteer-core`, `npm run build:single`, `npx vite preview --outDir dist-single --port 4173` and `node e2e/e2e.mjs`. On Windows it uses the installed Edge.

To use it: **Scores → Upload score** → pick a `.musicxml` / `.xml` / `.mxl` file (in MuseScore: *File → Export → MusicXML*). With no file at hand, **Load example** opens a short original piece that covers key signature, naturals, syncopation, tie and key change.

The last file opened is saved on the device and comes back by itself when you reopen the app.

Tap any symbol on the score (clef, key signature, time signature, rest, slur, dynamic, "rit.", measure number, final or repeat barline) to see what it means. The orange button in the panel **plays** the score from the cursor, with the cursor moving along (the space bar also plays and pauses). During playback a bar appears with tempo (− and +, from 30% to 150%), metronome and a one-measure count-in before starting. In each note's popup, **Listen** plays just that note.

The app works **without internet** after the first visit (when served over http/https) and can be added to the phone's home screen.

The **?** button opens the reference (note values, rests, clefs, key signatures, accidentals, articulations, dynamics, tempo, repeats, flute range) and the **study mode**, which lightly underlines everything that can be tapped.

---

# Blueprint

## Decisions

- **Web app (PWA)**, works on phone, tablet and computer. Minimal backend only for the saved-scores library (`scripts/serve.mjs`); everything else runs on the device.
- **Input: MusicXML**, not MIDI. MIDI only stores "which note, when, how long": it has no key signature, ties or spelling (B♭ vs A♯), so the score would come out wrong. MuseScore exports MusicXML directly, and OMR (Audiveris) also produces MusicXML. MIDI comes in later only to play the sound.
- **Flute in C, C foot joint**: range C4–C7, no transposition (the written note is the sounding note).
- **Note name is a core feature**, not an extra: the goal is also to train reading. That's why the app explains *why* the note is what it is (key signature, written accidental, natural, accidental still in effect in the measure, tie).
- **Simplified diagram**: 6 holes, thumb, G♯ and right pinky. Filled = pressed, empty = open. Pressed keys take the register color (green = low, blue = middle, pink = high), with a "Low/Middle/High register" badge above the flute.
- **How to produce each register**: tapping the register badge opens a modal with an illustration (lips and mouthpiece from the side, opening from the front), gauges for opening/speed/direction/coverage, step by step, reference sounds (long note and scale, synthesized) and common mistakes with cause and fix. The reference (?) has a "Registers: how to play" section with the three and the harmonics exercise.
- **Stable panel**: the spot for the diagram, the alternatives row and the note explanation is reserved; while paused and before starting, a dimmed flute appears. The panel doesn't change height from one note to the next.

## Screen

```
┌──────────────────────────────────────────┐
│ Title              [staff] A− A+ ? Scores│  bar
├──────────────────────────────────────────┤
│  score (OSMD) with cursor                │  scrolls; tapping a note or symbol opens the popup
├──────────────────────────────────────────┤
│ B♭4   ◀ ▶ ⏵   [fingering diagram]        │  panel: follows the cursor; ⏵ plays
│ B flat 4                                 │
│ KEY SIG. B♭ — flat from the key signat…  │
└──────────────────────────────────────────┘
```

Three ways to see the explanation, without cluttering the score:

1. **Bottom panel** follows the cursor (◀ ▶, or keyboard arrows).
2. **Popup** when tapping a note (or any other symbol, see "Score guide"): name, accidental origin, fingering (and alternative, when there is one) and "Move cursor here". Closes by tapping outside, on the ✕, on Esc, or by tapping the same note again.
   - Desktop/tablet: floats next to the note.
   - Phone: becomes a fixed card at the top (floating under the finger gets in the way).
   - The touch area is much larger than the notehead.
3. **Reference (?)**: full screen on phones, side panel on tablet/desktop (on screens 1000 px and wider the score redraws beside it, without being covered). The example staves in the reference are also clickable and show name and fingering.

Responsiveness: fluid layout, touch targets of 44 px or more, works in portrait and landscape (on a phone held sideways the panel becomes two columns), automatic light/dark theme (the score always stays on a white background).

## Stack

- Vite + TypeScript (no framework: the app is small)
- [OpenSheetMusicDisplay](https://opensheetmusicdisplay.org/) to read MusicXML, draw the score (SVG) and the cursor
- SVG diagrams generated by code, with colors in CSS variables
- Vitest (+ jsdom) for tests
- Web Audio directly (no Tone.js) for the flute sound and the metronome
- Hand-written service worker, generated at build time with the file list (no plugin)

## Structure

```
src/
  notes.ts        names, MIDI, key signature, accidental origin (pure code, tested)
  fingerings.ts   note → fingering table (C4 to C♯6) and text description
  diagram.ts      diagram SVG
  score.ts        OSMD adapter: score analysis, cursor, click map (notes and symbols)
  guide.ts        score guide: builds the explanation for each element (pure code, tested)
  guide.en.json / guide.pt-BR.json   guide texts (clefs, note values, signs, dynamics, Italian terms…)
  reference.ts    reference menu: sections, key signature table, example staves in MusicXML
  reference.en.json / reference.pt-BR.json   reference texts (reuse the guide's with "ref")
  registers.ts + registers.en.json / registers.pt-BR.json   register guide and illustrations
  i18n.ts         language selection, t(), static HTML translation (English default)
  locales/        UI strings: en.ts and pt-BR.ts
  timeline.ts     playback timeline (what sounds and when) and sequencer (pure code, tested)
  audio.ts        sound: flute voice, metronome click, player that moves the cursor
  sw.template.js  service worker (the build swaps in the version and the file list)
  main.ts         interface: panel, popup, reference, study mode, play, files, zoom
  style.css       theme, responsive layout
  example.en.musicxml / example.pt-BR.musicxml   original test piece (title in each language)
tests/            notes, fingerings, guide, score, timeline (load the example and the reference staves in OSMD)
scripts/icons.mjs generates the PNG icons from public/icon.svg
e2e/e2e.mjs       browser test (phone and desktop)
```

## How the note name is computed

OSMD hands over the note with its effective alteration (what actually sounds). The app walks the whole score once and, for each note, compares it with the current key signature and with what has already appeared **in the same measure, on the same staff and in the same octave**:

| Case | Badge in the app |
|---|---|
| unaltered note | natural |
| alteration same as the key signature | key sig. |
| accidental outside the key signature (♯, ♭) | accidental |
| natural, or accidental that cancels another | natural sign / accidental |
| accidental written earlier, still in effect | accidental / natural sign (still in effect) |
| note tied to the previous one | tied |

The key signature is carried from one measure to the next until the next key change.

## Score guide

Each tap on the score looks for the nearest target: notes first, then the other symbols (when two targets cover the point, the smaller wins, like the measure number above the clef).

| Element | Where it comes from | What the app explains |
|---|---|---|
| Note | OSMD model | name, accidental origin, **note value and duration in the time signature** (e.g. "dotted eighth: worth ¾ of a beat in 2/4"), signs (staccato, tenuto, accent, fermata, trill, grace note, tuplet, start of a tie), fingering |
| Rest | OSMD model | note value and duration, whole-measure rest, fermata |
| Clef | SVG group `vf-clef` + model | which note sits on each line; bass/C clef warns that it isn't a flute clef |
| Key signature | group `vf-keysignature` + model | sharps/flats, altered notes, major/minor key, warning of a change at the end of the line |
| Time signature | group `vf-timesignature` + model | beats per measure, beat note value, simple/compound, C and ¢ |
| Tempo | group `vf-stavetempo` | metronome and Italian term |
| Ties/slurs | groups `vf-stavetie` and `vf-curve` | tie (value) × slur (expression) |
| Text | groups `vf-text` | dynamics (pp…ff, sfz, fp), terms (rit., a tempo, dolce, D.S. al Coda…), chord symbols (Am7, Bb/D), measure number |
| Barlines | VexFlow staff (no group of its own) | final, double, repeat start/end, endings 1 and 2 |

The texts live in `src/guide.en.json` / `src/guide.pt-BR.json` and `src/reference.*.json`. A new term is one line in `words` in each guide file (the `match` list is the same in both languages).

## Playing

- Plays the chosen staff **in written order, without taking repeats** (same as the cursor).
- The flute is monophonic: with chords or several voices, the highest note at each moment sounds. Grace notes don't sound.
- The sound is synthesized (sine with harmonics, breath at the attack, light vibrato on long notes): it's good for checking pitch and rhythm, it doesn't imitate a real flute.
- Articulation: staccato sounds for half the value; tenuto and notes inside a slur run into the next one (no new tongue attack); accent attacks harder; tied notes sound once only. Fermata holds 75% longer.
- Tempo: the score's (quarter notes per minute; MuseScore records it that way) times the chosen percentage. Changing it mid-way takes effect from the next note.
- The metronome clicks on every beat (in 6/8, on every dotted quarter), higher on the first. The count-in is always one measure.
- While playing, the screen stays on (where the browser allows). On iPhone, the app asks to play even with the silent switch on (Safari 16.4+).

## Fingerings

The table covers **C4 (middle C) to C♯6**, note by note, built from four sources (flutefingeringchart.org, which cites the Yamaha guide and the Woodwind Fingering Guide; tunableapp.com; notagen.ai; theonlinemetronome.com). **The sources disagree on some points** (for example, one lists B4 with the thumb only). Where they disagreed, what flutefingeringchart.org and tunableapp.com indicate prevailed, which matches the standard in flute methods. Even so, **check against your method's chart or with your teacher**. The points that weighed in:

- **F♯**: main fingering with the right ring finger; alternative with the right middle finger.
- **B♭**: main "one and one" (thumb on B, left index and right index); alternative with the thumb's B♭ lever.
- **Right pinky**: stays on the E♭ key for most notes; lifts on D4 and D5, and uses C♯/C on the low notes.
- **D5 and E♭5**: same fingering as D4/E♭4, with the left index lifted.

**Still outside the table:** from D6 on (third octave) the sources disagree and fingerings depend on the instrument. The app shows "Fingering not registered yet" instead of risking a wrong one. If your teacher or your method's chart disagrees with a fingering, the fix is one line in `src/fingerings.ts`.

## Roadmap

1. **MVP** (done): load MusicXML, choose the staff, score with cursor, panel with name + accidental origin + fingering, click on the note, C4–C♯6 table.
2. **Score guide** (done): clef, key signature, time signature, note values and rests, augmentation dot, ties, fermata, articulations, ornaments, tuplets, repeat barlines, endings 1/2, dynamics, Italian terms, D.S./D.C./coda, chord symbols and measure number open the popup with the explanation. **?** menu with reference (note names, note values, rests, dot and tuplets, time signature, clefs with interactive staff, key signature table, accidentals, articulations, dynamics, tempo, repeats, flute range) and "study mode". Texts in JSON, in English and Portuguese.
   - Missing: crescendo/diminuendo hairpins, drawn segno/coda signs (the "D.S." text already works) and trills/accents clickable apart from the note (today they appear in the note's popup). Chord symbols were only tested through code, not with a real file.
3. **Playback** (done): sound with Web Audio, cursor following, adjustable tempo, metronome, count-in, "Listen" for one note.
   - Missing: dynamics in volume (p, f, crescendo), taking repeats (endings 1/2, D.C., D.S.), more realistic sound.
4. **Row of diagrams** aligned under each note (tablature style). Reuses the position map that the click already uses.
5. **Microphone**: pitch detection; the app listens to you and says whether you got it right. The flute is monophonic with a clean sound, which helps.
6. **PDF → MusicXML**: Audiveris (open source OMR) or AI.

## Risks and points of attention

- Aligning the row of diagrams (phase 4) depends on OSMD's internal positions.
- Alternative fingerings can confuse a beginner; the panel shows the main one and the alternative is one tap away.
- Guide: the touch area of the repeat barlines and endings 1/2 is computed from the VexFlow staff (there's no SVG group of its own), so it is approximate. The SVG group names (`vf-clef`, `vf-text`…) are from VexFlow 1.2.93 that ships with OSMD 2.2: updating OSMD may change this (the e2e test catches it).
- Scores with several staves or voices: there is a staff selector; with chords the app shows the highest note.
- Repeats and endings 1/2: the cursor walks through the score in written order; how OSMD behaves with repeats in real files hasn't been verified yet.
- Offline: the service worker stores the app on the first visit (only works when served over http/https; when opening the `.html` directly as a file, it's already entirely on the device anyway). A new version takes over on the next open with internet.
- Tempo: if the score has an eighth-note metronome mark (♪ = 120) without the MusicXML `<sound tempo>`, OSMD doesn't convert it to quarter notes and the app plays at double speed. MuseScore always writes the `<sound tempo>`.
- Sound on iPhone: Web Audio only starts after a tap (Safari rule); the silent switch may mute the sound on older iOS versions.
- Copyright: the repository only ships one original test piece. Third-party scores (such as Chega de Saudade) should come from your own MuseScore.

## Verification done

- Automated tests passing (names/MIDI, key signatures, all accidental cases, fingering table, diagram, score guide, reference, playback timeline and sequencer, and the example loaded in OSMD with the 24 notes checked one by one, with note value and signs).
- Browser test (headless Edge, phone 390×844 and desktop 1280×800): cursor, tap on a note, clef, time signature, dynamic, "rit.", reference with the 5 example staves, note from the range staff, study mode, play/pause/stop, service worker and offline use, no console errors.
- Guide checked by hand with a real file exported from MuseScore (4/4, whole-measure rests, ties, key change in the middle).
- Playback: timings checked on the example (sixteenth at ♩ = 72 ≈ 0.21 s, eighth ≈ 0.42 s, at 50% double); with the real MuseScore file (113 measures, 533 positions), the cursor followed every note. Signal measured without distortion (peak 0.46). The sound itself **was not heard** on a real device.
- Offline: in the e2e, the app installs the service worker, shows the notice and opens without a network.
- Tested in headless Chromium (phone 390×844 and desktop 1280×800): cursor at both ends, click/tap on a note, "Move cursor here", compressed `.mxl` file, file saved on reload, invalid file, no console errors.
- **Not tested** on a real device (real touch, Safari/iOS) nor with a large file exported from MuseScore.
