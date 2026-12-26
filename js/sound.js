// Ayuda auditiva: sonido de cuerda (guitarra y bajo) y de piano hecho en el navegador, sin archivos de audio.
import { pcOf } from './theory.js';

let ctx = null, out = null;
const cache = new Map();
function audio() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return null;
    try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {} // iPhone: que suene aunque esté en silencio
    ctx = new C(); out = ctx.createGain(); out.gain.value = 0.6;
    const comp = ctx.createDynamicsCompressor(); out.connect(comp); comp.connect(ctx.destination);
  }
  // El navegador puede detener el audio (en el iPhone queda en "interrupted", no en "suspended"): se reactiva en cada uso.
  if (ctx.state !== 'running') { try { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); } catch (e) {} }
  return ctx;
}
// El mismo motor de audio para todo lo que suena (notas, clic y nota guía): con uno aparte para el clic, si el navegador
// lo detenía a media grabación el clic ya no regresaba, porque solo el de las notas se reactiva en cada nota.
export const audioCtx = () => audio();
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
function norm(d) { let p = 0; for (let i = 0; i < d.length; i++) p = Math.max(p, Math.abs(d[i])); if (p) for (let i = 0; i < d.length; i++) d[i] *= 0.8 / p; }
// Cuerda pulsada (Karplus-Strong).
function pluck(sr, m, dur, bright, damp) {
  const n = Math.floor(sr * dur), d = new Float32Array(n);
  const N = Math.max(2, Math.round(sr / hz(m) - 0.5)), buf = new Float32Array(N);
  let p = 0; for (let i = 0; i < N; i++) { p += bright * (Math.random() * 2 - 1 - p); buf[i] = p; }
  for (let i = 0, k = 0; i < n; i++) { const j = k + 1 === N ? 0 : k + 1, v = buf[k]; d[i] = v; buf[k] = damp * 0.5 * (v + buf[j]); k = j; }
  for (let i = 0; i < 64 && i < n; i++) d[i] *= i / 64;
  norm(d); return d;
}
// Piano sencillo: armónicos que se apagan más rápido entre más agudos.
function piano(sr, m, dur) {
  const n = Math.floor(sr * dur), d = new Float32Array(n), f = hz(m);
  const H = Math.max(3, Math.min(10, Math.floor(5000 / f))), k = (f / 262) ** 0.35;
  for (let h = 1; h <= H; h++) {
    const fh = f * h * Math.sqrt(1 + 0.0003 * h * h), a = 1 / h ** 1.4, dec = (0.9 + 0.55 * h) * k, w = 2 * Math.PI * fh / sr;
    for (let i = 0; i < n; i++) d[i] += a * Math.exp(-dec * i / sr) * Math.sin(w * i);
  }
  const at = Math.floor(sr * 0.004); for (let i = 0; i < at && i < n; i++) d[i] *= i / at;
  norm(d); return d;
}
// Bajo eléctrico: una cuerda pulsada con el dedo y oída por la pastilla. Cada armónico se apaga más rápido entre más agudo,
// así que el brillo solo está en el ataque y lo que queda sonando es la nota redonda. Con la cuerda pulsada de la guitarra
// (Karplus-Strong) las notas graves casi no se apagaban y conservaban todos sus agudos: sonaba a piano grave.
// 0.2 y 0.14: a qué parte de la cuerda, desde el puente, se pulsa y está la pastilla (quitan los armónicos que ahí no vibran).
// h ** 0.6 y 5e-6: cuánto traen y cuánto duran los armónicos de 250 a 600 Hz, que es lo único de las cuerdas graves que
// alcanza a dar una bocina chica; con menos, el Mi y el La casi no se oían ahí (tests/sound.test.mjs lo mide).
function bass(sr, m, dur) {
  const n = Math.floor(sr * dur), d = new Float32Array(n), f = hz(m);
  for (let h = 1; h * f < 4000; h++) {
    const F = h * f, a = Math.sin(Math.PI * h * 0.2) * Math.sin(Math.PI * h * 0.14) / h ** 0.6; if (Math.abs(a) < 1e-4) continue;
    const dec = 1.5 + 5e-6 * F * F, len = Math.min(n, Math.ceil(sr * 7 / dec)), k = Math.exp(-dec / sr), w = 2 * Math.PI * F / sr, cw = Math.cos(w), sw = Math.sin(w);
    let e = a, y = 0, x = 1; // y, x: seno y coseno de la fase, girados en cada muestra
    for (let i = 0; i < len; i++) { d[i] += e * y; e *= k; const y2 = y * cw + x * sw; x = x * cw - y * sw; y = y2; }
  }
  const at = Math.floor(sr * 0.003); for (let i = 0; i < at && i < n; i++) d[i] *= i / at;
  norm(d); return d;
}
// Las muestras de una nota, sin tocar el audio del navegador (es lo que se prueba en Node).
export function noteData(kind, m, sr) {
  return kind === 'piano' ? piano(sr, m, 2.6) : kind === 'bajo' ? bass(sr, m, 2.8) : pluck(sr, m, 2.6, 0.75, 0.996);
}
function buffer(kind, m) {
  const id = kind + m; if (cache.has(id)) return cache.get(id);
  const c = audio(); if (!c) return null;
  const d = noteData(kind, m, c.sampleRate), b = c.createBuffer(1, d.length, c.sampleRate);
  b.getChannelData(0).set(d);
  cache.set(id, b); return b;
}

