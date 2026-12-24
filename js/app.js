// Charts Null · etapa 1: banda, invitaciones y chart general compartido en vivo.
import * as T from './theory.js';
import { toText, makePdf, parseText, setNums, count } from './export.js';
import { makeStore, newId, DEFAULT_INSTRUMENTS } from './store.js';
import { CONFIG } from './firebase-config.js';

const $ = (i) => document.getElementById(i);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('app');
const LET = (i) => String.fromCharCode(65 + (i % 26));

const S = {
  store: null, user: null, bands: [], bandId: null, songs: [], songId: null, secs: [], pres: [],
  view: 'load', nums: false, sev: false, act: { s: null, b: null }, joinCode: null, joinInv: null,
};
const U = { bands: null, songs: null, secs: null, pres: null };
const pending = new Map();
const undoStack = [];
let anT, presT = {}, touchT = 0, renderedSig = '';

const band = () => S.bands.find((b) => b.id === S.bandId) || null;
const song = () => S.songs.find((s) => s.id === S.songId) || null;
const myInst = () => (band()?.members?.[S.user?.uid]?.instrument) || '';
const toast = (t) => { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (el.hidden = true), 2600); };

// ---------- plantillas ----------
function secData(order, name, bars, o = {}) {
  const barIds = [], chords = {};
  (Array.isArray(bars) ? bars : Array(bars).fill('')).forEach((c) => { const id = newId(); barIds.push(id); chords[id] = c; });
  return { order, name, repeat: 1, meter: '', group: '', nav: '', notes: '', barIds, chords, ...o };
}
function newSongData(c) {
  const songDoc = { title: c.title, version: c.version || 'v1', tempo: c.tempo || '120', meter: c.meter || '4/4', key: c.key || 'C', feel: c.feel || '', updatedBy: S.user.name, updatedAt: Date.now(), createdAt: Date.now() };
  const secs = c.sections.map((s, i) => secData((i + 1) * 1000, s.name, s.bars, { repeat: s.repeat || 1, meter: s.meter || '', group: s.group || '', nav: s.nav || '', notes: s.notes || '' }));
  return [songDoc, secs];
}
const TPL = () => ({ title: 'Canción nueva', tempo: '120', meter: '4/4', key: 'C', feel: 'Rock recto', sections: [
  { name: 'Intro', bars: Array(4).fill('') }, { name: 'Verso 1', bars: Array(8).fill('') }, { name: 'Coro', bars: Array(8).fill('') },
  { name: 'Puente', bars: Array(4).fill('') }, { name: 'Final', bars: Array(4).fill('') }] });
const legacy = () => {
  const s = song();
  return { title: s.title, version: s.version, tempo: s.tempo, meter: s.meter, key: s.key, feel: s.feel,
    sections: S.secs.map((x) => ({ name: x.name, repeat: x.repeat || 1, meter: x.meter || '', group: x.group || '', nav: x.nav || '', notes: x.notes || '', bars: (x.barIds || []).map((id) => x.chords?.[id] ?? '') })) };
};

