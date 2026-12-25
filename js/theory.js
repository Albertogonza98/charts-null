// Teoría musical de Charts Null (tomada de Charts de la banda)
// ---------- teoría ----------
const NS=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'],NF=['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const SOL={C:'Do',D:'Re',E:'Mi',F:'Fa',G:'Sol',A:'La',B:'Si'};
const pcOf=n=>({C:0,D:2,E:4,F:5,G:7,A:9,B:11}[n[0]]+(n[1]==='#'?1:n[1]==='b'?-1:0)+12)%12;
const KEYS=['C','G','D','A','E','B','F#','Db','Ab','Eb','Bb','F','Am','Em','Bm','F#m','C#m','G#m','Ebm','Bbm','Fm','Cm','Gm','Dm'];
const parseKey=k=>{const m=/^([A-G][#b]?)(m?)$/.exec(k||'C')||[0,'C',''];return {t:pcOf(m[1]),min:!!m[2],root:m[1]}};
const flatKey=k=>{const p=parseKey(k);return p.min?['D','G','C','F','Bb','Eb','Ab'].includes(p.root):['F','Bb','Eb','Ab','Db','Gb','Cb'].includes(p.root)};
const nm=(pc,k)=>(flatKey(k)?NF:NS)[(pc%12+12)%12];
const keyLabel=k=>{const p=parseKey(k),r=p.root;let s=SOL[r[0]]+(r[1]==='#'?' sostenido':r[1]==='b'?' bemol':'');return s+(p.min?' menor':' mayor')};

const CH=/^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/;
const QOK=/^(maj|M|min|m|dim|aug|sus|add|alt|°|ø|\+|-|\d|b|#|\(|\)|,)*$/;
function chord(t){const m=CH.exec(t);if(!m||!QOK.test(m[2]))return null;return {r:m[1],q:m[2],b:m[3]||''}}
function qtype(q){if(/^(m7b5|ø|min7b5)/.test(q))return 'hdim';if(/^(dim|°)/.test(q))return 'dim';if(/^(min|m(?!aj)|-)/.test(q))return 'min';if(/^(aug|\+)/.test(q))return 'aug';return 'maj'}
function tok(t){
  if(t==='/')return {k:'sl'};
  if(t==='%')return {k:'rep'};
  if(/^N\.?C\.?$/i.test(t))return {k:'nc'};
  if(t==='^')return {k:'fer'};
  const e=/^\[(\d)\.?$/.exec(t);if(e)return {k:'end',n:e[1]};
  const mt=/^\((\d+)\/(\d+)\)$/.exec(t);if(mt)return {k:'met',n:+mt[1]};
  const c=chord(t);if(c)return {k:'ch',c};
  return {k:'bad'};
}
const toks=s=>String(s||'').trim().split(/\s+/).filter(Boolean);
const ROM=['I','bII','II','bIII','III','IV','#IV','V','bVI','VI','bVII','VII'];
const ROMm=['I','bII','II','III','#III','IV','#IV','V','VI','#VI','VII','#VII'];
const NUM=['1','b2','2','b3','3','4','#4','5','b6','6','b7','7'];
const SUP='⁰¹²³⁴⁵⁶⁷⁸⁹',sup=x=>x.replace(/\d/g,d=>SUP[d]);
const ext=q=>(q.match(/maj7|maj9|7|9|11|13|6|sus4|sus2|add9/)||[''])[0];
// Lo que queda del cifrado al quitar la marca del tipo (m, dim, aug): se muestra completo en el grado romano, con sus alteraciones.
const suf=q=>{const ty=qtype(q);return ty==='hdim'?'':q.replace(ty==='min'?/^(min|m(?!aj)|-)/:ty==='dim'?/^(dim|°)/:ty==='aug'?/^(aug|\+)/:/^$/,'')};
function roman(c,k){
  const p=parseKey(k),iv=(pcOf(c.r)-p.t+12)%12,ty=qtype(c.q);let r=(p.min?ROMm:ROM)[iv];
  if(ty==='min'||ty==='dim'||ty==='hdim')r=r.toLowerCase();
  r+=ty==='dim'?'°':ty==='hdim'?'ø':ty==='aug'?'+':'';
  r+=suf(c.q);
  if(c.b)r+='/'+NUM[(pcOf(c.b)-p.t+12)%12];
  return r;
}
function nash(c,k){
  const p=parseKey(k),iv=(pcOf(c.r)-p.t+12)%12,ty=qtype(c.q);
  let r=NUM[iv]+(ty==='min'?'-':ty==='dim'?'°':ty==='hdim'?'ø':ty==='aug'?'+':'');
  const x=ext(c.q);if(x&&ty!=='hdim')r+=sup(x);
  if(c.b)r+='/'+NUM[(pcOf(c.b)-p.t+12)%12];
  return r;
}
const DIA={
  maj:[[0,'maj','T'],[2,'min','S'],[4,'min','T'],[5,'maj','S'],[7,'maj','D'],[9,'min','T'],[11,'dim','D']],
  min:[[0,'min','T'],[2,'dim','S'],[3,'maj','T'],[5,'min','S'],[7,'min','D'],[8,'maj','T'],[10,'maj','D'],[7,'maj','D',1],[11,'dim','D',1]]
};
const SEV={maj:['maj7','m7','m7','maj7','7','m7','m7b5'],min:['m7','m7b5','maj7','m7','m7','maj7','7','7','dim7']};
const TRI={maj:'',min:'m',dim:'dim'};
const FN={T:'Tónica',S:'Subdominante',D:'Dominante'};
function palette(k,sev){
  const p=parseKey(k),set=DIA[p.min?'min':'maj'],sv=SEV[p.min?'min':'maj'];
  return set.map(([iv,ty,f,h],i)=>{const sym=nm(p.t+iv,k)+(sev?sv[i]:TRI[ty]);return {sym,rom:roman(chord(sym),k),f,h}});
}
function judge(c,k){
  const p=parseKey(k),iv=(pcOf(c.r)-p.t+12)%12;let ty=qtype(c.q);if(ty==='hdim')ty='dim';
  const set=DIA[p.min?'min':'maj'];
  const hit=set.find(d=>d[0]===iv&&d[1]===ty);
  if(hit)return hit[3]?'Dominante (menor armónica), muy común':FN[hit[2]];
  if(ty==='maj'||ty==='aug'){
    for(const d of set){if(d[3]||d[1]==='dim')continue;if((iv-d[0]+12)%12===7)return 'Dominante secundaria hacia '+(roman(chord(nm(p.t+d[0],k)+TRI[d[1]]),k));}
  }
  if(!p.min&&DIA.min.slice(0,7).some(d=>d[0]===iv&&d[1]===ty))return 'Préstamo del modo menor';
  if(p.min&&DIA.maj.some(d=>d[0]===iv&&d[1]===ty))return 'Préstamo del modo mayor';
  return 'Fuera del tono';
}
function trTok(t,n,k){const c=chord(t);if(!c)return t;return nm(pcOf(c.r)+n,k)+c.q+(c.b?'/'+nm(pcOf(c.b)+n,k):'')}
function showTok(t,k){const c=chord(t);return c?nash(c,k):t}

const PROGS={
  maj:[['I–V–vi–IV','Pop/rock',[0,4,5,3]],['I–vi–IV–V','Años 50',[0,5,3,4]],['ii–V–I','Cadencia de jazz',[1,4,0,0]],['I–IV–V–I','Cadencia básica',[0,3,4,0]],['Blues de 12 compases','Con séptimas',[0,0,0,0,3,3,0,0,4,3,0,4],1]],
  min:[['i–VI–III–VII','Rock épico',[0,5,2,6]],['i–iv–V–i','Cadencia menor',[0,3,7,0]],['i–VII–VI–V','Cadencia andaluza',[0,6,5,7]],['i–iv–v–i','Modal',[0,3,4,0]],['Blues menor de 12','',[0,0,0,0,3,3,0,0,5,7,0,7]]]
};
const DRUMS=['GROOVE: ','HITS: ','CORTE en 1','FILL','½ TIEMPO','DOBLE TIEMPO','HH cerrado','RIDE','CRASH en 1','KICK + BAJO: ','p','mf','f','CUE: bateria cuenta 4'];


function progSyms(g,k){const p=parseKey(k),pal=palette(k,false),pal7=palette(k,true);
  if(g[3])return g[2].map(i=>nm(p.t+DIA.maj[i][0],k)+'7');
  return g[2].map(i=>(i===7?pal7:pal)[i].sym);
}


export {SUP,NS,NF,KEYS,parseKey,flatKey,nm,keyLabel,chord,qtype,tok,toks,roman,nash,DIA,FN,palette,judge,trTok,showTok,PROGS,DRUMS,progSyms,pcOf};