// Toca notas MIDI; strum es la separación en segundos entre una y otra. Con cut las notas forman una línea: las que entran
// apagan a las anteriores de esa línea (un riff de bajo: sin eso cada nota seguía sonando encima de las siguientes).
let line = [];
export function play(kind, midis, strum = 0, cut = false) {
  const c = audio(); if (!c || !midis.length) return false;
  const t0 = c.currentTime + 0.03, vol = 1 / Math.sqrt(Math.max(1, midis.length)) * (kind === 'bajo' ? 1 : 0.9);
  if (cut) {
    for (const v of line) { v.g.gain.cancelScheduledValues(t0); v.g.gain.setTargetAtTime(0, t0, 0.012); try { v.s.stop(t0 + 0.12); } catch (e) {} }
    line = [];
  }
  midis.forEach((m, i) => {
    const b = buffer(kind, m); if (!b) return;
    const s = c.createBufferSource(), g = c.createGain(), t = t0 + i * strum;
    s.buffer = b; g.gain.setValueAtTime(vol, t); g.gain.setTargetAtTime(0, t + b.duration - 0.4, 0.12);
    s.connect(g); g.connect(out); s.start(t); s.stop(t + b.duration);
    if (cut) line.push({ s, g });
  });
  return true;
}

// ---------- batería ----------
// Cada pieza es un sonido que se hace una vez y se guarda: un tono que cae para bombo y toms, ruido sin graves para platillos
// y tarola. HO es el hi-hat abierto. No busca sonar a batería de verdad: es para oír el ritmo que se escribió.
const DLEN = { BD: 0.4, SN: 0.26, HH: 0.07, HO: 0.45, HP: 0.05, T1: 0.32, T2: 0.36, FT: 0.46, RD: 0.9, CR: 1.5 };
const DVOL = { BD: 1, SN: 0.9, HH: 0.45, HO: 0.45, HP: 0.4, T1: 0.9, T2: 0.9, FT: 0.95, RD: 0.5, CR: 0.6 };
function drumBuf(c, id) {
  const sr = c.sampleRate, n = Math.floor(sr * DLEN[id]), b = c.createBuffer(1, n, sr), d = b.getChannelData(0);
  // tono que cae de f0 a f1; ruido al que se le quitan los graves (hp de 0 a 1: entre más, más agudo)
  const tone = (f0, f1, fall, dec, amp) => { let ph = 0; for (let i = 0; i < n; i++) { const t = i / sr; ph += 2 * Math.PI * (f1 + (f0 - f1) * Math.exp(-fall * t)) / sr; d[i] += amp * Math.exp(-dec * t) * Math.sin(ph); } };
  const noise = (dec, amp, hp) => { let lp = 0; for (let i = 0; i < n; i++) { const x = Math.random() * 2 - 1; lp += hp * (x - lp); d[i] += amp * Math.exp(-dec * i / sr) * (x - lp); } };
  const metal = (dec, amp) => [3100, 4370, 5810, 7230].forEach((f) => tone(f, f, 0, dec, amp));
  if (id === 'BD') { tone(150, 46, 30, 9, 1); noise(140, 0.3, 0.1); }
  else if (id === 'SN') { tone(215, 175, 20, 24, 0.5); noise(19, 0.9, 0.3); }
  else if (id === 'HH') noise(75, 1, 0.75);
  else if (id === 'HO') noise(8, 1, 0.75);
  else if (id === 'HP') noise(120, 1, 0.6);
  else if (id === 'T1') { tone(235, 170, 14, 10, 1); noise(70, 0.2, 0.1); }
  else if (id === 'T2') { tone(180, 128, 14, 9, 1); noise(70, 0.2, 0.1); }
  else if (id === 'FT') { tone(128, 86, 12, 7, 1); noise(70, 0.2, 0.1); }
  else if (id === 'RD') { metal(5, 0.2); noise(6, 0.35, 0.8); noise(70, 0.5, 0.7); }
  else { metal(3, 0.12); noise(3.2, 1, 0.55); }
  for (let i = 0; i < 240 && i < n; i++) d[n - 1 - i] *= i / 240;
  norm(d); return b;
}
// Toca golpes de batería juntos: [[pieza, tipo]], con tipo 1 normal, 2 acento, 3 fantasma, 4 abierto (hi-hat).
// Cerrar el hi-hat (con la baqueta o con el pie) corta el abierto que siga sonando.
let openHat = null;
// at: el momento en el reloj del audio (para programar por adelantado); sin él, suena ya.
export function playDrum(hits, at) {
  const c = audio(); if (!c || !Array.isArray(hits)) return false;
  const t = at > 0 ? Math.max(at, c.currentTime) : c.currentTime + 0.03; let any = false;
  hits.forEach(([code, v]) => {
    const id = code === 'HH' && v === 4 ? 'HO' : code; if (!Object.hasOwn(DLEN, id)) return;
    let b = cache.get('dr' + id); if (!b) { b = drumBuf(c, id); cache.set('dr' + id, b); }
    if ((id === 'HH' || id === 'HP') && openHat) { try { openHat.gain.setTargetAtTime(0, t, 0.012); } catch (e) {} openHat = null; }
    const s = c.createBufferSource(), g = c.createGain();
    s.buffer = b; g.gain.setValueAtTime((v === 2 ? 1 : v === 3 ? 0.22 : 0.66) * DVOL[id], t);
    s.connect(g); g.connect(out); s.start(t); any = true;
    if (id === 'HO') openHat = g;
  });
  return any;
}

