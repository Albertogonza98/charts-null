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

// ---------- el ritmo que ya tiene el resultado ----------
t('ritmo: las pisadas colocadas una a una dan sus tiempos, y con otras pisadas se colocan en los mismos', () => {
  const steps = [{ 0: 5 }, {}, { 0: 8 }, { 1: 5, 2: 7 }], cells = { '0,0': 5, '3,0': 8, '6,1': 5, '6,2': 7 };
  assert.deepEqual(R.stepsRhythm(steps, cells, 6), [0, 3, 6]);
  assert.deepEqual(R.placeSteps([{ 0: 7 }, {}, { 0: 10 }, { 1: 7, 2: 9 }], [0, 3, 6], 6), { '0,0': 7, '3,0': 10, '6,1': 7, '6,2': 9 });
  assert.deepEqual(R.placeSteps(steps, R.stepsRhythm(steps, cells, 6), 6), cells);
});
t('ritmo: si hay más pisadas que tiempos, cuentan las primeras', () => {
  assert.deepEqual(R.stepsRhythm([{ 0: 5 }, { 0: 8 }, { 0: 3 }], { '2,0': 5, '9,0': 8 }, 6), [2, 9]);
  assert.deepEqual(R.placeSteps([{ 0: 1 }, { 0: 2 }, { 0: 3 }], [2, 9], 6), { '2,0': 1, '9,0': 2 });
});
t('ritmo: si el resultado ya no sale de las pisadas, no hay ritmo que seguir', () => {
  const steps = [{ 0: 5 }, { 0: 8 }];
  assert.equal(R.stepsRhythm(steps, {}, 6), null);                                   // aún no hay resultado
  assert.equal(R.stepsRhythm(steps, { '0,0': 5, '4,0': 9 }, 6), null);               // un traste corregido a mano
  assert.equal(R.stepsRhythm(steps, { '0,0': 5, '4,0': 8, '4,1': 2 }, 6), null);     // una nota de más
  assert.equal(R.stepsRhythm(steps, { '0,0': 5, '4,0': 8, '8,0': 8 }, 6), null);     // más tiempos que pisadas
  assert.equal(R.stepsRhythm([], { '0,0': 5 }, 6), null);
  assert.equal(R.stepsRhythm(null, null, 6), null);
});
t('ritmo: una cuerda que la afinación no tiene no cuenta', () => {
  assert.deepEqual(R.placeSteps([{ 0: 5, 5: 3 }], [4], 4), { '4,0': 5 });
  assert.deepEqual(R.stepsRhythm([{ 0: 5, 5: 3 }], { '4,0': 5 }, 4), [4]);
});
t('duplicar: el nombre de la copia no choca con otro y no pasa de 40 letras', () => {
  assert.equal(R.copyName('RIFF A', ['RIFF A', 'RIFF B']), 'RIFF A 2');
  assert.equal(R.copyName('RIFF A', ['RIFF A', 'riff a 2']), 'RIFF A 3');
  assert.equal(R.copyName('RIFF A 2', ['RIFF A', 'RIFF A 2']), 'RIFF A 3');
  const long = 'x'.repeat(40), c = R.copyName(long, [long]);
  assert.ok(c.length <= 40 && c !== long && c.endsWith(' 2'));
});

// ---------- otras posiciones del mismo riff ----------
// La base: tres tiempos (0, 3, 6); en el 6 suenan dos cuerdas.
const BASE = { '0,0': 5, '3,0': 8, '6,1': 5, '6,2': 7 };
t('posiciones: los tiempos del riff, en orden y sin repetir', () => {
  assert.deepEqual(R.onsets(BASE), [0, 3, 6]);
  assert.deepEqual(R.onsets({}), []);
  assert.deepEqual(R.onsets({ '12,1': 3, '2,0': 1, '2,3': 4 }), [2, 12]);
});
t('posiciones: la misma figura movida de traste y de cuerda', () => {
  assert.deepEqual(R.altCells(BASE, { df: 0, ds: 0 }, 6), { cells: BASE, miss: 0 });
  assert.deepEqual(R.altCells(BASE, { df: 5, ds: 0 }, 6), { cells: { '0,0': 10, '3,0': 13, '6,1': 10, '6,2': 12 }, miss: 0 });
  assert.deepEqual(R.altCells(BASE, { df: -2, ds: 1 }, 6), { cells: { '0,1': 3, '3,1': 6, '6,2': 3, '6,3': 5 }, miss: 0 });
});
t('posiciones: lo que se sale del brazo no suena y se cuenta', () => {
  assert.deepEqual(R.altCells(BASE, { df: -6, ds: 0 }, 6), { cells: { '3,0': 2, '6,2': 1 }, miss: 2 });
  assert.deepEqual(R.altCells(BASE, { df: 17, ds: 0 }, 6), { cells: { '0,0': 22, '6,1': 22, '6,2': 24 }, miss: 1 });
  assert.deepEqual(R.altCells(BASE, { df: 0, ds: -1 }, 6), { cells: { '6,0': 5, '6,1': 7 }, miss: 2 });
  assert.deepEqual(R.altCells(BASE, { df: 0, ds: 4 }, 6), { cells: { '0,4': 5, '3,4': 8, '6,5': 5 }, miss: 1 });
});
t('posiciones: escrita a mano, cada pisada cae en el tiempo que le toca', () => {
  const alt = { steps: [{ 2: 7 }, { 2: 10 }, { 3: 7, 4: 8 }] };
  assert.deepEqual(R.altCells(BASE, alt, 6), { cells: { '0,2': 7, '3,2': 10, '6,3': 7, '6,4': 8 }, miss: 0 });
  // si el ritmo cambia de lugar, las pisadas lo siguen
  assert.deepEqual(R.altCells({ '1,0': 5, '4,0': 8, '10,1': 5, '10,2': 7 }, alt, 6).cells, { '1,2': 7, '4,2': 10, '10,3': 7, '10,4': 8 });
  // un hueco es silencio en ese tiempo; una cuerda que la afinación no tiene no cuenta
  assert.deepEqual(R.altCells(BASE, { steps: [{ 2: 7 }, {}, { 5: 3, 1: 2 }] }, 4).cells, { '0,2': 7, '6,1': 2 });
});
t('posiciones: si al ritmo se le agrega un tiempo, la posición a mano toma ahí las notas de la primera', () => {
  const more = { ...BASE, '10,3': 4 };
  assert.deepEqual(R.altCells(more, { steps: [{ 2: 7 }, { 2: 10 }, { 3: 7 }] }, 6).cells, { '0,2': 7, '3,2': 10, '6,3': 7, '10,3': 4 });
  // y si se le quita, las pisadas que sobran no suenan
  assert.deepEqual(R.altCells({ '0,0': 5 }, { steps: [{ 2: 7 }, { 2: 10 }] }, 6).cells, { '0,2': 7 });
});
t('posiciones: escribir un traste a mano la vuelve escrita a mano sin mover lo demás', () => {
  const a = R.altSet(BASE, { df: 5, ds: 0 }, 1, 0, 12, 6);
  assert.deepEqual(a, { steps: [{ 0: 10 }, { 0: 12 }, { 1: 10, 2: 12 }] });
  assert.deepEqual(R.altSet(BASE, a, 2, 3, 9, 6), { steps: [{ 0: 10 }, { 0: 12 }, { 1: 10, 2: 12, 3: 9 }] });
  assert.deepEqual(R.altSet(BASE, a, 2, 1, null, 6), { steps: [{ 0: 10 }, { 0: 12 }, { 2: 12 }] });   // borrar una nota
  assert.deepEqual(a, { steps: [{ 0: 10 }, { 0: 12 }, { 1: 10, 2: 12 }] });                              // no cambia lo que recibe
  assert.equal(R.altSet(BASE, a, 3, 0, 5, 6), null);                                                     // ahí no hay tiempo
  assert.equal(R.altSet(BASE, a, 0, 6, 5, 6), null);
  assert.equal(R.altSet(BASE, a, 0, 0, 25, 6), null);
});
t('posiciones: mover una posición entera, y no se mueve si alguna nota se saldría', () => {
  assert.deepEqual(R.altMove(BASE, { df: 5, ds: 0 }, 1, 0, 6), { df: 6, ds: 0 });
  assert.deepEqual(R.altMove(BASE, { df: 0, ds: 0 }, 0, 1, 6), { df: 0, ds: 1 });
  assert.equal(R.altMove(BASE, { df: -5, ds: 0 }, -1, 0, 6), null);          // el traste 5 ya está en 0
  assert.equal(R.altMove(BASE, { df: 0, ds: 0 }, 0, -1, 6), null);           // ya está en la cuerda más grave
  assert.equal(R.altMove(BASE, { df: 0, ds: 3 }, 0, 1, 6), null);
  const hand = { steps: [{ 2: 7 }, { 2: 0 }] };
  assert.deepEqual(R.altMove(BASE, hand, 2, 1, 6), { steps: [{ 3: 9 }, { 3: 2 }] });
  assert.equal(R.altMove(BASE, hand, -1, 0, 6), null);
  assert.deepEqual(hand, { steps: [{ 2: 7 }, { 2: 0 }] });
});
t('posiciones: cómo se describe cada una', () => {
  assert.equal(R.altLabel({ df: 0, ds: 0 }), 'igual a la posición 1');
  assert.equal(R.altLabel({ df: 5, ds: 0 }), '5 trastes arriba');
  assert.equal(R.altLabel({ df: -1, ds: 0 }), '1 traste abajo');
  assert.equal(R.altLabel({ df: 0, ds: 1 }), '1 cuerda hacia las agudas');
  assert.equal(R.altLabel({ df: -2, ds: -2 }), '2 trastes abajo, 2 cuerdas hacia las graves');
  assert.equal(R.altLabel({ steps: [] }), 'escrita a mano');
});
t('posiciones: la limpieza deja solo posiciones con la forma esperada', () => {
  assert.equal('alts' in R.cleanRiff(good()), false);
  assert.equal('alts' in cl({ alts: [] }), false);
  assert.equal('alts' in cl({ alts: 'x' }), false);
  assert.deepEqual(cl({ alts: [{ df: 5, ds: 0 }, { steps: [{ 0: 3 }, {}, { 1: 2, 9: 4, 2: 99 }] }] }).alts, [{ df: 5, ds: 0 }, { steps: [{ 0: 3 }, {}, { 1: 2 }] }]);
  // valores raros: fuera de rango o que no son números quedan en 0; lo que no es un objeto se descarta
  assert.deepEqual(cl({ alts: [{ df: 99, ds: -9 }, null, 7, { df: '3', ds: 1.5 }, { df: -24, ds: 5, __proto__: { x: 1 }, otro: '<b>' }] }).alts, [{ df: 0, ds: 0 }, { df: 0, ds: 0 }, { df: -24, ds: 5 }]);
  assert.deepEqual(cl({ alts: [{ steps: 'x' }, { steps: [null, 5, { 0: -1 }] }] }).alts, [{ steps: [] }, { steps: [{}, {}, {}] }]);
  // cuando mucho tres posiciones más, y cada una sin pasar del máximo de columnas
  assert.equal(cl({ alts: Array.from({ length: 9 }, () => ({ df: 1, ds: 0 })) }).alts.length, R.MAXALTS);
  assert.equal(R.MAXALTS, 3);
  assert.equal(cl({ alts: [{ steps: Array.from({ length: 999 }, () => ({ 0: 1 })) }] }).alts[0].steps.length, R.MAXCOLS);
});

