// Riffs: forma del documento, limpieza al leer, análisis de la toma grabada, operaciones de la cuadrícula y segunda voz.
// Funciones puras: sin DOM y sin audio.
import { parseKey } from './theory.js';

// Escalas de la segunda voz, intervalos (en grados de la escala) y nombres de la tónica.
export const SCALES = { mayor: ['mayor', [0, 2, 4, 5, 7, 9, 11]], menor: ['menor natural', [0, 2, 3, 5, 7, 8, 10]], mix: ['mixolidia (acordes 7)', [0, 2, 4, 5, 7, 9, 10]], dor: ['dórica (acordes m7)', [0, 2, 3, 5, 7, 9, 10]], arm: ['menor armónica', [0, 2, 3, 5, 7, 8, 11]] };
export const HIV = { no: ['sin segunda voz', 0], '3u': ['tercera arriba', 2], '3d': ['tercera abajo', -2], '4u': ['cuarta arriba', 3], '5u': ['quinta arriba', 4], '6u': ['sexta arriba', 5], '6d': ['sexta abajo', -5], '8u': ['octava arriba', 7], '8d': ['octava abajo', -7] };
export const ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
export const BARS = [1, 2, 4, 8], MAXFRET = 24, MAXCOLS = 256, MAXSTEPS = 128, MAXALTS = 3;

// ---------- forma y limpieza ----------
// steps: las pisadas en orden, una por columna: {cuerda: traste}; {} es un hueco. La cuerda 0 es la más grave.
// notes: el resultado con tiempo: [{p, s, f}] con p en semicorcheas desde el inicio (16 por compás), s la cuerda y f el traste.
// En memoria el editor usa cells['<p>,<s>'] = f.
// alts: otras posiciones del mismo riff (la primera es el riff mismo). Comparten su ritmo y solo guardan dónde se pisa:
// {df, ds} es la misma figura movida df trastes y ds cuerdas; {steps} son pisadas escritas a mano, una por cada tiempo del riff.
const NOTE = /^[A-G][#b]?$/, isInt = Number.isInteger;
// ---------- batería ----------
// Un ritmo de batería es un riff con otra lectura de los mismos campos: tuning lleva las piezas (sus claves, de la más grave
// a la más aguda en la partitura) en lugar de las cuerdas, y el "traste" es el tipo de golpe: 1 normal, 2 acento,
// 3 fantasma (suave), 4 abierto (solo tiene sentido en el hi-hat). Lo demás (pisadas, resultado, grabar el ritmo) es igual.
// DRUMS[clave] = [nombre, lugar en el pentagrama (0 es la línea de abajo; cada paso es media línea), cabeza de la nota
// ('x' platillos, 'o' tambores), nota de percusión General MIDI].
export const DRUMS = { HP: ['Pie', -1, 'x', 44], BD: ['Bombo', 1, 'o', 36], FT: ['Piso', 3, 'o', 41], SN: ['Tarola', 5, 'o', 38], T2: ['Tom 2', 6, 'o', 45], T1: ['Tom 1', 7, 'o', 48], RD: ['Ride', 8, 'x', 51], HH: ['Hi-hat', 9, 'x', 42], CR: ['Crash', 10, 'x', 49] };
export const KIT = ['HP', 'BD', 'FT', 'SN', 'T2', 'T1', 'RD', 'HH', 'CR'];
export const HITS = { 1: 'Golpe', 2: 'Acento (fuerte)', 3: 'Fantasma (suave)', 4: 'Abierto (hi-hat)' };
export const isKit = (t) => Array.isArray(t) && t.length > 0 && t.length <= KIT.length && t.every((c) => typeof c === 'string' && Object.hasOwn(DRUMS, c)) && new Set(t).size === t.length;
const hitOk = (f) => isInt(f) && f >= 1 && f <= 4;
// Los renglones con que se dibuja un ritmo, de arriba a abajo: uno por cada lugar del pentagrama, del crash al pedal.
// {pos, line (es una de las cinco líneas), s (la pieza que va ahí, como índice de tuning; -1 si ninguna)}.
export function drumRows(tuning) {
  const at = new Map((Array.isArray(tuning) ? tuning : []).map((c, s) => [Object.hasOwn(DRUMS, c) ? DRUMS[c][1] : null, s]));
  return Array.from({ length: 12 }, (_, i) => { const pos = 10 - i; return { pos, line: pos >= 0 && pos <= 8 && pos % 2 === 0, s: at.has(pos) ? at.get(pos) : -1 }; });
}
const fretOk = (f) => isInt(f) && f >= 0 && f <= MAXFRET;
export const notesToCells = (notes) => { const c = {}; for (const q of notes || []) c[q.p + ',' + q.s] = q.f; return c; };
export const cellsToNotes = (cells) => Object.keys(cells).map((k) => { const [p, s] = k.split(',').map(Number); return { p, s, f: cells[k] }; }).sort((a, b) => a.p - b.p || a.s - b.s);
export const stepCount = (steps) => steps.filter((s) => Object.keys(s).length).length;
// Un riff leído de la base lo pudo escribir cualquier integrante con la forma que quiera: aquí queda con la forma
// que la app espera, o null si no se puede usar. Solo salen los campos conocidos.
export function cleanRiff(x) {
  if (!x || typeof x !== 'object' || typeof x.inst !== 'string' || typeof x.name !== 'string') return null;
  const name = x.name.trim().slice(0, 40); if (!name) return null;
  const drum = isKit(x.tuning), ok = drum ? hitOk : fretOk;
  if (!drum && (!Array.isArray(x.tuning) || x.tuning.length < 4 || x.tuning.length > 7 || !x.tuning.every((s) => typeof s === 'string' && NOTE.test(s)))) return null;
  const tuning = x.tuning.slice(), n = tuning.length, bars = BARS.includes(x.bars) ? x.bars : 2, div = x.div === 16 ? 16 : 8;
  const steps = []; let full = 0;
  for (const st of Array.isArray(x.steps) ? x.steps.slice(0, MAXCOLS) : []) {
    const o = stepOf(st, n, ok);
    if (Object.keys(o).length && ++full > MAXSTEPS) break;
    steps.push(o);
  }
  while (steps.length && !Object.keys(steps[steps.length - 1]).length) steps.pop();
  const cells = {};
  for (const q of Array.isArray(x.notes) ? x.notes.slice(0, 4096) : []) if (q && typeof q === 'object' && isInt(q.p) && q.p >= 0 && q.p < bars * 16 && isInt(q.s) && q.s >= 0 && q.s < n && ok(q.f)) cells[q.p + ',' + q.s] = q.f;
  const out = { id: x.id, inst: x.inst, name, order: Number.isFinite(x.order) ? x.order : 0, tuning, bars, div, steps, notes: cellsToNotes(cells),
    updatedBy: typeof x.updatedBy === 'string' ? x.updatedBy : '', updatedAt: Number.isFinite(x.updatedAt) ? x.updatedAt : 0 };
  if (drum) return out; // un ritmo de batería no tiene tono: ni segunda voz, ni otras posiciones, ni deuda con la canción
  const h = x.harm;
  if (h && typeof h === 'object' && typeof h.iv === 'string' && h.iv !== 'no' && Object.hasOwn(HIV, h.iv) && ROOTS.includes(h.root) && typeof h.scale === 'string' && Object.hasOwn(SCALES, h.scale)) out.harm = { iv: h.iv, root: h.root, scale: h.scale };
  const altsOf = (list) => {
    const alts = [];
    for (const a of Array.isArray(list) ? list.slice(0, 64) : []) {
      if (!a || typeof a !== 'object' || alts.length >= MAXALTS) continue;
      if (Object.hasOwn(a, 'steps')) alts.push({ steps: (Array.isArray(a.steps) ? a.steps.slice(0, MAXCOLS) : []).map((st) => stepOf(st, n)) });
      else alts.push({ df: isInt(a.df) && Math.abs(a.df) <= MAXFRET ? a.df : 0, ds: isInt(a.ds) && Math.abs(a.ds) < n ? a.ds : 0 });
    }
    return alts;
  };
  const alts = altsOf(x.alts);
  if (alts.length) out.alts = alts;
  if (lagOf(x.lag)) out.lag = x.lag;
  // La tablatura guardada para regresar tras un cambio de cuerdas: con la misma limpieza que el riff.
  const b = x.back;
  if (b && typeof b === 'object' && isInt(b.n) && b.n !== 0 && Math.abs(b.n) <= 48 && Array.isArray(b.steps) && Array.isArray(b.notes)) {
    const bc = {};
    for (const q of b.notes.slice(0, 4096)) if (q && typeof q === 'object' && isInt(q.p) && q.p >= 0 && q.p < bars * 16 && isInt(q.s) && q.s >= 0 && q.s < n && fretOk(q.f)) bc[q.p + ',' + q.s] = q.f;
    out.back = { n: b.n, steps: b.steps.slice(0, MAXCOLS).map((st) => stepOf(st, n)), notes: cellsToNotes(bc) };
    const ba = altsOf(b.alts); if (ba.length) out.back.alts = ba;
  }
  return out;
}
// Una pisada con solo las cuerdas que existen y trastes válidos.
function stepOf(st, n, ok = fretOk) { const o = {}; if (st && typeof st === 'object') for (let s = 0; s < n; s++) if (Object.hasOwn(st, s) && ok(st[s])) o[s] = st[s]; return o; }
// Nombre para un riff nuevo: RIFF A, RIFF B... el primero que no esté en uso.
export function riffName(used, word = 'RIFF') {
  const u = new Set((used || []).map((x) => String(x).trim().toUpperCase()));
  for (let i = 0; i < 26; i++) { const nm = word + ' ' + String.fromCharCode(65 + i); if (!u.has(nm)) return nm; }
  for (let i = 27; ; i++) if (!u.has(word + ' ' + i)) return word + ' ' + i;
}

// Nombre para la copia de un riff: el mismo con el siguiente número que no esté en uso, sin pasar de 40 letras.
export function copyName(name, used) {
  const u = new Set((used || []).map((x) => String(x).trim().toUpperCase())), m = /^(.*?)\s+(\d+)$/.exec(String(name).trim()), base = m ? m[1] : String(name).trim();
  for (let i = m ? +m[2] + 1 : 2; ; i++) { const nm = base.slice(0, 40 - (' ' + i).length).trimEnd() + ' ' + i; if (!u.has(nm.toUpperCase())) return nm; }
}

// ---------- el ritmo que ya tiene el resultado ----------
// Los tiempos donde suena algo, en orden.
export const onsets = (cells) => [...new Set(Object.keys(cells || {}).map((k) => +k.split(',')[0]))].sort((a, b) => a - b);
const fullSteps = (steps, strings) => (Array.isArray(steps) ? steps : []).map((st) => stepOf(st, strings)).filter((st) => Object.keys(st).length);
const colAt = (cells, p, strings) => { const o = {}; for (let s = 0; s < strings; s++) if (cells[p + ',' + s] != null) o[s] = cells[p + ',' + s]; return o; };
const sameStep = (a, b) => { const ka = Object.keys(a); return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k]); };
// Si el resultado es las pisadas puestas en orden, una por tiempo, regresa esos tiempos; si no (se corrigió a mano), null.
// Sirve para que, al cambiar una pisada de un riff ya guardado, el resultado la siga sin volver a grabar.
export function stepsRhythm(steps, cells, strings) {
  const F = fullSteps(steps, strings), T = onsets(cells);
  if (!T.length || T.length > F.length) return null;
  return T.every((p, j) => sameStep(F[j], colAt(cells, p, strings))) ? T : null;
}
// Las pisadas puestas en esos tiempos, en orden. Las que sobran no tienen tiempo y no salen.
export function placeSteps(steps, times, strings) {
  const cells = {};
  fullSteps(steps, strings).slice(0, (times || []).length).forEach((st, j) => { for (const k in st) cells[times[j] + ',' + k] = st[k]; });
  return cells;
}

