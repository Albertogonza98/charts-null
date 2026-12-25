// Charts Null · etapa 1: banda, invitaciones y chart general compartido en vivo.
import * as T from './theory.js';
import * as H from './harmony.js';
import { toText, makePdf, parseText, setNums, count, repRange } from './export.js';
import { makeStore, newId, DEFAULT_INSTRUMENTS, getField, setField } from './store.js';
import { CONFIG } from './firebase-config.js';
import { TUNINGS, kindOf, isDrums, chordTones, fretboardSVG, pianoSVG, shapeText } from './instruments.js';
import { play, stringMidis, keyMidi, chordMidis } from './sound.js';
import * as RF from './riff.js';
import { riffMidi, riffMusicXML, fileName } from './riffexport.js';
import { riffTabHTML, drumScoreHTML, drumNames, playRiff, stopRiff, openRiffEditor, closeRiffEditor, riffEditorOpen, showDiv } from './riffed.js';

const $ = (i) => document.getElementById(i);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('app');
const LET = (i) => String.fromCharCode(65 + (i % 26));

const S = {
  store: null, user: null, bands: [], bandId: null, songs: [], songId: null, secs: [], pres: [],
  view: 'load', tab: 'General', parts: [], riffs: [], helper: { chord: '', picks: [], keys: new Set(), showScale: true, labels: 'nt', open: true, sound: (() => { try { return localStorage.getItem('cn-snd') !== '0'; } catch (e) { return true; } })() }, nums: false, sev: false, pview: 'hoja', act: { s: null, b: null }, joinCode: null, joinInv: null,
};
const U = { bands: null, songs: null, secs: null, pres: null, parts: null, riffs: null };
const pending = new Map();
const undoStack = [];
let anT, presT = {}, touchT = 0, renderedSig = '';

const band = () => S.bands.find((b) => b.id === S.bandId) || null;
const song = () => S.songs.find((s) => s.id === S.songId) || null;
const myInst = () => (band()?.members?.[S.user?.uid]?.instrument) || '';
const toast = (t, ms = 2600) => { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), ms); };

// ---------- plantillas ----------
function secData(order, name, bars, o = {}) {
  const barIds = [], chords = {};
  (Array.isArray(bars) ? bars : Array(bars).fill('')).forEach((c) => { const id = newId(); barIds.push(id); chords[id] = c; });
  return { order, name, repeat: 1, meter: '', group: '', nav: '', notes: '', barIds, chords, ...o };
}
// auto: el tono de la canción sale de sus acordes (canción nueva, o texto importado que no trae tono).
function newSongData(c, auto) {
  const g = auto ? H.guessSongKey(c.sections.map((x, i) => ({ id: 's' + i, name: x.name, bars: (Array.isArray(x.bars) ? x.bars : []).map((text, j) => ({ id: 'b' + j, text })) })), c.key || 'C') : null;
  const songDoc = { title: c.title, version: c.version || 'v1', tempo: c.tempo || '120', meter: c.meter || '4/4', key: g || c.key || 'C', keyAuto: !!auto, feel: c.feel || '', updatedBy: S.user.name, updatedAt: Date.now(), createdAt: Date.now() };
  const secs = c.sections.map((s, i) => secData((i + 1) * 1000, s.name, s.bars, { repeat: s.repeat || 1, repFrom: s.repFrom || '', repTo: s.repTo || '', meter: s.meter || '', group: s.group || '', nav: s.nav || '', notes: s.notes || '' }));
  return [songDoc, secs];
}
const TPL = () => ({ title: 'Canción nueva', tempo: '120', meter: '4/4', key: 'C', feel: 'Rock recto', sections: [
  { name: 'Intro', bars: Array(4).fill('') }, { name: 'Verso 1', bars: Array(8).fill('') }, { name: 'Coro', bars: Array(8).fill('') },
  { name: 'Puente', bars: Array(4).fill('') }, { name: 'Final', bars: Array(4).fill('') }] });
const legacy = () => {
  const s = song();
  return { title: s.title, version: s.version, tempo: s.tempo, meter: s.meter, key: s.key, feel: s.feel,
    sections: S.secs.map((x) => ({ name: x.name, repeat: x.repeat || 1, repFrom: x.repFrom || '', repTo: x.repTo || '', meter: x.meter || '', group: x.group || '', nav: x.nav || '', notes: x.notes || '', bars: (x.barIds || []).map((id) => x.chords?.[id] ?? '') })) };
};