// ---------- transponer un riff ----------
// Altura de cada cuerda al aire: guitarra normal, y con la sexta en Re (D A D G B E).
const SM = [40, 45, 50, 55, 59, 64], DROPD = [38, 45, 50, 55, 59, 64];
const pitches = (figs, sm) => figs.map((g) => Object.keys(g).map((k) => sm[k] + g[k]).sort((x, y) => x - y));
t('transponer: cada nota se mueve los mismos trastes, en pisadas, resultado y posiciones a mano', () => {
  const r = { steps: [{ 1: 7, 2: 6 }, {}, { 0: 0 }], notes: [{ p: 0, s: 1, f: 7 }, { p: 0, s: 2, f: 6 }, { p: 4, s: 0, f: 0 }], alts: [{ df: 5, ds: 0 }, { steps: [{ 2: 2 }, { 1: 5 }] }], harm: { iv: '3u', root: 'E', scale: 'mix' } };
  const o = R.transposeRiff(r, 2, SM);
  assert.deepEqual(o.steps, [{ 1: 9, 2: 8 }, {}, { 0: 2 }]);
  assert.deepEqual(o.notes, [{ p: 0, s: 1, f: 9 }, { p: 0, s: 2, f: 8 }, { p: 4, s: 0, f: 2 }]);
  assert.deepEqual(o.alts, [{ df: 5, ds: 0 }, { steps: [{ 2: 4 }, { 1: 7 }] }]); // la posición movida sigue al riff; la escrita a mano sube igual
  assert.deepEqual(o.harm, { iv: '3u', root: 'F#', scale: 'mix' });
  assert.equal(o.moved, false);
  assert.deepEqual(r.notes[0], { p: 0, s: 1, f: 7 }); // no toca el riff que recibe
});
t('transponer: bajar y luego subir lo deja como estaba', () => {
  const r = { steps: [{ 1: 7 }], notes: [{ p: 0, s: 1, f: 7 }], alts: [{ steps: [{ 2: 2 }] }], harm: { iv: 'no', root: 'C', scale: 'mayor' } };
  const down = R.transposeRiff(r, -1, SM), back = R.transposeRiff(down, 1, SM);
  assert.equal(down.harm.root, 'B');
  assert.deepEqual({ steps: back.steps, notes: back.notes, alts: back.alts, harm: back.harm }, r);
});
t('transponer: el acorde que no cabe se pasa a las cuerdas de al lado con las mismas notas', () => {
  // El final del RIFF B: trastes 3 3 2 1 en las cuerdas A D G B. Dos medios tonos abajo la última quedaría en el traste -1.
  const fig = { 1: 3, 2: 3, 3: 2, 4: 1 }, r = { steps: [fig], notes: [{ p: 0, s: 1, f: 3 }, { p: 0, s: 2, f: 3 }, { p: 0, s: 3, f: 2 }, { p: 0, s: 4, f: 1 }] };
  const o = R.transposeRiff(r, -2, DROPD);
  assert.deepEqual(o.steps, [{ 0: 8, 1: 6, 2: 5, 3: 3 }]);
  assert.deepEqual(o.notes, [{ p: 0, s: 0, f: 8 }, { p: 0, s: 1, f: 6 }, { p: 0, s: 2, f: 5 }, { p: 0, s: 3, f: 3 }]);
  assert.equal(o.moved, true);
  assert.deepEqual(pitches(o.steps, DROPD), pitches([fig], DROPD).map((l) => l.map((m) => m - 2)));
});
t('transponer: si un acorde no cabe, todo el riff se pasa junto para que la mano no brinque', () => {
  const r = { steps: [{ 1: 5, 2: 5 }, { 1: 1 }], notes: [] };
  const o = R.transposeRiff(r, -2, DROPD);
  assert.deepEqual(o.steps, [{ 0: 10, 1: 8 }, { 0: 6 }]);
  assert.equal(o.moved, true);
});
t('transponer: si no hay un cambio de cuerdas que le sirva a todo el riff, cada acorde usa el suyo', () => {
  // La primera nota ya está en la cuerda más grave y cabe donde está; la segunda está al aire y tiene que bajar de cuerda.
  const o = R.transposeRiff({ steps: [{ 0: 5 }, { 1: 0 }], notes: [] }, -1, SM);
  assert.deepEqual(o.steps, [{ 0: 4 }, { 0: 4 }]);
  assert.equal(o.moved, true);
});
t('transponer: hacia arriba, lo que pasa del traste 24 se va a la cuerda más aguda de al lado', () => {
  const o = R.transposeRiff({ steps: [{ 0: 24 }], notes: [] }, 1, SM);
  assert.deepEqual(o.steps, [{ 1: 20 }]);
  assert.equal(o.moved, true);
});
t('transponer: las pisadas y el resultado siguen amarrados aunque cambien de cuerda', () => {
  const steps = [{ 1: 3, 2: 2 }, { 1: 1 }], notes = [{ p: 0, s: 1, f: 3 }, { p: 0, s: 2, f: 2 }, { p: 6, s: 1, f: 1 }];
  assert.deepEqual(R.stepsRhythm(steps, R.notesToCells(notes), 6), [0, 6]);
  const o = R.transposeRiff({ steps, notes }, -3, SM);
  assert.equal(o.moved, true);
  assert.deepEqual(R.stepsRhythm(o.steps, R.notesToCells(o.notes), 6), [0, 6]);
});
t('transponer: una nota que el instrumento no tiene no se mueve, y entonces no se mueve nada', () => {
  assert.equal(R.transposeRiff({ steps: [{ 1: 5 }, { 0: 0 }], notes: [{ p: 0, s: 0, f: 0 }] }, -1, SM), null); // más grave que la sexta al aire
  assert.equal(R.transposeRiff({ steps: [], notes: [{ p: 0, s: 5, f: 24 }] }, 1, SM), null);                  // más aguda que el traste 24 de la primera
  // Una posición escrita a mano que no cabe ya no detiene al riff (antes daba null): va una octava aparte, en el mismo tono.
  assert.deepEqual(R.transposeRiff({ steps: [], notes: [{ p: 0, s: 1, f: 5 }], alts: [{ steps: [{ 0: 0 }] }] }, -1, SM), { steps: [], notes: [{ p: 0, s: 1, f: 4 }], alts: [{ steps: [{ 0: 11 }] }], harm: null, moved: false, bent: true });
});
t('transponer: un riff vacío, sin segunda voz ni posiciones, o sin afinación no truena', () => {
  assert.deepEqual(R.transposeRiff({ steps: [], notes: [] }, 3, SM), { steps: [], notes: [], alts: [], harm: null, moved: false });
  assert.deepEqual(R.transposeRiff({}, 0, SM), { steps: [], notes: [], alts: [], harm: null, moved: false });
  assert.equal(R.transposeRiff({ steps: [{ 0: 1 }], notes: [] }, 1, []), null);
  assert.equal(R.transposeRiff({ steps: [{ 0: 1 }], notes: [] }, 1, 6), null);
});