// ---------- otras posiciones del mismo riff ----------
// Las notas de una posición: {cells, miss}. miss cuenta las que se salen del brazo al mover la figura.
export function altCells(cells, alt, strings) {
  const out = {}; let miss = 0;
  if (alt && Array.isArray(alt.steps)) {
    // a mano: la pisada i va en el tiempo i del riff; donde el riff tiene un tiempo de más, suenan sus propias notas
    onsets(cells).forEach((p, i) => { const st = i < alt.steps.length ? stepOf(alt.steps[i], strings) : colAt(cells, p, strings); for (const k in st) out[p + ',' + k] = st[k]; });
    return { cells: out, miss };
  }
  const df = alt && isInt(alt.df) ? alt.df : 0, ds = alt && isInt(alt.ds) ? alt.ds : 0;
  for (const q of cellsToNotes(cells || {})) {
    if (q.s >= strings) continue;
    const s = q.s + ds, f = q.f + df;
    if (s < 0 || s >= strings || !fretOk(f)) miss++; else out[q.p + ',' + s] = f;
  }
  return { cells: out, miss };
}
// Escribir (o borrar, con f null) una nota en el tiempo i de una posición: queda escrita a mano, con todo lo demás donde estaba.
export function altSet(cells, alt, i, s, f, strings) {
  const T = onsets(cells);
  if (!isInt(i) || i < 0 || i >= T.length || !isInt(s) || s < 0 || s >= strings || (f != null && !fretOk(f))) return null;
  const now = altCells(cells, alt, strings).cells, steps = T.map((p) => colAt(now, p, strings));
  if (f == null) delete steps[i][s]; else steps[i][s] = f;
  return { steps };
}
// Mover una posición entera df trastes y ds cuerdas. null si alguna nota se saldría del brazo.
export function altMove(cells, alt, df, ds, strings) {
  if (alt && Array.isArray(alt.steps)) {
    const steps = [];
    for (const st of alt.steps) {
      const o = {};
      for (const k in stepOf(st, strings)) { const s = +k + ds, f = st[k] + df; if (s < 0 || s >= strings || !fretOk(f)) return null; o[s] = f; }
      steps.push(o);
    }
    return { steps };
  }
  const to = { df: (alt && isInt(alt.df) ? alt.df : 0) + df, ds: (alt && isInt(alt.ds) ? alt.ds : 0) + ds };
  if (Math.abs(to.df) > MAXFRET || Math.abs(to.ds) >= strings) return null;
  return altCells(cells, to, strings).miss > altCells(cells, alt, strings).miss ? null : to;
}
export function altLabel(alt) {
  if (alt && Array.isArray(alt.steps)) return 'escrita a mano';
  const df = alt && isInt(alt.df) ? alt.df : 0, ds = alt && isInt(alt.ds) ? alt.ds : 0, out = [];
  if (df) out.push(Math.abs(df) + (Math.abs(df) === 1 ? ' traste ' : ' trastes ') + (df > 0 ? 'arriba' : 'abajo'));
  if (ds) out.push(Math.abs(ds) + (Math.abs(ds) === 1 ? ' cuerda ' : ' cuerdas ') + (ds > 0 ? 'hacia las agudas' : 'hacia las graves'));
  return out.join(', ') || 'igual a la posición 1';
}