// ---------- partes por instrumento ----------
// Cada parte guarda sus notas por id de compás del general, así siguen a su compás.
const PH = { 'Batería': 'Groove, hits, cortes, fills', 'Guitarra': 'Textura, voicings, riff', 'Bajo': 'Línea, pedal, unísonos', 'Voz': 'Entradas, armonías, letra', 'Teclados': 'Sonido, voicings, pads' };
const PCHIPS = {
  'Batería': ['FILL', 'HITS', 'CORTE', 'CRASH', 'KICK + BAJO', '>', '½ TIEMPO', 'RIDE', 'HH'],
  'Guitarra': ['RIFF A', 'RIFF B', 'PALM MUTE', 'ARPEGIO', 'UNÍSONO', 'TACET', 'SOLO'],
  'Bajo': ['PEDAL', 'UNÍSONO', 'RIFF A', 'TACET', 'ENTRA'],
  'Voz': ['ENTRA', 'ARMONÍA', 'DOBLE', 'TACET', 'AD LIB'],
  'Teclados': ['PAD', 'ARPEGIO', 'PIANO', 'ÓRGANO', 'TACET', 'SOLO'],
};
const partId = (inst, secId) => inst.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '') + '_' + secId;
const getPart = (inst, secId) => S.parts.find((p) => p.id === partId(inst, secId)) || null;
const pendingParts = new Map();
function writePart(secId, field, value, delay = 450, record = true, inst = S.tab) {
  const id = partId(inst, secId);
  let p = S.parts.find((x) => x.id === id);
  if (!p) { p = { id, inst, sec: secId, bars: {}, review: {} }; S.parts.push(p); }
  if (record) pushUndo({ t: 'part', secId, inst, field, before: getField(p, field) });
  if (value && value.__del) { const ks = field.split('.'), o = getField(p, ks.slice(0, -1).join('.')); if (o) delete o[ks[ks.length - 1]]; } else setField(p, field, value);
  const k = id + '|' + field, q = pendingParts.get(k);
  if (q) clearTimeout(q.timer);
  const run = () => { pendingParts.delete(k); S.store.updatePart(S.bandId, S.songId, id, { inst, sec: secId, [field]: value }).catch(failed); touchSong(); };
  if (!delay) return run();
  pendingParts.set(k, { value, timer: setTimeout(run, delay), id, inst, secId, field });
}
function flushParts(match) { for (const [k, q] of pendingParts) { if (match && !match(q)) continue; clearTimeout(q.timer); pendingParts.delete(k); S.store.updatePart(S.bandId, S.songId, q.id, { inst: q.inst, sec: q.secId, [q.field]: q.value }).catch(failed); } }
// ---------- riffs ----------
// Un riff se escribe una vez por instrumento y canción, y los compases de la parte lo nombran en su texto.
// La batería lleva ritmos: son riffs con las piezas en lugar de las cuerdas (ver DRUMS en riff.js).
const riffKind = () => { if (isDrums(S.tab)) return 'bateria'; const k = kindOf(S.tab); return k === 'guitarra' || k === 'bajo' ? k : null; };
const riffsOf = (inst) => S.riffs.filter((r) => r.inst === inst).sort((a, b) => a.order - b.order || String(a.id).localeCompare(String(b.id)));
const pendingRiffs = new Map();
let rfPlay = null, rfMore = null; // riff que está sonando ('<id>', o '<id>|2' con las dos voces) y riff con su renglón de nombre abierto
// Guarda un campo entero de un riff, como writePart: se ve al instante, se manda con retraso y lo pendiente se vuelve a poner
// sobre lo que llegue de la base. No entra al deshacer de la hoja: el editor de riffs tiene el suyo.
function writeRiff(id, field, value, delay = 450) {
  const r = S.riffs.find((x) => x.id === id); if (!r) return;
  if (value && value.__del) delete r[field]; else r[field] = value;
  const k = id + '|' + field, q = pendingRiffs.get(k);
  if (q) clearTimeout(q.timer);
  const run = () => { pendingRiffs.delete(k); S.store.updateRiff(S.bandId, S.songId, id, { [field]: value, updatedBy: S.user.name, updatedAt: Date.now() }).catch(failed); touchSong(); };
  if (field === 'notes' || field === 'alts' || field === 'tuning') keyLater(); // los acordes del riff cuentan para el tono automático
  if (!delay) return run();
  pendingRiffs.set(k, { id, field, value, timer: setTimeout(run, delay) });
}
function flushRiffs() { for (const [k, q] of pendingRiffs) { clearTimeout(q.timer); pendingRiffs.delete(k); S.store.updateRiff(S.bandId, S.songId, q.id, { [q.field]: q.value, updatedBy: S.user?.name || '', updatedAt: Date.now() }).catch(failed); } }
function onRiffs(list) {
  for (const r of list) for (const q of pendingRiffs.values()) if (q.id === r.id) { if (q.value && q.value.__del) delete r[q.field]; else r[q.field] = q.value; }
  S.riffs = list;
  // Lo pendiente de un riff que ya no existe se descarta: mandarlo solo daría un error de guardado.
  for (const [k, q] of pendingRiffs) if (!list.some((r) => r.id === q.id)) { clearTimeout(q.timer); pendingRiffs.delete(k); }
  // El editor trabaja sobre su copia: lo que llegue no la pisa (gana el último que guarda). Si el riff ya no existe, se cierra.
  const open = riffEditorOpen();
  if (open && !list.some((r) => r.id === open)) { closeRiffEditor(); toast('Alguien borró este riff'); }
  if (S.view === 'song') { paintRiffs(); paintChips(); }
}
// Los riffs de un instrumento con sus acordes (el riff y cada una de sus otras posiciones), para decir en cada compás de la
// parte qué acordes lleva el riff que nombra. null si el instrumento no lleva riffs.
function riffHints(inst = S.tab) {
  const kind = kindOf(inst); if (kind !== 'guitarra' && kind !== 'bajo') return null;
  const key = song()?.key || 'C', names = [], chords = [], notes = [];
  riffsOf(inst).forEach((r) => { const cells = RF.notesToCells(r.notes), sm = stringMidis(kind, r.tuning), add = (n, c) => { names.push(n); chords.push(H.chordList(H.riffChords(c, sm, key)).join(' ')); notes.push(H.chordList(H.riffNotes(c, sm, key)).join(' ')); };
    add(r.name, cells); (r.alts || []).forEach((a, k) => add(r.name + ' (' + (k + 2) + ')', RF.altCells(cells, a, r.tuning.length).cells)); });
  return { names, chords, notes };
}
const hintOf = (hints, text, what = 'chords') => { const i = hints ? H.riffNamed(text, hints.names) : -1; return i < 0 ? '' : hints[what][i]; };
// Las pistas de cada instrumento que lleva riffs: primero el de first (la pestaña abierta), luego los demás de la banda.
function hintSets(first = S.tab) {
  return [first, ...(band()?.instruments || [])].filter((x, i, a) => a.indexOf(x) === i).map((inst) => [inst, riffHints(inst)]).filter((z) => z[1] && z[1].names.length);
}
// Los acordes de riff que le tocan a un compás: los del riff que ahí nombra la parte de first o, si ese no tiene (una línea de
// bajo son notas sueltas), los del riff que ahí nombra la parte de otro instrumento. own: el texto del compás de first tal
// como está en pantalla; sin él se lee de la parte.
function barHint(sets, first, sid, bid, own) {
  for (const [inst, h] of sets) { const t = hintOf(h, inst === first && own != null ? own : getPart(inst, sid)?.bars?.[bid]); if (t) return t; }
  return '';
}
// Las notas sueltas del riff que nombra el compás de la parte de first, para cuando no hay acordes que mostrar.
const barNotes = (sets, first, text) => { const z = sets.find((x) => x[0] === first), t = z ? hintOf(z[1], text, 'notes') : ''; return t ? 'notas ' + t : ''; };
// Arriba de cada compás de la parte: el acorde del General; si el General no tiene, los acordes del riff que el compás nombra
// (en esta parte o en la de otro instrumento); si tampoco, las notas sueltas de ese riff.
function paintCg() {
  if (S.view !== 'song' || !song()) return;
  const sets = hintSets();
  app.querySelectorAll('.pb .pn').forEach((el) => { const cg = el.parentNode.querySelector('.cg'); if (!cg) return;
    const g = showChord(S.secs.find((x) => x.id === el.dataset.s)?.chords?.[el.dataset.b] ?? '', song().key), h = g ? '' : barHint(sets, S.tab, el.dataset.s, el.dataset.b, el.value), nt = g || h ? '' : barNotes(sets, S.tab, el.value), t = g || h || nt || '·';
    if (cg.textContent !== t) cg.textContent = t; cg.classList.toggle('rc', !!h); cg.classList.toggle('rn', !!nt); });
  paintHarmony();
}
// Parte de guitarra o bajo: se ve la hoja o la lista de riffs, no las dos. Las dos están en la página; una va escondida.
function setPview(v) {
  S.pview = v === 'riffs' ? 'riffs' : 'hoja';
  const rf = $('riffs'), secs = $('secs'); if (!rf || !secs) return;
  rf.hidden = S.pview !== 'riffs'; secs.hidden = S.pview === 'riffs';
  app.querySelectorAll('[data-pv]').forEach((b) => { const on = b.dataset.pv === S.pview; b.classList.toggle('on', on); b.setAttribute('aria-selected', on); });
  if (S.pview === 'hoja') app.querySelectorAll('.pn').forEach(fitPn); // escondidas no pueden medir su alto
}
// Tono y escala de un riff: los que se eligieron para su segunda voz o, si no, los que salen de sus notas.
function riffScale(r, sm) {
  const g = r.harm && Object.hasOwn(RF.SCALES, r.harm.scale) ? r.harm : RF.guessKey((r.notes || []).map((q) => sm[q.s] + q.f)); if (!g || !Object.hasOwn(RF.SCALES, g.scale)) return null;
  const min = g.scale === 'menor' || g.scale === 'dor' || g.scale === 'arm', k = T.KEYS.includes(g.root + (min ? 'm' : '')) ? g.root + (min ? 'm' : '') : 'C', t = T.parseKey(g.root).t;
  return { root: g.root, name: RF.SCALES[g.scale][0], notes: RF.SCALES[g.scale][1].map((i) => T.nm(t + i, k)), key: k };
}
function paintRiffs() {
  paintCg();
  const box = $('riffs'), kind = riffKind(); if (!box || !kind) return;
  const fe = document.activeElement;
  if (fe && fe.tagName === 'INPUT' && box.contains(fe)) return; // no repintar mientras se escribe un nombre
  const list = riffsOf(S.tab), cnt = $('rfcount'); if (cnt) cnt.textContent = list.length ? ' (' + list.length + ')' : '';
  const drum = kind === 'bateria'; // un ritmo de batería no tiene acordes, notas, tono ni posiciones: solo su partitura
  box.innerHTML = `<div class="rfhd"><h2>${drum ? 'Ritmos' : 'Riffs'} de ${esc(S.tab)}</h2><button type="button" id="rfnew">${drum ? '+ Nuevo ritmo' : '+ Nuevo riff'}</button></div>` + (list.length ? list.map((r) => {
    const cells = RF.notesToCells(r.notes), d = { tuning: r.tuning, bars: r.bars, div: showDiv(r.div, cells) }, sm = drum ? [] : stringMidis(kind, r.tuning), h2 = !drum && r.harm ? RF.harmCells(cells, sm, r.harm) : null;
    const key = song()?.key || 'C', ch = drum ? [] : H.riffChords(cells, sm, key), g = drum ? null : riffScale(r, sm), nkey = g ? g.key : key, nts = drum ? [] : H.riffNotes(cells, sm, nkey); // las notas sueltas se escriben como la escala del riff
    return `<div class="rfitem" data-rf="${esc(r.id)}"><div class="rfmeta"><b>${esc(r.name)}</b><small>${esc(r.bars)} ${r.bars === 1 ? 'compás' : 'compases'}${drum ? '' : ' · afinación ' + esc(r.tuning.join(' '))}</small><span class="sp"></span>
      <button type="button" class="sm" data-rfa="play">${rfPlay === r.id ? '■ Parar' : '▶ Oír'}</button>${h2 ? `<button type="button" class="sm" data-rfa="both">${rfPlay === r.id + '|2' ? '■ Parar' : '▶ Oír las dos'}</button>` : ''}
      <button type="button" class="sm" data-rfa="edit">Editar</button><button type="button" class="sm" data-rfa="more" aria-expanded="${rfMore === r.id}" aria-label="Cambiar el nombre, duplicar, exportar o borrar ${esc(r.name)}">···</button></div>
      ${rfMore === r.id ? `<div class="rfmore"><input maxlength="40" value="${esc(r.name)}" aria-label="${drum ? 'Nombre del ritmo' : 'Nombre del riff'}" autocomplete="off"><button type="button" class="sm" data-rfa="rename">Guardar nombre</button><button type="button" class="sm" data-rfa="dup">Duplicar</button>${drum ? '' : '<button type="button" class="sm" data-rfa="tdn" title="Bajar este riff medio tono">Tono −½</button><button type="button" class="sm" data-rfa="tup" title="Subir este riff medio tono">Tono +½</button>'}<button type="button" class="sm" data-rfa="mid">Bajar MIDI</button>${drum ? '' : '<button type="button" class="sm" data-rfa="xml">Bajar MusicXML</button>'}<button type="button" class="sm ghost" data-rfa="del">Borrar</button></div>` : ''}
      <div class="tabs2">${drum && RF.isKit(r.tuning) ? drumScoreHTML(r, cells) : riffTabHTML(d, cells, false, [...ch, ...nts])}</div>
      <div class="rfinfo">${r.lag ? lagHTML(r.lag) : ''}${(() => { return g ? `<p><span>Tono del riff:</span> <b>${esc(g.root)}</b> · escala ${esc(g.name)}: <b>${esc(g.notes.join(' '))}</b></p>` : ''; })()}${nts.length ? `<p><span>Notas sueltas que toca:</span> <b>${esc(H.chordList(nts).join(' '))}</b></p>` : ''}
      ${H.chordList(ch).map((nm) => { const w = H.degWords(nm, key), sc = H.chordScales(nm, key); return `<p><b>${esc(nm)}</b> <small>notas ${esc(ch.find((x) => x.name === nm).notes.join(' '))}${w ? ' · ' + esc(w) : ''}</small>${sc.length ? `<small class="sc">Escalas que le quedan: ${sc.map((z) => esc(z.name) + ' (' + esc(z.notes.join(' ')) + ')').join(' · ')}</small>` : ''}</p>`; }).join('')}</div>
      ${h2 ? `<p class="rfv2">Segunda voz: ${esc(RF.harmLabel(r.harm))}${h2.miss ? ' · ' + esc(h2.miss) + ' nota(s) fuera del brazo' : ''}</p><div class="tabs2">${riffTabHTML(d, h2.cells, true)}</div>` : ''}
      ${(r.alts || []).map((a, k) => { const ac = RF.altCells(cells, a, r.tuning.length); return `<p class="rfv2 rfalt"><b>Posición ${esc(k + 2)}</b> · ${esc(RF.altLabel(a))}${ac.miss ? ' · ' + esc(ac.miss) + ' nota(s) fuera del brazo' : ''} <button type="button" class="sm" data-rfa="alt" data-k="${esc(k)}">${rfPlay === r.id + '|a' + k ? '■ Parar' : '▶ Oír'}</button></p><div class="tabs2">${riffTabHTML(d, ac.cells, false, [...H.riffChords(ac.cells, sm, key), ...H.riffNotes(ac.cells, sm, nkey)])}</div>`; }).join('')}</div>`; }).join('')
    : drum ? '<p>Todavía no hay ritmos. Un ritmo se escribe una vez y se nombra en los compases donde va.</p>' : '<p>Todavía no hay riffs. Un riff se escribe una vez y se nombra en los compases donde va.</p>');
}
// Indicaciones de la parte: en guitarra y bajo, los nombres de sus riffs van en lugar de los "RIFF A" y "RIFF B" fijos.
// Un riff con más posiciones da una indicación por cada una: "RIFF A", "RIFF A (2)".
function partChips() { const base = PCHIPS[S.tab] || ['ENTRA', 'TACET', 'SOLO', 'UNÍSONO']; return riffKind() ? [...riffsOf(S.tab).flatMap((r) => [r.name, ...(r.alts || []).map((_, k) => r.name + ' (' + (k + 2) + ')')]), ...base.filter((c) => !/^RIFF [A-Z]$/.test(c))] : base; }
function paintChips() { const el = $('pchips'); if (el) el.innerHTML = partChips().map((c) => `<button type="button" data-pchip="${esc(c)}">${esc(c)}</button>`).join(''); }
// alt: el número de otra posición del riff (0 es la segunda); sin él suena el riff, con su segunda voz si both.
function hearRiff(r, both, alt) {
  const kind = riffKind(), a = alt != null ? (r.alts || [])[alt] : null, tag = r.id + (a ? '|a' + alt : both ? '|2' : ''); if (!kind || (alt != null && !a)) return;
  if (rfPlay === tag) return stopRiff();
  const base = RF.notesToCells(r.notes), cells = a ? RF.altCells(base, a, r.tuning.length).cells : base, c2 = !a && both && r.harm ? RF.harmCells(cells, stringMidis(kind, r.tuning), r.harm).cells : null;
  if (!Object.keys(cells).length) return toast(kind === 'bateria' ? 'Este ritmo todavía no tiene tiempos: ábrelo con Editar' : 'Este riff todavía no tiene ritmo: ábrelo con Editar');
  playRiff({ kind, tuning: r.tuning, tempo: song()?.tempo, bars: r.bars, src: () => ({ cells, cells2: c2, loop: false, click: false }), onEnd: () => { rfPlay = null; paintRiffs(); } });
  rfPlay = tag; paintRiffs();
}
function editRiff(r) {
  const kind = riffKind(); if (!kind) return;
  stopRiff();
  // Escribir las notas a mano es dejar el riff donde uno quiere: lo que debía a la canción y la tablatura guardada para
  // regresar ya no valen (si no, el siguiente cambio de tono lo movería de más, o le pondría encima la versión vieja).
  const save = (f, v) => {
    writeRiff(r.id, f, v);
    if (f !== 'steps' && f !== 'notes') return;
    const now = S.riffs.find((x) => x.id === r.id); if (!now || (!now.lag && !now.back)) return;
    const owed = now.lag || 0;
    if (now.lag) writeRiff(r.id, 'lag', { __del: 1 }, 0);
    if (now.back) writeRiff(r.id, 'back', { __del: 1 }, 0);
    if (owed) toast('Como lo corregiste a mano, ' + now.name + (owed % 12 ? ' ya no se acomoda solo al tono de la canción' : ' ya no regresa solo a su octava') + ': queda como lo dejes', 6000);
  };
  openRiffEditor({ riff: r, kind, tempo: song()?.tempo, key: song()?.key || 'C', save, onClose: () => { flushRiffs(); paintRiffs(); } });
}
function newRiff() {
  const kind = riffKind(); if (!kind) return;
  const drum = kind === 'bateria', mine = riffsOf(S.tab), t = drum ? RF.KIT : (TUNINGS[kind][tuningFor(kind)] || TUNINGS[kind][0])[1];
  const data = { inst: S.tab, name: RF.riffName(mine.map((x) => x.name), drum ? 'RITMO' : 'RIFF'), order: (mine.length ? mine[mine.length - 1].order : 0) + 1000, tuning: t.slice(), bars: 2, div: 8, steps: [], notes: [], updatedBy: S.user.name, updatedAt: Date.now() };
  const r = { id: newId(), ...data };
  S.riffs.push(r); S.store.createRiff(S.bandId, S.songId, r.id, data).catch(failed); touchSong();
  paintRiffs(); paintChips(); editRiff(r);
}
// Copia de un riff: otro riff suelto con lo mismo, justo después del original. Se abre para cambiarle las pisadas;
// mientras su resultado siga saliendo de ellas, el ritmo se queda donde está (ver follow() en riffed.js).
function dupRiff(r) {
  if (!riffKind()) return;
  const mine = riffsOf(S.tab), nx = mine[mine.findIndex((x) => x.id === r.id) + 1];
  const data = { inst: r.inst, name: RF.copyName(r.name, mine.map((x) => x.name)), order: nx ? (r.order + nx.order) / 2 : r.order + 1000, tuning: r.tuning.slice(), bars: r.bars, div: r.div,
    steps: r.steps.map((x) => ({ ...x })), notes: r.notes.map((x) => ({ ...x })), updatedBy: S.user.name, updatedAt: Date.now() };
  if (r.harm) data.harm = { ...r.harm };
  if (r.lag) data.lag = r.lag;
  if (r.back) data.back = JSON.parse(JSON.stringify(r.back));
  if (r.alts) data.alts = JSON.parse(JSON.stringify(r.alts));
  const c = { id: newId(), ...data };
  S.riffs.push(c); S.store.createRiff(S.bandId, S.songId, c.id, data).catch(failed); touchSong();
  rfMore = null; paintRiffs(); paintChips(); editRiff(c);
  toast('Copia creada: ' + data.name);
}
// Baja el riff como archivo MIDI o MusicXML (partitura), con su segunda voz si la tiene.
// Si el riff tiene más posiciones, van una tras otra: primero el riff, luego cada posición.
function saveFile(name, data, type) {
  const url = URL.createObjectURL(new Blob([data], { type })), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function exportRiff(r, fmt) {
  const kind = riffKind(), s = song(); if (!kind || !s) return;
  if (kind === 'bateria') { // un ritmo sale solo como MIDI: cada pieza es su nota de percusión, y el hi-hat abierto tiene la suya (46)
    const notes = r.notes.filter((q) => Object.hasOwn(RF.DRUMS, r.tuning[q.s] ?? '')).map((q) => ({ p: q.p, m: r.tuning[q.s] === 'HH' && q.f === 4 ? 46 : RF.DRUMS[r.tuning[q.s]][3], v: q.f }));
    if (!notes.length) return toast('Este ritmo aún no tiene tiempos: grábalo o acomódalo en el editor');
    if (fmt !== 'mid') return;
    try { saveFile(fileName(s.title, r.name, 'mid'), riffMidi({ title: (s.title || 'Canción') + ' - ' + r.name, bars: r.bars, tempo: s.tempo, kind, voices: [{ name: S.tab, notes }] }), 'audio/midi'); toast('MIDI descargado'); }
    catch (e) { console.warn(e); toast('No se pudo crear el archivo'); }
    return;
  }
  const sm = stringMidis(kind, r.tuning), cells = RF.notesToCells(r.notes), L = r.bars * 16;
  const all = [cells, ...(r.alts || []).map((a) => RF.altCells(cells, a, sm.length).cells)];
  const voice = (list, name) => ({ name, strings: sm.length, notes: list.flatMap((c, i) => RF.cellsToNotes(c).filter((q) => q.s < sm.length).map((q) => ({ p: q.p + i * L, m: sm[q.s] + q.f, s: q.s, f: q.f }))) });
  const voices = [voice(all, S.tab)];
  if (!voices[0].notes.length) return toast('Este riff aún no tiene ritmo: grábalo o acomódalo en el editor');
  if (r.harm) { const v2 = voice(all.map((c) => RF.harmCells(c, sm, r.harm).cells), S.tab + ' 2'); if (v2.notes.length) voices.push(v2); }
  const o = { title: (s.title || 'Canción') + ' - ' + r.name, bars: r.bars * all.length, tempo: s.tempo, key: s.key, kind, voices };
  try {
    if (fmt === 'mid') saveFile(fileName(s.title, r.name, 'mid'), riffMidi(o), 'audio/midi');
    else saveFile(fileName(s.title, r.name, 'musicxml'), riffMusicXML(o), 'application/vnd.recordare.musicxml+xml');
    toast(fmt === 'mid' ? 'MIDI descargado' : 'MusicXML descargado');
  } catch (e) { console.warn(e); toast('No se pudo crear el archivo'); }
}
// Sube o baja un riff n medios tonos (pisadas, resultado, posiciones a mano y el tono de su segunda voz). Regresa 'ok',
// 'cuerdas' si alguna nota tuvo que pasarse a otra cuerda para caber, o '' si una nota no existe en el instrumento: entonces
// el riff no se toca.
const riffSm = (r) => { const kind = kindOf(r.inst); return kind === 'guitarra' || kind === 'bajo' ? stringMidis(kind, r.tuning) : null; };
// o es lo que da moveRiff. Regresa lo que hay que avisar: {cross: cambió de cuerdas, home: regresó a su tablatura de antes,
// open: perdió cuerdas al aire, wide: algún acorde quedó muy abierto, lost: posiciones que no cabían y se quitaron}.
function saveShift(r, o) {
  const warn = RF.moveWarn(r.notes, o.notes), had = (r.alts || []).length, home = !!o.home;
  writeRiff(r.id, 'steps', o.steps, 0); writeRiff(r.id, 'notes', o.notes, 0);
  if (had || o.alts.length) writeRiff(r.id, 'alts', o.alts.length ? o.alts : { __del: 1 }, 0);
  if (o.harm) writeRiff(r.id, 'harm', o.harm, 0);
  if (o.back) writeRiff(r.id, 'back', o.back, 0); else if (r.back) writeRiff(r.id, 'back', { __del: 1 }, 0);
  return { cross: !!o.moved && !home, home, open: !home && warn.open, wide: !home && warn.wide, lost: o.lost || 0 };
}
const saveLag = (r, lag) => { if ((r.lag || 0) !== lag) writeRiff(r.id, 'lag', lag || { __del: 1 }, 0); };
// Un riff movido a mano n medios tonos (los botones Tono de su menú). Si le debía algo a la canción, eso se descuenta.
// Regresa lo que da saveShift, o null si una nota no existe en el instrumento: entonces el riff no se toca.
function shiftRiff(r, n) {
  const f = RF.handMove(r, n, riffSm(r)); if (!f) return null;
  saveLag(r, f.lag);
  return { ...saveShift(r, f.out), paid: f.paid };
}
// Un riff siguiendo a la canción n medios tonos. El que no cabe abajo se va una octava arriba (y al revés) y queda debiendo
// esa octava; el que no cabe en ninguna se queda y apunta lo que debe (lag), para moverse con la siguiente transposición.
// Regresa lo que da saveShift más {stuck: quedó fuera de tono, oct: +1 o -1 si se fue a la otra octava}.
function followRiff(r, n) {
  const f = RF.followSong(r, n, riffSm(r)), was = r.lag || 0;
  saveLag(r, f.lag);
  const w = f.out ? saveShift(r, f.out) : { cross: false, home: false, open: false, wide: false, lost: 0 };
  return { ...w, stuck: f.lag % 12 !== 0, oct: f.oct && was !== f.lag ? (f.lag < 0 ? 1 : -1) : 0, paid: !!f.out && !f.lag && was % 12 === 0 && was !== 0 }; // la octava se avisa cuando brinca, no en cada cambio
}
// Los avisos de un movimiento, en palabras. list: [[nombre del riff, lo que regresó saveShift]].
function moveNotes(list) {
  const names = (k) => list.filter(([, w]) => w && w[k]).map(([nm]) => nm).join(', '), out = [];
  if (names('cross')) out.push('Cambió de cuerdas para caber: ' + names('cross'));
  if (names('home')) out.push('Regresó a su tablatura de antes: ' + names('home'));
  if (names('open')) out.push('Perdió cuerdas al aire: ' + names('open'));
  if (names('wide')) out.push('Quedó con un acorde de 5 trastes o más: ' + names('wide'));
  if (names('lost')) out.push('Se quitó una posición que no cabía (regresa al volver al tono): ' + names('lost'));
  if (names('paid')) out.push('Regresó a su octava: ' + names('paid'));
  return out;
}
// Lo que un riff le debe a la canción, en palabras: fuera de tono (no cabía en ninguna octava) o solo fuera de su octava.
function lagHTML(lag) {
  const k = Math.abs(lag % 12);
  if (!k) return `<p class="lag oct">Está una octava ${lag < 0 ? 'arriba' : 'abajo'} de su lugar: ahí no cabía en el instrumento. Está en el tono de la canción y regresa solo a su octava cuando quepa.</p>`;
  return `<p class="lag">Quedó ${esc(k === 1 ? '1 medio tono' : k + ' medios tonos')} ${lag < 0 ? 'arriba' : 'abajo'} de la canción: el instrumento no tiene la nota para ${lag < 0 ? 'bajarlo' : 'subirlo'}. Se acomoda solo cuando el tono vuelva a caber.</p>`;
}
function riffClick(e) {
  const b = e.target.closest('button'); if (!b || !b.closest('#riffs')) return;
  if (b.id === 'rfnew') return newRiff();
  const it = b.closest('[data-rf]'), r = it && S.riffs.find((x) => x.id === it.dataset.rf), a = b.dataset.rfa; if (!r || !a) return;
  if (a === 'play' || a === 'both') return hearRiff(r, a === 'both');
  if (a === 'alt') return hearRiff(r, false, +b.dataset.k);
  if (a === 'dup') return dupRiff(r);
  if (a === 'edit') return editRiff(r);
  if (a === 'more') { rfMore = rfMore === r.id ? null : r.id; paintRiffs(); return; }
  if (a === 'mid' || a === 'xml') return exportRiff(r, a);
  if (a === 'tdn' || a === 'tup') { const n = a === 'tup' ? 1 : -1, nm = r.name, w = shiftRiff(r, n); if (!w) return toast('No se puede: el instrumento no tiene una nota tan ' + (n > 0 ? 'aguda' : 'grave')); paintRiffs(); const more = moveNotes([[nm, w]]).map((t) => t.replace(': ' + nm, '')); return toast(nm + ': medio tono ' + (n > 0 ? 'arriba' : 'abajo') + (more.length ? '. ' + more.join('. ') : ''), more.length ? 6000 : 2600); }
  if (a === 'rename') {
    const v = it.querySelector('.rfmore input').value.trim().slice(0, 40);
    if (v && v !== r.name) { if (riffsOf(S.tab).some((x) => x.id !== r.id && x.name.toUpperCase() === v.toUpperCase())) return toast('Ya hay un riff con ese nombre'); writeRiff(r.id, 'name', v, 0); }
    rfMore = null; document.activeElement?.blur(); paintRiffs(); paintChips(); return;
  }
  if (a === 'del') {
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '¿Seguro?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Borrar'; } }, 3000); return; }
    if (rfPlay && rfPlay.split('|')[0] === r.id) stopRiff();
    for (const [k, q] of pendingRiffs) if (q.id === r.id) { clearTimeout(q.timer); pendingRiffs.delete(k); }
    S.riffs = S.riffs.filter((x) => x.id !== r.id); rfMore = null;
    S.store.deleteRiff(S.bandId, S.songId, r.id).catch(failed); touchSong();
    paintRiffs(); paintChips();
  }
}
function riffKey(e) { if (e.key === 'Enter' && e.target instanceof Element && e.target.matches('#riffs .rfmore input')) { e.preventDefault(); e.target.parentNode.querySelector('[data-rfa="rename"]').click(); } }
// Cuando cambia un acorde del general, las partes con algo en ese compás quedan por revisar.
function markReview(secId, barIds) {
  S.parts.filter((p) => p.sec === secId).forEach((p) => {
    const ids = barIds.filter((b) => (p.bars?.[b] || '').trim() && !p.review?.[b]);
    if (!ids.length) return;
    const patch = { inst: p.inst, sec: secId };
    ids.forEach((b) => { patch['review.' + b] = true; setField(p, 'review.' + b, true); });
    S.store.updatePart(S.bandId, S.songId, p.id, patch).catch(() => {});
  });
}
function orphans(inst) {
  const out = [];
  S.parts.filter((p) => p.inst === inst).forEach((p) => {
    const sec = S.secs.find((x) => x.id === p.sec);
    Object.entries(p.bars || {}).forEach(([bid, v]) => { if (!(v || '').trim()) return; if (!sec || !(sec.barIds || []).includes(bid)) out.push({ p, bid, v, where: sec ? sec.name : 'Sección borrada' }); });
    if (!sec && ((p.notes || '').trim() || (p.tab || '').trim())) out.push({ p, bid: '', v: [p.notes, p.tab].filter(Boolean).join(' / '), where: 'Sección borrada' });
  });
  return out;
}
const legacyPart = (inst) => {
  const L = legacy(); L.title = L.title + ' — ' + inst;
  const sets = hintSets(inst);
  L.sections.forEach((ls, i) => { const x = S.secs[i], p = getPart(inst, x.id);
    ls.subs = (x.barIds || []).map((id) => p?.bars?.[id] || '');
    if (sets.length) ls.hints = (x.barIds || []).map((id, k) => barHint(sets, inst, x.id, id, ls.subs[k]) || barNotes(sets, inst, ls.subs[k]));
    const extra = (p?.notes || '').trim(); ls.notes = [ls.notes, extra && inst + ': ' + extra].filter(Boolean).join(' · ');
    ls.tab = p?.tab || ''; });
  const kind = kindOf(inst);
  // Batería: cada ritmo va con su partitura ya resuelta, un dibujo por compás (drumPrims); el primero de cada renglón lleva la clave y los nombres.
  if (isDrums(inst)) L.riffs = riffsOf(inst).filter((r) => RF.isKit(r.tuning)).map((r) => ({ name: r.name, tuning: r.tuning, bars: r.bars, score: (() => { const cells = RF.notesToCells(r.notes), names = drumNames(r.tuning, cells); return RF.drumScore(cells, r.tuning, r.bars).map((figs, b) => RF.drumPrims(figs, b % 2 ? {} : { lab: RF.DRUMLAB, clef: true, names })); })() }));
  if (kind === 'guitarra' || kind === 'bajo') L.riffs = riffsOf(inst).map((r) => {
    const cells = RF.notesToCells(r.notes), sm = stringMidis(kind, r.tuning), one = (label, c) => ({ label, cells: c, chords: [...H.riffChords(c, sm, L.key || 'C'), ...H.riffNotes(c, sm, L.key || 'C')] });
    return { name: r.name, tuning: r.tuning, bars: r.bars, parts: [one('', cells), ...(r.alts || []).map((a, k) => one('Posición ' + (k + 2) + ' · ' + RF.altLabel(a), RF.altCells(cells, a, r.tuning.length).cells))] };
  });
  return L;
};
function onParts(list) {
  for (const p of list) for (const q of pendingParts.values()) if (q.id === p.id) { if (q.value && q.value.__del) { const ks = q.field.split('.'), o = getField(p, ks.slice(0, -1).join('.')); if (o) delete o[ks[ks.length - 1]]; } else setField(p, q.field, q.value); }
  S.parts = list;
  if (S.view !== 'song' || S.tab === 'General' || !$('secs')) return;
  const fe = document.activeElement;
  app.querySelectorAll('.pn').forEach((el) => { const v = getPart(S.tab, el.dataset.s)?.bars?.[el.dataset.b] ?? ''; if (el !== fe && el.value !== v) { el.value = v; fitPn(el); }
    const rv = !!getPart(S.tab, el.dataset.s)?.review?.[el.dataset.b]; el.parentNode.classList.toggle('rv', rv); });
  app.querySelectorAll('[data-pf]').forEach((el) => { const se = el.closest('.sec'); const v = getPart(S.tab, se.dataset.s)?.[el.dataset.pf] ?? ''; if (el !== fe && el.value !== v) el.value = v; });
  paintCg(); paintPartSide();
}