// ---------- el riff que no pudo seguir a la canción ----------
// lag: los medios tonos que el riff todavía tiene que moverse para alcanzar a la canción (negativo: le falta bajar).
const BASS = [28, 33, 38, 43]; // bajo de cuatro cuerdas: E A D G
const line = (o) => ({ steps: [{ 0: 0 }, { 0: 3 }], notes: [{ p: 0, s: 0, f: 0 }, { p: 4, s: 0, f: 3 }], ...o }); // usa la cuerda más grave al aire
t('seguir a la canción: el riff que cabe se mueve y no queda debiendo', () => {
  const f = R.followSong(line(), 1, BASS);
  assert.equal(f.lag, 0);
  assert.deepEqual(f.out.notes, [{ p: 0, s: 0, f: 1 }, { p: 4, s: 0, f: 4 }]);
});
// Un riff que no cabe ni abajo ni una octava arriba: usa la cuerda más grave al aire y el último traste de la más aguda.
const wide = (o) => ({ steps: [{ 0: 0 }, { 3: 24 }], notes: [{ p: 0, s: 0, f: 0 }, { p: 4, s: 3, f: 24 }], ...o });
const stuck = (f) => ({ out: f.out, lag: f.lag });
t('seguir a la canción: el que no cabe en ninguna octava se queda y apunta lo que debe; al regresar el tono no se mueve', () => {
  assert.deepEqual(stuck(R.followSong(wide(), -1, BASS)), { out: null, lag: -1 });
  assert.deepEqual(stuck(R.followSong(wide({ lag: -1 }), 1, BASS)), { out: null, lag: 0 }); // antes subía y quedaba medio tono arriba de la canción
});
t('seguir a la canción: lo que debe se junta, y se paga de un jalón cuando ya cabe', () => {
  assert.deepEqual(stuck(R.followSong(wide({ lag: -1 }), -1, BASS)), { out: null, lag: -2 });
  const f = R.followSong(line({ lag: -2 }), 5, BASS); // debe bajar 2 y la canción sube 5: sube 3
  assert.equal(f.lag, 0);
  assert.deepEqual(f.out.notes, [{ p: 0, s: 0, f: 3 }, { p: 4, s: 0, f: 6 }]);
});
t('seguir a la canción: deber una octava entera es estar en el tono, pero se recuerda para regresar', () => {
  assert.deepEqual(stuck(R.followSong(line({ lag: -11 }), -1, BASS)), { out: null, lag: -12 });
});
t('seguir a la canción: datos raros no truenan ni inventan deuda', () => {
  assert.deepEqual(stuck(R.followSong(line(), 1.5, BASS)), { out: null, lag: 0 });
  assert.deepEqual(stuck(R.followSong(line({ lag: -1 }), 'x', BASS)), { out: null, lag: -1 });
  assert.deepEqual(stuck(R.followSong(wide({ lag: 40 }), -1, BASS)), { out: null, lag: -1 }); // una deuda que no es válida cuenta como cero
  assert.deepEqual(stuck(R.followSong(line(), 1, null)), { out: null, lag: 1 });
});
t('mover a mano un riff que debe paga su deuda; uno que no debe no queda debiendo', () => {
  assert.equal(R.lagAfter(-2, -1), -1);
  assert.equal(R.lagAfter(-2, 1), -3);
  assert.equal(R.lagAfter(-1, -1), 0);
  assert.equal(R.lagAfter(-1, 11), 0); // lo subió casi una octava: ya está en el tono
  assert.equal(R.lagAfter(0, 5), 0);
  assert.equal(R.lagAfter(undefined, 5), 0);
});
t('limpieza: lo que el riff debe se guarda solo si es un entero entre -23 y 23 que no sea cero', () => {
  assert.equal(cl({ lag: -3 }).lag, -3);
  assert.equal(cl({ lag: 11 }).lag, 11);
  assert.equal(cl({ lag: -12 }).lag, -12); assert.equal(cl({ lag: 23 }).lag, 23); // una octava de deuda: en el tono, fuera de su lugar
  for (const v of [0, 24, -24, 1.5, '2', null, {}, NaN]) assert.equal('lag' in cl({ lag: v }), false);
  assert.equal('lag' in R.cleanRiff(good()), false);
});

// ---------- batería: un ritmo es un riff con piezas en lugar de cuerdas ----------
const drumRiff = (o) => ({ id: 'd1', inst: 'Batería', name: 'RITMO A', order: 1000, tuning: R.KIT.slice(), bars: 1, div: 8, steps: [{ 1: 1, 7: 1 }, { 7: 1 }, { 3: 2, 7: 4 }],
  notes: [{ p: 0, s: 1, f: 1 }, { p: 0, s: 7, f: 1 }, { p: 2, s: 7, f: 1 }, { p: 4, s: 3, f: 2 }, { p: 4, s: 7, f: 4 }], updatedBy: 'Ana', updatedAt: 5, ...o });
