// Pruebas de firestore.rules contra el emulador de Firestore.
// Correr: cd tests && npm install && npm run test:rules
// Cada caso dice qué debe pasar (ALLOW o DENY); el proceso termina con error si alguno no coincide.
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, getDocs, collection, arrayUnion, arrayRemove, deleteField, setLogLevel } from 'firebase/firestore';
import fs from 'node:fs';
setLogLevel('silent');
const env = await initializeTestEnvironment({ projectId: 'demo-charts-null', firestore: { rules: fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8'), host: '127.0.0.1', port: 8085 } });
// b1: adm (admin) y mem (integrante), nunca han quitado a nadie. code1 es una invitación vieja, sin campo gen.
async function seed() {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const d = c.firestore();
    await setDoc(doc(d, 'bands/b1'), { name: 'B1', memberIds: ['adm', 'mem'], instruments: ['Bajo'],
      members: { adm: { name: 'A', role: 'admin', instrument: 'Bajo' }, mem: { name: 'M', role: 'member', instrument: 'Voz', via: 'code1' } } });
    await setDoc(doc(d, 'bands/b2'), { name: 'B2', memberIds: ['out'], instruments: [], members: { out: { name: 'O', role: 'admin', instrument: 'Bajo' } } });
    await setDoc(doc(d, 'invites/code1'), { bandId: 'b1', bandName: 'B1', createdBy: 'adm' });
    await setDoc(doc(d, 'invites/code2'), { bandId: 'b2', bandName: 'B2', createdBy: 'out' });
    await setDoc(doc(d, 'bands/b1/songs/s1'), { title: 'T' });
    await setDoc(doc(d, 'bands/b1/songs/s1/sections/x1'), { name: 'Intro' });
    await setDoc(doc(d, 'bands/b1/songs/s1/parts/p1'), { inst: 'Bajo' });
    await setDoc(doc(d, 'bands/b1/songs/s1/riffs/r1'), { inst: 'Bajo', name: 'RIFF A' });
  });
}
const db = (uid) => (uid ? env.authenticatedContext(uid) : env.unauthenticatedContext()).firestore();
const band = (uid, id = 'b1') => doc(db(uid), 'bands/' + id);
const join = (uid, code, extra = {}, entry = {}) => updateDoc(band(uid), { memberIds: arrayUnion(uid), ['members.' + uid]: { name: 'X', role: 'member', instrument: 'Bajo', ...(code ? { via: code } : {}), ...entry }, ...extra });
// Lo que hace el botón Quitar: saca al integrante y sube inviteGen para retirar los links anteriores.
const kick = (by, uid, gen = 1) => updateDoc(band(by), { memberIds: arrayRemove(uid), ['members.' + uid]: deleteField(), ...(gen == null ? {} : { inviteGen: gen }) });
const invite = (by, code, data) => setDoc(doc(db(by), 'invites/' + code), { bandId: 'b1', bandName: 'B1', createdBy: by, ...data });
let bad = 0, total = 0;
async function t(expect, label, fn, pre) {
  await seed(); if (pre) await pre();
  let got = 'ALLOW', code = '';
  try { await fn(); } catch (e) { got = e.code === 'permission-denied' ? 'DENY' : 'ERROR'; code = e.code || e.message; }
  total++; if (got !== expect) bad++;
  console.log(`${got === expect ? 'ok  ' : 'FAIL'} | ${got.padEnd(5)} | ${label}${got === expect ? '' : ' (se esperaba ' + expect + (code ? ', ' + code : '') + ')'}`);
}
console.log('--- controles: lo que la app necesita sigue permitido');
await t('ALLOW', 'integrante lee la banda', () => getDoc(band('mem')));
await t('ALLOW', 'integrante lee una canción', () => getDoc(doc(db('mem'), 'bands/b1/songs/s1')));
await t('ALLOW', 'integrante escribe una sección', () => setDoc(doc(db('mem'), 'bands/b1/songs/s1/sections/x1'), { name: 'Z' }));
await t('ALLOW', 'integrante cambia su instrumento', () => updateDoc(band('mem'), { 'members.mem.instrument': 'Bajo' }));
await t('ALLOW', 'integrante cambia el nombre de la banda (así está la app)', () => updateDoc(band('mem'), { name: 'otro' }));
await t('ALLOW', 'admin cambia el nombre de la banda', () => updateDoc(band('adm'), { name: 'otro' }));
await t('ALLOW', 'alguien nuevo entra con una invitación vieja (sin gen) si nunca han quitado a nadie', () => join('new', 'code1'));
await t('ALLOW', 'integrante crea una invitación', () => invite('mem', 'n1', { gen: 0 }));
await t('ALLOW', 'alguien nuevo entra con una invitación recién creada', () => join('new', 'n1'), () => invite('mem', 'n1', { gen: 0 }));
await t('ALLOW', 'admin quita a un integrante y retira los links anteriores', () => kick('adm', 'mem'));
await t('ALLOW', 'usuario crea su propia banda', () => setDoc(band('new', 'b9'), { name: 'N', memberIds: ['new'], members: { new: { role: 'admin' } } }));
console.log('--- anónimos y gente de fuera');
await t('DENY', 'anónimo lee la banda', () => getDoc(band(null)));
await t('DENY', 'anónimo lee una canción', () => getDoc(doc(db(null), 'bands/b1/songs/s1')));
await t('DENY', 'anónimo lee una invitación', () => getDoc(doc(db(null), 'invites/code1')));
await t('DENY', 'alguien de fuera lee la banda', () => getDoc(band('out')));
await t('DENY', 'alguien de fuera lista todas las bandas', () => getDocs(collection(db('out'), 'bands')));
await t('DENY', 'alguien de fuera lee una canción', () => getDoc(doc(db('out'), 'bands/b1/songs/s1')));
await t('DENY', 'alguien de fuera lista las canciones', () => getDocs(collection(db('out'), 'bands/b1/songs')));
await t('DENY', 'alguien de fuera lee una sección', () => getDoc(doc(db('out'), 'bands/b1/songs/s1/sections/x1')));
await t('DENY', 'alguien de fuera lee una parte', () => getDoc(doc(db('out'), 'bands/b1/songs/s1/parts/p1')));
await t('DENY', 'alguien de fuera escribe una canción', () => setDoc(doc(db('out'), 'bands/b1/songs/s1'), { title: 'pwn' }));
await t('DENY', 'alguien de fuera crea una canción', () => setDoc(doc(db('out'), 'bands/b1/songs/new'), { title: 'pwn' }));
await t('DENY', 'alguien de fuera borra la banda', () => deleteDoc(band('out')));
await t('DENY', 'alguien de fuera reemplaza la banda por una suya', () => setDoc(band('out'), { name: 'x', memberIds: ['out'], members: { out: { role: 'admin' } } }));
await t('DENY', 'usuario crea una banda con otra persona adentro', () => setDoc(band('new', 'b9'), { name: 'N', memberIds: ['new', 'adm'], members: { new: { role: 'admin' } } }));
console.log('--- unirse');
await t('DENY', 'unirse sin código', () => join('new', ''));
await t('DENY', 'unirse con un código inventado', () => join('new', 'nope'));
await t('DENY', 'unirse a b1 con la invitación de otra banda', () => join('new', 'code2'));
await t('DENY', 'unirse como admin', () => join('new', 'code1', {}, { role: 'admin' }));
await t('DENY', 'unirse y cambiar el nombre de la banda', () => join('new', 'code1', { name: 'pwn' }));
await t('DENY', 'unirse y cambiar inviteGen', () => join('new', 'code1', { inviteGen: 9 }));
await t('DENY', 'unirse y meter a un segundo usuario', () => updateDoc(band('new'), { memberIds: arrayUnion('new', 'new2'), 'members.new': { role: 'member', via: 'code1' } }));
await t('DENY', 'unirse y pisar la ficha del admin', () => updateDoc(band('new'), { memberIds: arrayUnion('new'), 'members.new': { role: 'member', via: 'code1' }, 'members.adm': { role: 'member' } }));
await t('DENY', 'unirse y sacar al admin de memberIds', () => updateDoc(band('new'), { memberIds: ['mem', 'new', 'x'], 'members.new': { role: 'member', via: 'code1' } }));
console.log('--- integrante que quiere más permisos');
await t('DENY', 'integrante se pone como admin', () => updateDoc(band('mem'), { 'members.mem.role': 'admin' }));
await t('DENY', 'integrante cambia la ficha del admin', () => updateDoc(band('mem'), { 'members.adm.role': 'member' }));
await t('DENY', 'integrante quita al admin', () => kick('mem', 'adm'));
await t('DENY', 'integrante mete a otro usuario', () => updateDoc(band('mem'), { memberIds: arrayUnion('evil'), 'members.evil': { role: 'member' } }));
await t('DENY', 'integrante cambia inviteGen', () => updateDoc(band('mem'), { inviteGen: 5 }));
await t('DENY', 'integrante borra la banda', () => deleteDoc(band('mem')));
await t('DENY', 'integrante de b1 escribe en b2', () => setDoc(doc(db('mem'), 'bands/b2/songs/z'), { title: 'x' }));
console.log('--- invitaciones');
await t('ALLOW', 'usuario con sesión lee una invitación por su código exacto', () => getDoc(doc(db('out'), 'invites/code1')));
await t('DENY', 'usuario con sesión lista las invitaciones', () => getDocs(collection(db('out'), 'invites')));
await t('DENY', 'alguien de fuera crea una invitación para b1', () => invite('out', 'mine', { gen: 0 }));
await t('DENY', 'alguien de fuera borra una invitación de b1', () => deleteDoc(doc(db('out'), 'invites/code1')));
await t('DENY', 'integrante pisa una invitación que ya existe', () => invite('mem', 'code1', { gen: 0 }));
await t('DENY', 'integrante crea una invitación a nombre de otro', () => setDoc(doc(db('mem'), 'invites/n2'), { bandId: 'b1', bandName: 'B1', createdBy: 'adm', gen: 0 }));
await t('DENY', 'integrante crea una invitación con un gen futuro', () => invite('mem', 'n3', { gen: 1 }));
console.log('--- después de que el admin quita a un integrante');
const kicked = () => kick('adm', 'mem');
await t('DENY', 'admin quita a un integrante sin retirar los links anteriores', () => kick('adm', 'mem', null));
await t('DENY', 'el que salió lee una canción', () => getDoc(doc(db('mem'), 'bands/b1/songs/s1')), kicked);
await t('DENY', 'el que salió vuelve a entrar con su link viejo', () => join('mem', 'code1'), kicked);
await t('DENY', 'el que salió entra con otra cuenta y el link viejo', () => join('mem2', 'code1'), kicked);
await t('DENY', 'el que salió entra con una invitación que creó antes de salir', () => join('mem', 'pre'), async () => { await invite('mem', 'pre', { gen: 0 }); await kicked(); });
await t('DENY', 'el que salió crea una invitación nueva', () => invite('mem', 'n4', { gen: 1 }), kicked);
await t('DENY', 'admin crea una invitación con el gen viejo', () => invite('adm', 'n5', { gen: 0 }), kicked);
await t('ALLOW', 'admin crea una invitación nueva', () => invite('adm', 'n6', { gen: 1 }), kicked);
await t('ALLOW', 'alguien nuevo entra con una invitación creada después', () => join('new', 'n6'), async () => { await kicked(); await invite('adm', 'n6', { gen: 1 }); });
await t('ALLOW', 'admin quita a un segundo integrante', () => kick('adm', 'new', 2), async () => { await kicked(); await invite('adm', 'n6', { gen: 1 }); await join('new', 'n6'); });
console.log('--- riffs: subcolección de la canción, la misma regla que secciones y partes');
const riff = (uid, id = 'r1') => doc(db(uid), 'bands/b1/songs/s1/riffs/' + id);
await t('ALLOW', 'integrante lee un riff', () => getDoc(riff('mem')));
await t('ALLOW', 'integrante lista los riffs', () => getDocs(collection(db('mem'), 'bands/b1/songs/s1/riffs')));
await t('ALLOW', 'integrante crea un riff', () => setDoc(riff('mem', 'r2'), { inst: 'Bajo', name: 'RIFF B' }));
await t('ALLOW', 'integrante cambia un riff', () => updateDoc(riff('mem'), { name: 'INTRO' }));
await t('ALLOW', 'integrante borra un riff', () => deleteDoc(riff('mem')));
await t('DENY', 'alguien de fuera lee un riff', () => getDoc(riff('out')));
await t('DENY', 'alguien de fuera escribe un riff', () => setDoc(riff('out', 'r9'), { inst: 'Bajo', name: 'pwn' }));
await t('DENY', 'sin sesión no se lee un riff', () => getDoc(riff(null)));
console.log(`\n${total - bad} de ${total} casos como se esperaba`);
await env.cleanup(); process.exit(bad ? 1 : 0);