// ---------- escritura con retraso ----------
function writeSec(secId, field, value, delay = 450, record = true) {
  const sec = S.secs.find((x) => x.id === secId); if (!sec) return;
  if (record) pushUndo({ t: 'sec', secId, field, before: getField(sec, field) });
  setField(sec, field, value);
  const k = secId + '|' + field, p = pending.get(k);
  if (p) clearTimeout(p.timer);
  const run = () => { pending.delete(k); S.store.updateSection(S.bandId, S.songId, secId, { [field]: value }).catch(failed); touchSong(); };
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
function flushAll() { for (const [k, p] of pending) { clearTimeout(p.timer); pending.delete(k); const [id, f] = k.split('|'); if (id === 'song') S.store.updateSong(S.bandId, S.songId, { [f]: p.value }).catch(failed); else S.store.updateSection(S.bandId, S.songId, id, { [f]: p.value }).catch(failed); } }
function touchSong() { if (Date.now() - touchT < 20000) return; touchT = Date.now(); S.store.updateSong(S.bandId, S.songId, { updatedBy: S.user.name, updatedAt: Date.now() }).catch(() => {}); }
function failed(e) { console.warn(e); toast('No se pudo guardar: revisa tu conexión o permisos'); }
const getField = (o, f) => f.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function setField(o, f, v) { const ks = f.split('.'); let t = o; ks.slice(0, -1).forEach((k) => { if (!t[k] || typeof t[k] !== 'object') t[k] = {}; t = t[k]; }); t[ks[ks.length - 1]] = v; }
function pushUndo(e) { const last = undoStack[undoStack.length - 1]; if (last && last.t === e.t && last.secId === e.secId && last.field === e.field && Date.now() - last.at < 1200) { last.at = Date.now(); return; } e.at = Date.now(); undoStack.push(e); if (undoStack.length > 100) undoStack.shift(); }
function undo() {
  const e = undoStack.pop(); if (!e) return toast('Nada que deshacer');
  if (e.t === 'sec') writeSec(e.secId, e.field, e.before ?? '', 0, false); else writeSong(e.field, e.before ?? '', 0, false);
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
    for (const [id, f] of [['t', 'title'], ['ver', 'version'], ['tempo', 'tempo'], ['meter', 'meter'], ['feel', 'feel'], ['key', 'key']]) {
      const el = $(id); if (el && document.activeElement !== el && !pending.has('song|' + f) && el.value !== String(s[f] ?? '')) { el.value = s[f] ?? ''; if (f === 'key') { renderSide(); analyze(); } }
    }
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
    catch (e) { failed(e); $('jn').disabled = false; } };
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
  $('ns').onclick = async () => { $('ns').disabled = true; const [sd, secs] = newSongData(TPL()); try { const id = await S.store.createSong(S.bandId, sd, secs); location.hash = 'c/' + id; } catch (e) { failed(e); $('ns').disabled = false; } };
  $('imp').onclick = () => openImport();
}
function openImport() {
  $('ovh').textContent = 'Pega el texto del chart'; $('ovt').value = ''; $('ovt').readOnly = false; $('ovgo').hidden = false; $('ov').hidden = false; $('ovt').focus();
  $('ovgo').onclick = async () => { const c = parseText($('ovt').value); if (!c.sections.length) return toast('No encontré secciones en ese texto');
    const [sd, secs] = newSongData(c); $('ov').hidden = true; try { const id = await S.store.createSong(S.bandId, sd, secs); location.hash = 'c/' + id; } catch (e) { failed(e); } };
}

function renderBand() {
  S.view = 'band'; const b = band(); if (!b) return;
  const me = S.user.uid, admin = b.members?.[me]?.role === 'admin';
  const mem = Object.entries(b.members || {}).filter(([id]) => (b.memberIds || []).includes(id));
  const inv = S.invite && S.invite.bandId === b.id ? S.invite.url : '';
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
  $('invb').onclick = async () => { if (inv) return copy(inv, 'Link copiado'); try { const code = await S.store.createInvite(b, me); const url = location.origin + location.pathname + '?unirse=' + code; S.invite = { bandId: b.id, url }; if ($('invl')) { $('invl').value = url; $('invb').textContent = 'Copiar'; $('invb').onclick = () => copy(url, 'Link copiado'); } copy(url, 'Link creado y copiado'); } catch (e) { failed(e); } };
  $('addi').onclick = () => { const v = $('newi').value.trim(); if (!v) return; if ((b.instruments || []).includes(v)) return toast('Ya está'); S.store.updateBand(b.id, { instruments: (b.instruments || []).concat(v) }).catch(failed); };
  app.querySelectorAll('[data-rmi]').forEach((x) => (x.onclick = () => S.store.updateBand(b.id, { instruments: (b.instruments || []).filter((i) => i !== x.dataset.rmi) }).catch(failed)));
  app.querySelectorAll('[data-kick]').forEach((x) => (x.onclick = () => { if (!x.dataset.sure) { x.dataset.sure = 1; x.textContent = '¿Seguro?'; return; } const id = x.dataset.kick; S.store.updateBand(b.id, { memberIds: (b.memberIds || []).filter((m) => m !== id), ['members.' + id]: { __del: 1 } }).catch(failed); }));
  $('out').onclick = () => S.store.signOut();
}
function copy(t, msg) { try { navigator.clipboard.writeText(t).then(() => toast(msg), () => toast('Cópialo a mano')); } catch (e) { toast('Cópialo a mano'); } }

