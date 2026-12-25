// Pruebas de los riffs: limpieza al leer, análisis de la toma, mover y pegar, segunda voz (no necesitan navegador).
// Correr: cd tests && npm run test:riff
import assert from 'node:assert/strict';
import * as R from '../js/riff.js';

let n = 0;
function t(name, fn) { fn(); n++; console.log('ok  ' + name); }
const STD = ['E', 'A', 'D', 'G', 'B', 'E'];
const good = () => ({ id: 'r1', inst: 'Guitarra', name: 'RIFF A', order: 1000, tuning: STD.slice(), bars: 2, div: 8, steps: [{ 0: 0 }, { 1: 7, 2: 9 }], notes: [{ p: 0, s: 0, f: 0 }, { p: 4, s: 1, f: 7 }, { p: 4, s: 2, f: 9 }], harm: { iv: '3u', root: 'E', scale: 'mix' }, updatedBy: 'Ana', updatedAt: 5 });
const cl = (o) => R.cleanRiff(JSON.parse(JSON.stringify({ ...good(), ...o })));

t('un riff válido pasa la limpieza sin cambios', () => {
  assert.deepEqual(R.cleanRiff(good()), good());
  const nn = [{ p: 4, s: 2, f: 9 }, { p: 0, s: 0, f: 0 }, { p: 4, s: 1, f: 7 }];
  assert.deepEqual(R.cellsToNotes(R.notesToCells(nn)), good().notes);
  assert.deepEqual(R.notesToCells(good().notes), { '0,0': 0, '4,1': 7, '4,2': 9 });
});
t('se descarta el riff sin instrumento, sin nombre o con afinación inválida', () => {
  for (const x of [null, 5, 'x', { inst: 1, name: 'x', tuning: STD }, { inst: 'G', name: 7, tuning: STD }]) assert.equal(R.cleanRiff(x), null);
  assert.equal(cl({ name: '   ' }), null);
  for (const tuning of [['E99', 'A', 'D', 'G'], ['E', null, 'D', 'G'], ['E', 'A', 'D'], ['E', 'A', 'D', 'G', 'B', 'E', 'A', 'D'], 'EADGBE', undefined]) assert.equal(cl({ tuning }), null);
  assert.deepEqual(cl({ tuning: ['Eb', 'Ab', 'Db', 'Gb'], steps: [], notes: [] }).tuning, ['Eb', 'Ab', 'Db', 'Gb']);
});
t('compases, casillas y orden fuera de lo permitido caen a su valor seguro', () => {
  assert.equal(cl({ bars: 3 }).bars, 2); assert.equal(cl({ bars: '4' }).bars, 2); assert.equal(cl({ bars: 8 }).bars, 8);
  assert.equal(cl({ div: 7 }).div, 8); assert.equal(cl({ div: 16 }).div, 16);
  assert.equal(cl({ order: 'x' }).order, 0); assert.equal(cl({ updatedBy: 5 }).updatedBy, ''); assert.equal(cl({ updatedAt: 'x' }).updatedAt, 0);
});
t('las notas inválidas se quitan y las válidas se quedan', () => {
  const notes = [{ p: 0, s: 0, f: 99 }, { p: 1, s: 0, f: 2.5 }, { p: 2, s: 6, f: 1 }, { p: 32, s: 0, f: 1 }, { p: -1, s: 0, f: 1 }, 'x', null, { p: '3', s: 0, f: 1 }, { p: 5, s: 5, f: 24 }, { p: 5, s: 5, f: 3 }];
  assert.deepEqual(cl({ notes }).notes, [{ p: 5, s: 5, f: 3 }]);          // la última gana en la misma casilla
  assert.deepEqual(cl({ notes: 'x' }).notes, []); assert.deepEqual(cl({ notes: undefined }).notes, []);
  assert.deepEqual(cl({ bars: 1, notes: [{ p: 16, s: 0, f: 1 }, { p: 15, s: 0, f: 1 }] }).notes, [{ p: 15, s: 0, f: 1 }]);
});
t('las pisadas solo conservan cuerdas de la afinación con trastes de 0 a 24', () => {
  const hostile = JSON.parse('[{"0":3,"9":1,"__proto__":5,"constructor":2,"1":"x","2":25,"3":-1},"x",null,{"5":24},{},{}]');
  const c = R.cleanRiff({ ...good(), steps: hostile });
  assert.deepEqual(c.steps, [{ 0: 3 }, {}, {}, { 5: 24 }]);
  assert.equal(Object.getPrototypeOf(c.steps[0]), Object.prototype); assert.equal({}.polluted, undefined);
  assert.deepEqual(cl({ steps: 'x' }).steps, []);
  const many = Array.from({ length: 200 }, () => ({ 0: 1 }));
  assert.equal(cl({ steps: many }).steps.length, 128);
  const gaps = Array.from({ length: 400 }, (_, i) => (i % 3 ? {} : { 0: 1 }));
  const g = cl({ steps: gaps }).steps; assert.ok(g.length <= 256); assert.deepEqual(g[g.length - 1], { 0: 1 });
});
t('la segunda voz solo se acepta con valores conocidos', () => {
  assert.deepEqual(cl({ harm: { iv: '3u', root: 'E', scale: 'mix', extra: 1 } }).harm, { iv: '3u', root: 'E', scale: 'mix' });
  for (const harm of [{ iv: 'no', root: 'E', scale: 'mix' }, { iv: '3u', root: 'E', scale: 'zzz' }, { iv: '3u', root: 'H', scale: 'mix' }, { iv: 'constructor', root: 'E', scale: 'mix' }, { iv: '3u', root: 'E', scale: 'toString' }, 'x', null]) assert.equal('harm' in cl({ harm }), false);
});
t('no pasan campos desconocidos y el nombre se recorta', () => {
  const c = cl({ evil: '<b>', name: '  ' + 'x'.repeat(60) + '  ' });
  assert.equal('evil' in c, false); assert.equal(c.name.length, 40);
  assert.deepEqual(Object.keys(c).sort(), ['bars', 'div', 'harm', 'id', 'inst', 'name', 'notes', 'order', 'steps', 'tuning', 'updatedAt', 'updatedBy']);
});
t('nombre para un riff nuevo', () => {
  assert.equal(R.riffName([]), 'RIFF A'); assert.equal(R.riffName(['riff a', ' RIFF B ']), 'RIFF C'); assert.equal(R.riffName(['INTRO']), 'RIFF A');
  const all = Array.from({ length: 26 }, (_, i) => 'RIFF ' + String.fromCharCode(65 + i));
  assert.equal(R.riffName(all), 'RIFF 27'); assert.equal(R.riffName([...all, 'RIFF 27']), 'RIFF 28');
});

