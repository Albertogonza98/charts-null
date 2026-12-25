// Pruebas de la exportación de riffs a MIDI y MusicXML (no necesitan navegador).
// Correr: cd tests && npm run test:export
import assert from 'node:assert/strict';
import * as X from '../js/riffexport.js';

let n = 0;
function t(name, fn) { fn(); n++; console.log('ok  ' + name); }

// Riff de un compás en guitarra: Mi grave al aire, luego Sol y Si juntos, luego La.
const N1 = [{ p: 0, m: 40, s: 0, f: 0 }, { p: 4, m: 43, s: 0, f: 3 }, { p: 4, m: 47, s: 1, f: 2 }, { p: 10, m: 45, s: 1, f: 0 }];
const riff = (o = {}) => ({ title: 'Canción - RIFF A', bars: 1, tempo: 100, key: 'C', kind: 'guitarra', voices: [{ name: 'Guitarra', strings: 6, notes: N1 }], ...o });

// ---------- MIDI ----------
// Lector mínimo de un archivo MIDI: cabecera y, por pista, sus eventos con el tiempo absoluto en ticks.
function readMidi(u8) {
  let i = 0;
  const str = (k) => { const s = String.fromCharCode(...u8.slice(i, i + k)); i += k; return s; }, num = (k) => { let v = 0; while (k--) v = v * 256 + u8[i++]; return v; };
  assert.equal(str(4), 'MThd'); assert.equal(num(4), 6);
  const head = { format: num(2), ntrks: num(2), division: num(2) }, tracks = [];
  for (let k = 0; k < head.ntrks; k++) {
    assert.equal(str(4), 'MTrk'); const len = num(4), end = i + len, ev = []; let tick = 0;
    while (i < end) {
      let d = 0, b; do { b = u8[i++]; d = d * 128 + (b & 127); } while (b & 128);
      tick += d; const st = u8[i++];
      if (st === 0xff) { const type = u8[i++], l = u8[i++], data = [...u8.slice(i, i + l)]; i += l; ev.push({ tick, meta: type, data }); }
      else if ((st & 0xf0) === 0xc0) ev.push({ tick, prog: u8[i++], ch: st & 15 });
      else if ((st & 0xf0) === 0x90 || (st & 0xf0) === 0x80) { const note = u8[i++], vel = u8[i++]; ev.push({ tick, on: (st & 0xf0) === 0x90 && vel > 0, note, vel, ch: st & 15 }); }
      else assert.fail('evento que no espero: ' + st);
    }
    assert.equal(i, end, 'la longitud de la pista coincide con sus bytes');
    assert.deepEqual(ev[ev.length - 1].meta, 0x2f, 'la pista acaba con fin de pista');
    tracks.push(ev);
  }
  assert.equal(i, u8.length);
  return { head, tracks };
}
const notesOf = (ev) => ev.filter((e) => e.note != null).map((e) => e.tick + (e.on ? ' on ' : ' off ') + e.note);

