// Exportar e importar charts de Charts Null (texto y PDF), tomado de Charts de la banda.
import {toks,tok,showTok,SUP} from './theory.js';
let nums=false;
export function setNums(v){nums=!!v}
// Rango que se repite dentro de una sección (por defecto, toda la sección).
export function repRange(x){const n=(x.barIds||x.bars||[]).length,rep=+x.repeat||1;if(rep<2||!n)return null;let a=(+x.repFrom||1)-1,b=(+x.repTo||n)-1;a=Math.max(0,Math.min(a,n-1));b=Math.max(a,Math.min(b,n-1));return {a,b,rep,full:a===0&&b===n-1}}
const count=s=>{const n=s.bars.length,r=repRange(s);return !r?`(${n})`:r.full?`(${n} x${r.rep})`:`(${n} · ${r.a+1}–${r.b+1} x${r.rep})`};
// ---------- texto ----------
function meterLabel(c,i){const s=c.sections[i],m=s.meter||c.meter,prev=i?(c.sections[i-1].meter||c.meter):c.meter;return (s.meter||m!==prev)?m+(s.group?' = '+s.group:''):''}
function barShow(c,b){return toks(b).filter(t=>tok(t).k!=='end').map(t=>nums?showTok(t,c.key):t).join(' ')}
function endOf(b){const e=toks(b).map(tok).find(x=>x.k==='end');return e?'['+e.n+'. ':''}
function toText(c){
  const out=[`${(c.title||'').toUpperCase()}   ${c.version||''}`,`TEMPO: ♩ = ${c.tempo}   COMPÁS: ${c.meter}   TONO: ${c.key}   FEEL: ${c.feel}`+(nums?'   (números)':''),`FORMA: ${c.sections.map(s=>s.name).join(' – ')}`,''];
  const last=c.sections.length-1;
  c.sections.forEach((s,i)=>{
    const L=String.fromCharCode(65+(i%26)),ml=meterLabel(c,i);
    out.push(`[${L}] ${(s.name||'').toUpperCase()} ${count(s)}${ml?' — '+ml:''}${s.drums?'   '+s.drums:''}`);
    const R=repRange(s),n=s.bars.length;
    for(let r=0;r*4<n;r++){
      const seg=s.bars.slice(r*4,r*4+4);let line='';
      seg.forEach((b,j)=>{const k=r*4+j,sub=s.subs&&s.subs[k];
        if(R&&k===R.a)line+='|: ';else if(!(R&&k===R.b+1&&j>0))line+='| ';
        line+=(endOf(b)+barShow(c,b)+(sub?' «'+sub+'»':'')).padEnd(7)+' ';
        if(R&&k===R.b)line+=':| x'+R.rep+' ';});
      const kl=r*4+seg.length-1;
      if(!(R&&kl===R.b))line+=kl===n-1?(i===last?'|]':'||'):'|';
      out.push(line.trimEnd());
    }
    if(s.bass)out.push('   Bajo/guitarra: '+s.bass);
    if(s.notes)out.push('   Notas: '+s.notes);
    if(s.nav)out.push('   '+s.nav);
    if(s.tab)String(s.tab).split('\n').forEach(l=>out.push('   '+l));
    out.push('');
  });
  return out.join('\n');
}

