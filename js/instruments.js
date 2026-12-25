// Ayudas visuales para componer: diapasón de guitarra y bajo, y teclado de piano.
import { chord as parseChord, qtype, pcOf, nm, parseKey } from './theory.js';

export const TUNINGS = {
  guitarra: [
    ['Estándar', ['E', 'A', 'D', 'G', 'B', 'E']],
    ['Drop D', ['D', 'A', 'D', 'G', 'B', 'E']],
    ['Medio tono abajo', ['Eb', 'Ab', 'Db', 'Gb', 'Bb', 'Eb']],
    ['Un tono abajo', ['D', 'G', 'C', 'F', 'A', 'D']],
    ['Drop C', ['C', 'G', 'C', 'F', 'A', 'D']],
    ['DADGAD', ['D', 'A', 'D', 'G', 'A', 'D']],
    ['Open G', ['D', 'G', 'D', 'G', 'B', 'D']],
    ['7 cuerdas', ['B', 'E', 'A', 'D', 'G', 'B', 'E']],
  ],
  bajo: [
    ['4 cuerdas', ['E', 'A', 'D', 'G']],
    ['5 cuerdas', ['B', 'E', 'A', 'D', 'G']],
    ['Drop D', ['D', 'A', 'D', 'G']],
    ['Medio tono abajo', ['Eb', 'Ab', 'Db', 'Gb']],
    ['6 cuerdas', ['B', 'E', 'A', 'D', 'G', 'C']],
  ],
};
// La batería no tiene ayuda visual, así que kindOf no la nombra; lleva ritmos en lugar de riffs.
export const isDrums = (inst) => /bater|drum|percu/i.test(inst);
export function kindOf(inst) {
  if (/guitar/i.test(inst)) return 'guitarra';
  if (/bajo|bass/i.test(inst)) return 'bajo';
  if (/teclad|piano|key|sinte/i.test(inst)) return 'piano';
  return null;
}