const dcl = (o) => R.cleanRiff(JSON.parse(JSON.stringify(drumRiff(o))));
t('batería: las piezas van de la más grave a la más aguda en la partitura, y se reconocen', () => {
  assert.deepEqual(R.KIT, ['HP', 'BD', 'FT', 'SN', 'T2', 'T1', 'RD', 'HH', 'CR']);
  assert.equal(R.isKit(R.KIT), true);
  assert.equal(R.isKit(['BD', 'SN', 'HH']), true);
  for (const x of [STD, [], ['BD', 'BD'], ['BD', 'XX'], ['BD', 5], null, 'BD', ['E', 'BD']]) assert.equal(R.isKit(x), false);
  assert.deepEqual(R.KIT.map((c) => R.DRUMS[c][1]), [-1, 1, 3, 5, 6, 7, 8, 9, 10]); // su lugar en el pentagrama, de abajo hacia arriba
});
t('batería: los renglones del pentagrama, de arriba a abajo, con sus cinco líneas', () => {
  const rows = R.drumRows(R.KIT);
  assert.deepEqual(rows.map((r) => r.pos), [10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0, -1]);
  assert.deepEqual(rows.filter((r) => r.line).map((r) => r.pos), [8, 6, 4, 2, 0]);
  assert.deepEqual(rows.map((r) => (r.s < 0 ? '-' : R.KIT[r.s])), ['CR', 'HH', 'RD', 'T1', 'T2', 'SN', '-', 'FT', '-', 'BD', '-', 'HP']);
  assert.deepEqual(R.drumRows(['BD', 'SN']).map((r) => r.s), [-1, -1, -1, -1, -1, 1, -1, -1, -1, 0, -1, -1]); // un juego más chico usa los mismos lugares
});
t('batería: un ritmo válido pasa la limpieza sin cambios', () => {
  assert.deepEqual(R.cleanRiff(drumRiff()), drumRiff());
});
t('batería: el golpe solo puede ser 1 normal, 2 acento, 3 fantasma o 4 abierto; lo demás se quita', () => {
  const c = dcl({ steps: [{ 1: 0, 7: 5 }, { 3: 3, 7: 24 }, { 8: 2, 9: 1 }], notes: [{ p: 0, s: 1, f: 0 }, { p: 1, s: 3, f: 3 }, { p: 2, s: 7, f: 9 }, { p: 3, s: 8, f: 4 }, { p: 4, s: 9, f: 1 }] });
  assert.deepEqual(c.steps, [{}, { 3: 3 }, { 8: 2 }]);
  assert.deepEqual(c.notes, [{ p: 1, s: 3, f: 3 }, { p: 3, s: 8, f: 4 }]);
});
t('batería: no guarda segunda voz, otras posiciones ni deuda de tono', () => {
  const c = dcl({ harm: { iv: '3u', root: 'E', scale: 'mix' }, alts: [{ df: 2, ds: 0 }], lag: -2 });
  assert.equal('harm' in c, false); assert.equal('alts' in c, false); assert.equal('lag' in c, false);
});
t('batería: un juego con piezas que no existen o mezclado con cuerdas no se acepta', () => {
  assert.equal(dcl({ tuning: ['BD', 'XX', 'SN', 'HH'] }), null);
  assert.equal(dcl({ tuning: ['E', 'A', 'D', 'BD'] }), null);
  assert.equal(dcl({ tuning: ['BD', 'BD', 'SN', 'HH'] }), null);
});
t('batería: grabar el ritmo acomoda los golpes igual que las pisadas de un riff', () => {
  const a = R.analyzeTake({ times: [0, 300, 600], beatMs: 600, bars: 1, multi: false, steps: drumRiff().steps, hand: 3, strings: R.KIT.length });
  assert.deepEqual(R.cellsToNotes(a.cells), [{ p: 0, s: 1, f: 1 }, { p: 0, s: 7, f: 1 }, { p: 2, s: 7, f: 1 }, { p: 4, s: 3, f: 2 }, { p: 4, s: 7, f: 4 }]);
  assert.deepEqual(R.stepsRhythm(drumRiff().steps, a.cells, R.KIT.length), [0, 2, 4]);
});
t('nombre de un ritmo nuevo: RITMO A, B... sin repetir; el de un riff sigue igual', () => {
  assert.equal(R.riffName([], 'RITMO'), 'RITMO A');
  assert.equal(R.riffName(['ritmo a', 'RITMO B'], 'RITMO'), 'RITMO C');
  assert.equal(R.riffName(['RIFF A']), 'RIFF B');
});

