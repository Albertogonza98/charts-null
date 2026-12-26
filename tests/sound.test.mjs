// Pruebas del sonido (no necesitan navegador): las muestras de una nota y cuándo se apaga una nota al tocar la siguiente.
// Correr: cd tests && npm run test:sound
import assert from 'node:assert/strict';

// Audio de mentira: solo anota qué se le pidió y para cuándo. js/sound.js lo crea hasta la primera nota.
class Param {
  constructor() { this.ev = []; }
  setValueAtTime(v, t) { this.ev.push({ k: 'set', v, t }); }
  setTargetAtTime(v, t, c) { this.ev.push({ k: 'target', v, t, c }); }
  cancelScheduledValues(t) { this.ev = this.ev.filter((e) => e.t < t); }
}
class Ctx {
  constructor() { this.currentTime = 0; this.sampleRate = 48000; this.state = 'running'; this.destination = {}; this.voices = []; Ctx.last = this; }
  createGain() { return { gain: new Param(), connect() {} }; }
  createDynamicsCompressor() { return { connect() {} }; }
  createBuffer(ch, n, sr) { const d = new Float32Array(n); return { duration: n / sr, getChannelData: () => d }; }
  createBufferSource() { const s = { connect(g) { s.g = g; }, start(t) { s.t0 = t; }, stop(t) { s.t1 = t; } }; this.voices.push(s); return s; }
}
globalThis.window = { AudioContext: Ctx };
const S = await import('../js/sound.js');

let n = 0;
function t(name, fn) { fn(); n++; console.log('ok  ' + name); }

const SR = 48000, hz = (m) => 440 * 2 ** ((m - 69) / 12), db = (x) => 10 * Math.log10(x + 1e-15);
// Potencia media entre dos tiempos.
function power(d, a, b) { let s = 0; const i0 = Math.floor(a * SR), i1 = Math.floor(b * SR); for (let i = i0; i < i1; i++) s += d[i] * d[i]; return s / (i1 - i0); }
// Ventana de 8192 muestras (0.17 s) que empieza en `at`.
function win(d, at) { const N = 8192, i0 = Math.floor(at * SR), w = new Float64Array(N); for (let i = 0; i < N; i++) w[i] = d[i0 + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / (N - 1))); return w; }
// Qué parte de la energía de esa ventana está arriba de cada frecuencia, en dB (0 = toda). Mira hasta 6 kHz.
function above(d, at, limits) {
  const w = win(d, at), N = w.length, out = limits.map(() => 0); let tot = 0;
  for (let k = 1; k < 1024; k++) {
    let re = 0, im = 0; const a = 2 * Math.PI * k / N;
    for (let i = 0; i < N; i++) { re += w[i] * Math.cos(a * i); im -= w[i] * Math.sin(a * i); }
    const e = re * re + im * im, f = k * SR / N; tot += e; limits.forEach((lim, j) => { if (f >= lim) out[j] += e; });
  }
  return out.map((e) => db(e / tot));
}
// Energía de la ventana en una frecuencia exacta.
function at(d, time, f) { const w = win(d, time), a = 2 * Math.PI * f / SR; let re = 0, im = 0; for (let i = 0; i < w.length; i++) { re += w[i] * Math.cos(a * i); im -= w[i] * Math.sin(a * i); } return re * re + im * im; }

// Las cuatro cuerdas del bajo al aire y un Sol en el traste 12.
const BASS = [['Mi al aire', 28], ['La al aire', 33], ['Re al aire', 38], ['Sol al aire', 43], ['Sol del traste 12', 55]];
const bass = new Map(BASS.map(([, m]) => [m, S.noteData('bajo', m, SR)]));