t('MIDI: cabecera, tempo y compás', () => {
  const m = readMidi(X.riffMidi(riff()));
  assert.deepEqual(m.head, { format: 1, ntrks: 2, division: 480 });
  const tempo = m.tracks[0].find((e) => e.meta === 0x51), sig = m.tracks[0].find((e) => e.meta === 0x58);
  assert.equal(tempo.data[0] * 65536 + tempo.data[1] * 256 + tempo.data[2], 600000);   // 100 negras por minuto
  assert.deepEqual(sig.data, [4, 2, 24, 8]);
});
t('MIDI: cada nota dura hasta la siguiente y la última hasta el final del riff', () => {
  const m = readMidi(X.riffMidi(riff()));
  assert.deepEqual(notesOf(m.tracks[1]), ['0 on 40', '480 off 40', '480 on 43', '480 on 47', '1200 off 43', '1200 off 47', '1200 on 45', '1920 off 45']);
  assert.equal(m.tracks[1].find((e) => e.prog != null).prog, 25);
  assert.equal(readMidi(X.riffMidi(riff({ kind: 'bajo' }))).tracks[1].find((e) => e.prog != null).prog, 33);
});
t('MIDI: la segunda voz va en su propia pista y canal', () => {
  const v2 = { name: 'Guitarra 2', strings: 6, notes: [{ p: 0, m: 43, s: 0, f: 3 }, { p: 8, m: 47, s: 1, f: 2 }] };
  const m = readMidi(X.riffMidi(riff({ voices: [riff().voices[0], v2] })));
  assert.equal(m.head.ntrks, 3);
  assert.deepEqual(notesOf(m.tracks[2]), ['0 on 43', '960 off 43', '960 on 47', '1920 off 47']);
  assert.ok(m.tracks[1].filter((e) => e.note != null).every((e) => e.ch === 0) && m.tracks[2].filter((e) => e.note != null).every((e) => e.ch === 1));
});
t('MIDI: la misma nota repetida se apaga antes de volver a sonar', () => {
  const m = readMidi(X.riffMidi(riff({ voices: [{ name: 'G', strings: 6, notes: [{ p: 0, m: 40, s: 0, f: 0 }, { p: 2, m: 40, s: 0, f: 0 }] }] })));
  assert.deepEqual(notesOf(m.tracks[1]), ['0 on 40', '240 off 40', '240 on 40', '1920 off 40']);
});
t('MIDI: datos raros no rompen el archivo', () => {
  const bad = [{ p: -1, m: 40 }, { p: 99, m: 40 }, { p: 0, m: 300 }, { p: 1.5, m: 40 }, { p: 0, m: 'x' }, null, { p: 3, m: 41, s: 0, f: 1 }];
  const m = readMidi(X.riffMidi(riff({ title: 'Año <b> ñ', tempo: 'x', voices: [{ name: 'G', strings: 6, notes: bad }] })));
  assert.deepEqual(notesOf(m.tracks[1]), ['360 on 41', '1920 off 41']);
  const tempo = m.tracks[0].find((e) => e.meta === 0x51);
  assert.equal(tempo.data[0] * 65536 + tempo.data[1] * 256 + tempo.data[2], 500000);   // sin tempo válido: 120
  assert.ok(m.tracks[0].find((e) => e.meta === 3).data.every((c) => c >= 32 && c < 127));
  assert.equal(readMidi(X.riffMidi(riff({ voices: [{ name: 'G', strings: 6, notes: [] }] }))).tracks[1].filter((e) => e.note != null).length, 0);
});

t('MIDI de batería: canal de percusión, sin cambio de instrumento, cada pieza con su nota y su fuerza', () => {
  // bombo y hi-hat juntos, hi-hat solo, tarola con acento y hi-hat abierto, tarola fantasma
  const notes = [{ p: 0, m: 36, v: 1 }, { p: 0, m: 42, v: 1 }, { p: 2, m: 42, v: 1 }, { p: 4, m: 38, v: 2 }, { p: 4, m: 46, v: 4 }, { p: 6, m: 38, v: 3 }];
  const m = readMidi(X.riffMidi(riff({ kind: 'bateria', voices: [{ name: 'Batería', notes }] })));
  const ev = m.tracks[1], ons = ev.filter((e) => e.on);
  assert.equal(ev.some((e) => e.prog != null), false);
  assert.ok(ev.filter((e) => e.note != null).every((e) => e.ch === 9));
  assert.deepEqual(ons.map((e) => [e.tick / 120, e.note, e.vel]), [[0, 36, 96], [0, 42, 96], [2, 42, 96], [4, 38, 124], [4, 46, 96], [6, 38, 48]]);
});