// ---------- batería: la partitura de un ritmo ----------
// Índices de las piezas en R.KIT: 1 bombo, 3 tarola, 7 hi-hat, 8 crash.
const beatOf = (slots) => { const c = {}; slots.forEach((on, i) => { if (on) c[i + ',3'] = 1; }); return R.drumScore(c, R.KIT, 1)[0].filter((f) => f.p < 4).map((f) => (f.rest ? 'r' : 'n') + f.len); };
t('partitura: cada tiempo se escribe con las figuras de su patrón', () => {
  assert.deepEqual(beatOf([0, 0, 0, 0]), ['r4']);             // silencio de negra
  assert.deepEqual(beatOf([1, 0, 0, 0]), ['n4']);             // negra
  assert.deepEqual(beatOf([1, 0, 1, 0]), ['n2', 'n2']);       // dos corcheas
  assert.deepEqual(beatOf([1, 1, 1, 1]), ['n1', 'n1', 'n1', 'n1']);
  assert.deepEqual(beatOf([1, 0, 1, 1]), ['n2', 'n1', 'n1']);
  assert.deepEqual(beatOf([1, 1, 0, 1]), ['n1', 'n2', 'n1']);
  assert.deepEqual(beatOf([1, 0, 0, 1]), ['n3', 'n1']);       // corchea con puntillo y semicorchea
  assert.deepEqual(beatOf([0, 0, 1, 0]), ['r2', 'n2']);       // silencio de corchea y corchea
  assert.deepEqual(beatOf([0, 1, 0, 0]), ['r1', 'n3']);
  assert.deepEqual(beatOf([0, 0, 0, 1]), ['r2', 'r1', 'n1']);
});
t('partitura: todos los tiempos de todos los compases suman una negra, con cualquier ritmo', () => {
  for (let k = 0; k < 40; k++) {
    const c = {}; for (let i = 0; i < 32; i++) if ((k * 7 + i * 13) % 5 < 2) c[i + ',' + [1, 3, 7][(i + k) % 3]] = 1 + ((i + k) % 4);
    const sc = R.drumScore(c, R.KIT, 2);
    assert.equal(sc.length, 2);
    for (const figs of sc) for (let q = 0; q < 4; q++) assert.equal(figs.filter((f) => f.p >= q * 4 && f.p < q * 4 + 4).reduce((a, f) => a + f.len, 0), 4);
  }
});
t('partitura: los golpes que caen juntos van en una sola figura, de la pieza más grave a la más aguda, cada uno en su lugar', () => {
  const figs = R.drumScore({ '0,7': 1, '0,1': 2, '4,3': 3, '4,7': 4, '20,8': 1 }, R.KIT, 2);
  assert.deepEqual(figs[0][0], { p: 0, len: 4, heads: [{ pos: 1, x: false, v: 2 }, { pos: 9, x: true, v: 1 }] });
  assert.deepEqual(figs[0][1], { p: 4, len: 4, heads: [{ pos: 5, x: false, v: 3 }, { pos: 9, x: true, v: 4 }] });
  assert.deepEqual(figs[1].filter((f) => !f.rest), [{ p: 4, len: 4, heads: [{ pos: 10, x: true, v: 1 }] }]); // el segundo compás empieza otra vez en 0
});
t('partitura: datos raros no truenan y no salen', () => {
  assert.deepEqual(R.drumScore(null, R.KIT, 1), [[{ p: 0, len: 4, rest: true }, { p: 4, len: 4, rest: true }, { p: 8, len: 4, rest: true }, { p: 12, len: 4, rest: true }]]);
  assert.equal(R.drumScore({ '0,40': 1, '0,1': 9, 'x': 1 }, R.KIT, 1)[0].every((f) => f.rest), true);
  assert.equal(R.drumScore({ '0,0': 1 }, STD, 1)[0].every((f) => f.rest), true); // una afinación de cuerdas no es una batería
  assert.equal(R.drumScore({}, R.KIT, 99).length, 8);
});
// Lo que se dibuja: ['l', x1, y1, x2, y2, grosor, clase], ['e', cx, cy, rx, ry] relleno, ['c', cx, cy, r] hueco, ['t', x, y, texto, tamaño, ancla, clase].
const prims = (c, o) => R.drumPrims(R.drumScore(c, R.KIT, 1)[0], o);
const thick = (d) => d.prims.filter((q) => q[0] === 'l' && q[5] >= 2.5 && q[1] !== q[3]); // barras de unión: gruesas y no verticales
t('dibujo: dos corcheas van unidas con una barra; una sola lleva corchete; la negra, nada', () => {
  assert.equal(thick(prims({ '0,3': 1, '2,3': 1 })).length, 1);
  assert.equal(thick(prims({ '2,3': 1 })).length, 0);
  assert.equal(thick(prims({ '0,3': 1 })).length, 0);
  const two = thick(prims({ '0,3': 1, '2,3': 1 }))[0];
  assert.equal(two[2], two[4]); assert.ok(two[3] > two[1]); // horizontal, de la primera plica a la segunda
});
t('dibujo: cuatro semicorcheas llevan dos barras; semicorchea, corchea y semicorchea llevan una barra y dos pedacitos', () => {
  const four = thick(prims({ '0,3': 1, '1,3': 1, '2,3': 1, '3,3': 1 })), mix = thick(prims({ '0,3': 1, '1,3': 1, '3,3': 1 }));
  assert.equal(four.length, 4); // la de arriba completa y tres tramos de la segunda
  assert.equal(mix.length, 3);
  const len = (q) => Math.abs(q[3] - q[1]);
  assert.deepEqual(mix.map(len).sort((a, b) => a - b).slice(0, 2).map((x) => x < 10), [true, true]);
});
t('dibujo: punto relleno para tambores, cruz para platillos, y sus marcas', () => {
  const heads = (d) => d.prims.filter((q) => q[0] === 'e' && q[3] > 3).length;
  assert.equal(heads(prims({ '0,1': 1, '0,3': 1, '0,7': 1 })), 2); // bombo y tarola; el hi-hat es cruz
  const d = prims({ '0,7': 4, '4,3': 2, '8,3': 3 });
  assert.equal(d.prims.filter((q) => q[0] === 'c').length, 1);                                  // hi-hat abierto: circulito
  assert.deepEqual(d.prims.filter((q) => q[0] === 't' && /[>()]/.test(q[3])).map((q) => q[3]).sort(), ['(', ')', '>']);
  assert.ok(d.prims.every((q) => q.slice(1).every((v) => typeof v === 'string' || Number.isFinite(v))));
  assert.ok(d.W > 300 && d.H > 80);
});
t('dibujo: los nombres de las piezas y la clave solo van si se piden', () => {
  const a = prims({ '0,3': 1 }, { lab: 44, clef: true, names: [['Tarola', 5]] }), b = prims({ '0,3': 1 });
  assert.equal(a.prims.filter((q) => q[0] === 't' && q[3] === 'Tarola').length, 1);
  assert.equal(b.prims.filter((q) => q[0] === 't' && q[3] === 'Tarola').length, 0);
  assert.ok(a.W > b.W);
});

// ---------- batería: una pista (una pieza) a la vez ----------
// Índices en R.KIT: 1 bombo, 3 tarola, 7 hi-hat.
const HATS = { '0,7': 1, '2,7': 1, '4,7': 1, '6,7': 1, '8,7': 1, '10,7': 1, '12,7': 1, '14,7': 1 };
t('pista: grabar el bombo aparte lo pone en su tiempo y deja el hi-hat como estaba', () => {
  const a = R.analyzeTrack({ times: [0, 900, 1200], beatMs: 600, bars: 1, multi: false, s: 1, v: 1, cells: HATS, strings: R.KIT.length });
  assert.deepEqual(R.cellsToNotes(a.cells).filter((q) => q.s === 1), [{ p: 0, s: 1, f: 1 }, { p: 6, s: 1, f: 1 }, { p: 8, s: 1, f: 1 }]);
  assert.deepEqual(R.cellsToNotes(a.cells).filter((q) => q.s === 7).length, 8);
  assert.equal(a.used, 3); assert.equal(a.bars, 1); assert.equal(a.div, 8);
});
t('pista: volver a grabar una pieza reemplaza solo lo de esa pieza', () => {
  const first = R.analyzeTrack({ times: [0, 600], beatMs: 600, bars: 1, multi: false, s: 3, v: 2, cells: HATS, strings: 9 }).cells;
  const again = R.analyzeTrack({ times: [600, 1800], beatMs: 600, bars: 1, multi: false, s: 3, v: 1, cells: first, strings: 9 }).cells;
  assert.deepEqual(R.cellsToNotes(again).filter((q) => q.s === 3), [{ p: 4, s: 3, f: 1 }, { p: 12, s: 3, f: 1 }]);
  assert.equal(R.cellsToNotes(again).filter((q) => q.s === 7).length, 8);
});
t('pista: no acorta el ritmo que ya había, y pasa a 16 casillas si un toque o lo que ya había cae entre corcheas', () => {
  const two = R.analyzeTrack({ times: [0], beatMs: 600, bars: 2, multi: false, s: 1, v: 1, cells: { '20,7': 1 }, strings: 9 });
  assert.equal(two.bars, 2); assert.equal(two.cells['20,7'], 1);
  assert.equal(R.analyzeTrack({ times: [0, 150], beatMs: 600, bars: 1, multi: false, s: 1, v: 1, cells: {}, strings: 9 }).div, 16);
  assert.equal(R.analyzeTrack({ times: [0], beatMs: 600, bars: 1, multi: false, s: 1, v: 1, cells: { '3,7': 1 }, strings: 9 }).div, 16);
});
t('pista: con varias vueltas se usa la más pareja, o la que se elija', () => {
  const L = 2400, times = [0, 1200, L, L + 1200, 2 * L, 2 * L + 900]; // dos vueltas iguales y una distinta
  const a = R.analyzeTrack({ times, beatMs: 600, bars: 1, multi: true, s: 1, v: 1, cells: HATS, strings: 9 });
  assert.equal(a.passes.length, 3);
  assert.deepEqual(R.cellsToNotes(a.cells).filter((q) => q.s === 1).map((q) => q.p), [0, 8]);
  const b = R.analyzeTrack({ times, beatMs: 600, bars: 1, multi: true, pick: 2, s: 1, v: 1, cells: a.cells, strings: 9 });
  assert.deepEqual(R.cellsToNotes(b.cells).filter((q) => q.s === 1).map((q) => q.p), [0, 6]);
});
t('pista: datos que no sirven no cambian nada', () => {
  for (const o of [{ s: 9 }, { s: -1 }, { s: 1.5 }, { v: 0 }, { v: 5 }, { times: [] }]) assert.equal(R.analyzeTrack({ times: [0], beatMs: 600, bars: 1, multi: false, s: 1, v: 1, cells: HATS, strings: 9, ...o }), null);
});
t('pista: llenarla con negras, corcheas, semicorcheas o los tiempos 2 y 4, en todos los compases, sin tocar las demás', () => {
  const ps = (c, s) => R.cellsToNotes(c).filter((q) => q.s === s).map((q) => q.p);
  assert.deepEqual(ps(R.fillTrack({ '3,1': 1 }, 7, 1, 2, 'q'), 7), [0, 4, 8, 12, 16, 20, 24, 28]);
  assert.deepEqual(ps(R.fillTrack({}, 7, 1, 1, 'e'), 7), [0, 2, 4, 6, 8, 10, 12, 14]);
  assert.equal(ps(R.fillTrack({}, 7, 1, 1, 's'), 7).length, 16);
  assert.deepEqual(R.cellsToNotes(R.fillTrack(HATS, 3, 2, 1, 'b')).filter((q) => q.s === 3), [{ p: 4, s: 3, f: 2 }, { p: 12, s: 3, f: 2 }]);
  assert.equal(ps(R.fillTrack(HATS, 3, 2, 1, 'b'), 7).length, 8);
  assert.deepEqual(ps(R.fillTrack({ '3,1': 1 }, 7, 1, 2, 'q'), 1), [3]);
});
t('pista: vaciarla quita solo esa pieza; un patrón que no existe o un golpe inválido no cambian nada', () => {
  assert.deepEqual(R.fillTrack({ ...HATS, '0,1': 1 }, 7, 1, 1, 'x'), { '0,1': 1 });
  assert.deepEqual(R.fillTrack(HATS, 7, 1, 1, 'zz'), HATS);
  assert.deepEqual(R.fillTrack(HATS, 7, 9, 1, 'q'), HATS);
  assert.deepEqual(R.fillTrack(null, 7, 1, 1, 'x'), {});
  const src = { '0,7': 1 }; R.fillTrack(src, 7, 1, 1, 'e'); assert.deepEqual(src, { '0,7': 1 }); // no toca lo que recibe
});