// ---------- PDF ----------
const lat=s=>String(s??'').replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g,m=>'('+[...m].map(ch=>SUP.indexOf(ch)).join('')+')').replace(/[–—]/g,'-').replace(/♩/g,'').replace(/[^\x00-\xFF]/g,'');
function makePdf(c){
  const {jsPDF}=window.jspdf,d=new jsPDF({unit:'pt',format:'letter'}),W=612,H=792,M=42,cw=(W-2*M-24)/4;const hasSubs=c.sections.some(s=>s.subs&&s.subs.some(Boolean)),rh=hasSubs?44:32;
  let y=M+16;
  const para=(txt,sty,sz)=>{d.setFont('helvetica',sty);d.setFontSize(sz);const l=d.splitTextToSize(lat(txt),W-2*M);d.text(l,M,y+4);y+=l.length*(sz+3)+1};
  d.setFont('helvetica','bold');d.setFontSize(24);d.text(lat(c.title),M,y);
  d.setFont('helvetica','normal');d.setFontSize(10);d.text(lat(c.version),W-M,y,{align:'right'});
  y+=18;d.setFontSize(10.5);d.text(lat(`Tempo: ${c.tempo} BPM    Compás: ${c.meter}    Tono: ${c.key}    Feel: ${c.feel}`+(nums?'    (números)':'')),M,y);
  y+=14;const f=d.splitTextToSize(lat('Forma: '+c.sections.map(s=>s.name).join(' - ')),W-2*M);d.text(f,M,y);y+=f.length*12+2;
  d.setLineWidth(1.2);d.line(M,y,W-M,y);y+=18;
  if(c.riffs&&c.riffs.length)y=pdfRiffs(d,c.riffs,y,{W,H,M});
  const last=c.sections.length-1;
  c.sections.forEach((s,i)=>{
    const rows=Math.max(1,Math.ceil(s.bars.length/4)),notes=(s.drums?1:0)+(s.bass?1:0)+(s.nav?1:0)+(s.notes?1:0)+(s.tab?String(s.tab).split('\n').length:0);
    if(y+22+rows*(rh+4)+notes*12>H-M+6){d.addPage();y=M+10}
    const L=String.fromCharCode(65+(i%26));
    d.setFillColor(204,36,24);d.rect(M,y-12,18,17,'F');d.setTextColor(255,255,255);d.setFont('helvetica','bold');d.setFontSize(12);d.text(L,M+9,y+1,{align:'center'});
    d.setTextColor(20,20,20);d.setFontSize(12.5);const hd=lat(`${(s.name||'').toUpperCase()} ${count(s)}`),hw=d.getTextWidth(hd);d.text(hd,M+26,y+1);
    const ml=meterLabel(c,i);if(ml){d.setFont('helvetica','normal');d.setFontSize(10.5);d.text(lat('Compás '+ml),M+34+hw,y+1)}
    y+=10;
    if(s.drums)para('Batería: '+s.drums,'bold',9);
    if(s.nav)para(s.nav,'italic',9);
    y+=4;
    const R=repRange(s);
    for(let r=0;r<rows;r++){
      const seg=s.bars.slice(r*4,r*4+4),lastRow=r===rows-1,top=y;
      d.setDrawColor(200,200,200);d.setLineWidth(.5);d.line(M,top+rh,M+seg.length*cw,top+rh);d.setDrawColor(20,20,20);
      seg.forEach((b,j)=>{
        const x=M+j*cw;d.setLineWidth(.9);d.line(x,top,x,top+rh);
        const k=r*4+j,startRep=R&&k===R.a;
        if(startRep){d.setLineWidth(3);d.line(x,top,x,top+rh);d.setLineWidth(.9);d.line(x+5,top,x+5,top+rh);d.setFillColor(20,20,20);d.circle(x+9,top+rh*.38,1.4,'F');d.circle(x+9,top+rh*.62,1.4,'F')}
        if(R&&k===R.b){const xe=x+cw;d.setFillColor(20,20,20);d.circle(xe-9,top+rh*.38,1.4,'F');d.circle(xe-9,top+rh*.62,1.4,'F');d.setLineWidth(.9);d.line(xe-5,top,xe-5,top+rh);d.setLineWidth(3);d.line(xe,top,xe,top+rh);
          d.setFont('helvetica','bold');if(k===s.bars.length-1&&j===seg.length-1){d.setFontSize(11);d.text('x'+R.rep,xe+5,top+rh/2+4)}else{d.setFontSize(9);d.text('x'+R.rep,xe+4,top+9)}}
        const e=toks(b).map(tok).find(z=>z.k==='end');
        if(e){d.setLineWidth(.8);d.line(x+3,top+2,x+cw*.6,top+2);d.line(x+3,top+2,x+3,top+8);d.setFont('helvetica','bold');d.setFontSize(8);d.text(e.n+'.',x+6,top+10)}
        // Sin acorde en el General, van (en gris) los acordes del riff que el compás nombra.
        let fs=15;const own=barShow(c,b),hint=!own&&s.hints&&s.hints[k]?s.hints[k]:'',t=lat(own||hint);if(hint){fs=12;d.setTextColor(95,95,95)}d.setFont('helvetica','bold');d.setFontSize(fs);while(d.getTextWidth(t)>cw-18&&fs>8){fs--;d.setFontSize(fs)}
        const tx=x+(startRep?14:8),sub=s.subs&&s.subs[r*4+j];
        d.text(t,tx,hasSubs?top+19:top+rh-11);if(hint)d.setTextColor(20,20,20);
        if(sub){let fz=9.5;const st=lat(sub);d.setFont('helvetica','bolditalic');d.setFontSize(fz);while(d.getTextWidth(st)>cw-14&&fz>6){fz-=.5;d.setFontSize(fz)}d.setTextColor(170,30,20);d.text(st,tx,top+rh-8);d.setTextColor(20,20,20)}
      });
      const xr=M+seg.length*cw,kl=r*4+seg.length-1;
      if(R&&kl===R.b){}
      else if(lastRow){
        if(i===last){d.setLineWidth(.9);d.line(xr-5,top,xr-5,top+rh);d.setLineWidth(3);d.line(xr,top,xr,top+rh)}
        else{d.setLineWidth(.9);d.line(xr-4,top,xr-4,top+rh);d.line(xr,top,xr,top+rh)}
      }else{d.setLineWidth(.9);d.line(xr,top,xr,top+rh)}
      y+=rh+4;
    }
    if(s.bass)para('Bajo/guitarra: '+s.bass,'normal',9);
    if(s.notes)para('Notas: '+s.notes,'bold',9);
    if(s.tab){d.setFont('courier','normal');d.setFontSize(8.5);String(s.tab).split('\n').forEach(l=>{d.text(lat(l),M,y+6);y+=10});y+=2}
    y+=18;
  });
  return d.output('blob');
}


