/* print x render: encaixa o print no render, recorta e exporta. Tudo no aparelho, nada é enviado. */
window.Comparar=(()=>{
const novo=(w,h)=>{const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w));c.height=Math.max(1,Math.round(h));return c};
const CORES={creme:'#f5f2ee',areia:'#e9e1d8',azul:'#3e4d59','rosé claro':'#e1cac4','rosé':'#d1ada4',branco:'#ffffff'};
const espera=()=>new Promise(r=>setTimeout(r));
/* redução em etapas de metade: mantém a nitidez */
function corta(im,sx,sy,sw,sh,w,h){let src=im,x=sx,y=sy,cw=sw,ch=sh;
  while(cw>w*2){const a=novo(cw/2,ch/2),g=a.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(src,x,y,cw,ch,0,0,a.width,a.height);src=a;x=y=0;cw=a.width;ch=a.height}
  const c=novo(w,h),g=c.getContext('2d');g.imageSmoothingEnabled=true;g.imageSmoothingQuality='high';g.drawImage(src,x,y,cw,ch,0,0,c.width,c.height);return c}
async function abre(f){const b=await createImageBitmap(f);const k=Math.min(1,4096/Math.max(b.width,b.height));const c=novo(b.width*k,b.height*k);const g=c.getContext('2d');g.imageSmoothingQuality='high';g.drawImage(b,0,0,c.width,c.height);b.close?.();return c}
/* mapa de contornos, horizontais e verticais, com contraste local igualado */
function bordas(c){const w=c.width,h=c.height,d=c.getContext('2d',{willReadFrequently:true}).getImageData(0,0,w,h).data,n=w*h,l=new Float32Array(n),a=new Float32Array(n),b=new Float32Array(n);
  for(let i=0;i<n;i++)l[i]=.3*d[i*4]+.59*d[i*4+1]+.11*d[i*4+2];
  for(let y=1;y<h-1;y++)for(let x=1;x<w-1;x++){const i=y*w+x;a[i]=Math.abs(l[i+1]-l[i-1]);b[i]=Math.abs(l[i+w]-l[i-w])}
  const r=Math.max(2,Math.round(Math.max(w,h)/12)),S=new Float64Array((w+1)*(h+1));
  for(let y=0;y<h;y++){let s=0;for(let x=0;x<w;x++){s+=a[y*w+x]+b[y*w+x];S[(y+1)*(w+1)+x+1]=S[y*(w+1)+x+1]+s}}
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const x0=Math.max(0,x-r),x1=Math.min(w,x+r+1),y0=Math.max(0,y-r),y1=Math.min(h,y+r+1),m=(S[y1*(w+1)+x1]-S[y0*(w+1)+x1]-S[y1*(w+1)+x0]+S[y0*(w+1)+x0])/((x1-x0)*(y1-y0)),i=y*w+x;a[i]=Math.min(3,a[i]/(m+6));b[i]=Math.min(3,b[i]/(m+6))}
  return {w,h,a,b}}
function nota(R,P,tx,ty,st=1){const x0=Math.max(1,tx+1),x1=Math.min(R.w-1,tx+P.w-1),y0=Math.max(1,ty+1),y1=Math.min(R.h-1,ty+P.h-1);if(x1<=x0||y1<=y0)return -1;
  const ar=(x1-x0)*(y1-y0)/Math.min(R.w*R.h,P.w*P.h);if(ar<.4)return -1;
  let n=0,sr=0,sp=0,rr=0,pp=0,rp=0;
  for(let y=y0;y<y1;y+=st)for(let x=x0,i=y*R.w+x0,j=(y-ty)*P.w+x0-tx;x<x1;x+=st,i+=st,j+=st){const u=R.a[i],v=P.a[j],p=R.b[i],q=P.b[j];n+=2;sr+=u+p;sp+=v+q;rr+=u*u+p*p;pp+=v*v+q*q;rp+=u*v+p*q}
  const D=(rr-sr*sr/n)*(pp-sp*sp/n);return D>0?(rp-sr*sp/n)/Math.sqrt(D)*Math.pow(Math.min(1,ar),.25):-1}
