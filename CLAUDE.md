# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Charts Null: a mobile-first PWA where a band edits chord charts together in real time. Static site, vanilla ES modules, no framework, no bundler, no package.json. Backend is Firebase (Google sign-in + Firestore) loaded from CDN at runtime. All UI text, code comments and commit messages are in Spanish (Mexican usage); keep new ones consistent.

## Commands

There is no build and no linter. The files in the repo are what gets served. Tests live in `tests/` with their own `package.json`; nothing there is part of the app.

- Tests: `cd tests && npm install`, then `npm test` (all suites), or one at a time:
  - `npm run test:paths`: pure Node, covers the dotted-path helpers and `cleanSec` in `js/store.js`.
  - `npm run test:harmony`: pure Node, covers `roman()`, `chordTones()`, `nameNotes()` and everything in `js/harmony.js`. Each case pins concrete chords; add a case there before changing a harmony rule.
  - `npm run test:riff`: pure Node, covers everything in `js/riff.js` (cleaning a stored riff, the analysis of a recorded take, moving and pasting columns, the second voice, the rhythm a result already has, the extra positions of a riff). Add a case there before changing how a take is turned into notes.
  - `npm run test:export`: pure Node, covers `js/riffexport.js` (the MIDI bytes through a small reader, and the MusicXML: well-formed, every bar adds up, ties, accidentals, string and fret).
  - `npm run test:rules`: runs `rules.test.mjs` against `../firestore.rules` in the Firestore emulator (needs Java 25 or newer, the minimum for the pinned `firebase-tools` 16.0.1, which is fetched through `npx`). Each case states ALLOW or DENY; add a case there before changing a rule.

- Run locally: `python3 -m http.server 8765 --bind 127.0.0.1`, then open `http://127.0.0.1:8765/?prueba`.
  - `?prueba` forces the local store (localStorage, no account). Without it the app talks to the production Firebase project in `js/firebase-config.js`, and Google sign-in only works from domains authorized in the Firebase console.
  - The service worker is only registered on `https:`, so local http runs never hit the cache logic in `sw.js`.
- Syntax check: `for f in js/*.js; do node --input-type=module --check < "$f"; done; node --check sw.js`
- Exercise pure logic in Node (no DOM needed): `js/theory.js`, `js/instruments.js`, `js/harmony.js`, `js/riff.js`, `js/riffexport.js`, and `toText`/`parseText` in `js/export.js` import cleanly, e.g.
  `node --input-type=module -e "const T=await import('$PWD/js/theory.js'); console.log(T.roman(T.chord('Am7'),'C'))"`
  `js/app.js`, `js/store.js`, `js/sound.js` and `makePdf` need a browser.

## Deploy

- `.github/workflows/pages.yml` runs on every push to `main`: job `pruebas` (syntax check, every file in the `sw.js` SHELL list exists, `npm test` in `tests/`), then job `publicar`, which publishes to GitHub Pages only if `pruebas` passed. Pull requests run `pruebas` only. `tests/`, `.github/`, `CLAUDE.md`, `README.md` and `firestore.rules` are left out of the published site; any other new file at the repo root is published.
- The gate only holds while the repo's Pages source is "GitHub Actions" (Settings > Pages, needs admin). While it is set to a branch, Pages publishes every push to `main` whatever the tests say. Check with `gh api repos/Albertogonza98/charts-null/pages -q .build_type`: `legacy` means branch publishing, so no gate.
- `firestore.rules` is not deployed from the repo (no `firebase.json`, no CLI setup). It is pasted by hand into the Firebase console. A change to the rules file has no effect until someone publishes it there, so a code change that depends on a new rule breaks production if it is pushed first.
- `sw.js`: every commit so far bumps `const V = 'charts-null-vN'`. Any new file the app needs offline must also be added to the `SHELL` list. Same-origin requests are network-first with `cache: 'no-cache'`; on `controllerchange` the app flushes pending writes and reloads once.

## Architecture

### Modules

