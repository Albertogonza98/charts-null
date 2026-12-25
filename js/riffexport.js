// Exportar un riff a MIDI y a MusicXML, para abrirlo en otro programa o pasárselo a otro músico.
// Funciones puras: sin DOM. Reciben el riff ya resuelto a alturas:
//   { title, bars, tempo, key, kind, voices: [{ name, strings, notes: [{ p, m, s, f }] }] }
// p es la posición en semicorcheas desde el inicio (16 por compás), m la altura MIDI que suena,
// s la cuerda (0 es la más grave) y f el traste. La primera voz es el riff; la segunda, si hay, su segunda voz.
// El riff solo guarda dónde empieza cada nota: aquí cada nota dura hasta la siguiente, y la última hasta el final.
import { parseKey } from './theory.js';

const isInt = Number.isInteger;
const plain = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const bpmOf = (t) => { const v = Math.round(+t); return v >= 20 && v <= 300 ? v : 120; };
const barsOf = (b) => (isInt(b) && b >= 1 && b <= 64 ? b : 1);

// Las notas agrupadas por posición, en orden: [{ p, len, notes }] con len en semicorcheas.
export function riffEvents(notes, bars) {
  const total = barsOf(bars) * 16, by = new Map();
  for (const q of Array.isArray(notes) ? notes : []) {
    if (!q || !isInt(q.p) || q.p < 0 || q.p >= total || !isInt(q.m) || q.m < 0 || q.m > 127) continue;
    if (!by.has(q.p)) by.set(q.p, []);
    if (!by.get(q.p).some((x) => x.m === q.m)) by.get(q.p).push(q);
  }
  const ps = [...by.keys()].sort((a, b) => a - b);
  return ps.map((p, i) => ({ p, len: (i + 1 < ps.length ? ps[i + 1] : total) - p, notes: by.get(p).sort((a, b) => a.m - b.m) }));
}

// Nombre del archivo: sin acentos ni símbolos, para que cualquier sistema lo acepte.
export function fileName(song, riff, ext) {
  const clean = (s) => plain(s).replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return ([clean(song), clean(riff)].filter(Boolean).join('-') || 'riff') + '.' + ext;
}

// ---------- MIDI ----------
// Archivo MIDI estándar, formato 1: una pista con el tempo y el compás, y una pista por voz.
const PPQ = 480, TICK = PPQ / 4, PROGRAM = { guitarra: 25, bajo: 33 }; // 25: guitarra acústica de acero; 33: bajo eléctrico con dedos
const u16 = (n) => [(n >> 8) & 255, n & 255], u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const vlq = (n) => { const out = [n & 127]; while ((n >>= 7)) out.unshift((n & 127) | 128); return out; };
const text = (s) => [...plain(s)].map((c) => c.charCodeAt(0)).filter((c) => c >= 32 && c < 127).slice(0, 100);
const meta = (type, data) => [0xff, type, ...vlq(data.length), ...data];
// events: [tick, orden, bytes]; en el mismo tick van primero los apagados (orden 0) y luego los encendidos.
function track(events) {
  const body = []; let at = 0;
  events.sort((a, b) => a[0] - b[0] || a[1] - b[1]).forEach(([tick, , bytes]) => { body.push(...vlq(tick - at), ...bytes); at = tick; });
  body.push(0, ...meta(0x2f, []));
  return [0x4d, 0x54, 0x72, 0x6b, ...u32(body.length), ...body];
}
export function riffMidi({ title, bars, tempo, kind, voices }) {
  const us = Math.round(60000000 / bpmOf(tempo)), vs = (Array.isArray(voices) ? voices : []).slice(0, 2);
  const tracks = [track([[0, 1, meta(3, text(title))], [0, 1, meta(0x51, [(us >> 16) & 255, (us >> 8) & 255, us & 255])], [0, 1, meta(0x58, [4, 2, 24, 8])]])];
  // La batería va en el canal de percusión (el 10, que aquí es el 9), donde cada nota es una pieza y no hay instrumento que
  // elegir; la fuerza sale del tipo de golpe (v: 2 acento, 3 fantasma). Cada golpe dura una semicorchea.
  const drum = kind === 'bateria', VEL = { 2: 124, 3: 48 };
  vs.forEach((v, i) => {
    const ch = drum ? 9 : i, ev = [[0, 1, meta(3, text(v.name))]];
    if (!drum) ev.push([0, 1, [0xc0 | ch, PROGRAM[kind] ?? PROGRAM.guitarra]]);
    riffEvents(v.notes, bars).forEach((e) => e.notes.forEach((q) => { ev.push([e.p * TICK, 2, [0x90 | ch, q.m, drum ? VEL[q.v] || 96 : 90]]); ev.push([(e.p + (drum ? 1 : e.len)) * TICK, 0, [0x80 | ch, q.m, 0]]); }));
    tracks.push(track(ev));
  });
  return new Uint8Array([0x4d, 0x54, 0x68, 0x64, ...u32(6), ...u16(1), ...u16(tracks.length), ...u16(PPQ), ...tracks.flat()]);
}