const IV = { 0: 'R', 1: 'b2', 2: '2', 3: 'b3', 4: '3', 5: '4', 6: 'b5', 7: '5', 8: '#5', 9: '6', 10: 'b7', 11: '7' };
// Notas de un acorde a partir de su cifrado: raíz, intervalos y bajo.
export function chordTones(sym) {
  const first = String(sym || '').trim().split(/\s+/).find((t) => parseChord(t));
  const c = first && parseChord(first);
  if (!c) return null;
  const q = c.q, ty = qtype(q);
  let set;
  if (/^5$/.test(q)) set = [0, 7];
  else if (ty === 'hdim') set = [0, 3, 6, 10];
  else if (ty === 'dim') set = /7/.test(q) ? [0, 3, 6, 9] : [0, 3, 6];
  else if (ty === 'aug') set = [0, 4, 8];
  else if (ty === 'min') set = [0, 3, 7];
  else set = [0, 4, 7];
  const lab = {}; // cómo se llama la nota cuando el cifrado la nombra distinto que el intervalo (#9 y no b3)
  const add = (iv, l) => { set.push(iv); lab[iv] = l; };
  if (/sus2/.test(q)) set = set.map((x) => (x === 3 || x === 4 ? 2 : x));
  else if (/sus/.test(q)) set = set.map((x) => (x === 3 || x === 4 ? 5 : x));
  if (ty !== 'hdim' && ty !== 'dim') {
    if (/maj(7|9|11|13)|M7|Δ/.test(q)) set.push(11);
    else if (/(^|[^d])(7|9|11|13)/.test(q.replace(/add\d+/, '').replace(/6\/?9/, ''))) set.push(10); // C69 es sexta y novena, sin séptima
  }
  // Una 9, 11 o 13 natural solo cuenta si no lleva b o # delante: E7#9 no tiene además la novena natural.
  if (/6/.test(q) && !/b6/.test(q)) add(9, '6');
  if (/add2/.test(q)) add(2, '2');
  else if (/(^|[^b#])9/.test(q)) add(2, '9');
  if (/(^|[^b#])11/.test(q)) add(5, '11');
  if (/#11/.test(q)) add(6, '#11');
  if (/(^|[^b#])13/.test(q)) add(9, '13');
  if (/b13/.test(q)) add(8, 'b13');
  if (/b5/.test(q) && ty !== 'hdim') set = set.map((x) => (x === 7 ? 6 : x));
  if (/#5/.test(q)) set = set.map((x) => (x === 7 ? 8 : x));
  if (/b9/.test(q)) add(1, 'b9');
  if (/#9/.test(q)) add(3, '#9');
  if (ty === 'dim' && set.includes(9)) lab[9] = 'bb7'; // la séptima del disminuido es disminuida, no una sexta
  const root = pcOf(c.r);
  set = [...new Set(set)];
  return { sym: first, root, ivs: set, pcs: set.map((x) => (root + x) % 12), bass: c.b ? pcOf(c.b) : null, labels: set.map((x) => lab[x] || IV[x]) };
}
// El nombre del intervalo: el que da el cifrado si la nota es del acorde (#9 y no b3); si no, el de la tabla.
const ivOf = (ct, pc) => { if (!ct) return ''; const i = ct.pcs.indexOf(((pc % 12) + 12) % 12); return i >= 0 ? ct.labels[i] : IV[(pc - ct.root + 12) % 12]; };

// Diapasón: cuerdas de grave (abajo) a aguda (arriba), como en la tablatura.
export function fretboardSVG({ tuning, ct, key, showScale, labels, picks, frets = 15 }) {
  const n = tuning.length, cw = 46, top = 22, gap = 26, left = 34, H = top + (n - 1) * gap + 30, W = left + (frets + 1) * cw + 8;
  const p = parseKey(key || 'C'), scale = new Set((p.min ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]).map((i) => (p.t + i) % 12));
  const sy = (s) => top + (n - 1 - s) * gap;
  const fx = (f) => left + f * cw + cw / 2;
  let g = '';
  // trastes y marcas
  for (let f = 0; f <= frets; f++) {
    const x = left + f * cw;
    if (f > 0) g += `<line x1="${x}" y1="${top}" x2="${x}" y2="${sy(0)}" class="${f === 1 ? 'nut' : 'fr'}"/>`;
    if ([3, 5, 7, 9, 15].includes(f)) g += `<circle cx="${fx(f)}" cy="${(top + sy(0)) / 2}" r="5" class="inl"/>`;
    if (f === 12) g += `<circle cx="${fx(f)}" cy="${(top + sy(0)) / 2 - gap}" r="5" class="inl"/><circle cx="${fx(f)}" cy="${(top + sy(0)) / 2 + gap}" r="5" class="inl"/>`;
    if (f > 0) g += `<text x="${fx(f)}" y="${H - 6}" class="fn2">${f}</text>`;
  }
  g += `<line x1="${left + cw}" y1="${top}" x2="${left + (frets + 1) * cw}" y2="${top}" class="fr"/>`;
  tuning.forEach((t, s) => {
    const y = sy(s);
    g += `<line x1="${left + cw}" y1="${y}" x2="${left + (frets + 1) * cw}" y2="${y}" class="st" style="stroke-width:${1 + (n - 1 - s) * 0.35}"/>`;
    g += `<text x="${left - 8}" y="${y + 4}" class="tun">${t}</text>`;
    const open = pcOf(t);
    for (let f = 0; f <= frets; f++) {
      const pc = (open + f) % 12, x = fx(f), tone = ct && ct.pcs.includes(pc), picked = picks && picks[s] === f;
      const lab = labels === 'iv' && ct ? ivOf(ct, pc) : nm(pc, key);
      if (tone || picked) g += `<circle cx="${x}" cy="${y}" r="10.5" class="${tone ? (pc === ct.root ? 'rt' : 'tn') : 'pk0'}${picked ? ' pk' : ''}"/><text x="${x}" y="${y + 3.8}" class="lb${tone ? '' : ' lbd'}">${lab}</text>`;
      else if (showScale && scale.has(pc)) g += `<circle cx="${x}" cy="${y}" r="4" class="sc"/>`;
      g += `<rect x="${x - cw / 2}" y="${y - gap / 2}" width="${cw}" height="${gap}" class="hit" data-st="${s}" data-fr="${f}"><title>${nm(pc, key)}</title></rect>`;
    }
  });
  return `<svg class="fb" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Diapasón">${g}</svg>`;
}

// Teclado de dos octavas desde Do; picks es un Set de números de tecla (0-23).
export function pianoSVG({ ct, key, showScale, labels, picks }) {
  const ww = 30, wh = 120, bw = 19, bh = 74, whites = [0, 2, 4, 5, 7, 9, 11], blacks = { 1: 0, 3: 1, 6: 3, 8: 4, 10: 5 };
  const p = parseKey(key || 'C'), scale = new Set((p.min ? [0, 2, 3, 5, 7, 8, 10] : [0, 2, 4, 5, 7, 9, 11]).map((i) => (p.t + i) % 12));
  let w = '', b = '', W = ww * 14 + 2;
  const mark = (k, cx, cy, white) => {
    const pc = k % 12, tone = ct && ct.pcs.includes(pc), picked = picks && picks.has(k);
    const lab = labels === 'iv' && ct ? ivOf(ct, pc) : nm(pc, key);
    if (tone || picked) return `<circle cx="${cx}" cy="${cy}" r="10" class="${tone ? (pc === ct.root ? 'rt' : 'tn') : 'pk0'}${picked ? ' pk' : ''}"/><text x="${cx}" y="${cy + 3.8}" class="lb${tone ? '' : ' lbd'}">${lab}</text>`;
    if (showScale && scale.has(pc)) return `<circle cx="${cx}" cy="${cy}" r="4" class="sc${white ? '' : ' scb'}"/>`;
    return '';
  };
  for (let o = 0; o < 2; o++) {
    whites.forEach((pc, i) => { const k = o * 12 + pc, x = 1 + (o * 7 + i) * ww;
      w += `<rect x="${x}" y="1" width="${ww}" height="${wh}" class="wk hit" data-k="${k}"><title>${nm(pc, key)}</title></rect>${mark(k, x + ww / 2, wh - 18, true)}`;
      if (pc === 0) w += `<text x="${x + ww / 2}" y="${wh + 14}" class="fn2">C${o + 3}</text>`; });
    Object.entries(blacks).forEach(([pc, after]) => { const k = o * 12 + +pc, x = 1 + (o * 7 + after) * ww + ww - bw / 2;
      b += `<rect x="${x}" y="1" width="${bw}" height="${bh}" class="bk hit" data-k="${k}"><title>${nm(+pc, key)}</title></rect>${mark(k, x + bw / 2, bh - 14, false)}`; });
  }
  return `<svg class="pno" viewBox="0 0 ${W} ${wh + 20}" width="${W}" height="${wh + 20}" role="img" aria-label="Teclado">${w}${b}</svg>`;
}

// Nombre del acorde a partir de las notas tocadas (null si no se reconoce).
const SHAPES = [['', [0, 4, 7]], ['m', [0, 3, 7]], ['7', [0, 4, 7, 10]], ['maj7', [0, 4, 7, 11]], ['m7', [0, 3, 7, 10]],
  ['sus4', [0, 5, 7]], ['sus2', [0, 2, 7]], ['5', [0, 7]], ['dim', [0, 3, 6]], ['aug', [0, 4, 8]], ['6', [0, 4, 7, 9]],
  ['m6', [0, 3, 7, 9]], ['m7b5', [0, 3, 6, 10]], ['dim7', [0, 3, 6, 9]], ['add9', [0, 2, 4, 7]], ['madd9', [0, 2, 3, 7]],
  ['9', [0, 2, 4, 7, 10]], ['maj9', [0, 2, 4, 7, 11]], ['m9', [0, 2, 3, 7, 10]], ['7sus4', [0, 5, 7, 10]], ['mMaj7', [0, 3, 7, 11]],
  ['7', [0, 4, 10]], ['maj7', [0, 4, 11]], ['m7', [0, 3, 10]]];
export function nameNotes(pcsIn, bass, key) {
  const pcs = [...new Set(pcsIn)];
  if (pcs.length < 2 || (pcs.length === 2 && (pcs[1] - pcs[0] + 12) % 12 !== 7 && (pcs[0] - pcs[1] + 12) % 12 !== 7)) return null; // 2 notas: solo quinta (power chord)
  const roots = bass != null ? [bass, ...pcs.filter((p) => p !== bass)] : pcs;
  const shape = (r) => { const set = pcs.map((p) => (p - r + 12) % 12).sort((a, b) => a - b), f = SHAPES.find(([, ivs]) => ivs.length === set.length && set.every((v, i) => v === ivs[i])); return f ? nm(r, key) + f[0] + (bass != null && bass !== r ? '/' + nm(bass, key) : '') : null; };
  // El bajo como tónica va primero: B D F A con Si abajo es Bm7b5, no Dm6/B.
  if (bass != null) { const own = shape(bass); if (own) return own; const clean = anyChord(pcs, [bass], bass, key, 0); if (clean) return clean; }
  for (const [q, ivs] of SHAPES) {
    if (ivs.length !== pcs.length) continue;
    for (const r of roots) {
      const set = pcs.map((p) => (p - r + 12) % 12).sort((a, b) => a - b);
      if (set.every((v, i) => v === ivs[i])) return nm(r, key) + q + (bass != null && bass !== r ? '/' + nm(bass, key) : '');
    }
  }
  return anyChord(pcs, roots, bass, key, 2);
}
// Lo que no está en la tabla de formas: el nombre se arma por intervalos (tercera, séptima, tensiones) para cada tónica posible
// y gana la que necesita menos explicaciones. null si ninguna lectura cuesta max o menos.
function anyChord(pcs, roots, bass, key, max) {
  let best = null;
  roots.forEach((r, i) => {
    const I = new Set(pcs.map((p) => (p - r + 12) % 12)), h = (x) => I.has(x);
    const maj = h(4), min = !maj && h(3), sus4 = !maj && !min && h(5), sus2 = !maj && !min && !sus4 && h(2), third = maj || min;
    const sev = h(10) ? '' : h(11) ? 'maj' : null, nine = h(2) && !sus2, elev = h(5) && !sus4, six = h(9), alt = [];
    let pen = i ? 1 : 0, q = '';
    if (h(10) && h(11)) pen += 3;
    if (sev != null) q = sev + (six ? '13' : elev && min ? '11' : nine ? '9' : '7');
    else if (six) q = nine ? '69' : '6';
    else if (nine) { q = 'add9'; pen++; }
    if (elev && !(min && sev != null && !six)) { alt.push('add11'); pen++; }
    if (h(1)) alt.push('b9');
    if (maj && h(3)) alt.push('#9');
    if (h(6)) alt.push(h(7) ? '#11' : 'b5');
    if (h(8)) alt.push(h(7) ? 'b13' : '#5');
    pen += alt.filter((a) => a[0] !== 'a').length;
    if (sus4 || sus2) pen++;
    if (!third && !sus4 && !sus2) { if (!q && !alt.length) return; pen += 2; alt.push('(no3)'); }
    if (sev == null && alt.some((a) => a === 'b9' || a === '#9' || a === '#11' || a === 'b13')) pen += 2; // tensiones sin séptima: mala lectura
    const name = nm(r, key) + (min ? 'm' : '') + q + alt.join('') + (sus4 ? 'sus4' : sus2 ? 'sus2' : '') + (bass != null && bass !== r ? '/' + nm(bass, key) : '');
    if (!best || pen < best.pen) best = { pen, name };
  });
  return best && best.pen <= max ? best.name : null;
}

// Texto para anotar en el compás a partir de lo que se tocó. El nombre sale de las notas tocadas, no del compás.
export function shapeText({ kind, tuning, picks, keys, key }) {
  if (kind === 'piano') {
    const ks = [...keys].sort((a, b) => a - b);
    if (!ks.length) return '';
    const notes = ks.map((k) => nm(k % 12, key)).join('-'), n = nameNotes(ks.map((k) => k % 12), ks[0] % 12, key);
    return n ? n + ' (' + notes + ')' : notes;
  }
  if (!picks.some((f) => f != null)) return '';
  const pcs = picks.map((f, s) => (f == null ? null : (pcOf(tuning[s]) + f) % 12)).filter((p) => p != null);
  const n = nameNotes(pcs, pcs[0], key);
  if (kind === 'bajo') { const notes = pcs.map((p) => nm(p, key)).join('-'); return n && new Set(pcs).size > 2 ? n + ' (' + notes + ')' : notes; }
  const big = picks.some((f) => f != null && f > 9);
  const shape = picks.map((f) => (f == null ? 'x' : String(f))).join(big ? '-' : '');
  return (n ? n + ' ' : '') + '(' + shape + ')';
}