- `js/app.js`: all screens, routing, editing, write queue, undo. The only module that touches the DOM apart from `makePdf` and `js/riffed.js`.
- `js/store.js`: data layer. `makeStore(cfg)` returns one of two implementations with the same method set: `fireStore` (Firestore + Auth) or `localStore` (one localStorage blob keyed by document path). Any method added or changed must be done in both.
- `js/theory.js`: bar tokenizer and harmony (roman numerals, Nashville numbers, diatonic palette, transposition). Ported from an earlier app, written in a dense minified-like style.
- `js/export.js`: `toText` / `parseText` (plain-text chart, round-trips for import) and `makePdf` (jsPDF, loaded as the global `window.jspdf` from a script tag in `index.html`).
- `js/instruments.js`: fretboard and piano SVG builders, chord tones from a symbol, chord naming from picked notes (`nameNotes`: the table of known shapes first, then a name built from intervals for anything else, and `null` when no reading is reasonable; the lowest note is tried as the root first). Pure functions returning strings.
- `js/harmony.js`: harmony analysis shown in the side panel. Pure functions: note spelling by degree, scales for a chord, the song in order (`songHarmony`, `activeOf`), the key that best explains the chords (`guessSongKey`), what can follow (`nextChords`), moving basses (`bassMoves`), the plain-language wording (`degWords`, `plainFn`, `plainWhy`), and the chords of a riff (`riffChords`: at each time where two or more notes sound and form a chord, its name and notes; `riffNotes`: at each time where a single note sounds, its name, which is what a bass line or a solo has instead of chords; `chordList`). The riff list shows those names over the tablature (single notes smaller) and the part's PDF draws each riff with them. It imports `theory.js` and `instruments.js`; neither may import it back.
- `js/riff.js`: riff logic, pure. `cleanRiff` (run on every riff read in both stores), the two encodings of a riff (`steps` as written, `notes` placed in time; in memory `cells['<pos>,<string>'] = fret`), `analyzeTake` (tap times to positions), column moves and paste, the second voice (`harmCells`), the rhythm of a result that still comes from its pisadas (`stepsRhythm`, `placeSteps`: the editor uses them so a changed pisada keeps its time without a new take), the extra positions of a riff (`altCells`, `altSet`, `altMove`), transposing a riff (`transposeRiff`: each note moves by frets on its string; when one does not fit, notes move to neighboring strings at the same pitch, the whole riff together if possible; all or nothing, `null` if the instrument does not have a note; the song's Tono buttons move every riff with it and each riff has its own in its menu; `followSong` is the song's version: a riff that cannot move stays, records what it owes in `lag` and moves `lag + n` on the next transposition, so going down and back up never leaves it out of the song's key; `lagAfter` discounts a move made by hand), and `guessKey` (key and scale from the riff's notes; the editor applies it to the second voice until the user picks a key by hand). It also holds the drum kit (`DRUMS`, `KIT`, `isKit`, `drumRows`): a drum rhythm is a riff read differently, see the data model. It imports `theory.js` only; `store.js` imports it.
- `js/riffed.js`: the riff editor and riff playback. It owns its own overlay (`#riffed`, appended to `body`), its own undo stack and its own document listeners, all removed on close. It never calls the store: `app.js` passes `save(field, value)`, which is `writeRiff`. The same editor writes drum rhythms (`kind === 'bateria'`): the grids are drawn through `rowsOf`, which gives one row per string or, for a kit, one per staff position (rows with no piece cannot be clicked); a click puts the chosen hit type instead of selecting a cell for the fret pad; the tuning, second voice and other positions are hidden (class `nod`); and every text goes through `drumWords`, which turns pisadas and riffs into golpes and ritmos.
- `js/riffexport.js`: a riff as a Standard MIDI file (`riffMidi`) and as MusicXML 4.0 (`riffMusicXML`). Pure; `app.js` resolves the riff to pitches first (`exportRiff`) and downloads the result. A riff stores only where each note starts, so on export a note lasts until the next one and the last one until the end; the grid is 16 cells per bar, so the export is always in 4/4.
- `js/sound.js`: WebAudio synthesis (Karplus-Strong pluck, additive piano), no audio files. It owns the only `AudioContext` of the app; `audioCtx()` hands it out (the riff editor's click and guide note use it) and resumes it on every use, because a browser may stop it at any time (on iPhone the state is `interrupted`, not `suspended`). Do not create a second context: a separate one for the click stayed silent after an interruption while the notes kept sounding. `playDrum` plays drum hits from buffers synthesized once per piece.

### Data model (Firestore paths; localStore mirrors them as keys)

- `bands/{bandId}`: `name`, `memberIds[]`, `members{uid: {name, role, instrument, via}}`, `instruments[]`, `inviteGen` (number, absent means 0).
- `bands/{bandId}/songs/{songId}`: `title`, `version`, `tempo`, `meter`, `key`, `keyAuto`, `feel`, `updatedBy`, `updatedAt`. While `keyAuto` is true the key follows the chords: after a chord edit, an edit of a part's bar or a saved riff, `autoKey()` in `app.js` writes `key` from `guessSongKey` in `harmony.js` over the chart plus the riff chords (only the client that made the edit writes it). Picking a key by hand turns it off; songs without the field stay manual.
- `.../songs/{songId}/sections/{secId}`: `order` (sparse number, new ones use midpoints), `name`, `repeat`, `repFrom`, `repTo`, `meter`, `group`, `nav`, `notes`, `barIds[]`, `chords{barId: text}`.
- `.../songs/{songId}/parts/{instSlug_secId}`: `inst`, `sec`, `bars{barId: text}`, `review{barId: true}`, `notes`, `tab`. The doc id comes from `partId()` in `app.js`.
- `.../songs/{songId}/riffs/{riffId}`: `inst`, `name`, `order`, `tuning[]` (low string first), `bars`, `div` (8 or 16 cells per bar), `steps[]` (maps `{stringIndex: fret}`, `{}` is a gap), `notes[]` (`{p, s, f}`: position in sixteenths, string index, fret), `harm{iv, root, scale}` (absent when the second voice is off), `alts[]` (up to 3 more positions of the same riff, absent when there are none; each is `{df, ds}`, the same figure moved by frets and strings, or `{steps}`, pisadas written by hand, one per onset of `notes`; a position has no rhythm of its own, it is always derived from `notes`), `lag` (absent when 0; an integer from -11 to 11: the semitones the riff still has to move to catch up with the song, negative when it has to go down), `updatedBy`, `updatedAt`. In a drums part (`isDrums` in `instruments.js`) the same document is a rhythm: `tuning` holds piece codes from `DRUMS` instead of note names (that is how `cleanRiff` tells them apart), the string index is the piece, and the fret is the hit type (1 normal, 2 accent, 3 ghost, 4 open hi-hat); it has no `harm`, `alts` or `lag`, is not transposed, shows no chords, and exports to MIDI only (percussion channel). A bar of a part names a riff by writing its name in the bar text (`RIFF A`, or `RIFF A (2)` for its second position); there is no id link. The text is read back only for display: `riffNamed` in `harmony.js` finds the riff a bar's text starts with, and a part's bar with no General chord shows that riff's chords above it (`paintCg` in `app.js`, and `hints` in the part's PDF). When the riff named in the open part has no chords (a bass line), the bar takes the chords of the riff that another instrument's part names in the same bar (`hintSets`, `barHint`; this also gives Voz or Teclados the riff chords), and if there are none either, the single notes of its own riff (`barNotes`, shown as `notas E G A`). The analysis reads them too: `asecs()` in `app.js` is `hsecs()` with those chords filled in (`withRiffChords`), and it feeds the active bar, the harmony list and the automatic key; anything written to the chart still comes from `hsecs()`.
- `.../songs/{songId}/presence/{uid}`, and top-level `invites/{code}`: `bandId`, `bandName`, `createdBy`, `gen`.