// ---------- la nota de bajo ----------
t('bajo: la nota dura 2.8 s, llega a 0.8 de volumen y sale igual cada vez', () => {
  for (const [, m] of BASS) {
    const d = bass.get(m); let peak = 0; for (const v of d) peak = Math.max(peak, Math.abs(v));
    assert.equal(d.length, Math.floor(SR * 2.8));
    assert.ok(Math.abs(peak - 0.8) < 1e-3, 'volumen ' + peak);
    assert.deepEqual(Array.from(S.noteData('bajo', m, SR).slice(0, 2000)), Array.from(d.slice(0, 2000)));
  }
});
t('bajo: la nota se apaga sola (al segundo ya bajó 12 dB o más)', () => {
  for (const [nm, m] of BASS) {
    const d = bass.get(m), drop = db(power(d, 1, 1.1)) - db(power(d, 0.02, 0.12));
    assert.ok(drop <= -12, nm + ': al segundo bajó ' + drop.toFixed(1) + ' dB');
  }
});
t('bajo: no se queda sonando al final (a los 2.3 s ya bajó 30 dB o más)', () => {
  for (const [nm, m] of BASS) {
    const d = bass.get(m), drop = db(power(d, 2.3, 2.4)) - db(power(d, 0.02, 0.12));
    assert.ok(drop <= -30, nm + ': a los 2.3 s bajó ' + drop.toFixed(1) + ' dB');
  }
});
t('bajo: el brillo solo está en el ataque (a medio segundo poco arriba de 600 Hz y nada arriba de 1.2 kHz)', () => {
  for (const [nm, m] of BASS) {
    const [mid, high] = above(bass.get(m), 0.5, [600, 1200]);
    assert.ok(mid <= -15, nm + ': arriba de 600 Hz hay ' + mid.toFixed(1) + ' dB');
    assert.ok(high <= -40, nm + ': arriba de 1.2 kHz hay ' + high.toFixed(1) + ' dB');
  }
});
// Una bocina chica (la del teléfono) casi no da lo que está abajo de unos 250 Hz: de las cuerdas graves solo se oyen sus armónicos.
t('bajo: la nota sigue ahí en una bocina chica (a medio segundo queda algo arriba de 250 Hz)', () => {
  for (const [nm, m] of BASS) {
    const [mid] = above(bass.get(m), 0.5, [250]);
    assert.ok(mid >= -17, nm + ': arriba de 250 Hz hay ' + mid.toFixed(1) + ' dB');
  }
});
t('bajo: el ataque sí trae medios, para que la pulsada se oiga y la nota no sea un zumbido', () => {
  for (const [nm, m] of BASS) {
    const [mid] = above(bass.get(m), 0, [250]);
    assert.ok(mid >= -20, nm + ': arriba de 250 Hz hay ' + mid.toFixed(1) + ' dB');
  }
});
t('bajo: suena la nota que es (hay energía en su frecuencia y no entre sus armónicos)', () => {
  for (const [nm, m] of BASS) {
    const d = bass.get(m), f = hz(m), on = at(d, 0.3, f) + at(d, 0.3, 2 * f), off = at(d, 0.3, 1.5 * f);
    assert.ok(db(on / off) >= 20, nm + ': ' + db(on / off).toFixed(1) + ' dB');
  }
});

// ---------- una nota apaga a la anterior ----------
// Cuándo deja de sonar una voz: el primer apagado rápido que tiene programado, o undefined si suena hasta su final.
const cutAt = (v) => { const e = v.g.gain.ev.find((x) => x.k === 'target' && x.v === 0 && x.c <= 0.03); return e ? e.t : undefined; };
t('línea de bajo: cada nota nueva apaga a las anteriores, y las que entran juntas suenan juntas', () => {
  S.play('bajo', [28], 0, true);
  const c = Ctx.last, a = c.voices[0];
  assert.equal(cutAt(a), undefined, 'una nota sola suena hasta su final');
  c.currentTime = 0.3;
  S.play('bajo', [31, 38], 0.012, true); // dos notas a la vez: no se apagan entre ellas
  const [, b1, b2] = c.voices;
  assert.ok(Math.abs(cutAt(a) - b1.t0) < 0.001, 'la primera se apaga cuando entra la segunda: ' + cutAt(a) + ' y ' + b1.t0);
  assert.ok(a.t1 <= b1.t0 + 0.2, 'y su sonido se detiene poco después');
  assert.equal(cutAt(b1), undefined); assert.equal(cutAt(b2), undefined);
  c.currentTime = 0.6;
  S.play('bajo', [33], 0, true);
  const d = c.voices[3];
  assert.ok(Math.abs(cutAt(b1) - d.t0) < 0.001 && Math.abs(cutAt(b2) - d.t0) < 0.001, 'la tercera apaga a las dos');
  assert.equal(cutAt(d), undefined);
});
t('sin pedirlo, las notas no se apagan entre ellas (acordes de guitarra, piano, ayuda del diapasón)', () => {
  const c = Ctx.last, from = c.voices.length;
  S.play('guitarra', [40], 0); c.currentTime += 0.3; S.play('guitarra', [45], 0); c.currentTime += 0.3; S.play('bajo', [28], 0);
  for (const v of c.voices.slice(from)) assert.equal(cutAt(v), undefined);
  // y una nota suelta tampoco apaga a la línea que venía sonando
  const line = c.voices[3]; assert.equal(cutAt(line), undefined);
});

console.log(n + ' pruebas de sonido pasaron');