// ---------- análisis de la toma ----------
const SX = 150; // una semicorchea a 100 bpm, en ms
const mk = (positions, pass = 0, L = 32, late = 0) => positions.map((p) => (pass * L + p) * SX + late);
const one = (k) => Array.from({ length: k }, (_, i) => ({ [i % 6]: i % 12 }));
const P17 = [...Array.from({ length: 16 }, (_, i) => i * 2), 31], P18 = [...P17.slice(0, 15), 29, 30, 31];
const take4 = [...mk(P17, 0), ...mk(P18, 1), ...mk(P17, 2), ...mk(P17, 3)];
const an = (o) => R.analyzeTake({ beatMs: 600, bars: 2, multi: true, pick: null, steps: one(10), hand: 10, strings: 6, ...o });

t('cuatro vueltas con 17 y 18 toques: se usa una vuelta y ninguna se rechaza por su cuenta', () => {
  const steps = one(10), a = an({ times: take4, steps });
  assert.ok(a); assert.equal(a.passes.length, 4); assert.deepEqual(a.passes.map((x) => x.length), [17, 18, 17, 17]);
  assert.equal(a.used, 17); assert.equal(a.used, a.passes[a.pick].length); assert.equal(a.pick, a.best);
  assert.equal(Object.keys(a.cells).length, 17); assert.equal(a.written, 10); assert.equal(a.extra, 7);
  assert.equal(a.steps.length, 17); assert.equal(a.hand, 10); assert.equal(a.bars, 2); assert.equal(a.div, 16);
  assert.deepEqual(a.steps[16], a.steps[9]);                 // las que faltan repiten la última escrita
  assert.equal(steps.length, 10);                            // la entrada no se toca
  const b = an({ times: take4, steps: a.steps, hand: a.hand, pick: 1 });
  assert.equal(b.used, 18); assert.equal(b.steps.length, 18); assert.equal(b.pick, 1); assert.equal(b.best, a.best);
  const c = an({ times: take4, steps: b.steps, hand: b.hand, pick: 0 });
  assert.equal(c.steps.length, 17);                          // no quedan pisadas de más de la vuelta anterior
});
t('dos toques más juntos que una semicorchea caen en casillas vecinas', () => {
  const a = an({ times: [0, 40, 600], multi: false, steps: one(3), hand: 3 });
  assert.deepEqual(Object.keys(a.cells).map((k) => +k.split(',')[0]).sort((x, y) => x - y), [0, 1, 4]);
  assert.deepEqual(R.quantize([0, 40, 600], SX), [0, 1, 4]);
  assert.deepEqual(R.quantize([140, 160], SX), [0, 1]);       // el primero se había redondeado hacia arriba: se regresa
});
t('un retraso parejo de 40 ms se compensa', () => {
  const a = an({ times: mk([0, 2, 4, 6, 8, 10, 12, 14], 0, 32, 40), multi: false, steps: one(8), hand: 8 });
  assert.ok(Math.abs(a.off - 40) <= 1);
  assert.deepEqual(Object.keys(a.cells).map((k) => +k.split(',')[0]).sort((x, y) => x - y), [0, 2, 4, 6, 8, 10, 12, 14]);
  assert.equal(a.div, 8); assert.equal(a.bars, 1);
});
t('en una sola toma el riff toma la duración que cabe', () => {
  assert.equal(an({ times: mk([0, 16, 32, 40, 44]), multi: false }).bars, 4);
  assert.equal(an({ times: mk([0, 2, 4, 6]), multi: false, bars: 8 }).bars, 1);
  assert.equal(an({ times: mk([0, 2, 4, 6]), multi: true, bars: 8 }).bars, 8);
});
t('menos toques que pisadas: se usan las primeras', () => {
  const a = an({ times: mk([0, 4, 8, 12]), multi: false });
  assert.equal(a.used, 4); assert.equal(a.extra, 0); assert.equal(a.steps.length, 10);
  assert.deepEqual(a.cells, { '0,0': 0, '4,1': 1, '8,2': 2, '12,3': 3 });
});
t('una pisada con cuerdas fuera de la afinación no pone esas notas', () => {
  const a = an({ times: [0], multi: false, steps: [{ 0: 1, 5: 2 }], hand: 1, strings: 4 });
  assert.deepEqual(a.cells, { '0,0': 1 });
});
t('una vuelta a medias se descarta', () => {
  const p8 = [0, 4, 8, 12, 16, 20, 24, 28];
  const a = an({ times: [...mk(p8, 0), ...mk(p8, 1), ...mk(p8, 2), ...mk(p8, 3), ...mk([0], 4)], steps: one(8), hand: 8 });
  assert.equal(a.passes.length, 4); assert.equal(a.used, 8);
});
t('sin toma, sin tempo o sin pisadas no hay análisis', () => {
  assert.equal(an({ times: [] }), null); assert.equal(an({ times: null }), null);
  assert.equal(an({ times: [0], beatMs: 0 }), null); assert.equal(an({ times: [0], steps: [], hand: 0 }), null); assert.equal(an({ times: [0], steps: [{}, {}], hand: 2 }), null);
  assert.equal(R.median([3, 1, 2]), 2); assert.equal(R.median([4, 1, 2, 3]), 2.5);
});