Bars have stable ids. A section stores order in `barIds` and content in `chords`. Instrument parts key their per-bar notes by the same bar id, which is what lets a part follow its bar when the General chart is reordered. Consequences implemented in `app.js`: a chord change calls `markReview` to flag parts with text in that bar; part notes whose bar or section no longer exists show up through `orphans()` in the "Sin compas" tray.

### Patch conventions

Store updates take flat objects with dotted field paths (`'chords.<barId>'`, `'members.<uid>.instrument'`) and two sentinels: `{__del: 1}` (delete field) and `{__union: [...]}` (array union). `fireStore` translates them in `conv`; `localStore` in `setPath`. `updatePart` is different: it uses `setDoc(..., {merge: true})` through `nest()`, which only translates `__del`.

### app.js state and rendering

- One global state object `S`, snapshot unsubscribers in `U`. Views are rebuilt with `innerHTML` (`shell()`, `renderSong()`), then handlers are attached in `bindSong()` / `bindHelper()` by event delegation on `#sheet`, `#side`, `#ihelp`.
- Remote snapshots do not always re-render. `onSecs` compares `sigOf(secs)` (ids, order, barIds, repeat range) with `renderedSig`: a structural change triggers `renderSong(true)` (which restores focus and caret), otherwise only input values that are not focused are patched in place. `onParts` and `onSongs` follow the same patch-in-place approach.
- Writes are optimistic and debounced (450 ms) through `writeSec`, `writeSong`, `writePart`, `writeRiff`. Queued values live in `pending` / `pendingParts` / `pendingRiffs` and are re-applied on top of incoming snapshots so remote echoes do not overwrite what the user is typing. They are flushed on blur, tab switch, `pagehide`, `visibilitychange` and before reload. New edit paths should go through these functions, not call the store directly, or they skip undo, the pending overlay and `markReview`.
- Riffs follow the same rules with two differences: `writeRiff` sends one whole field of the riff per call (the editor saves `steps`, `notes`, `bars`, `div`, `tuning`, `harm`, `alts`), and riff edits do not enter the sheet's undo stack (the editor has its own). The open editor works on its own copy, so a remote snapshot does not change what is on screen and the last save wins; if the riff is deleted remotely the editor closes and its pending writes are dropped. `closeSong()` and a tab switch close the editor and stop playback.
- Routing: hash for views (`#canciones`, `#banda`, `#c/<songId>`), query string for `?unirse=<inviteCode>` and `?prueba`.
- In a guitar or bass part the sheet has two sub-tabs, `S.pview`: `'hoja'` (the sections) or `'riffs'` (the riff list). Both are in the page and one is `hidden` (`setPview`); a hidden bar box cannot measure its height, so `fitPn` runs again when the sheet is shown.
- The `S.tab` value is either `'General'` or an instrument name from `band.instruments`. `kindOf(inst)` in `instruments.js` regex-matches the name to decide whether the fretboard or piano helper appears.