// ---------- correcciones de la auditoría: escribir tocando ----------
const seq = (k) => Array.from({ length: k }, (_, i) => ({ 0: i + 1 }));
const take = (o) => R.analyzeTake({ beatMs: 500, bars: 1, multi: false, strings: 6, ...o, hand: o.steps.length });
const posOf = (a) => R.cellsToNotes(a.cells).map((q) => q.p), fretsOf = (a) => R.cellsToNotes(a.cells).map((q) => q.f);
t('calibrar: el retraso parejo de los toques sobre el clic, en ms', () => {
  const on = (late, k = 8) => Array.from({ length: k }, (_, i) => i * 500 + late);
  assert.equal(R.calibrate(on(80), 500), 80);
  assert.equal(R.calibrate(on(-35), 500), -35);
  assert.equal(R.calibrate(on(180), 500), 180); // más de una semicorchea: la compensación de la toma sola no llega ahí
  assert.equal(R.calibrate(on(60).map((x, i) => x + [12, -9, 4, -14, 8, -3, 10, -8][i]), 500), 60);
  assert.equal(R.calibrate(on(80, 3), 500), null);                                  // muy pocos toques
  assert.equal(R.calibrate([0, 130, 260, 390, 500, 640, 770, 900], 500), null);     // no iban con el clic
  assert.equal(R.calibrate(null, 500), null); assert.equal(R.calibrate(on(80), 0), null);
});
t('toma: con el retraso del aparato calibrado, 80 ms tarde a 120 ya no recorre el riff una casilla', () => {
  const steps = seq(8), times = steps.map((_, i) => i * 250 + 80);
  assert.deepEqual(posOf(take({ times, steps, cal: 80 })), [0, 2, 4, 6, 8, 10, 12, 14]);
  assert.deepEqual(posOf(take({ times: times.map((x) => x + 40), steps, cal: 80 })), [0, 2, 4, 6, 8, 10, 12, 14]); // lo que sobra lo compensa la toma
  assert.deepEqual(posOf(take({ times, steps, cal: 'x' })), posOf(take({ times, steps }))); // un dato raro no cuenta
});
t('pista de batería: dos golpes sueltos también usan el retraso calibrado', () => {
  const o = { times: [590, 1590], beatMs: 500, bars: 1, multi: false, s: 3, v: 1, cells: {}, strings: 9 };
  assert.deepEqual(posOf(R.analyzeTrack(o)), [5, 13]);            // sin calibrar caen una casilla tarde
  assert.deepEqual(posOf(R.analyzeTrack({ ...o, cal: 90 })), [4, 12]);
});
t('cuadrícula: un riff de corcheas tocado chueco a 160 se queda en corcheas', () => {
  const sx = 93.75, jit = [0, 52, -20, 30, -55, 10, 49, -15], times = jit.map((j, i) => i * 2 * sx + j);
  const a = R.analyzeTake({ times, beatMs: 375, bars: 1, multi: false, steps: seq(8), hand: 8, strings: 6 });
  assert.deepEqual(posOf(a), [0, 2, 4, 6, 8, 10, 12, 14]); assert.equal(a.div, 8);
  assert.ok(posOf(R.analyzeTake({ times, beatMs: 375, bars: 1, multi: false, steps: seq(8), hand: 8, strings: 6, grid: 16 })).some((x) => x % 2)); // a la fuerza en semicorcheas
});
t('cuadrícula: una semicorchea de verdad se queda donde se tocó, sola o entre corcheas', () => {
  const sx = 93.75, at = (cells, jit) => cells.map((c, i) => c * sx + jit[i]);
  const o = { beatMs: 375, bars: 1, multi: false, strings: 6 };
  assert.deepEqual(posOf(R.analyzeTake({ ...o, times: at([0, 2, 3, 4, 6, 8, 10, 12], [5, -8, 6, -4, 7, -6, 3, -5]), steps: seq(8), hand: 8 })), [0, 2, 3, 4, 6, 8, 10, 12]);
  assert.deepEqual(posOf(R.analyzeTake({ ...o, times: at([0, 4, 7, 12], [4, -6, 5, -3]), steps: seq(4), hand: 4 })), [0, 4, 7, 12]);
  assert.deepEqual(posOf(R.analyzeTake({ ...o, times: at([0, 4, 7, 12], [4, -6, 5, -3]), steps: seq(4), hand: 4, grid: 8 })), [0, 4, 8, 12]); // a la fuerza en corcheas
  assert.deepEqual(posOf(R.analyzeTake({ ...o, times: at([1, 5, 9, 13], [0, 0, 0, 0]).map((x) => x), steps: seq(4), hand: 4 })), [1, 5, 9, 13]); // todo en la segunda semicorchea
});
t('vueltas: con dos vueltas distintas gana la que trae tantos toques como pisadas, y si empatan se avisa', () => {
  const L = 2000, o = { beatMs: 500, bars: 1, multi: true, strings: 6, steps: seq(4), hand: 4 };
  const a = R.analyzeTake({ ...o, times: [0, 500, 1500, L, L + 500, L + 1000, L + 1500] }); // a la primera le falta un toque
  assert.equal(a.pick, 1); assert.deepEqual(posOf(a), [0, 4, 8, 12]); assert.equal(a.tie, false);
  const b = R.analyzeTake({ ...o, times: [0, 500, 1000, 1500, L, L + 500, L + 1250, L + 1500] }); // iguales en número, distintas en ritmo
  assert.equal(b.pick, 0); assert.equal(b.tie, true);
  const c = R.analyzeTake({ ...o, times: [0, 500, 1000, 1500, L, L + 500, L + 1000, L + 1500] });
  assert.equal(c.tie, false);
  // con tres, dos vueltas iguales de 5 toques le ganan a una de 4: lo que se tocó parejo manda
  const d = R.analyzeTake({ ...o, times: [0, 500, 1000, 1250, 1500, L, L + 500, L + 1000, L + 1250, L + 1500, 2 * L, 2 * L + 500, 2 * L + 1000, 2 * L + 1500] });
  assert.equal(posOf(d).length, 5); assert.equal(d.tie, false);
});
t('toma: tocar exactamente el doble de las pisadas escritas es tocar el riff dos veces', () => {
  const o = { beatMs: 500, bars: 2, multi: true, strings: 6, steps: seq(4), hand: 4 };
  const a = R.analyzeTake({ ...o, times: [0, 500, 1000, 1500, 2000, 2500, 3000, 3500] });
  assert.deepEqual(fretsOf(a), [1, 2, 3, 4, 1, 2, 3, 4]); assert.equal(a.cycle, 2); assert.equal(a.hand, 4); assert.equal(a.steps.length, 8);
  const b = R.analyzeTake({ ...o, times: [0, 500, 1000, 1500, 2000, 2500] }); // 6 toques: sigue la regla de repetir la última
  assert.deepEqual(fretsOf(b), [1, 2, 3, 4, 4, 4]); assert.equal(b.cycle, 0); assert.equal(b.extra, 2);
  const c = R.analyzeTake({ ...o, steps: seq(1), hand: 1, times: [0, 500, 1000] });
  assert.deepEqual(fretsOf(c), [1, 1, 1]); assert.equal(c.cycle, 0);
});
t('toma única: el último toque un poco tarde no agrega compases; uno después de la barra sí', () => {
  const late = take({ times: [0, 1000, 15 * 125 + 70], steps: seq(3) });
  assert.deepEqual(posOf(late), [0, 8, 15]); assert.equal(late.bars, 1);
  const two = R.analyzeTake({ times: [0, 1000, 2000, 31 * 125 + 70], beatMs: 500, bars: 2, multi: false, steps: seq(4), hand: 4, strings: 6 });
  assert.deepEqual(posOf(two), [0, 8, 16, 31]); assert.equal(two.bars, 2);
  const next = take({ times: [0, 1000, 2010], steps: seq(3) });
  assert.deepEqual(posOf(next), [0, 8, 16]); assert.equal(next.bars, 2);
});