// ---------- MusicXML ----------
// Comprueba que las etiquetas abren y cierran en orden.
function wellFormed(xml) {
  const stack = [], re = /<(\/?)([A-Za-z][\w-]*)([^<>]*?)(\/?)>/g; let m;
  const body = xml.replace(/<\?xml[^>]*\?>/, '').replace(/<!DOCTYPE[^>]*>/, '');
  assert.ok(!/<(?![\/A-Za-z])/.test(body), 'un < suelto');
  assert.ok(!/&(?!(amp|lt|gt|quot|apos);)/.test(body), 'un & suelto');
  while ((m = re.exec(body))) { if (m[4]) continue; if (m[1]) assert.equal(stack.pop(), m[2], 'cierra ' + m[2]); else stack.push(m[2]); }
  assert.deepEqual(stack, []);
}
const measures = (xml, part = 1) => { const p = xml.split('<part id="P' + part + '">')[1].split('</part>')[0]; return p.split('<measure ').slice(1); };
const notes = (m) => m.split('<note>').slice(1).map((x) => x.split('</note>')[0]);
const dur = (m) => notes(m).filter((x) => !x.includes('<chord/>')).reduce((a, x) => a + +/<duration>(\d+)<\/duration>/.exec(x)[1], 0);
const show = (x) => (x.includes('<rest/>') ? 'silencio' : /<step>(\w)<\/step>/.exec(x)[1] + (/<alter>(-?\d)<\/alter>/.exec(x)?.[1] || '') + /<octave>(\d)<\/octave>/.exec(x)[1])
  + ' ' + /<type>([\w]+)<\/type>/.exec(x)[1] + (x.includes('<dot/>') ? '.' : '') + (x.includes('<chord/>') ? ' +' : '') + (x.includes('<tie type="stop"/>') ? ' <' : '') + (x.includes('<tie type="start"/>') ? ' >' : '');