// ---------- análisis de la toma grabada ----------
export const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// Toques (ms desde el inicio de la vuelta) a casillas de semicorchea, sin dos notas en la misma casilla.
export function quantize(ts, sx) {
  const pos = [], fr = [];
  ts.forEach((ms) => {
    const v = ms / sx, n = pos.length; let p = Math.max(0, Math.floor(v + 0.5));
    if (n && p <= pos[n - 1]) {
      // dos toques en la misma casilla: si el anterior se había redondeado hacia arriba y hay lugar, ese se regresa una; si no, este se recorre
      if (p === pos[n - 1] && fr[n - 1] < 0 && pos[n - 1] >= 1 && (n < 2 || pos[n - 2] < pos[n - 1] - 1)) { pos[n - 1]--; fr[n - 1] += 1; }
      else p = pos[n - 1] + 1;
    }
    pos.push(p); fr.push(v - p);
  });
  return pos;
}
const MAXBARS = 8;
const filled = (steps) => steps.map((s, i) => (Object.keys(s).length ? i : -1)).filter((i) => i >= 0);
// De los toques grabados (ms desde el primer tiempo) y las pisadas escritas sale el riff con tiempo.
// steps se corta primero a `hand` (las escritas a mano): las que agregó un análisis anterior no cuentan.
// multi: la toma son varias vueltas del riff y se usa la más parecida a las demás (o la que diga pick).
// El retraso de un aparato: los toques dados sobre el clic (ms desde un tiempo cualquiera) dicen cuánto llegan tarde, o antes,
// en promedio. Es lo que el aparato tarda entre el toque y el sonido más la costumbre de quien toca; se resta de cada toma.
// null si son muy pocos toques o si no iban con el clic.
const calOf = (v) => (Number.isFinite(v) && Math.abs(v) <= 500 ? v : 0);
export function calibrate(times, beatMs) {
  const ts = Array.isArray(times) ? times.filter(Number.isFinite) : [];
  if (ts.length < 6 || !(beatMs > 0)) return null;
  let C = 0, S = 0;
  ts.forEach((t) => { const a = 2 * Math.PI * t / beatMs; C += Math.cos(a); S += Math.sin(a); });
  if (Math.hypot(C, S) / ts.length < 0.8) return null;
  return calOf(Math.round(Math.atan2(S, C) / (2 * Math.PI) * beatMs)) || 0;
}
// ¿La toma necesita semicorcheas, o es de corcheas tocadas chuecas? Un toque que cae más cerca de una semicorchea impar que
// de una corchea cuenta a favor de las semicorcheas, y cuenta más mientras más limpio toca quien grabó (su error se mide en
// la misma toma). Tiene que juntarse más de FINE por toque: uno que apenas pasó de la mitad no basta, uno claro entre ocho sí.
const FINE = 0.3, MINJ = 0.0064; // MINJ: error mínimo que se le supone a cualquiera, en casillas al cuadrado (0.08 de casilla)
function fineGrid(times, sx) {
  let sse = 0; const far = [];
  times.forEach((t) => { const v = t / sx, r = v - Math.round(v), d8 = Math.abs(v - 2 * Math.round(v / 2)); sse += r * r; if (d8 > 0.5) far.push(d8); });
  // Dos toques seguidos que caerían en la misma corchea son dos notas juntas: eso solo cabe en semicorcheas.
  if (times.some((t, i) => i > 0 && Math.round(t / (2 * sx)) === Math.round(times[i - 1] / (2 * sx)))) return true;
  const s2 = Math.max(sse / times.length, MINJ);
  return far.reduce((acc, d8) => acc + (2 * d8 - 1) / (2 * s2), 0) > FINE * times.length;
}
// Los toques de una toma, ya en casillas: {passes, best, use, taps, off, tie, coarse}. Lo comparten el riff entero y la pista
// sola de batería. cal: el retraso calibrado del aparato; grid: 8 o 16 para forzar la cuadrícula (si no, se elige sola);
// want: cuántos toques se esperaban (las pisadas escritas), para desempatar entre vueltas.
function takePasses(raw, beatMs, bars, multi, pick, { cal, grid, want } = {}) {
  const sx = beatMs / 4, c0 = calOf(cal), base = raw.map((t) => t - c0);
  // 1. Desfase parejo: si casi todos los toques caen igual de tarde (o antes) respecto a la cuadrícula, se compensa.
  let C = 0, S = 0;
  base.forEach((t) => { const a = 2 * Math.PI * (((t % sx) + sx) % sx) / sx; C += Math.cos(a); S += Math.sin(a); });
  const off = base.length >= 4 && Math.hypot(C, S) / base.length > 0.5 ? Math.atan2(S, C) / (2 * Math.PI) * sx : 0;
  const times = base.map((t) => t - off);
  // 2. La cuadrícula: corcheas, salvo que la toma pida semicorcheas. Así un error normal de dedo no brinca de casilla.
  const coarse = grid === 8 ? true : grid === 16 ? false : !fineGrid(times, sx), g = coarse ? 2 : 1;
  const cellsOf = (ts) => quantize(ts, sx * g).map((x) => x * g);
  // 3. Cada vuelta del riff por separado, a casillas.
  let passes;
  if (multi) {
    const L = bars * 16, by = new Map(), half = sx * g / 2;
    // Un primer toque adelantado (antes de media casilla) es de la primera vuelta, no de una vuelta anterior.
    times.forEach((t) => { const k = Math.max(0, Math.floor((t + half) / (L * sx))); if (!by.has(k)) by.set(k, []); by.get(k).push(t - k * L * sx); });
    const all = [...by.entries()].sort((x, y) => x[0] - y[0]).map((e) => cellsOf(e[1]).filter((q) => q < L));
    const med = median(all.map((x) => x.length));
    passes = all.filter((x) => x.length >= Math.max(2, med * 0.6)); // fuera las vueltas a medias, como el último toque suelto
    if (!passes.length) passes = all;
  } else {
    const one = cellsOf(times), L = bars * 16, n = one.length;
    // El último toque dado antes de la barra final pero redondeado después de ella se queda en la última casilla: un error
    // de dedo no le agrega compases al riff. Uno dado ya después de la barra sí cuenta como del compás siguiente.
    if (n && one[n - 1] === L && times[n - 1] / sx < L && (n < 2 || one[n - 2] < L - 1)) one[n - 1] = L - 1;
    passes = [one.filter((q) => q < MAXBARS * 16)];
  }
  // 4. Se usa la vuelta más parecida a las demás (no un promedio), o la que se elija a mano. Si empatan (con dos vueltas
  // siempre empatan), va primero la que trae tantos toques como se esperaban, y luego la que se tocó antes.
  const dist = (x, y) => { const X = new Set(x), Y = new Set(y); let d = 0; X.forEach((q) => { if (!Y.has(q)) d++; }); Y.forEach((q) => { if (!X.has(q)) d++; }); return d; };
  const ds = passes.map((x) => passes.reduce((acc, y) => acc + dist(x, y), 0)), ok = (i) => (want > 0 && passes[i].length === want ? 0 : 1);
  let best = 0;
  passes.forEach((x, i) => { if (ds[i] < ds[best] || (ds[i] === ds[best] && ok(i) < ok(best))) best = i; });
  // tie: otra vuelta distinta quedó igual de bien y nada las separa; la elección fue por orden.
  const tie = passes.some((x, i) => i !== best && ds[i] === ds[best] && ok(i) === ok(best) && dist(x, passes[best]) > 0);
  const use = pick != null && passes[pick] ? pick : best;
  return { passes, best, use, taps: passes[use], off, tie, coarse };
}
export function analyzeTake({ times: raw, beatMs, bars, multi, pick, steps: given, hand, strings, cal, grid }) {
  if (!Array.isArray(raw) || !raw.length || !(beatMs > 0)) return null;
  const steps = (given || []).map((x) => ({ ...x }));
  if (!(hand >= 0) || hand > steps.length) hand = steps.length;
  steps.length = hand;
  const N = filled(steps).length; if (!N) return null;
  const { passes, best, use, taps, off, tie } = takePasses(raw, beatMs, bars, multi, pick, { cal, grid, want: N });
  // 5. Más toques que pisadas escritas: las que faltan se agregan repitiendo la última. Si los toques son exactamente el doble
  // (o el triple...) de las pisadas, se tocó el riff varias veces: entonces se repiten las pisadas en orden.
  // Sin pasar del máximo de columnas: lo que no cabe se queda sin pisada, en vez de que la limpieza al leer corte otras.
  const extra = Math.min(Math.max(0, MAXCOLS - steps.length), Math.max(0, taps.length - N)), first = filled(steps), last = steps[first[N - 1]];
  const cycle = N >= 2 && taps.length > N && taps.length % N === 0 ? taps.length / N : 0;
  for (let i = 0; i < extra; i++) steps.push({ ...(cycle ? steps[first[i % N]] : last) });
  const ord = filled(steps), cells = {};
  taps.forEach((pos, j) => { const st = steps[ord[j]]; for (const k in st) if (+k < strings) cells[pos + ',' + k] = st[k]; });
  let nb = bars;
  if (!multi && taps.length) { const need = Math.ceil((taps[taps.length - 1] + 1) / 16); nb = BARS.find((x) => x >= need) || 8; }
  // la vista se elige sola: 16 casillas si algún toque quedó entre corcheas
  return { steps, hand, cells, bars: nb, div: taps.some((x) => x % 2) ? 16 : 8, passes, best, pick: use, off: Math.round(off), extra, cycle, tie, used: taps.length, written: N };
}

