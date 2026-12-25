// Armonía del chart: cómo se escribe cada nota, qué escalas le quedan a un acorde, el análisis de la canción en orden,
// qué acordes pueden seguir y qué bajos se pueden mover. Funciones puras: sin DOM y sin estado.
import { chord, qtype, pcOf, nm, parseKey, keyLabel, DIA, KEYS, tok, toks, roman, judge, palette } from './theory.js';
import { chordTones, nameNotes } from './instruments.js';

// ---------- nombres de notas ----------
const LET = 'CDEFGAB', NAT = [0, 2, 4, 5, 7, 9, 11];
// Nota a `semis` semitonos de `root`, escrita con la letra que está `steps` letras arriba (Bb y no A# para el 7 bajado de C).
// Si haría falta doble alteración, se usa el nombre simple de nm().
export function spell(root, semis, steps, key) {
  const pc = (((pcOf(root) + semis) % 12) + 12) % 12, li = (LET.indexOf(root[0]) + steps) % 7;
  let d = (pc - NAT[li] + 12) % 12; if (d > 6) d -= 12;
  return d === 0 ? LET[li] : d === 1 ? LET[li] + '#' : d === -1 ? LET[li] + 'b' : nm(pc, key);
}
// Letra que le toca a cada grado cromático del tono: I, bII, II, bIII, III, IV, #IV, V, bVI, VI, bVII, VII.
const DEG = [0, 1, 1, 2, 2, 3, 3, 4, 5, 5, 6, 6];
// Para nombrar un acorde o su bajo, Cb, Fb, E# y B# se escriben B, E, F y C, como en la paleta del tono: son los nombres que un guitarrista reconoce.
const easy = (n, pc, key) => (/^(Cb|Fb|E#|B#)$/.test(n) ? nm(pc, key) : n);
export const degName = (key, semis) => { const p = parseKey(key), s = ((semis % 12) + 12) % 12; return easy(spell(p.root, s, DEG[s], key), p.t + s, key); };

// ---------- escalas ----------
const SC = {
  'jónica': [0, 2, 4, 5, 7, 9, 11], 'dórica': [0, 2, 3, 5, 7, 9, 10], 'frigia': [0, 1, 3, 5, 7, 8, 10], 'lidia': [0, 2, 4, 6, 7, 9, 11],
  'mixolidia': [0, 2, 4, 5, 7, 9, 10], 'eólica': [0, 2, 3, 5, 7, 8, 10], 'locria': [0, 1, 3, 5, 6, 8, 10], 'frigia dominante': [0, 1, 4, 5, 7, 8, 10],
  'pentatónica menor': [0, 3, 5, 7, 10], 'disminuida': [0, 2, 3, 5, 6, 8, 9, 11], 'tonos enteros': [0, 2, 4, 6, 8, 10],
};
const PENT = [0, 2, 3, 4, 6]; // letras de la pentatónica menor
const MODE = { maj: { 0: 'jónica', 2: 'dórica', 4: 'frigia', 5: 'lidia', 7: 'mixolidia', 9: 'eólica', 11: 'locria' },
  min: { 0: 'eólica', 2: 'locria', 3: 'jónica', 5: 'dórica', 7: 'frigia', 8: 'lidia', 10: 'mixolidia' } };
function scale(root, name, key) {
  const iv = SC[name];
  const notes = name === 'pentatónica menor' ? iv.map((x, i) => spell(root, x, PENT[i], key))
    : iv.length === 7 ? iv.map((x, i) => spell(root, x, i, key)) : iv.map((x) => nm(pcOf(root) + x, key));
  return { name: root + ' ' + name, notes };
}
const ALT = { maj: ['jónica', 'lidia'], dom: ['mixolidia', 'tonos enteros'], min: ['eólica', 'dórica', 'frigia'], dim: ['locria', 'disminuida'], aug: ['tonos enteros'] };
const triad = (q) => { const ty = qtype(q); return ty === 'hdim' ? 'dim' : ty; };
// Acorde de tipo dominante: tiene tercera mayor y séptima menor (7, 9, 13 y sus alterados).
const isDom = (ct) => !!ct && ct.ivs.includes(4) && ct.ivs.includes(10);
const diatonic = (p, iv, tr) => DIA[p.min ? 'min' : 'maj'].find((d) => !d[3] && d[0] === iv && d[1] === tr);

// Escalas que le quedan a un acorde dentro del tono.
export function chordScales(sym, key) {
  const c = chord(String(sym || '')); if (!c) return [];
  const p = parseKey(key), iv = (pcOf(c.r) - p.t + 12) % 12, tr = triad(c.q), ct = chordTones(sym), dom = isDom(ct);
  const mk = (...names) => names.map((x) => scale(c.r, x, key));
  if (/#9/.test(c.q)) return mk('mixolidia', 'pentatónica menor');
  if (/b9|b13/.test(c.q)) return mk('frigia dominante');
  if (dom && !p.min && (iv === 0 || iv === 5)) return mk('mixolidia', 'pentatónica menor'); // blues: I7 y IV7
  // La escala del tono solo sirve si todas las notas del acorde caben en ella (Gmaj7 en Do trae Fa#: no es mixolidia).
  const fits = (name) => ct.ivs.every((x) => SC[name].includes(((x % 12) + 12) % 12));
  if (p.min && tr === 'maj' && iv === 7) return mk(fits('frigia dominante') || !fits('mixolidia') ? 'frigia dominante' : 'mixolidia'); // el V mayor del tono menor; con novena natural (E9), mixolidia
  const mode = MODE[p.min ? 'min' : 'maj'][iv];
  if (mode && diatonic(p, iv, tr) && !(dom && mode !== 'mixolidia')) {
    if (fits(mode)) return mk(mode);
    // Si no cabe, la escala donde sí cabe el acorde y que comparte más notas con el tono.
    const keyPcs = SC[p.min ? 'eólica' : 'jónica'].map((x) => (p.t + x) % 12), shared = (name) => SC[name].filter((x) => keyPcs.includes((pcOf(c.r) + x) % 12)).length;
    const alt = (ALT[dom ? 'dom' : tr] || []).filter(fits).sort((a, b) => shared(b) - shared(a))[0];
    if (alt) return mk(alt);
  }
  if (dom || (/sus/.test(c.q) && ct.ivs.includes(10))) return mk('mixolidia');
  return mk({ maj: 'lidia', min: 'dórica', hdim: 'locria', dim: 'disminuida', aug: 'tonos enteros' }[qtype(c.q)]);
}

// ---------- la canción en orden ----------
const onlyRep = (text) => { const ts = toks(text); return ts.length === 1 && ts[0] === '%'; };
// Texto de cada compás con el % resuelto (repite el compás anterior de su sección), en el orden de la canción.
function flat(secs) {
  const out = [];
  (secs || []).forEach((x) => { let prev = '';
    (x.bars || []).forEach((b, j) => { const rep = onlyRep(b.text), text = rep ? prev : String(b.text || ''); prev = text; out.push({ sec: x.id, bar: b.id, n: j + 1, rep, text }); }); });
  return out;
}
const chordsOf = (text) => toks(text).filter((t) => tok(t).k === 'ch');
// secs: [{id, name, bars: [{id, text}]}] -> por sección y compás, cada acorde con su grado y su función.
export function songHarmony(secs, key) {
  const fl = flat(secs); let i = 0;
  return (secs || []).map((x) => ({ id: x.id, name: x.name, bars: (x.bars || []).map(() => { const f = fl[i++];
    const items = [];
    toks(f.text).forEach((t) => { const k = tok(t);
      if (k.k === 'ch') items.push({ sym: t, rom: roman(k.c, key), fn: judge(k.c, key) });
      else if (k.k === 'nc') items.push({ sym: 'N.C.', rom: '', fn: 'sin acorde' });
      else if (k.k === 'bad') items.push({ sym: t, rom: '', fn: 'no reconocido' }); });
    return { id: f.bar, n: f.n, rep: f.rep, items }; }) }));
}
// Tono que mejor explica los acordes de la canción, o null si no hay acordes. cur: el tono que tiene ahora.
// Cada acorde vale 1 si es del tono, medio punto si es prestado o dominante de paso y 0 si queda fuera. Entre tonos que
// explican igual los acordes (Do mayor y La menor) gana el que tiene más peso en su acorde de casa: cuánto aparece, si la
// canción empieza con él y si termina con él. Si el tono actual empata con el mejor, se queda.
export function guessSongKey(secs, cur) {
  const cs = [];
  flat(secs).forEach((f) => chordsOf(f.text).forEach((t) => { const c = chord(t); if (c) cs.push(c); }));
  if (!cs.length) return null;
  const score = (k) => {
    const p = parseKey(k), home = (c) => pcOf(c.r) === p.t && qtype(c.q) === (p.min ? 'min' : 'maj');
    let fit = 0, at = 0;
    cs.forEach((c) => { const j = judge(c, k); fit += j === 'Fuera del tono' ? 0 : /^(Tónica|Subdominante|Dominante)$/.test(j) || j.startsWith('Dominante (menor armónica)') ? 1 : 0.5; if (home(c)) at++; });
    return (fit / cs.length) * 10 + at / cs.length + (home(cs[0]) ? 0.5 : 0) + (home(cs[cs.length - 1]) ? 0.5 : 0);
  };
  let best = null, top = -1;
  for (const k of KEYS) { const v = score(k); if (v > top + 1e-9) { top = v; best = k; } }
  const pc = parseKey(cur), pb = parseKey(best);
  if (KEYS.includes(cur) && (score(cur) >= top - 1e-9 || (pc.t === pb.t && pc.min === pb.min))) return cur;
  return best;
}
// Acorde activo (el último del compás), el acorde que sigue en la canción y los acordes distintos del chart, en orden.
export function activeOf(secs, secId, barId) {
  const fl = flat(secs), chart = [];
  fl.forEach((f) => chordsOf(f.text).forEach((c) => { if (!chart.includes(c)) chart.push(c); }));
  const i = fl.findIndex((f) => f.sec === secId && f.bar === barId);
  if (i < 0) return { sym: null, next: null, chart, text: '' };
  const cs = chordsOf(fl[i].text); let next = null;
  for (let j = i + 1; j < fl.length && next == null; j++) next = chordsOf(fl[j].text)[0] ?? null;
  return { sym: cs.length ? cs[cs.length - 1] : null, next, chart, text: fl[i].text };
}
// Texto de un compás con un acorde puesto: 'replace' cambia el último acorde, 'append' lo agrega justo después.
export function putChord(text, sym, mode) {
  const ts = toks(text); let i = -1;
  ts.forEach((t, j) => { if (tok(t).k === 'ch') i = j; });
  if (i < 0) ts.push(sym); else if (mode === 'replace') ts[i] = sym; else ts.splice(i + 1, 0, sym);
  return ts.join(' ');
}
// Dónde y cómo queda un acorde sugerido: {bar, value} con el compás y su texto nuevo, o {why} si no se puede.
// 'next' va al compás siguiente de la misma sección, solo si está vacío o es %; 'replace' y 'append' cambian el compás activo.
export function putPlan(secs, secId, barId, put, sym) {
  const gone = { why: 'Ese compás ya no existe' }, x = (secs || []).find((z) => z.id === secId), i = x ? (x.bars || []).findIndex((b) => b.id === barId) : -1;
  if (i < 0 || !chord(String(sym || ''))) return gone;
  if (put === 'next') { const nb = x.bars[i + 1];
    if (!nb) return { why: 'No hay compás siguiente en esta sección' };
    return !String(nb.text || '').trim() || onlyRep(nb.text) ? { bar: nb.id, value: sym } : { why: 'El compás siguiente ya tiene acordes' }; }
  if (put !== 'replace' && put !== 'append') return gone;
  return { bar: barId, value: putChord(activeOf(secs, secId, barId).text, sym, put) };
}

// ---------- en palabras ----------
const WMAJ = ['1', '2 bajado', '2', '3 bajado', '3', '4', '4 subido', '5', '6 bajado', '6', '7 bajado', '7'];
const WMIN = ['1', '2 bajado', '2', '3', '3 subido', '4', '4 subido', '5', '6', '6 subido', '7', '7 subido'];
// "acorde 4 de Mi mayor": en qué nota del tono nace el acorde.
export function degWords(sym, key) {
  const c = chord(String(sym || '')); if (!c) return '';
  const p = parseKey(key), k = p.root + (p.min ? 'm' : '');
  return 'acorde ' + (p.min ? WMIN : WMAJ)[(pcOf(c.r) - p.t + 12) % 12] + ' de ' + keyLabel(k);
}
// La función que da judge(), dicha sin palabras de teoría.
export function plainFn(fn, target) {
  const f = String(fn || '');
  if (f === 'Tónica') return 'casa: aquí descansa la canción';
  if (f === 'Subdominante') return 'se aleja de casa';
  if (f.startsWith('Dominante secundaria')) return 'tensión de paso: empuja hacia ' + (target || 'otro acorde');
  if (f.startsWith('Dominante')) return 'tensión: pide volver a casa';
  if (f === 'Préstamo del modo menor') return 'prestado del tono menor: color más oscuro';
  if (f === 'Préstamo del modo mayor') return 'prestado del tono mayor: color más claro';
  if (f === 'Fuera del tono') return 'no es del tono: color de paso';
  return f;
}
// La razón de una sugerencia, dicha sin palabras de teoría. Lo que no está en la lista se queda como viene.
const WHY = { 'resuelve a la tónica': 'vuelve a casa', 'vuelve a la tónica': 'vuelve a casa', 'resolución rota': 'parece que vuelve a casa, pero sorprende',
  'resuelve al relativo mayor': 'lleva al tono mayor vecino', 'resuelve': 'a donde empuja este acorde', 'resuelve una quinta abajo': 'a donde empuja este acorde',
  'resuelve por semitono': 'resbala medio tono hacia abajo', 'subdominante': 'se aleja de casa', 'sexto grado': 'sigue cerca de casa, con otro color', 'dominante': 'crea tensión para volver a casa',
  'préstamo del modo menor': 'prestado del tono menor: color más oscuro' };
export const plainWhy = (why) => { const w = String(why || ''); return w.startsWith('dominante secundaria hacia') ? 'tensión de paso hacia el acorde que ya sigue' : WHY[w] || w; };

// ---------- qué puede seguir ----------
const TRI = { maj: '', min: 'm', dim: 'dim', aug: 'aug' };
// Acordes que pueden venir después del acorde activo, con su razón. put: 'next' va en el compás siguiente;
// 'append' va en el mismo compás, después del activo (la dominante que empuja hacia el acorde que ya sigue).
export function nextChords({ key, active, next, chart, sev }) {
  const c = chord(String(active || '')); if (!c) return [];
  const p = parseKey(key), set = DIA[p.min ? 'min' : 'maj'], tonic = p.min ? 'min' : 'maj';
  const iv = (pcOf(c.r) - p.t + 12) % 12, tr = triad(c.q), dom = isDom(chordTones(active));
  const nc = chord(String(next || '')), list = (chart || []).map((s) => chord(String(s || ''))).filter(Boolean);
  const blues = dom && !p.min && (iv === 0 || iv === 5), pal7 = sev ? palette(p.root + (p.min ? 'm' : ''), true) : null;
  const rows = [], seen = new Set([iv + tr]);
  // Cómo se escribe el acorde sugerido: como ya está en el chart, si está; si no, según el contexto.
  const dress = (tiv, ty, role) => {
    const name = degName(key, tiv), pc = (p.t + tiv) % 12, same = (x) => pcOf(x.r) === pc && triad(x.q) === ty;
    if (role === 'sec') { const m = list.find((x) => same(x) && isDom(chordTones(x.r + x.q))); return m ? m.r + m.q : name + '7'; }
    const m = nc && same(nc) ? nc : list.find(same);
    if (m) return m.r + m.q;
    if ((blues && ty === 'maj' && [0, 5, 7].includes(tiv)) || role === 'dom') return name + '7';
    if (!sev) return name + TRI[ty];
    const i = set.findIndex((d) => d[0] === tiv && d[1] === ty);
    return name + (i >= 0 ? chord(pal7[i].sym).q : ty === 'maj' ? 'maj7' : ty === 'min' ? 'm7' : TRI[ty]);
  };
  const add = (tiv, ty, why, role, put = 'next') => {
    tiv = ((tiv % 12) + 12) % 12;
    if (seen.has(tiv + ty) || rows.length >= 6) return;
    seen.add(tiv + ty);
    const sym = dress(tiv, ty, role); rows.push({ sym, rom: roman(chord(sym), key), why, put });
  };
  const inKey = (tiv) => set.find((d) => !d[3] && d[0] === ((tiv % 12) + 12) % 12 && d[1] !== 'dim');
  const j = judge(c, key);
  const cls = (!p.min && ((iv === 7 && (tr === 'maj' || tr === 'aug')) || (iv === 11 && tr === 'dim'))) || (p.min && ((iv === 7 && (tr === 'maj' || tr === 'min')) || (iv === 11 && tr === 'dim'))) ? 'D'
    : p.min && iv === 10 && tr === 'maj' ? 'VII' : j.startsWith('Dominante secundaria') ? 'sec' : j === 'Tónica' ? 'T' : j === 'Subdominante' ? 'S' : 'out';
  if (cls === 'D') { add(0, tonic, 'resuelve a la tónica'); add(p.min ? 8 : 9, p.min ? 'maj' : 'min', 'resolución rota'); }
  else if (cls === 'VII') { add(3, 'maj', 'resuelve al relativo mayor'); add(0, 'min', 'resuelve a la tónica'); }
  else if (cls === 'sec') { const d = inKey(iv + 5); if (d && d[0] === 7) add(7, 'maj', 'resuelve', 'dom'); else if (d) add(d[0], d[1], 'resuelve'); } // hacia el V: la dominante, con su séptima
  else if (cls === 'T') { add(5, tonic, 'subdominante'); if (p.min) add(8, 'maj', 'sexto grado'); else add(2, 'min', 'subdominante'); add(7, 'maj', 'dominante', 'dom'); }
  else if (cls === 'S') { add(7, 'maj', 'dominante', 'dom'); add(0, tonic, 'vuelve a la tónica'); }
  else {
    if (dom) { const a = inKey(iv + 5), b = inKey(iv + 11); if (a) add(a[0], a[1], 'resuelve una quinta abajo'); if (b) add(b[0], b[1], 'resuelve por semitono'); }
    add(0, tonic, 'vuelve a la tónica');
  }
  if (nc && String(next) !== String(active)) {
    const niv = (pcOf(nc.r) - p.t + 12) % 12, ntr = triad(nc.q);
    if (niv !== 0 && ntr !== 'dim' && set.some((d) => d[0] === niv && d[1] === ntr)) add(niv + 7, 'maj', 'dominante secundaria hacia ' + roman(chord(nc.r + TRI[ntr]), key), 'sec', 'append');
  }
  if (!p.min && (cls === 'D' || cls === 'T' || cls === 'S')) for (const [tiv, ty] of [[10, 'maj'], [5, 'min'], [8, 'maj']]) add(tiv, ty, 'préstamo del modo menor');
  return rows;
}

// ---------- bajos ----------
// Bajos que se pueden mover bajo el acorde activo: sus inversiones ('replace' cambia el acorde por esa versión)
// y acordes de paso hacia el que sigue ('append' va después del activo, en el mismo compás).
export function bassMoves({ key, active, next }) {
  const c = chord(String(active || '')); if (!c) return [];
  const ct = chordTones(active), p = parseKey(key), rows = [], base = c.r + c.q;
  const push = (sym, why, put) => { if (!rows.some((r) => r.sym === sym && r.put === put)) rows.push({ sym, why, put }); };
  if (!c.b && c.q !== '5') {
    const third = ct.ivs.includes(4) ? 4 : ct.labels.includes('b3') ? 3 : null;
    const fi = ct.labels.findIndex((l) => l === '5' || l === 'b5' || l === '#5'), fifth = fi >= 0 ? ct.ivs[fi] : null;
    const sev = ct.ivs.includes(10) ? 10 : ct.ivs.includes(11) ? 11 : qtype(c.q) === 'dim' && /7/.test(c.q) ? 9 : null;
    const tone = (iv, steps) => easy(spell(c.r, iv, steps, key), pcOf(c.r) + iv, key);
    if (third != null) push(base + '/' + tone(third, 2), 'bajo en la tercera', 'replace');
    if (fifth != null) push(base + '/' + tone(fifth, 4), 'bajo en la quinta', 'replace');
    if (sev != null) push(base + '/' + tone(sev, 6), 'bajo en la séptima', 'replace');
  }
  const nc = chord(String(next || '')); if (!nc) return rows;
  const nt = chordTones(next), bA = pcOf(c.b || c.r), bN = pcOf(nc.b || nc.r); if (bA === bN) return rows;
  const scale = p.min ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11], inScale = (pc) => scale.includes((pc - p.t + 12) % 12);
  const nameOf = (pc) => degName(key, pc - p.t), up = (bN - bA + 12) % 12 <= 6, dir = up ? 1 : 11, between = [];
  for (let x = (bA + dir) % 12; x !== bN; x = (x + dir) % 12) if (inScale(x)) between.push(x);
  if (between.length === 1 || between.length === 2) for (const x of between) {
    const why = `de paso hacia ${next} (bajo ${c.b || c.r} - ${nameOf(x)} - ${nc.b || nc.r})`, i = nt.pcs.indexOf(x);
    if (i >= 0 && ['3', 'b3', '5', 'b5', '#5', '7', 'b7'].includes(nt.labels[i])) { push(nc.r + nc.q + '/' + nameOf(x), why, 'append'); continue; }
    // Si no, la triada del tono que tiene esa nota como tercera (G/B entre C y Am). Nunca una disminuida.
    const d = DIA[p.min ? 'min' : 'maj'].find((z) => !z[3] && ((z[1] === 'maj' && (p.t + z[0] + 4) % 12 === x) || (z[1] === 'min' && (p.t + z[0] + 3) % 12 === x)));
    // Si esa triada es el propio acorde activo, se ofrece con su cifrado completo (G7/B y no G/B): es su inversión, puesta de paso.
    if (d && (p.t + d[0]) % 12 === pcOf(c.r) && !c.b && ct.pcs.includes(x)) push(base + '/' + nameOf(x), why, 'append');
    else if (d) push(degName(key, d[0]) + TRI[d[1]] + '/' + nameOf(x), why, 'append');
  }
  // Bajo que baja por grado bajo el mismo acorde (Am - Am/G - F). Con séptima no: esa nota ya es una inversión o choca con ella.
  // Tampoco si el acorde ya trae su bajo escrito: se ofrecería otra vez el mismo acorde.
  const fall = (pcOf(c.r) - bN + 12) % 12;
  if (!c.b && !up && fall >= 3 && fall <= 5 && !ct.ivs.includes(10) && !ct.ivs.includes(11)) {
    let x = (pcOf(c.r) + 11) % 12; while (!inScale(x)) x = (x + 11) % 12;
    push(base + '/' + nameOf(x), 'bajo que baja', 'append');
  }
  return rows;
}

// ---------- los acordes de un riff ----------
// cells['<p>,<cuerda>'] = traste y sm la altura de cada cuerda al aire: regresa, por cada tiempo donde suenan dos notas o más
// que forman un acorde, {p, name, notes, show}. notes son sus notas de la grave a la aguda, sin repetir. show dice si ese
// nombre se escribe: cuando cambia, y en el primero de cada compás.
// Las alturas que suenan en cada tiempo de un riff: [[p, [midis de grave a aguda]]], en orden.
function riffTimes(cells, sm) {
  const by = new Map(), int = Number.isInteger;
  for (const k of Object.keys(cells || {})) {
    const [p, s] = k.split(',').map(Number), f = cells[k];
    if (!int(p) || p < 0 || !int(s) || s < 0 || s >= sm.length || !int(f)) continue;
    if (!by.has(p)) by.set(p, []);
    by.get(p).push(sm[s] + f);
  }
  return [...by.keys()].sort((a, b) => a - b).map((p) => [p, by.get(p).sort((a, b) => a - b)]);
}
export function riffChords(cells, sm, key) {
  const out = []; let prev = null, bar = -1;
  for (const [p, ms] of riffTimes(cells, sm)) {
    const name = ms.length > 1 ? nameNotes(ms.map((m) => m % 12), ms[0] % 12, key) : null, b = Math.floor(p / 16);
    if (name) out.push({ p, name, notes: [...new Set(ms.map((m) => nm(m % 12, key)))], show: name !== prev || b !== bar });
    prev = name; bar = b;
  }
  return out;
}
// Las notas sueltas de un riff (una línea de bajo, un solo): por cada tiempo donde suena una sola nota, {p, name, show, note}.
// show dice si el nombre se escribe: cuando la nota cambia, y en la primera de cada compás.
export function riffNotes(cells, sm, key) {
  const out = []; let prev = null, bar = -1;
  for (const [p, ms] of riffTimes(cells, sm)) {
    const name = ms.length === 1 ? nm(ms[0] % 12, key) : null, b = Math.floor(p / 16);
    if (name) out.push({ p, name, show: name !== prev || b !== bar, note: true });
    prev = name; bar = b;
  }
  return out;
}
// Los acordes distintos de un riff, en el orden en que aparecen.
export const chordList = (chords) => [...new Set((chords || []).map((c) => c.name))];
// El riff que nombra el texto de un compás de una parte ("RIFF A", "riff a (2) palm mute"): el índice del nombre más largo con
// que empieza el texto, sin partir una palabra. -1 si ninguno.
export function riffNamed(text, names) {
  const norm = (v) => String(v ?? '').trim().replace(/\s+/g, ' ').toUpperCase(), t = norm(text);
  let best = -1, len = 0;
  (names || []).forEach((raw, i) => { const n = norm(raw); if (!n || n.length <= len || !t.startsWith(n)) return; const c = t[n.length]; if (c !== undefined && /[\p{L}\p{N}]/u.test(c)) return; best = i; len = n.length; });
  return best;
}
// Para el análisis: un compás sin acorde en el General toma el texto que da fill(secId, barId) (los acordes del riff que ahí
// nombra una parte) y queda marcado con riff. Regresa secciones nuevas; las que recibe no se tocan.
export function withRiffChords(secs, fill) {
  return (secs || []).map((x) => ({ ...x, bars: (x.bars || []).map((b) => { if (String(b.text ?? '').trim()) return b; const t = fill(x.id, b.id); return t ? { ...b, text: t, riff: true } : b; }) }));
}