// Los riffs de la parte, antes de las secciones: la tablatura (dos compases por renglón) con el nombre de cada acorde arriba.
// Cada riff trae {name,tuning,bars,parts:[{label,cells,chords}]}: el riff y sus otras posiciones. Regresa la y donde sigue la hoja.
// Un ritmo de batería como partitura: las cinco líneas, x para platillos y punto para tambores, cada pieza en su lugar.
// r.drum[s] = [nombre, lugar en el pentagrama (0 es la línea de abajo, cada paso es media línea), cabeza]. Regresa la y que sigue.
function pdfDrum(d,r,y,{W,H,M}){
  const LAB=36,bw=(W-2*M-LAB)/2,cw=bw/16,hs=4.4,hh=8*hs,UP=14,rowH=14+UP+hh+hs+15,bars=Math.max(1,Math.min(64,+r.bars||1)),cells=(r.parts&&r.parts[0]&&r.parts[0].cells)||{},pcs=r.drum;
  const used=new Set(Object.keys(cells).map(k=>+k.split(',')[1]));
  for(let w=0;w<Math.ceil(bars/2);w++){
    if(y+(w?0:14)+rowH>H-M+6){d.addPage();y=M}
    if(!w){y+=10;d.setFont('helvetica','bolditalic');d.setFontSize(11.5);const t=lat(r.name);d.setTextColor(170,30,20);d.text(t,M,y);const tw=d.getTextWidth(t);d.setTextColor(110,110,110);d.setFont('helvetica','normal');d.setFontSize(8.5);d.text(lat(bars+(bars===1?' compás':' compases')),M+tw+8,y);y+=4}
    const nb=Math.min(2,bars-w*2),x0=M+LAB,top=y+14+UP,x1=x0+nb*bw,yOf=pos=>top+(8-pos)*hs;
    d.setDrawColor(215,215,215);d.setLineWidth(.4);for(let q=1;q<nb*4;q++)if(q%4)d.line(x0+q*4*cw,top,x0+q*4*cw,top+hh);
    d.setDrawColor(120,120,120);d.setLineWidth(.5);for(let k=0;k<5;k++)d.line(x0,top+k*2*hs,x1,top+k*2*hs);
    d.setDrawColor(20,20,20);d.setLineWidth(.9);for(let b=0;b<=nb;b++)d.line(x0+b*bw,top,x0+b*bw,top+hh);
    d.setFont('helvetica','bold');d.setFontSize(5.6);d.setTextColor(110,110,110);
    pcs.forEach((pc,s)=>{if(used.has(s)&&Array.isArray(pc))d.text(lat(pc[0]),M+LAB-5,yOf(+pc[1])+1.9,{align:'right'})});
    d.setFont('helvetica','normal');d.setFontSize(6.5);for(let q=0;q<nb*4;q++)d.text(String(q%4+1),x0+(q*4+.5)*cw,top+hh+hs+9,{align:'center'});
    for(const k of Object.keys(cells)){const[pp,s]=k.split(',').map(Number),i=pp-w*32,pc=pcs[s],v=+cells[k];if(!Number.isInteger(pp)||!Array.isArray(pc)||i<0||i>=nb*16)continue;
      const x=x0+(i+.5)*cw,ys=yOf(+pc[1]);d.setDrawColor(20,20,20);d.setFillColor(20,20,20);d.setTextColor(20,20,20);
      if(+pc[1]===10){d.setLineWidth(.5);d.line(x-4,ys,x+4,ys)}
      if(pc[2]==='x'){d.setLineWidth(.9);d.line(x-2,ys-2,x+2,ys+2);d.line(x-2,ys+2,x+2,ys-2)}else d.ellipse(x,ys,2.6,1.9,'F');
      if(v===2){d.setFont('helvetica','bold');d.setFontSize(8);d.text('>',x,ys-3.4,{align:'center'})}
      else if(v===3){d.setFont('helvetica','normal');d.setFontSize(8.5);d.text('(',x-4.6,ys+2.6,{align:'center'});d.text(')',x+4.6,ys+2.6,{align:'center'})}
      else if(v===4){d.setLineWidth(.6);d.circle(x,ys-5.2,1.5,'S')}}
    y+=rowH}
  return y+6;
}
function pdfRiffs(d,riffs,y,{W,H,M}){
  const LAB=16,bw=(W-2*M-LAB)/2,cw=bw/16,sp=8.5;
  d.setTextColor(20,20,20);d.setFont('helvetica','bold');d.setFontSize(12.5);d.text(riffs.every(r=>r.drum)?'RITMOS':'RIFFS',M,y+1);y+=8;
  riffs.forEach(r=>{
    if(Array.isArray(r.drum)){y=pdfDrum(d,r,y,{W,H,M});return}
    const tun=Array.isArray(r.tuning)?r.tuning:[],n=tun.length,bars=Math.max(1,Math.min(64,+r.bars||1)),hh=(n-1)*sp,rowH=14+hh+15;if(!n)return;
    (r.parts||[]).forEach((p,pi)=>{
      const cells=p.cells||{},rows=Math.ceil(bars/2);
      for(let w=0;w<rows;w++){
        if(y+(w?0:14)+rowH>H-M+6){d.addPage();y=M}
        if(!w){y+=10;d.setTextColor(20,20,20);
          if(!pi){d.setFont('helvetica','bolditalic');d.setFontSize(11.5);const t=lat(r.name);d.setTextColor(170,30,20);d.text(t,M,y);const tw=d.getTextWidth(t);d.setTextColor(110,110,110);d.setFont('helvetica','normal');d.setFontSize(8.5);d.text(lat(bars+(bars===1?' compás':' compases')+' · afinación '+tun.join(' ')),M+tw+8,y)}
          else{d.setFont('helvetica','bold');d.setFontSize(9);d.setTextColor(90,90,90);d.text(lat(p.label),M,y)}
          y+=4}
        const nb=Math.min(2,bars-w*2),x0=M+LAB,top=y+14,x1=x0+nb*bw;
        d.setDrawColor(215,215,215);d.setLineWidth(.4);for(let q=1;q<nb*4;q++)if(q%4)d.line(x0+q*4*cw,top,x0+q*4*cw,top+hh);
        d.setDrawColor(120,120,120);d.setLineWidth(.5);for(let s=0;s<n;s++){const ys=top+(n-1-s)*sp;d.line(x0,ys,x1,ys)}
        d.setDrawColor(20,20,20);d.setLineWidth(.9);for(let b=0;b<=nb;b++)d.line(x0+b*bw,top,x0+b*bw,top+hh);
        d.setFont('helvetica','bold');d.setFontSize(7);d.setTextColor(120,120,120);
        for(let s=0;s<n;s++)d.text(lat(tun[s]),M+LAB-5,top+(n-1-s)*sp+2.4,{align:'right'});
        d.setFont('helvetica','normal');d.setFontSize(6.5);for(let q=0;q<nb*4;q++)d.text(String(q%4+1),x0+(q*4+.5)*cw,top+hh+9,{align:'center'});
        d.setFont('helvetica','bold');d.setFontSize(9);d.setTextColor(20,20,20);
        for(const k of Object.keys(cells)){const[pp,s]=k.split(',').map(Number),i=pp-w*32;if(!Number.isInteger(pp)||!Number.isInteger(s)||s<0||s>=n||i<0||i>=nb*16)continue;
          const t=lat(cells[k]),tw=d.getTextWidth(t),x=x0+(i+.5)*cw,ys=top+(n-1-s)*sp;d.setFillColor(255,255,255);d.rect(x-tw/2-1,ys-3.6,tw+2,7.2,'F');d.text(t,x,ys+3.1,{align:'center'})}
        d.setFontSize(9.5);let end=-1e9;
        // Los acordes van siempre (si chocan se recorren); las notas sueltas van más chicas, centradas en su casilla, y la que choca se omite.
        (p.chords||[]).slice().sort((a,b)=>a.p-b.p).forEach(ch=>{const i=ch.p-w*32;if(!ch.show||i<0||i>=nb*16)return;const t=lat(ch.name);
          if(ch.note){d.setFont('helvetica','normal');d.setFontSize(7.5);d.setTextColor(95,95,95);const tw=d.getTextWidth(t),x=x0+(i+.5)*cw-tw/2;if(x<end+1.5)return;d.text(t,x,top-4);end=x+tw}
          else{d.setFont('helvetica','bold');d.setFontSize(9.5);d.setTextColor(20,20,20);const x=Math.max(x0+i*cw+1,end+4);d.text(t,x,top-4);end=x+d.getTextWidth(t)}});
        y+=rowH;
      }
    });
    y+=6;
  });
  d.setDrawColor(20,20,20);d.setLineWidth(.6);d.line(M,y-4,W-M,y-4);d.setTextColor(20,20,20);
  return y+16;
}

