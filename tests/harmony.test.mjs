// Pruebas de la armonía: grados, notas de los acordes, escalas, qué puede seguir y bajos (no necesitan navegador).
// Correr: cd tests && npm run test:harmony
import assert from 'node:assert/strict';
import * as T from '../js/theory.js';
import * as H from '../js/harmony.js';
import { chordTones, nameNotes } from '../js/instruments.js';

let n = 0;
function t(name, fn) { fn(); n++; console.log('ok  ' + name); }
const rom = (s, k) => T.roman(T.chord(s), k);

t('roman conserva las alteraciones', () => {
  assert.equal(rom('E7#9', 'E'), 'I7#9');
  assert.equal(rom('C7b13', 'C'), 'I7b13');
  assert.equal(rom('Cmaj7#11', 'C'), 'Imaj7#11');
  assert.equal(rom('Cm11', 'C'), 'i11');
});
t('control: roman no cambia lo que ya estaba bien', () => {
  const same = { Bm7b5: 'viiø', Cdim7: 'i°7', Csus4: 'Isus4', 'G/B': 'V/7', Cadd9: 'Iadd9', C6: 'I6', Caug: 'I+', Dm: 'ii', Am7: 'vi7', Cmaj7: 'Imaj7', G7: 'V7', Bdim: 'vii°' };
  for (const [s, r] of Object.entries(same)) assert.equal(rom(s, 'C'), r, s);
  assert.deepEqual(T.palette('C', true).map((x) => x.rom), ['Imaj7', 'ii7', 'iii7', 'IVmaj7', 'V7', 'vi7', 'viiø']);
});

const ivs = (s) => [...chordTones(s).ivs].sort((a, b) => a - b);
const lab = (s, iv) => { const c = chordTones(s); return c.labels[c.ivs.indexOf(iv)]; };

t('chordTones no agrega la novena, oncena o trecena natural a las alteradas', () => {
  assert.deepEqual(ivs('E7#9'), [0, 3, 4, 7, 10]);
  assert.deepEqual(ivs('E7b9'), [0, 1, 4, 7, 10]);
  assert.deepEqual(ivs('C7#11'), [0, 4, 6, 7, 10]);
  assert.deepEqual(ivs('C7b13'), [0, 4, 7, 8, 10]);
});
t('control: chordTones no cambia los acordes sin alteraciones', () => {
  const same = { C13: [0, 4, 7, 9, 10], E9: [0, 2, 4, 7, 10], Cmaj9: [0, 2, 4, 7, 11], Cadd9: [0, 2, 4, 7], Cm7b5: [0, 3, 6, 10], Cdim7: [0, 3, 6, 9], C7sus4: [0, 5, 7, 10], Cm6: [0, 3, 7, 9], C5: [0, 7], Cm11: [0, 3, 5, 7, 10] };
  for (const [s, v] of Object.entries(same)) assert.deepEqual(ivs(s), v, s);
});
t('chordTones etiqueta cada nota según el cifrado', () => {
  assert.equal(lab('E7#9', 3), '#9'); assert.equal(lab('Em7', 3), 'b3');
  assert.equal(lab('E7b9', 1), 'b9'); assert.equal(lab('C7#11', 6), '#11'); assert.equal(lab('Cm7b5', 6), 'b5');
  assert.equal(lab('C7b13', 8), 'b13'); assert.equal(lab('Caug', 8), '#5');
  assert.equal(lab('C13', 9), '13'); assert.equal(lab('C6', 9), '6');
  assert.equal(lab('Cadd9', 2), '9'); assert.equal(lab('Csus2', 2), '2'); assert.equal(lab('Csus4', 5), '4'); assert.equal(lab('Cm11', 5), '11');
  assert.deepEqual(chordTones('G7').labels, ['R', '3', '5', 'b7']);
});

const sc = (s, k) => H.chordScales(s, k).map((x) => x.name + ': ' + x.notes.join(' '));

t('los grados se escriben por su letra, no todos con sostenidos', () => {
  assert.deepEqual([1, 3, 6, 8, 10].map((x) => H.degName('C', x)), ['Db', 'Eb', 'F#', 'Ab', 'Bb']);
  assert.equal(H.degName('G', 8), 'Eb'); assert.equal(H.degName('E', 10), 'D'); assert.equal(H.degName('F#', 10), 'E');
  assert.deepEqual([3, 8, 10, 11].map((x) => H.degName('Am', x)), ['C', 'F', 'G', 'G#']);
  assert.equal(H.spell('F', 3, 2, 'C'), 'Ab');
});
t('un grado que pediría doble alteración cae a nm() y sigue siendo un acorde válido', () => {
  const x = H.degName('Db', 8); assert.equal(x, 'A'); assert.ok(T.chord(x));
  assert.equal(H.degName('', 10), 'Bb'); assert.equal(H.degName('H#', 10), 'Bb');
});
t('escalas del acorde', () => {
  assert.deepEqual(sc('A7', 'E'), ['A mixolidia: A B C# D E F# G', 'A pentatónica menor: A C D E G']);
  assert.deepEqual(sc('E7#9', 'E'), ['E mixolidia: E F# G# A B C# D', 'E pentatónica menor: E G A B D']);
  assert.deepEqual(sc('B7', 'E'), ['B mixolidia: B C# D# E F# G# A']);
  assert.deepEqual(sc('Am', 'C'), ['A eólica: A B C D E F G']);
  assert.deepEqual(sc('Dm7', 'C'), ['D dórica: D E F G A B C']);
  assert.deepEqual(sc('Bm7b5', 'C'), ['B locria: B C D E F G A']);
  assert.deepEqual(sc('E7', 'Am'), ['E frigia dominante: E F G# A B C D']);
  assert.deepEqual(sc('E9', 'Am'), ['E mixolidia: E F# G# A B C# D']); // la novena (Fa#) no cabe en la frigia dominante
  assert.deepEqual(sc('G7b9', 'C'), ['G frigia dominante: G Ab B C D Eb F']);
  assert.deepEqual(sc('Bb', 'C'), ['Bb lidia: Bb C D E F G A']);
  assert.deepEqual(sc('Cm7', 'C'), ['C dórica: C D Eb F G A Bb']);
  assert.equal(H.chordScales('Cdim7', 'C')[0].name, 'C disminuida'); assert.equal(H.chordScales('Cdim7', 'C')[0].notes.length, 8);
  assert.equal(H.chordScales('Caug', 'C')[0].name, 'C tonos enteros');
  assert.deepEqual(H.chordScales('xyz', 'C'), []); assert.deepEqual(H.chordScales('', ''), []);
});

