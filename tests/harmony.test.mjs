// Pruebas de la armonía: grados, notas de los acordes, escalas, qué puede seguir y bajos (no necesitan navegador).
// Correr: cd tests && npm run test:harmony
import assert from 'node:assert/strict';
import * as T from '../js/theory.js';
import { chordTones } from '../js/instruments.js';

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

console.log(n + ' pruebas de armonía pasaron');