// Batería, una pieza a la vez: los toques de la toma son los golpes de la pieza s (con el tipo v) y reemplazan solo lo que esa
// pieza tenía; lo demás del ritmo queda igual. No usa las pisadas escritas: cada toque es un golpe. No acorta el ritmo.
export function analyzeTrack({ times: raw, beatMs, bars, multi, pick, s, v, cells: given, strings, cal, grid }) {
  if (!Array.isArray(raw) || !raw.length || !(beatMs > 0) || !isInt(s) || s < 0 || !(s < strings) || !hitOk(v)) return null;
  const { passes, best, use, taps, off, tie } = takePasses(raw, beatMs, bars, multi, pick, { cal, grid }), cells = {};
  for (const k in given || {}) if (+k.split(',')[1] !== s) cells[k] = given[k];
  taps.forEach((pos) => { cells[pos + ',' + s] = v; });
  let nb = bars;
  if (!multi && taps.length) { const need = Math.ceil((taps[taps.length - 1] + 1) / 16); nb = Math.max(bars, BARS.find((x) => x >= need) || 8); }
  return { cells, bars: nb, div: Object.keys(cells).some((k) => parseInt(k, 10) % 2) ? 16 : 8, passes, best, pick: use, off: Math.round(off), tie, used: taps.length };
}
// Llena la pieza s con un patrón en todos los compases, sin grabar: 'q' negras, 'e' corcheas, 's' semicorcheas, 'b' los
// tiempos 2 y 4, 'x' la vacía. Solo cambia esa pieza y regresa otra tabla; con un patrón o un golpe que no existe, la misma.
const FILLS = { q: [0, 4], e: [0, 2], s: [0, 1], b: [4, 8] };
export const FILLNAMES = { q: 'Negras', e: 'Corcheas', s: 'Semicorcheas', b: 'Tiempos 2 y 4', x: 'Vaciar' };
export function fillTrack(cells, s, v, bars, pat) {
  const out = { ...(cells || {}) }, f = Object.hasOwn(FILLS, pat) ? FILLS[pat] : null;
  if (!isInt(s) || s < 0 || (pat !== 'x' && (!f || !hitOk(v)))) return out;
  for (const k in out) if (+k.split(',')[1] === s) delete out[k];
  if (!f) return out;
  const n = Math.max(1, Math.min(MAXBARS, isInt(bars) ? bars : 1)) * 16;
  for (let p = f[0]; p < n; p += f[1]) out[p + ',' + s] = v;
  return out;
}