// Altura (MIDI) de cada cuerda al aire para una afinación, de grave a aguda.
export function stringMidis(kind, tuning) {
  const ref = kind === 'bajo' ? 28 : 40, pcs = tuning.map(pcOf);
  let m = pcs[0] + 12 * Math.round((ref - pcs[0]) / 12);
  return pcs.map((pc, i) => (i === 0 ? m : (m += ((pc - pcs[i - 1] + 12) % 12) || 12)));
}
export const keyMidi = (k) => 48 + k; // el teclado empieza en C3

// Posición de acorde para guitarra: busca una digitación cerca del inicio del brazo.
export function guitarVoicing(tuning, ct) {
  const sm = stringMidis('guitarra', tuning), pcs = new Set(ct.pcs), bass = ct.bass ?? ct.root;
  for (let w = 0; w <= 10; w++) {
    const opts = w ? [0, w, w + 1, w + 2, w + 3] : [0, 1, 2, 3];
    const lo = sm.findIndex((m) => opts.some((f) => (m + f) % 12 === bass)); if (lo < 0 || lo > sm.length - 3) continue;
    const v = sm.map((m, s) => { if (s < lo) return null; for (const f of opts) if (s === lo ? (m + f) % 12 === bass : pcs.has((m + f) % 12)) return f; return null; });
    const got = new Set(v.map((f, s) => (f == null ? null : (sm[s] + f) % 12)).filter((x) => x != null));
    if ([...pcs].every((p) => got.has(p)) && v.filter((f) => f != null).length >= 3) return v;
  }
  return null;
}

// Notas para oír un acorde en cada instrumento.
export function chordMidis(kind, ct, tuning) {
  if (!ct) return [];
  const bass = ct.bass ?? ct.root, ivs = [...ct.ivs].sort((a, b) => a - b);
  if (kind === 'guitarra' && tuning) {
    const v = guitarVoicing(tuning, ct), sm = stringMidis('guitarra', tuning);
    if (v) return v.map((f, s) => (f == null ? null : sm[s] + f)).filter((m) => m != null);
  }
  if (kind === 'bajo') {
    const r = 28 + ((bass - 4 + 12) % 12), rm = r + ((ct.root - bass + 12) % 12);
    return [...new Set([r, rm, ...ivs.filter((x) => x).slice(0, 2).map((x) => rm + x), r + 12])].sort((a, b) => a - b);
  }
  const lo = kind === 'guitarra' ? 40 + ((bass - 4 + 12) % 12) : 48 + bass, top = kind === 'guitarra' ? 52 + ((ct.root - 4 + 12) % 12) : 60 + ct.root;
  return [lo, ...ivs.map((x) => top + x)];
}