// ---------- correcciones de la auditoría: cambiar de tono ----------
const G6 = [40, 45, 50, 55, 59, 64]; // guitarra estándar: E A D G B E
const press = (r, n, sm) => { const f = R.followSong(r, n, sm), o = { ...r, ...(f.out || {}) }; delete o.moved; delete o.lost; delete o.bent; delete o.home; if (f.lag) o.lag = f.lag; else delete o.lag; if (!o.back) delete o.back; if (!o.harm) delete o.harm; return o; };
const hand = (r, n, sm) => { const f = R.moveRiff(r, n, sm); if (!f) return null; const o = { ...r, ...f }; delete o.moved; delete o.lost; delete o.bent; delete o.home; if (!o.back) delete o.back; if (!o.harm) delete o.harm; return o; };
const fr = (r) => r.notes.map((q) => q.s + ':' + q.f).join(' ');
const chordA = () => ({ steps: [{ 1: 0, 2: 2, 3: 2, 4: 2, 5: 0 }], notes: [{ p: 0, s: 1, f: 0 }, { p: 0, s: 2, f: 2 }, { p: 0, s: 3, f: 2 }, { p: 0, s: 4, f: 2 }, { p: 0, s: 5, f: 0 }] });
t('seguir a la canción: si no cabe abajo sube una octava, y al regresar vuelve a su lugar', () => {
  const f = R.followSong(line(), -1, BASS);
  assert.deepEqual(f.out.notes, [{ p: 0, s: 0, f: 11 }, { p: 4, s: 0, f: 14 }]); assert.equal(f.lag, -12); assert.equal(f.oct, true);
  const back = press(press(line(), -1, BASS), 1, BASS);
  assert.deepEqual(back.notes, line().notes); assert.equal('lag' in back, false);
  assert.equal(R.followSong(line(), 1, BASS).oct, false);
});
t('seguir a la canción: 12 veces abajo y 12 arriba deja el riff donde estaba y sin deuda', () => {
  const start = { steps: [{ 0: 0 }, { 0: 0 }, { 0: 3 }, { 0: 5 }], notes: [{ p: 0, s: 0, f: 0 }, { p: 4, s: 0, f: 0 }, { p: 8, s: 0, f: 3 }, { p: 12, s: 0, f: 5 }] };
  let r = start; const pcs = (x) => x.notes.map((q) => (BASS[q.s] + q.f) % 12);
  for (let i = 1; i <= 12; i++) { r = press(r, -1, BASS); assert.deepEqual(pcs(r), pcs(start).map((x) => (((x - i) % 12) + 12) % 12)); } // siempre en el tono
  for (let i = 0; i < 12; i++) r = press(r, 1, BASS);
  assert.deepEqual(r.notes, start.notes); assert.deepEqual(r.steps, start.steps); assert.equal('lag' in r, false);
});
t('mover a mano: la octava que debe la sigue debiendo; uno fuera de tono paga como antes', () => {
  assert.equal(R.lagAfter(-12, 3), -12); assert.equal(R.lagAfter(12, -1), 12);
  assert.equal(R.lagAfter(-2, -1), -1); assert.equal(R.lagAfter(-13, -1), 0); assert.equal(R.lagAfter(-13, 1), -14);
});
t('mover a mano: el riff que está en otra octava regresa a la suya en cuanto el movimiento lo deja caber', () => {
  const up = press(line(), -1, BASS); // no cabía abajo: está 11 trastes arriba y debe una octava
  const a = R.handMove(up, 1, BASS);  // medio tono arriba a mano: su lugar ya es donde empezó
  assert.deepEqual(a.out.notes, line().notes); assert.equal(a.lag, 0); assert.equal(a.paid, true);
  const b = R.handMove(up, -1, BASS); // medio tono abajo: su lugar sigue sin existir, se mueve donde está
  assert.deepEqual(b.out.notes, [{ p: 0, s: 0, f: 10 }, { p: 4, s: 0, f: 13 }]); assert.equal(b.lag, -12); assert.equal(b.paid, false);
  const c = R.handMove(line(), 2, BASS);
  assert.deepEqual(c.out.notes, [{ p: 0, s: 0, f: 2 }, { p: 4, s: 0, f: 5 }]); assert.equal(c.lag, 0); assert.equal(c.paid, false);
  assert.equal(R.handMove(line(), -1, BASS), null); assert.equal(R.handMove(line(), 'x', BASS), null);
});
t('regresar: el riff vuelve a su figura en cuanto cabe, aunque haya dado la vuelta por otra octava', () => {
  let r = chordA(); // La abierto: 12 abajo y 12 arriba
  for (let i = 0; i < 12; i++) r = press(r, -1, G6);
  for (let i = 0; i < 12; i++) r = press(r, 1, G6);
  assert.deepEqual(r.notes, chordA().notes); assert.equal('back' in r, false); assert.equal('lag' in r, false);
  // una tablatura guardada que ya no es este riff no se usa
  const odd = { ...hand(chordA(), -1, G6), notes: [{ p: 0, s: 0, f: 9 }], steps: [{ 0: 9 }] };
  assert.deepEqual(hand(odd, 1, G6).notes, [{ p: 0, s: 0, f: 10 }]);
});
t('regresar: una posición que se fue a otra octava o pasó a estar escrita a mano vuelve como estaba', () => {
  const main = { steps: [{ 1: 5 }, { 1: 8 }], notes: [{ p: 0, s: 1, f: 5 }, { p: 4, s: 1, f: 8 }] };
  const a = { ...main, alts: [{ steps: [{ 0: 0 }, { 0: 3 }] }, { df: -5, ds: 1 }] }; // la segunda posición tiene una nota en el traste 0
  const dn = hand(a, -1, BASS);
  assert.deepEqual(dn.alts, [{ steps: [{ 0: 11 }, { 0: 14 }] }, { steps: [{ 1: 4 }, { 1: 7 }] }]); assert.equal(dn.back.n, -1); // la segunda ya no cabe en su cuerda: mismas notas en la de al lado
  assert.deepEqual(hand(dn, 1, BASS).alts, a.alts);
});
t('regresar: un riff que cambió de cuerdas vuelve a su tablatura con el movimiento contrario', () => {
  const dn = hand(chordA(), -1, G6);
  assert.equal(fr(dn), '0:4 1:6 2:6 3:5 4:4'); assert.equal(dn.back.n, -1); assert.deepEqual(dn.back.notes, chordA().notes);
  const up = hand(dn, 1, G6);
  assert.deepEqual(up.notes, chordA().notes); assert.deepEqual(up.steps, chordA().steps); assert.equal('back' in up, false);
});
t('regresar: también después de varios pasos, y de paso en paso', () => {
  const two = hand(hand(chordA(), -1, G6), -1, G6);
  assert.equal(fr(two), '0:3 1:5 2:5 3:4 4:3'); assert.equal(two.back.n, -2);
  assert.deepEqual(hand(two, 2, G6).notes, chordA().notes);
  const one = hand(two, 1, G6); assert.equal(one.back.n, -1);
  const zero = hand(one, 1, G6); assert.deepEqual(zero.notes, chordA().notes); assert.equal('back' in zero, false);
  // la canción hace lo mismo: baja 2 y sube 2
  let r = chordA(); for (const n of [-1, -1, 1, 1]) r = press(r, n, G6);
  assert.deepEqual(r.notes, chordA().notes); assert.equal('back' in r, false); assert.equal('lag' in r, false);
});
t('regresar: sin cambio de cuerdas no se guarda nada', () => {
  const r = { steps: [{ 0: 3 }, { 0: 5 }], notes: [{ p: 0, s: 0, f: 3 }, { p: 4, s: 0, f: 5 }] };
  assert.equal('back' in hand(r, 2, G6), false);
  assert.equal(R.moveRiff(r, 1.5, G6), null); assert.equal(R.moveRiff(r, 1, null), null);
});
t('limpieza: la tablatura guardada para regresar queda con la forma esperada, o no queda', () => {
  const b = cl({ back: { n: -1, steps: [{ 1: 0, 9: 3, x: 1 }, 'x'], notes: [{ p: 0, s: 1, f: 0 }, { p: 0, s: 9, f: 1 }, { p: 999, s: 0, f: 1 }, null], alts: [{ df: 2, ds: 0 }, 5], extra: 1 } }).back;
  assert.deepEqual(b, { n: -1, steps: [{ 1: 0 }, {}], notes: [{ p: 0, s: 1, f: 0 }], alts: [{ df: 2, ds: 0 }] });
  for (const v of [null, 5, 'x', { n: 0, steps: [], notes: [] }, { n: 1.5, steps: [], notes: [] }, { n: 99, steps: [], notes: [] }, { steps: [], notes: [] }]) assert.equal('back' in cl({ back: v }), false);
  assert.equal('back' in R.cleanRiff({ inst: 'Batería', name: 'R', tuning: R.KIT, bars: 1, div: 8, steps: [], notes: [], back: { n: 1, steps: [], notes: [] } }), false);
});
t('transponer: una pisada que ya no está en el resultado no bloquea al riff', () => {
  const r = { steps: [{ 0: 0 }, { 0: 3 }], notes: [{ p: 0, s: 0, f: 3 }, { p: 4, s: 0, f: 5 }] }; // la pisada {0:0} quedó de antes
  const o = R.transposeRiff(r, -1, BASS);
  assert.deepEqual(o.notes, [{ p: 0, s: 0, f: 2 }, { p: 4, s: 0, f: 4 }]);
  assert.deepEqual(o.steps, [{ 0: 11 }, { 0: 2 }]); // la que sobraba no cabe abajo: va una octava arriba
  assert.equal(R.transposeRiff({ steps: [{ 0: 0 }], notes: [] }, -1, BASS), null); // sin resultado, las pisadas son el riff
});
t('transponer: una posición escrita a mano que no cabe va una octava aparte, o se quita y se cuenta; no bloquea', () => {
  const main = { steps: [{ 1: 5 }, { 1: 8 }], notes: [{ p: 0, s: 1, f: 5 }, { p: 4, s: 1, f: 8 }] };
  const a = R.transposeRiff({ ...main, alts: [{ steps: [{ 0: 0 }, { 0: 3 }] }] }, -1, BASS);
  assert.deepEqual(a.notes, [{ p: 0, s: 1, f: 4 }, { p: 4, s: 1, f: 7 }]); assert.deepEqual(a.alts, [{ steps: [{ 0: 11 }, { 0: 14 }] }]); assert.equal(a.lost || 0, 0);
  const b = R.moveRiff({ ...main, alts: [{ steps: [{ 0: 0 }, { 3: 24 }] }] }, -1, BASS);
  assert.deepEqual(b.alts, []); assert.equal(b.lost, 1);
  assert.deepEqual(b.back.alts, [{ steps: [{ 0: 0 }, { 3: 24 }] }]); // con el movimiento contrario regresa
  assert.deepEqual(hand({ ...main, alts: [{ steps: [{ 0: 0 }, { 3: 24 }] }], ...b }, 1, BASS).alts, [{ steps: [{ 0: 0 }, { 3: 24 }] }]);
});
t('transponer: una posición movida sigue sonando las mismas notas que el riff cuando el riff cambia de cuerdas', () => {
  const r = { steps: [{ 4: 1 }, { 4: 3 }], notes: [{ p: 0, s: 4, f: 1 }, { p: 4, s: 4, f: 3 }], alts: [{ df: 4, ds: -1 }] }; // la posición 2 es el unísono en la cuerda de Sol
  const pit = (cells) => R.cellsToNotes(cells).map((q) => G6[q.s] + q.f);
  assert.deepEqual(pit(R.altCells(R.notesToCells(r.notes), r.alts[0], 6).cells), [60, 62]);
  const o = R.transposeRiff(r, -2, G6);
  assert.deepEqual(o.notes.map((q) => G6[q.s] + q.f), [58, 60]); assert.equal(o.moved, true);
  assert.deepEqual(pit(R.altCells(R.notesToCells(o.notes), o.alts[0], 6).cells), [58, 60]); // antes quedaba en 57 y 59
  const same = R.transposeRiff(r, 2, G6);
  assert.deepEqual(same.alts, [{ df: 4, ds: -1 }]); // si el riff no cambia de cuerdas, la posición sigue igual
});
t('avisos al mover: cuerdas al aire que se pierden y acordes que quedan muy abiertos', () => {
  const up = R.transposeRiff(chordA(), 1, G6);
  assert.deepEqual(R.moveWarn(chordA().notes, up.notes), { open: true, wide: false });
  const pedal = [{ p: 0, s: 0, f: 0 }, { p: 0, s: 1, f: 7 }], pedalUp = [{ p: 0, s: 0, f: 1 }, { p: 0, s: 1, f: 8 }];
  assert.deepEqual(R.moveWarn(pedal, pedalUp), { open: true, wide: true });
  const p5 = [{ p: 0, s: 0, f: 3 }, { p: 0, s: 1, f: 5 }];
  assert.deepEqual(R.moveWarn(p5, p5.map((q) => ({ ...q, f: q.f + 2 }))), { open: false, wide: false });
  assert.deepEqual(R.moveWarn(pedalUp, pedalUp), { open: false, wide: false }); // ya estaba abierto: no es novedad
  assert.deepEqual(R.moveWarn(null, null), { open: false, wide: false });
});

console.log(n + ' pruebas de riffs pasaron');
