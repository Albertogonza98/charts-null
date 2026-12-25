// Pruebas de la armonía: grados, notas de los acordes, escalas, qué puede seguir y bajos (no necesitan navegador).
// Correr: cd tests && npm run test:harmony
import assert from 'node:assert/strict';
import * as T from '../js/theory.js';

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

console.log(n + ' pruebas de armonía pasaron');