/* devolve {s,x,y}: onde o print cai no render, em pixels do render */
async function encaixa(P,R){const base=Math.max(R.width/P.width,R.height/P.height),base2=Math.min(R.width/P.width,R.height/P.height);
  const m=640/Math.max(P.width,P.height),Pm=m<1?corta(P,0,0,P.width,P.height,P.width*m,P.height*m):P,q=Pm.width/P.width;
  const nivel=t=>{const k=t/Math.max(R.width,R.height);return {k,R:bordas(corta(R,0,0,R.width,R.height,R.width*k,R.height*k))}};
  const map=(s,k)=>bordas(corta(Pm,0,0,Pm.width,Pm.height,P.width*s*k,P.height*s*k));
  let L=nivel(72),l=[];const lo=base2*.62,hi=base*1.7,N=Math.ceil(Math.log(hi/lo)/Math.log(1.035));
  for(let i=0;i<=N;i++){const s=lo*Math.pow(hi/lo,i/N),p=map(s,L.k);let best={v:-1};
    for(let y=-Math.round(p.h*.6);y<L.R.h-p.h*.4;y++)for(let x=-Math.round(p.w*.6);x<L.R.w-p.w*.4;x++){const v=nota(L.R,p,x,y);if(v>best.v)best={v,s,x:x/L.k,y:y/L.k}}
    if(best.v>0)l.push(best);if(i%4===0)await espera()}
  l.sort((a,b)=>b.v-a.v);l=l.slice(0,7);
  for(const [t,ds,ns,dx,st,fica] of [[180,.012,3,4,1,3],[420,.004,3,3,2,1],[900,.0012,3,3,3,1]]){L=nivel(t);const o=[];
    for(const c of l){let best={v:-1};for(let i=-ns;i<=ns;i++){const s=c.s*(1+i*ds),p=map(s,L.k),cx=(c.x+P.width*c.s/2)*L.k-p.w/2,cy=(c.y+P.height*c.s/2)*L.k-p.h/2;
        for(let y=-dx;y<=dx;y++)for(let x=-dx;x<=dx;x++){const X=Math.round(cx)+x,Y=Math.round(cy)+y,v=nota(L.R,p,X,Y,st);if(v>best.v)best={v,s,x:X/L.k,y:Y/L.k}}await espera()}if(best.v>0)o.push(best)}
    o.sort((a,b)=>b.v-a.v);if(!o.length)break;l=o.slice(0,fica)}
  return l[0]||{v:0,s:base,x:(R.width-P.width*base)/2,y:(R.height-P.height*base)/2}}
/* área que existe nos dois */
function comum(P,R,e){if(!P||!R){const u=R||P;return {x:0,y:0,w:u.width,h:u.height}}
  const x=Math.max(0,e.x),y=Math.max(0,e.y),X=Math.min(R.width,e.x+P.width*e.s),Y=Math.min(R.height,e.y+P.height*e.s);return X-x<40||Y-y<40?{x:0,y:0,w:R.width,h:R.height}:{x,y,w:X-x,h:Y-y}}
function janela(I,r,v){let w=I.w,h=w/r;if(h>I.h){h=I.h;w=h*r}w/=v.z;h/=v.z;
  const x=Math.min(I.x+I.w-w,Math.max(I.x,I.x+I.w*v.cx-w/2)),y=Math.min(I.y+I.h-h,Math.max(I.y,I.y+I.h*v.cy-h/2));return {x,y,w,h}}