// ---------- mover, pegar y segunda voz ----------
const col = (v) => ({ 0: v });
t('mover un tramo no pierde nada', () => {
  const orig = [col(1), col(2), col(3), col(4)], m = R.movedSteps(orig, 2, 3, 3);
  assert.equal(m.steps.length, 7); assert.deepEqual([m.a, m.b], [5, 6]);
  assert.deepEqual(m.steps, [col(1), col(2), {}, {}, {}, col(3), col(4)]);
  assert.deepEqual(orig, [col(1), col(2), col(3), col(4)]);
  assert.deepEqual(R.movedSteps(orig, 2, 2, -1).steps, [col(1), col(3), col(2), col(4)]);   // lo que estaba en el camino pasa al otro lado
  assert.deepEqual(R.movedSteps(orig, 0, 1, -5), { steps: orig, a: 0, b: 1 });
  assert.equal(R.stepCount([{}, col(1), {}, col(2)]), 2);
});
t('el resultado como columnas, ida y vuelta', () => {
  const cells = { '0,0': 1, '2,1': 3, '30,5': 9 };
  assert.deepEqual(R.tset(cells, R.tcols(cells, 2, 8), 2, 8), cells);
  const odd = { ...cells, '17,2': 5 }, cols = R.tcols(odd, 2, 8);
  assert.equal(cols.length, 16); assert.deepEqual(cols[1], { 1: 3 }); assert.deepEqual(cols[8], {});
  assert.deepEqual(R.tset(odd, cols, 2, 8), odd);                  // la nota entre corcheas no se ve en 8 casillas, pero se conserva
  assert.equal(R.tcols(odd, 2, 16).length, 32); assert.deepEqual(R.tcols(odd, 2, 16)[17], { 2: 5 });
  const moved = R.movedSteps(R.tcols(cells, 2, 8), 0, 0, 2).steps;
  assert.deepEqual(R.tset(cells, moved, 2, 8), { '0,1': 3, '4,0': 1, '30,5': 9 });   // la nota que estaba en el camino pasó al otro lado
});
t('recorrer todo da la vuelta al riff', () => {
  assert.deepEqual(R.shiftCells({ '0,0': 5, '31,1': 2 }, -1, 2), { '31,0': 5, '30,1': 2 });
  assert.deepEqual(R.shiftCells({ '31,1': 2 }, 2, 2), { '1,1': 2 });
});
t('pegar: en las pisadas inserta, en el resultado reemplaza y se detiene al final', () => {
  const eight = Array.from({ length: 8 }, (_, i) => col(i)), four = [col(91), col(92), col(93), col(94)];
  const a = R.pasteCols('t', eight, 6, four);
  assert.equal(a.fit, 2); assert.equal(a.arr.length, 8); assert.deepEqual(a.arr.slice(5), [col(5), col(91), col(92)]);
  const b = R.pasteCols('s', [col(1), col(2)], 5, [col(9)]);
  assert.equal(b.fit, 1); assert.deepEqual(b.arr, [col(1), col(2), {}, {}, {}, col(9)]);
  assert.deepEqual(R.pasteCols('s', [col(1), col(2)], 1, [col(9)]).arr, [col(1), col(9), col(2)]);
  assert.equal(eight.length, 8); assert.deepEqual(eight[6], col(6));
});
t('segunda voz: do mayor una tercera arriba da E F G A B C D', () => {
  const maj = R.SCALES.mayor[1];
  assert.deepEqual([60, 62, 64, 65, 67, 69, 71].map((m) => R.harmMidi(m, 0, maj, 2)), [64, 65, 67, 69, 71, 72, 74]);
  assert.equal(R.harmMidi(61, 0, maj, 2), 65);       // C# conserva su medio tono sobre el destino de C
  assert.equal(R.harmMidi(60, 0, maj, -2), 57);      // tercera abajo: A
  assert.equal(R.harmMidi(60, 0, maj, 7), 72);
});
t('segunda voz en el brazo: cerca de la mano, sin dos notas en la misma cuerda, y lo que no cabe se cuenta', () => {
  const sm = [40, 45, 50, 55, 59, 64], pitch = (cells) => Object.keys(cells).map((k) => sm[+k.split(',')[1]] + cells[k]).sort((x, y) => x - y);
  const hi = R.harmCells({ '0,5': 22 }, sm, { iv: '8u', root: 'C', scale: 'mayor' });
  assert.deepEqual(hi, { cells: {}, miss: 1 });
  const e = R.harmCells({ '4,1': 7 }, sm, { iv: '3u', root: 'E', scale: 'mayor' });
  assert.equal(e.miss, 0); assert.deepEqual(e.cells, { '4,2': 6 }); assert.deepEqual(pitch(e.cells), [56]);
  const two = R.harmCells({ '0,1': 7, '0,2': 6 }, sm, { iv: '3u', root: 'E', scale: 'mix' });
  assert.equal(Object.keys(two.cells).length, 2); assert.equal(new Set(Object.keys(two.cells).map((k) => k.split(',')[1])).size, 2);
  for (const h of [null, undefined, { iv: 'no', root: 'E', scale: 'mix' }, { iv: 'zz', root: 'E', scale: 'mix' }, { iv: '3u', root: 'H', scale: 'mix' }, { iv: '3u', root: 'E', scale: 'constructor' }]) assert.deepEqual(R.harmCells({ '0,1': 7 }, sm, h), { cells: {}, miss: 0 });
  assert.deepEqual(R.harmCells({ '0,9': 7 }, sm, { iv: '3u', root: 'E', scale: 'mix' }), { cells: {}, miss: 0 });   // cuerda que no existe en esta afinación
});
t('segunda voz: valores de inicio y su texto', () => {
  assert.deepEqual(R.harmDefault('Am'), { iv: 'no', root: 'A', scale: 'menor' });
  assert.deepEqual(R.harmDefault(''), { iv: 'no', root: 'C', scale: 'mayor' });
  assert.equal(R.harmDefault('Bb').root, 'Bb'); assert.equal(R.harmDefault('F#m').root, 'F#'); assert.equal(R.harmDefault('H#').root, 'C');
  assert.equal(R.harmLabel({ iv: '3u', root: 'E', scale: 'mix' }), 'tercera arriba en E mixolidia (acordes 7)');
  assert.equal(R.harmLabel(null), '');
});