### Bar syntax and export shape

`theory.tok()` is the single tokenizer for a bar's text (chord, `/`, `%`, `N.C.`, `^`, `[1.`, `(7/8)`); the timing checks in `analyze()` and both exporters depend on it. `export.js` does not read Firestore shapes: `legacy()` and `legacyPart()` in `app.js` convert state into `{title, key, ..., sections: [{name, bars: [], subs: [], ...}]}`. For a guitar or bass part `legacyPart()` also adds `riffs: [{name, tuning, bars, parts: [{label, cells, chords}]}]` (the riff and its other positions), which `makePdf` draws before the sections; `toText` ignores it. For drums each entry also carries `drum: [[name, staff position, notehead], ...]` per piece, and `pdfDrum` draws it as a five-line staff. `parseText` must stay the inverse of `toText`, since importing pasted text is a user-facing feature. `makePdf` passes every string through `lat()`, which drops anything outside Latin-1, because the built-in jsPDF fonts cannot render it.

### Untrusted data

Any band member can write any document shape under `songs/**` (the rules do not validate it), so everything read from Firestore is attacker-controlled input for the other members' browsers. Two things keep that safe and must stay in place:

- Every value interpolated into an `innerHTML` template goes through `esc()`, numbers included.
- Bar ids are used to build dotted paths (`'chords.' + barId`). `cleanSec` in `store.js` runs on every section snapshot in both stores and drops bar ids that are not alphanumeric; `pathKeys` makes `setField`, `getField`, `nest` and `setPath` ignore any path with a `__proto__`, `constructor` or `prototype` segment. Build paths only through these helpers.

### Security rules

`firestore.rules` is the only access control (the Firebase web config in `js/firebase-config.js` is public by design). Joining a band is a client-side update that the `joining()` rule validates against an existing `invites/{code}` doc, so the shape written by `joinBand` in `store.js` and that rule must change together.

Invites are retired by generation, not deleted: an invite is valid only while its `gen` equals the band's `inviteGen`. The rules refuse an admin update that removes someone from `memberIds` unless it also raises `inviteGen`, and only admins can change it. The "Quitar" handler in `app.js` does both in one update.
