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
function pluck(c, m, dur, bright, damp) {
  const sr = c.sampleRate, n = Math.floor(sr * dur), b = c.createBuffer(1, n, sr), d = b.getChannelData(0);
  const N = Math.max(2, Math.round(sr / hz(m) - 0.5)), buf = new Float32Array(N);
  let p = 0; for (let i = 0; i < N; i++) { p += bright * (Math.random() * 2 - 1 - p); buf[i] = p; }
  for (let i = 0, k = 0; i < n; i++) { const j = k + 1 === N ? 0 : k + 1, v = buf[k]; d[i] = v; buf[k] = damp * 0.5 * (v + buf[j]); k = j; }
  for (let i = 0; i < 64 && i < n; i++) d[i] *= i / 64;
  norm(d); return b;
}
// Piano sencillo: armónicos que se apagan más rápido entre más agudos.
function piano(c, m, dur) {
  const sr = c.sampleRate, n = Math.floor(sr * dur), b = c.createBuffer(1, n, sr), d = b.getChannelData(0), f = hz(m);
  const H = Math.max(3, Math.min(10, Math.floor(5000 / f))), k = (f / 262) ** 0.35;
  for (let h = 1; h <= H; h++) {
    const fh = f * h * Math.sqrt(1 + 0.0003 * h * h), a = 1 / h ** 1.4, dec = (0.9 + 0.55 * h) * k, w = 2 * Math.PI * fh / sr;
    for (let i = 0; i < n; i++) d[i] += a * Math.exp(-dec * i / sr) * Math.sin(w * i);
  }
  const at = Math.floor(sr * 0.004); for (let i = 0; i < at && i < n; i++) d[i] *= i / at;
  norm(d); return b;
}
function buffer(kind, m) {
  const id = kind + m; if (cache.has(id)) return cache.get(id);
  const c = audio(); if (!c) return null;
  const b = kind === 'piano' ? piano(c, m, 2.6) : kind === 'bajo' ? pluck(c, m, 2.8, 0.35, 0.998) : pluck(c, m, 2.6, 0.75, 0.996);
  cache.set(id, b); return b;
}

// Toca notas MIDI; strum es la separación en segundos entre una y otra.
export function play(kind, midis, strum = 0) {
  const c = audio(); if (!c || !midis.length) return false;
  const t0 = c.currentTime + 0.03, vol = 1 / Math.sqrt(Math.max(1, midis.length)) * (kind === 'bajo' ? 1 : 0.9);
  midis.forEach((m, i) => {
    const b = buffer(kind, m); if (!b) return;
    const s = c.createBufferSource(), g = c.createGain(), t = t0 + i * strum;
    s.buffer = b; g.gain.setValueAtTime(vol, t); g.gain.setTargetAtTime(0, t + b.duration - 0.4, 0.12);
    s.connect(g); g.connect(out); s.start(t); s.stop(t + b.duration);
  });
  return true;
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