// ---------- mover y pegar ----------
// Las dos cuadrículas se tratan como una lista de columnas: en las pisadas una columna es una pisada,
// en el resultado una casilla de tiempo. Nada de esto cambia lo que recibe.
// Mover no pierde nada: lo que estaba en el camino pasa al otro lado del tramo; hacia el final, queda un hueco.
export function movedSteps(orig, a, b, d) {
  const arr = orig.map((x) => ({ ...x })), len = b - a + 1, na = Math.max(0, a + d), block = arr.splice(a, len);
  while (arr.length < na) arr.push({});
  arr.splice(na, 0, ...block);
  return { steps: arr, a: na, b: na + len - 1 };
}
// El resultado visto como columnas de la cuadrícula visible (div casillas por compás)...
export function tcols(cells, bars, div) {
  const st = 16 / div, a = Array.from({ length: bars * div }, () => ({}));
  for (const k in cells) { const [p, q] = k.split(','), c = +p / st; if (isInt(c) && a[c]) a[c][q] = cells[k]; }
  return a;
}
// ...y de vuelta. Lo que no está en la cuadrícula visible (una nota entre corcheas vista a 8 casillas) se conserva.
export function tset(cells, arr, bars, div) {
  const st = 16 / div, total = bars * div, out = {};
  for (const k in cells) { const c = +k.split(',')[0] / st; if (!isInt(c) || c >= total) out[k] = cells[k]; }
  arr.slice(0, total).forEach((col, i) => { for (const q in col) out[(i * st) + ',' + q] = col[q]; });
  return out;
}
// Recorre todas las notas d semicorcheas; lo que se sale por un lado entra por el otro.
export function shiftCells(cells, d, bars) {
  const total = bars * 16, out = {};
  for (const k in cells) { const [p, s] = k.split(','); out[((((+p + d) % total) + total) % total) + ',' + s] = cells[k]; }
  return out;
}
// Pegar columnas en `at`: en las pisadas ('s') inserta y recorre lo demás; en el resultado ('t') reemplaza y se detiene al final.
export function pasteCols(g, arr, at, cols) {
  const a = arr.map((x) => ({ ...x })), c = cols.map((x) => ({ ...x }));
  if (g === 's') { while (a.length < at) a.push({}); a.splice(at, 0, ...c); return { arr: a, fit: c.length }; }
  const fit = c.slice(0, Math.max(0, a.length - at));
  fit.forEach((x, i) => { a[at + i] = x; });
  return { arr: a, fit: fit.length };
}

// ---------- segunda voz ----------
// Cada nota sube o baja un intervalo contado en grados de la escala elegida (tercera = 2 grados).
// Una nota que no está en la escala conserva su alteración: se mueve su grado de abajo y se le suma la misma diferencia.
export function harmMidi(m, rootPc, scale, steps) {
  const rel = (((m - rootPc) % 12) + 12) % 12, base = m - rel;
  let d = 0; scale.forEach((x, i) => { if (x <= rel) d = i; });
  const t = d + steps, idx = ((t % 7) + 7) % 7;
  return base + Math.floor(t / 7) * 12 + scale[idx] + (rel - scale[d]);
}
// La segunda voz colocada en cuerdas y trastes, lo más cerca de donde está la mano. sm: altura MIDI de cada cuerda al aire.
// miss cuenta las notas que no caben en el brazo.
export function harmCells(cells, sm, harm) {
  const out = {}; let miss = 0;
  if (!harm || harm.iv === 'no' || !Object.hasOwn(HIV, harm.iv) || !Object.hasOwn(SCALES, harm.scale) || !ROOTS.includes(harm.root)) return { cells: out, miss };
  const sc = SCALES[harm.scale][1], rp = ROOTS.indexOf(harm.root), steps = HIV[harm.iv][1], cols = {};
  for (const k in cells) { const [p, q] = k.split(',').map(Number); if (q < sm.length) (cols[p] = cols[p] || []).push([q, +cells[k]]); }
  for (const p in cols) {
    const used = new Set();
    cols[p].sort((x, y) => x[0] - y[0]).forEach(([q, f]) => {
      const m2 = harmMidi(sm[q] + f, rp, sc, steps); let best = null, cost = 1e9;
      sm.forEach((open, z) => { const fr = m2 - open; if (used.has(z) || fr < 0 || fr > MAXFRET) return; const c = Math.abs(fr - f) + (z === q ? 0 : 0.5); if (c < cost) { cost = c; best = [z, fr]; } });
      if (best) { used.add(best[0]); out[p + ',' + best[0]] = best[1]; } else miss++;
    });
  }
  return { cells: out, miss };
}
// Tono y escala con que empieza la segunda voz: los del tono de la canción.
export function harmDefault(key) { const p = parseKey(key); return { iv: 'no', root: ROOTS[p.t], scale: p.min ? 'menor' : 'mayor' }; }
// Tono y escala que mejor explican las notas del riff, o null si no hay notas. midis: alturas MIDI en el orden en que suenan.
// Primero cuenta cuántas notas caben en la escala. Entre escalas con las mismas notas (Do mayor, La menor, Sol mixolidia)
// gana la tónica con más peso: la nota con que empieza el riff, la más grave, la última y la que más se repite.
// Si aun así empatan, van primero mayor y menor natural.
const PREF = { mayor: 4, menor: 3, mix: 2, dor: 1, arm: 0 };
export function guessKey(midis) {
  const ms = (midis || []).filter(isInt);
  if (!ms.length) return null;
  const pc = (m) => ((m % 12) + 12) % 12, cnt = new Array(12).fill(0);
  ms.forEach((m) => { cnt[pc(m)]++; });
  const first = pc(ms[0]), last = pc(ms[ms.length - 1]), low = pc(Math.min(...ms));
  let best = null, top = -1;
  for (let r = 0; r < 12; r++) {
    const tonic = cnt[r] / ms.length + (r === first ? 0.5 : 0) + (r === low ? 0.25 : 0) + (r === last ? 0.25 : 0);
    for (const k of Object.keys(SCALES)) {
      const fit = SCALES[k][1].reduce((a, x) => a + cnt[(r + x) % 12], 0) / ms.length;
      const sc = fit * 10 + tonic + PREF[k] * 0.001;
      if (sc > top) { top = sc; best = { root: ROOTS[r], scale: k }; }
    }
  }
  return best;
}
export const harmLabel = (h) => (h && Object.hasOwn(HIV, h.iv) && Object.hasOwn(SCALES, h.scale) ? HIV[h.iv][0] + ' en ' + h.root + ' ' + SCALES[h.scale][0] : '');