t('revisión: el primer toque adelantado tras la cuenta no se pierde al grabar con repeticiones', () => {
  // 150 bpm, riff de 2 compases, 8 pisadas en las negras: el primero 30 ms antes, los demás 25 ms tarde.
  const q = [0, 4, 8, 12, 16, 20, 24, 28], sx = 100, times = q.map((p, i) => p * sx + (i ? 25 : -30));
  const one8 = one(8), a1 = R.analyzeTake({ times, beatMs: 400, bars: 2, multi: true, pick: null, steps: one8, hand: 8, strings: 6 });
  assert.deepEqual(a1.passes, [q]);
  assert.equal(a1.used, 8);
  assert.deepEqual(R.cellsToNotes(a1.cells).map((x) => x.p), q);
  // Dos vueltas: la primera ya no queda con una nota de menos.
  const two = [...times, ...q.map((p) => (32 + p) * sx + 25)], a2 = R.analyzeTake({ times: two, beatMs: 400, bars: 2, multi: true, pick: null, steps: one8, hand: 8, strings: 6 });
  assert.deepEqual(a2.passes, [q, q]);
  // Control: todos 25 ms tarde ya salía bien.
  const a3 = R.analyzeTake({ times: q.map((p) => p * sx + 25), beatMs: 400, bars: 2, multi: true, pick: null, steps: one8, hand: 8, strings: 6 });
  assert.deepEqual(a3.passes, [q]);
});