const SONG = [
  { id: 'A', name: 'Verso', bars: [{ id: 'a1', text: 'E7#9' }, { id: 'a2', text: '%' }, { id: 'a3', text: 'A7' }, { id: 'a4', text: 'E9' }] },
  { id: 'B', name: 'Coro', bars: [{ id: 'b1', text: '' }, { id: 'b2', text: 'B7 / A7 /' }, { id: 'b3', text: 'N.C. <b>x</b>' }] },
];
t('armonía en orden, con % resuelto', () => {
  const h = H.songHarmony(SONG, 'E');
  assert.deepEqual(h[0].bars[1], { id: 'a2', n: 2, rep: true, items: [{ sym: 'E7#9', rom: 'I7#9', fn: 'Tónica' }] });
  assert.deepEqual(h[0].bars[2].items, [{ sym: 'A7', rom: 'IV7', fn: 'Subdominante' }]);
  assert.deepEqual(h[1].bars[0].items, []);
  assert.deepEqual(h[1].bars[1].items.map((x) => x.sym + ' ' + x.rom + ' ' + x.fn), ['B7 V7 Dominante', 'A7 IV7 Subdominante']);
  assert.deepEqual(h[1].bars[2].items, [{ sym: 'N.C.', rom: '', fn: 'sin acorde' }, { sym: '<b>x</b>', rom: '', fn: 'no reconocido' }]);
  assert.equal(H.songHarmony([{ id: 'A', name: '', bars: [{ id: 'a1', text: '%' }] }], 'C')[0].bars[0].items.length, 0);
});
t('acorde activo y acorde siguiente', () => {
  const a = (s, b) => { const x = H.activeOf(SONG, s, b); return [x.sym, x.next]; };
  assert.deepEqual(a('A', 'a3'), ['A7', 'E9']);
  assert.deepEqual(a('A', 'a4'), ['E9', 'B7']);      // cruza de sección y salta el compás vacío
  assert.deepEqual(a('A', 'a1'), ['E7#9', 'E7#9']);  // el % cuenta como el mismo acorde
  assert.deepEqual(a('B', 'b2'), ['A7', null]);      // último acorde del compás; después no hay más acordes
  assert.deepEqual(a('B', 'b1'), [null, 'B7']);
  assert.equal(H.activeOf(SONG, 'A', 'a2').text, 'E7#9');
  assert.deepEqual(H.activeOf(SONG, 'A', 'a1').chart, ['E7#9', 'A7', 'E9', 'B7']);
});
t('no truena con datos raros', () => {
  assert.deepEqual(H.activeOf(SONG, 'Z', 'zz'), { sym: null, next: null, chart: ['E7#9', 'A7', 'E9', 'B7'], text: '' });
  assert.deepEqual(H.activeOf([], null, null), { sym: null, next: null, chart: [], text: '' });
  assert.deepEqual(H.songHarmony([{ id: 'A', name: 'x', bars: [] }], ''), [{ id: 'A', name: 'x', bars: [] }]);
  assert.equal(H.songHarmony(SONG, 'H#')[0].bars[2].items[0].rom, 'VI7'); // tono inválido: se analiza en C
});
t('poner un acorde en el texto de un compás', () => {
  assert.equal(H.putChord('C', 'C/E', 'replace'), 'C/E');
  assert.equal(H.putChord('C / G /', 'G7/B', 'replace'), 'C / G7/B /');
  assert.equal(H.putChord('C / / /', 'G/B', 'append'), 'C G/B / / /');
  assert.equal(H.putChord('Am F', 'C', 'append'), 'Am F C');
  assert.equal(H.putChord('', 'C', 'append'), 'C'); assert.equal(H.putChord('/ /', 'C', 'replace'), '/ / C');
});
t('la armonía dicha en palabras', () => {
  assert.equal(H.degWords('A7', 'E'), 'acorde 4 de Mi mayor'); assert.equal(H.degWords('E7#9', 'E'), 'acorde 1 de Mi mayor');
  assert.equal(H.degWords('Bb', 'C'), 'acorde 7 bajado de Do mayor'); assert.equal(H.degWords('C', 'Am'), 'acorde 3 de La menor');
  assert.equal(H.degWords('F#7', 'C'), 'acorde 4 subido de Do mayor'); assert.equal(H.degWords('xyz', 'C'), '');
  assert.equal(H.plainFn('Tónica'), 'casa: aquí descansa la canción'); assert.equal(H.plainFn('Subdominante'), 'se aleja de casa');
  assert.equal(H.plainFn('Dominante'), 'tensión: pide volver a casa'); assert.equal(H.plainFn('Dominante (menor armónica), muy común'), 'tensión: pide volver a casa');
  assert.equal(H.plainFn('Dominante secundaria hacia ii', 'Dm'), 'tensión de paso: empuja hacia Dm');
  assert.equal(H.plainFn('Préstamo del modo menor'), 'prestado del tono menor: color más oscuro'); assert.equal(H.plainFn('Préstamo del modo mayor'), 'prestado del tono mayor: color más claro');
  assert.equal(H.plainFn('Fuera del tono'), 'no es del tono: color de paso'); assert.equal(H.plainFn('sin acorde'), 'sin acorde');
});

