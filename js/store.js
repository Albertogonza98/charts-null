// Capa de datos de Charts Null.
// Con Firebase configurado usa Firestore + login de Google.
// Sin configurar, usa un modo de prueba que guarda solo en este navegador.

import { cleanRiff } from './riff.js';

const FB = 'https://www.gstatic.com/firebasejs/10.14.1/';
export const DEFAULT_INSTRUMENTS = ['Batería', 'Guitarra', 'Bajo', 'Voz', 'Teclados'];

// Los ids de compás llegan de Firestore, donde cualquier integrante puede guardar el texto que quiera,
// y la app arma rutas con puntos a partir de ellos ('chords.' + id). Un tramo como __proto__ haría que
// esas rutas escribieran en Object.prototype, así que una ruta con un tramo así no se usa (null).
export function pathKeys(path) {
  const ks = String(path).split('.');
  return ks.some((k) => k === '__proto__' || k === 'constructor' || k === 'prototype') ? null : ks;
}
export const getField = (o, f) => { const ks = pathKeys(f); return ks ? ks.reduce((a, k) => (a == null ? a : a[k]), o) : undefined; };
export function setField(o, f, v) {
  const ks = pathKeys(f); if (!ks) return;
  let t = o;
  ks.slice(0, -1).forEach((k) => { if (!t[k] || typeof t[k] !== 'object') t[k] = {}; t = t[k]; });
  t[ks[ks.length - 1]] = v;
}
// Deja una sección leída de la base con la forma que la app espera: barIds es una lista de ids como
// los de newId (letras y números) y chords solo trae texto de esos compases. Lo demás se descarta.
const BAR_ID = /^[A-Za-z0-9]+$/;
export function cleanSec(x) {
  const barIds = [...new Set(Array.isArray(x.barIds) ? x.barIds.filter((b) => typeof b === 'string' && BAR_ID.test(b)) : [])];
  const chords = {};
  if (x.chords && typeof x.chords === 'object') for (const b of barIds) if (Object.hasOwn(x.chords, b) && typeof x.chords[b] === 'string') chords[b] = x.chords[b];
  return { ...x, barIds, chords };
}

