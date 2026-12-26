// Riffs en pantalla: la tablatura de solo lectura, la reproducción y el editor (pisadas, grabar el ritmo, resultado, segunda voz).
// Este módulo toca el DOM y el audio; la lógica (limpieza, análisis de la toma, mover, pegar, segunda voz) está en riff.js.
import { play, playDrum, stringMidis, audioCtx } from './sound.js';
import { TUNINGS } from './instruments.js';
import * as RF from './riff.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const LAB = (x) => (x % 4 === 0 ? x / 4 + 1 : x % 4 === 2 ? '+' : '·');
export const clampTempo = (t) => Math.max(40, Math.min(240, Math.round(+t) || 100));
// Casillas por compás con que se dibuja un riff: las suyas, o 16 si alguna nota cae entre corcheas.
export const showDiv = (div, cells) => (Object.keys(cells).some((k) => +k.split(',')[0] % 2) ? 16 : div);

// Los renglones de una cuadrícula, de arriba a abajo. En la tablatura, una cuerda por renglón. En la batería, los lugares del
// pentagrama (ver drumRows en riff.js): el que no tiene pieza (s es -1) se dibuja pero no se puede tocar.
const rowsOf = (tuning) => (RF.isKit(tuning) ? RF.drumRows(tuning) : tuning.map((_, s) => ({ s, line: true })).reverse());
const labW = (tuning) => (RF.isKit(tuning) ? 46 : 24); // ancho de la columna de nombres
const rowName = (tuning, s) => (s < 0 ? '' : RF.isKit(tuning) ? RF.DRUMS[tuning[s]][0] : tuning[s]);
const rowCls = (r) => (r.line ? '' : ' nl') + (r.pos === 10 ? ' lg' : '');
// Lo que se ve en una casilla con nota: el traste o, en la batería, la cabeza de la nota (x platillos, punto tambores) con
// su marca: acento, fantasma o abierto.
const noteIn = (tuning, s, v) => { if (!RF.isKit(tuning)) return '<span>' + esc(+v) + '</span>'; const x = RF.DRUMS[tuning[s]][2] === 'x'; return `<span class="nh ${x ? 'x' : 'o'}${v === 2 ? ' ac' : v === 3 ? ' gh' : v === 4 ? ' op' : ''}">${x ? 'x' : ''}</span>`; };

// ---------- tablatura de solo lectura ----------
// Un bloque por compás. v2 la pinta como segunda voz. chords (de riffChords y riffNotes) pone arriba el nombre de cada acorde
// donde empieza, y el de cada nota suelta (más chico) donde cambia.
export function riffTabHTML({ tuning, bars, div }, cells, v2, chords) {
  const st = 16 / div, cn = new Map((chords || []).filter((c) => c.show).map((c) => [c.p - (c.p % st), c])), rows = rowsOf(tuning), kit = RF.isKit(tuning);
  let h = '';
  for (let b = 0; b < bars; b++) {
    h += `<div class="tb"><div class="tg${kit ? ' dr' : ''}" style="grid-template-columns:${esc(labW(tuning))}px repeat(${esc(div)},minmax(18px,1fr))"><span class="sn sn0"></span>`;
    if (cn.size) { for (let i = 0; i < div; i++) { const c = cn.get(b * 16 + i * st); h += `<span class="cn${c && c.note ? ' nt' : i > div - 4 ? ' r' : ''}"><b>${esc(c ? c.name : '')}</b></span>`; } h += '<span class="sn sn0"></span>'; }
    for (let i = 0; i < div; i++) { const x = i * st; h += `<span class="bt ro${x % 4 === 0 ? ' on' : ''}" data-rp="${esc(b * 16 + x)}">${esc(LAB(x))}</span>`; }
    for (const r of rows) {
      const s = r.s;
      h += `<span class="sn">${esc(rowName(tuning, s))}</span>`;
      for (let i = 0; i < div; i++) { const x = i * st, v = s < 0 ? null : cells[(b * 16 + x) + ',' + s]; h += `<span class="c ro${rowCls(r)}${v2 ? ' v2' : ''}${x % 4 === 0 && i ? ' q' : ''}${v != null ? ' has' : ''}" data-hp="${esc(b * 16 + x)}" data-hs="${esc(s)}">${v != null ? noteIn(tuning, s, +v) : ''}</span>`; }
    }
    h += '</div></div>';
  }
  return h;
}

// ---------- batería: la partitura ----------
// Las piezas que el ritmo usa, con su lugar en el pentagrama, para escribir su nombre a la izquierda.
export const drumNames = (tuning, cells) => { const used = new Set(Object.keys(cells || {}).map((k) => +k.split(',')[1])); return RF.isKit(tuning) ? tuning.map((c, s) => (used.has(s) ? [RF.DRUMS[c][0], RF.DRUMS[c][1]] : null)).filter(Boolean) : []; };
const num = (v) => esc(Math.round(v * 100) / 100);
const svgPrim = (q) => (q[0] === 'l' ? `<line x1="${num(q[1])}" y1="${num(q[2])}" x2="${num(q[3])}" y2="${num(q[4])}" stroke-width="${num(q[5])}"${q[6] === 'g' ? ' class="g"' : ''}/>`
  : q[0] === 'e' ? `<ellipse cx="${num(q[1])}" cy="${num(q[2])}" rx="${num(q[3])}" ry="${num(q[4])}"/>`
  : q[0] === 'c' ? `<circle cx="${num(q[1])}" cy="${num(q[2])}" r="${num(q[3])}"/>`
  : `<text x="${num(q[1])}" y="${num(q[2])}" font-size="${num(q[4])}" text-anchor="${q[5] === 'e' ? 'end' : 'middle'}"${q[6] === 'g' ? ' class="g"' : ''}>${esc(q[3])}</text>`);
// Un ritmo como partitura de verdad (figuras, plicas, barras y silencios), un dibujo por compás. Solo se lee: se escribe en la cuadrícula.
export function drumScoreHTML({ tuning, bars }, cells) {
  const names = drumNames(tuning, cells);
  return RF.drumScore(cells, tuning, bars).map((figs, b) => { const d = RF.drumPrims(figs, { lab: RF.DRUMLAB, clef: true, names });
    return `<div class="tb"><svg class="ds" viewBox="0 0 ${num(d.W)} ${num(d.H)}" role="img" aria-label="Compás ${esc(b + 1)} en partitura">${d.prims.map(svgPrim).join('')}</svg></div>`; }).join('');
}

// ---------- clic y nota guía ----------
// Suenan por el mismo motor de audio que las notas (sound.js). ensureAc() lo pide y, si estaba detenido, lo reactiva.
let ac = null;
function ensureAc() { ac = audioCtx(); return ac; }
// Si el audio dice que corre pero su reloj no avanza (pasa en el iPhone al volver de una interrupción), se le da un empujón:
// detenerlo y reactivarlo. o guarda la última lectura del reloj; regresa true mientras el reloj esté parado.
function stalled(o, limit) {
  if (!acOn()) { o.n = 0; return true; }
  if (ac.currentTime !== o.ct) { o.ct = ac.currentTime; o.n = 0; return false; }
  if (++o.n < limit) return false;
  o.n = 0; const c = ac; try { c.suspend().then(() => c.resume()).catch(() => {}); } catch (e) {}
  return true;
}
function blip(at, f, vol, len, type) {
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type || 'sine'; o.frequency.value = f;
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(vol, at + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, at + len);
  o.connect(g).connect(ac.destination); o.start(at); o.stop(at + len + 0.01);
  return o;
}
const clickAt = (at, accent, vol) => blip(at, accent ? 1900 : 1250, vol || 0.9, 0.04);
const guideAt = (at, vol) => blip(at, 220, vol || 0.3, 0.08, 'triangle');
const acOn = () => ac && ac.state === 'running';

// ---------- reproducción ----------
// Suena un riff a la vez. src() da lo que suena en este momento: {cells, cells2, loop, click}; así el editor puede cambiar
// las notas mientras suena. Regresa la función que lo detiene.
let now = null;
export function stopRiff() { const p = now; if (!p) return; now = null; clearTimeout(p.timer); if (p.onEnd) p.onEnd(); }
export function playRiff({ kind, tuning, tempo, bars, src, onStep, onEnd }) {
  stopRiff();
  const drum = kind === 'bateria', sm = drum ? tuning.map(() => 0) : stringMidis(kind, tuning), total = bars * 16, ms = 60000 / clampTempo(tempo) / 4, me = { timer: 0, onEnd }, t0 = performance.now(), clock = {};
  let step = 0;
  ensureAc();
  const tick = () => {
    if (now !== me) return;
    const p = step % total, q = src(), notes = [], hits = [];
    for (let s = 0; s < sm.length; s++) {
      const v = q.cells ? q.cells[p + ',' + s] : null, w = q.cells2 ? q.cells2[p + ',' + s] : null;
      if (drum) { if (v != null) hits.push([tuning[s], +v]); continue; }
      if (v != null) notes.push(sm[s] + v);
      if (w != null) notes.push(sm[s] + w);
    }
    notes.sort((x, y) => x - y);
    if (!acOn()) ensureAc(); // si el navegador detuvo el audio, se reactiva aquí y no hasta la siguiente vez que se le dé a oír
    stalled(clock, 4);
    if (q.click && p % 4 === 0 && acOn()) clickAt(ac.currentTime + 0.03, p % 16 === 0, 0.45); // 0.03: lo mismo que tarda en sonar la guitarra
    if (hits.length) playDrum(hits);
    if (notes.length) play(kind, notes, notes.length > 1 ? 0.012 : 0, kind === 'bajo');
    if (onStep) onStep(p);
    step++;
    if (step >= total && !q.loop) { me.timer = setTimeout(() => { if (now === me) stopRiff(); }, ms * 4); return; }
    me.timer = setTimeout(tick, Math.max(0, t0 + step * ms - performance.now()));
  };
  now = me; tick();
  return stopRiff;
}