// ---------- escritura con retraso ----------
function writeSec(secId, field, value, delay = 450, record = true) {
  const sec = S.secs.find((x) => x.id === secId); if (!sec) return;
  if (record) pushUndo({ t: 'sec', secId, field, before: getField(sec, field) });
  setField(sec, field, value);
  const k = secId + '|' + field, p = pending.get(k);
  if (p) clearTimeout(p.timer);
  const run = () => { pending.delete(k); S.store.updateSection(S.bandId, S.songId, secId, { [field]: value }).catch(failed); touchSong(); if (field.startsWith('chords.')) markReview(secId, [field.slice(7)]); };
  if (field.startsWith('chords')) keyLater();
  if (!delay) return run();
  pending.set(k, { value, timer: setTimeout(run, delay) });
}
function writeSong(field, value, delay = 450, record = true) {
  const s = song(); if (!s) return;
  if (record) pushUndo({ t: 'song', field, before: s[field] });
  s[field] = value;
  const k = 'song|' + field, p = pending.get(k);
  if (p) clearTimeout(p.timer);
  const run = () => { pending.delete(k); S.store.updateSong(S.bandId, S.songId, { [field]: value, updatedBy: S.user.name, updatedAt: Date.now() }).catch(failed); };
  if (!delay) return run();
  pending.set(k, { value, timer: setTimeout(run, delay) });
}
function flushAll() { flushParts(); flushRiffs(); for (const [k, p] of pending) { clearTimeout(p.timer); pending.delete(k); const [id, f] = k.split('|'); if (id === 'song') S.store.updateSong(S.bandId, S.songId, { [f]: p.value }).catch(failed); else S.store.updateSection(S.bandId, S.songId, id, { [f]: p.value }).catch(failed); } }
function touchSong() { if (Date.now() - touchT < 20000) return; touchT = Date.now(); S.store.updateSong(S.bandId, S.songId, { updatedBy: S.user.name, updatedAt: Date.now() }).catch(() => {}); }
function failed(e) { console.warn(e); toast('No se pudo guardar: revisa tu conexión o permisos'); }
function pushUndo(e) { const last = undoStack[undoStack.length - 1]; if (last && last.t === e.t && last.secId === e.secId && last.field === e.field && Date.now() - last.at < 1200) { last.at = Date.now(); return; } e.at = Date.now(); undoStack.push(e); if (undoStack.length > 100) undoStack.shift(); }
function undo() {
  const e = undoStack.pop(); if (!e) return toast('Nada que deshacer');
  if (e.t === 'sec') writeSec(e.secId, e.field, e.before ?? '', 0, false); else if (e.t === 'part') writePart(e.secId, e.field, e.before ?? '', 0, false, e.inst); else { writeSong(e.field, e.before ?? '', 0, false); if ('auto' in e) writeSong('keyAuto', e.auto, 0, false); }
  renderSong(true);
}