// ---------- tono a partir de las notas ----------
// Alturas MIDI en el orden en que suenan. La 2 = 45, Mi 2 = 40, Do 3 = 48.
const gk = (m) => R.guessKey(m);
t('tono: sin notas no hay nada que proponer', () => {
  assert.equal(gk([]), null);
  assert.equal(gk(null), null);
});
t('tono: la escala de Do mayor que empieza en Do es Do mayor', () => {
  assert.deepEqual(gk([48, 50, 52, 53, 55, 57, 59, 60]), { root: 'C', scale: 'mayor' });
});
t('tono: las mismas notas que empiezan y acaban en La son La menor', () => {
  assert.deepEqual(gk([45, 47, 48, 50, 52, 53, 55, 57]), { root: 'A', scale: 'menor' });
});
t('tono: un riff pentatónico sobre Mi grave es Mi menor', () => {
  assert.deepEqual(gk([40, 43, 45, 40, 47, 50, 45, 43, 40]), { root: 'E', scale: 'menor' });
});
t('tono: Sol con Fa natural es Sol mixolidia', () => {
  assert.deepEqual(gk([43, 47, 50, 53, 52, 50, 48, 45, 43]), { root: 'G', scale: 'mix' });
});
t('tono: Re con Si natural y Fa natural es Re dórica', () => {
  assert.deepEqual(gk([50, 52, 53, 55, 57, 59, 60, 62]), { root: 'D', scale: 'dor' });
});
t('tono: La con Fa y Sol sostenido es La menor armónica', () => {
  assert.deepEqual(gk([45, 47, 48, 50, 52, 53, 56, 57]), { root: 'A', scale: 'arm' });
});
t('tono: una nota de paso fuera de la escala no cambia el tono', () => {
  assert.deepEqual(gk([45, 48, 50, 51, 52, 55, 52, 48, 45]), { root: 'A', scale: 'menor' });
});
t('tono: una sola nota propone esa nota como tono mayor', () => {
  assert.deepEqual(gk([45]), { root: 'A', scale: 'mayor' });
});
t('tono: el resultado siempre es una tónica y una escala que la segunda voz acepta', () => {
  for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) {
    const g = gk([40 + a, 52 + b, 47 + a]);
    assert.ok(R.ROOTS.includes(g.root) && Object.hasOwn(R.SCALES, g.scale), a + ',' + b);
  }
});

t('pendientes: los extras de una toma no pasan del máximo de columnas', () => {
  const steps = [{ 0: 1 }, { 0: 2 }, ...Array.from({ length: 248 }, () => ({}))];   // 2 pisadas y 248 huecos a mano
  const a = R.analyzeTake({ times: Array.from({ length: 20 }, (_, i) => i * 300), beatMs: 600, bars: 8, multi: false, pick: null, steps, hand: 250, strings: 6 });
  assert.equal(a.steps.length, R.MAXCOLS); assert.equal(a.extra, 6);
  assert.equal(R.stepCount(R.cleanRiff({ id: 'r', inst: 'Guitarra', name: 'X', order: 1, tuning: STD, bars: a.bars, div: a.div, steps: a.steps, notes: R.cellsToNotes(a.cells) }).steps), 8);
});

console.log(n + ' pruebas de riffs pasaron');