// ---------- editor ----------
const PREF = 'cn-riffed';
function loadPrefs() {
  let p = {};
  try { p = JSON.parse(localStorage.getItem(PREF)) || {}; } catch (e) { p = {}; }
  return { fb: ['guia', 'escrito', 'nada'].includes(p.fb) ? p.fb : 'guia', multi: p.multi !== false, click: p.click !== false, loop: p.loop !== false, mix: ['both', 'harm', 'orig'].includes(p.mix) ? p.mix : 'both', back: p.back !== false,
    cal: Number.isFinite(p.cal) && Math.abs(p.cal) <= 500 ? Math.round(p.cal) : null }; // cal: el retraso de este aparato en ms (null: sin calibrar)
}
const TIEMSG = ' Ojo: hubo vueltas distintas y nada dice cuál es la buena; usé la primera. Con tres vueltas o más sí se puede comparar.';
const TAPTXT = 'Aquí se toca el ritmo', MAXMSG = 'Este riff ya tiene el máximo de pisadas para su duración.', COLMSG = 'Este riff ya llegó al máximo de columnas. Quita huecos para seguir.';
const COUNT = 4, MAXBARS = 8, MAXPASS = 12, CALBEATS = 8;
let ED = null, clip = null; // el editor abierto; lo copiado (sirve entre riffs)
export const riffEditorOpen = () => (ED ? ED.id : null);
export function closeRiffEditor() { if (ED) ED.close(); }

// Abre el editor de un riff sobre la vista de la canción. save(campo, valor) se llama después de cada cambio, una vez por campo
// que cambió (steps, notes, bars, div, tuning, harm, alts; harm apagada o alts vacío llegan como {__del: 1}).
// El editor habla de pisadas y riffs; en la batería son golpes y ritmos. Las frases van de la más larga a la más corta.
const DRUMW = [['el riff ya con su ritmo', 'el ritmo ya con su tiempo'], ['las pisadas', 'los golpes'], ['Las pisadas', 'Los golpes'], ['La pisada nueva', 'El golpe nuevo'], ['o ponla a mano', 'o ponlo a mano'],
  ['pisadas escritas', 'golpes escritos'], ['repitiendo la última', 'repitiendo el último'], ['las primeras', 'los primeros'], ['de la pisada', 'del golpe'], ['esta pisada', 'este golpe'], ['una pisada', 'un golpe'],
  ['cada pisada', 'cada golpe'], ['pisadas', 'golpes'], ['pisada', 'golpe'], ['Para mover varias', 'Para mover varios'], ['arrastra una nota', 'arrastra un golpe'], ['la primera nota', 'el primer golpe'], ['nota(s)', 'golpe(s)'],
  [' notas', ' golpes'], ['bórralas', 'bórralos'], ['Editor de riff', 'Editor de ritmo'], ['riff', 'ritmo']];