// ---------- rutas ----------
function route() {
  if (!S.user) return;
  const h = location.hash.replace(/^#/, '');
  if (S.joinCode) return renderJoin();
  if (!S.bands.length) return renderNoBand();
  if (!S.bandId || !band()) S.bandId = pickBand();
  if (h.startsWith('c/')) return openSong(h.slice(2));
  closeSong();
  if (h === 'banda') return renderBand();
  return renderSongs();
}
function pickBand() { let id = null; try { id = localStorage.getItem('cn-band'); } catch (e) {} return S.bands.some((b) => b.id === id) ? id : S.bands[0].id; }
function setBand(id) {
  if (S.bandId === id && U.songs) return;
  S.bandId = id; try { localStorage.setItem('cn-band', id); } catch (e) {}
  U.songs && U.songs(); S.songs = [];
  watchSongsFor(id, 0);
}
// Al crear una banda, la lista de canciones puede pedirse antes de que el servidor
// registre la banda y Firebase la rechaza; se reintenta unos segundos después.
function watchSongsFor(id, tries) {
  U.songs = S.store.watchSongs(id, (list) => { S.songs = list; onSongs(); }, () => {
    if (S.bandId !== id) return;
    U.songs = null;
    if (tries < 6) setTimeout(() => { if (S.bandId === id && !U.songs) watchSongsFor(id, tries + 1); }, 1500 * (tries + 1));
    else toast('No se pudieron leer las canciones; recarga la página');
  });
}
function onSongs() {
  if (S.view === 'songs') renderSongs();
  else if (S.view === 'song') {
    const s = song(); if (!s) return;
    if (!$('secs')) return renderSong(false);
    for (const [id, f] of [['t', 'title'], ['ver', 'version'], ['tempo', 'tempo'], ['meter', 'meter'], ['feel', 'feel']]) {
      const el = $(id); if (el && document.activeElement !== el && !pending.has('song|' + f) && el.value !== String(s[f] ?? '')) el.value = s[f] ?? '';
    }
    const ke = $('key'); if (ke && document.activeElement !== ke && !pending.has('song|key') && ke.dataset.sig !== keySig(s)) { paintKey(); renderSide(); analyze(); }
  }
}

// ---------- pantallas ----------
function shell(title, body, nav = true) {
  const b = band();
  app.innerHTML = `<header class="top"><div class="in"><h1>Charts <b>Null</b></h1>${title}</div></header><main class="page">${body}</main>${nav ? `<nav class="bn"><a href="#canciones" class="${S.view === 'songs' ? 'on' : ''}">Canciones</a><a href="#banda" class="${S.view === 'band' ? 'on' : ''}">Banda</a></nav>` : ''}`;
}
function renderLogin() {
  S.view = 'login';
  const local = S.store.mode === 'local';
  app.innerHTML = `<div class="login"><div class="logo">Charts <b>Null</b></div>
    <p class="lead">Charts de tu banda, editados entre todos desde el celular.</p>
    ${S.joinCode ? '<p class="inv">Te invitaron a una banda. Entra para unirte.</p>' : ''}
    <button class="pri big" type="button" id="in">${local ? 'Entrar en modo de prueba' : 'Entrar con Google'}</button>
    ${local ? '<p class="small">Modo de prueba: lo que hagas se guarda solo en este navegador. Para compartir con la banda falta configurar Firebase (ver README del repositorio).</p>' : ''}</div>`;
  $('in').onclick = () => S.store.signIn().catch((e) => toast('No se pudo entrar: ' + (e.code || e.message)));
}
function instOptions(sel, list) { return (list || DEFAULT_INSTRUMENTS).map((i) => `<option${i === sel ? ' selected' : ''}>${esc(i)}</option>`).join(''); }
function renderNoBand() {
  S.view = 'noband';
  shell('', `<section class="card"><h2>Crea tu banda</h2><p>Después invitas a los demás con un link.</p>
    <label class="fld">Nombre de la banda<input id="bn" placeholder="Ej. Null" autocomplete="off"></label>
    <label class="fld">Tu instrumento<select id="bi">${instOptions('Batería')}</select></label>
    <button class="pri" type="button" id="mk">Crear banda</button>
    <p class="small">¿Te mandaron un link de invitación? Ábrelo y te une a esa banda.</p></section>`, false);
  $('mk').onclick = async () => { const n = $('bn').value.trim(); if (!n) return $('bn').focus(); $('mk').disabled = true;
    try { const id = await S.store.createBand(n, S.user, $('bi').value); S.bandId = id; try { localStorage.setItem('cn-band', id); } catch (e) {} location.hash = 'canciones'; } catch (e) { failed(e); $('mk').disabled = false; } };
}
async function renderJoin() {
  S.view = 'join';
  if (!S.joinInv) {
    shell('', '<section class="card"><h2>Buscando la invitación…</h2></section>', false);
    try { S.joinInv = await S.store.readInvite(S.joinCode); } catch (e) { S.joinInv = null; }
    if (!S.joinInv) { shell('', '<section class="card"><h2>Esta invitación no existe o ya no sirve</h2><p>Pide un link nuevo a tu banda.</p><button type="button" id="ok">Seguir</button></section>', false); $('ok').onclick = endJoin; return; }
  }
  const inv = S.joinInv;
  if (S.bands.some((b) => b.id === inv.bandId)) { S.bandId = inv.bandId; return endJoin(); }
  shell('', `<section class="card"><h2>Únete a ${esc(inv.bandName)}</h2><p>Vas a poder ver y editar los charts de la banda.</p>
    <label class="fld">Tu instrumento<select id="ji">${instOptions('Guitarra')}</select></label>
    <button class="pri" type="button" id="jn">Unirme</button> <button type="button" id="jx">Ahora no</button></section>`, false);
  $('jx').onclick = endJoin;
  $('jn').onclick = async () => { $('jn').disabled = true;
    try { await S.store.joinBand(S.joinCode, inv, S.user, $('ji').value); S.bandId = inv.bandId; try { localStorage.setItem('cn-band', inv.bandId); } catch (e) {} toast('Ya eres parte de ' + inv.bandName); endJoin(); }
    catch (e) { console.warn(e); toast(e.code === 'permission-denied' ? 'Esta invitación ya no sirve. Pide un link nuevo a tu banda' : 'No se pudo unir: revisa tu conexión'); $('jn').disabled = false; } };
}
function endJoin() { S.joinCode = null; S.joinInv = null; history.replaceState(null, '', location.pathname + '#canciones'); route(); }

function renderSongs() {
  S.view = 'songs'; const b = band(); if (!b) return;
  const sel = S.bands.length > 1 ? `<select id="bsel" aria-label="Banda">${S.bands.map((x) => `<option value="${esc(x.id)}"${x.id === b.id ? ' selected' : ''}>${esc(x.name)}</option>`).join('')}</select>` : `<span class="bname">${esc(b.name)}</span>`;
  const list = S.songs.slice().sort((a, c) => (a.title || '').localeCompare(c.title || ''));
  const ago = (t) => { if (!t) return ''; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'hace un momento' : m < 60 ? `hace ${m} min` : m < 1440 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`; };
  shell(sel, `<div class="bar2"><button class="pri" type="button" id="ns">Nueva canción</button><button type="button" id="imp">Importar texto</button></div>
    ${list.length ? `<ul class="songs">${list.map((s) => `<li><a href="#c/${esc(s.id)}"><b>${esc(s.title || 'Sin título')}</b><small>${esc(s.key || '')} · ${esc(s.tempo || '')} · ${esc(s.meter || '')}${s.updatedBy ? ' · ' + esc(s.updatedBy) + ' ' + esc(ago(s.updatedAt)) : ''}</small></a><span>${esc(s.version || '')}</span></li>`).join('')}</ul>`
      : `<section class="card empty"><h2>Aún no hay canciones</h2><p>Empieza con la plantilla del manual o importa un chart copiado como texto desde Charts de la banda.</p></section>`}`);
  if ($('bsel')) $('bsel').onchange = (e) => { setBand(e.target.value); renderSongs(); };
  $('ns').onclick = async () => { $('ns').disabled = true; const [sd, secs] = newSongData(TPL(), true); try { const id = await S.store.createSong(S.bandId, sd, secs); location.hash = 'c/' + id; } catch (e) { failed(e); $('ns').disabled = false; } };
  $('imp').onclick = () => openImport();
}
function openImport() {
  $('ovh').textContent = 'Pega el texto del chart'; $('ovt').value = ''; $('ovt').readOnly = false; $('ovgo').hidden = false; $('ov').hidden = false; $('ovt').focus();
  $('ovgo').onclick = async () => { const c = parseText($('ovt').value); if (!c.sections.length) return toast('No encontré secciones en ese texto');
    const [sd, secs] = newSongData(c, !/TONO:\s*[A-G]/i.test($('ovt').value)); $('ov').hidden = true; try { const id = await S.store.createSong(S.bandId, sd, secs); location.hash = 'c/' + id; } catch (e) { failed(e); } };
}

function renderBand() {
  S.view = 'band'; const b = band(); if (!b) return;
  const me = S.user.uid, admin = b.members?.[me]?.role === 'admin';
  const mem = Object.entries(b.members || {}).filter(([id]) => (b.memberIds || []).includes(id));
  const gen = +b.inviteGen || 0, inv = S.invite && S.invite.bandId === b.id && S.invite.gen === gen ? S.invite.url : '';
  shell(`<span class="bname">${esc(b.name)}</span>`, `<section class="card"><h2>Banda</h2>
      <label class="fld">Nombre<input id="bname" value="${esc(b.name)}"></label>
      <h3>Integrantes</h3><ul class="mem">${mem.map(([id, m]) => `<li><span class="av">${esc((m.name || '?').charAt(0).toUpperCase())}</span><div><b>${esc(m.name)}${id === me ? ' (tú)' : ''}</b><small>${esc(m.instrument || '')} · ${m.role === 'admin' ? 'admin' : 'edita'}</small></div>${id === me ? `<select id="myi" aria-label="Tu instrumento">${instOptions(m.instrument, b.instruments)}</select>` : admin ? `<button type="button" class="sm" data-kick="${esc(id)}">Quitar</button>` : ''}</li>`).join('')}</ul>
      <h3>Invitar</h3><p>Manda este link por WhatsApp. Cada quien entra con su cuenta de Google.</p>
      <div class="row2"><input id="invl" readonly placeholder="Toca Crear link" value="${esc(inv)}"><button type="button" id="invb">${inv ? 'Copiar' : 'Crear link'}</button></div>
    </section>
    <section class="card"><h2>Instrumentos de la banda</h2><p>Cada instrumento tendrá su parte en cada canción (etapa 2).</p>
      <div class="chips">${(b.instruments || []).map((i) => `<span class="chip">${esc(i)}<button type="button" data-rmi="${esc(i)}" aria-label="Quitar ${esc(i)}">×</button></span>`).join('')}</div>
      <div class="row2"><input id="newi" placeholder="Agregar instrumento"><button type="button" id="addi">Agregar</button></div>
    </section>
    <section class="card"><h2>Instalar en el celular</h2><p><b>iPhone:</b> abre el link en Safari, toca Compartir y luego “Agregar a inicio”.<br><b>Android:</b> en Chrome, menú ⋮ y “Instalar app” o “Agregar a pantalla principal”.</p></section>
    <section class="card"><h2>Tu cuenta</h2><p>${esc(S.user.name)}${S.user.email ? ' · ' + esc(S.user.email) : ''}${S.store.mode === 'local' ? ' · modo de prueba' : ''}</p><button type="button" id="out">Salir</button></section>`);
  $('bname').onchange = (e) => { const v = e.target.value.trim(); if (v) S.store.updateBand(b.id, { name: v }).catch(failed); };
  if ($('myi')) $('myi').onchange = (e) => S.store.updateBand(b.id, { ['members.' + me + '.instrument']: e.target.value }).catch(failed);
  $('invb').onclick = async () => { if (inv) return copy(inv, 'Link copiado'); try { const code = await S.store.createInvite(b, me); const url = location.origin + location.pathname + '?unirse=' + code; S.invite = { bandId: b.id, url, gen }; if ($('invl')) { $('invl').value = url; $('invb').textContent = 'Copiar'; $('invb').onclick = () => copy(url, 'Link copiado'); } copy(url, 'Link creado y copiado'); } catch (e) { failed(e); } };
  $('addi').onclick = () => { const v = $('newi').value.trim(); if (!v) return; if ((b.instruments || []).includes(v)) return toast('Ya está'); S.store.updateBand(b.id, { instruments: (b.instruments || []).concat(v) }).catch(failed); };
  app.querySelectorAll('[data-rmi]').forEach((x) => (x.onclick = () => S.store.updateBand(b.id, { instruments: (b.instruments || []).filter((i) => i !== x.dataset.rmi) }).catch(failed)));
  app.querySelectorAll('[data-kick]').forEach((x) => (x.onclick = () => { if (!x.dataset.sure) { x.dataset.sure = 1; x.textContent = '¿Seguro?'; return; } const id = x.dataset.kick; S.invite = null;
    // Subir inviteGen retira todos los links de invitación anteriores, para que quien sale no pueda volver a entrar con uno.
    S.store.updateBand(b.id, { memberIds: (b.memberIds || []).filter((m) => m !== id), ['members.' + id]: { __del: 1 }, inviteGen: gen + 1 }).then(() => toast('Listo. Los links de invitación anteriores ya no sirven'), failed); }));
  $('out').onclick = () => S.store.signOut();
}
function copy(t, msg) { try { navigator.clipboard.writeText(t).then(() => toast(msg), () => toast('Cópialo a mano')); } catch (e) { toast('Cópialo a mano'); } }

// ---------- canción ----------
function openSong(id) {
  if (S.songId !== id) {
    closeSong(); S.songId = id; S.secs = []; renderedSig = ''; undoStack.length = 0;
    U.secs = S.store.watchSections(S.bandId, id, onSecs, () => toast('No se pudo abrir la canción'));
    U.pres = S.store.watchPresence(S.bandId, id, (p) => { S.pres = p; paintPresence(); });
    U.parts = S.store.watchParts(S.bandId, id, onParts, () => toast('No se pudieron leer las partes'));
    U.riffs = S.store.watchRiffs(S.bandId, id, onRiffs, () => toast('No se pudieron leer los riffs'));
  }
  S.view = 'song';
  if (!song()) {
    shell('<a class="back" href="#canciones">← Canciones</a>', '<section class="card"><h2>Abriendo…</h2></section>', false);
    const want = id; setTimeout(() => { if (S.view === 'song' && S.songId === want && !song() && $('secs') == null) shell('<a class="back" href="#canciones">← Canciones</a>', '<section class="card"><h2>No encontré esta canción</h2><p>Puede que la hayan borrado o que no haya conexión. Regresa a Canciones o recarga la página.</p></section>', false); }, 10000);
    return;
  }
  renderSong(false);
}
function closeSong() { if (!S.songId) return; if (keyT) { clearTimeout(keyT); autoKey(true); } closeRiffEditor(); stopRiff(); flushAll(); U.secs && U.secs(); U.pres && U.pres(); U.parts && U.parts(); U.riffs && U.riffs(); U.secs = U.pres = U.parts = U.riffs = null; S.songId = null; S.secs = []; S.pres = []; S.parts = []; S.riffs = []; rfPlay = rfMore = null; }
const sigOf = (secs) => secs.map((s) => [s.id, s.order, (s.barIds || []).join(','), s.repeat, s.repFrom || '', s.repTo || ''].join(':')).join('|');
function onSecs(list) {
  list.sort((a, b) => (a.order || 0) - (b.order || 0));
  for (const s of list) for (const [k, p] of pending) { const [id, f] = k.split('|'); if (id === s.id) setField(s, f, p.value); }
  const structural = sigOf(list) !== renderedSig;
  S.secs = list;
  if (S.view !== 'song') return;
  if (!song()) return;
  if (structural || !$('secs')) return renderSong(true);
  const fe = document.activeElement;
  app.querySelectorAll('.ch').forEach((el) => { if (el === fe) return; const s = S.secs.find((x) => x.id === el.dataset.s); const v = s?.chords?.[el.dataset.b] ?? ''; const show = S.nums ? T.toks(v).map((t) => T.showTok(t, song().key)).join(' ') : v; if (el.value !== show) el.value = show; });
  paintCg();
  app.querySelectorAll('.sec').forEach((se) => { const s = S.secs.find((x) => x.id === se.dataset.s); if (!s) return; se.querySelectorAll('[data-f]').forEach((el) => { if (el === fe || el.tagName === 'SELECT') return; const v = s[el.dataset.f] ?? ''; if (el.value !== v) el.value = v; }); });
  forma(); analyze();
}
function renderSong(keepFocus) {
  const s = song(); if (!s) return;
  const fe = keepFocus && document.activeElement, fk = fe && (fe.dataset?.b ? `.${fe.classList.contains('pn') ? 'pn' : 'ch'}[data-s="${fe.dataset.s}"][data-b="${fe.dataset.b}"]` : fe.id ? '#' + fe.id : null), pos = fe && fe.selectionStart;
  const b = band(), insts = b?.instruments || [];
  if (S.tab !== 'General' && !insts.includes(S.tab)) S.tab = 'General';
  const part = S.tab !== 'General';
  shell(`<a class="back" href="#canciones">← Canciones</a>`, `
    <div class="tools">
      <button type="button" id="undo">Deshacer</button><button type="button" id="tdn" title="Bajar medio tono">Tono −½</button><button type="button" id="tup" title="Subir medio tono">Tono +½</button>
      <button type="button" id="nums" aria-pressed="${S.nums}">Números</button><button type="button" id="copy">Copiar texto</button><button type="button" id="pdf" class="pri">PDF${part ? ' de ' + esc(S.tab) : ''}</button>
      <span class="sp"></span><button type="button" id="dels" class="ghost">Borrar canción</button>
    </div>
    <div class="tabs" role="tablist">${['General', ...insts].map((t) => `<button type="button" role="tab" data-tab="${esc(t)}" aria-selected="${S.tab === t}" class="${S.tab === t ? 'on' : ''}">${esc(t)}</button>`).join('')}</div>
    ${part && kindOf(S.tab) ? '<div class="box ihelp" id="ihelp"></div>' : ''}
    <div class="wrap"><section class="sheet${part ? ' partv' : ''}" id="sheet">${sheetHTML(s)}</section><aside class="side" id="side"></aside></div>
    <p class="note">${part ? `Parte de ${esc(S.tab)}: escribe en cada compás lo que toca tu instrumento (fill, hits, riff, voicing). Los acordes y la forma vienen del General; si alguien cambia un acorde donde tienes algo escrito, el compás se marca para revisar.` : 'Cada compás es una casilla: escribe acordes separados por espacio. <b>%</b> repite el compás, <b>/</b> es un tiempo, <b>N.C.</b> sin acorde, <b>^</b> calderón, <b>[1.</b> y <b>[2.</b> marcan primer y segundo final, <b>(7/8)</b> cambia el compás.'}</p>`, false);
  renderedSig = sigOf(S.secs);
  bindSong(); renderSide(); forma(); analyze(); paintPresence(); paintHelper(); paintRiffs(); app.querySelectorAll('.pn').forEach(fitPn);
  if (fk) { const el = app.querySelector(fk); if (el) { el.focus(); try { if (pos != null) el.setSelectionRange(pos, pos); } catch (e) {} } }
}
// Tono de la canción. Con keyAuto sale de los acordes escritos: la primera opción del selector lo dice y lo muestra.
const keySig = (s) => (s.keyAuto ? 'auto|' : '') + (s.key || '');
function keyOptsHTML(s) {
  return `<option value="auto"${s.keyAuto ? ' selected' : ''}>${s.keyAuto ? esc(s.key) + ' · ' + esc(T.keyLabel(s.key)) + ' (automático)' : 'Automático: según los acordes'}</option>`
    + T.KEYS.map((k) => `<option value="${esc(k)}"${!s.keyAuto && k === s.key ? ' selected' : ''}>${esc(k)} · ${esc(T.keyLabel(k))}</option>`).join('');
}
function paintKey() { const el = $('key'), s = song(); if (!el || !s) return; el.innerHTML = keyOptsHTML(s); el.dataset.sig = keySig(s); }
// Después de cambiar acordes, el tono sigue a lo que está escrito. Solo lo escribe quien hizo el cambio, no quien lo recibe.
let keyT = 0;
// quiet: solo escribe el tono, sin repintar (al cerrar la canción con un cambio de acordes todavía en espera).
function autoKey(quiet) {
  keyT = 0;
  const s = song(); if (!s || !s.keyAuto) return;
  const g = H.guessSongKey(asecs(), s.key); if (!g || g === s.key) return;
  writeSong('key', g, 0, false);
  if (quiet === true || S.view !== 'song') return;
  // Si el selector está abierto no se le cambian las opciones debajo del dedo: se repinta al soltarlo.
  const ke = $('key'); if (ke && document.activeElement === ke) ke.dataset.sig = ''; else paintKey();
  renderSide(); if (S.nums) renderSong(true); else analyze();
  toast('Tono: ' + T.keyLabel(g) + ' (según los acordes)');
}
function keyLater() { clearTimeout(keyT); keyT = setTimeout(autoKey, 700); }
function sheetHTML(s) {
  const part = S.tab !== 'General';
  const head = part
    ? `<div class="hd"><div><div class="ttl">${esc(s.title)}</div><div class="pt">Parte de ${esc(S.tab)}</div></div><span class="mut">${esc(s.version)}</span>
       <div class="meta"><span>♩ = ${esc(s.tempo)}</span><span>${esc(s.meter)}</span><span>${esc(s.key)}</span><span>${esc(s.feel)}</span></div></div>`
    : `<div class="hd"><input id="t" value="${esc(s.title)}" aria-label="Título" placeholder="Título"><input id="ver" value="${esc(s.version)}" aria-label="Versión" placeholder="v1">
    <div class="meta"><label>Tempo ♩ = <input id="tempo" inputmode="numeric" value="${esc(s.tempo)}"></label><label>Compás <input id="meter" value="${esc(s.meter)}"></label>
    <label>Tono <select id="key" data-sig="${esc(keySig(s))}">${keyOptsHTML(s)}</select></label><label>Feel <input id="feel" value="${esc(s.feel)}"></label></div></div>`;
  const rk = part && riffKind(), rv = rk && S.pview === 'riffs', pv = (v, txt) => `<button type="button" role="tab" data-pv="${v}" aria-selected="${rv === (v === 'riffs')}" class="${rv === (v === 'riffs') ? 'on' : ''}">${txt}</button>`;
  return `${head}<div id="forma"></div>${rk ? `<div class="tabs ptabs" role="tablist" aria-label="Qué ver de la parte">${pv('hoja', 'Hoja')}${pv('riffs', (rk === 'bateria' ? 'Ritmos' : 'Riffs') + '<span id="rfcount"></span>')}</div><div class="box rf rflist" id="riffs"${rv ? '' : ' hidden'}></div>` : ''}<div id="secs"${rv ? ' hidden' : ''}>${S.secs.map((x, i) => (part ? secPartHTML : secHTML)(s, x, i, i === S.secs.length - 1)).join('')}</div>
    ${part ? '' : '<button class="add" type="button" data-a="addsec">+ Agregar sección</button>'}`;
}
function barClasses(x, k, j, segLen, isLast) {
  const ids = x.barIds || [], R = repRange(x), cl = ['bar'];
  if (R && k === R.a) cl.push('rs');
  if (R && k === R.b) { cl.push('re'); if (k !== ids.length - 1) cl.push('rex'); }
  else if (k === ids.length - 1) cl.push(isLast ? 'fin' : 'dbl');
  else if (j === segLen - 1) cl.push('rr');
  return cl;
}
function rowsHTML(x, isLast, cell) {
  const ids = x.barIds || [], rep = +x.repeat || 1;
  let rows = '';
  for (let r = 0; r * 4 < Math.max(ids.length, 1); r++) {
    const seg = ids.slice(r * 4, r * 4 + 4), lastRow = (r + 1) * 4 >= ids.length;
    const R = repRange(x);
    rows += '<div class="row">' + seg.map((id, j) => { const cl = barClasses(x, r * 4 + j, j, seg.length, isLast); return cell(id, r * 4 + j, cl).replace(/<\/div>$/, (cl.includes('rex') ? `<span class="xr">x${rep}</span>` : '') + '</div>'); }).join('') + (lastRow && R && R.b === ids.length - 1 ? `<span class="x">x${rep}</span>` : '<span></span>') + '</div>';
  }
  return rows;
}
const showChord = (raw, key) => (S.nums ? T.toks(raw).map((t) => T.showTok(t, key)).join(' ') : raw);
function secHTML(s, x, i, isLast) {
  const L = LET(i), ids = x.barIds || [], rep = +x.repeat || 1;
  const rows = rowsHTML(x, isLast, (id, k, cl) => `<div class="${cl.join(' ')}"><span class="eb"></span><input class="ch${S.nums ? ' ro' : ''}" data-s="${esc(x.id)}" data-b="${esc(id)}" value="${esc(showChord(x.chords?.[id] ?? '', s.key))}"${S.nums ? ' readonly' : ''} placeholder="·" aria-label="Sección ${L}, compás ${k + 1}" autocomplete="off" autocapitalize="off" spellcheck="false"></div>`);
  const cnt = count({ bars: ids, repeat: rep, repFrom: x.repFrom, repTo: x.repTo });
  return `<div class="sec" data-s="${esc(x.id)}"><div class="sh"><span class="let">${L}</span>
    <input class="nm" data-f="name" value="${esc(x.name)}" aria-label="Nombre de la sección ${L}"><span class="cnt">${esc(cnt)}</span>
    <label>Repetir <select data-f="repeat">${[1, 2, 3, 4, 6, 8].map((n) => `<option value="${n}"${rep === n ? ' selected' : ''}>x${n}</option>`).join('')}</select></label>
    ${rep > 1 ? `<span class="rng">compases <input type="number" inputmode="numeric" class="num" data-rf="repFrom" min="1" max="${ids.length}" value="${esc(x.repFrom || 1)}" aria-label="Repetir desde el compás"> a <input type="number" inputmode="numeric" class="num" data-rf="repTo" min="1" max="${ids.length}" value="${esc(x.repTo || ids.length)}" aria-label="Repetir hasta el compás"></span>` : ''}
    <input class="sm" data-f="meter" value="${esc(x.meter)}" placeholder="Compás" aria-label="Compás de la sección" title="Vacío = el compás de la canción">
    <input class="sm" data-f="group" value="${esc(x.group)}" placeholder="2+2+3" aria-label="Agrupación de tiempos">
    <span class="who" data-who="${esc(x.id)}" hidden></span>
    <span class="ops"><button type="button" data-a="up" aria-label="Subir sección">↑</button><button type="button" data-a="down" aria-label="Bajar sección">↓</button><button type="button" data-a="sdup">Duplicar</button><button type="button" data-a="sdel">Borrar</button></span></div>
    <div class="rows">${rows}</div>
    <div class="sf"><button type="button" data-a="addbar">+ Compás</button><button type="button" data-a="rmbar">− Compás</button><span></span>
      <input data-f="notes" value="${esc(x.notes)}" placeholder="Notas para toda la banda: hits, cortes, dinámica" aria-label="Notas de la sección">
      <input data-f="nav" value="${esc(x.nav)}" placeholder="Indicación: D.S. al Coda, CUE, calderón…" aria-label="Indicación de navegación"></div></div>`;
}
function secPartHTML(s, x, i, isLast) {
  const L = LET(i), ids = x.barIds || [], rep = +x.repeat || 1, p = getPart(S.tab, x.id);
  const rows = rowsHTML(x, isLast, (id, k, cl) => { const rv = !!p?.review?.[id]; if (rv) cl.push('rv');
    return `<div class="${cl.join(' ')} pb"><span class="eb"></span><span class="cg">${esc(showChord(x.chords?.[id] ?? '', s.key)) || '·'}</span><textarea class="pn" rows="1" data-s="${esc(x.id)}" data-b="${esc(id)}" placeholder="" aria-label="${esc(S.tab)}, sección ${L}, compás ${k + 1}" autocomplete="off" spellcheck="false">${esc(p?.bars?.[id] ?? '')}</textarea><button type="button" class="okb" data-ok="${esc(x.id)}|${esc(id)}" title="El acorde cambió en el General. Toca para marcar como revisado">Revisar ✓</button></div>`; });
  const ml = x.meter ? x.meter + (x.group ? ' = ' + x.group : '') : '';
  return `<div class="sec" data-s="${esc(x.id)}"><div class="sh"><span class="let">${L}</span><span class="nmv">${esc(x.name)}</span><span class="cnt">${esc(count({ bars: ids, repeat: rep, repFrom: x.repFrom, repTo: x.repTo }))}${ml ? ' · ' + esc(ml) : ''}</span><span class="who" data-who="${esc(x.id)}" hidden></span></div>
    ${x.notes || x.nav ? `<p class="gn">${esc([x.notes, x.nav].filter(Boolean).join(' · '))}</p>` : ''}
    <div class="rows">${rows}</div>
    <div class="sf psf"><input data-pf="notes" value="${esc(p?.notes ?? '')}" placeholder="${esc(PH[S.tab] || 'Notas de ' + S.tab)} en esta sección" aria-label="Notas de ${esc(S.tab)} en la sección ${L}">
      <textarea data-pf="tab" class="tabx" rows="${Math.max(2, Math.min(8, (p?.tab || '').split('\n').length + 1))}" placeholder="Tab o riff (opcional)" aria-label="Tablatura o riff de la sección ${L}" spellcheck="false">${esc(p?.tab ?? '')}</textarea></div></div>`;
}
function forma() { const el = $('forma'); if (el) el.textContent = 'Forma: ' + S.secs.map((x) => x.name || '—').join(' – '); }

function renderSide() {
  const side = $('side'), s = song(); if (!side || !s) return;
  const k = s.key || 'C', p = T.parseKey(k), sc = (p.min ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]).map((i) => T.nm(p.t + i, k));
  const pal = T.palette(k, S.sev), progs = T.PROGS[p.min ? 'min' : 'maj'], part = S.tab !== 'General';
  const tone = `<div class="box"><h2>Tono: ${esc(k)} (${esc(T.keyLabel(k))})</h2><div class="scale">${esc(sc.join('  '))}</div>
      <p>${p.min ? `Escala menor natural. El V mayor (${esc(T.nm(p.t + 7, k))}7) sale de la menor armónica.` : 'Escala mayor.'}</p>
      <div class="fn">Acordes del tono · toca uno para ${part ? 'anotarlo en el compás activo' : 'ponerlo en el compás activo'}</div>
      <div class="chips pal">${pal.map((x) => `<button type="button" data-ins="${esc(x.sym)}"><b>${esc(x.sym)}</b><small>${esc(x.rom)} · ${esc(T.FN[x.f])}</small></button>`).join('')}</div>
      <label class="chk"><input type="checkbox" id="sev"${S.sev ? ' checked' : ''}> Con séptimas</label></div>`;
  if (part) {
    side.innerHTML = `<div class="box"><h2>Indicaciones de ${esc(S.tab)}</h2><p>Se agregan al compás activo.</p>
      <div class="chips dr" id="pchips">${partChips().map((c) => `<button type="button" data-pchip="${esc(c)}">${esc(c)}</button>`).join('')}</div></div>
      <div class="box"><h2>Por revisar</h2><ul id="prv" class="plist"></ul></div>
      <div class="box"><h2>Sin compás</h2><p>Notas de compases o secciones que se borraron en el General.</p><ul id="orph" class="plist"></ul></div>
      <div class="box hbox" id="hact"></div>${tone}`;
    paintPartSide(); paintHarmony();
    return;
  }
  side.innerHTML = `${tone}
    <div class="box"><h2>Progresiones</h2><p>Se agregan a la sección activa, llenando primero los compases vacíos.</p>
      <div class="prog">${progs.map((g, i) => `<button type="button" data-prog="${i}">${esc(g[0])}<small>${esc(g[1] ? g[1] + ' · ' : '')}${esc(T.progSyms(g, k).join(' '))}</small></button>`).join('')}</div></div>
    <div class="box"><h2>Indicaciones</h2><p>Se agregan a las notas de la sección activa.</p>
      <div class="chips dr">${T.DRUMS.map((d) => `<button type="button" data-drum="${esc(d)}">${esc(d.trim())}</button>`).join('')}</div></div>
    <div class="box"><h2>Revisión</h2><ul id="rev"></ul></div>
    <div class="box hbox" id="hact"></div>
    <div class="box"><h2>Armonía en orden</h2><p class="hleg">El número romano dice en qué nota del tono nace el acorde: I es la primera, IV la cuarta, V la quinta.</p><div class="hlist" id="hlist"></div></div>`;
  paintHarmony();
}
// ---------- armonía: la canción en orden y la explicación del compás activo ----------
const hsecs = () => S.secs.map((x) => ({ id: x.id, name: x.name, bars: (x.barIds || []).map((id) => ({ id, text: x.chords?.[id] ?? '' })) }));
// Lo mismo para el análisis (tono, compás activo, armonía en orden): donde el General no tiene acorde cuentan los acordes del
// riff que ahí nombra una parte de guitarra o de bajo; primero la de la pestaña abierta. Lo que se escribe en el chart sigue
// saliendo de hsecs().
function asecs() {
  const sets = hintSets();
  return sets.length ? H.withRiffChords(hsecs(), (sid, bid) => barHint(sets, S.tab, sid, bid)) : hsecs();
}
// La función del acorde en palabras; para una dominante secundaria, con el acorde al que empuja.
const fnWords = (sym, fn, key) => H.plainFn(fn, String(fn).startsWith('Dominante secundaria') ? H.nextChords({ key, active: sym, next: null, chart: [], sev: false })[0]?.sym : '');
function markActive() {
  const part = S.tab !== 'General';
  app.querySelectorAll('.bar.hsel').forEach((el) => el.classList.remove('hsel'));
  const el = [...app.querySelectorAll(part ? '.pn' : '.ch')].find((z) => z.dataset.s === S.act.s && z.dataset.b === S.act.b);
  if (el) el.parentNode.classList.add('hsel');
}
function paintHarmony() {
  const box = $('hact'); if (!box) return;
  const key = song()?.key || 'C', secs = hsecs(), an = asecs(), part = S.tab !== 'General', list = $('hlist');
  const fromRiff = new Set(an.flatMap((x) => x.bars.filter((b) => b.riff).map((b) => x.id + '|' + b.id)));
  if (list) {
    const h = H.songHarmony(an, key);
    // La lista solo se vuelve a armar si cambió; elegir otro compás nada más mueve la marca (así no se pierde el foco ni el lugar).
    const html = h.length ? h.map((x, i) => `<h3>${LET(i)} · ${esc(x.name || '—')}</h3>` + (x.bars.length ? x.bars.map((b) => `<button type="button" class="hbar" data-hb="${esc(x.id)}|${esc(b.id)}"><span class="hn">${esc(b.n)}</span><span>${fromRiff.has(x.id + '|' + b.id) ? '<small class="hrf">riff</small> ' : ''}${b.items.length
      ? b.items.map((it) => `<span class="hi1"><b>${esc(it.sym)}</b>${it.rom ? ' <small>' + esc(it.rom) + '</small>' : ''} <i>${esc(fnWords(it.sym, it.fn, key))}</i></span>`).join('') : '<i>vacío</i>'}</span></button>`).join('') : '<p>Sin compases.</p>')).join('') : '<p>Aún no hay secciones.</p>';
    if (list.hHtml !== html) { list.innerHTML = html; list.hHtml = html; }
    const cur = S.act.s + '|' + S.act.b;
    list.querySelectorAll('.hbar').forEach((b) => { const on = b.dataset.hb === cur; b.classList.toggle('on', on); if (on && list.scrollHeight > list.clientHeight) { const t = b.offsetTop - list.offsetTop; if (t < list.scrollTop || t + b.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = t - 8; } });
  }
  markActive();
  const a = H.activeOf(an, S.act.s, S.act.b), c = a.sym && T.chord(a.sym), ct = a.sym && chordTones(a.sym), isRiff = fromRiff.has(S.act.s + '|' + S.act.b);
  // En pantallas angostas esta caja se pega abajo de la pantalla (ver app.css): sin acorde se esconde, y "Ver más" la abre entera.
  box.classList.toggle('none', !c || !ct); box.classList.toggle('open', !!S.hdock);
  if (!c || !ct) {
    const picked = S.secs.some((x) => x.id === S.act.s && (x.barIds || []).includes(S.act.b)), txt = String(a.text || '').trim();
    box.innerHTML = '<h2>Compás activo</h2><p>' + (!picked ? 'Toca un compás para ver su armonía.' : !txt ? (part ? 'Este compás no tiene acorde en el General ni nombra un riff con acordes.' : 'Este compás está vacío: escribe un acorde para ver su armonía.')
      : /^N\.?C\.?$/i.test(txt) ? 'Este compás va sin acorde (N.C.).' : 'No reconozco un acorde en este compás.') + '</p>'; return; }
  const si = S.secs.findIndex((x) => x.id === S.act.s), bn = (S.secs[si]?.barIds || []).indexOf(S.act.b) + 1;
  let h = `<button type="button" class="sm hdk" data-hdock="1" aria-expanded="${S.hdock ? 'true' : 'false'}">${S.hdock ? 'Cerrar' : 'Ver más'}</button><h2>Compás activo</h2><p class="hwh">${LET(si)} · compás ${esc(bn)}: <b>${esc(a.sym)}</b>${isRiff ? ' <small>del riff: ' + esc(a.text) + '</small>' : ''}</p>
    <p class="hfn">${esc(H.degWords(a.sym, key))} <small>${esc(T.roman(c, key))}</small> · ${esc(fnWords(a.sym, T.judge(c, key), key))}</p>
    <p class="hnt"><button type="button" class="sm" data-hplay="${esc(a.sym)}">▶ Oír</button> ${ct.pcs.map((pc, i) => `${esc(T.nm(pc, key))} <small>${esc(ct.labels[i])}</small>`).join(' · ')}</p>
    ${H.chordScales(a.sym, key).map((z) => `<p class="hsc"><b>${esc(z.name)}:</b> ${esc(z.notes.join(' '))}</p>`).join('')}`;
  if (part) {
    // En una parte no se escribe en el chart: se ve qué puede seguir y se oye, sin botón de poner.
    const nx = H.nextChords({ key, active: a.sym, next: a.next, chart: a.chart, sev: S.sev });
    h += `<h3>Puede seguir</h3>${nx.length ? '<ul class="hsug">' + nx.map((r) => `<li><button type="button" class="sm" data-hplay="${esc(a.sym + '|' + r.sym)}" aria-label="Oír ${esc(a.sym)} y luego ${esc(r.sym)}">▶</button><span><b>${esc(r.sym)}</b>${r.rom ? ' <small>' + esc(r.rom) + '</small>' : ''}<i>${esc(H.plainWhy(r.why))}</i></span></li>`).join('') + '</ul>' : '<p>Sin sugerencias para este acorde.</p>'}`;
  } else {
    const row = (r) => `<li><button type="button" class="sm" data-hplay="${esc(a.sym + '|' + r.sym)}" aria-label="Oír ${esc(a.sym)} y luego ${esc(r.sym)}">▶</button><span><b>${esc(r.sym)}</b>${r.rom ? ' <small>' + esc(r.rom) + '</small>' : ''}<i>${esc(H.plainWhy(r.why))}</i></span>${putBtn(secs, r)}</li>`;
    const nx = H.nextChords({ key, active: a.sym, next: a.next, chart: a.chart, sev: S.sev }), bs = H.bassMoves({ key, active: a.sym, next: a.next });
    h += `<h3>Puede seguir</h3>${nx.length ? '<ul class="hsug">' + nx.map(row).join('') + '</ul>' : '<p>Sin sugerencias para este acorde.</p>'}
      <h3>Bajos</h3>${bs.length ? '<ul class="hsug">' + bs.map(row).join('') + '</ul>' : '<p>Este acorde ya tiene su bajo escrito, o no tiene inversiones.</p>'}`;
  }
  box.innerHTML = h;
}
// Botón "Poner" de una sugerencia: apagado, con su razón, cuando no hay dónde ponerla.
function putBtn(secs, r) {
  const p = H.putPlan(secs, S.act.s, S.act.b, r.put, r.sym);
  return `<button type="button" class="sm" data-hput="${esc(r.put + '|' + r.sym)}"${p.why ? ' disabled title="' + esc(p.why) + '"' : ''}>Poner</button>`;
}
// Escribe en el chart el acorde sugerido, por el mismo camino que una edición a mano (deshacer, cola de escritura, "revisar").
function putSuggested(v) {
  if (S.tab !== 'General') return;
  if (S.nums) return toast('Quita la vista de números para editar');
  const i = v.indexOf('|'), p = H.putPlan(hsecs(), S.act.s, S.act.b, v.slice(0, i), v.slice(i + 1)); if (p.why) return;
  writeSec(S.act.s, 'chords.' + p.bar, p.value, 0);
  const el = [...app.querySelectorAll('.ch')].find((z) => z.dataset.s === S.act.s && z.dataset.b === p.bar); if (el) el.value = p.value;
  analyze();
}
// Oír un acorde, o un cambio: el acorde activo y luego el sugerido.
let hearT = 0;
function hearChange(v) {
  const [x, y] = String(v).split('|');
  const one = (sym) => { const ct = chordTones(sym); if (ct && !play('piano', chordMidis('piano', ct))) toast('Este navegador no puede reproducir sonido'); };
  clearTimeout(hearT); one(x); if (y) hearT = setTimeout(() => one(y), 600);
}
// Las casillas de la parte crecen hacia abajo cuando el texto no cabe en una línea.
function fitPn(el) { el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }

function paintPartSide() {
  const prv = $('prv'), orph = $('orph'); if (!prv || !orph) return;
  const items = [];
  S.secs.forEach((x, i) => { const p = getPart(S.tab, x.id); (x.barIds || []).forEach((b, j) => { if (p?.review?.[b]) items.push(`<li><button type="button" data-go="${esc(x.id)}|${esc(b)}">${LET(i)} · compás ${j + 1}: el acorde cambió a ${esc(x.chords?.[b] || '—')}</button><button type="button" class="sm" data-ok="${esc(x.id)}|${esc(b)}">Listo</button></li>`); }); });
  prv.innerHTML = items.length ? items.join('') : '<li class="ok">Nada por revisar.</li>';
  const o = orphans(S.tab);
  orph.innerHTML = o.length ? o.map((z) => `<li><span><b>${esc(z.where)}:</b> ${esc(z.v)}</span><button type="button" class="sm" data-orph="${esc(z.p.id)}|${esc(z.bid)}">Borrar</button></li>`).join('') : '<li class="ok">Nada pendiente.</li>';
}
function analyze() {
  const s = song(); if (!s) return;
  if (!$('rev')) return paintHarmony(); // en la parte de un instrumento no hay revisión, solo la armonía
  const probs = [], num = (m) => +String(m).split('/')[0] || 4;
  S.secs.forEach((x, i) => {
    const L = LET(i); let n = num(x.meter || s.meter);
    if (x.group) { const sum = x.group.split('+').reduce((a, b) => a + (+b || 0), 0); if (sum !== n) probs.push({ s: x.id, m: `${L}: la agrupación ${x.group} suma ${sum}, pero el compás tiene ${n}` }); }
    if (x.meter && !/^\d+\/\d+$/.test(x.meter)) probs.push({ s: x.id, m: `${L}: escribe el compás como 7/8` });
    if (x.meter && num(x.meter) % 2 && num(x.meter) > 3 && !x.group) probs.push({ s: x.id, m: `${L}: en ${x.meter} anota la agrupación (ej. 2+2+3)` });
    (x.barIds || []).forEach((id, j) => {
      const b = x.chords?.[id] ?? '', ts = T.toks(b), cell = app.querySelector(`.ch[data-s="${CSS.escape(x.id)}"][data-b="${CSS.escape(id)}"]`), bar = cell && cell.parentNode;
      let msg = '', end = '', ch = 0, sl = 0;
      ts.forEach((t) => { const k = T.tok(t);
        if (k.k === 'met') n = k.n; else if (k.k === 'end') end = k.n + '.'; else if (k.k === 'sl') sl++; else if (k.k === 'ch') ch++;
        else if (k.k === 'bad' && !msg) msg = `“${t}” no es un acorde válido`;
        if (k.k === 'rep' && j === 0 && !msg) msg = '% repite el compás anterior, pero es el primero de la sección'; });
      if (!msg && sl && ch + sl !== n) msg = `marca ${ch + sl} tiempos y el compás tiene ${n}`;
      if (!msg && !sl && ch > 2) msg = `${ch} acordes: usa / para marcar cuántos tiempos dura cada uno`;
      if (!msg && !sl && ch === 2 && n % 2) msg = `2 acordes en ${n} tiempos: usa / para marcar dónde cambia`;
      if (bar) { bar.classList.toggle('warn', !!msg); bar.title = msg; bar.querySelector('.eb').textContent = end; }
      if (msg) probs.push({ s: x.id, b: id, m: `${L} · compás ${j + 1}: ${msg}` });
    });
  });
  $('rev').innerHTML = probs.length ? probs.map((p) => `<li><button type="button" data-go="${esc(p.s)}|${esc(p.b || '')}">${esc(p.m)}</button></li>`).join('') : '<li class="ok">Todo en orden: compases, tiempos y acordes cuadran.</li>';
  paintHarmony();
}
const anLater = () => { clearTimeout(anT); anT = setTimeout(analyze, 200); };
function paintPresence() {
  const now = Date.now(), me = S.user?.uid;
  app.querySelectorAll('[data-who]').forEach((el) => {
    const who = S.pres.filter((p) => p.id !== me && p.sec === el.dataset.who && now - (p.at || 0) < 90000);
    el.hidden = !who.length; el.textContent = who.map((p) => (p.inst || p.name) + ' está editando' + (p.tab && p.tab !== 'General' ? ' su parte' : '')).join(' · ');
  });
}
function presence(secId) {
  if (!secId || !S.songId) return; const k = secId; if (presT[k] && Date.now() - presT[k] < 15000) return; presT = { [k]: Date.now() };
  S.store.setPresence(S.bandId, S.songId, S.user.uid, { sec: secId, name: S.user.name, inst: myInst(), tab: S.tab }).catch(() => {});
}

// ---------- ayuda visual (guitarra, bajo, teclados) ----------
function tuningFor(kind) { const list = TUNINGS[kind] || []; let i = 0; try { i = +localStorage.getItem('cn-tun-' + kind) || 0; } catch (e) {} return list[i] ? i : 0; }
function songChords() { const seen = []; S.secs.forEach((x) => (x.barIds || []).forEach((b) => T.toks(x.chords?.[b] || '').forEach((t) => { if (T.chord(t) && !seen.includes(t)) seen.push(t); }))); return seen; }
function barChord(secId, barId) {
  const x = secById(secId); if (!x) return '';
  const ids = x.barIds || []; let k = ids.indexOf(barId);
  while (k >= 0) { const ts = T.toks(x.chords?.[ids[k]] || '').filter((t) => T.chord(t)); if (ts.length) return ts[0]; k--; }
  return '';
}
function paintHelper() {
  const box = $('ihelp'); if (!box) return;
  const kind = kindOf(S.tab), H = S.helper, s = song();
  if (!H.open) { box.innerHTML = `<div class="ihh"><h2>Ayuda visual</h2><button type="button" class="sm" id="hopen">Mostrar</button></div>`; return; }
  const tl = TUNINGS[kind], ti = tl ? tuningFor(kind) : 0, tuning = tl ? tl[ti][1] : null;
  if (tuning && H.picks.length !== tuning.length) H.picks = Array(tuning.length).fill(null);
  const chips = songChords().map((c) => `<button type="button" class="hc${c === H.chord ? ' on' : ''}" data-hc="${esc(c)}">${esc(c)}</button>`).join('');
  box.innerHTML = `<div class="ihh"><h2>Ayuda visual · ${esc(S.tab)}</h2><button type="button" class="sm" id="hclose">Ocultar</button></div>
    <div class="hrow"><label>Acorde <input id="hch" value="${esc(H.chord)}" placeholder="Toca un compás o escribe, ej. Am7" autocomplete="off" spellcheck="false"></label>
      ${tl ? `<label>Afinación <select id="htun">${tl.map((t, i) => `<option value="${i}"${i === ti ? ' selected' : ''}>${esc(t[0])} (${esc(t[1].join(' '))})</option>`).join('')}</select></label>` : ''}
      <label class="chk"><input type="checkbox" id="hsc"${H.showScale ? ' checked' : ''}> Escala de ${esc(s?.key || '')}</label>
      <label class="chk"><input type="checkbox" id="hsnd"${H.sound ? ' checked' : ''}> Sonido</label>
      <label>Ver <select id="hlb"><option value="nt"${H.labels === 'nt' ? ' selected' : ''}>Notas</option><option value="iv"${H.labels === 'iv' ? ' selected' : ''}>Intervalos</option></select></label></div>
    ${chips ? `<div class="hchips">${chips}</div>` : ''}
    <div id="hboard"></div>`;
  paintBoard();
}
function paintBoard() {
  const el = $('hboard'); if (!el) return;
  const kind = kindOf(S.tab), H = S.helper, key = song()?.key || 'C', ct = chordTones(H.chord);
  const tl = TUNINGS[kind], tuning = tl ? tl[tuningFor(kind)][1] : null;
  const svg = kind === 'piano' ? pianoSVG({ ct, key, showScale: H.showScale, labels: H.labels, picks: H.keys })
    : fretboardSVG({ tuning, ct, key, showScale: H.showScale, labels: H.labels, picks: H.picks, frets: kind === 'bajo' ? 12 : 15 });
  const info = ct ? `<b>${esc(ct.sym)}:</b> ${ct.pcs.map((pc, i) => esc(T.nm(pc, key)) + ' <small>' + esc(ct.labels[i]) + '</small>').join(' · ')}${ct.bass != null ? ' · bajo en ' + esc(T.nm(ct.bass, key)) : ''}` : (H.chord ? 'No reconozco ese acorde.' : 'Toca un compás para ver su acorde, o escribe uno.');
  const txt = shapeText({ kind, tuning, picks: H.picks, keys: H.keys, key, ct });
  el.innerHTML = `<p class="hinfo">${ct ? '<button type="button" class="sm hplay" id="hplay" title="Oír el acorde">▶ Oír</button> ' : ''}${info}</p><div class="fbw">${svg}</div>
    <div class="hpick"><span>${txt ? 'Tu selección: <b>' + esc(txt) + '</b>' : kind === 'piano' ? 'Toca teclas para armar un acorde.' : 'Toca trastes para armar un acorde (uno por cuerda; sin tocar = cuerda al aire apagada).'}</span>
      ${txt ? '<button type="button" class="sm" id="hpsel">▶ Oír</button><button type="button" class="pri sm" id="hput">Anotar en el compás</button><button type="button" class="sm" id="hclr">Limpiar</button>' : ''}</div>`;
}
// Ayuda auditiva: oír el acorde mostrado o lo que tocaste.
function hearChord() {
  const H = S.helper, kind = kindOf(S.tab), ct = chordTones(H.chord); if (!H.sound || !ct) return;
  const tl = TUNINGS[kind], ms = chordMidis(kind, ct, tl ? tl[tuningFor(kind)][1] : null);
  if (!play(kind, ms, kind === 'piano' ? 0 : kind === 'bajo' ? 0.22 : 0.035)) toast('Este navegador no puede reproducir sonido');
}
function hearPick() {
  const H = S.helper, kind = kindOf(S.tab);
  if (kind === 'piano') return play('piano', [...H.keys].sort((a, b) => a - b).map(keyMidi));
  const sm = stringMidis(kind, TUNINGS[kind][tuningFor(kind)][1]);
  play(kind, H.picks.map((f, s) => (f == null ? null : sm[s] + f)).filter((m) => m != null), kind === 'bajo' ? 0.22 : 0.035);
}
function bindHelper() {
  const box = $('ihelp'); if (!box) return;
  box.addEventListener('click', (e) => {
    const H = S.helper, t = e.target;
    if (t.id === 'hclose') { H.open = false; return paintHelper(); }
    if (t.id === 'hopen') { H.open = true; return paintHelper(); }
    if (t.dataset?.hc) { H.chord = t.dataset.hc; paintHelper(); return hearChord(); }
    if (t.closest && t.closest('#hplay')) { H.sound = true; return hearChord(); }
    if (t.id === 'hpsel') return hearPick();
    if (t.id === 'hclr') { H.picks = H.picks.map(() => null); H.keys = new Set(); return paintBoard(); }
    if (t.id === 'hput') { const kind = kindOf(S.tab), tl = TUNINGS[kind]; const txt = shapeText({ kind, tuning: tl ? tl[tuningFor(kind)][1] : null, picks: H.picks, keys: H.keys, key: song()?.key || 'C', ct: chordTones(H.chord) });
      if (!S.act.s || !S.act.b) return toast('Toca primero el compás donde quieres anotarlo'); insertPartText(txt); return; }
    const hit = t.closest && t.closest('.hit'); if (!hit) return;
    if (hit.dataset.k != null) { const k = +hit.dataset.k; if (H.keys.has(k)) H.keys.delete(k); else { H.keys.add(k); if (H.sound) play('piano', [keyMidi(k)]); } return paintBoard(); }
    const st = +hit.dataset.st, fr = +hit.dataset.fr; H.picks[st] = H.picks[st] === fr ? null : fr;
    if (H.picks[st] != null && H.sound) { const kind = kindOf(S.tab); play(kind, [stringMidis(kind, TUNINGS[kind][tuningFor(kind)][1])[st] + fr]); }
    paintBoard();
  });
  box.addEventListener('input', (e) => { if (e.target.id === 'hch') { S.helper.chord = e.target.value.trim(); app.querySelectorAll('.hc').forEach((b) => b.classList.toggle('on', b.dataset.hc === S.helper.chord)); paintBoard(); } });
  box.addEventListener('change', (e) => { const t = e.target, H = S.helper;
    if (t.id === 'htun') { try { localStorage.setItem('cn-tun-' + kindOf(S.tab), t.value); } catch (er) {} H.picks = []; paintHelper(); }
    if (t.id === 'hsc') { H.showScale = t.checked; paintBoard(); }
    if (t.id === 'hsnd') { H.sound = t.checked; try { localStorage.setItem('cn-snd', t.checked ? '1' : '0'); } catch (er) {} }
    if (t.id === 'hlb') { H.labels = t.value; paintBoard(); } });
}

// ---------- acciones de la canción ----------
function insertPartText(txt) {
  const x = S.secs.find((z) => z.id === S.act.s) || S.secs[0]; if (!x) return;
  const id = (x.barIds || []).includes(S.act.b) ? S.act.b : x.barIds[0]; if (!id) return;
  const v = (getPart(S.tab, x.id)?.bars?.[id] || '').trim(), nv = v ? v + ' ' + txt : txt;
  writePart(x.id, 'bars.' + id, nv, 0);
  const el = app.querySelector(`.pn[data-s="${x.id}"][data-b="${id}"]`); if (el) { el.value = nv; fitPn(el); el.focus(); paintCg(); keyLater(); }
}
const secById = (id) => S.secs.find((x) => x.id === id);
function insertChord(sym) {
  if (S.tab !== 'General') return insertPartText(sym);
  if (S.nums) return toast('Quita la vista de números para editar');
  const x = secById(S.act.s) || S.secs[0]; if (!x) return;
  const id = (x.barIds || []).includes(S.act.b) ? S.act.b : x.barIds[0]; if (!id) return;
  const v = (x.chords?.[id] || '').trim(), nv = !v || v === '%' ? sym : v + ' ' + sym;
  writeSec(x.id, 'chords.' + id, nv, 0);
  const el = app.querySelector(`.ch[data-s="${x.id}"][data-b="${id}"]`); if (el) { el.value = nv; el.focus(); }
  analyze();
}
function insertProg(i) {
  if (S.nums) return toast('Quita la vista de números para editar');
  const s = song(), p = T.parseKey(s.key), g = T.PROGS[p.min ? 'min' : 'maj'][i], syms = T.progSyms(g, s.key);
  const x = secById(S.act.s) || S.secs[S.secs.length - 1]; if (!x) return;
  const ids = x.barIds.slice(), patch = {}, add = [];
  let k = ids.findIndex((id) => !(x.chords?.[id] || '').trim());
  syms.forEach((sym) => {
    if (k >= 0) { patch['chords.' + ids[k]] = sym; setField(x, 'chords.' + ids[k], sym); const nk = ids.findIndex((id, z) => z > k && !(x.chords?.[id] || '').trim()); k = nk; }
    else { const id = newId(); add.push(id); x.barIds.push(id); patch['chords.' + id] = sym; setField(x, 'chords.' + id, sym); }
  });
  if (add.length) patch.barIds = { __union: add };
  S.store.updateSection(S.bandId, S.songId, x.id, patch).catch(failed); touchSong();
  markReview(x.id, Object.keys(patch).filter((k2) => k2.startsWith('chords.')).map((k2) => k2.slice(7)));
  renderSong(false);
}
function transpose(n) {
  const s = song(), p = T.parseKey(s.key), nk = T.KEYS.find((k) => { const q = T.parseKey(k); return q.min === p.min && q.t === (p.t + n + 12) % 12; }) || s.key;
  flushAll();
  S.secs.forEach((x) => { const ch = {}; Object.entries(x.chords || {}).forEach(([id, v]) => (ch[id] = T.toks(v).map((t) => T.trTok(t, n, nk)).join(' '))); x.chords = ch; S.store.updateSection(S.bandId, S.songId, x.id, { chords: ch }).catch(failed); markReview(x.id, x.barIds || []); });
  // Los riffs de todos los instrumentos suben o bajan con la canción. El que no cabe en el brazo se queda y se avisa.
  closeRiffEditor(); stopRiff();
  const stuck = [], moves = [], octs = [];
  S.riffs.slice().forEach((r) => { if (!riffSm(r)) return; const w = followRiff(r, n); // los ritmos de batería no tienen tono
    if (w.stuck) stuck.push(r.name); else moves.push([r.name, w]);
    if (w.oct) octs.push(r.name + (w.oct > 0 ? ' (arriba)' : ' (abajo)')); });
  const notes = moveNotes(moves);
  if (octs.length) notes.unshift('No cabía y se fue una octava aparte, en el mismo tono: ' + octs.join(', '));
  if (stuck.length) notes.push('No se movió ' + stuck.join(', ') + ': el instrumento no tiene esa nota en ninguna octava. Se acomoda solo cuando el tono vuelva a caber');
  clearTimeout(keyT); keyT = 0; // el tono ya lo pone la transposición: no se vuelve a adivinar por haber movido los riffs
  writeSong('key', nk, 0, false); undoStack.length = 0;
  renderSong(false); toast('Transpuesto a ' + nk + (notes.length ? '. ' + notes.join('. ') : ''), notes.length ? 7000 : 2600);
}
function nextOrder(i) { const a = S.secs[i]?.order || 0, b = S.secs[i + 1]?.order; return b == null ? a + 1000 : (a + b) / 2; }
async function secOp(a, id, btn) {
  const i = S.secs.findIndex((x) => x.id === id), x = S.secs[i]; if (!x) return;
  const up = (sid, patch) => S.store.updateSection(S.bandId, S.songId, sid, patch).catch(failed);
  if (a === 'addbar') { const nid = newId(); x.barIds.push(nid); setField(x, 'chords.' + nid, ''); up(x.id, { barIds: { __union: [nid] }, ['chords.' + nid]: '' }); renderSong(false); }
  else if (a === 'rmbar') { if (x.barIds.length < 2) return; const rid = x.barIds.pop(); if (x.chords) delete x.chords[rid]; up(x.id, { barIds: x.barIds.slice(), ['chords.' + rid]: { __del: 1 } }); renderSong(false); }
  else if (a === 'up' && i > 0) { const o = S.secs[i - 1]; const t = x.order; x.order = o.order; o.order = t; up(x.id, { order: x.order }); up(o.id, { order: o.order }); S.secs.sort((p, q) => p.order - q.order); renderSong(false); }
  else if (a === 'down' && i < S.secs.length - 1) { const o = S.secs[i + 1]; const t = x.order; x.order = o.order; o.order = t; up(x.id, { order: x.order }); up(o.id, { order: o.order }); S.secs.sort((p, q) => p.order - q.order); renderSong(false); }
  else if (a === 'sdup') {
    const d = secData(nextOrder(i), x.name, (x.barIds || []).map((b) => x.chords?.[b] ?? ''), { repeat: x.repeat || 1, repFrom: x.repFrom || '', repTo: x.repTo || '', meter: x.meter || '', group: x.group || '', nav: x.nav || '', notes: x.notes || '' });
    try {
      const nid = await S.store.addSection(S.bandId, S.songId, d);
      const ps = S.parts.filter((p) => p.sec === x.id);
      ps.forEach((p) => { const patch = { inst: p.inst, sec: nid, notes: p.notes || '', tab: p.tab || '' };
        (x.barIds || []).forEach((b, k) => { if ((p.bars?.[b] || '').trim()) patch['bars.' + d.barIds[k]] = p.bars[b]; });
        S.store.updatePart(S.bandId, S.songId, partId(p.inst, nid), patch).catch(failed); });
      if (ps.length) toast('Dupliqué la sección con las notas de cada parte');
    } catch (e) { failed(e); }
  }
  else if (a === 'sdel') { if (!btn.dataset.sure) { btn.dataset.sure = 1; btn.textContent = '¿Seguro?'; setTimeout(() => { if (btn.isConnected) { delete btn.dataset.sure; btn.textContent = 'Borrar'; } }, 3000); return; } S.store.deleteSection(S.bandId, S.songId, x.id).catch(failed); }
  keyLater();
}
function bindSong() {
  const s = song(), part = S.tab !== 'General';
  $('undo').onclick = undo; $('tdn').onclick = () => transpose(-1); $('tup').onclick = () => transpose(1);
  $('nums').onclick = () => { S.nums = !S.nums; setNums(S.nums); renderSong(false); toast(S.nums ? 'Vista de números' : 'Vista de acordes'); };
  app.querySelectorAll('[data-pv]').forEach((b) => (b.onclick = () => setPview(b.dataset.pv)));
  app.querySelectorAll('[data-tab]').forEach((b) => (b.onclick = () => { closeRiffEditor(); stopRiff(); flushAll(); S.tab = b.dataset.tab; S.pview = 'hoja'; S.act = { s: null, b: null }; renderSong(false); }));
  const chart = () => (part ? legacyPart(S.tab) : legacy());
  $('copy').onclick = () => { const txt = toText(chart()); const show = () => { $('ovh').textContent = 'Copia el texto del chart'; $('ovt').value = txt; $('ovt').readOnly = true; $('ovgo').hidden = true; $('ov').hidden = false; $('ovt').select(); }; try { navigator.clipboard.writeText(txt).then(() => toast('Texto copiado'), show); } catch (e) { show(); } };
  $('pdf').onclick = () => { if (!window.jspdf) return toast('No cargó el generador de PDF; revisa tu conexión'); try { const c = chart(), blob = makePdf(c); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (c.title || 'chart').replace(/[\\/:*?"<>|]+/g, '').trim() + '.pdf'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); } catch (e) { console.warn(e); toast('No se pudo armar el PDF'); } };
  $('dels').onclick = (e) => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '¿Borrar para toda la banda?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Borrar canción'; } }, 3500); return; } const id = S.songId; location.hash = 'canciones'; S.store.deleteSong(S.bandId, id).then(() => toast('Canción borrada')).catch(failed); };
  const map = { t: 'title', ver: 'version', tempo: 'tempo', meter: 'meter', feel: 'feel' };
  const sheet = $('sheet');
  sheet.addEventListener('input', (e) => {
    const t = e.target, se = t.closest('.sec');
    if (t.classList.contains('pn')) { fitPn(t); writePart(t.dataset.s, 'bars.' + t.dataset.b, t.value); paintCg(); keyLater(); return; }
    if (t.dataset.pf && se) { writePart(se.dataset.s, t.dataset.pf, t.value); if (t.tagName === 'TEXTAREA') t.rows = Math.max(2, Math.min(8, t.value.split('\n').length + 1)); return; }
    if (t.classList.contains('ch')) { if (S.nums) return; writeSec(t.dataset.s, 'chords.' + t.dataset.b, t.value); anLater(); return; }
    if (se && t.dataset.f) { if (t.dataset.f === 'repeat') { const x = secById(se.dataset.s); x.repeat = +t.value; S.store.updateSection(S.bandId, S.songId, x.id, { repeat: x.repeat }).catch(failed); renderSong(false); return; }
      writeSec(se.dataset.s, t.dataset.f, t.value); if (t.dataset.f === 'name') forma(); if (t.dataset.f === 'meter' || t.dataset.f === 'group') anLater(); return; }
    if (t.id === 'key') {
      // Un solo paso de deshacer regresa las dos cosas: el tono y si era automático.
      const s0 = song(), was = !!s0.keyAuto, auto = t.value === 'auto', nk = auto ? H.guessSongKey(hsecs(), s0.key) || s0.key : t.value;
      pushUndo({ t: 'song', field: 'key', before: s0.key, auto: was });
      if (auto !== was) writeSong('keyAuto', auto, 0, false);
      if (nk !== s0.key) writeSong('key', nk, 0, false);
      paintKey(); renderSide(); if (S.nums) renderSong(false); else analyze(); return; }
    if (map[t.id]) { writeSong(map[t.id], t.value); if (t.id === 'meter') anLater(); }
  });
  sheet.addEventListener('change', (e) => { const t = e.target; if (!t.dataset.rf) return; const se = t.closest('.sec'), x = secById(se.dataset.s); if (!x) return;
    const n = (x.barIds || []).length; let a = +se.querySelector('[data-rf=repFrom]').value || 1, b = +se.querySelector('[data-rf=repTo]').value || n;
    a = Math.max(1, Math.min(a, n)); b = Math.max(a, Math.min(b, n));
    const patch = { repFrom: a === 1 ? '' : a, repTo: b === n ? '' : b }; Object.assign(x, patch);
    S.store.updateSection(S.bandId, S.songId, x.id, patch).catch(failed); touchSong(); renderSong(false); });
  bindHelper();
  sheet.addEventListener('focusin', (e) => { const t = e.target, se = t.closest('.sec'); if (t.classList.contains('pn') && $('ihelp')) { const c = barChord(t.dataset.s, t.dataset.b); if (c && c !== S.helper.chord) { S.helper.chord = c; paintHelper(); } } if (t.dataset.b) S.act = { s: t.dataset.s, b: t.dataset.b }; else if (se) S.act = { s: se.dataset.s, b: S.act.s === se.dataset.s ? S.act.b : null }; paintHarmony(); if (se) presence(se.dataset.s); });
  sheet.addEventListener('focusout', (e) => { const t = e.target;
    if (t.classList.contains('pn') || t.dataset.pf) { const se = t.closest('.sec'); flushParts((q) => q.secId === se?.dataset.s); return; }
    for (const [k, p] of pending) { if ((t.dataset.b && k.endsWith('chords.' + t.dataset.b)) || (t.dataset.f && k.endsWith('|' + t.dataset.f)) || (map[t.id] && k === 'song|' + map[t.id])) { clearTimeout(p.timer); pending.delete(k); const [id, f] = k.split('|'); (id === 'song' ? S.store.updateSong(S.bandId, S.songId, { [f]: p.value }) : S.store.updateSection(S.bandId, S.songId, id, { [f]: p.value })).catch(failed); if (id !== 'song' && f.startsWith('chords.')) markReview(id, [f.slice(7)]); } } });
  sheet.addEventListener('keydown', (e) => { const t = e.target; if (!(t.classList.contains('ch') || t.classList.contains('pn')) || e.key !== 'Enter') return; e.preventDefault(); const all = [...app.querySelectorAll('.ch,.pn')], k = all.indexOf(t); if (all[k + 1]) all[k + 1].focus(); });
  const okBar = (v) => { const [sid, bid] = v.split('|'); writePart(sid, 'review.' + bid, { __del: 1 }, 0, false); const el = app.querySelector(`.pn[data-s="${sid}"][data-b="${bid}"]`); if (el) el.parentNode.classList.remove('rv'); paintPartSide(); };
  sheet.addEventListener('click', riffClick); sheet.addEventListener('keydown', riffKey);
  sheet.addEventListener('focusout', (e) => { if (e.target.id === 'key') paintKey(); }); // por si el tono cambió solo mientras el selector estaba abierto
  sheet.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a;
    if (b.dataset.ok) return okBar(b.dataset.ok);
    if (a === 'addsec') { const o = (S.secs[S.secs.length - 1]?.order || 0) + 1000; S.store.addSection(S.bandId, S.songId, secData(o, 'Sección', 4)).catch(failed); return; }
    const se = b.closest('.sec'); if (se && a) { S.act.s = se.dataset.s; secOp(a, se.dataset.s, b); } });
  $('side').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.hb) { const v = b.dataset.hb, i = v.lastIndexOf('|'); S.act = { s: v.slice(0, i), b: v.slice(i + 1) }; return paintHarmony(); } // el id de compás no lleva |; el de sección podría // elegir el compás sin enfocar ni mover la página
    if (b.dataset.hdock) { S.hdock = !S.hdock; return paintHarmony(); }
    if (b.dataset.hplay) return hearChange(b.dataset.hplay);
    if (b.dataset.hput) return putSuggested(b.dataset.hput);
    if (b.dataset.ins) return insertChord(b.dataset.ins);
    if (b.dataset.pchip) return insertPartText(b.dataset.pchip);
    if (b.dataset.ok) return okBar(b.dataset.ok);
    if (b.dataset.orph) { const [pid, bid] = b.dataset.orph.split('|'); const p = S.parts.find((z) => z.id === pid); if (!p) return;
      const patch = { inst: p.inst, sec: p.sec }; if (bid) { patch['bars.' + bid] = { __del: 1 }; patch['review.' + bid] = { __del: 1 }; if (p.bars) delete p.bars[bid]; } else { patch.notes = ''; patch.tab = ''; p.notes = ''; p.tab = ''; }
      S.store.updatePart(S.bandId, S.songId, pid, patch).catch(failed); paintPartSide(); return; }
    if (b.dataset.prog) return insertProg(+b.dataset.prog);
    if (b.dataset.drum) { const x = secById(S.act.s) || S.secs[0]; if (!x) return; const nv = (x.notes ? x.notes.trim().replace(/[.,]$/, '') + '. ' : '') + b.dataset.drum; writeSec(x.id, 'notes', nv, 0); const el = app.querySelector(`.sec[data-s="${x.id}"] [data-f=notes]`); if (el) { el.value = nv; el.focus(); } return; }
    if (b.dataset.go) { if (part && S.pview !== 'hoja') setPview('hoja'); const [sid, bid] = b.dataset.go.split('|'); const el = bid ? app.querySelector(`.${part ? 'pn' : 'ch'}[data-s="${sid}"][data-b="${bid}"]`) : app.querySelector(`.sec[data-s="${sid}"] .nm`); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); } } });
  $('side').addEventListener('change', (e) => { if (e.target.id === 'sev') { S.sev = e.target.checked; renderSide(); analyze(); } });
}

// ---------- arranque ----------
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey && S.view === 'song') { e.preventDefault(); undo(); } if (e.key === 'Escape') $('ov').hidden = true; });
$('ovx').onclick = () => ($('ov').hidden = true);
window.addEventListener('hashchange', route);
window.addEventListener('pagehide', flushAll);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushAll(); });
setInterval(paintPresence, 30000);

(async function start() {
  const q = new URLSearchParams(location.search); S.joinCode = q.get('unirse');
  // ?prueba abre la app en modo de prueba (sin cuenta, guarda solo en ese navegador) para revisar cambios.
  try { S.store = await makeStore(q.has('prueba') ? null : CONFIG); } catch (e) { app.innerHTML = '<div class="login"><div class="logo">Charts <b>Null</b></div><p>No se pudo conectar. Revisa tu internet y vuelve a abrir la app.</p></div>'; return; }
  if (S.store.mode === 'local') document.body.classList.add('local');
  S.store.onUser((u) => {
    S.user = u; U.bands && U.bands(); U.bands = null;
    if (!u) { closeSong(); U.songs && U.songs(); U.songs = null; S.bands = []; S.bandId = null; return renderLogin(); }
    let first = true;
    U.bands = S.store.watchBands(u.uid, (list) => {
      S.bands = list;
      if (S.bandId && !list.some((b) => b.id === S.bandId)) { S.bandId = null; U.songs && U.songs(); U.songs = null; }
      if (list.length && (!S.bandId || !U.songs)) setBand(S.bandId && list.some((b) => b.id === S.bandId) ? S.bandId : pickBand());
      if (first || S.view === 'noband' || S.view === 'band' || S.view === 'load') { first = false; route(); }
    }, (e) => { console.warn(e); toast('No se pudo leer tu banda'); });
  });
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    // Cuando llega una versión nueva de la app, recarga una vez para usarla.
    const had = !!navigator.serviceWorker.controller; let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!had || reloaded) return; reloaded = true; flushAll(); location.reload(); });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
  }
})();
