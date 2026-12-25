// Pruebas de las rutas con puntos y de la limpieza de secciones (no necesitan navegador ni Firebase).
// Correr: cd tests && npm run test:paths
import assert from 'node:assert/strict';
import { makeStore, pathKeys, getField, setField, nest, cleanSec } from '../js/store.js';

let n = 0;
const clean = () => { for (const k of ['barIds', '__del', 'x', 'polluted']) assert.equal({}[k], undefined, 'Object.prototype quedó contaminado con ' + k); };
function t(name, fn) { fn(); clean(); n++; console.log('ok  ' + name); }
async function ta(name, fn) { await fn(); clean(); n++; console.log('ok  ' + name); }

t('control: una ruta normal se escribe y se lee', () => {
  const o = {}; setField(o, 'chords.kq1abc', 'Am');
  assert.deepEqual(o, { chords: { kq1abc: 'Am' } }); assert.equal(getField(o, 'chords.kq1abc'), 'Am');
  assert.deepEqual(pathKeys('a.b'), ['a', 'b']);
});
t('setField no llega a Object.prototype con un id de compás a.__proto__.barIds.length', () => {
  const o = { chords: {} }; setField(o, 'chords.a.__proto__.barIds.length', '<img src=x onerror=alert(1)>');
  assert.equal({}.barIds, undefined);
});
t('setField no crea el centinela __del en todos los objetos', () => {
  setField({ chords: {} }, 'chords.__proto__.__del', 1); assert.equal([].__del, undefined);
});
t('setField y getField descartan constructor y prototype', () => {
  setField({}, 'a.constructor.prototype.polluted', 1); assert.equal({}.polluted, undefined);
  assert.equal(getField({}, '__proto__.toString'), undefined); assert.equal(pathKeys('a.__proto__.b'), null);
});
t('nest descarta las rutas peligrosas y conserva las demás', () => {
  assert.deepEqual(nest({ 'bars.__proto__.x': 1, 'bars.ok': 2, inst: 'Bajo' }, (v) => v), { bars: { ok: 2 }, inst: 'Bajo' });
});
t('cleanSec: barIds que no es una lista queda vacío', () => {
  assert.deepEqual(cleanSec({ id: 's', barIds: { length: '<img>' } }).barIds, []);
  assert.deepEqual(cleanSec({ id: 's', barIds: '<img>' }).barIds, []);
  assert.deepEqual(cleanSec({ id: 's' }).barIds, []);
});
t('cleanSec: solo pasan ids como los de newId y acordes de texto', () => {
  const s = cleanSec({ id: 's', name: 'Intro', barIds: ['ok1', 'a.__proto__.barIds.length', '__proto__', 'a"]', 7, 'ok1', 'ok2'],
    chords: { ok1: 'Am', ok2: { x: 1 }, 'a.__proto__.barIds.length': 'pwn', viejo: 'C' } });
  assert.deepEqual(s.barIds, ['ok1', 'ok2']); assert.deepEqual(s.chords, { ok1: 'Am' }); assert.equal(s.name, 'Intro');
});
await ta('modo de prueba: una ruta peligrosa no contamina y las secciones llegan limpias', async () => {
  const st = await makeStore(null);
  const b = await st.createBand('B', { uid: 'local', name: 'yo' }, 'Bajo');
  const s = await st.createSong(b, { title: 'T' }, [{ order: 1, name: 'Intro', barIds: ['ok1', 'a.__proto__.barIds.length'], chords: { ok1: 'Am' } }]);
  const secs = await new Promise((r) => st.watchSections(b, s, r));
  assert.deepEqual(secs[0].barIds, ['ok1']);
  await st.updateSection(b, s, secs[0].id, { 'chords.__proto__.__del': 1, 'chords.ok1': 'C' });
  assert.equal((await new Promise((r) => st.watchSections(b, s, r)))[0].chords.ok1, 'C');
});
await ta('modo de prueba: un campo id dentro del documento no suplanta al id real', async () => {
  const st = await makeStore(null);
  const b = await st.createBand('B', { uid: 'local', name: 'yo' }, 'Bajo');
  const s = await st.createSong(b, { title: 'T', id: 'falsa' }, [{ order: 1, name: 'Intro', barIds: ['ok1'], chords: { ok1: 'Am' }, id: 'falso' }]);
  const secs = await new Promise((r) => st.watchSections(b, s, r));
  assert.notEqual(secs[0].id, 'falso');
  await st.updateSection(b, s, secs[0].id, { name: 'Verso' });   // con el id real, el cambio llega al documento
  assert.equal((await new Promise((r) => st.watchSections(b, s, r)))[0].name, 'Verso');
  await st.updatePart(b, s, 'bajo_x', { inst: 'Bajo', sec: 'x', id: 'otro' });
  assert.equal((await new Promise((r) => st.watchParts(b, s, r)))[0].id, 'bajo_x');
  const songs = await new Promise((r) => st.watchSongs(b, r));
  assert.equal(songs[0].id, s);
});
await ta('modo de prueba: los riffs se guardan, llegan limpios y un riff borrado no vuelve', async () => {
  const st = await makeStore(null);
  const b = await st.createBand('B', { uid: 'local', name: 'yo' }, 'Guitarra');
  const s = await st.createSong(b, { title: 'T' }, []);
  const riffs = () => new Promise((r) => st.watchRiffs(b, s, r));
  const base = { inst: 'Guitarra', name: 'RIFF A', order: 1, tuning: ['E', 'A', 'D', 'G', 'B', 'E'], bars: 2, div: 8 };
  await st.createRiff(b, s, 'r1', { ...base, steps: [{ 0: 3 }], notes: [{ p: 0, s: 0, f: 3 }, { p: 1, s: 0, f: 99 }], id: 'otro', evil: '<b>' });
  let l = await riffs();
  assert.equal(l.length, 1); assert.equal(l[0].id, 'r1');                 // el id es el del documento, no un campo id que traiga adentro
  assert.deepEqual(l[0].notes, [{ p: 0, s: 0, f: 3 }]); assert.equal('evil' in l[0], false);
  await st.createRiff(b, s, 'r2', { inst: 5, name: 'x' });                // inservible: no se lista
  assert.equal((await riffs()).length, 1);
  await st.updateRiff(b, s, 'r1', { steps: [{ 1: 5 }], harm: { iv: '3u', root: 'E', scale: 'mix' } });
  l = await riffs(); assert.deepEqual(l[0].steps, [{ 1: 5 }]); assert.deepEqual(l[0].harm, { iv: '3u', root: 'E', scale: 'mix' });
  await st.updateRiff(b, s, 'r1', { harm: { __del: 1 } });
  assert.equal('harm' in (await riffs())[0], false);
  await st.deleteRiff(b, s, 'r1');
  await assert.rejects(st.updateRiff(b, s, 'r1', { name: 'vuelve' }));    // escribir tarde en un riff borrado falla y no lo recrea
  assert.equal((await riffs()).length, 0);
  await st.createRiff(b, s, 'r3', { ...base, steps: [], notes: [] });
  assert.equal((await riffs()).length, 1);
  await st.deleteSong(b, s);
  assert.equal((await riffs()).length, 0);
});
console.log(`\n${n} pruebas pasaron`);