const drumWords = (t) => DRUMW.reduce((s, [a, b]) => s.split(a).join(b), String(t));
export function openRiffEditor({ riff, kind, tempo, key, save, onClose }) {
  if (ED) ED.close();
  const P = loadPrefs(), drum = kind === 'bateria', w = (t) => (drum ? drumWords(t) : t);
  const savePrefs = () => { try { localStorage.setItem(PREF, JSON.stringify(P)); } catch (e) {} };
  const R = { tuning: riff.tuning.slice(), bars: riff.bars, div: riff.div, steps: riff.steps.map((x) => ({ ...x })), cells: RF.notesToCells(riff.notes),
    harm: riff.harm ? { ...riff.harm } : RF.harmDefault(key), alts: JSON.parse(JSON.stringify(riff.alts || [])), hand: riff.steps.length, tempo: clampTempo(tempo), take: null, passes: null, best: 0, pick: 0, log: null };
  // Un riff guardado a 8 casillas con una nota en semicorchea impar se abre a 16: si no, esa nota no se vería aquí y sí en la lista.
  R.div = showDiv(R.div, R.cells);
  const root = document.createElement('div');
  root.className = 'rf rfed' + (drum ? ' drum' : ''); root.id = 'riffed'; root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', w('Editor de riff'));
  root.innerHTML = w(`<div class="rfin">
  <header class="rfh"><h2></h2><span class="sp"></span><button type="button" id="re-undo">Deshacer</button><button type="button" class="pri" id="re-done">Listo</button></header>
  <p id="re-msg" role="status"></p>
  <div class="ctl">
    <label class="nod">Afinación <select id="re-tun"></select></label>
    <button type="button" id="re-clear">Limpiar todo</button>
  </div>

  <h3>1. Escribe las pisadas <small>en orden, sin pensar en el tiempo</small></h3>
  <div id="re-steps"></div>
  <div class="ctl">
    <button type="button" id="re-sins">Insertar hueco aquí</button>
    <button type="button" id="re-sdel">Quitar esta pisada</button>
    <button type="button" id="re-sml">◀ Mover pisada</button>
    <button type="button" id="re-smr">Mover pisada ▶</button>
  </div>
  <div class="ctl">
    <button type="button" id="re-cps">Copiar pisada o tramo</button>
    <button type="button" id="re-cpsn" class="nod">Copiar solo la nota</button>
    <button type="button" id="re-pss">Pegar aquí</button>
  </div>
  <p class="help">${drum ? 'Elige abajo el tipo de golpe y toca la casilla de la pieza: x son platillos y punto son tambores. Tocar otra vez un golpe igual lo quita. ' : ''}Para mover: arrastra una pisada a su lugar. Para mover varias, arrastra sobre los números de arriba para seleccionar el tramo y luego arrastra el tramo. Los botones actúan sobre el tramo si hay uno.</p>
  <div id="re-pad" class="pad"></div>

  <h3>2. Graba el ritmo <small>toca una vez por cada pisada, sobre el clic</small></h3>
  <div class="ctl">
    <button type="button" class="pri" id="re-rec">● Grabar ritmo</button>
    <label>Tempo <input type="number" id="re-tempo" min="40" max="240"></label>
    <button type="button" id="re-tt">Tap tempo</button>
    <label>El riff dura <select id="re-bars"><option>1</option><option>2</option><option>4</option><option>8</option></select> compases</label>
    <label>Al tocar suena <select id="re-fb"><option value="guia">una nota guía</option><option value="escrito">lo que está escrito</option><option value="nada">nada</option></select></label>
    <label><input type="checkbox" id="re-multi"> Seguir grabando repeticiones</label>
  </div>
  <div class="ctl">
    <button type="button" id="re-cal">Calibrar este aparato</button>
    <button type="button" id="re-cal0">Quitar calibración</button>
    <label id="re-calv"></label>
  </div>
  <div class="ctl dro">
    <label>Qué se graba <select id="re-trk"></select></label>
    <label><input type="checkbox" id="re-back"> Suenan las otras piezas mientras grabo</label>
  </div>
  <div class="ctl dro" id="re-fill"><label>O llena esa pieza sin grabar</label></div>
  <p id="re-trkh" class="help dro"></p>
  <button type="button" id="re-tapz" class="tapz"></button>

  <h3>3. Resultado <small>el riff ya con su ritmo; se puede corregir a mano</small></h3>
  <div class="ctl">
    <button type="button" class="pri" id="re-play">▶ Oír el resultado</button>
    <button type="button" id="re-ptake">▶ Oír mi toma tal cual</button>
    <label><input type="checkbox" id="re-click"> Con clic</label>
    <label><input type="checkbox" id="re-loop"> Repetir</label>
    <label>Casillas por compás <select id="re-div"><option value="8">8</option><option value="16">16</option></select></label>
  </div>
  <div class="ctl">
    <label>Mover una casilla (todo, o el tramo seleccionado)</label>
    <button type="button" id="re-shl" aria-label="Mover todo una casilla antes">◀ antes</button>
    <button type="button" id="re-shr" aria-label="Mover todo una casilla después">después ▶</button>
    <button type="button" id="re-sh0">Poner la primera nota en el 1</button>
    <button type="button" id="re-reset">Borrar el ritmo</button>
  </div>
  <div class="ctl">
    <button type="button" id="re-cpt">Copiar tiempo o tramo</button>
    <button type="button" id="re-cptn" class="nod">Copiar solo la nota</button>
    <button type="button" id="re-pst">Pegar aquí</button>
  </div>
  <p class="help">Para acomodar en el tiempo: arrastra una nota a su casilla. Para mover varias, arrastra sobre los números (1 · + ·) para seleccionar el tramo y luego arrastra el tramo.</p>
  <p id="re-empty" class="help"></p>
  <p class="help dro">Así se lee en partitura (se actualiza sola; se corrige en la cuadrícula de abajo):</p>
  <div id="re-score" class="tabs2 dro"></div>
  <div id="re-passes" class="ctl"></div>
  <p id="re-log" class="help"></p>
  <div id="re-tab" class="tabs2"></div>

  <div class="nod">
  <h3>4. Segunda voz <small>armoniza el riff para probar rápido</small></h3>
  <div class="ctl">
    <label>Intervalo <select id="re-hiv"></select></label>
    <label>Tono <select id="re-hroot"></select></label>
    <label>Escala <select id="re-hscale"></select></label>
    <label>Suena <select id="re-hmix"><option value="both">las dos voces</option><option value="harm">solo la segunda</option><option value="orig">solo la original</option></select></label>
    <button type="button" class="pri" id="re-hplay">▶ Oír</button>
  </div>
  <p id="re-hinfo" class="help"></p>
  <div id="re-htab" class="tabs2"></div>

  <h3>5. Otras posiciones <small>el mismo riff en otro lugar del brazo, con el mismo ritmo</small></h3>
  <div class="ctl"><button type="button" id="re-anew">+ Agregar posición</button></div>
  <p id="re-ainfo" class="help"></p>
  <div id="re-alts"></div>
  </div>

${drum ? `<p class="help foot">Paso 1: elige el tipo de golpe y toca la casilla de la pieza; cada columna es un golpe (una pieza sola o varias a la vez, como bombo con hi-hat). Tocar otra vez un golpe igual lo quita. Las x son platillos y los puntos son tambores, cada uno en su lugar del pentagrama. Paso 2: dale a "Grabar ritmo", espera la cuenta de 4 y toca el recuadro grande (o cualquier tecla) una vez por golpe, como lo tocarías. Mientras grabas solo se guarda el momento de cada toque; el análisis se hace al terminar ("Terminar" o Enter). "Oír mi toma tal cual" reproduce exactamente lo que tocaste, sin ajustar nada, para comparar con el resultado. Con "Seguir grabando repeticiones" tocas el ritmo varias vueltas seguidas; el resultado es la vuelta más parecida a las demás, y puedes elegir otra con los botones "Vuelta usada". Si tocas más veces que los golpes escritos, los que faltan se agregan arriba repitiendo el último.<br>
  Por pieza: cuando cada pieza lleva su propio tiempo, no hace falta el paso 1. En "Qué se graba" elige una pieza y graba solo esa (cada toque es un golpe suyo), o llénala con un patrón (negras, corcheas, semicorcheas, tiempos 2 y 4). Luego la siguiente pieza: mientras grabas suenan las que ya están, y cada una se puede volver a grabar sin tocar las demás.<br>
  Si te cuesta a la velocidad real, baja el tempo para grabar: este tempo es solo para practicar y no cambia el de la canción.<br>
  Teclado: <kbd>flechas</kbd> mover, <kbd>1</kbd> golpe, <kbd>2</kbd> acento, <kbd>3</kbd> fantasma, <kbd>4</kbd> abierto, <kbd>Supr</kbd> borrar, <kbd>espacio</kbd> oír o parar, <kbd>Esc</kbd> cancelar la grabación o quitar la selección, <kbd>Ctrl/Cmd</kbd>+<kbd>C</kbd> copiar, <kbd>Ctrl/Cmd</kbd>+<kbd>V</kbd> pegar, <kbd>Ctrl/Cmd</kbd>+<kbd>Z</kbd> deshacer.</p>` : `<p class="help foot">Paso 1: toca una casilla y luego un número de traste; cada columna es una pisada (una nota o un acorde completo). Paso 2: dale a "Grabar ritmo", espera la cuenta de 4 y toca el recuadro grande (o cualquier tecla) una vez por pisada, como la tocarías. Mientras grabas solo se guarda el momento de cada toque; el análisis se hace al terminar ("Terminar" o Enter). "Oír mi toma tal cual" reproduce exactamente lo que tocaste, sin ajustar nada, para comparar con el resultado. Con "Seguir grabando repeticiones" tocas el riff varias vueltas seguidas; el resultado es la vuelta más parecida a las demás, y puedes elegir otra con los botones "Vuelta usada". Si tocas más veces que las pisadas escritas, las que faltan se agregan arriba repitiendo la última.<br>
  Paso 5: una posición es el mismo riff tocado en otro lugar del brazo. No tiene ritmo propio: usa el del paso 3, así que si corriges el ritmo cambia en todas. Se mueve entera con sus botones, o se le escribe otro traste nota por nota.<br>
  Si te cuesta a la velocidad real, baja el tempo para grabar: este tempo es solo para practicar y no cambia el de la canción.<br>
  Teclado: <kbd>flechas</kbd> mover, <kbd>0</kbd>-<kbd>9</kbd> traste (dos dígitos seguidos para 10 a 24), <kbd>Supr</kbd> borrar, <kbd>espacio</kbd> oír o parar, <kbd>Esc</kbd> cancelar la grabación o quitar la selección, <kbd>Ctrl/Cmd</kbd>+<kbd>C</kbd> copiar, <kbd>Ctrl/Cmd</kbd>+<kbd>V</kbd> pegar, <kbd>Ctrl/Cmd</kbd>+<kbd>Z</kbd> deshacer.</p>`}
</div>`);
  root.querySelector('.rfh h2').textContent = riff.name; // aparte: el nombre no pasa por el cambio de palabras
  document.body.appendChild(root); document.body.classList.add('rfopen');
  const behind = document.getElementById('app'); if (behind) behind.inert = true; // la hoja de atrás no recibe foco ni teclas mientras el editor está abierto
  const $ = (i) => root.querySelector('#re-' + i);
  const cur = { g: 's', p: 0, s: Math.min(1, R.tuning.length - 1), k: 0 }; // g: 's' pisadas | 't' resultado | 'a' otra posición (la k)
  let lastKey = '', lastT = 0, rec = null, sel = null, drag = null, justDragged = 0, brush = 1, trk = -1; // brush: el tipo de golpe elegido (batería); trk: la pieza que se graba sola (-1: todos los golpes del paso 1) // sel: tramo seleccionado {g: 's' pisadas | 't' resultado, a, b}
  let HC = {}, hmiss = 0, AC = [], altOn = -1, link = null, tt = [], takeNodes = [], takeTimer = 0, playing = false, closed = false; // AC: las notas de cada posición
  const sm = () => (drum ? R.tuning.map(() => 0) : stringMidis(kind, R.tuning));
  // Suena una nota (o un golpe) de la cuerda (o pieza) s.
  const hit = (s, v) => (drum ? playDrum([[R.tuning[s], +v]]) : play(kind, [sm()[s] + v], 0, kind === 'bajo'));
  // Tono de la segunda voz: sale de las notas del riff (el resultado, o las pisadas si aún no hay resultado) mientras nadie
  // lo elija a mano. Al abrir un riff guardado sigue siendo automático solo si lo guardado coincide con lo que dan sus notas.
  const guess = () => {
    const m = sm(), out = [];
    if (Object.keys(R.cells).length) RF.cellsToNotes(R.cells).forEach((q) => { if (q.s < m.length) out.push(m[q.s] + q.f); });
    else R.steps.forEach((st) => Object.keys(st).map(Number).filter((q) => q < m.length).sort((x, y) => x - y).forEach((q) => out.push(m[q] + +st[q])));
    return RF.guessKey(out);
  };
  function autoKey() {
    if (drum || !R.auto) return false;
    const g = guess();
    if (!g || (g.root === R.harm.root && g.scale === R.harm.scale)) return false;
    R.harm.root = g.root; R.harm.scale = g.scale; return true;
  }
  { const g = guess(); R.auto = !riff.harm || (!!g && g.root === riff.harm.root && g.scale === riff.harm.scale); autoKey(); }
  const inc = () => 16 / R.div;
  const order = () => R.steps.map((s, i) => (Object.keys(s).length ? i : -1)).filter((i) => i >= 0);
  const say = (t) => { $('msg').textContent = w(t); clearTimeout(say.t); say.t = setTimeout(() => { if (!closed) $('msg').textContent = ''; }, 5000); };
  const val = () => (cur.g === 's' ? (R.steps[cur.p] || {})[cur.s] : cur.g === 'a' ? (AC[cur.k] ? AC[cur.k].cells : {})[cur.p + ',' + cur.s] : R.cells[cur.p + ',' + cur.s]);
  function sound(step) {
    const m = sm(), ks = Object.keys(step).map(Number).filter((s) => s < m.length).sort((x, y) => x - y);
    if (drum) { if (ks.length) playDrum(ks.map((s) => [R.tuning[s], +step[s]])); return; }
    const notes = ks.map((s) => m[s] + +step[s]);
    if (notes.length) play(kind, notes, notes.length > 1 ? 0.012 : 0, kind === 'bajo');
  }

  // ---------- guardar y deshacer ----------
  const harmOut = () => (R.harm.iv === 'no' ? null : { iv: R.harm.iv, root: R.harm.root, scale: R.harm.scale });
  const fields = () => ({ steps: JSON.stringify(R.steps), notes: JSON.stringify(RF.cellsToNotes(R.cells)), bars: JSON.stringify(R.bars), div: JSON.stringify(R.div), tuning: JSON.stringify(R.tuning), harm: JSON.stringify(harmOut()), alts: JSON.stringify(R.alts.length ? R.alts : null) });
  // La toma y la vuelta elegida van en el estado: si no, tras deshacer una grabación, corregir una pisada la volvería a aplicar.
  const state = () => JSON.stringify({ steps: R.steps, cells: R.cells, bars: R.bars, div: R.div, tuning: R.tuning, harm: R.harm, alts: R.alts, auto: R.auto, hand: R.hand, take: R.take, pick: R.pick, grid: R.grid || 0, tsig: R.tsig || '' });
  let saved = fields(), last = state();
  const undoStack = [];
  // Mientras el resultado sea las pisadas puestas en orden, una por tiempo, se recuerda ese ritmo: así, al cambiar una pisada
  // de un riff ya guardado (o de una copia), el resultado la sigue sin volver a grabar. Si se corrige el resultado a mano, se suelta.
  const sig = () => JSON.stringify(RF.cellsToNotes(R.cells));
  function relink() {
    if (link && link.sig === sig()) return; // el resultado no ha cambiado desde que se colocó: el ritmo recordado sigue valiendo,
    // aunque ahora haya menos pisadas que tiempos (se borró una y se va a escribir otra)
    const times = RF.stepsRhythm(R.steps, R.cells, R.tuning.length);
    link = times ? { times, sig: sig() } : null;
  }
  // La toma sigue "viva" mientras el resultado sea tal cual lo que dio su análisis. En cuanto se corrige a mano en el paso 3,
  // nada vuelve a aplicar la toma por su cuenta: si no, cambiar una pisada borraría esas correcciones.
  const live = () => !!R.take && sig() === R.tsig;
  function follow() {
    if (live() || !link || link.sig !== sig()) return;
    R.cells = RF.placeSteps(R.steps, link.times, R.tuning.length); link.sig = sig();
    if (RF.stepCount(R.steps) > link.times.length) say('La pisada nueva todavía no tiene tiempo: graba el ritmo otra vez, o ponla a mano en el paso 3.');
  }
  relink();
  // Después de cada cambio: el estado anterior queda para deshacer y se guardan los campos que cambiaron.
  function done() {
    if (autoKey()) { $('hroot').value = R.harm.root; $('hscale').value = R.harm.scale; renderHarm(); }
    relink();
    const st = state();
    if (st !== last) { undoStack.push(last); if (undoStack.length > 100) undoStack.shift(); last = st; }
    const f = fields();
    for (const k of Object.keys(f)) if (f[k] !== saved[k]) { const v = JSON.parse(f[k]); save(k, (k === 'harm' || k === 'alts') && v == null ? { __del: 1 } : v); }
    saved = f;
  }
  function undo() {
    if (rec) return;
    const s = undoStack.pop();
    if (!s) return say('No hay nada que deshacer.');
    Object.assign(R, JSON.parse(s)); last = s; sel = null; lastKey = ''; R.passes = null; R.log = null;
    done(); controls(); render();
  }

  // ---------- dibujo ----------
  const inSel = (g, c) => !!sel && sel.g === g && c >= sel.a && c <= sel.b;
  function stepsHTML() {
    const tun = R.tuning, cols = R.steps.length + 1, ord = order(), what = drum ? 'Pieza' : 'Cuerda';
    let h = `<div class="tg sg${drum ? ' dr' : ''}" style="grid-template-columns:${esc(labW(tun))}px repeat(${esc(cols)},38px)"><span class="sn sn0"></span>`;
    for (let i = 0; i < cols; i++) { const k = ord.indexOf(i); h += `<span class="bt on${inSel('s', i) ? ' sel' : ''}" data-i="${esc(i)}">${esc(k >= 0 ? k + 1 : i === cols - 1 ? '+' : '·')}</span>`; }
    for (const r of rowsOf(tun)) {
      const s = r.s;
      h += `<span class="sn">${esc(rowName(tun, s))}</span>`;
      for (let i = 0; i < cols; i++) {
        if (s < 0) { h += `<span class="c q${rowCls(r)}${inSel('s', i) ? ' sel' : ''}"></span>`; continue; }
        const v = (R.steps[i] || {})[s];
        h += `<button type="button" class="c q${rowCls(r)}${v != null ? ' has' : ''}${inSel('s', i) ? ' sel' : ''}${cur.g === 's' && cur.p === i && cur.s === s ? ' cur' : ''}" data-g="s" data-p="${esc(i)}" data-s="${esc(s)}" aria-label="${esc(what)} ${esc(rowName(tun, s))}, ${drum ? 'golpe' : 'pisada'} ${esc(i + 1)}">${v != null ? noteIn(tun, s, +v) : ''}</button>`;
      }
    }
    return h + '</div>';
  }
  function tabHTML() {
    const tun = R.tuning, st = inc(), rows = rowsOf(tun), what = drum ? 'Pieza' : 'Cuerda';
    let h = '';
    for (let b = 0; b < R.bars; b++) {
      h += `<div class="tb"><div class="tg${drum ? ' dr' : ''}" style="grid-template-columns:${esc(labW(tun))}px repeat(${esc(R.div)},minmax(22px,1fr))"><span class="sn sn0"></span>`;
      for (let i = 0; i < R.div; i++) { const x = i * st; h += `<span class="bt${x % 4 === 0 ? ' on' : ''}${inSel('t', b * R.div + i) ? ' sel' : ''}" data-p="${esc(b * 16 + x)}">${esc(LAB(x))}</span>`; }
      for (const r of rows) {
        const s = r.s;
        h += `<span class="sn">${esc(rowName(tun, s))}</span>`;
        for (let i = 0; i < R.div; i++) {
          const x = i * st, p = b * 16 + x, q = `${x % 4 === 0 && i ? ' q' : ''}${rowCls(r)}${inSel('t', b * R.div + i) ? ' sel' : ''}`;
          if (s < 0) { h += `<span class="c${q}" data-p="${esc(p)}"></span>`; continue; }
          const v = R.cells[p + ',' + s];
          h += `<button type="button" class="c${q}${v != null ? ' has' : ''}${cur.g === 't' && cur.p === p && cur.s === s ? ' cur' : ''}" data-g="t" data-p="${esc(p)}" data-s="${esc(s)}" aria-label="${esc(what)} ${esc(rowName(tun, s))}, compás ${esc(b + 1)}, casilla ${esc(i + 1)}">${v != null ? noteIn(tun, s, +v) : ''}</button>`;
        }
      }
      h += '</div></div>';
    }
    return h;
  }
  const padHTML = () => (drum ? Object.entries(RF.HITS).map(([f, t]) => `<button type="button" data-f="${esc(f)}"${+f === brush ? ' class="pri" aria-pressed="true"' : ''}>${esc(t)}</button>`).join('')
    : Array.from({ length: RF.MAXFRET + 1 }, (_, f) => `<button type="button" data-f="${esc(f)}">${esc(f)}</button>`).join('')) + '<button type="button" data-f="del">Borrar</button>';
  function altsHTML() {
    const tun = R.tuning, n = tun.length, st = inc();
    return R.alts.map((a, k) => {
      const c = AC[k].cells, on = cur.g === 'a' && cur.k === k;
      let h = `<div class="alt" data-k="${esc(k)}"><div class="ctl"><b>Posición ${esc(k + 2)}</b><small>${esc(RF.altLabel(a))}${AC[k].miss ? ' · ' + esc(AC[k].miss) + ' nota(s) fuera del brazo' : ''}</small></div>
      <div class="ctl"><button type="button" data-aa="f-">◀ Un traste abajo</button><button type="button" data-aa="f+">Un traste arriba ▶</button><button type="button" data-aa="s-">A la cuerda más grave</button><button type="button" data-aa="s+">A la cuerda más aguda</button>
      <button type="button" class="pri" data-aa="play">${playing && altOn === k ? '■ Parar' : '▶ Oír'}</button><button type="button" data-aa="del">Quitar posición</button></div><div class="tabs2">`;
      for (let b = 0; b < R.bars; b++) {
        h += `<div class="tb"><div class="tg" style="grid-template-columns:24px repeat(${esc(R.div)},minmax(22px,1fr))"><span class="sn sn0"></span>`;
        for (let i = 0; i < R.div; i++) { const x = i * st; h += `<span class="bt ro${x % 4 === 0 ? ' on' : ''}">${esc(LAB(x))}</span>`; }
        for (let s = n - 1; s >= 0; s--) {
          h += `<span class="sn">${esc(tun[s])}</span>`;
          for (let i = 0; i < R.div; i++) {
            const x = i * st, p = b * 16 + x, v = c[p + ',' + s];
            h += `<button type="button" class="c${x % 4 === 0 && i ? ' q' : ''}${v != null ? ' has' : ''}${on && cur.p === p && cur.s === s ? ' cur' : ''}" data-g="a" data-k="${esc(k)}" data-p="${esc(p)}" data-s="${esc(s)}" aria-label="Posición ${esc(k + 2)}, cuerda ${esc(tun[s])}, compás ${esc(b + 1)}, casilla ${esc(i + 1)}">${v != null ? '<span>' + esc(+v) + '</span>' : ''}</button>`;
          }
        }
        h += '</div></div>';
      }
      return h + '</div>' + (on ? `<div class="pad">${padHTML()}</div>` : '') + '</div>';
    }).join('');
  }
  function renderAlts() {
    AC = R.alts.map((a) => RF.altCells(R.cells, a, R.tuning.length));
    if (cur.g === 'a' && !R.alts[cur.k]) { cur.g = 't'; cur.k = 0; }
    $('alts').innerHTML = altsHTML();
    $('ainfo').textContent = R.alts.length ? 'Para escribir otro traste: toca una nota de la posición y luego el número. El ritmo no se cambia aquí: es el del paso 3.'
      : 'Si el riff se toca igual en otro lugar del brazo, agrégalo aquí como otra posición en vez de escribir otro riff.';
  }
  function renderHarm() {
    const r = RF.harmCells(R.cells, sm(), R.harm); HC = r.cells; hmiss = r.miss;
    const on = R.harm.iv !== 'no';
    const how = R.auto ? ' El tono y la escala salen de las notas del riff; si los cambias a mano, se quedan como los dejes.' : '';
    $('htab').innerHTML = on ? riffTabHTML(R, HC, true) : '';
    $('hinfo').textContent = (!on ? 'Elige un intervalo para generar la segunda voz. Se calcula sola a partir del resultado de arriba y cambia cuando lo editas.'
      : !Object.keys(HC).length && !hmiss ? 'El resultado de arriba está vacío.'
      : 'Segunda voz: ' + RF.harmLabel(R.harm) + '. Tablatura para el segundo instrumento, misma afinación.' + (hmiss ? ' ' + hmiss + ' nota(s) quedaron fuera del brazo.' : '')) + how;
  }
  function render() {
    const n = R.tuning.length, st = inc();
    if (cur.s > n - 1) cur.s = n - 1;
    if (cur.g === 's') cur.p = Math.min(cur.p, R.steps.length);
    else cur.p = Math.min(cur.p - (cur.p % st), R.bars * 16 - st);
    if (sel && sel.g === 't' && sel.b >= R.bars * R.div) sel = null;
    $('steps').innerHTML = stepsHTML();
    $('tab').innerHTML = tabHTML();
    $('score').innerHTML = drum ? drumScoreHTML(R, R.cells) : '';
    $('log').textContent = R.log && Math.abs(R.log.off || 0) > 15 ? 'Tus toques venían parejos ' + Math.abs(R.log.off) + ' ms ' + (R.log.off > 0 ? 'tarde' : 'antes') + ' respecto al clic; lo compensé.' : '';
    $('passes').innerHTML = P.multi && Array.isArray(R.passes) && R.passes.length > 1
      ? '<label>Vuelta usada</label>' + R.passes.map((a, i) => `<button type="button" data-i="${esc(i)}"${i === R.pick ? ' class="pri"' : ''}>${esc(i + 1)}${i === R.best ? ' (la más pareja)' : ''} · ${esc(a.length)}${esc(w(' notas'))}</button>`).join('') : '';
    renderHarm(); renderAlts();
    $('empty').textContent = Object.keys(R.cells).length ? '' : 'Todavía no hay ritmo grabado. Graba en el paso 2, o escribe aquí directo en las casillas.';
  }
  function controls() {
    $('tempo').value = R.tempo; $('div').value = R.div; $('bars').value = R.bars; $('loop').checked = P.loop; $('fb').value = P.fb; $('multi').checked = P.multi; $('click').checked = P.click;
    // Con notas escritas solo se ofrecen afinaciones con las mismas cuerdas: la cuerda 0 es la grave y cambiar el número las recorrería todas.
    const has = RF.stepCount(R.steps) > 0 || Object.keys(R.cells).length > 0, list = (TUNINGS[kind] || []).map((t, i) => [i, t]).filter(([, t]) => !has || t[1].length === R.tuning.length);
    const mine = list.find(([, t]) => t[1].join(' ') === R.tuning.join(' '));
    $('tun').innerHTML = (mine ? '' : `<option value="own" selected>${esc(R.tuning.join(' '))} (la de este riff)</option>`) + list.map(([i, t]) => `<option value="${esc(i)}"${mine && mine[0] === i ? ' selected' : ''}>${esc(t[0])} (${esc(t[1].join(' '))})</option>`).join('');
    $('pad').innerHTML = padHTML();
    if (drum) {
      if (!(trk < R.tuning.length)) trk = -1;
      $('back').checked = P.back;
      $('trk').innerHTML = '<option value="">todos los golpes del paso 1, en orden</option>' + rowsOf(R.tuning).filter((r) => r.s >= 0).map((r) => `<option value="${esc(r.s)}"${r.s === trk ? ' selected' : ''}>solo ${esc(rowName(R.tuning, r.s))}</option>`).join('');
      $('trkh').textContent = trk < 0 ? 'Para ritmos donde cada pieza lleva su propio tiempo (el hi-hat corrido, el bombo y la tarola aparte), elige una pieza: se graba ella sola, o se llena con un patrón, y las demás no cambian.'
        : 'Cada toque es un golpe de ' + rowName(R.tuning, trk) + ' (' + RF.HITS[trkHit()] + '; el tipo se elige en el paso 1). Lo que esa pieza ya tenía se reemplaza; las demás piezas no cambian.';
    }
    if (!rec) $('tapz').textContent = TAPTXT;
    $('calv').textContent = P.cal == null ? 'Sin calibrar. Si lo grabado te queda corrido una casilla, calibra: es una vez por aparato.' : P.cal === 0 ? 'Calibrado: este aparato no trae retraso.' : 'Calibrado: tus toques llegan ' + Math.abs(P.cal) + ' ms ' + (P.cal > 0 ? 'tarde' : 'antes') + ' y ya se descuenta.';
    $('cal0').hidden = P.cal == null;
    $('hiv').innerHTML = Object.entries(RF.HIV).map(([k, v]) => `<option value="${esc(k)}"${k === R.harm.iv ? ' selected' : ''}>${esc(v[0])}</option>`).join('');
    $('hroot').innerHTML = RF.ROOTS.map((r) => `<option${r === R.harm.root ? ' selected' : ''}>${esc(r)}</option>`).join('');
    $('hscale').innerHTML = Object.entries(RF.SCALES).map(([k, v]) => `<option value="${esc(k)}"${k === R.harm.scale ? ' selected' : ''}>${esc(v[0])}</option>`).join('');
    $('hmix').value = P.mix;
  }

  // Después de cambiar una pisada: el resultado la sigue. Con la toma viva se vuelve a analizar (regresa true: ya se dibujó
  // todo); con el resultado corregido a mano, la pisada cambia en su lugar si el resultado sigue siendo las pisadas en orden.
  function stepsChanged() {
    const mine = !!R.take && R.take.s == null; // la toma fue de las pisadas, no de una pieza sola
    if (mine && live() && analyze(R.pick, true)) return true;
    if (mine && !live() && (!link || link.sig !== sig())) say('El resultado ya lo corregiste a mano y ya no va pisada por pisada: este cambio ponlo también en el paso 3.');
    follow(); return false;
  }
  // El tipo de golpe elegido, para la pieza que se graba sola: abierto solo existe en el hi-hat.
  const trkHit = () => (brush === 4 && R.tuning[trk] !== 'HH' ? 1 : brush);

  // ---------- escribir un traste ----------
  function setFret(v) {
    if (drum && v != null) { if (!(v >= 1 && v <= 4)) return; if (v === 4 && R.tuning[cur.s] !== 'HH') v = 1; } // abierto solo existe en el hi-hat
    if (cur.g === 'a') {
      const i = RF.onsets(R.cells).indexOf(cur.p);
      if (i < 0) return say('Ahí no hay nota en el ritmo. El ritmo es el de la posición 1 y se cambia en el paso 3.');
      const a = RF.altSet(R.cells, R.alts[cur.k], i, cur.s, v, R.tuning.length); if (!a) return;
      R.alts[cur.k] = a;
      if (v != null) hit(cur.s, v);
      done(); render(); return;
    }
    if (cur.g === 's') {
      const fresh = v != null && !(R.steps[cur.p] && Object.keys(R.steps[cur.p]).length);
      if (fresh && cur.p >= RF.MAXCOLS) return say(COLMSG);
      if (fresh && RF.stepCount(R.steps) >= R.bars * 16) return say(MAXMSG);
      for (let i = 0; i <= cur.p; i++) if (!R.steps[i]) R.steps[i] = {};
      if (v == null) delete R.steps[cur.p][cur.s]; else R.steps[cur.p][cur.s] = v;
      while (R.steps.length && !Object.keys(R.steps[R.steps.length - 1]).length) R.steps.pop();
      R.hand = R.steps.length; // todo lo que hay ahora cuenta como escrito a mano
    } else {
      const k = cur.p + ',' + cur.s;
      if (v == null) delete R.cells[k]; else R.cells[k] = v;
    }
    if (v != null) hit(cur.s, v);
    if (cur.g === 's' && stepsChanged()) return;
    done(); controls(); render();
  }
  function digit(d) {
    if (drum) { if (d >= 1 && d <= 4) setFret(d); else if (d === 0) setFret(null); return; }
    const k = cur.g + (cur.g === 'a' ? cur.k + ':' : '') + cur.p + ',' + cur.s, prev = val(), t = Date.now();
    const v = prev != null && prev > 0 && prev < 10 && lastKey === k && t - lastT < 900 && prev * 10 + d <= RF.MAXFRET ? prev * 10 + d : d;
    lastKey = k; lastT = t; setFret(v);
  }

  // ---------- oír el resultado ----------
  function mark(p) { const q = p - (p % inc()); root.querySelectorAll('#re-tab .bt').forEach((el) => el.classList.toggle('ph', p >= 0 && +el.dataset.p === q)); }
  function stop() { if (playing) stopRiff(); stopTake(); }
  // k: la posición que suena (-1 es el riff con su segunda voz). Solo se llama con todo parado.
  function plab() {
    const main = playing && altOn < 0;
    $('play').textContent = main ? '■ Parar' : '▶ Oír el resultado'; $('hplay').textContent = main ? '■ Parar' : '▶ Oír';
    root.querySelectorAll('#re-alts .alt').forEach((el) => { el.querySelector('[data-aa="play"]').textContent = playing && altOn === +el.dataset.k ? '■ Parar' : '▶ Oír'; });
  }
  function start(k = -1) {
    if (rec) return;
    stopTake(); playing = true; altOn = k; plab();
    playRiff({ kind, tuning: R.tuning, tempo: R.tempo, bars: R.bars,
      src: () => {
        if (k >= 0) return { cells: AC[k] ? AC[k].cells : null, cells2: null, loop: P.loop, click: P.click };
        const hon = R.harm.iv !== 'no', mix = hon ? P.mix : 'orig'; return { cells: mix !== 'harm' ? R.cells : null, cells2: mix !== 'orig' ? HC : null, loop: P.loop, click: P.click };
      },
      onStep: mark,
      onEnd: () => { playing = false; altOn = -1; if (closed) return; mark(-1); plab(); } });
  }
  const toggle = () => (playing ? stop() : start());
  // Los botones de oír: paran lo suyo si ya suena; si suena otra cosa, la cambian.
  function hear(k) { const was = playing && altOn === k; stop(); if (!was) start(k); }
  function altOp(k, op) {
    if (rec || !R.alts[k]) return;
    if (op === 'play') return hear(k);
    if (op === 'del') { if (playing && altOn >= 0) stop(); R.alts.splice(k, 1); if (cur.g === 'a') { cur.g = 't'; cur.k = 0; } done(); render(); return; }
    const d = { 'f-': [-1, 0], 'f+': [1, 0], 's-': [0, -1], 's+': [0, 1] }[op]; if (!d) return;
    const a = RF.altMove(R.cells, R.alts[k], d[0], d[1], R.tuning.length);
    if (!a) return say('No se puede mover más hacia allá: alguna nota se saldría del brazo.');
    R.alts[k] = a; lastKey = ''; done(); render();
    if (!playing) { const c = RF.altCells(R.cells, a, R.tuning.length).cells, T = RF.onsets(c); if (T.length) sound(Object.fromEntries(R.tuning.map((_, s) => [s, c[T[0] + ',' + s]]).filter((x) => x[1] != null))); }
  }
  function altNew() {
    if (rec) return;
    if (!RF.onsets(R.cells).length) return say('Primero ponle ritmo al riff: grábalo en el paso 2 o escríbelo en el paso 3.');
    if (R.alts.length >= RF.MAXALTS) return say('Un riff puede tener hasta ' + (RF.MAXALTS + 1) + ' posiciones.');
    R.alts.push({ df: 0, ds: 0 }); done(); render();
    say('Posición ' + (R.alts.length + 1) + ' agregada: empieza igual a la primera. Muévela con sus botones, o toca una nota y escribe otro traste.');
  }

  // ---------- oír la toma tal cual: los toques como se grabaron, sin ajustar ----------
  function stopTake() { takeNodes.forEach((o) => { try { o.stop(); } catch (e) {} }); takeNodes = []; clearTimeout(takeTimer); if (!closed) $('ptake').textContent = '▶ Oír mi toma tal cual'; }
  function playTake() {
    if (takeNodes.length) return stopTake();
    const T = R.take;
    if (!T || !T.times.length) return say('Todavía no hay ninguna toma grabada.');
    if (rec) return;
    stop(); if (!ensureAc()) return;
    const at0 = ac.currentTime + 0.15, beat = T.beatMs / 1000, end = Math.max(...T.times) / 1000 + beat;
    for (let b = 0; b * beat <= end; b++) takeNodes.push(clickAt(at0 + b * beat, b % 4 === 0, 0.45));
    T.times.forEach((ms) => takeNodes.push(guideAt(at0 + Math.max(0, ms - (P.cal || 0)) / 1000, 0.5)));
    $('ptake').textContent = '■ Parar'; takeTimer = setTimeout(stopTake, (end + 0.4) * 1000);
  }

  // ---------- grabar: solo se guarda el momento de cada toque ----------
  async function recStart(calib) {
    const ord = order(), one = !calib && drum && trk >= 0;
    if (!calib && !one && !ord.length) return say(drum ? 'Primero escribe los golpes en el paso 1, o elige una pieza en "Qué se graba" para grabarla sola.' : 'Primero escribe las pisadas en el paso 1.');
    stop();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    ensureAc();
    if (ac && ac.state !== 'running') await Promise.race([ac.resume().catch(() => {}), new Promise((r) => setTimeout(r, 300))]);
    if (closed || rec) return;
    const beat = 60 / R.tempo, lead = 0.25, lat = ac ? ac.outputLatency || ac.baseLatency || 0 : 0;
    rec = { ord, beat, lat, sx: beat * 250, multi: P.multi, L: R.bars * 16 * beat * 250, a0: ac ? ac.currentTime + lead : 0, p0: performance.now() + (lead + lat) * 1000, zero: 0, next: 0, times: [], k: 0, c: 0, txt: '', timer: 0, lost: !acOn(), clock: {}, trk: one ? trk : -1, v: one ? trkHit() : 0, back: null, nc: 0, n16: R.bars * 16, calib: !!calib, cal: calib ? 0 : P.cal || 0 };
    if (calib) rec.multi = false;
    // Una pieza sola: mientras se graba suenan las demás como ya están en el resultado, en vuelta.
    if (one && P.back) { const B = {}; RF.cellsToNotes(R.cells).forEach((q) => { if (q.s !== trk && q.s < R.tuning.length && q.p < rec.n16) (B[q.p] = B[q.p] || []).push([R.tuning[q.s], q.f]); }); if (Object.keys(B).length) rec.back = B; }
    rec.zero = rec.p0 + COUNT * beat * 1000;
    rec.timer = setInterval(recTick, 40);
    root.classList.add('rec'); $('rec').textContent = calib ? 'Cancelar' : 'Terminar';
    recTick();
  }
  // Cada 40 ms: programa el clic por adelantado en el reloj del audio y pone el texto de la zona. Aquí no se analiza nada.
  function recTick() {
    if (!rec) return;
    // El clic va en el reloj del audio. Si el audio se detuvo (o su reloj se paró), al regresar se vuelve a amarrar al reloj
    // de la página, que es con el que se miden los toques: el clic sigue en su lugar y los tiempos que pasaron ya no suenan.
    if (!acOn()) { rec.lost = true; ensureAc(); }
    else if (stalled(rec.clock, 10)) rec.lost = true;
    else {
      const cb = rec.beat / 4, z = () => rec.a0 + COUNT * rec.beat; // z: el primer tiempo de la grabación en el reloj del audio
      if (rec.lost) { rec.lost = false; rec.a0 = ac.currentTime + (rec.p0 - rec.lat * 1000 - performance.now()) / 1000; rec.next = Math.max(rec.next, Math.ceil((ac.currentTime + 0.02 - rec.a0) / rec.beat)); rec.nc = Math.max(rec.nc, Math.ceil((ac.currentTime + 0.02 - z()) / cb)); }
      while (rec.a0 + rec.next * rec.beat < ac.currentTime + 0.3) { clickAt(rec.a0 + rec.next * rec.beat, rec.next % 4 === 0); rec.next++; }
      if (rec.back) while (z() + rec.nc * cb < ac.currentTime + 0.3) { const h = rec.back[rec.nc % rec.n16]; if (h) playDrum(h, z() + rec.nc * cb); rec.nc++; }
    }
    const t = performance.now(), b = Math.floor((t - rec.p0) / (rec.beat * 1000)), rel = t - rec.zero, n = rec.times.length;
    let txt;
    if (b < 0) txt = 'Prepárate';
    else if (b < COUNT) txt = 'Cuenta: ' + (b + 1);
    else if (rec.calib) {
      if (b >= COUNT + CALBEATS + 1) return recEnd(); // los tiempos a tocar y uno de margen
      txt = `Toca junto con el clic: ${Math.min(n, CALBEATS)} de ${CALBEATS}`;
    } else if (rec.multi) {
      const k = Math.floor((rel + rec.sx / 2) / rec.L);
      if (k >= MAXPASS) return recEnd();
      txt = `Vuelta ${k + 1} · toques grabados: ${n}`;
    } else {
      if (n && rel - rec.times[n - 1] > 6 * rec.beat * 1000) return recEnd(); // una toma: acaba tras compás y medio sin toques (un silencio de un compás entero no la corta)
      if (b >= COUNT + 4 * MAXBARS) return recEnd();
      txt = `Toques grabados: ${n}`;
    }
    if (txt !== rec.txt) { rec.txt = txt; $('tapz').textContent = txt; }
  }
  function tap(ts) {
    if (!rec) return;
    if (!acOn()) ensureAc(); // un toque es un gesto del usuario: es cuando el navegador sí deja reactivar el audio
    const t0 = performance.now(), t = ts > 0 && Math.abs(ts - t0) < 500 ? ts : t0, rel = t - rec.zero; // el momento del toque, no el de cuando se atendió
    if (rec.calib) { if (rel < -rec.beat * 500) return say('Espera a que termine la cuenta de 4.'); rec.times.push(rel); const zc = $('tapz'); zc.classList.add('tapped'); setTimeout(() => zc.classList.remove('tapped'), 80); return; }
    // Un primer toque algo adelantado sí cuenta (cae en el primer tiempo); solo se rechaza el que viene una casilla entera antes.
    if (rel - rec.cal < -rec.sx) return say('Espera a que termine la cuenta de 4.');
    if (rec.trk >= 0) { if (P.fb !== 'nada') hit(rec.trk, rec.v); } // una pieza sola: suena esa pieza
    else if (P.fb === 'guia') { if (acOn()) guideAt(ac.currentTime); }
    else if (P.fb === 'escrito') {
      let i = rec.times.length;
      if (rec.multi) { const k = Math.floor((rel + rec.sx / 2) / rec.L); if (k !== rec.k) { rec.k = k; rec.c = 0; } i = rec.c++; }
      sound(R.steps[rec.ord[Math.min(i, rec.ord.length - 1)]]);
    }
    rec.times.push(rel);
    const z = $('tapz'); z.classList.add('tapped'); setTimeout(() => z.classList.remove('tapped'), 80);
  }
  function recEnd(cancel) {
    const r = rec; if (!r) return;
    clearInterval(r.timer); rec = null;
    root.classList.remove('rec');
    if (closed) return;
    $('rec').textContent = '● Grabar ritmo'; $('tapz').textContent = TAPTXT;
    if (r.calib) {
      if (cancel) return say('Calibración cancelada; no se cambió nada.');
      const c = RF.calibrate(r.times, r.beat * 1000);
      if (c == null) return say('No se pudo calibrar: toca los ' + CALBEATS + ' tiempos junto con el clic, parejo, e inténtalo otra vez.');
      P.cal = c; savePrefs(); controls();
      return say(c === 0 ? 'Listo: este aparato no trae retraso.' : 'Listo: en este aparato tus toques llegan ' + Math.abs(c) + ' ms ' + (c > 0 ? 'tarde' : 'antes') + '. Ya se descuenta en cada grabación.');
    }
    if (cancel) return say('Grabación cancelada; no se cambió nada.');
    if (!r.times.length) return say('No hubo toques; no se cambió nada.');
    R.take = { times: r.times.map(Math.round), beatMs: r.beat * 1000 };
    if (r.trk >= 0) { R.take.s = r.trk; R.take.v = r.v; }
    R.grid = 0; // toma nueva: la cuadrícula se vuelve a elegir sola
    analyze();
  }
  // El análisis de la toma está en riff.js; aquí solo se aplica su resultado.
  function analyze(pick, quiet) {
    const T = R.take; if (!T) return false;
    if (T.s != null) { // la toma fue de una pieza sola (batería): solo cambia esa pieza
      const one = RF.analyzeTrack({ times: T.times, beatMs: T.beatMs, bars: R.bars, multi: P.multi, pick, s: T.s, v: T.v, cells: R.cells, strings: R.tuning.length, cal: P.cal || 0, grid: R.grid || 0 });
      if (!one) return false;
      R.cells = one.cells; R.tsig = sig(); R.bars = one.bars; R.div = R.grid === 16 ? 16 : one.div; R.passes = one.passes; R.best = one.best; R.pick = one.pick; R.log = { off: one.off };
      if (!quiet) { cur.g = 't'; cur.p = 0; cur.s = T.s; }
      done(); controls(); render();
      if (!quiet) say((P.multi && one.passes.length > 1 ? 'Listo: de ' + one.passes.length + ' vueltas usé la ' + (one.pick + 1) + (one.pick === one.best ? ', la más parecida a las demás' : '') + '. ' : 'Listo. ') + rowName(R.tuning, T.s) + ' quedó con ' + one.used + (one.used === 1 ? ' golpe' : ' golpes') + '; las demás piezas no cambiaron.' + (one.tie ? TIEMSG : ''));
      return true;
    }
    const a = RF.analyzeTake({ times: T.times, beatMs: T.beatMs, bars: R.bars, multi: P.multi, pick, steps: R.steps, hand: R.hand, strings: R.tuning.length, cal: P.cal || 0, grid: R.grid || 0 });
    if (!a) return false;
    R.steps = a.steps; R.hand = a.hand; R.cells = a.cells; R.tsig = sig(); R.bars = a.bars; R.div = R.grid === 16 ? 16 : a.div; R.passes = a.passes; R.best = a.best; R.pick = a.pick; R.log = { off: a.off };
    if (!quiet) { cur.g = 't'; cur.p = 0; }
    done(); controls(); render();
    if (quiet) return true;
    say((P.multi && a.passes.length > 1 ? 'Listo: de ' + a.passes.length + ' vueltas usé la ' + (a.pick + 1) + (a.pick === a.best ? ', la más parecida a las demás' : '') + '.' : 'Listo.')
      + ' El riff quedó con ' + a.used + ' notas'
      + (a.cycle ? '; tocaste el riff ' + a.cycle + ' veces seguidas, así que repetí las ' + a.written + ' pisadas en orden.' : a.extra ? '; había ' + a.written + ' pisadas escritas y agregué ' + a.extra + ' repitiendo la última.' : a.used < a.written ? '; se usaron las primeras ' + a.used + ' de tus ' + a.written + ' pisadas.' : '.') + (pick == null && a.tie ? TIEMSG : ''));
    return true;
  }

  // ---------- editar las pisadas por columna o por tramo ----------
  function commitSteps() {
    while (R.steps.length && !Object.keys(R.steps[R.steps.length - 1]).length) R.steps.pop();
    R.hand = R.steps.length; lastKey = '';
    if (sel && sel.g === 's') { if (sel.a >= R.steps.length) sel = null; else sel.b = Math.min(sel.b, R.steps.length - 1); }
    if (stepsChanged()) return;
    done(); controls(); render();
  }
  function stepOp(op) {
    if (rec) return;
    const n = R.steps.length; let a, b;
    const ss = sel && sel.g === 's' ? sel : null;
    if (ss) ({ a, b } = ss);
    else { if (cur.g !== 's' || cur.p >= n) return say('Primero toca una casilla de la pisada (paso 1) donde quieres hacer el cambio, o selecciona un tramo.'); a = b = cur.p; }
    if (op === 'ins') { if (n >= RF.MAXCOLS) return say(COLMSG); R.steps.splice(a, 0, {}); if (ss) sel = { g: 's', a: a + 1, b: b + 1 }; cur.g = 's'; cur.p = a; }
    else if (op === 'del') { R.steps.splice(a, b - a + 1); sel = null; }
    else { if (a + op < 0 || b + op >= RF.MAXCOLS) return; const m = RF.movedSteps(R.steps, a, b, op); R.steps = m.steps; if (ss) sel = { g: 's', a: m.a, b: m.b }; cur.g = 's'; cur.p = m.a; }
    commitSteps();
  }
  // Selección y arrastre con el mouse (o el dedo), igual en las pisadas ('s') y en el resultado ('t').
  const G = {
    s: { n: () => R.steps.length, get: () => R.steps.map((x) => ({ ...x })), set: (a) => { R.steps = a; }, pad: 8, commit: commitSteps,
      col: (e) => { const g = $('steps').firstElementChild; return g ? Math.floor((e.clientX - g.getBoundingClientRect().left - labW(R.tuning)) / 38) : null; } },
    t: { n: () => R.bars * R.div, get: () => RF.tcols(R.cells, R.bars, R.div), set: (a) => { R.cells = RF.tset(R.cells, a, R.bars, R.div); }, pad: 0, commit: () => { done(); render(); },
      col: (e) => { const el = document.elementFromPoint(e.clientX, e.clientY), h = el && el.closest('#re-tab [data-p]'); return h ? Math.round(+h.dataset.p / inc()) : null; } },
  };
  function onDown(e) {
    if (rec || e.button > 0 || !(e.target instanceof Element)) return;
    const h = e.target.closest('#re-steps .bt, #re-tab .bt'), c = h ? null : e.target.closest('#re-steps .c.has, #re-tab .c.has');
    if (!h && !c) return;
    const g = (h || c).closest('#re-steps') ? 's' : 't', A = G[g], n = A.n();
    if (!n) return;
    const i = Math.max(0, Math.min(n - 1, g === 's' ? +(h ? h.dataset.i : c.dataset.p) : Math.round(+(h || c).dataset.p / inc())));
    if (h) e.preventDefault();
    if (inSel(g, i)) drag = { g, mode: 'move', start: i, orig: A.get(), a: sel.a, b: sel.b, d: 0, moved: false, prev: sel };
    else if (h) { drag = { g, mode: 'sel', start: i }; sel = { g, a: i, b: i }; render(); }
    else drag = { g, mode: 'move', start: i, orig: A.get(), a: i, b: i, d: 0, moved: false, prev: null, single: true }; // arrastrar una nota o pisada directo
    root.classList.add('drag');
  }
  function onMove(e) {
    if (!drag) return;
    const A = G[drag.g], j = A.col(e);
    if (j == null) return;
    if (drag.mode === 'sel') {
      const k = Math.max(0, Math.min(A.n() - 1, j)), a = Math.min(drag.start, k), b = Math.max(drag.start, k);
      if (a !== sel.a || b !== sel.b) { sel = { g: drag.g, a, b }; render(); }
    } else {
      const top = Math.min(drag.orig.length - 1 - drag.b + A.pad, RF.MAXCOLS - 1 - drag.b), d = Math.max(-drag.a, Math.min(top, j - drag.start));
      if (d !== drag.d) {
        drag.d = d; drag.moved = true;
        const m = RF.movedSteps(drag.orig, drag.a, drag.b, d); A.set(m.steps); sel = { g: drag.g, a: m.a, b: m.b };
        if (drag.g === 's') { cur.g = 's'; cur.p = m.a; }
        render();
      }
    }
  }
  function endDrag(cancel) {
    if (!drag) return;
    const dr = drag; drag = null; root.classList.remove('drag');
    if (dr.mode !== 'move' || !dr.moved) return;
    if (cancel) { G[dr.g].set(dr.orig); sel = dr.prev; }
    else if (dr.single) sel = null;
    justDragged = performance.now();
    G[dr.g].commit();
  }
  const onUp = () => endDrag(false), onCancel = () => endDrag(true);

  // ---------- copiar y pegar ----------
  // Se copia una columna entera (pisada o casilla de tiempo), un tramo seleccionado, o una sola nota.
  function colOf(g) {
    if (sel && sel.g === g) return { a: sel.a, b: Math.min(sel.b, G[g].n() - 1) };
    if (cur.g !== g) return null;
    const c = g === 's' ? cur.p : Math.round(cur.p / inc());
    return { a: c, b: c };
  }
  function copy(g, noteOnly) {
    if (rec) return;
    if (noteOnly || g === 'a') {
      if (cur.g !== g || val() == null) return say('Pon el cursor sobre la nota que quieres copiar.');
      clip = { note: +val() }; return say('Copiada la nota ' + clip.note + '. Toca la casilla destino y dale a "Pegar aquí".');
    }
    const r = colOf(g);
    if (!r || r.a >= G[g].n()) return say('Toca una casilla de lo que quieres copiar, o selecciona un tramo arrastrando sobre los números.');
    clip = { cols: G[g].get().slice(r.a, r.b + 1) };
    say('Copiado: ' + clip.cols.length + (g === 's' ? ' pisada(s).' : ' casilla(s) de tiempo.') + ' Toca la casilla destino y dale a "Pegar aquí".');
  }
  function paste(g) {
    if (rec) return;
    if (!clip) return say('Todavía no has copiado nada.');
    if (clip.note != null) { if (cur.g !== g) return say('Toca la casilla donde quieres pegar la nota.'); lastKey = ''; return setFret(clip.note); }
    if (g === 'a') return say('En otra posición solo se pega una nota suelta: cópiala con "Copiar solo la nota".');
    const r = colOf(g);
    if (!r) return say('Toca la casilla donde quieres pegar.');
    const A = G[g], n = R.tuning.length;
    // lo copiado puede venir de un riff con más cuerdas: solo entran las de esta afinación
    const cols = clip.cols.map((x) => { const o = {}; for (const k in x) if (+k < n) o[k] = x[k]; return o; });
    if (g === 's' && Math.max(R.steps.length, r.a) + cols.length > RF.MAXCOLS) return say(COLMSG);
    if (g === 's' && RF.stepCount(R.steps) + RF.stepCount(cols) > R.bars * 16) return say(MAXMSG);
    const m = RF.pasteCols(g, A.get(), r.a, cols); A.set(m.arr);
    if (g === 's') { sel = { g, a: r.a, b: r.a + cols.length - 1 }; cur.g = 's'; cur.p = r.a; }
    else {
      if (m.fit) sel = { g, a: r.a, b: r.a + m.fit - 1 };
      if (m.fit < cols.length) say('Solo cupieron ' + m.fit + ' de ' + cols.length + ' casillas antes del final del riff.');
    }
    A.commit();
  }
  // Recorre todas las notas; con un tramo seleccionado en el resultado, solo ese tramo.
  function shift(d) { if (rec || !d) return; R.cells = RF.shiftCells(R.cells, d, R.bars); done(); render(); }
  function nudge(d) {
    if (rec) return;
    if (!(sel && sel.g === 't')) return shift(d * inc());
    const cols = G.t.get(), dd = Math.max(-sel.a, Math.min(cols.length - 1 - sel.b, d));
    if (!dd) return;
    const m = RF.movedSteps(cols, sel.a, sel.b, dd); G.t.set(m.steps); sel = { g: 't', a: m.a, b: m.b }; G.t.commit();
  }

  // ---------- eventos ----------
  function onClick(e) {
    const c = e.target.closest('.c'); if (!c || rec || !c.dataset.g) return;
    if (performance.now() - justDragged < 80) return; // este clic es el final de un arrastre
    if (c.dataset.g === 'a') {
      sel = null; cur.g = 'a'; cur.k = +c.dataset.k; cur.p = +c.dataset.p; cur.s = +c.dataset.s; lastKey = '';
      const v = val(); if (v != null) hit(cur.s, v);
      return render();
    }
    const cg = c.dataset.g, cu = cg === 's' ? 1 : inc(), cm = G[cg].n() - 1;
    if (e.shiftKey && cur.g === cg && cm >= 0) { const x = Math.min(Math.round(cur.p / cu), cm), y = Math.min(Math.round(+c.dataset.p / cu), cm); sel = { g: cg, a: Math.min(x, y), b: Math.max(x, y) }; }
    else sel = null;
    cur.g = cg; cur.p = +c.dataset.p; cur.s = +c.dataset.s; lastKey = '';
    // Batería: tocar la casilla pone el golpe elegido; si ya tiene ese mismo, lo quita.
    if (drum && !e.shiftKey) { const b = brush === 4 && R.tuning[cur.s] !== 'HH' ? 1 : brush; return setFret(val() === b ? null : b); }
    if (cur.g === 's' && R.steps[cur.p] && Object.keys(R.steps[cur.p]).length) sound(R.steps[cur.p]);
    else { const v = val(); if (v != null) hit(cur.s, v); }
    render();
  }
  function onKey(e) {
    e.stopPropagation(); // mientras el editor está abierto, los atajos de la hoja no corren
    const field = e.target instanceof Element && e.target.matches('input,select');
    if ((e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && !rec && !field) {
      const k = e.key.toLowerCase(), g = sel ? sel.g : cur.g;
      if (k === 'c') { copy(g); e.preventDefault(); return; }
      if (k === 'v') { paste(g); e.preventDefault(); return; }
      if (k === 'z') { undo(); e.preventDefault(); return; }
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (rec) {
      if (e.key === 'Escape') recEnd(true);
      else if (e.key === 'Enter') recEnd();
      else if (!e.repeat && e.key !== 'Tab' && e.key !== 'Shift') tap(e.timeStamp);
      e.preventDefault(); return;
    }
    if (field) return;
    if (e.key === 'Escape' && sel) { sel = null; render(); e.preventDefault(); return; }
    const dp = cur.g === 's' ? 1 : inc(), maxP = cur.g === 's' ? R.steps.length : R.bars * 16 - inc(), n = R.tuning.length, k = e.key;
    if (k >= '0' && k <= '9' && k.length === 1) digit(+k);
    else if (k === 'ArrowRight') { cur.p = Math.min(cur.p + dp, maxP); lastKey = ''; render(); }
    else if (k === 'ArrowLeft') { cur.p = Math.max(cur.p - dp, 0); lastKey = ''; render(); }
    else if (k === 'ArrowUp') { cur.s = Math.min(cur.s + 1, n - 1); lastKey = ''; render(); }
    else if (k === 'ArrowDown') { cur.s = Math.max(cur.s - 1, 0); lastKey = ''; render(); }
    else if (k === 'Backspace' || k === 'Delete') setFret(null);
    else if (k === ' ') toggle();
    else return;
    e.preventDefault();
  }
  root.addEventListener('click', onClick);
  document.addEventListener('pointerdown', onDown); document.addEventListener('pointermove', onMove);
  document.addEventListener('pointerup', onUp); document.addEventListener('pointercancel', onCancel);
  document.addEventListener('keydown', onKey, true);
  $('done').onclick = () => close();
  $('undo').onclick = undo;
  $('pad').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || rec) return; if (b.dataset.f === 'del') setFret(null);
    else if (drum) { brush = +b.dataset.f; $('pad').innerHTML = padHTML(); } // solo elige el tipo: se pone al tocar una casilla
    else { lastKey = ''; setFret(+b.dataset.f); } });
  $('tapz').addEventListener('pointerdown', (e) => { e.preventDefault(); if (rec) tap(e.timeStamp); else say('Primero dale a "Grabar ritmo".'); });
  $('rec').onclick = () => (rec ? recEnd(rec.calib) : recStart());
  $('cal').onclick = () => { if (!rec) recStart(true); };
  $('cal0').onclick = () => { if (rec) return; P.cal = null; savePrefs(); controls(); say('Calibración quitada: las grabaciones ya no descuentan nada.'); };
  // Batería: la pieza que se graba sola, si suenan las demás, y llenarla con un patrón sin grabar.
  $('trk').onchange = (e) => { if (rec) { controls(); return; } const v = e.target.value === '' ? -1 : +e.target.value; trk = Number.isInteger(v) && v >= 0 && v < R.tuning.length ? v : -1; controls(); };
  $('back').onchange = (e) => { if (rec) { e.target.checked = P.back; return; } P.back = e.target.checked; savePrefs(); };
  $('fill').insertAdjacentHTML('beforeend', Object.entries(RF.FILLNAMES).map(([k, n]) => `<button type="button" data-pat="${esc(k)}">${esc(n)}</button>`).join(''));
  $('fill').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || rec || !drum) return;
    if (trk < 0) return say('Elige primero la pieza en "Qué se graba".');
    const pat = b.dataset.pat, v = trkHit(), was = JSON.stringify(R.cells);
    stop(); R.cells = RF.fillTrack(R.cells, trk, v, R.bars, pat);
    if (JSON.stringify(R.cells) === was) return say(pat === 'x' ? rowName(R.tuning, trk) + ' ya estaba sin golpes.' : rowName(R.tuning, trk) + ' ya estaba así.');
    R.take = null; R.passes = null; R.log = null; R.div = showDiv(R.div, R.cells); sel = null; cur.g = 't'; cur.p = 0; cur.s = trk;
    if (pat !== 'x') hit(trk, v);
    done(); controls(); render();
    say(pat === 'x' ? rowName(R.tuning, trk) + ' quedó sin golpes; las demás piezas no cambiaron.' : rowName(R.tuning, trk) + ': ' + RF.FILLNAMES[pat].toLowerCase() + ' en todos los compases; las demás piezas no cambiaron.');
  });
  $('play').onclick = () => hear(-1); $('hplay').onclick = () => hear(-1);
  $('anew').onclick = altNew;
  $('alts').addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || rec) return;
    if (b.dataset.aa) return altOp(+b.closest('.alt').dataset.k, b.dataset.aa);
    if (b.dataset.f != null) { if (b.dataset.f === 'del') setFret(null); else { lastKey = ''; setFret(+b.dataset.f); } }
  });
  $('hiv').onchange = (e) => { R.harm.iv = e.target.value; done(); renderHarm(); };
  $('hroot').onchange = (e) => { R.auto = false; R.harm.root = e.target.value; done(); renderHarm(); };
  $('hscale').onchange = (e) => { R.auto = false; R.harm.scale = e.target.value; done(); renderHarm(); };
  $('hmix').onchange = (e) => { P.mix = e.target.value; savePrefs(); };
  $('htab').addEventListener('click', (e) => { const c = e.target.closest('[data-hp]'); if (!c || rec) return; const v = HC[c.dataset.hp + ',' + c.dataset.hs]; if (v != null) hit(+c.dataset.hs, v); });
  $('cps').onclick = () => copy('s'); $('cpsn').onclick = () => copy('s', true); $('pss').onclick = () => paste('s');
  $('cpt').onclick = () => copy('t'); $('cptn').onclick = () => copy('t', true); $('pst').onclick = () => paste('t');
  $('sins').onclick = () => stepOp('ins'); $('sdel').onclick = () => stepOp('del'); $('sml').onclick = () => stepOp(-1); $('smr').onclick = () => stepOp(1);
  // Tap tempo: el tempo sale de la mediana de los últimos intervalos; una pausa de más de 2 s empieza de nuevo. Es tempo de práctica.
  $('tt').addEventListener('pointerdown', (e) => {
    e.preventDefault(); if (rec) return;
    const t = e.timeStamp > 0 ? e.timeStamp : performance.now();
    if (tt.length && t - tt[tt.length - 1] > 2000) tt = [];
    tt.push(t); if (tt.length > 8) tt.shift();
    if (tt.length >= 2) { if (playing) stop(); R.tempo = clampTempo(60000 / RF.median(tt.slice(1).map((x, i) => x - tt[i]))); $('tempo').value = R.tempo; }
    // El texto del botón no cambia: si creciera, en pantallas angostas saltaría de renglón bajo el dedo. El tempo se ve en su casilla.
    const b = $('tt'); b.classList.add('tapped'); setTimeout(() => b.classList.remove('tapped'), 80);
  });
  $('shl').onclick = () => nudge(-1); $('shr').onclick = () => nudge(1);
  $('sh0').onclick = () => { const ps = Object.keys(R.cells).map((k) => +k.split(',')[0]); if (ps.length) shift(-Math.min(...ps)); };
  $('fb').onchange = (e) => { P.fb = e.target.value; savePrefs(); };
  $('multi').onchange = (e) => { if (rec) { e.target.checked = P.multi; return; } P.multi = e.target.checked; savePrefs(); if (!(live() && analyze())) render(); };
  $('click').onchange = (e) => { P.click = e.target.checked; savePrefs(); };
  $('loop').onchange = (e) => { P.loop = e.target.checked; savePrefs(); };
  $('ptake').onclick = () => playTake();
  $('passes').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b && !rec) analyze(+b.dataset.i); });
  $('tempo').onchange = (e) => { R.tempo = clampTempo(e.target.value); e.target.value = R.tempo; if (playing) { stop(); start(); } };
  $('bars').onchange = (e) => {
    if (rec) { e.target.value = R.bars; return; }
    const v = +e.target.value; if (!RF.BARS.includes(v)) return;
    if (playing) stop();
    R.bars = v;
    if (P.multi && live() && analyze()) return;
    // las notas que quedan fuera de la nueva duración se quitan (se pueden regresar con deshacer)
    let cut = 0; for (const k of Object.keys(R.cells)) if (+k.split(',')[0] >= v * 16) { delete R.cells[k]; cut++; }
    done(); render();
    if (cut) say('Se quitaron ' + cut + ' nota(s) que quedaban fuera de la nueva duración. Deshacer las regresa.');
  };
  $('tun').onchange = (e) => {
    const t = (TUNINGS[kind] || [])[+e.target.value];
    if (rec || !t) return controls();
    if (playing) stop();
    R.tuning = t[1].slice(); done(); controls(); render();
  };
  $('div').onchange = (e) => {
    const d = +e.target.value;
    // Con la toma viva, cambiar las casillas vuelve a acomodar la toma en esa cuadrícula (corcheas o semicorcheas).
    if (!rec && live() && (d === 8 || d === 16)) {
      const was = R.grid; R.grid = d;
      if (analyze(R.pick, true)) return say(d === 8 ? 'La toma se volvió a acomodar en corcheas.' : 'La toma se volvió a acomodar en semicorcheas.');
      R.grid = was;
    }
    if (d === 8 && Object.keys(R.cells).some((k) => +k.split(',')[0] % 2)) { e.target.value = 16; return say('Hay notas en semicorcheas; bórralas antes de pasar a 8 casillas.'); }
    R.div = d === 16 ? 16 : 8; sel = null; done(); render();
  };
  // Deja el resultado vacío para grabar de nuevo. Las pisadas y las otras posiciones se quedan; la toma se olvida,
  // para que corregir una pisada no la vuelva a aplicar.
  $('reset').onclick = () => {
    if (rec) return;
    if (!Object.keys(R.cells).length) return say('Todavía no hay ritmo que borrar.');
    stop(); R.cells = {}; R.take = null; R.passes = null; R.log = null; sel = null; cur.g = 's'; cur.p = 0; done(); controls(); render();
    say('Se borró el ritmo. Las pisadas siguen en el paso 1: graba otra vez en el paso 2. "Deshacer" lo regresa.');
  };
  $('clear').onclick = () => { if (rec) return; stop(); R.cells = {}; R.steps = []; R.alts = []; R.hand = 0; R.log = null; R.take = null; R.passes = null; sel = null; cur.g = 's'; cur.p = 0; done(); controls(); render(); };

  function close() {
    if (closed) return;
    if (rec) recEnd(true);
    stop(); closed = true; clearTimeout(say.t);
    root.removeEventListener('click', onClick);
    document.removeEventListener('pointerdown', onDown); document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerup', onUp); document.removeEventListener('pointercancel', onCancel);
    document.removeEventListener('keydown', onKey, true);
    root.remove(); document.body.classList.remove('rfopen'); if (behind) behind.inert = false;
    if (ED === me) ED = null;
    if (onClose) onClose();
  }
  const me = { id: riff.id, close };
  ED = me;
  controls(); render();
  root.tabIndex = -1; root.focus();
  return me;
}
