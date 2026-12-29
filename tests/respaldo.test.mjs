// Pruebas de herramientas/respaldo.js: el respaldo se convierte en una copia para el modo de prueba sin tocar el original.
import assert from 'node:assert/strict';
const M = await import(new URL('../herramientas/respaldo.js', import.meta.url).href);
let n = 0; const t = (name, f) => { f(); n++; };
const b = { app: 'charts-null', uid: 'U1', docs: {
  'bands/B1': { name: 'Null', memberIds: ['U1', 'U2'], members: { U1: { name: 'A', role: 'admin', instrument: 'Bajo' } } },
  'bands/B1/songs/S1': { title: 'X' }, 'bands/B1/songs/S1/sections/a': {}, 'bands/B1/songs/S1/parts/p': {}, 'bands/B1/songs/S1/riffs/r': {} } };
t('fechas de Firestore a número', () => assert.deepEqual(M.plain({ a: { toMillis: () => 7 }, b: [{ toMillis: () => 8 }], c: 'x' }), { a: 7, b: [8], c: 'x' }));
t('resumen cuenta cada tipo', () => assert.deepEqual(M.summary(b), { bands: 1, songs: 1, sections: 1, parts: 1, riffs: 1 }));
t('la copia agrega al usuario de prueba como admin con tu instrumento', () => {
  const l = M.toLocal(b);
  assert.deepEqual(l['bands/B1'].memberIds, ['U1', 'U2', 'local']);
  assert.deepEqual(l['bands/B1'].members.local, { name: 'Tú (modo de prueba)', role: 'admin', instrument: 'Bajo' });
  assert.equal(l['bands/B1'].members.U1.name, 'A');
});
t('el respaldo original no cambia', () => { M.toLocal(b); assert.deepEqual(b.docs['bands/B1'].memberIds, ['U1', 'U2']); assert.equal(b.docs['bands/B1'].members.local, undefined); });
t('cargar dos veces no repite al usuario de prueba', () => assert.deepEqual(M.toLocal({ ...b, docs: M.toLocal(b) })['bands/B1'].memberIds, ['U1', 'U2', 'local']));
console.log(`${n} pruebas de respaldo pasaron`);