// ---------- transponer ----------
// El riff n medios tonos arriba (o abajo). Cada nota se mueve n trastes en su misma cuerda. Si alguna no cabe (quedaría debajo
// del traste 0 o arriba del 24) las notas se pasan a las cuerdas de al lado conservando su altura: primero todo el riff junto,
// para que la mano no brinque, y si no hay un cambio que le sirva a todo, cada acorde con el menor que le sirva. sm es la
// altura de cada cuerda al aire. Se mueven las pisadas, el resultado y las posiciones, y el tono de la segunda voz sube igual.
// Lo que no es el riff no lo bloquea: una pisada que ya no está en el resultado, o una posición escrita a mano, se mueve por
// su cuenta (si no cabe, una octava aparte); la pisada que ni así cabe se queda como está y la posición se quita (lost las
// cuenta). Una posición movida ({df, ds}) sigue sola al riff mientras no pierda notas; si las pierde, o el riff cambió de
// cuerdas y ya no suena lo mismo, se mueve desde donde estaba y queda escrita a mano.
// Regresa {steps, notes, alts, harm, moved} (harm null si no hay segunda voz; moved si algo cambió de cuerda; lost solo si se
// quitó alguna posición; bent solo si algo de lo que acompaña al riff dejó de ser la misma figura: se fue a otra octava, se
// quedó, se quitó o pasó a estar escrito a mano), o null si una nota del riff no existe en el instrumento: entonces no se
// mueve nada.
export function transposeRiff(r, n, sm) {
  if (!isInt(n) || !Array.isArray(sm) || !sm.length || !sm.every(isInt)) return null;
  const N = sm.length, oct = n > 0 ? n - 12 : n + 12;
  const dssOf = (k) => { const a = [0]; for (let d = 1; d < N; d++) a.push(k < 0 ? -d : d); for (let d = 1; d < N; d++) a.push(k < 0 ? d : -d); return a; };
  const at = (fig, ds, k) => { const o = {}; for (const q in fig) { const z = +q + ds; if (z < 0 || z >= N) return null; const f = sm[+q] + fig[q] + k - sm[z]; if (!fretOk(f)) return null; o[z] = f; } return o; };
  const plan = (figs, k = n) => {
    const dss = dssOf(k);
    for (const ds of dss) { const out = figs.map((g) => at(g, ds, k)); if (out.every(Boolean)) return { out, moved: ds !== 0 }; }
    const out = [];
    for (const g of figs) { let o = null; for (const ds of dss) { o = at(g, ds, k); if (o) break; } if (!o) return null; out.push(o); }
    return { out, moved: true };
  };
  let bent = false;
  const loose = (figs) => { const a = plan(figs); if (a) return a; const b = plan(figs, oct); if (b) bent = true; return b; }; // lo que acompaña al riff: en su tono, en la octava que quepa
  const steps = ((r && r.steps) || []).map((st) => stepOf(st, N)), cols = new Map();
  for (const q of (r && r.notes) || []) { if (!isInt(q.s) || q.s < 0 || q.s >= N || !fretOk(q.f)) return null; if (!cols.has(q.p)) cols.set(q.p, {}); cols.get(q.p)[q.s] = q.f; }
  const ps = [...cols.keys()].sort((x, y) => x - y), figs = ps.map((p) => cols.get(p));
  // Las pisadas que son del riff: todas si aún no hay resultado; si lo hay, las que aparecen en él.
  const sig = (g) => Object.keys(g).map(Number).sort((x, y) => x - y).map((q) => q + ':' + g[q]).join(','), inRes = new Set(figs.map(sig));
  const mine = steps.map((g, i) => (!figs.length || !Object.keys(g).length || inRes.has(sig(g)) ? i : -1)).filter((i) => i >= 0);
  const main = plan([...mine.map((i) => steps[i]), ...figs]);
  if (!main) return null;
  let moved = main.moved, lost = 0;
  const outSteps = steps.map((g, i) => { if (mine.includes(i)) return g; const o = loose([g]); if (!o) bent = true; return o ? o.out[0] : g; });
  mine.forEach((i, j) => { outSteps[i] = main.out[j]; });
  const notes = [], oc = {}, nc = {};
  ps.forEach((p, i) => { const g0 = figs[i], g = main.out[mine.length + i]; for (const q in g0) oc[p + ',' + q] = g0[q]; Object.keys(g).map(Number).sort((x, y) => x - y).forEach((z) => { notes.push({ p, s: z, f: g[z] }); nc[p + ',' + z] = g[z]; }); });
  const pit = (cells) => cellsToNotes(cells).map((q) => q.p * 1000 + sm[q.s] + q.f).sort((x, y) => x - y).join(' ');
  const pitUp = (cells) => cellsToNotes(cells).map((q) => q.p * 1000 + sm[q.s] + q.f + n).sort((x, y) => x - y).join(' ');
  const alts = [];
  for (const a0 of (r && r.alts) || []) {
    const a = a0 && typeof a0 === 'object' ? a0 : {};
    if (Array.isArray(a.steps)) { const pl = loose(a.steps.map((st) => stepOf(st, N))); if (pl) { alts.push({ steps: pl.out }); moved = moved || pl.moved; } else lost++; continue; }
    const keep = { df: a.df, ds: a.ds }, was = altCells(oc, a, N), now = altCells(nc, keep, N);
    // Sigue sola si el riff no cambió de cuerdas y no perdió notas, o si aun con el cambio suena lo mismo. Una posición que ya
    // no tenía ninguna nota se deja como está.
    if (!Object.keys(was.cells).length || (main.moved ? pit(now.cells) === pitUp(was.cells) : now.miss <= was.miss)) { alts.push(keep); continue; }
    const pl = loose(ps.map((p) => colAt(was.cells, p, N))); bent = true;
    if (pl) alts.push({ steps: pl.out }); else lost++;
  }
  const h = r && r.harm, i = h ? ROOTS.indexOf(h.root) : -1;
  const out = { steps: outSteps, notes, alts, harm: h ? { ...h, root: i < 0 ? h.root : ROOTS[(((i + n) % 12) + 12) % 12] } : null, moved };
  if (lost) out.lost = lost;
  if (bent || lost) out.bent = true;
  return out;
}
// La tablatura que el riff tenía antes de dejar de ser la misma figura (un cambio de cuerdas, o algo que lo acompaña se fue a
// otra octava), para regresar a ella: {n, steps, notes, alts}. n es cuánto se ha movido el riff desde entonces. Un cambio de
// cuerdas no se deshace solo: de regreso el riff cabría en las cuerdas nuevas y ahí se quedaría.
const backOf = (b) => (b && typeof b === 'object' && isInt(b.n) && b.n !== 0 && Math.abs(b.n) <= 48 && Array.isArray(b.steps) && Array.isArray(b.notes) ? b : null);
// Un movimiento del riff, a mano o siguiendo a la canción: lo que da transposeRiff más back (lo que queda guardado para
// regresar, o null; home si el riff volvió a su figura). Mientras haya una tablatura guardada, en cuanto esa misma figura
// cabe en el tono nuevo (movida solo por trastes, sin cambiar de cuerda) el riff regresa a ella: así no depende del camino. La guardada solo se usa si
// todavía es este riff (las mismas notas, n medios tonos aparte); si alguien lo editó sin borrarla, se ignora.
export function moveRiff(r, m, sm) {
  if (!isInt(m) || !Array.isArray(sm) || !sm.length || !sm.every(isInt)) return null;
  const N = sm.length, key = (notes, d) => (notes || []).filter((q) => q && isInt(q.s) && q.s >= 0 && q.s < N).map((q) => q.p * 1000 + sm[q.s] + q.f + d).sort((x, y) => x - y).join(' ');
  let b = backOf(r && r.back);
  if (b && key(b.notes, b.n) !== key(r && r.notes, 0)) b = null;
  if (b) {
    // La figura guardada, movida lo que haga falta. Si cabe sin cambiar de cuerda, esa es la tablatura (con n = 0 es la guardada
    // tal cual). Las posiciones que no la puedan seguir no la detienen: se acomodan como en cualquier movimiento.
    const t = b.n + m, o = transposeRiff({ steps: b.steps, notes: b.notes, alts: b.alts || [] }, t, sm);
    if (o && !o.moved) {
      const h = r.harm, i = h ? ROOTS.indexOf(h.root) : -1, where = (list) => (list || []).map((q) => q.p + ',' + q.s).sort().join(' ');
      return { ...o, harm: h ? { ...h, root: i < 0 ? h.root : ROOTS[(((i + m) % 12) + 12) % 12] } : null, moved: where(o.notes) !== where(r.notes), home: true, back: o.bent && t ? { ...b, n: t } : null };
    }
  }
  const o = transposeRiff(r, m, sm); if (!o) return null;
  let back = null;
  if (b) { if (b.n + m !== 0 && Math.abs(b.n + m) <= 48) back = { ...b, n: b.n + m }; }
  else if (o.moved || o.bent) { back = { n: m, steps: (r && r.steps) || [], notes: (r && r.notes) || [] }; if (((r && r.alts) || []).length) back.alts = r.alts; }
  return { ...o, back };
}
// Lo que cambió para la mano al mover un riff, para avisar: open si perdió cuerdas al aire; wide si algún acorde quedó
// abarcando cinco trastes o más (sin contar las cuerdas al aire) y antes no.
export function moveWarn(before, after) {
  const cols = (notes) => { const m = new Map(); for (const q of notes || []) { if (!m.has(q.p)) m.set(q.p, []); m.get(q.p).push(q.f); } return m; };
  const span = (fs) => { const x = (fs || []).filter((f) => f > 0); return x.length ? Math.max(...x) - Math.min(...x) : 0; };
  const opens = (notes) => (notes || []).filter((q) => q.f === 0).length, A = cols(before);
  let wide = false;
  cols(after).forEach((fs, p) => { if (span(fs) >= 4 && span(A.get(p)) < 4) wide = true; });
  return { open: opens(after) < opens(before), wide };
}
// Lo que un riff le debe a la canción: los medios tonos que todavía tiene que moverse para estar donde le toca (negativo: le
// falta bajar). Una deuda de 12 exactos es estar en el tono pero en otra octava: pasa cuando el riff no cabía abajo y se fue
// una octava arriba. Cualquier otra es estar fuera del tono: el riff no cabía en ninguna octava y se quedó.
const lagOf = (v) => (isInt(v) && v !== 0 && Math.abs(v) < 24 ? v : 0);
// El riff siguiendo a la canción n medios tonos: se mueve lo que ya debía más n. Si así no cabe, va una octava aparte (mismo
// tono; queda debiendo esa octava y la paga cuando quepa). {out, lag, oct}: out es lo que da moveRiff, o null si el riff se
// queda como está; lag es lo que queda debiendo; oct dice si se fue a la otra octava.
export function followSong(r, n, sm) {
  const lag = lagOf(r && r.lag);
  if (!isInt(n)) return { out: null, lag, oct: false };
  let d = lag + n;
  while (d >= 24) d -= 12;
  while (d <= -24) d += 12;
  if (!d) return { out: null, lag: 0, oct: false };
  for (const m of [d, d > 0 ? d - 12 : d + 12]) {
    if (!m) continue;
    const out = moveRiff(r, m, sm);
    if (out) return { out, lag: d - m, oct: m !== d };
  }
  return { out: null, lag: d, oct: false };
}
// El riff movido a mano m medios tonos. Si solo estaba en otra octava, primero se prueba su lugar de verdad: si ya cabe,
// regresa a su octava (paid). {out, lag, paid}, o null si no se puede mover.
export function handMove(r, m, sm) {
  if (!isInt(m)) return null;
  const l = lagOf(r && r.lag);
  if (l && !(l % 12)) { const o = moveRiff(r, m + l, sm); if (o) return { out: o, lag: 0, paid: true }; }
  const out = moveRiff(r, m, sm);
  return out ? { out, lag: lagAfter(l, m), paid: false } : null;
}
// Lo que queda debiendo un riff después de moverlo a mano m medios tonos. El que estaba fuera de tono descuenta lo que se
// movió, y si con eso quedó en el tono ya no debe nada. Al que no debía nada, o solo estaba en otra octava, moverlo a mano no
// le cambia la cuenta: es ponerlo donde uno quiere, y la octava que debe la sigue debiendo.
export function lagAfter(lag, m) {
  const l = lagOf(lag);
  if (!(l % 12)) return l;
  if (!isInt(m)) return 0;
  let d = l - m;
  if (!(d % 12)) return 0;
  while (d >= 24) d -= 12;
  while (d <= -24) d += 12;
  return d;
}

