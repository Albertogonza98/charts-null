// Respaldo de Charts Null: baja todo lo de tus bandas (canciones, secciones, partes y riffs) a un archivo,
// y puede cargar ese archivo en el modo de prueba para ensayar cambios sobre una copia.
// Esta página solo LEE de Firebase: no llama a ninguna función que escriba en la base.
import { CONFIG } from '../js/firebase-config.js';

const FB = 'https://www.gstatic.com/firebasejs/10.14.1/';
const LOCAL = 'charts-null-local-v1'; // la misma llave que usa el modo de prueba en js/store.js
const SUBS = ['sections', 'parts', 'riffs'];
const $ = (id) => document.getElementById(id);
const say = (t, bad) => { const p = $('estado'); p.textContent = t; p.className = bad ? 'mal' : ''; };
let current = null; // el último respaldo bajado o abierto

// Convierte lo que no es JSON (fechas de Firestore) a algo que sí se pueda guardar en el archivo.
export function plain(v) {
  if (v && typeof v.toMillis === 'function') return v.toMillis();
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = plain(x); return o; }
  return v;
}

// Cuenta lo que trae un respaldo, para mostrarlo antes de usarlo.
export function summary(b) {
  const ps = Object.keys(b.docs || {}), n = (re) => ps.filter((p) => re.test(p)).length;
  return { bands: n(/^bands\/[^/]+$/), songs: n(/^bands\/[^/]+\/songs\/[^/]+$/), sections: n(/\/sections\/[^/]+$/), parts: n(/\/parts\/[^/]+$/), riffs: n(/\/riffs\/[^/]+$/) };
}

// Prepara los documentos para el modo de prueba: el usuario del modo de prueba ('local') entra como admin a cada banda.
export function toLocal(b) {
  const docs = JSON.parse(JSON.stringify(b.docs || {}));
  for (const [p, d] of Object.entries(docs)) {
    if (!/^bands\/[^/]+$/.test(p)) continue;
    const ids = Array.isArray(d.memberIds) ? d.memberIds : [];
    if (!ids.includes('local')) ids.push('local');
    d.memberIds = ids;
    const mine = (d.members || {})[b.uid] || {};
    d.members = { ...(d.members || {}), local: { name: 'Tú (modo de prueba)', role: 'admin', instrument: mine.instrument || 'Batería' } };
  }
  return docs;
}

function show(b) {
  current = b; const s = summary(b);
  $('resumen').textContent = `${b.bandNames?.join(', ') || 'Respaldo'} · ${new Date(b.date).toLocaleString()} · ${s.songs} canciones, ${s.sections} secciones, ${s.parts} partes de instrumento, ${s.riffs} riffs`;
  $('cargar').disabled = false;
}

async function backup() {
  say('Abriendo Firebase…');
  const [A, Au, F] = await Promise.all([import(FB + 'firebase-app.js'), import(FB + 'firebase-auth.js'), import(FB + 'firebase-firestore.js')]);
  const app = A.initializeApp(CONFIG, 'respaldo'), auth = Au.getAuth(app), db = F.getFirestore(app);
  let user = auth.currentUser || await new Promise((r) => { const off = Au.onAuthStateChanged(auth, (u) => { off(); r(u); }); });
  if (!user) { say('Entra con tu cuenta de Google en la ventana que se abre…'); user = (await Au.signInWithPopup(auth, new Au.GoogleAuthProvider())).user; }
  say('Leyendo tus bandas…');
  const docs = {}, names = [];
  const bands = await F.getDocs(F.query(F.collection(db, 'bands'), F.where('memberIds', 'array-contains', user.uid)));
  for (const band of bands.docs) {
    docs['bands/' + band.id] = plain(band.data()); names.push(band.data().name || band.id);
    const songs = await F.getDocs(F.collection(db, 'bands', band.id, 'songs'));
    let k = 0;
    for (const song of songs.docs) {
      say(`Leyendo ${band.data().name || 'banda'}: canción ${++k} de ${songs.size}…`);
      const sp = `bands/${band.id}/songs/${song.id}`; docs[sp] = plain(song.data());
      for (const sub of SUBS) (await F.getDocs(F.collection(db, sp, sub))).forEach((d) => { docs[`${sp}/${sub}/${d.id}`] = plain(d.data()); });
    }
  }
  const b = { app: 'charts-null', kind: 'respaldo', v: 1, date: Date.now(), uid: user.uid, bandNames: names, docs };
  const name = `charts-null-respaldo-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}.json`;
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(b, null, 1)], { type: 'application/json' })), download: name });
  document.body.appendChild(a); a.click(); a.remove();
  show(b); const s = summary(b);
  say(`Listo: se bajó ${name} con ${s.songs} canciones. Guárdalo; no se cambió nada en Firebase.`);
}

function loadLocal() {
  if (!current) return;
  if (!confirm('Esto reemplaza lo que tengas en el modo de prueba de este navegador con la copia del respaldo. Firebase no se toca. ¿Seguir?')) return;
  localStorage.setItem(LOCAL, JSON.stringify(toLocal(current)));
  localStorage.setItem(LOCAL + '-in', '1');
  location.href = new URL('../?prueba', location.href).href;
}

async function openFile(f) {
  try {
    const b = JSON.parse(await f.text());
    if (b.app !== 'charts-null' || !b.docs) throw new Error('no es un respaldo de Charts Null');
    show(b); say('Respaldo abierto. Puedes cargarlo en el modo de prueba.');
  } catch (e) { say('No pude abrir ese archivo: ' + e.message, true); }
}

if (typeof document !== 'undefined' && $('bajar')) {
  $('bajar').addEventListener('click', () => backup().catch((e) => say('No se pudo hacer el respaldo: ' + (e.code || e.message), true)));
  $('cargar').addEventListener('click', loadLocal);
  $('archivo').addEventListener('change', (e) => e.target.files[0] && openFile(e.target.files[0]));
}