t('MusicXML: está bien formado y cada compás suma cuatro tiempos', () => {
  const xml = X.riffMusicXML(riff());
  wellFormed(xml);
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>/);
  const ms = measures(xml);
  assert.equal(ms.length, 1); assert.equal(dur(ms[0]), 16);
  assert.match(ms[0], /<divisions>4<\/divisions>/); assert.match(ms[0], /<fifths>0<\/fifths>/); assert.match(ms[0], /<beats>4<\/beats><beat-type>4<\/beat-type>/);
  assert.match(ms[0], /<sign>G<\/sign><line>2<\/line><clef-octave-change>-1<\/clef-octave-change>/);
  assert.match(ms[0], /<per-minute>100<\/per-minute>/);
});
t('MusicXML: las duraciones se parten por tiempo y se ligan', () => {
  const ms = measures(X.riffMusicXML(riff()));
  assert.deepEqual(notes(ms[0]).map(show), ['E2 quarter', 'G2 quarter >', 'B2 quarter + >', 'G2 eighth <', 'B2 eighth + <', 'A2 eighth >', 'A2 quarter <']);
});
t('MusicXML: cada nota lleva su cuerda y su traste (la cuerda 1 es la aguda)', () => {
  const ns = notes(measures(X.riffMusicXML(riff()))[0]);
  assert.match(ns[0], /<technical><string>6<\/string><fret>0<\/fret><\/technical>/);
  assert.match(ns[2], /<technical><string>5<\/string><fret>2<\/fret><\/technical>/);
});
t('MusicXML: un riff que no empieza en el 1 lleva silencio, y uno largo cruza la barra con ligadura', () => {
  const xml = X.riffMusicXML(riff({ bars: 2, voices: [{ name: 'G', strings: 6, notes: [{ p: 2, m: 40, s: 0, f: 0 }, { p: 12, m: 45, s: 1, f: 0 }] }] }));
  wellFormed(xml);
  const ms = measures(xml);
  assert.equal(ms.length, 2); assert.deepEqual(ms.map(dur), [16, 16]);
  assert.deepEqual(notes(ms[0]).map(show), ['silencio eighth', 'E2 eighth >', 'E2 quarter < >', 'E2 quarter <', 'A2 quarter >']);
  assert.deepEqual(notes(ms[1]).map(show), ['A2 whole <']);
  assert.ok(!ms[1].includes('<attributes>'));
});
t('MusicXML: alteraciones según la armadura', () => {
  const v = (ms) => [{ name: 'G', strings: 6, notes: ms.map((m, i) => ({ p: i * 4, m, s: 0, f: 0 })) }];
  const acc = (xml) => notes(measures(xml)[0]).map((x) => show(x).split(' ')[0] + (/<accidental>(\w+)<\/accidental>/.exec(x)?.[1] ? ':' + /<accidental>(\w+)<\/accidental>/.exec(x)[1] : ''));
  // En Fa: el Si bemol es de la armadura; el Si natural lleva becuadro, y el Si bemol siguiente vuelve a llevar bemol.
  assert.deepEqual(acc(X.riffMusicXML(riff({ key: 'F', voices: v([46, 47, 46, 46]) }))), ['B-12', 'B2:natural', 'B-12:flat', 'B-12']);
  assert.match(X.riffMusicXML(riff({ key: 'F' })), /<fifths>-1<\/fifths>/);
  // En Do: el Fa sostenido lleva sostenido una vez por compás.
  assert.deepEqual(acc(X.riffMusicXML(riff({ key: 'C', voices: v([42, 42, 41, 42]) }))), ['F12:sharp', 'F12', 'F2:natural', 'F12:sharp']);
  // En tonos menores cuenta la armadura del relativo mayor.
  assert.match(X.riffMusicXML(riff({ key: 'Am' })), /<fifths>0<\/fifths><mode>minor<\/mode>/);
  assert.match(X.riffMusicXML(riff({ key: 'Ebm' })), /<fifths>-6<\/fifths>/);
  assert.match(X.riffMusicXML(riff({ key: 'E' })), /<fifths>4<\/fifths>/);
  assert.match(X.riffMusicXML(riff({ key: '<x>' })), /<fifths>0<\/fifths>/);
});
t('MusicXML: la segunda voz es otra parte, y el bajo va en clave de Fa', () => {
  const v2 = { name: 'Guitarra 2', strings: 6, notes: [{ p: 0, m: 43, s: 0, f: 3 }] };
  const xml = X.riffMusicXML(riff({ voices: [riff().voices[0], v2] }));
  wellFormed(xml);
  assert.equal(xml.split('<score-part ').length - 1, 2);
  assert.deepEqual(notes(measures(xml, 2)[0]).map(show), ['G2 whole']);
  assert.ok(!measures(xml, 2)[0].includes('<metronome>'));
  const bx = X.riffMusicXML(riff({ kind: 'bajo', voices: [{ name: 'Bajo', strings: 4, notes: [{ p: 0, m: 28, s: 0, f: 0 }] }] }));
  assert.match(bx, /<sign>F<\/sign><line>4<\/line><clef-octave-change>-1<\/clef-octave-change>/);
  assert.match(bx, /<step>E<\/step><octave>1<\/octave>/); assert.match(bx, /<string>4<\/string><fret>0<\/fret>/);
});
t('MusicXML: un nombre con símbolos de marcado queda como texto', () => {
  const xml = X.riffMusicXML(riff({ title: 'A <b>&"\' ñ', voices: [{ name: '<img src=x>', strings: 6, notes: N1 }] }));
  wellFormed(xml);
  assert.match(xml, /<work-title>A &lt;b&gt;&amp;&quot;&apos; ñ<\/work-title>/);
  assert.match(xml, /<part-name>&lt;img src=x&gt;<\/part-name>/);
});
t('MusicXML: un riff sin notas son compases de silencio', () => {
  const xml = X.riffMusicXML(riff({ bars: 2, voices: [{ name: 'G', strings: 6, notes: [] }] }));
  wellFormed(xml);
  assert.deepEqual(measures(xml).map((m) => notes(m).map(show)), [['silencio whole'], ['silencio whole']]);
});
t('nombre de archivo: sin acentos ni símbolos', () => {
  assert.equal(X.fileName('Canción Ñu / 2', 'RIFF A <b>', 'mid'), 'Cancion-Nu-2-RIFF-A-b.mid');
  assert.equal(X.fileName('', '', 'musicxml'), 'riff.musicxml');
});

console.log(n + ' pruebas de exportación pasaron');