// ---------- batería: la partitura de un ritmo ----------
// Las figuras de cada compás, una voz con todas las plicas hacia arriba. Cada tiempo (una negra, 4 semicorcheas) se escribe
// solo: un golpe dura hasta el siguiente golpe de su tiempo o hasta que el tiempo acaba, y lo que hay antes del primer golpe
// son silencios. Regresa, por compás, [{p, len, rest: true} | {p, len, heads: [{pos, x, v}]}] con p de 0 a 15 dentro del
// compás, len en semicorcheas (1, 2, 3 con puntillo, 4) y las cabezas de la más grave a la más aguda (pos: su lugar en el
// pentagrama; x: platillo; v: tipo de golpe).
export function drumScore(cells, tuning, bars) {
  const kit = isKit(tuning) ? tuning : [], n = Math.max(1, Math.min(8, isInt(bars) ? bars : 1)), out = [];
  for (let b = 0; b < n; b++) {
    const figs = [];
    for (let q = 0; q < 4; q++) {
      const base = q * 4, on = [];
      for (let i = 0; i < 4; i++) {
        const heads = [];
        kit.forEach((c, s) => { const v = cells ? cells[(b * 16 + base + i) + ',' + s] : null; if (hitOk(v)) heads.push({ pos: DRUMS[c][1], x: DRUMS[c][2] === 'x', v }); });
        if (heads.length) on.push([i, heads.sort((a, z) => a.pos - z.pos)]);
      }
      if (!on.length) { figs.push({ p: base, len: 4, rest: true }); continue; }
      const g = on[0][0];
      if (g >= 2) figs.push({ p: base, len: 2, rest: true });
      if (g % 2) figs.push({ p: base + g - 1, len: 1, rest: true });
      on.forEach(([i, heads], k) => figs.push({ p: base + i, len: (k + 1 < on.length ? on[k + 1][0] : 4) - i, heads }));
    }
    out.push(figs);
  }
  return out;
}
// Lo que hay que trazar para dibujar un compás de drumScore, en unidades propias (la pantalla y el PDF lo escalan):
// {W, H, prims}, con prims = ['l', x1, y1, x2, y2, grosor, clase] línea, ['e', cx, cy, rx, ry] elipse rellena,
// ['c', cx, cy, r] círculo hueco, ['t', x, y, texto, tamaño, ancla ('m' centro, 'e' final), clase]. La clase 'g' es gris
// (pentagrama, nombres, números). lab: ancho reservado a la izquierda para los nombres de las piezas (names: [[nombre, pos]]);
// clef: si lleva la clave de percusión. Cada semicorchea ocupa el mismo ancho, como en la cuadrícula.
export const DRUMLAB = 64; // ancho para los nombres de las piezas a la izquierda del pentagrama
export function drumPrims(figs, { lab = 0, clef = false, names = [] } = {}) {
  const hs = 5, cw = 20, X0 = lab + (clef ? 20 : 6), W = X0 + 16 * cw + 4, yOf = (pos) => (20.5 - pos) * hs, H = yOf(-6.5), yb = yOf(14), ST = 3.9, P = [];
  const L = (x1, y1, x2, y2, w, c) => P.push(['l', x1, y1, x2, y2, w, c || '']);
  const xs = (p) => X0 + (p + 0.5) * cw;
  for (let k = 0; k <= 8; k += 2) L(lab, yOf(k), W - 1, yOf(k), 0.8, 'g');
  L(lab, yOf(8), lab, yOf(0), 1); L(W - 1, yOf(8), W - 1, yOf(0), 1.6);
  if (clef) { L(lab + 8, yOf(6), lab + 8, yOf(2), 2.6); L(lab + 13, yOf(6), lab + 13, yOf(2), 2.6); }
  // Los nombres van en dos columnas para que no se encimen: junto al pentagrama los de los espacios, más afuera los de las líneas.
  if (lab) (names || []).forEach(([nm, pos]) => P.push(['t', lab - 5 - (Math.abs(pos) % 2 ? 0 : 31), yOf(pos) + 3, String(nm), 8, 'e', 'g']));
  for (let q = 0; q < 4; q++) P.push(['t', xs(q * 4), yOf(-5), String(q + 1), 8.5, 'm', 'g']);
  // silencios: de negra (zigzag), de corchea (un punto y su raya) y de semicorchea (dos puntos)
  const rest = (x, len) => {
    const y = yOf(4);
    if (len === 4) { L(x - 2, y - 8, x + 2.2, y - 3.2, 1.3); L(x + 2.2, y - 3.2, x - 2, y + 1.2, 2.2); L(x - 2, y + 1.2, x + 2, y + 5, 1.3); L(x + 2, y + 5, x - 1.6, y + 8, 1.6); return; }
    P.push(['e', x - 2.2, y - 2.6, 1.7, 1.7]); L(x - 2.2, y - 1.8, x + 3, y - 3.8, 1.1);
    if (len === 1) { P.push(['e', x - 3.4, y + 2.4, 1.7, 1.7]); L(x - 3.4, y + 3.2, x + 1.7, y + 1.2, 1.1); L(x + 3, y - 3.8, x - 1.6, y + 10, 1.2); }
    else L(x + 3, y - 3.8, x - 0.4, y + 6.5, 1.2);
  };
  for (let q = 0; q < 4; q++) {
    const beat = (figs || []).filter((f) => f.p >= q * 4 && f.p < q * 4 + 4), notes = beat.filter((f) => !f.rest && f.heads && f.heads.length), short = notes.filter((f) => f.len < 4);
    beat.filter((f) => f.rest).forEach((f) => rest(xs(f.p), f.len));
    notes.forEach((f) => {
      const x = xs(f.p), low = f.heads[0];
      let my = yOf(16.6);
      f.heads.forEach((h) => {
        const y = yOf(h.pos);
        if (h.pos === 10) L(x - 7.5, y, x + 7.5, y, 0.8, 'g'); // el crash va sobre una línea adicional
        if (h.x) { L(x - 3.6, y - 3.6, x + 3.6, y + 3.6, 1.5); L(x - 3.6, y + 3.6, x + 3.6, y - 3.6, 1.5); } else P.push(['e', x, y, 4.7, 3.5]);
        if (h.v === 3) { P.push(['t', x - 7.8, y + 3.6, '(', 11, 'm', '']); P.push(['t', x + 7.8, y + 3.6, ')', 11, 'm', '']); }
        if (f.len === 3) P.push(['e', x + 9.2, y - (Math.abs(h.pos) % 2 ? 0 : hs / 2), 1.3, 1.3]); // el puntillo no va sobre la línea
      });
      L(x + ST, yOf(low.pos) - (low.x ? 3.6 : 0), x + ST, yb, 1.1);
      if (f.heads.some((h) => h.v === 4)) { P.push(['c', x, my, 2.5]); my -= 9; }
      if (f.heads.some((h) => h.v === 2)) P.push(['t', x, my + 4, '>', 12, 'm', '']);
    });
    if (short.length > 1) {
      const sx = short.map((f) => xs(f.p) + ST);
      L(sx[0], yb, sx[sx.length - 1], yb, 2.8);
      short.forEach((f, i) => {
        if (f.len !== 1) return;
        const nx = short[i + 1], pv = short[i - 1];
        if (nx && nx.len === 1) L(sx[i], yb + 5.5, sx[i + 1], yb + 5.5, 2.8);
        else if (!(pv && pv.len === 1)) L(sx[i], yb + 5.5, sx[i] + (nx ? 7 : -7), yb + 5.5, 2.8); // semicorchea sola: un pedacito hacia su vecina
      });
    } else if (short.length === 1) { // una sola figura corta en el tiempo: corchete en vez de barra
      const x = xs(short[0].p) + ST;
      L(x, yb, x + 6, yb + 8, 1.6); if (short[0].len === 1) L(x, yb + 5.5, x + 6, yb + 13.5, 1.6);
    }
  }
  return { W, H, prims: P };
}