const nx = (o) => H.nextChords({ next: null, chart: [], sev: false, ...o });
const syms = (o) => nx(o).map((x) => x.sym);

t('qué puede seguir en tono mayor', () => {
  const r = nx({ key: 'C', active: 'C', chart: ['C'] });
  assert.deepEqual(r.map((x) => x.sym), ['F', 'Dm', 'G7', 'Bb', 'Fm', 'Ab']);   // Bb, no A#
  assert.deepEqual(r.map((x) => x.rom), ['IV', 'ii', 'V7', 'bVII', 'iv', 'bVI']);
  assert.deepEqual(r.map((x) => x.why), ['subdominante', 'subdominante', 'dominante', 'préstamo del modo menor', 'préstamo del modo menor', 'préstamo del modo menor']);
  assert.ok(r.every((x) => x.put === 'next'));
  assert.deepEqual(syms({ key: 'C', active: 'F', chart: ['C', 'F'] }), ['G7', 'C', 'Bb', 'Fm', 'Ab']);
  assert.deepEqual(nx({ key: 'C', active: 'G7', chart: ['C', 'G7'] }).slice(0, 2).map((x) => x.sym + ': ' + x.why), ['C: resuelve a la tónica', 'Am: resolución rota']);
});
t('una dominante secundaria solo va a su destino', () => {
  assert.deepEqual(syms({ key: 'C', active: 'A7' }), ['Dm']);
});
t('tono menor: la dominante es el V mayor', () => {
  assert.deepEqual(syms({ key: 'Am', active: 'E7' }), ['Am', 'F']);
  assert.deepEqual(syms({ key: 'Am', active: 'Am', chart: ['Am'] }), ['Dm', 'F', 'E7']);
  assert.deepEqual(syms({ key: 'Am', active: 'G' }), ['C', 'Am']);
});
t('blues: reusa los acordes del chart y no inventa maj7 ni menores diatónicos', () => {
  const r = syms({ key: 'E', active: 'A7', next: 'E9', chart: ['E7#9', 'A7', 'E9'] });
  assert.deepEqual(r, ['B7', 'E9', 'D', 'Am', 'C']);
  assert.ok(!r.includes('Amaj7') && !r.includes('Dm'));
  assert.deepEqual(syms({ key: 'E', active: 'E7#9', next: 'E7#9', chart: ['E7#9', 'A7', 'E9'] }).slice(0, 3), ['A7', 'F#m', 'B7']);
});
t('acordes fuera del tono', () => {
  assert.deepEqual(syms({ key: 'C', active: 'Db7' }), ['C']);
  assert.deepEqual(syms({ key: 'C', active: 'Bb7' }), ['Am', 'C']);
});
t('dominante secundaria hacia el acorde que sigue', () => {
  const r = nx({ key: 'C', active: 'C', next: 'Am', chart: ['C', 'Am'] });
  assert.deepEqual(r.map((x) => x.sym), ['F', 'Dm', 'G7', 'E7', 'Bb', 'Fm']);
  assert.deepEqual(r[3], { sym: 'E7', rom: 'III7', why: 'dominante secundaria hacia vi', put: 'append' });
  assert.ok(!syms({ key: 'C', active: 'A7', next: 'Dm', chart: ['A7', 'Dm'] }).includes('A7'));
});
t('con séptimas', () => {
  assert.deepEqual(syms({ key: 'C', active: 'C', chart: ['C'], sev: true }), ['Fmaj7', 'Dm7', 'G7', 'Bbmaj7', 'Fm7', 'Abmaj7']);
});
t('entradas raras', () => {
  assert.deepEqual(syms({ key: 'C', active: 'N.C.' }), []); assert.deepEqual(syms({ key: 'C', active: null }), []);
  assert.deepEqual(syms({ key: '', active: 'G/B', chart: ['C'] }).slice(0, 2), ['C', 'Am']);   // tono vacío es C; el bajo no cambia la función
});