export function parseText(txt){
  const lines=String(txt||'').replace(/\r/g,'').split('\n');
  const c={title:'',version:'v1',tempo:'120',meter:'4/4',key:'C',feel:'',sections:[]};
  let s=null,i=0;
  for(const raw of lines){
    const l=raw.trim();if(!l){continue}
    if(i===0&&!l.startsWith('[')&&!l.startsWith('|')&&!/^TEMPO:/i.test(l)){{const t0=l.replace(/\s{2,}.*$/,'');c.title=t0.charAt(0)+t0.slice(1).toLowerCase();}const v=/\s{2,}(\S+)$/.exec(l);if(v)c.version=v[1];i++;continue}
    i++;
    let m;
    if(/^TEMPO:/i.test(l)){
      if(m=/TEMPO:\s*(?:♩\s*=\s*)?(\d+)/i.exec(l))c.tempo=m[1];
      if(m=/COMP[AÁ]S:\s*(\d+\/\d+)/i.exec(l))c.meter=m[1];
      if(m=/TONO:\s*([A-G][#b]?m?)/i.exec(l))c.key=m[1];
      if(m=/FEEL:\s*(.+?)(\s{2,}|$)/i.exec(l))c.feel=m[1].replace(/\(números\)/,'').trim();
      continue}
    if(/^FORMA:/i.test(l))continue;
    if(m=/^\[[A-Z]\]\s*(.+?)\s*\((\d+)(?:\s*·\s*\d+–\d+)?(?:\s*x(\d+))?\)\s*(?:—\s*(\d+\/\d+)(?:\s*=\s*([\d+]+))?)?\s*(.*)$/.exec(l)){
      s={name:m[1].charAt(0)+m[1].slice(1).toLowerCase(),repeat:+(m[3]||1),meter:m[4]&&m[4]!==c.meter?m[4]:'',group:m[5]||'',nav:'',notes:(m[6]||'').trim(),bars:[]};
      c.sections.push(s);continue}
    if(l.startsWith('|')&&s){
      l.replace(/«[^»]*»/g,'').split(/(\|:|:\|\s*x\d+|:\||\|\]|\|\||\|)/).forEach(t=>{
        if(t==='|:'){s.repFrom=s.bars.length+1;return}
        const e=/^:\|\s*(?:x(\d+))?$/.exec(t);if(e){s.repTo=s.bars.length;if(e[1])s.repeat=+e[1];return}
        if(/^\|/.test(t))return;
        const b=t.trim();if(b)s.bars.push(b.replace(/^\[(\d)\.\s*/,'[$1. '));});
      continue}
    if(s){const n=l.replace(/^(Bajo\/guitarra|Notas):\s*/i,'');s.notes=s.notes?s.notes+'. '+n:n}
  }
  c.sections.forEach(x=>{if(x.repFrom===1)delete x.repFrom;if(x.repTo===x.bars.length)delete x.repTo});
  if(!c.title)c.title='Canción importada';
  return c;
}
export {toText,makePdf,count};