// ---------- canción ----------
function openSong(id) {
  if (S.songId !== id) {
    closeSong(); S.songId = id; S.secs = []; renderedSig = ''; undoStack.length = 0;
    U.secs = S.store.watchSections(S.bandId, id, onSecs, () => toast('No se pudo abrir la canción'));
    U.pres = S.store.watchPresence(S.bandId, id, (p) => { S.pres = p; paintPresence(); });
  }
  S.view = 'song';
  if (!song()) {
    shell('<a class="back" href="#canciones">← Canciones</a>', '<section class="card"><h2>Abriendo…</h2></section>', false);
    const want = id; setTimeout(() => { if (S.view === 'song' && S.songId === want && !song() && $('secs') == null) shell('<a class="back" href="#canciones">← Canciones</a>', '<section class="card"><h2>No encontré esta canción</h2><p>Puede que la hayan borrado o que no haya conexión. Regresa a Canciones o recarga la página.</p></section>', false); }, 10000);
    return;
  }
  renderSong(false);
}
function closeSong() { if (!S.songId) return; flushAll(); U.secs && U.secs(); U.pres && U.pres(); U.secs = U.pres = null; S.songId = null; S.secs = []; S.pres = []; }
const sigOf = (secs) => secs.map((s) => [s.id, s.order, (s.barIds || []).join(','), s.repeat].join(':')).join('|');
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
  app.querySelectorAll('.sec').forEach((se) => { const s = S.secs.find((x) => x.id === se.dataset.s); if (!s) return; se.querySelectorAll('[data-f]').forEach((el) => { if (el === fe || el.tagName === 'SELECT') return; const v = s[el.dataset.f] ?? ''; if (el.value !== v) el.value = v; }); });
  forma(); analyze();
}
function renderSong(keepFocus) {
  const s = song(); if (!s) return;
  const fe = keepFocus && document.activeElement, fk = fe && (fe.dataset?.b ? `.ch[data-s="${fe.dataset.s}"][data-b="${fe.dataset.b}"]` : fe.id ? '#' + fe.id : null), pos = fe && fe.selectionStart;
  const b = band(), insts = b?.instruments || [];
  shell(`<a class="back" href="#canciones">← Canciones</a>`, `
    <div class="tools">
      <button type="button" id="undo">Deshacer</button><button type="button" id="tdn" title="Bajar medio tono">Tono −½</button><button type="button" id="tup" title="Subir medio tono">Tono +½</button>
      <button type="button" id="nums" aria-pressed="${S.nums}">Números</button><button type="button" id="copy">Copiar texto</button><button type="button" id="pdf" class="pri">PDF</button>
      <span class="sp"></span><button type="button" id="dels" class="ghost">Borrar canción</button>
    </div>
    <div class="tabs" role="tablist"><span class="on" role="tab" aria-selected="true">General</span>${insts.map((i) => `<span role="tab" aria-disabled="true" title="Las partes por instrumento llegan en la etapa 2">${esc(i)}</span>`).join('')}</div>
    <div class="wrap"><section class="sheet" id="sheet">${sheetHTML(s)}</section><aside class="side" id="side"></aside></div>
    <p class="note">Cada compás es una casilla: escribe acordes separados por espacio. <b>%</b> repite el compás, <b>/</b> es un tiempo, <b>N.C.</b> sin acorde, <b>^</b> calderón, <b>[1.</b> y <b>[2.</b> marcan primer y segundo final, <b>(7/8)</b> cambia el compás.</p>`, false);
  renderedSig = sigOf(S.secs);
  bindSong(); renderSide(); forma(); analyze(); paintPresence();
  if (fk) { const el = app.querySelector(fk); if (el) { el.focus(); try { if (pos != null) el.setSelectionRange(pos, pos); } catch (e) {} } }
}
function sheetHTML(s) {
  const keyOpts = T.KEYS.map((k) => `<option value="${k}"${k === s.key ? ' selected' : ''}>${k} · ${esc(T.keyLabel(k))}</option>`).join('');
  return `<div class="hd"><input id="t" value="${esc(s.title)}" aria-label="Título" placeholder="Título"><input id="ver" value="${esc(s.version)}" aria-label="Versión" placeholder="v1">
    <div class="meta"><label>Tempo ♩ = <input id="tempo" inputmode="numeric" value="${esc(s.tempo)}"></label><label>Compás <input id="meter" value="${esc(s.meter)}"></label>
    <label>Tono <select id="key">${keyOpts}</select></label><label>Feel <input id="feel" value="${esc(s.feel)}"></label></div></div>
    <div id="forma"></div><div id="secs">${S.secs.map((x, i) => secHTML(s, x, i, i === S.secs.length - 1)).join('')}</div>
    <button class="add" type="button" data-a="addsec">+ Agregar sección</button>`;
}
function secHTML(s, x, i, isLast) {
  const L = LET(i), ids = x.barIds || [], rep = +x.repeat || 1;
  let rows = '';
  for (let r = 0; r * 4 < Math.max(ids.length, 1); r++) {
    const seg = ids.slice(r * 4, r * 4 + 4), lastRow = (r + 1) * 4 >= ids.length;
    rows += '<div class="row">' + seg.map((id, j) => {
      const k = r * 4 + j, cl = ['bar'];
      if (k === 0 && rep > 1) cl.push('rs');
      if (k === ids.length - 1) cl.push(rep > 1 ? 're' : isLast ? 'fin' : 'dbl'); else if (j === seg.length - 1) cl.push('rr');
      const raw = x.chords?.[id] ?? '', v = S.nums ? T.toks(raw).map((t) => T.showTok(t, s.key)).join(' ') : raw;
      return `<div class="${cl.join(' ')}"><span class="eb"></span><input class="ch${S.nums ? ' ro' : ''}" data-s="${esc(x.id)}" data-b="${esc(id)}" value="${esc(v)}"${S.nums ? ' readonly' : ''} placeholder="·" aria-label="Sección ${L}, compás ${k + 1}" autocomplete="off" autocapitalize="off" spellcheck="false"></div>`;
    }).join('') + (lastRow && rep > 1 ? `<span class="x">x${rep}</span>` : '<span></span>') + '</div>';
  }
  const cnt = rep > 1 ? `(${ids.length} x${rep})` : `(${ids.length})`;
  return `<div class="sec" data-s="${esc(x.id)}"><div class="sh"><span class="let">${L}</span>
    <input class="nm" data-f="name" value="${esc(x.name)}" aria-label="Nombre de la sección ${L}"><span class="cnt">${cnt}</span>
    <label>Repetir <select data-f="repeat">${[1, 2, 3, 4, 6, 8].map((n) => `<option value="${n}"${rep === n ? ' selected' : ''}>x${n}</option>`).join('')}</select></label>
    <input class="sm" data-f="meter" value="${esc(x.meter)}" placeholder="Compás" aria-label="Compás de la sección" title="Vacío = el compás de la canción">
    <input class="sm" data-f="group" value="${esc(x.group)}" placeholder="2+2+3" aria-label="Agrupación de tiempos">
    <span class="who" data-who="${esc(x.id)}" hidden></span>
    <span class="ops"><button type="button" data-a="up" aria-label="Subir sección">↑</button><button type="button" data-a="down" aria-label="Bajar sección">↓</button><button type="button" data-a="sdup">Duplicar</button><button type="button" data-a="sdel">Borrar</button></span></div>
    <div class="rows">${rows}</div>
    <div class="sf"><button type="button" data-a="addbar">+ Compás</button><button type="button" data-a="rmbar">− Compás</button><span></span>
      <input data-f="notes" value="${esc(x.notes)}" placeholder="Notas para toda la banda: hits, cortes, dinámica" aria-label="Notas de la sección">
      <input data-f="nav" value="${esc(x.nav)}" placeholder="Indicación: D.S. al Coda, CUE, calderón…" aria-label="Indicación de navegación"></div></div>`;
}
function forma() { const el = $('forma'); if (el) el.textContent = 'Forma: ' + S.secs.map((x) => x.name || '—').join(' – '); }