const bm = (o) => H.bassMoves({ next: null, ...o });
t('inversiones', () => {
  assert.deepEqual(bm({ key: 'C', active: 'G7' }), [
    { sym: 'G7/B', why: 'bajo en la tercera', put: 'replace' }, { sym: 'G7/D', why: 'bajo en la quinta', put: 'replace' }, { sym: 'G7/F', why: 'bajo en la séptima', put: 'replace' }]);
  assert.deepEqual(bm({ key: 'C', active: 'Fm' }).map((x) => x.sym), ['Fm/Ab', 'Fm/C']);
  assert.deepEqual(bm({ key: 'C', active: 'C5' }), []); assert.deepEqual(bm({ key: 'C', active: 'G/B' }), []);
  assert.deepEqual(bm({ key: 'C', active: 'xyz' }), []);
});
t('bajos de paso hacia el acorde que sigue', () => {
  const r = bm({ key: 'C', active: 'C', next: 'Am' });
  assert.deepEqual(r.map((x) => x.sym), ['C/E', 'C/G', 'G/B', 'C/B']);
  assert.deepEqual(r[2], { sym: 'G/B', why: 'de paso hacia Am (bajo C - B - A)', put: 'append' });
  assert.deepEqual(r[3], { sym: 'C/B', why: 'bajo que baja', put: 'append' });
  assert.ok(bm({ key: 'C', active: 'C', next: 'F' }).some((x) => x.sym === 'C/E'));
  assert.deepEqual(bm({ key: 'Am', active: 'Am', next: 'F' }).map((x) => x.sym), ['Am/C', 'Am/E', 'Em/G', 'Am/G']);
});
t('blues: sin acordes disminuidos y sin el bajo que choca con la séptima', () => {
  const r = bm({ key: 'E', active: 'A7', next: 'E9' });
  assert.deepEqual(r.map((x) => x.sym), ['A7/C#', 'A7/E', 'A7/G', 'E9/G#']);
  assert.equal(r[3].why, 'de paso hacia E9 (bajo A - G# - E)');
  assert.ok(r.every((x) => !/dim/.test(x.sym)));
});
t('sin acorde siguiente, o con el mismo bajo, solo inversiones', () => {
  assert.equal(bm({ key: 'C', active: 'C', next: 'C7' }).length, 2);
  assert.equal(bm({ key: '', active: 'C' }).length, 2);
});

t('las razones dichas en palabras', () => {
  const w = (o) => H.nextChords({ next: null, chart: [], sev: false, ...o }).map((x) => H.plainWhy(x.why));
  assert.deepEqual(w({ key: 'C', active: 'G7' }).slice(0, 2), ['vuelve a casa', 'parece que vuelve a casa, pero sorprende']);
  assert.deepEqual(w({ key: 'C', active: 'C' }), ['se aleja de casa', 'se aleja de casa', 'crea tensión para volver a casa', 'prestado del tono menor: color más oscuro', 'prestado del tono menor: color más oscuro', 'prestado del tono menor: color más oscuro']);
  assert.equal(H.plainWhy('dominante secundaria hacia vi'), 'tensión de paso hacia el acorde que ya sigue');
  assert.equal(H.plainWhy('resuelve'), 'a donde empuja este acorde'); assert.equal(H.plainWhy('resuelve una quinta abajo'), 'a donde empuja este acorde');
  assert.equal(H.plainWhy('resuelve por semitono'), 'resbala medio tono hacia abajo'); assert.equal(H.plainWhy('resuelve al relativo mayor'), 'lleva al tono mayor vecino');
  assert.equal(H.plainWhy('vuelve a la tónica'), 'vuelve a casa'); assert.equal(H.plainWhy('bajo en la tercera'), 'bajo en la tercera');
});

t('dónde se pone un acorde sugerido', () => {
  const secs = [{ id: 'A', name: '', bars: [{ id: 'a1', text: 'C' }, { id: 'a2', text: '' }, { id: 'a3', text: 'Am' }, { id: 'a4', text: '%' }, { id: 'a5', text: ' % ' }] }, { id: 'B', name: '', bars: [{ id: 'b1', text: '' }] }];
  const pp = (bar, put, sym) => H.putPlan(secs, 'A', bar, put, sym);
  assert.deepEqual(pp('a1', 'next', 'F'), { bar: 'a2', value: 'F' });                       // compás siguiente vacío
  assert.deepEqual(pp('a2', 'next', 'F'), { why: 'El compás siguiente ya tiene acordes' });
  assert.deepEqual(pp('a3', 'next', 'F'), { bar: 'a4', value: 'F' });                       // un % se puede pisar
  assert.deepEqual(pp('a4', 'next', 'F'), { bar: 'a5', value: 'F' });
  assert.deepEqual(pp('a5', 'next', 'F'), { why: 'No hay compás siguiente en esta sección' }); // no cruza a la sección B
  assert.deepEqual(pp('a1', 'replace', 'C/E'), { bar: 'a1', value: 'C/E' });
  assert.deepEqual(pp('a1', 'append', 'G/B'), { bar: 'a1', value: 'C G/B' });
  assert.deepEqual(pp('a4', 'replace', 'Am/C'), { bar: 'a4', value: 'Am/C' });              // el % deja de ser %
  assert.deepEqual(pp('zz', 'next', 'F'), { why: 'Ese compás ya no existe' });
  assert.deepEqual(H.putPlan(secs, 'Z', 'a1', 'replace', 'C'), { why: 'Ese compás ya no existe' });
  assert.deepEqual(pp('a1', 'otra', 'F'), { why: 'Ese compás ya no existe' });
  assert.deepEqual(pp('a1', 'next', '<b>'), { why: 'Ese compás ya no existe' });            // solo se ponen acordes
});