// Convierte {'bars.x': 1, inst: 'Bajo'} en {bars: {x: 1}, inst: 'Bajo'} para guardar con merge.
export function nest(patch, map) {
  const o = {};
  for (const [k, v] of Object.entries(patch)) {
    const ks = pathKeys(k); if (!ks) continue;
    let t = o;
    ks.slice(0, -1).forEach((x) => { if (!t[x] || typeof t[x] !== 'object') t[x] = {}; t = t[x]; });
    t[ks[ks.length - 1]] = map(v);
  }
  return o;
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export async function makeStore(cfg) {
  const ok = cfg && cfg.apiKey && !/^PEGA/.test(cfg.apiKey);
  return ok ? fireStore(cfg) : localStore();
}

// ---------------- Firebase ----------------
async function fireStore(cfg) {
  const [A, Au, F] = await Promise.all([
    import(FB + 'firebase-app.js'),
    import(FB + 'firebase-auth.js'),
    import(FB + 'firebase-firestore.js'),
  ]);
  const app = A.initializeApp(cfg);
  const auth = Au.getAuth(app);
  let db;
  try {
    db = F.initializeFirestore(app, { localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  } catch (e) {
    db = F.getFirestore(app);
  }
  const conv = (p) => {
    const o = {};
    for (const [k, v] of Object.entries(p)) {
      if (v && typeof v === 'object' && v.__union) o[k] = F.arrayUnion(...v.__union);
      else if (v && typeof v === 'object' && v.__del) o[k] = F.deleteField();
      else o[k] = v;
    }
    return o;
  };
  // El id es el del documento: va al final para que un campo id escrito dentro no lo suplante.
  const list = (s) => s.docs.map((d) => ({ ...d.data(), id: d.id }));
  const songRef = (b, s) => F.doc(db, 'bands', b, 'songs', s);
  const mapUser = (u) => u && { uid: u.uid, name: u.displayName || u.email || 'Sin nombre', email: u.email || '' };
  Au.getRedirectResult(auth).catch(() => {});

  return {
    mode: 'firebase',
    onUser: (cb) => Au.onAuthStateChanged(auth, (u) => cb(mapUser(u))),
    async signIn() {
      const prov = new Au.GoogleAuthProvider();
      try {
        await Au.signInWithPopup(auth, prov);
      } catch (e) {
        if (/popup-blocked|operation-not-supported|cancelled-popup/.test(e.code || '')) return Au.signInWithRedirect(auth, prov);
        throw e;
      }
    },
    signOut: () => Au.signOut(auth),
    watchBands: (uid, cb, err) =>
      F.onSnapshot(F.query(F.collection(db, 'bands'), F.where('memberIds', 'array-contains', uid)), (s) => cb(list(s)), err),
    async createBand(name, me, instrument) {
      const r = await F.addDoc(F.collection(db, 'bands'), {
        name,
        memberIds: [me.uid],
        members: { [me.uid]: { name: me.name, role: 'admin', instrument } },
        instruments: DEFAULT_INSTRUMENTS.slice(),
        createdAt: Date.now(),
      });
      return r.id;
    },
    updateBand: (id, patch) => F.updateDoc(F.doc(db, 'bands', id), conv(patch)),
    async createInvite(band, uid) {
      const code = newId() + newId();
      await F.setDoc(F.doc(db, 'invites', code), { bandId: band.id, bandName: band.name, createdBy: uid, createdAt: Date.now(), gen: +band.inviteGen || 0 });
      return code;
    },
    async readInvite(code) {
      const s = await F.getDoc(F.doc(db, 'invites', code));
      return s.exists() ? s.data() : null;
    },
    joinBand: (code, inv, me, instrument) =>
      F.updateDoc(F.doc(db, 'bands', inv.bandId), {
        memberIds: F.arrayUnion(me.uid),
        ['members.' + me.uid]: { name: me.name, role: 'member', instrument, via: code },
      }),
    watchSongs: (b, cb, err) => F.onSnapshot(F.collection(db, 'bands', b, 'songs'), (s) => cb(list(s)), err),
    async createSong(b, song, sections) {
      const ref = F.doc(F.collection(db, 'bands', b, 'songs'));
      const batch = F.writeBatch(db);
      batch.set(ref, song);
      sections.forEach((x) => batch.set(F.doc(F.collection(ref, 'sections')), x));
      await batch.commit();
      return ref.id;
    },
    updateSong: (b, s, patch) => F.updateDoc(songRef(b, s), conv(patch)),
    async deleteSong(b, s) {
      const batch = F.writeBatch(db);
      for (const sub of ['sections', 'presence', 'parts', 'riffs']) {
        const q = await F.getDocs(F.collection(songRef(b, s), sub));
        q.docs.forEach((d) => batch.delete(d.ref));
      }
      batch.delete(songRef(b, s));
      return batch.commit();
    },
    watchSections: (b, s, cb, err) =>
      F.onSnapshot(F.collection(songRef(b, s), 'sections'), (q) => cb(list(q).map(cleanSec), q.metadata.hasPendingWrites), err),
    async addSection(b, s, data) { const r = await F.addDoc(F.collection(songRef(b, s), 'sections'), data); return r.id; },
    updateSection: (b, s, id, patch) => F.updateDoc(F.doc(songRef(b, s), 'sections', id), conv(patch)),
    deleteSection: (b, s, id) => F.deleteDoc(F.doc(songRef(b, s), 'sections', id)),
    watchParts: (b, s, cb, err) => F.onSnapshot(F.collection(songRef(b, s), 'parts'), (q) => cb(list(q)), err || (() => {})),
    updatePart: (b, s, id, patch) => F.setDoc(F.doc(songRef(b, s), 'parts', id), nest(patch, (v) => (v && typeof v === 'object' && v.__del ? F.deleteField() : v)), { merge: true }),
    // Riffs: llegan limpios (cleanRiff) y con el id del documento. Los cambios reemplazan campos enteros y fallan si el riff ya no existe.
    watchRiffs: (b, s, cb, err) => F.onSnapshot(F.collection(songRef(b, s), 'riffs'), (q) => cb(q.docs.map((d) => cleanRiff({ ...d.data(), id: d.id })).filter(Boolean)), err || (() => {})),
    createRiff: (b, s, id, data) => F.setDoc(F.doc(songRef(b, s), 'riffs', id), data),
    updateRiff: (b, s, id, patch) => F.updateDoc(F.doc(songRef(b, s), 'riffs', id), conv(patch)),
    deleteRiff: (b, s, id) => F.deleteDoc(F.doc(songRef(b, s), 'riffs', id)),
    setPresence: (b, s, uid, data) => F.setDoc(F.doc(songRef(b, s), 'presence', uid), { ...data, at: Date.now() }),
    watchPresence: (b, s, cb) => F.onSnapshot(F.collection(songRef(b, s), 'presence'), (q) => cb(list(q)), () => {}),
  };
}

// ---------------- Modo de prueba local ----------------
function localStore() {
  const KEY = 'charts-null-local-v1';
  let docs = {};
  try { docs = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch (e) { docs = {}; }
  const watchers = new Set();
  const me = { uid: 'local', name: 'Tú (modo de prueba)', email: '' };
  let userCb = null, signed = false;
  try { signed = localStorage.getItem(KEY + '-in') === '1'; } catch (e) {}
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(docs)); } catch (e) {} };
  const kids = (col) => Object.keys(docs).filter((p) => p.startsWith(col + '/') && !p.slice(col.length + 1).includes('/'))
    .map((p) => ({ ...JSON.parse(JSON.stringify(docs[p])), id: p.slice(col.length + 1) })); // el id real al final: un campo id del documento no lo suplanta
  const fire = () => { persist(); setTimeout(() => watchers.forEach((w) => w()), 0); };
  const watch = (fn) => { watchers.add(fn); setTimeout(fn, 0); return () => watchers.delete(fn); };
  const setPath = (o, path, v) => {
    const ks = pathKeys(path); if (!ks) return;
    let t = o;
    ks.slice(0, -1).forEach((k) => { if (typeof t[k] !== 'object' || !t[k]) t[k] = {}; t = t[k]; });
    const last = ks[ks.length - 1];
    if (v && typeof v === 'object' && v.__del) delete t[last];
    else if (v && typeof v === 'object' && v.__union) { const a = Array.isArray(t[last]) ? t[last] : []; v.__union.forEach((x) => { if (!a.includes(x)) a.push(x); }); t[last] = a; }
    else t[last] = v;
  };
  const upd = (path, patch) => {
    if (!docs[path]) return Promise.reject(new Error('No existe'));
    for (const [k, v] of Object.entries(patch)) setPath(docs[path], k, v);
    fire();
    return Promise.resolve();
  };
  const add = (col, data) => { const id = newId(); docs[col + '/' + id] = JSON.parse(JSON.stringify(data)); fire(); return id; };
  const delTree = (p) => { Object.keys(docs).forEach((k) => { if (k === p || k.startsWith(p + '/')) delete docs[k]; }); fire(); };
  return {
    mode: 'local',
    onUser(cb) { userCb = cb; setTimeout(() => cb(signed ? me : null), 0); return () => {}; },
    async signIn() { signed = true; try { localStorage.setItem(KEY + '-in', '1'); } catch (e) {} userCb && userCb(me); },
    async signOut() { signed = false; try { localStorage.removeItem(KEY + '-in'); } catch (e) {} userCb && userCb(null); },
    watchBands: (uid, cb) => watch(() => cb(kids('bands').filter((b) => (b.memberIds || []).includes(uid)))),
    async createBand(name, m, instrument) {
      return add('bands', { name, memberIds: [m.uid], members: { [m.uid]: { name: m.name, role: 'admin', instrument } }, instruments: DEFAULT_INSTRUMENTS.slice(), createdAt: Date.now() });
    },
    updateBand: (id, patch) => upd('bands/' + id, patch),
    async createInvite(band, uid) { const code = newId() + newId(); docs['invites/' + code] = { bandId: band.id, bandName: band.name, createdBy: uid, createdAt: Date.now(), gen: +band.inviteGen || 0 }; fire(); return code; },
    async readInvite(code) { return docs['invites/' + code] ? JSON.parse(JSON.stringify(docs['invites/' + code])) : null; },
    joinBand: (code, inv, m, instrument) => upd('bands/' + inv.bandId, { memberIds: { __union: [m.uid] }, ['members.' + m.uid]: { name: m.name, role: 'member', instrument, via: code } }),
    watchSongs: (b, cb) => watch(() => cb(kids('bands/' + b + '/songs'))),
    async createSong(b, song, sections) {
      const id = add('bands/' + b + '/songs', song);
      sections.forEach((x) => add('bands/' + b + '/songs/' + id + '/sections', x));
      return id;
    },
    updateSong: (b, s, patch) => upd('bands/' + b + '/songs/' + s, patch),
    async deleteSong(b, s) { delTree('bands/' + b + '/songs/' + s); },
    watchSections: (b, s, cb) => watch(() => cb(kids('bands/' + b + '/songs/' + s + '/sections').map(cleanSec), false)),
    async addSection(b, s, data) { return add('bands/' + b + '/songs/' + s + '/sections', data); },
    updateSection: (b, s, id, patch) => upd('bands/' + b + '/songs/' + s + '/sections/' + id, patch),
    async deleteSection(b, s, id) { delTree('bands/' + b + '/songs/' + s + '/sections/' + id); },
    watchParts: (b, s, cb) => watch(() => cb(kids('bands/' + b + '/songs/' + s + '/parts'))),
    async updatePart(b, s, id, patch) { const p = 'bands/' + b + '/songs/' + s + '/parts/' + id; if (!docs[p]) docs[p] = {}; return upd(p, patch); },
    watchRiffs: (b, s, cb) => watch(() => { const col = 'bands/' + b + '/songs/' + s + '/riffs';
      cb(Object.keys(docs).filter((p) => p.startsWith(col + '/') && !p.slice(col.length + 1).includes('/')).map((p) => cleanRiff({ ...JSON.parse(JSON.stringify(docs[p])), id: p.slice(col.length + 1) })).filter(Boolean)); }),
    async createRiff(b, s, id, data) { docs['bands/' + b + '/songs/' + s + '/riffs/' + id] = JSON.parse(JSON.stringify(data)); fire(); },
    updateRiff: (b, s, id, patch) => upd('bands/' + b + '/songs/' + s + '/riffs/' + id, patch),
    async deleteRiff(b, s, id) { delTree('bands/' + b + '/songs/' + s + '/riffs/' + id); },
    async setPresence() {},
    watchPresence: () => () => {},
  };
}