function renderSide() {
  const side = $('side'), s = song(); if (!side || !s) return;
  const k = s.key || 'C', p = T.parseKey(k), sc = (p.min ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]).map((i) => T.nm(p.t + i, k));
  const pal = T.palette(k, S.sev), progs = T.PROGS[p.min ? 'min' : 'maj'];
  side.innerHTML = `<div class="box"><h2>Tono: ${esc(k)} (${esc(T.keyLabel(k))})</h2><div class="scale">${esc(sc.join('  '))}</div>
      <p>${p.min ? `Escala menor natural. El V mayor (${esc(T.nm(p.t + 7, k))}7) sale de la menor armónica.` : 'Escala mayor.'}</p>
      <div class="fn">Acordes del tono · toca uno para ponerlo en el compás activo</div>
      <div class="chips pal">${pal.map((x) => `<button type="button" data-ins="${esc(x.sym)}"><b>${esc(x.sym)}</b><small>${esc(x.rom)} · ${esc(T.FN[x.f])}</small></button>`).join('')}</div>
      <label class="chk"><input type="checkbox" id="sev"${S.sev ? ' checked' : ''}> Con séptimas</label></div>
    <div class="box"><h2>Progresiones</h2><p>Se agregan a la sección activa, llenando primero los compases vacíos.</p>
      <div class="prog">${progs.map((g, i) => `<button type="button" data-prog="${i}">${esc(g[0])}<small>${esc(g[1] ? g[1] + ' · ' : '')}${esc(T.progSyms(g, k).join(' '))}</small></button>`).join('')}</div></div>
    <div class="box"><h2>Indicaciones</h2><p>Se agregan a las notas de la sección activa.</p>
      <div class="chips dr">${T.DRUMS.map((d) => `<button type="button" data-drum="${esc(d)}">${esc(d.trim())}</button>`).join('')}</div></div>
    <div class="box"><h2>Revisión</h2><ul id="rev"></ul></div>
    <div class="box"><h2>Armonía del chart</h2><div class="scroll"><table><thead><tr><th>Acorde</th><th>Grado</th><th>Función</th></tr></thead><tbody id="ana"></tbody></table></div></div>`;
}
function analyze() {
  const s = song(); if (!s || !$('rev')) return;
  const probs = [], seen = new Map(), num = (m) => +String(m).split('/')[0] || 4;
  S.secs.forEach((x, i) => {
    const L = LET(i); let n = num(x.meter || s.meter);
    if (x.group) { const sum = x.group.split('+').reduce((a, b) => a + (+b || 0), 0); if (sum !== n) probs.push({ s: x.id, m: `${L}: la agrupación ${x.group} suma ${sum}, pero el compás tiene ${n}` }); }
    if (x.meter && !/^\d+\/\d+$/.test(x.meter)) probs.push({ s: x.id, m: `${L}: escribe el compás como 7/8` });
    if (x.meter && num(x.meter) % 2 && num(x.meter) > 3 && !x.group) probs.push({ s: x.id, m: `${L}: en ${x.meter} anota la agrupación (ej. 2+2+3)` });
    (x.barIds || []).forEach((id, j) => {
      const b = x.chords?.[id] ?? '', ts = T.toks(b), cell = app.querySelector(`.ch[data-s="${x.id}"][data-b="${id}"]`), bar = cell && cell.parentNode;
      let msg = '', end = '', ch = 0, sl = 0;
      ts.forEach((t) => { const k = T.tok(t);
        if (k.k === 'met') n = k.n; else if (k.k === 'end') end = k.n + '.'; else if (k.k === 'sl') sl++; else if (k.k === 'ch') { ch++; if (!seen.has(t)) seen.set(t, k.c); }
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
  $('ana').innerHTML = seen.size ? [...seen].map(([t, c]) => `<tr><td class="c">${esc(t)}</td><td>${esc(T.roman(c, s.key))}</td><td>${esc(T.judge(c, s.key))}</td></tr>`).join('') : '<tr><td colspan="3">Aún no hay acordes.</td></tr>';
}
const anLater = () => { clearTimeout(anT); anT = setTimeout(analyze, 200); };
function paintPresence() {
  const now = Date.now(), me = S.user?.uid;
  app.querySelectorAll('[data-who]').forEach((el) => {
    const who = S.pres.filter((p) => p.id !== me && p.sec === el.dataset.who && now - (p.at || 0) < 90000);
    el.hidden = !who.length; el.textContent = who.map((p) => (p.inst || p.name) + ' está editando').join(' · ');
  });
}
function presence(secId) {
  if (!secId || !S.songId) return; const k = secId; if (presT[k] && Date.now() - presT[k] < 15000) return; presT = { [k]: Date.now() };
  S.store.setPresence(S.bandId, S.songId, S.user.uid, { sec: secId, name: S.user.name, inst: myInst() }).catch(() => {});
}

// ---------- acciones de la canción ----------
const secById = (id) => S.secs.find((x) => x.id === id);
function insertChord(sym) {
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
  renderSong(false);
}
function transpose(n) {
  const s = song(), p = T.parseKey(s.key), nk = T.KEYS.find((k) => { const q = T.parseKey(k); return q.min === p.min && q.t === (p.t + n + 12) % 12; }) || s.key;
  flushAll();
  S.secs.forEach((x) => { const ch = {}; Object.entries(x.chords || {}).forEach(([id, v]) => (ch[id] = T.toks(v).map((t) => T.trTok(t, n, nk)).join(' '))); x.chords = ch; S.store.updateSection(S.bandId, S.songId, x.id, { chords: ch }).catch(failed); });
  writeSong('key', nk, 0, false); undoStack.length = 0;
  renderSong(false); toast('Transpuesto a ' + nk);
}
function nextOrder(i) { const a = S.secs[i]?.order || 0, b = S.secs[i + 1]?.order; return b == null ? a + 1000 : (a + b) / 2; }
async function secOp(a, id, btn) {
  const i = S.secs.findIndex((x) => x.id === id), x = S.secs[i]; if (!x) return;
  const up = (sid, patch) => S.store.updateSection(S.bandId, S.songId, sid, patch).catch(failed);
  if (a === 'addbar') { const nid = newId(); x.barIds.push(nid); setField(x, 'chords.' + nid, ''); up(x.id, { barIds: { __union: [nid] }, ['chords.' + nid]: '' }); renderSong(false); }
  else if (a === 'rmbar') { if (x.barIds.length < 2) return; const rid = x.barIds.pop(); if (x.chords) delete x.chords[rid]; up(x.id, { barIds: x.barIds.slice(), ['chords.' + rid]: { __del: 1 } }); renderSong(false); }
  else if (a === 'up' && i > 0) { const o = S.secs[i - 1]; const t = x.order; x.order = o.order; o.order = t; up(x.id, { order: x.order }); up(o.id, { order: o.order }); S.secs.sort((p, q) => p.order - q.order); renderSong(false); }
  else if (a === 'down' && i < S.secs.length - 1) { const o = S.secs[i + 1]; const t = x.order; x.order = o.order; o.order = t; up(x.id, { order: x.order }); up(o.id, { order: o.order }); S.secs.sort((p, q) => p.order - q.order); renderSong(false); }
  else if (a === 'sdup') { const d = secData(nextOrder(i), x.name, (x.barIds || []).map((b) => x.chords?.[b] ?? ''), { repeat: x.repeat || 1, meter: x.meter || '', group: x.group || '', nav: x.nav || '', notes: x.notes || '' }); S.store.addSection(S.bandId, S.songId, d).catch(failed); }
  else if (a === 'sdel') { if (!btn.dataset.sure) { btn.dataset.sure = 1; btn.textContent = '¿Seguro?'; setTimeout(() => { if (btn.isConnected) { delete btn.dataset.sure; btn.textContent = 'Borrar'; } }, 3000); return; } S.store.deleteSection(S.bandId, S.songId, x.id).catch(failed); }
}
function bindSong() {
  const s = song();
  $('undo').onclick = undo; $('tdn').onclick = () => transpose(-1); $('tup').onclick = () => transpose(1);
  $('nums').onclick = () => { S.nums = !S.nums; setNums(S.nums); renderSong(false); toast(S.nums ? 'Vista de números: solo lectura' : 'Vista de acordes'); };
  $('copy').onclick = () => { const txt = toText(legacy()); const show = () => { $('ovh').textContent = 'Copia el texto del chart'; $('ovt').value = txt; $('ovt').readOnly = true; $('ovgo').hidden = true; $('ov').hidden = false; $('ovt').select(); }; try { navigator.clipboard.writeText(txt).then(() => toast('Texto copiado'), show); } catch (e) { show(); } };
  $('pdf').onclick = () => { if (!window.jspdf) return toast('No cargó el generador de PDF; revisa tu conexión'); try { const blob = makePdf(legacy()); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = (s.title || 'chart').replace(/[\\/:*?"<>|]+/g, '').trim() + '.pdf'; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); } catch (e) { console.warn(e); toast('No se pudo armar el PDF'); } };
  $('dels').onclick = (e) => { const b = e.currentTarget; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = '¿Borrar para toda la banda?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Borrar canción'; } }, 3500); return; } const id = S.songId; location.hash = 'canciones'; S.store.deleteSong(S.bandId, id).then(() => toast('Canción borrada')).catch(failed); };
  const map = { t: 'title', ver: 'version', tempo: 'tempo', meter: 'meter', feel: 'feel' };
  const sheet = $('sheet');
  sheet.addEventListener('input', (e) => {
    const t = e.target;
    if (t.classList.contains('ch')) { if (S.nums) return; writeSec(t.dataset.s, 'chords.' + t.dataset.b, t.value); anLater(); return; }
    const se = t.closest('.sec');
    if (se && t.dataset.f) { if (t.dataset.f === 'repeat') { const x = secById(se.dataset.s); x.repeat = +t.value; S.store.updateSection(S.bandId, S.songId, x.id, { repeat: x.repeat }).catch(failed); renderSong(false); return; }
      writeSec(se.dataset.s, t.dataset.f, t.value); if (t.dataset.f === 'name') forma(); if (t.dataset.f === 'meter' || t.dataset.f === 'group') anLater(); return; }
    if (t.id === 'key') { writeSong('key', t.value, 0); renderSide(); if (S.nums) renderSong(false); else analyze(); return; }
    if (map[t.id]) { writeSong(map[t.id], t.value); if (t.id === 'meter') anLater(); }
  });
  sheet.addEventListener('focusin', (e) => { const t = e.target, se = t.closest('.sec'); if (t.classList.contains('ch')) S.act = { s: t.dataset.s, b: t.dataset.b }; else if (se) S.act = { s: se.dataset.s, b: S.act.s === se.dataset.s ? S.act.b : null }; if (se) presence(se.dataset.s); });
  sheet.addEventListener('focusout', (e) => { const t = e.target; for (const [k, p] of pending) { if ((t.dataset.b && k.endsWith('chords.' + t.dataset.b)) || (t.dataset.f && k.endsWith('|' + t.dataset.f)) || (map[t.id] && k === 'song|' + map[t.id])) { clearTimeout(p.timer); pending.delete(k); const [id, f] = k.split('|'); (id === 'song' ? S.store.updateSong(S.bandId, S.songId, { [f]: p.value }) : S.store.updateSection(S.bandId, S.songId, id, { [f]: p.value })).catch(failed); } } });
  sheet.addEventListener('keydown', (e) => { const t = e.target; if (!t.classList.contains('ch') || e.key !== 'Enter') return; e.preventDefault(); const all = [...app.querySelectorAll('.ch')], k = all.indexOf(t); if (all[k + 1]) all[k + 1].focus(); });
  sheet.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a;
    if (a === 'addsec') { const o = (S.secs[S.secs.length - 1]?.order || 0) + 1000; S.store.addSection(S.bandId, S.songId, secData(o, 'Sección', 4)).catch(failed); return; }
    const se = b.closest('.sec'); if (se && a) { S.act.s = se.dataset.s; secOp(a, se.dataset.s, b); } });
  $('side').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.ins) return insertChord(b.dataset.ins);
    if (b.dataset.prog) return insertProg(+b.dataset.prog);
    if (b.dataset.drum) { const x = secById(S.act.s) || S.secs[0]; if (!x) return; const nv = (x.notes ? x.notes.trim().replace(/[.,]$/, '') + '. ' : '') + b.dataset.drum; writeSec(x.id, 'notes', nv, 0); const el = app.querySelector(`.sec[data-s="${x.id}"] [data-f=notes]`); if (el) { el.value = nv; el.focus(); } return; }
    if (b.dataset.go) { const [sid, bid] = b.dataset.go.split('|'); const el = bid ? app.querySelector(`.ch[data-s="${sid}"][data-b="${bid}"]`) : app.querySelector(`.sec[data-s="${sid}"] .nm`); if (el) { el.scrollIntoView({ block: 'center' }); el.focus(); } } });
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
  try { S.store = await makeStore(CONFIG); } catch (e) { app.innerHTML = '<div class="login"><div class="logo">Charts <b>Null</b></div><p>No se pudo conectar. Revisa tu internet y vuelve a abrir la app.</p></div>'; return; }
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
  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
})();