t('revisión: un acorde que ya tiene su bajo escrito no se vuelve a ofrecer', () => {
  assert.deepEqual(H.bassMoves({ key: 'C', active: 'Am/G', next: 'F' }), []);
  assert.deepEqual(H.bassMoves({ key: 'C', active: 'C/B', next: 'Am' }), []);
  assert.deepEqual(H.bassMoves({ key: 'C', active: 'Am', next: 'F' }).map((x) => x.sym).includes('Am/G'), true);   // control: desde Am sí se ofrece
});
t('revisión: un V7 no convierte la tónica en acorde de séptima', () => {
  const s = (o) => H.nextChords({ next: null, chart: [], sev: false, ...o }).map((x) => x.sym);
  assert.equal(s({ key: 'C', active: 'G7', chart: ['Am', 'F', 'G7'] })[0], 'C');
  assert.equal(s({ key: 'C', active: 'G7', chart: ['Am', 'F', 'G7'], sev: true })[0], 'Cmaj7');
  assert.equal(s({ key: 'G', active: 'D7', chart: ['D7'] })[0], 'G');
  assert.equal(s({ key: 'E', active: 'A7', chart: ['A7'] }).includes('E7'), true);     // control: el blues sobre IV7 sigue dando I7
  assert.equal(s({ key: 'E', active: 'B7', chart: ['E7#9', 'A7', 'B7'] })[0], 'E7#9'); // control: con el I7 en el chart, se reusa
});
t('revisión: los acordes sugeridos no usan Cb, Fb, E# ni B# como raíz, igual que la paleta del tono', () => {
  assert.equal(H.degName('Db', 10), 'B'); assert.equal(H.degName('Ab', 8), 'E'); assert.equal(H.degName('Gb', 5), 'B'); assert.equal(H.degName('F#', 11), 'F');
  assert.equal(H.degName('C', 10), 'Bb'); assert.equal(H.degName('E', 3), 'G');          // control: lo demás no cambia
  for (const k of T.KEYS) for (const a of T.palette(k, false).map((x) => x.sym)) {
    const rows = [...H.nextChords({ key: k, active: a, next: null, chart: [], sev: false }), ...H.bassMoves({ key: k, active: a, next: T.palette(k, false)[0].sym })];
    for (const r of rows) { assert.ok(T.chord(r.sym), k + ' ' + a + ' -> ' + r.sym); assert.equal(/^(Cb|Fb|E#|B#)/.test(r.sym) || /\/(Cb|Fb|E#|B#)$/.test(r.sym), false, k + ' ' + a + ' -> ' + r.sym); assert.notEqual(r.sym, a); }
  }
});

// ---------- tono de la canción a partir de sus acordes ----------
const song1 = (...bars) => [{ id: 's1', name: 'A', bars: bars.map((text, i) => ({ id: 'b' + i, text })) }];
const gsk = (bars, cur) => H.guessSongKey(song1(...bars), cur);
t('tono de la canción: sin acordes no hay nada que proponer', () => {
  assert.equal(gsk([], 'C'), null);
  assert.equal(gsk(['', 'N.C.', '%'], 'C'), null);
  assert.equal(H.guessSongKey(null, 'C'), null);
});
t('tono de la canción: C G Am F es Do mayor y G D Em C es Sol mayor', () => {
  assert.equal(gsk(['C', 'G', 'Am', 'F'], 'D'), 'C');
  assert.equal(gsk(['G', 'D', 'Em', 'C'], 'C'), 'G');
});
t('tono de la canción: los mismos acordes que empiezan en el menor son el tono menor', () => {
  assert.equal(gsk(['Am', 'F', 'C', 'G'], 'C'), 'Am');
  assert.equal(gsk(['Em', 'C', 'G', 'D'], 'C'), 'Em');
});
t('tono de la canción: el V mayor del tono menor lo confirma', () => {
  assert.equal(gsk(['Dm', 'Am', 'E7', 'Am'], 'C'), 'Am');
});
t('tono de la canción: un blues de A7, D7 y E7 es La mayor', () => {
  assert.equal(gsk(['A7', 'A7', 'A7', 'A7', 'D7', 'D7', 'A7', 'A7', 'E7', 'D7', 'A7', 'E7'], 'C'), 'A');
});
t('tono de la canción: un acorde prestado o de paso no lo cambia', () => {
  assert.equal(gsk(['C', 'Bb', 'F', 'C'], 'G'), 'C');
  assert.equal(gsk(['C', 'A7', 'Dm', 'G7', 'C'], 'G'), 'C');
});
t('tono de la canción: el % cuenta como el compás que repite y los bajos no estorban', () => {
  assert.equal(gsk(['D', '%', '%', 'A/C#', 'Bm', 'G', 'D'], 'C'), 'D');
});
t('tono de la canción: si el tono actual explica igual de bien los acordes, se queda', () => {
  assert.equal(gsk(['F', 'G'], 'C'), 'C');
  assert.equal(gsk(['F', 'G'], 'Am'), 'Am');
});
t('tono de la canción: el nombre sale de la lista de tonos y respeta el que ya está', () => {
  assert.equal(gsk(['F#', 'B', 'C#', 'F#'], 'C'), 'F#');
  assert.equal(gsk(['Db', 'Gb', 'Ab', 'Db'], 'C'), 'Db');
  assert.equal(gsk(['Ebm', 'Abm', 'Bb7', 'Ebm'], 'C'), 'Ebm');
  for (const k of T.KEYS) { const p = T.parseKey(k), tri = p.min ? 'm' : '';
    const g = gsk([p.root + tri, T.nm(p.t + 5, k) + tri, T.nm(p.t + 7, k) + '7', p.root + tri], 'C');
    assert.equal(g, k, k); }
});
t('tono de la canción: un símbolo que no es acorde no rompe nada', () => {
  assert.equal(gsk(['C', 'xyz', 'G', '<img>', 'C'], 'D'), 'C');
});

// ---------- pendientes menores de la revisión ----------
import { fretboardSVG, pianoSVG } from '../js/instruments.js';
t('pendientes: no se ofrece la dominante de paso hacia un acorde disminuido', () => {
  assert.ok(!nx({ key: 'C', active: 'C', next: 'Bdim', chart: ['C', 'Bdim'] }).some((x) => x.why.startsWith('dominante secundaria')));
  assert.ok(nx({ key: 'C', active: 'C', next: 'Am', chart: ['C', 'Am'] }).some((x) => x.sym === 'E7' && x.put === 'append')); // control
});
t('pendientes: la escala cambia si el acorde tiene una nota fuera de la del tono', () => {
  assert.deepEqual(sc('Gmaj7', 'C'), ['G jónica: G A B C D E F#']);
  assert.deepEqual(sc('Am6', 'C'), ['A dórica: A B C D E F# G']);
  assert.deepEqual(sc('Em9', 'C'), ['E eólica: E F# G A B C D']);
  assert.match(sc('G7#5', 'C')[0], /^G tonos enteros: /);
  assert.match(sc('Bdim7', 'C')[0], /^B disminuida: /);
  assert.deepEqual(sc('G7', 'C'), ['G mixolidia: G A B C D E F']);   // controles: lo que ya cabía no cambia
  assert.deepEqual(sc('Em7', 'C'), ['E frigia: E F G A B C D']);
  assert.deepEqual(sc('Dm6', 'C'), ['D dórica: D E F G A B C']);
});
t('pendientes: el bajo de paso que es una inversión del mismo acorde también se ofrece dentro del compás', () => {
  const r = bm({ key: 'C', active: 'C', next: 'F' });
  assert.deepEqual(r.map((x) => x.sym + ' ' + x.put), ['C/E replace', 'C/G replace', 'C/E append']);
  assert.equal(r[2].why, 'de paso hacia F (bajo C - E - F)');
  const g = bm({ key: 'C', active: 'G7', next: 'C' }).map((x) => x.sym + ' ' + x.put);
  assert.ok(!g.includes('G/B append'), g.join(', '));
  assert.ok(g.includes('G7/B append') && g.includes('G7/B replace') && g.includes('F/A append'), g.join(', '));
});
t('pendientes: una dominante de paso resuelve a la dominante del tono con su séptima', () => {
  assert.equal(syms({ key: 'C', active: 'D7', chart: ['D7'] })[0], 'G7');
  assert.equal(syms({ key: 'Am', active: 'B7', chart: ['B7'] })[0], 'E7');
  assert.equal(syms({ key: 'C', active: 'A7', chart: ['A7'] })[0], 'Dm');   // control: hacia otro grado no cambia
});
t('pendientes: el sexto grado del tono menor se dice igual en la lista y en las sugerencias', () => {
  const f = nx({ key: 'Am', active: 'Am' }).find((x) => x.sym === 'F');
  assert.equal(f.why, 'sexto grado');
  assert.equal(H.plainWhy(f.why), 'sigue cerca de casa, con otro color');
  assert.match(H.plainFn(T.judge(T.chord('F'), 'Am')), /^casa/);
  assert.equal(nx({ key: 'Am', active: 'Am' }).find((x) => x.sym === 'Dm').why, 'subdominante');   // control
});
t('pendientes: qué puede seguir en tonos con bemoles', () => {
  assert.deepEqual(syms({ key: 'Bb', active: 'Bb' }), ['Eb', 'Cm', 'F7', 'Ab', 'Ebm', 'Gb']);
  assert.deepEqual(syms({ key: 'Eb', active: 'Bb7' }), ['Eb', 'Cm', 'Db', 'Abm', 'B']);
  assert.deepEqual(syms({ key: 'Gm', active: 'Gm' }), ['Cm', 'Eb', 'D7']);
});
t('pendientes: notas del acorde disminuido con séptima y del acorde 69', () => {
  assert.deepEqual(chordTones('Cdim7').labels, ['R', 'b3', 'b5', 'bb7']);
  assert.deepEqual(chordTones('C69').ivs, [0, 4, 7, 9, 2]);
  assert.deepEqual(chordTones('Cm69').ivs, [0, 3, 7, 9, 2]);
  assert.ok(chordTones('C9').ivs.includes(10) && chordTones('C13').ivs.includes(10) && chordTones('C7').ivs.includes(10)); // controles
  assert.deepEqual(chordTones('C6').ivs, [0, 4, 7, 9]);
});
t('pendientes: la vista de intervalos usa el nombre que da el cifrado', () => {
  const ct = chordTones('E7#9'), txt = (h) => [...h.matchAll(/>([^<>]{1,4})<\/text>/g)].map((m) => m[1]);
  const fb = txt(fretboardSVG({ tuning: ['E', 'A', 'D', 'G', 'B', 'E'], ct, key: 'E', showScale: false, labels: 'iv', picks: [] }));
  const pn = txt(pianoSVG({ ct, key: 'E', showScale: false, labels: 'iv', picks: new Set() }));
  assert.ok(fb.includes('#9') && !fb.includes('b3'), fb.join(' '));
  assert.ok(pn.includes('#9') && !pn.includes('b3'), pn.join(' '));
});

// ---------- nombre de un acorde a partir de sus notas ----------
const PC = { C: 0, 'C#': 1, Db: 1, D: 2, Eb: 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, Ab: 8, A: 9, Bb: 10, B: 11 };
const nn = (notes, key = 'C') => { const l = notes.split(' ').map((x) => PC[x]); return nameNotes(l, l[0], key); };
t('nombre: los acordes de siempre siguen saliendo igual', () => {
  assert.equal(nn('C E G'), 'C'); assert.equal(nn('A C E'), 'Am'); assert.equal(nn('G B D F'), 'G7');
  assert.equal(nn('D G B'), 'G/D'); assert.equal(nn('C F A'), 'F/C'); assert.equal(nn('E B'), 'E5');
  assert.equal(nn('A C# G'), 'A7'); assert.equal(nn('B D F A'), 'Bm7b5'); assert.equal(nn('C D G'), 'Csus2');
});
t('nombre: acordes con séptima sin quinta y con tensiones', () => {
  assert.equal(nn('E G# D G', 'E'), 'E7#9');     // el del RIFF A: séptima con novena aumentada
  assert.equal(nn('E G# D F#', 'E'), 'E9');      // novena sin la quinta
  assert.equal(nn('C E Bb Db'), 'C7b9');
  assert.equal(nn('C E G# Bb'), 'C7#5');
  assert.equal(nn('C E Bb A'), 'C13');
  assert.equal(nn('C E G Bb F#'), 'C7#11');
  assert.equal(nn('C E B D'), 'Cmaj9');
  assert.equal(nn('A C G B'), 'Am9');
  assert.equal(nn('A C G D'), 'Am11');
});
t('nombre: sextas, notas agregadas y suspendidos', () => {
  assert.equal(nn('C E G A D'), 'C69');
  assert.equal(nn('C D E'), 'Cadd9');
  assert.equal(nn('C F G Bb D'), 'C9sus4');
  assert.equal(nn('E B D'), 'E7(no3)');
});
t('nombre: el bajo que no es la tónica va después de la diagonal', () => {
  assert.equal(nn('G# E D G', 'E'), 'E7#9/G#');
  assert.equal(nn('B E G# D F#', 'E'), 'E9/B');
});
t('nombre: lo que no es un acorde no recibe nombre', () => {
  assert.equal(nn('C'), null);
  assert.equal(nn('C E'), null);          // dos notas: solo se nombra la quinta
  assert.equal(nn('C C# D'), null);       // tres notas pegadas
  assert.equal(nn('G B E Bb'), null);     // sexta con novena aumentada y sin séptima: no es una lectura útil
  assert.equal(nameNotes([], null, 'C'), null);
});

// ---------- los acordes de un riff ----------
// Afinación D A D G B E (la sexta en Re), como en la canción de ejemplo.
const DROP = [38, 45, 50, 55, 59, 64];
const E7s9 = (p) => ({ [p + ',1']: 7, [p + ',2']: 6, [p + ',3']: 7, [p + ',4']: 8 }), E9 = (p) => ({ [p + ',1']: 7, [p + ',2']: 6, [p + ',3']: 7, [p + ',4']: 7 });
t('riff: cada tiempo con su acorde, y cuáles se escriben', () => {
  const cells = { ...E7s9(0), ...E7s9(4), ...E7s9(6), ...E9(14), ...E9(18), ...E9(22), '26,0': 2 };
  const c = H.riffChords(cells, DROP, 'E');
  assert.deepEqual(c.map((x) => [x.p, x.name, x.show]), [[0, 'E7#9', true], [4, 'E7#9', false], [6, 'E7#9', false], [14, 'E9', true], [18, 'E9', true], [22, 'E9', false]]);
});
t('riff: una nota suelta entre dos acordes iguales hace que el nombre se repita', () => {
  const c = H.riffChords({ ...E9(0), '2,0': 2, ...E9(4) }, DROP, 'E');
  assert.deepEqual(c.map((x) => [x.p, x.show]), [[0, true], [4, true]]);
});
t('riff: sin acordes (pura nota suelta) no sale nada, y los datos raros no truenan', () => {
  assert.deepEqual(H.riffChords({ '0,0': 5, '4,1': 7 }, DROP, 'C'), []);
  assert.deepEqual(H.riffChords({}, DROP, 'C'), []);
  assert.deepEqual(H.riffChords(null, DROP, 'C'), []);
  assert.deepEqual(H.riffChords({ '0,9': 5, 'x': 1 }, DROP, 'C'), []);
});
t('riff: cada acorde dice sus notas, de la grave a la aguda y sin repetir', () => {
  const c = H.riffChords({ ...E7s9(0), '0,5': 0 }, DROP, 'E');
  assert.deepEqual(c[0].notes, ['E', 'G#', 'D', 'G']);
});
t('riff: la lista de acordes distintos, en orden', () => {
  const cells = { ...E7s9(0), ...E9(8), ...E7s9(16), ...E9(24) };
  assert.deepEqual(H.chordList(H.riffChords(cells, DROP, 'E')), ['E7#9', 'E9']);
});

// ---------- el riff que nombra un compás de la parte ----------
t('compás: el texto nombra un riff aunque traiga algo más o cambie de mayúsculas', () => {
  const names = ['RIFF A', 'RIFF A (2)', 'RIFF B'];
  assert.equal(H.riffNamed('RIFF A', names), 0);
  assert.equal(H.riffNamed('  riff  a ', names), 0);
  assert.equal(H.riffNamed('RIFF B ARPEGIO', names), 2);
  assert.equal(H.riffNamed('RIFF A (2)', names), 1);       // gana el nombre más largo
  assert.equal(H.riffNamed('RIFF A (2) palm mute', names), 1);
  assert.equal(H.riffNamed('RIFF A, fuerte', names), 0);
});
t('compás: no nombra un riff si solo se parece o no dice nada', () => {
  const names = ['RIFF A', 'RIFF B'];
  assert.equal(H.riffNamed('RIFF AB', names), -1);         // no se parte una palabra
  assert.equal(H.riffNamed('RIFF A2', names), -1);
  assert.equal(H.riffNamed('SOLO', names), -1);
  assert.equal(H.riffNamed('entra RIFF A', names), -1);    // el nombre va al principio
  assert.equal(H.riffNamed('', names), -1);
  assert.equal(H.riffNamed(null, names), -1);
  assert.equal(H.riffNamed('RIFF A', []), -1);
  assert.equal(H.riffNamed('RIFF A', ['', '  ']), -1);     // un riff sin nombre no coincide con todo
});

// ---------- el análisis con los acordes de los riffs ----------
const RS = () => [{ id: 'x1', name: 'Intro', bars: [{ id: 'a1', text: '' }, { id: 'a2', text: '  ' }, { id: 'a3', text: 'Am' }, { id: 'a4', text: '' }] }];
const fill = (sec, bar) => ({ 'x1|a1': 'E7#9 E9', 'x1|a2': 'G/D F/C', 'x1|a3': 'D' }[sec + '|' + bar] || '');
t('riffs en el análisis: un compás sin acorde toma los del riff, y uno con acorde se queda', () => {
  const src = RS(), out = H.withRiffChords(src, fill);
  assert.deepEqual(out[0].bars.map((b) => [b.id, b.text, !!b.riff]), [['a1', 'E7#9 E9', true], ['a2', 'G/D F/C', true], ['a3', 'Am', false], ['a4', '', false]]);
  assert.equal(src[0].bars[0].text, '');   // no toca lo que recibe
});
t('riffs en el análisis: el compás activo, lo que sigue y el tono salen de esos acordes', () => {
  const out = H.withRiffChords(RS(), fill), a = H.activeOf(out, 'x1', 'a1');
  assert.equal(a.sym, 'E9'); assert.equal(a.next, 'G/D');
  assert.deepEqual(a.chart, ['E7#9', 'E9', 'G/D', 'F/C', 'Am']);
  assert.equal(H.guessSongKey(out, 'C'), 'Am');
  const solo = [{ id: 'x1', name: 'Intro', bars: [{ id: 'a1', text: '' }, { id: 'a2', text: '' }] }];
  assert.equal(H.guessSongKey(solo, 'C'), null);                       // un chart sin acordes no dice el tono
  assert.equal(H.guessSongKey(H.withRiffChords(solo, fill), 'C'), 'Am'); // con los riffs sí
});
t('riffs en el análisis: sin secciones o sin quien llene no truena', () => {
  assert.deepEqual(H.withRiffChords(null, fill), []);
  assert.deepEqual(H.withRiffChords([{ id: 'x', name: 'A' }], fill), [{ id: 'x', name: 'A', bars: [] }]);
});

// ---------- las notas sueltas de un riff (una línea de bajo, un solo) ----------
const BASS = [28, 33, 38, 43]; // bajo de cuatro cuerdas: E A D G
t('notas sueltas: cada tiempo con una sola nota da su nombre, y cuáles se escriben', () => {
  // E E G A | A, y en medio un tiempo con dos notas (eso es acorde, no nota suelta)
  const cells = { '0,0': 0, '4,0': 0, '8,0': 3, '12,1': 0, '14,1': 2, '14,2': 4, '16,1': 0 };
  const ns = H.riffNotes(cells, BASS, 'Em');
  assert.deepEqual(ns.map((x) => [x.p, x.name, x.show]), [[0, 'E', true], [4, 'E', false], [8, 'G', true], [12, 'A', true], [16, 'A', true]]);
  assert.ok(ns.every((x) => x.note === true));
  assert.deepEqual(H.chordList(ns), ['E', 'G', 'A']);
});
t('notas sueltas: las alteraciones se escriben según el tono', () => {
  assert.deepEqual(H.riffNotes({ '0,0': 2, '4,0': 4 }, BASS, 'E').map((x) => x.name), ['F#', 'G#']);
  assert.deepEqual(H.riffNotes({ '0,0': 2, '4,0': 4 }, BASS, 'Db').map((x) => x.name), ['Gb', 'Ab']);
});
t('notas sueltas: un riff de puros acordes no tiene, y los datos raros no truenan', () => {
  assert.deepEqual(H.riffNotes({ ...E7s9(0), ...E9(8) }, DROP, 'E'), []);
  assert.deepEqual(H.riffNotes({}, BASS, 'C'), []);
  assert.deepEqual(H.riffNotes(null, BASS, 'C'), []);
  assert.deepEqual(H.riffNotes({ '0,9': 5, 'x': 1, '2,0': 'a' }, BASS, 'C'), []);
});

console.log(n + ' pruebas de armonía pasaron');