/* E: estado {P,R,e,v,fmt,modo,cor,rot,marca} -> [{nome,cv}], k = escala da saída */
function monta(E,k=1){const {P,R,e,v}=E,n1=E.n1||'print',n2=E.n2||'render',dois=!!(P&&R),I=comum(P,R,e);let W=1080,H=E.fmt==='feed'?1350:1920,modo=dois?E.modo:'cheio';
  if(E.fmt==='inteiro'){W=Math.max(1080,Math.min(3840,Math.round(I.w/v.z)));H=Math.round(W*I.h/I.w);if(modo!=='dividido')modo='cheio'}
  const u=W/1080,st=E.fmt==='story',ys=E.fmt==='inteiro'?70*u:st?300:104,ym=E.fmt==='inteiro'?H-50*u:st?H-208:H-72;
  const pega=(q,j,w,h)=>q==='P'?(R?corta(P,(j.x-e.x)/e.s,(j.y-e.y)/e.s,j.w/e.s,j.h/e.s,w,h):corta(P,j.x,j.y,j.w,j.h,w,h)):corta(R,j.x,j.y,j.w,j.h,w,h);
  const tela=()=>{const c=novo(W*k,H*k);return c};
  const texto=(c,t,x,y,tam,cor,al='center')=>{const g=c.getContext('2d');const px=x*k,py=y*k,f=tam*k;g.font=`500 ${f}px "P Poppins",Poppins,sans-serif`;g.textAlign=al;g.textBaseline='middle';
    if(!cor){const lw=g.measureText(t).width+20*k,x0=Math.max(0,Math.round(px-lw/2)),y0=Math.max(0,Math.round(py-f)),d=g.getImageData(x0,y0,Math.max(1,Math.min(c.width-x0,Math.round(lw))),Math.max(1,Math.min(c.height-y0,Math.round(f*2)))).data;let s=0;for(let i=0;i<d.length;i+=16)s+=.3*d[i]+.59*d[i+1]+.11*d[i+2];cor=s/(d.length/16)>158?'#3e4d59':'#fff'}
    g.fillStyle=cor;g.fillText(t,px,py)};
  const marca=(c,cor)=>{if(E.marca)texto(c,'laís 3d',W/2,ym,32*u,cor)};
  if(modo==='cheio'){const j=janela(I,W/H,v);return [['P',n1,'1'],['R',n2,'2']].filter(([q])=>E[q]).map(([q,n,id])=>{const c=tela();c.getContext('2d').drawImage(pega(q,j,W*k,H*k),0,0);if(E.rot&&dois)texto(c,n,W/2,ys,38*u);marca(c);return {nome:id,cv:c,j}})}
  const c=tela(),g=c.getContext('2d');let J;
  if(modo==='dividido'){const j=J=janela(I,W/H,v),p=pega('P',j,W*k,H*k),m=Math.round(c.width/2);g.drawImage(pega('R',j,W*k,H*k),0,0);g.drawImage(p,0,0,m,c.height,0,0,m,c.height);g.fillStyle='#fff';const l=Math.max(1,Math.round(4*u*k));g.fillRect(m-l/2,0,l,c.height);if(E.rot){texto(c,n1,W/4,ys,38*u);texto(c,n2,W*3/4,ys,38*u)}if(E.marca)texto(c,'laís 3d',W*3/4,ym,32*u)}
  else if(modo==='pilha'){const j=J=janela(I,W/(H/2),v),h2=c.height/2;g.drawImage(pega('P',j,W*k,H/2*k),0,0);g.drawImage(pega('R',j,W*k,H/2*k),0,h2);g.fillStyle='#fff';const l=Math.max(1,Math.round(4*k));g.fillRect(0,h2-l/2,c.width,l);if(E.rot){texto(c,n1,W/2,ys,38);texto(c,n2,W/2,H/2+(st?84:70),38)}marca(c)}
  else{const cor=CORES[E.cor]||E.cor,esc=E.cor==='azul',tx=esc?'#f5f2ee':'#3e4d59',r=I.w/I.h,j=J=janela(I,r,v);g.fillStyle=cor;g.fillRect(0,0,c.width,c.height);
    const T=st?250:64,B=st?H-280:H-(E.marca?130:64),rt=E.rot?66:0;
    if(r>=.95){const gap=40;let w=W-(st?0:120),h=w/r;const max=(B-T-gap-rt*2)/2;if(h>max){h=max;w=h*r}const x=(W-w)/2;let y=T+(B-T-(h*2+gap+rt*2))/2;
      for(const q of ['P','R']){if(E.rot)texto(c,q==='P'?n1:n2,W/2,y+rt/2-6,34,tx);y+=rt;g.drawImage(pega(q,j,w*k,h*k),Math.round(x*k),Math.round(y*k));y+=h+gap}}
    else{const gap=20,mg=st?40:60;let w=(W-mg*2-gap)/2,h=w/r;const max=B-T-rt;if(h>max){h=max;w=h*r}const y=T+(B-T-h-rt)/2,x0=(W-w*2-gap)/2;
      ['P','R'].forEach((q,i)=>{const x=x0+i*(w+gap);if(E.rot)texto(c,q==='P'?n1:n2,x+w/2,y+rt/2-6,34,tx);g.drawImage(pega(q,j,w*k,h*k),Math.round(x*k),Math.round((y+rt)*k))})}
    marca(c,tx)}
  return [{nome:'par',cv:c,j:J}]}
/* quantos pixels de verdade o print tem para cada pixel da saída */
function nitidez(E){if(!E.P||!E.R)return 9;const o=monta(E,.05)[0],w=E.fmt==='inteiro'?Math.max(1080,Math.min(3840,o.j.w)):1080;return o.j.w/E.e.s/w}
return {abre,encaixa,comum,janela,monta,nitidez,corta,novo,CORES}})();