// ---------- MusicXML ----------
const xesc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
// Figuras que se pueden escribir con una sola nota, en semicorcheas: [nombre, con puntillo].
const TYPE = { 1: ['16th', 0], 2: ['eighth', 0], 3: ['eighth', 1], 4: ['quarter', 0], 6: ['quarter', 1], 8: ['half', 0], 12: ['half', 1], 16: ['whole', 0] };
const SIZES = [16, 12, 8, 6, 4, 3, 2, 1];
// Parte un tramo en figuras que se leen bien: ninguna cruza la barra de compás; fuera de un tiempo fuerte
// la figura llega cuando mucho al siguiente tiempo, y desde el tiempo 2 o el 4 no pasa de una negra.
function pieces(p, len) {
  const out = [];
  while (len > 0) {
    const b = p % 16, room = b === 0 ? 16 : b % 8 === 0 ? 8 : b % 4 === 0 ? 4 : 4 - (b % 4);
    const v = SIZES.find((x) => x <= Math.min(room, len, 16 - b));
    out.push({ p, len: v }); p += v; len -= v;
  }
  return out;
}
// Armadura: número de sostenidos (positivo) o bemoles (negativo). Un tono menor usa la de su relativo mayor.
const FIFTHS = { C: 0, G: 1, D: 2, A: 3, E: 4, B: 5, 'F#': 6, 'C#': 7, 'G#': 8, 'D#': 9, 'A#': 10, F: -1, Bb: -2, Eb: -3, Ab: -4, Db: -5, Gb: -6, Cb: -7 };
function keyOf(key) {
  const ok = /^[A-G][#b]?m?$/.test(String(key || '')), p = parseKey(ok ? key : 'C');
  let f = (FIFTHS[p.root] ?? 0) - (p.min ? 3 : 0);
  if (f > 7) f -= 12; if (f < -7) f += 12;
  return { fifths: f, min: p.min };
}
const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'], FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const ORDER = 'FCGDAEB'; // orden en que entran los sostenidos; los bemoles, al revés
// La alteración que la armadura le da a una letra.
const sigAlter = (step, fifths) => (fifths > 0 && ORDER.indexOf(step) < fifths ? 1 : fifths < 0 && 6 - ORDER.indexOf(step) < -fifths ? -1 : 0);
const pitchOf = (m, fifths) => { const nm = (fifths < 0 ? FLATS : SHARPS)[m % 12]; return { step: nm[0], alter: nm[1] === '#' ? 1 : nm[1] === 'b' ? -1 : 0, octave: Math.floor(m / 12) - 1 }; };
const ACC = { 1: 'sharp', 0: 'natural', '-1': 'flat' };

function partXML(v, o, first) {
  const total = o.bars * 16, ev = riffEvents(v.notes, o.bars), strings = isInt(v.strings) && v.strings > 0 ? v.strings : 6;
  // La línea de tiempo completa en tramos: silencio hasta la primera nota, y cada nota hasta la siguiente.
  const spans = [];
  if (!ev.length) spans.push({ p: 0, len: total, e: null });
  else { if (ev[0].p > 0) spans.push({ p: 0, len: ev[0].p, e: null }); ev.forEach((e) => spans.push({ p: e.p, len: e.len, e })); }
  const bars = Array.from({ length: o.bars }, () => []);
  spans.forEach((sp) => { const ps = pieces(sp.p, sp.len); ps.forEach((x, i) => bars[Math.floor(x.p / 16)].push({ ...x, e: sp.e, stop: !!sp.e && i > 0, start: !!sp.e && i < ps.length - 1 })); });
  const figure = (len) => `<type>${TYPE[len][0]}</type>${TYPE[len][1] ? '<dot/>' : ''}`;
  return bars.map((list, bi) => {
    const state = {}; // alteración vigente de cada nota escrita en este compás
    const body = list.map((x) => {
      if (!x.e) return `<note><rest/><duration>${x.len}</duration><voice>1</voice>${figure(x.len)}</note>`;
      return x.e.notes.map((q, i) => {
        const pt = pitchOf(q.m, o.key.fifths), k = pt.step + pt.octave, was = k in state ? state[k] : sigAlter(pt.step, o.key.fifths);
        state[k] = pt.alter;
        const acc = was !== pt.alter && !x.stop ? `<accidental>${ACC[pt.alter]}</accidental>` : '';
        const tech = isInt(q.s) && isInt(q.f) && q.s >= 0 && q.s < strings && q.f >= 0 ? `<technical><string>${strings - q.s}</string><fret>${q.f}</fret></technical>` : '';
        const tied = (x.stop ? '<tied type="stop"/>' : '') + (x.start ? '<tied type="start"/>' : '');
        return `<note>${i ? '<chord/>' : ''}<pitch><step>${pt.step}</step>${pt.alter ? `<alter>${pt.alter}</alter>` : ''}<octave>${pt.octave}</octave></pitch><duration>${x.len}</duration>`
          + `${x.stop ? '<tie type="stop"/>' : ''}${x.start ? '<tie type="start"/>' : ''}<voice>1</voice>${figure(x.len)}${acc}${tied || tech ? `<notations>${tied}${tech}</notations>` : ''}</note>`;
      }).join('');
    }).join('');
    const clef = o.kind === 'bajo' ? '<sign>F</sign><line>4</line>' : '<sign>G</sign><line>2</line>';
    const head = bi ? '' : `<attributes><divisions>4</divisions><key><fifths>${o.key.fifths}</fifths>${o.key.min ? '<mode>minor</mode>' : ''}</key><time><beats>4</beats><beat-type>4</beat-type></time>`
      + `<clef>${clef}<clef-octave-change>-1</clef-octave-change></clef></attributes>`
      + (first ? `<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>${o.tempo}</per-minute></metronome></direction-type><sound tempo="${o.tempo}"/></direction>` : '');
    return `<measure number="${bi + 1}">${head}${body}</measure>`;
  }).join('\n');
}
// Partitura en MusicXML 4.0 (partwise): una parte por voz, en 4/4, con la cuerda y el traste de cada nota.
// La guitarra y el bajo suenan una octava abajo de como se escriben: aquí van las alturas reales y la clave lo indica.
export function riffMusicXML({ title, bars, tempo, key, kind, voices }) {
  const o = { bars: barsOf(bars), tempo: bpmOf(tempo), key: keyOf(key), kind }, vs = (Array.isArray(voices) ? voices : []).slice(0, 2);
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">
<score-partwise version="4.0">
<work><work-title>${xesc(title)}</work-title></work>
<part-list>${vs.map((v, i) => `<score-part id="P${i + 1}"><part-name>${xesc(v.name)}</part-name></score-part>`).join('')}</part-list>
${vs.map((v, i) => `<part id="P${i + 1}">\n${partXML(v, o, i === 0)}\n</part>`).join('\n')}
</score-partwise>
`;
}
