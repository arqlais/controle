/* Motor de malha do gerador de blocos.
   Medidas em mm. X = largura, Y = profundidade (frente = y negativo), Z = altura.
   Cada peça vira { v:[[x,y,z]], f:[[i...]], ang } com faces anti-horárias vistas de fora. */
const Malha = (() => {
  const TX=typeof Textura!=='undefined'?Textura:require('./textura.js');
  const LT=typeof Letras!=='undefined'?Letras:require('./letras.js');
  let ULT=null; // mapa de textura da última malha de anéis
  const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]], add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]], mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k];
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2], cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const len=a=>Math.hypot(...a), norm=a=>{const l=len(a)||1;return mul(a,1/l)};
  const N=(x,d=0)=>{x=typeof x==='string'?parseFloat(x):x;return Number.isFinite(x)?x:d};
  const cl=(x,a,b)=>Math.max(a,Math.min(b,x));
  const Q=[{arco:2,volta:12,grade:8,curva:3,passo:260,K:[.82,.5,0],aba:1},{arco:3,volta:20,grade:19,curva:5,passo:95,K:[.94,.84,.68,.48,.25,0],aba:2},{arco:5,volta:32,grade:26,curva:8,passo:60,K:[.96,.9,.81,.7,.57,.43,.28,.13,0],aba:3}];

  const novell=(v,f)=>{let n=[0,0,0];for(let i=0;i<f.length;i++){const a=v[f[i]],b=v[f[(i+1)%f.length]];n[0]+=(a[1]-b[1])*(a[2]+b[2]);n[1]+=(a[2]-b[2])*(a[0]+b[0]);n[2]+=(a[0]-b[0])*(a[1]+b[1])}return n};

  // junta vértices repetidos, descarta faces degeneradas, triangula quads não planos
  // Mapa por face: {w:1 = dá a volta na peça (a de 0 a 1, b em mm) | 0 = plano (mm)}, com um par por vértice.
  function fechar(v,f,ang=50){
    const T=ULT&&ULT.v===v?ULT:null;
    const map=new Map(),nv=[],idx=v.map(p=>{const k=p.map(c=>Math.round(c/0.06)).join();if(!map.has(k)){map.set(k,nv.length);nv.push(p.map(c=>+c.toFixed(4)))}return map.get(k)});
    const nf=[],nt=[],por=(r,c,w)=>{nf.push(r);nt.push(c?{w,c}:null)};
    f.forEach((g,gi)=>{
      const o=T&&T.t[gi],r=[],c=[];g.forEach((i,k)=>{const j=idx[i];if(r[r.length-1]!==j){r.push(j);if(o)c.push(o.c[k])}});
      while(r.length>1&&r[0]===r[r.length-1]){r.pop();c.pop()}
      if(r.length<3||new Set(r).size<r.length)return;
      const n=novell(nv,r);if(len(n)<1e-4)return;const C=o?c:null,w=o?o.w:0;
      if(r.length===4){const u=norm(n);const d=r.map(i=>dot(u,nv[i]));
        if(Math.max(...d)-Math.min(...d)>0.012){
          const d1=len(sub(nv[r[0]],nv[r[2]])),d2=len(sub(nv[r[1]],nv[r[3]]));
          (d1<=d2?[[0,1,2],[0,2,3]]:[[0,1,3],[1,2,3]]).forEach(q=>{const a=q.map(i=>r[i]);if(len(novell(nv,a))>1e-4)por(a,C&&q.map(i=>C[i]),w)});return}}
      por(r,C,w);
    });
    let vol=0;for(const g of nf)for(let i=1;i<g.length-1;i++)vol+=dot(nv[g[0]],cross(nv[g[i]],nv[g[i+1]]));
    if(vol<0){nf.forEach(g=>g.reverse());nt.forEach(c=>c&&c.c.reverse())}
    return {v:nv,f:nf,ang,t:nt,P:T?T.P:0};
  }
  // pontas arredondadas: abre a estampa a partir do polo, medindo a distância real, em vez de espremer tudo num ponto
  function abrirPolos(R,ate,de){const T=ULT.t,n=R[0].length,N0=R.length;
    const faz=(idx)=>{const o=R[idx[0]],c=o.reduce((a,p)=>add(a,mul(p,1/n)),[0,0,0]),fim=R[idx[idx.length-1]],cf=fim.reduce((a,p)=>add(a,mul(p,1/n)),[0,0,0]),e1=norm(sub(fim[0],cf)),k=fim[Math.round(n/4)%n],x=sub(k,cf),e2=norm(sub(x,mul(e1,dot(x,e1))));
      const ar=new Array(n).fill(0),D=fim.map(p=>{const q=sub(p,cf);return Math.atan2(dot(q,e2),dot(q,e1))}),P={};P[idx[0]]=o.map((p,j)=>{const r=len(sub(p,c));return[r*Math.cos(D[j]),r*Math.sin(D[j])]});for(let j=0;j<n;j++)ar[j]=len(sub(o[j],c));
      for(let i=1;i<idx.length;i++){P[idx[i]]=R[idx[i]].map((p,j)=>{ar[j]+=len(sub(p,R[idx[i-1]][j]));return[ar[j]*Math.cos(D[j]),ar[j]*Math.sin(D[j])]})}return P};
    const poe=(P,i)=>{for(let j=0;j<n;j++){const k=(j+1)%n;T[i*n+j]={w:0,c:[P[i][j],P[i][k],P[i+1][k],P[i+1][j]]}}};
    const a=faz([...Array(ate+1).keys()]);for(let i=0;i<ate;i++)poe(a,i);const b=faz([...Array(N0-de).keys()].map(i=>N0-1-i));for(let i=de;i<N0-1;i++)poe(b,i)}
  // a estampa do topo desce pela frente sem quebrar
  function casar(m){let me=null;const lado=new Map();m.f.forEach((g,i)=>{const t=m.t[i];if(t&&t.w)g.forEach((a,k)=>lado.set(a,t.c[k]))});m.f.forEach((g,i)=>{const t=m.t[i];if(!t||t.w)return;if(norm(novell(m.v,g))[2]<.5)return;g.forEach(a=>{const l=lado.get(a),p=m.v[a];if(l&&p[1]<0&&(!me||Math.abs(p[0])+p[1]*.5<me.n))me={n:Math.abs(p[0])+p[1]*.5,l,p}})});if(me&&m.P){m.a0=me.l[0]-me.p[0]/m.P;m.b0=me.l[1]-me.p[1]}}
  // mapa plano pelo eixo dominante de cada face (fio = eixo em que corre o veio)
  function plano(m,teste,fio,eixo){m.f.forEach((g,i)=>{const n=norm(novell(m.v,g)),a=n.map(Math.abs);if(teste&&!teste(n)&&m.t[i])return;
    const k=eixo!=null?eixo:a[2]>=a[0]&&a[2]>=a[1]?2:a[1]>=a[0]?1:0;let e=[0,1,2].filter(x=>x!==k);if(fio===e[0])e=[e[1],e[0]];m.t[i]={w:0,c:g.map(j=>[m.v[j][e[0]],m.v[j][e[1]]])}});return m}
  const uvFace=(m,i,tw,th,voltas)=>{const t=m.t[i];if(!t)return null;if(m.uno)return t.c;
    if(t.w){const K=voltas||Math.max(1,Math.round(m.P/(m.sw?th:tw)));return m.sw?t.c.map(c=>[c[1]/tw,c[0]*K]):m.a0!=null?t.c.map(c=>[(c[0]-m.a0)*K+.5,(c[1]-m.b0)/th+.5]):t.c.map(c=>[c[0]*K,c[1]/th])}
    return t.c.map(c=>[c[0]/tw+.5,c[1]/th+.5])};

  const catmull=(p,m,fech)=>{const n=p.length;if(n<3||m<2)return p;const o=[],g=i=>fech?p[(i+n)%n]:p[cl(i,0,n-1)];
    for(let i=0;i<(fech?n:n-1);i++){const a=g(i-1),b=g(i),c=g(i+1),d=g(i+2);
      for(let k=0;k<m;k++){const t=k/m;o.push(b.map((_,j)=>.5*(2*b[j]+(c[j]-a[j])*t+(2*a[j]-5*b[j]+4*c[j]-d[j])*t*t+(3*b[j]-a[j]-3*c[j]+d[j])*t**3)))}}
    if(!fech)o.push(p[n-1]);return o};

  // arredonda cantos de um caminho 3D (r por ponto)
  function dobrar(P,R,fech,s){
    const n=P.length,o=[];
    for(let i=0;i<n;i++){
      if(!fech&&(i===0||i===n-1)){o.push(P[i]);continue}
      const A=P[(i-1+n)%n],B=P[i],C=P[(i+1)%n],r=R(i),a=sub(A,B),b=sub(C,B),la=len(a),lb=len(b);
      const u=norm(a),w=norm(b),th=Math.PI-Math.acos(cl(dot(u,w),-1,1));
      if(!(r>0)||th<.02||th>3.1){o.push(B);continue}
      const t=Math.min(r*Math.tan(th/2),la*.499,lb*.499),rr=t/Math.tan(th/2);
      const ct=add(B,mul(norm(add(u,w)),rr/Math.cos(th/2))),n0=norm(sub(add(B,mul(u,t)),ct)),n1=norm(sub(add(B,mul(w,t)),ct));
      const k=Math.max(1,Math.ceil(s*(rr>300?3.2:rr>160?2.5:rr>100?1.8:rr>45?1.3:1)*th/(Math.PI/2)-.01));
      for(let j=0;j<=k;j++){const x=j/k,q=Math.sin(th);const e=add(mul(n0,Math.sin((1-x)*th)/q),mul(n1,Math.sin(x*th)/q)),p=add(ct,mul(e,rr));p.e=e;p.r=rr;o.push(p)}
    }
    return o.filter((p,i)=>i===0||len(sub(p,o[i-1]))>.05);
  }

  const aneis=(rings,fech,capA,capB)=>{const v=[],f=[],t=[],n=rings[0].length,m=rings.length;rings.forEach(r=>v.push(...r));
    let P=0,fr=null;for(const r of rings){const a=[0];for(let j=0;j<n;j++)a.push(a[j]+len(sub(r[(j+1)%n],r[j])));if(a[n]>P){P=a[n];fr=a}}fr=fr?fr.map(x=>x/(P||1)):[];
    let b0=0;for(let i=0;i<(fech?m:m-1);i++){const a=i*n,k2=(i+1)%m,b=k2*n;let d=0;for(let j=0;j<n;j++)d+=len(sub(rings[k2][j],rings[i][j]));const b1=b0+d/n;
      for(let j=0;j<n;j++){const k=(j+1)%n;f.push([a+j,a+k,b+k,b+j]);t.push({w:1,c:[[fr[j],b0],[fr[j+1],b0],[fr[j+1],b1],[fr[j],b1]]})}b0=b1}
    const cap=q=>{f.push(q);t.push({w:0,c:q.map(i=>[v[i][0],v[i][1]])})};
    if(!fech&&capA)cap([...Array(n).keys()].reverse());
    if(!fech&&capB)cap([...Array(n).keys()].map(j=>(m-1)*n+j));
    ULT={v,t,P};return [v,f]};

  const area2=p=>p.reduce((s,a,i)=>{const b=p[(i+1)%p.length];return s+a[0]*b[1]-a[1]*b[0]},0);
  // contorno 2D: pontos [x,y,raio?]
  function contorno(pts,raio,borda,suave,s,m){
    pts=pts.map(p=>[N(p[0]),N(p[1]),N(p[2],raio)]);
    if(area2(pts)<0)pts.reverse();
    if(suave)return catmull(pts.map(p=>[p[0],p[1]]),m,true);
    const n=pts.length;
    return dobrar(pts.map(p=>[p[0],p[1],0]),i=>{const a=pts[(i-1+n)%n],b=pts[i],c=pts[(i+1)%n];
      const conv=(b[0]-a[0])*(c[1]-b[1])-(b[1]-a[1])*(c[0]-b[0])>0;return conv?Math.max(b[2],borda):b[2]},true,s).map(p=>{const z=[p[0],p[1]];z.e=p.e;z.r=p.r;return z});
  }
  function recuar(P){const n=P.length;return P.map((b,i)=>{const a=P[(i-1+n)%n],c=P[(i+1)%n];
    const e1=norm([b[0]-a[0],b[1]-a[1],0]),e2=norm([c[0]-b[0],c[1]-b[1],0]);
    if(b.e){const g=(e1[0]*e2[1]-e1[1]*e2[0])>=0?-1:1;return [b.e[0]*g,b.e[1]*g]}
    const n1=[-e1[1],e1[0]],n2=[-e2[1],e2[0]],k=1+n1[0]*n2[0]+n1[1]*n2[1];
    return k<.15?[0,0]:[(n1[0]+n2[0])/k,(n1[1]+n2[1])/k]})}

  // ondulação suave e contínua, em função da posição em mm
  const onda=(x,y,s=0)=>(Math.sin(x/137+s*1.7)*Math.cos(y/118-s)+.55*Math.sin(x/71-y/83+s*2.3)+.3*Math.cos(x/47+y/59+s))/1.5;
  const sorte=(i,s)=>{const a=Math.sin(i*91.7+s*47.3+3.1)*43758.5453;return a-Math.floor(a)};
  // perfil de uma prega: vale estreito com a sobra de tecido formando um rolinho ao lado
  const prega=(b,s)=>-Math.exp(-((b/s)**2))+.75*Math.exp(-(((b-1.75*s)/(1.15*s))**2));
  function placa(pts,h,o,q,em){
    let borda=cl(N(o.borda),0,h*.499);const bar=N(o.barriga),am=N(o.amassado),sm=N(o.semente),mole=bar||am;
    const s=borda&&borda<2?1:q.arco+(mole?1:0);let P=contorno(pts,N(o.raio),borda,o.suave,q.arco,q.curva);
    if(mole){const S=[];P.forEach((a,i)=>{S.push(a);const b=P[(i+1)%P.length],l=Math.hypot(b[0]-a[0],b[1]-a[1]),k=Math.min(60,Math.ceil(l/q.passo));for(let j=1;j<k;j++)S.push([a[0]+(b[0]-a[0])*j/k,a[1]+(b[1]-a[1])*j/k])});P=S}
    const I=recuar(P);P.forEach((p,i)=>{if(p.r&&I[i][0]*p.e[0]+I[i][1]*p.e[1]<0)borda=Math.min(borda,p.r)});
    const xs=P.map(p=>p[0]),ys=P.map(p=>p[1]),c=[(Math.min(...xs)+Math.max(...xs))/2,(Math.min(...ys)+Math.max(...ys))/2];
    // pregas que nascem na borda, descem pela lateral e somem em direção ao meio
    const sg=Math.max(40,q.passo*.52),PG=[];
    if(am){const per=P.reduce((a,p,i)=>{const b=P[(i+1)%P.length];return a+Math.hypot(b[0]-p[0],b[1]-p[1])},0),n=cl(Math.round(per/430),3,14);
      for(let i=0;i<n;i++){const j=Math.floor((i+.15+.7*sorte(i,sm))/n*P.length)%P.length,g=(sorte(i,sm+5)-.5)*1.1,ix=I[j][0],iy=I[j][1],l=Math.hypot(ix,iy)||1,dx=(ix*Math.cos(g)-iy*Math.sin(g))/l,dy=(ix*Math.sin(g)+iy*Math.cos(g))/l;
        PG.push([P[j][0],P[j][1],dx,dy,(.28+.3*sorte(i,sm+9))*Math.min(700,Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)),.6+.7*sorte(i,sm+2),sorte(i,sm+7)<.5?-1:1])}}
    const pregas=(x,y)=>{let r=0;for(const g of PG){const u=x-g[0],w=y-g[1],a=u*g[2]+w*g[3];if(a<-60||a>g[4])continue;const b=(u*-g[3]+w*g[2]+.09*g[4]*Math.sin(a/g[4]*2.6))*g[6];if(Math.abs(b)>sg*5)continue;r+=g[5]*prega(b,sg)*Math.cos(Math.max(0,a)/g[4]*Math.PI/2)}return r*am*1.7};
    const anel=(d,z)=>{const f=Math.sin(Math.PI*cl(z/h,0,1));return P.map((p,i)=>{const e=d-(mole?bar*f+am*.6*f*onda(p[0]+z,p[1]-z,sm+3)+f*.8*pregas(p[0],p[1]):0);return [p[0]+I[i][0]*e,p[1]+I[i][1]*e,z]})};
    if(em!=null){const z=cl(em,0,h),b=z<borda?borda-Math.sqrt(Math.max(0,borda**2-(borda-z)**2)):z>h-borda?borda-Math.sqrt(Math.max(0,borda**2-(z-h+borda)**2)):0;return varrer(anel(b,z),circulo(N(o.raioFio,2.5),6),true,65)}
    const tampa=(k,z0,b,sg)=>P.map((p,i)=>{const x=c[0]+(p[0]+I[i][0]*borda-c[0])*k,y=c[1]+(p[1]+I[i][1]*borda-c[1])*k;return [x,y,z0+sg*(b*(1-k**(mole?2.6:2))+(mole?am*onda(x,y,sm)*(1-k**8)+pregas(x,y)*(1-k**22):0))]});
    const R=[],bt=N(o.bojo),bb=N(o.bojoBase),K=mole?q.K:[.72,.4,0];
    if(o.furos&&o.furos.length&&o.triang){
      const H=o.furos.map(g=>{const w=N(g.w,10)/2,d=N(g.d,N(g.w,10))/2,x=N(g.x),y=N(g.y);return contorno([[x-w,y-d],[x+w,y-d],[x+w,y+d],[x-w,y+d]],Math.min(N(g.r),w,d),0,false,q.arco,1).reverse()});
      const all=[P,...H],flat=all.flat(),n=flat.length,v=[...flat.map(p=>[p[0],p[1],0]),...flat.map(p=>[p[0],p[1],h])],f=[];
      o.triang(P,H).forEach(t=>{const w=(flat[t[1]][0]-flat[t[0]][0])*(flat[t[2]][1]-flat[t[0]][1])-(flat[t[1]][1]-flat[t[0]][1])*(flat[t[2]][0]-flat[t[0]][0]);if(w<0)t=[t[0],t[2],t[1]];f.push(t.map(i=>i+n),[...t].reverse())});
      let b=0;for(const r of all){const m=r.length;for(let j=0;j<m;j++){const k=(j+1)%m;f.push([b+j,b+k,b+k+n,b+j+n])}b+=m}
      return fechar(v,f);
    }
    if(bb)for(const k of [.72,.4,0].reverse())R.push(P.map((p,i)=>[c[0]+(p[0]+I[i][0]*borda-c[0])*k,c[1]+(p[1]+I[i][1]*borda-c[1])*k,-bb*(1-k*k)]));
    if(borda)for(let j=0;j<=s;j++){const a=j/s*Math.PI/2;R.push(anel(borda*(1-Math.sin(a)),borda*(1-Math.cos(a))))}else R.push(anel(0,0));
    if(mole)for(let j=1;j<=q.aba;j++)R.push(anel(0,borda+(h-2*borda)*j/(q.aba+1)));
    if(borda)for(let j=s;j>=0;j--){const a=j/s*Math.PI/2;R.push(anel(borda*(1-Math.sin(a)),h-borda*(1-Math.cos(a))))}else R.push(anel(0,h));
    if(bt||am)for(const k of K)R.push(tampa(k,h,bt,1));
    return fechar(...aneis(R,false,!bb,!(bt||am)),mole&&borda>8?80:50);
  }
  const ret=(w,d)=>[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]];

  function torno(p,q){
    let P=(p.perfil||[[50,0],[50,100]]).map(a=>[Math.max(0,N(a[0])),N(a[1]),N(a[2])]);
    if(p.suave)P=catmull(P,q.curva,false).map(a=>[Math.max(0,a[0]),a[1],a[2]]);
    if(p.ranhuras&&p.ranhuras.giro){const S=[];P.forEach((a,i)=>{S.push(a);const b=P[i+1];if(!b)return;const k=Math.ceil(Math.abs(b[1]-a[1])/[45,24,15][q.i]);for(let j=1;j<k;j++)S.push(a.map((c,x)=>c+(b[x]-c)*j/k))});P=S}
    if(p.mapa==='polar'){const S=[];P.forEach((a,i)=>{const b=P[i+1];S.push(a);if(b&&Math.min(a[0],b[0])<.5&&Math.max(a[0],b[0])>30){const z=a[0]<b[0]?[.04,.18,.4,.7]:[.3,.6,.82,.96];for(const k of z)S.push([a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k,0])}});P=S} // raios retos até o centro
    const rm=Math.max(...P.map(a=>a[0])),n=p.voltas||(rm<8?Math.min(10,q.volta):rm<40?Math.min(20,q.volta):Math.round(q.volta*(rm>=380?2.6:rm>=170?2:1.35)/4)*4);
    const e=N(p.espessura);let fech=false;
    if(e>0){const top=P[P.length-1],bot=P[0],I=P.map(a=>[Math.max(0,a[0]-e),a[1],a[2]]).reverse();
      if(p.aberto==='ambos'){P=[...P,...I];fech=true}
      else{const lim=bot[1]+e;P=[...P,...I.filter(a=>a[1]>lim+.1)];const u=P[P.length-1];P.push([Math.max(0,u[0]),lim],[0,lim]);if(bot[0]>0)P.unshift([0,bot[1]])}
    }
    const rg=p.ranhuras,ng=rg?Math.max(3,Math.round(N(rg.n,60))):0,od=p.onda,on=od?Math.round(N(od.n,9)):0,os=od?N(od.semente):0,nn=rg?ng*Math.max([2,4,6][q.i],ng<13?[8,14,18][q.i]:0,2*Math.round(n/ng/2)):od?Math.max(n,on*[6,10,14][q.i]):n,gz=rg?N(rg.giro)*Math.PI/180/Math.max(1,P[P.length-1][1]-P[0][1]):0,z00=P[0][1],pf=rg?N(rg.prof,4):0,z0=rg&&rg.z?N(rg.z[0]):-1e9,z1=rg&&rg.z?N(rg.z[1]):1e9;
    const R=P.map(a=>[...Array(nn).keys()].map(i=>{const t=i/nn*2*Math.PI;if(od&&a[2]){const w=Math.sin(on*t+os+.9*Math.sin(2*t+os)+.5*Math.sin(5*t+os*2)),r=Math.max(a[0]*.35,a[0]+a[2]*(w+.35*Math.sin(3*t+os)));return[r*Math.cos(t),r*Math.sin(t),a[1]+a[2]*.42*Math.sin(2*t+os*1.7)+a[2]*.16*w]}const k=rg&&a[0]>pf*(ng<12?1.2:3)&&a[1]>=z0&&a[1]<=z1?pf*(1-Math.abs(Math.sin((t+gz*(a[1]-z00))*ng/2)))*Math.min(1,a[0]/60):0,r=a[0]-k;return [r*Math.cos(t),r*Math.sin(t),a[1]]}));
    if(p.oval||p.arco){const ov=N(p.oval,1),z0=Math.min(...P.map(a=>a[1])),H=Math.max(1,Math.max(...P.map(a=>a[1]))-z0);for(const r of R)for(const v of r){v[1]*=ov;v[2]+=N(p.arco)*(1-(v[0]/rm)**2)*(1-(v[2]-z0)/H)**1.5}}
    return fechar(...aneis(R,fech,P[0][0]>0,P[P.length-1][0]>0));
  }

  function varrer(C,sec,fech,ang){
    const n=C.length,seg=i=>norm(sub(C[(i+1)%n],C[i]));
    const d0=seg(0);let z=Math.abs(d0[2])>.95?[0,1,0]:[0,0,1];
    let h=norm(sub(z,mul(d0,dot(z,d0)))),w=cross(d0,h);
    const plano=(pts,d,o,nn)=>pts.map(p=>{const k=dot(d,nn);return Math.abs(k)<.08?p:add(p,mul(d,dot(sub(o,p),nn)/k))});
    let ring=sec.map(s=>add(C[0],add(mul(w,s[0]),mul(h,s[1]))));
    if(fech){const t=norm(add(seg(n-1),d0));ring=plano(ring,d0,C[0],t)}
    const R=[ring];
    for(let i=1;i<n;i++){const d=seg(i-1),t=(!fech&&i===n-1)?d:norm(add(d,seg(i)));ring=plano(ring,d,C[i],t);R.push(ring)}
    return fechar(...aneis(R,fech,true,true),ang);
  }
  const circulo=(r,n)=>[...Array(n).keys()].map(i=>{const t=(i+.5)/n*2*Math.PI;return [r*Math.cos(t),r*Math.sin(t)]});
  function tubo(p,q){
    let C=(p.caminho||[]).map(a=>[N(a[0]),N(a[1]),N(a[2])]);if(C.length<2)throw Error('caminho curto');
    const fech=!!p.fechado&&C.length>2;
    C=p.suave?catmull(C,q.curva,fech):dobrar(C,i=>N((p.caminho[i]||[])[3],N(p.dobra)),fech,q.arco+1);
    if(fech&&len(sub(C[0],C[C.length-1]))<.05)C.pop();
    if(Array.isArray(p.secao)){const [a,b]=p.secao.map(x=>N(x,10));const s=contorno(ret(a,b),Math.min(N(p.raioSecao),a/2.01,b/2.01),0,false,q.arco,1);return varrer(C,s,fech,50)}
    const r=N(p.raio,10),n=r<8?6:r<20?Math.min(12,Math.max(8,q.volta-4)):Math.min(20,q.volta);
    return varrer(C,circulo(r,n),fech,n<8?65:50);
  }

  function loft(p,q){
    let S=(p.secoes||[]).map(s=>[N(s.z),N(s.w,10),N(s.d,N(s.w,10)),N(s.r),N(s.x),N(s.y)]);if(S.length<2)throw Error('poucas seções');
    S.sort((a,b)=>a[0]-b[0]);if(p.suave)S=catmull(S,q.curva,false);
    const s=q.arco+(S.some(a=>a[3]>=Math.min(a[1],a[2])*.4)?1:0);
    const an=(a,e=0)=>{const w=Math.max(.2,a[1]-2*e)/2,d=Math.max(.2,a[2]-2*e)/2,r=cl(a[3]-e,0,Math.min(w,d)),o=[];
      [[1,-1,-90],[1,1,0],[-1,1,90],[-1,-1,180]].forEach(([sx,sy,g])=>{for(let j=0;j<=s;j++){const t=(g+j/s*90)*Math.PI/180;o.push([a[4]+sx*(w-r)+r*Math.cos(t),a[5]+sy*(d-r)+r*Math.sin(t),a[0]])}});return o};
    const e=N(p.espessura);
    if(e>0){const f=S.map(a=>an(a)),i=S.map(a=>an(a,e)).reverse();
      if(p.aberto==='ambos')return fechar(...aneis([...f,...i],true));
      const z=S[0][0]+e,g=i.filter(r=>r[0][2]>z+.1),u=g[g.length-1];return fechar(...aneis([...f,...g,u.map(a=>[a[0],a[1],z])],false,true,true))}
    return fechar(...aneis(S.map(a=>an(a)),false,true,true));
  }

  // almofada em pé: largura em X, espessura em Y, altura em Z. Enchimento, repuxo na costura e peso para baixo.
  function superficie(p){
    const w=N(p.w,450)/2,h=N(p.h,N(p.w,450))/2,T=N(p.d,140),lat=cl(N(p.lateral,T*.35),2,T),am=N(p.amassado,5),sd=N(p.semente)*2.1,c=N(p.cintura),a=cl(N(p.canto,.1),0,.2),ap=N(p.passoDobra,.06);
    // dobras: quatro partindo dos cantos e outras da costura, por face
    const DB=[-1,1].map(s=>{const L=[],r=(i,k)=>sorte(i+(s>0?40:0),sd+k);
      [[-1,-1],[1,-1],[1,1],[-1,1]].forEach(([x,y],i)=>L.push([x*.84,y*.84,Math.atan2(-y,-x)+(r(i,1)-.5)*.7,.5+.4*r(i,2),.8+.5*r(i,3),r(i,4)<.5?-1:1]));
      for(let i=4;i<9;i++){const e=Math.floor(r(i,1)*4),v=(r(i,2)-.5)*1.3,[x,y,g]=[[v,-.93,Math.PI/2],[.93,v,Math.PI],[v,.93,-Math.PI/2],[-.93,v,0]][e];L.push([x,y,g+(r(i,3)-.5)*.9,.35+.45*r(i,4),.5+.5*r(i,5),r(i,6)<.5?-1:1])}
      return L.map(d=>[d[0],d[1],Math.cos(d[2]),Math.sin(d[2]),...d.slice(3)])});
    const dobras=(u,t,s)=>{let o=0;for(const d of DB[s>0?1:0]){const x=u-d[0],y=t-d[1],l=x*d[2]+y*d[3];if(l<-.1||l>d[4])continue;const b=(y*d[2]-x*d[3]+.07*Math.sin(l/d[4]*3))*d[6];o+=d[5]*prega(b,ap)*Math.sin(Math.PI*cl((l+.1)/(d[4]+.1),0,1)**.62)}return o*(1-u**12)*(1-t**12)};
    const g=(e,x)=>Math.exp(-((((1-Math.abs(e))-.17)/.13)**2))*x,S=(u,t,s)=>{
      const b=Math.max(0,(1-u**4)*(1-t**4))**.47;
      const x=u*w*(1-c/w*(1-t*t)*u*u-a*t**6)+am*.45*Math.sin(t*4.2+sd)*u*u,z=h+t*h*(1-c/h*(1-u*u)*t*t-a*u**6)-h*.035*(1-u*u)*Math.max(0,t)**3+am*.45*Math.sin(u*4.6+sd*1.3)*t*t;
      const dob=g(t,Math.sin(u*10.5+sd+t)*(1-u**6))+g(u,Math.sin(t*9.5-sd+u)*(1-t**6)),lar=Math.sin(u*2.7+sd+s)*Math.cos(t*2.9-sd);
      return [x,s*(lat/2+(T-lat)/2*b*(1-.15*t)+am*(dob*.6+lar*.6*b+dobras(u,t,s)*1.05)),z]};
    return {S,lat};
  }
  function almofada(p,q){
    const {S,lat}=superficie({...p,passoDobra:Math.max(.055,.95/q.grade)}),m=q.grade,v=[],f=[],G=[...Array(m+1).keys()].map(i=>{const x=i/m*2-1;return Math.sign(x)*(1-(1-Math.abs(x))**1.35)});
    for(const s of [-1,1])for(const t of G)for(const u of G)v.push(S(u,t,s));
    const n=m+1,o=n*n;
    for(let j=0;j<m;j++)for(let i=0;i<m;i++){const a=j*n+i;f.push([a,a+1,a+n+1,a+n],[o+a+1,o+a,o+a+n,o+a+n+1])}
    const B=[];for(let i=0;i<m;i++)B.push(i);for(let j=0;j<m;j++)B.push(j*n+m);for(let i=m;i>0;i--)B.push(m*n+i);for(let j=m;j>0;j--)B.push(j*n);
    // faixa lateral abaulada entre as duas costuras
    const R=[B];for(let r=1;r<=q.aba+1;r++){if(r>q.aba){R.push(B.map(a=>a+o));break}
      const k=r/(q.aba+1);R.push(B.map(a=>{const u=G[a%n],t=G[Math.floor(a/n)],A=v[a],C=v[a+o],e=norm([Math.abs(u)>.999?Math.sign(u):0,0,Math.abs(t)>.999?Math.sign(t):0]),g=lat*.17*Math.sin(Math.PI*k);v.push([A[0]+(C[0]-A[0])*k+e[0]*g,A[1]+(C[1]-A[1])*k,A[2]+(C[2]-A[2])*k+e[2]*g]);return v.length-1}))}
    for(let r=0;r<R.length-1;r++)B.forEach((_,k)=>{const l=(k+1)%B.length;f.push([R[r][l],R[r][k],R[r+1][k],R[r+1][l]])});
    return fechar(v,f,85);
  }
  // vivo/debrum: cordões na costura de uma almofada de mesmas medidas
  function vivo(p,q){
    const {S}=superficie(p),m=q.grade,C=[];
    const L=(a,b)=>{for(let i=0;i<m;i++){const x=i/m*2-1,t=(Math.sign(x)*(1-(1-Math.abs(x))**1.35)+1)/2;C.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t])}};
    L([-1,-1],[1,-1]);L([1,-1],[1,1]);L([1,1],[-1,1]);L([-1,1],[-1,-1]);
    const r=N(p.raio,3),um=s=>varrer(C.map(([u,t])=>{const a=S(u,t,1),b=S(u,t,-1),e=norm([Math.abs(u)>.999?Math.sign(u):0,0,Math.abs(t)>.999?Math.sign(t):0]),q=s?(s>0?a:b):a.map((x,i)=>(x+b[i])/2);return add(q,[e[0]*r*.75,s*r*.55,e[2]*r*.75])}),circulo(r,q.grade<10?4:6),true,95);
    if(p.unico)return um(0);const a=um(-1),b=um(1);
    return {v:[...a.v,...b.v],f:[...a.f,...b.f.map(g=>g.map(i=>i+a.v.length))],ang:95,t:[...a.t,...b.t],P:a.P};
  }

  // pregas numa superfície desenrolada (a = comprimento, b = volta), em mm
  function pregasTubo(am,sd,comp,volta,n,sg){
    const G=[...Array(n).keys()].map(i=>({a:comp*(i<n*.5?(i%2?1-.17*sorte(i,sd):.17*sorte(i,sd)):sorte(i,sd)),b:volta*sorte(i,sd+1),g:(sorte(i,sd+2)-.5)*1.3,l:volta*(.13+.16*sorte(i,sd+3)),f:.45+.6*sorte(i,sd+4),s:sorte(i,sd+5)<.5?-1:1}));
    return (a,b)=>{let r=0;for(const k of G){let y=b-k.b;y-=volta*Math.round(y/volta);const x=a-k.a,c=Math.cos(k.g),z=Math.sin(k.g),l=y*c+x*z;if(Math.abs(l)>k.l)continue;const w=(x*c-y*z+.12*k.l*Math.sin(l/k.l*1.8))*k.s;if(Math.abs(w)<sg*5)r+=k.f*prega(w,sg)*Math.cos(l/k.l*Math.PI/2)}return r*am}}
  // rolo estofado: caminho curvo com raio variável e pontas redondas
  function rolo(p,q){
    let C=(p.caminho||[]).map(a=>[N(a[0]),N(a[1]),N(a[2]),N(a[3],N(p.raio,120)),N(a[4],N(a[3],N(p.raio,120)))]);if(C.length<2)throw Error('caminho curto');
    if(C.length>2)C=catmull(C,24,false);
    const am=N(p.amassado,4),sd=N(p.semente)*3.3,ach=N(p.achatado,1),pt=cl(N(p.ponta,1),.2,1.5),L=[0];for(let i=1;i<C.length;i++)L.push(L[i-1]+len(sub(C[i],C[i-1])));
    const tot=L[L.length-1],rq=C.reduce((a,c)=>a+c[3],0)/C.length,m=Math.max(3,Math.min(90,Math.round(tot/Math.min([95,42,27][q.i],rq*[1.3,.62,.42][q.i])))),S=[];
    for(let k=0;k<=m;k++){const x=tot*k/m;let i=1;while(i<L.length-1&&L[i]<x)i++;const u=(x-L[i-1])/((L[i]-L[i-1])||1);S.push(C[i].map((c,j)=>C[i-1][j]+(c-C[i-1][j])*u))}
    const pos=S.map(c=>c.slice(0,3)),tg=pos.map((_,i)=>norm(sub(pos[Math.min(m,i+1)],pos[Math.max(0,i-1)]))),n=[16,34,48][q.i],e=[3,7,10][q.i];
    const rm=S.reduce((a,c)=>a+c[3],0)/S.length,volta=2*Math.PI*rm,F=pregasTubo(am*1.1,sd,tot+2*rm,volta,Math.round(10+tot/60),Math.max(16,[60,24,17][q.i])),R=[];
    let HH=null;if(tg.some(d=>Math.abs(d[2])>.9)){const hz=d=>norm(sub([0,0,1],mul(d,d[2])));let b=0;tg.forEach((d,i)=>{if(Math.abs(d[2])<Math.abs(tg[b][2]))b=i});HH=[];HH[b]=hz(tg[b]);const leva=(i,j)=>{const h=HH[i],x=sub(h,mul(tg[j],dot(h,tg[j])));HH[j]=norm(x)};for(let i=b+1;i<=m;i++)leva(i-1,i);for(let i=b-1;i>=0;i--)leva(i+1,i)}
    const anel=(c,d,r,k,a,rv=r)=>{let h;if(HH)h=HH[Math.max(0,tg.indexOf(d))];else{h=norm(sub([0,0,1],mul(d,d[2])));if(Math.abs(d[2])>.95)h=[0,1,0]}const w=cross(d,h),o=[];
      for(let j=0;j<n;j++){const g=j/n*2*Math.PI,co=Math.cos(g),si=Math.sin(g),dv=k*(F(a,j/n*volta)+am*.55*Math.sin(a/83+sd+2*si)*Math.cos(g*2+a/120));o.push(add(c,add(mul(w,co*(r*ach+dv)),mul(h,si*(rv+dv)))))}return o};
    for(let j=0;j<=e;j++){const g=j/e*Math.PI/2,r=S[0][3];R.push(anel(sub(pos[0],mul(tg[0],r*pt*Math.cos(g))),tg[0],r*Math.sin(g),Math.sin(g),rm*(1-Math.cos(g)),S[0][4]*Math.sin(g)))}
    for(let i=1;i<m;i++)R.push(anel(pos[i],tg[i],S[i][3],1,rm+tot*i/m,S[i][4]));
    for(let j=e;j>=0;j--){const g=j/e*Math.PI/2,r=S[m][3];R.push(anel(add(pos[m],mul(tg[m],r*pt*Math.cos(g))),tg[m],r*Math.sin(g),Math.sin(g),rm+tot+rm*Math.cos(g),S[m][4]*Math.sin(g)))}
    const A=aneis(R,false,false,false),c1=Math.max(1,Math.round(e*.78));abrirPolos(R,c1,R.length-1-c1);return fechar(...A,85);
  }
  // gomo: almofadão redondo ou oval; quina 0 = ovo, 1 = borda afiada com costura
  function gomo(p,q,borda){
    const w=N(p.w,300)/2,d=N(p.d,N(p.w,300))/2,h=N(p.h,300),qn=.5+.5*cl(N(p.quina),0,1),pl=Math.max(1.6,N(p.planta,2)),tp=cl(N(p.topo,.5),.1,.9),ov=N(p.ovo),am=N(p.amassado,4),sd=N(p.semente)*2.7+1,pe=N(p.pelo);
    const n=[20,46,64][q.i]+(N(p.pelo)?[8,26,32][q.i]:0),m=[5,13,18][q.i]+(N(p.pelo)?[2,5,8][q.i]:0),rm=(w+d)/2,volta=2*Math.PI*rm,arco=Math.PI*(rm+h/2)/2,F=pregasTubo(am*1.1,sd,arco,volta,p.quina?12:8,Math.max(14,volta/n*.75));
    const pt=(v,i,k=0)=>{if(pe&&!k){const a=Math.sin(i*127.1+Math.round(v*40)*311.7)*43758.5;const r=a-Math.floor(a);k=pe*(r<.42?-.2*r:Math.pow(r,1.6)*1.25-.1)*Math.min(1,Math.cos(v)*3)}const g=i/n*2*Math.PI,co=Math.cos(g),si=Math.sin(g),e=(Math.abs(co)**pl+Math.abs(si)**pl)**(-1/pl),rho=Math.cos(v),sv=v>0?1:-1;
      const z=h*tp*0+(v>=0?h*tp:h*(1-tp))*sv*Math.max(0,1-rho*rho)**qn,x=(v+Math.PI/2)/Math.PI,f=cl((rho-.3)/.45,0,1)*(p.quina?1-rho**14:1),dv=f*(F(x*arco,i/n*volta)+am*.5*Math.sin(g*3+sd+v*2)*Math.cos(v*3-sd))+k;
      const R=rho*(1+ov*Math.sin(v)),nx=rho*co,ny=rho*si,nz=Math.sin(v);return [co*e*w*R+nx*dv,si*e*d*R+ny*dv,h*(1-tp)+z+nz*dv]};
    if(borda){const C=[...Array(n).keys()].map(i=>pt(0,i,N(p.raio,2.5)*.5));return varrer(C,circulo(N(p.raio,2.5),q.i?6:4),true,95)}
    const R=[];for(let j=-m;j<=m;j++){const v=j/m*Math.PI/2;R.push([...Array(n).keys()].map(i=>pt(v,i)))}
    const A=aneis(R,false,false,false);abrirPolos(R,m,m);return fechar(...A,p.quina>.3?70:85);
  }

  // letras em relevo fino, de frente para o observador (plano XZ), centradas na origem
  function texto(p,triang){const F=LT[p.fonte]||LT.sans,C=[...String(p.texto||'A').slice(0,40)],al=N(p.altura,10)/100,ex=N(p.esticar,1),h=N(p.h,.4),L=C.map(c=>F[c]||F[c.toUpperCase()]||F[' ']);let W=L.reduce((a,l)=>a+l[0]*al*ex,0),sp=N(p.espaco);if(p.comprimento&&C.length>1)sp=(N(p.comprimento)-W)/(C.length-1);W+=sp*(C.length-1);let x=-W/2;const v=[],f=[];
    const ar=a=>{let s=0;for(let i=0;i<a.length;i++){const b=a[(i+1)%a.length];s+=a[i][0]*b[1]-b[0]*a[i][1]}return s},den=(q,a)=>{let r=false;for(let i=0,j=a.length-1;i<a.length;j=i++)if((a[i][1]>q[1])!==(a[j][1]>q[1])&&q[0]<(a[j][0]-a[i][0])*(q[1]-a[i][1])/(a[j][1]-a[i][1])+a[i][0])r=!r;return r};
    for(const l of L){const K=l[1].map(c=>{const o=[];for(let i=0;i<c.length;i+=2)o.push([x+c[i]*al*ex,(c[i+1]-50)*al]);return o}),big=K.map(ar),sg=Math.sign(big.reduce((a,b)=>Math.abs(b)>Math.abs(a)?b:a,0)),fo=K.filter((_,i)=>Math.sign(big[i])===sg),fu=K.filter((_,i)=>Math.sign(big[i])!==sg);
      for(const o of fo){const H=fu.filter(q=>den(q[0],o)),P=ar(o)<0?[...o].reverse():o,Q2=H.map(a=>ar(a)>0?[...a].reverse():a),T=[P,...Q2],all=T.flat(),b=v.length,n=all.length;for(const q of all)v.push([q[0],-h,q[1]]);for(const q of all)v.push([q[0],0,q[1]]);
        for(let g of triang(P,Q2)){const[a,c,d]=g.map(i=>all[i]);if((c[0]-a[0])*(d[1]-a[1])-(c[1]-a[1])*(d[0]-a[0])<0)g=[g[0],g[2],g[1]];f.push(g.map(i=>b+i),[...g].reverse().map(i=>b+n+i))}
        let s=b;for(const a of T){for(let i=0;i<a.length;i++){const j=(i+1)%a.length;f.push([s+j,s+i,s+n+i,s+n+j])}s+=a.length}}
      x+=l[0]*al*ex+sp}
    return{v,f,ang:30,t:f.map(()=>null),P:0}}
  // bolha: volume de espuma cheio e liso, sem polo; forma 2 = ovo, 3 a 5 = quase caixa; pe afina a base
  function bolha(p,q){const w=N(p.w,300)/2,d=N(p.d,N(p.w,300))/2,h=N(p.h,300)/2,e=cl(N(p.forma,2.8),1.8,9),ez=cl(N(p.formaZ,e),1.8,9),pe=cl(N(p.pe),-.6,.8),am=N(p.amassado,3),sd=N(p.semente)*2.3+1,cv=N(p.curva),BT=Array.isArray(p.botoes)&&p.botoes.length?p.botoes.slice(0,16).map(q=>[cl(N(q[0]),-1,1),cl(N(q[1]),-1,1)]):null,br=cl(N(p.raioBotao,60),15,200),bp=cl(N(p.fundoBotao,(p.faceBotao==='frente'?d:h)*.5),0,(p.faceBotao==='frente'?d:h)*.9),n=[4,8,12][q.i]+(q.passo===150?-2:0)+(BT&&q.i>0?4:0),I=new Map(),v=[],f=[];
    const pt=(x,y,z)=>{const k=[x,y,z].map(a=>Math.round(a*1e4)).join();if(I.has(k))return I.get(k);const g=[x,y,z].map(a=>Math.tan(a*Math.PI/4)),l=Math.hypot(...g),[a,b,c]=g.map(s=>s/l),r2=Math.pow(Math.abs(a)**e+Math.abs(b)**e,1/e),r=Math.pow(r2**ez+Math.abs(c)**ez,-1/ez),X=a*r,Y=b*r,Z=c*r,s=1-pe*Math.pow((1-Z)/2,1.5),o=am*(.7*onda(X*w*1.3+sd*50,Y*d*1.3+Z*h,sd)+.3*Math.sin(X*7+sd)*Math.cos(Z*6-sd));
      let bz=0,by=0;if(BT){const fr=p.faceBotao==='frente',k=fr?-Y:Z;if(k>.1){let t=0;for(const q of BT)t+=Math.exp(-Math.pow(Math.hypot((X-q[0])*w,((fr?Z:Y)-q[1])*(fr?h:d))/br,2));t=Math.min(1,t)*bp*Math.min(1,k*1.6);if(fr)by=t;else bz=t}}v.push([X*w*s+a*o,Y*d*s+b*o+cv*(Z*Z-.33)+by,h+Z*h+c*o-bz]);I.set(k,v.length-1);return v.length-1};
    for(let ax=0;ax<3;ax++)for(const s of[-1,1])for(let i=0;i<n;i++)for(let j=0;j<n;j++){const g=(a,b)=>{const u=a/n*2-1,w2=b/n*2-1,c=[0,0,0];c[ax]=s;c[(ax+1)%3]=u;c[(ax+2)%3]=w2;return pt(...c)},Q4=[g(i,j),g(i+1,j),g(i+1,j+1),g(i,j+1)];f.push(s>0?Q4:Q4.reverse())}
    return fechar(v,f,88)}

  // capitonê: perfil lateral [y,z] extrudado na largura, com gomos cheios entre costuras
  function capitone(p,q){
    let C=(p.perfil||[]).map(a=>[N(a[0]),N(a[1]),0]);if(C.length<2)throw Error('perfil curto');C=catmull(C,16,false);const L=[0];for(let i=1;i<C.length;i++)L.push(L[i-1]+len(sub(C[i],C[i-1])));
    const tot=L[L.length-1],w=N(p.w,800),cx=Math.max(1,Math.round(N(p.colunas,4))),cv=Math.max(1,Math.round(N(p.linhas,Math.round(tot/(w/cx))))),e=N(p.espessura,60),pr=N(p.cheio,55),k=N(p.k,0)||[5,9,12][q.i],n=cx*k,m=cv*(N(p.kv,0)||k),am=N(p.amassado,4),sd=N(p.semente);
    const em=x=>{let i=1;while(i<L.length-1&&L[i]<x)i++;const u=(x-L[i-1])/((L[i]-L[i-1])||1);return C[i].map((c,j)=>C[i-1][j]+(c-C[i-1][j])*u)};
    const v=[],f=[],t=[],o=(n+1)*(m+1),pin=x=>{const a=fr2(x);return Math.max(0,1-Math.abs(2*a-1)**2.6)**.5};
    for(const s of [1,0])for(let j=0;j<=m;j++){const x=tot*j/m,c=em(x),a=em(Math.max(0,x-4)),b=em(Math.min(tot,x+4)),d=norm(sub(b,a)),N1=[-d[1],d[0]];
      for(let i=0;i<=n;i++){const u=i/n,g=s?pin(u*cx)*pin(j/m*cv):0,ru=s?am*g*Math.sin(i*2.1+j*1.7+sd)*(1-g)*2.4:0,h=s?e/2+pr*g+ru:-e/2;v.push([(u-.5)*w*(1+(s?0:-.03)),c[0]+N1[0]*h,c[1]+N1[1]*h])}}
    const uv=(i,j)=>[(i/n-.5)*w,tot*j/m];
    for(let j=0;j<m;j++)for(let i=0;i<n;i++){const a=j*(n+1)+i;f.push([a,a+1,a+n+2,a+n+1]);t.push({w:0,c:[uv(i,j),uv(i+1,j),uv(i+1,j+1),uv(i,j+1)]});f.push([o+a+n+1,o+a+n+2,o+a+1,o+a]);t.push({w:0,c:[uv(i,j+1),uv(i+1,j+1),uv(i+1,j),uv(i,j)]})}
    const B=[];for(let i=0;i<n;i++)B.push([i,0]);for(let j=0;j<m;j++)B.push([n,j]);for(let i=n;i>0;i--)B.push([i,m]);for(let j=m;j>0;j--)B.push([0,j]);
    B.forEach(([i,j],x)=>{const[a,b]=B[(x+1)%B.length],A=j*(n+1)+i,D=b*(n+1)+a,U=uv(i,j),V=uv(a,b);f.push([D,A,o+A,o+D]);t.push({w:0,c:[V,U,[U[0]+e,U[1]],[V[0]+e,V[1]]]})});
    ULT={v,t,P:0};return fechar(v,f,80);
  }
  const fr2=x=>x-Math.floor(x);
  function concha(p,q){
    let G=(p.grade||[]).map(r=>r.map(a=>[N(a[0]),N(a[1]),N(a[2])]));if(G.length<2||G[0].length<2)throw Error('grade pequena');
    const nc=Math.min(...G.map(r=>r.length));G=G.map(r=>r.slice(0,nc));
    const mu=G.length>2?Math.max(2,Math.round(q.curva*.7)):1,mv=nc>2?Math.max(2,Math.round(q.curva*.7)):1;
    G=G.map(r=>catmull(r,mv,false));const T=G[0].map((_,j)=>catmull(G.map(r=>r[j]),mu,false));G=T[0].map((_,i)=>T.map(c=>c[i]));
    const e=N(p.espessura,8)/2;let fi=G.map(()=>1),fj=G[0].map(()=>1);
    if(p.macia){ // borda estofada: arredonda o contorno em vez de cortar reto
      const A=[[.38,.92],[.71,.71],[.92,.38],[1,.08]].slice(q.i?0:1),fora=(a,b,k)=>add(a,mul(norm(sub(a,b)),e*k));
      G=G.map(r=>{const n=r.length;return[...A.map(k=>fora(r[0],r[1],k[0])).reverse(),...r,...A.map(k=>fora(r[n-1],r[n-2],k[0]))]});const n=G.length;
      G=[...A.map(k=>G[0].map((a,j)=>fora(a,G[1][j],k[0]))).reverse(),...G,...A.map(k=>G[n-1].map((a,j)=>fora(a,G[n-2][j],k[0])))];const w=A.map(k=>k[1]);fi=[...[...w].reverse(),...fi,...w];fj=[...[...w].reverse(),...fj,...w]}
    const R=G.length,C=G[0].length,v=[],f=[];
    const nn=(i,j)=>norm(cross(sub(G[i][Math.min(C-1,j+1)],G[i][Math.max(0,j-1)]),sub(G[Math.min(R-1,i+1)][j],G[Math.max(0,i-1)][j])));
    for(const s of [1,-1])for(let i=0;i<R;i++)for(let j=0;j<C;j++)v.push(add(G[i][j],mul(nn(i,j),s*e*fi[i]*fj[j])));
    const o=R*C,t=[],li=[0],lj=[0],mi=R>>1,mj=C>>1;for(let i=1;i<R;i++)li.push(li[i-1]+len(sub(G[i][mj],G[i-1][mj])));for(let j=1;j<C;j++)lj.push(lj[j-1]+len(sub(G[mi][j],G[mi][j-1])));const uv=(i,j)=>[lj[j],li[i]];
    for(let i=0;i<R-1;i++)for(let j=0;j<C-1;j++){const a=i*C+j;f.push([a,a+1,a+C+1,a+C],[o+a+C,o+a+C+1,o+a+1,o+a]);t.push({w:0,c:[uv(i,j),uv(i,j+1),uv(i+1,j+1),uv(i+1,j)]},{w:0,c:[uv(i+1,j),uv(i+1,j+1),uv(i,j+1),uv(i,j)]})}
    const B=[];for(let j=0;j<C-1;j++)B.push(j);for(let i=0;i<R-1;i++)B.push(i*C+C-1);for(let j=C-1;j>0;j--)B.push((R-1)*C+j);for(let i=R-1;i>0;i--)B.push(i*C);
    const ub=a=>uv(Math.floor(a/C),a%C);B.forEach((a,k)=>{const b=B[(k+1)%B.length],U=ub(a),V=ub(b);f.push([b,a,o+a,o+b]);t.push({w:0,c:[V,U,[U[0]+2*e,U[1]],[V[0]+2*e,V[1]]]})});
    if(p.folha)for(const x of t)x.c=x.c.map(a=>[Math.max(0,Math.min(1,a[0]/lj[C-1])),1-Math.max(0,Math.min(1,a[1]/li[R-1]))]);ULT={v,t,P:0};const K=fechar(v,f,p.macia?75:50);if(p.folha)K.uno=1;return K;
  }

  const MEIO={arco:2,volta:16,grade:12,curva:4,passo:150,K:[.9,.7,.4,0],aba:1,i:1},MINI={arco:1,volta:10,grade:6,curva:2,passo:320,K:[.7,0],aba:1,i:0};
  function peca(p,nivel=1,triang){
    const q=nivel===.5?{...MEIO}:nivel<0?{...MINI}:{...Q[cl(nivel,0,2)],i:cl(nivel,0,2)},w=N(p.w,100),d=N(p.d,w),h=N(p.h,100);let m;
    switch(p.tipo){
      case 'caixa':{const rr=Math.min(N(p.raio),w*.499,d*.499),mo=p.barriga||p.amassado,b=Math.min(N(p.borda),w*.499,d*.499,h*.499,mo&&rr>=40?rr*.93:1e9);m=placa(ret(w,d),h,{...p,raio:Math.min(N(p.raio),w*.499,d*.499),borda:b,furos:null,suave:false},q);break}
      case 'costura':case 'placa':{m=placa(p.pontos||ret(w,d),N(p.h,20),{...p,triang},q,p.tipo==='costura'?N(p.em,N(p.h,20)/2):undefined);
        const t=p.plano==='XZ'?a=>[a[0],-a[2],a[1]]:p.plano==='YZ'?a=>[a[2],a[0],a[1]]:null;if(t){const e=N(p.h,20)/2;m.v=m.v.map(a=>t([a[0],a[1],a[2]-e]))}break}
      case 'torno':m=torno(p,q);break;
      case 'esfera':{const tm=Math.max(w,d,N(p.h,w)),s=tm<160?q.volta/2:2*Math.round(q.volta*.4),vo=tm<60?Math.min(16,q.volta):Math.round(q.volta*(tm<160?1.35:1.9)/4)*4,P=[...Array(s+1).keys()].map(i=>{const t=i/s*Math.PI;return [i%s?Math.sin(t)/2:0,(1-Math.cos(t))/2]});
        const u=torno({perfil:P.map(a=>[a[0]*400,a[1]*400]),voltas:vo},q);m={...u,v:u.v.map(a=>[a[0]*w/400,a[1]*d/400,a[2]*N(p.h,w)/400]),P:Math.PI*(w+d)/2,t:u.t.map(c=>({w:c.w,c:c.c.map(k=>[k[0],k[1]*N(p.h,w)/400])}))};break}
      case 'tubo':m=tubo(p,q);break;
      case 'loft':m=loft(p,q);break;
      case 'almofada':m=almofada(p,q);break;
      case 'rolo':m=rolo(p,q);break;
      case 'gomo':m=gomo(p,q);break;
      case 'costura_gomo':m=gomo(p,q,true);break;
      case 'vivo':m=vivo(p,q);break;
      case 'concha':m=concha(p,q);break;
      case 'capitone':m=capitone(p,q);break;
      case 'bolha':m=bolha(p,q);break;
      case 'texto':m=texto(p,triang);break;
      default:throw Error('tipo desconhecido: '+p.tipo);
    }
    // almofada e concha: mapa próprio; peças planas: mapa pelo eixo
    const FX={x:0,y:1,z:2},mole=p.barriga||p.amassado;
    if(!m.t)m.t=m.f.map(()=>null);
    if(p.proj)plano(m,null,FX[p.fio],FX[p.proj]);
    else if(p.tipo==='caixa'&&!mole)plano({...m,t:m.t.fill(null)&&m.t},null,p.fio?FX[p.fio]:[w,d,h].indexOf(Math.max(w,d,h)));
    else if(p.tipo==='caixa'||(p.tipo==='placa'&&!(p.plano&&p.plano!=='XY'))||p.tipo==='torno'||p.tipo==='loft'){if(p.mapa!=='polar')plano(m,n=>Math.abs(n[2])>.8,FX[p.fio],2)}
    else if(p.tipo==='placa'){const e=p.plano==='XZ'?1:0;plano(m,n=>Math.abs(n[e])>.8,FX[p.fio],e)}
    if(p.tipo==='gomo'&&h>d*1.1)plano(m,()=>true,FX[p.fio],1);
    m.t.forEach((c,i)=>{if(!c)plano(m,n=>false,FX[p.fio])});
    if(p.veio==='volta')m.sw=1;else if((p.tipo==='caixa'&&mole)||(p.tipo==='placa'&&!(p.plano&&p.plano!=='XY')))casar(m);
    if(!m.f.length||m.v.some(a=>a.some(c=>!Number.isFinite(c))))throw Error('forma inválida');
    return m;
  }

  // matrizes 4x3 por linhas: [r00,r01,r02,tx, ...]
  const mm=(A,B)=>{const o=[];for(let i=0;i<3;i++)for(let j=0;j<4;j++)o.push(A[i*4]*B[j]+A[i*4+1]*B[4+j]+A[i*4+2]*B[8+j]+(j===3?A[i*4+3]:0));return o};
  const ap=(M,p)=>[0,4,8].map(i=>M[i]*p[0]+M[i+1]*p[1]+M[i+2]*p[2]+M[i+3]);
  const tr=(x,y,z)=>[1,0,0,x,0,1,0,y,0,0,1,z];
  const det=M=>M[0]*(M[5]*M[10]-M[6]*M[9])-M[1]*(M[4]*M[10]-M[6]*M[8])+M[2]*(M[4]*M[9]-M[5]*M[8]);
  const rot=(a,g)=>{const t=g*Math.PI/180,c=Math.cos(t),s=Math.sin(t);return a==='x'?[1,0,0,0,0,c,-s,0,0,s,c,0]:a==='y'?[c,0,s,0,0,1,0,0,-s,0,c,0]:[c,-s,0,0,s,c,0,0,0,0,1,0]};
  function matrizes(p){
    const P=p.pos||[],R=p.rot||[],s=N(p.escala,1)||1;
    let M=mm(tr(N(P[0]),N(P[1]),N(P[2])),mm(rot('z',N(R[2])),mm(rot('y',N(R[1])),rot('x',N(R[0])))));if(s!==1)M=mm(M,[s,0,0,0,0,s,0,0,0,0,s,0]);
    let L=[M];
    if(Array.isArray(p.lugares)&&p.lugares.length)L=p.lugares.slice(0,200).map(l=>matrizes({pos:l.slice(0,3),rot:l.slice(3,6),escala:p.escala})[0]);
    for(const r of [].concat(p.repetir||[])){
      let K=[];const n=cl(Math.round(N(r.n,2)),1,200);
      if(r.tipo==='radial'){const c=r.centro||[0,0],arco=N(r.arco,360);for(let i=0;i<n;i++)K.push(mm(tr(N(c[0]),N(c[1]),0),mm(rot('z',arco/(arco===360?n:Math.max(1,n-1))*i),tr(-N(c[0]),-N(c[1]),0))))}
      else if(r.tipo==='linear'){const d=r.passo||[0,0,0];for(let i=0;i<n;i++)K.push(tr(N(d[0])*i,N(d[1])*i,N(d[2])*i))}
      else if(r.tipo==='espelho'){const x=[-1,0,0,0,0,1,0,0,0,0,1,0],y=[1,0,0,0,0,-1,0,0,0,0,1,0],I=tr(0,0,0);K=r.eixo==='y'?[I,y]:r.eixo==='xy'?[I,x,y,mm(x,y)]:[I,x]}
      if(K.length)L=K.flatMap(k=>L.map(m=>mm(k,m)));
    }
    return L.slice(0,400);
  }

  // bloco completo: peças, instâncias, medidas e contagem
  function montar(b,nivel=1,triang){
    const falhas=[],P=[];
    (b.pecas||[]).forEach((p,i)=>{if(p.oculta)return;try{const k=N(b.amassos,1),z=['almofada','vivo','rolo','gomo','bolha','costura_gomo'].includes(p.tipo)||p.amassado?{...p,amassado:N(p.amassado,5)*k}:p;P.push({i,p,z,n:nivel,m:peca(z,nivel,triang),M:matrizes(p)})}catch(e){falhas.push((p.nome||'peça '+(i+1))+': '+e.message)}});
    // teto de peso: peça repetida, miúda ou densa demais perde faces primeiro, sem mudar a forma
    const [TU,TT]=nivel>=2?[16000,36000]:nivel>=1?[9500,20000]:[5000,12000],F=k=>k.m.f.length,DESCE={2:1,1:.5,.5:0,0:-1};
    for(let v=0;v<90;v++){const u=P.reduce((s,k)=>s+F(k),0),t=P.reduce((s,k)=>s+F(k)*k.M.length,0);if(u<=TU&&t<=TT)break;let a=null,g=0;for(const k of P){if(DESCE[k.n]==null||k.fim)continue;const x=(t>TT?F(k)*k.M.length/TT:0)+(u>TU?F(k)/TU:0);if(x>g){g=x;a=k}}if(!a)break;
      const par=k=>JSON.stringify([k.p.w,k.p.d,k.p.h,k.p.semente,k.p.pontos,k.p.pos,k.p.lugares]),q=par(a),n=DESCE[a.n];for(const k of P)if(k===a||(k.n===a.n&&par(k)===q&&(a.p.w||a.p.pontos)))try{const x=peca(k.z,n,triang);if(x.f.length<=F(k))k.m=x;k.n=n}catch(e){k.fim=1}}
    const S=(b.escala||[1,1,1]).map(x=>N(x,1)||1),min=[1e9,1e9,1e9],max=[-1e9,-1e9,-1e9];
    const E=[S[0],0,0,0,0,S[1],0,0,0,0,S[2],0];
    let unicas=0,total=0;
    for(const k of P){k.W=k.M.map(M=>mm(E,M));unicas+=k.m.f.length;total+=k.m.f.length*k.M.length;
      for(const M of k.W)for(const v of k.m.v){const a=ap(M,v);for(let c=0;c<3;c++){if(a[c]<min[c])min[c]=a[c];if(a[c]>max[c])max[c]=a[c]}}}
    if(!P.length){min.fill(0);max.fill(0)}
    return {pecas:P,falhas,unicas,total,min,max,dim:max.map((x,i)=>x-min[i]),copias:P.reduce((s,k)=>s+k.M.length,0),S};
  }

  // confere se a geometria é segura antes de ir para o SketchUp
  function conferir(r){const ruins=[];for(const k of r.pecas){const e=new Map();let mal=0;for(const v of k.m.v)if(!v.every(Number.isFinite)||Math.max(...v.map(Math.abs))>30000)mal=1;for(const f of k.m.f){if(f.length<3||new Set(f).size<f.length)mal=1;f.forEach((a,i)=>{const b=f[(i+1)%f.length],q=a<b?a+'_'+b:b+'_'+a;e.set(q,(e.get(q)||0)+1)})}let ab=0;for(const n of e.values())if(n!==2)ab++;if(mal||ab>k.m.f.length*.02)ruins.push(k.p.nome||'Peça')}return{ruins,pesado:r.total>60000||r.copias>1500}}

  // textura de um material (receita nova ou o nome curto antigo)
  const ANT={boucle:'boucle',linho:'linho',couro:'couro',camurca:'veludo'};
  function txDe(m){if(!m)return null;if(m.tx&&m.tx.tipo){return m.tx.tipo==='liso'?null:TX.completa({...m.tx,cor:m.cor})}
    const t=m.textura,n=m.nome||'',a=ANT[t]||(t==='nenhuma'?null:/boucl/i.test(n)?'boucle':/couro|courino|corino/i.test(n)?'couro':/camur|suede|veludo|nobuck/i.test(n)?'veludo':/tecido|linho|algod|sarja|estof/i.test(n)?'linho':null);
    return a?TX.completa({tipo:a,cor:m.cor,contraste:a==='linho'?.7:.8}):null}
  const cor=h=>{const m=/^#?([0-9a-f]{6})$/i.exec(h||'');const n=parseInt(m?m[1]:'cccccc',16);return [n>>16,n>>8&255,n&255]};
  const limpo=s=>String(s).replace(/[\\"'#\n\r{}]/g,' ').slice(0,60);
  const alfa=m=>Math.round(255*cl(m.opacidade!=null?N(m.opacidade,1):m.acabamento==='vidro'?.35:1,.05,1));
  const matList=b=>(b.materiais||[]).map(m=>[String(m.id),limpo(m.nome||m.id),...cor(m.cor),alfa(m),...({espelhado:[1,.05],metal:[.9,.3],brilho:[0,.12],vidro:[0,.03],acetinado:[0,.45]}[m.acabamento]||[0,.9])]);

  // definições prontas para o SketchUp (geometria única, posições e mapa de textura)
  function definicoes(b,r){
    const unif=Math.abs(r.S[0]-r.S[1])<1e-6&&Math.abs(r.S[0]-r.S[2])<1e-6,out=[],usados={},mt=new Map((b.materiais||[]).map(m=>[String(m.id),m]));
    const c=[-(r.min[0]+r.max[0])/2,-(r.min[1]+r.max[1])/2,-r.min[2]];
    const nome=n=>{n=limpo(n||'Peça').trim()||'Peça';usados[n]=(usados[n]||0)+1;return usados[n]>1?n+' '+usados[n]:n};
    for(const k of r.pecas){
      const mat=mt.get(String(k.p.mat))||(b.materiais||[])[0]||{},x=txDe(mat),uv=x?k.m.f.map((_,i)=>uvFace(k.m,i,x.w,x.h,mat.tx&&mat.tx.voltas)):null;
      const G=new Map();
      for(const M of k.W){
        const esc=Math.cbrt(Math.abs(det(M))),L=[0,1,2,4,5,6,8,9,10].map(i=>M[i]);
        const key=unif?esc.toFixed(5):L.map(x=>x.toFixed(5)).join();
        if(!G.has(key)){let v,f=k.m.f,u=uv;if(unif)v=k.m.v.map(a=>mul(a,esc));else{const Z=[...M];Z[3]=Z[7]=Z[11]=0;v=k.m.v.map(a=>ap(Z,a));if(det(M)<0){f=f.map(g=>[...g].reverse());u=u&&u.map(g=>g&&[...g].reverse())}}
          G.set(key,{v,f,u,I:[]})}
        const t=[M[3]+c[0],M[7]+c[1],M[11]+c[2]],l=unif?L.map(x=>x/esc):[1,0,0,0,1,0,0,0,1];
        G.get(key).I.push([l[0],l[3],l[6],0,l[1],l[4],l[7],0,l[2],l[5],l[8],0,...t,1].map(x=>+x.toFixed(6)));
      }
      for(const g of G.values()){
        // só os cantos que bastam para fixar a textura: 4 no máximo, bem afastados
        const U=g.u?g.f.map((q,i)=>{const w=g.u[i];if(!w)return 0;const n=q.length,ix=n<=4?[...Array(n).keys()]:[0,Math.floor(n/3),Math.floor(2*n/3)];return ix.flatMap(j=>[j,+w[j][0].toFixed(4),+w[j][1].toFixed(4)])}):0;
        out.push({nome:nome(k.p.nome),grupo:limpo(k.p.grupo||'Peças').slice(0,50),mat:String(mat.id),ang:k.m.ang,v:g.v.map(a=>a.map(x=>+x.toFixed(2))),f:g.f,I:g.I,U})}
    }
    return out;
  }
  const texturas=(b,N0=144)=>{const o={},us=new Set(b.pecas.filter(p=>!p.oculta).map(p=>String(p.mat)));for(const m of b.materiais||[]){const x=txDe(m);if(x&&us.has(String(m.id)))o[m.id]=TX.texto(x,N0)}return o};

  // blocos de código Python para o conector do SketchUp
  function python(b,r,max=45000){
    const D=definicoes(b,r),J=JSON.stringify,cods=[],T=texturas(b);
    const fn=`def _peca(pk,n,gr,mt,an,V,F,I,U):
    if pk in session_state["D"]: return
    d,_=get_or_create_definition(n)
    g=GeometryInput()
    M=session_state["M"][mt]
    for p in V: g.add_vertex(SUPoint3D(p[0]/25.4,p[1]/25.4,p[2]/25.4))
    for k in range(len(F)):
        f=F[k]
        l=LoopInput()
        for i in f: l.add_vertex_index(i)
        fi,_=g.add_face(l)
        if U and U[k]:
            u=U[k]
            if u[0]=="o":
                g.face_set_front_material(fi,[(SUPoint2D(float(u[j+1]),float(u[j+2])),f[u[j]]) for j in range(1,len(u),3)],M)
            else:
                g.face_set_front_material(fi,[(SUPoint2D(u[2*j]/1000.0,u[2*j+1]/1000.0),f[j]) for j in range(len(u)//2)],M)
    d.get_entities().fill(g,weld_vertices=True)
    soften_by_angle(d,an)
    G=session_state["G"]
    if gr not in G:
        q=Group()
        model.get_entities().add_group(q)
        q.set_name(gr)
        G[gr]=q
    for m in I:
        x=d.create_instance()
        G[gr].get_entities().add_instance(x)
        t=list(m)
        for i in (12,13,14): t[i]=t[i]/25.4
        x.set_transform(SUTransformation([float(c) for c in t]))
        x.set_name(n)
        x.set_material(M)
    session_state["D"][pk]=1
`;
    const mats=matList(b),ok=new Set(mats.map(m=>m[0]));
    cods.push(`set_display_units("mm")
session_state["G"]={}
session_state["B"]={"V":{},"F":{},"U":{}}
session_state["D"]={}
session_state["M"]={i:get_or_create_material(n,r,g,b,a) for i,n,r,g,b,a in ${J(mats.filter(m=>!T[m[0]]).map(m=>m.slice(0,6)))}}
`);
    for(const m of mats)if(T[m[0]]){const x=T[m[0]];cods.push(`_A="${TX.AB}"
_K=${J(x.cores.map(c=>[...c,m[5]]))}
_D={_A[i]:bytes(_K[i]) for i in range(len(_K))}
_P="${x.px}"
_m=make_texture_material(${J(m[1])},b"".join([_D[c] for c in _P]),${x.N},${x.N},${x.w}/25.4,${x.h}/25.4)
${m[5]<255?`_m.set_use_opacity(True)\n_m.set_opacity(${(m[5]/255).toFixed(3)})\n`:''}session_state["M"][${J(m[0])}]=_m
`)}
    let cur=fn,n=0,kk=0,ch=0;
    const r1=x=>Math.round(x*10)/10,cu=u=>{if(!u)return 0;const k=u.length/3;for(let j=0;j<k;j++)if(u[3*j]!==j)return['o',...u];const o=[];for(let j=0;j<k;j++)o.push(Math.round(u[3*j+1]*1000),Math.round(u[3*j+2]*1000));return o};
    for(const d of D){const V=d.v.map(p=>p.map(r1)),U=d.U?d.U.map(cu):d.U,id=kk++,mt=J(ok.has(d.mat)?d.mat:mats[0][0]);
      const c=`_peca(${id},${J(d.nome)},${J(d.grupo)},${mt},${d.ang},${J(V)},${J(d.f)},${J(d.I)},${J(U)})\n`;
      if(c.length>max){ // peça grande vai em partes, cada parte numerada para poder repetir sem duplicar
        if(n){cods.push(cur);cur=fn;n=0}
        for(const [k,A] of [['V',V],['F',d.f],['U',U||[]]]){let p=[],z=0;const solta=()=>{if(p.length)cods.push(`session_state["B"]["${k}"][${ch++}]=[${p.join()}]\n`);p=[];z=0};for(const q of A){const j=J(q);if(z+j.length>max-200)solta();p.push(j);z+=j.length+1}solta()}
        cods.push(fn+`B=session_state["B"]\n_j=lambda d:[x for i in sorted(d.keys()) for x in d[i]]\n_peca(${id},${J(d.nome)},${J(d.grupo)},${mt},${d.ang},_j(B["V"]),_j(B["F"]),${J(d.I)},_j(B["U"]))\nsession_state["B"]={"V":{},"F":{},"U":{}}\n`);continue}
      if(n&&cur.length+c.length>max){cods.push(cur);cur=fn;n=0}cur+=c;n++}
    if(n)cods.push(cur);
    cods.push(`p=style_preset('FURNITURE_STUDIO', desktop=True)\np['rendering_options']['BACKGROUND_COLOR']=TypedValue(color_value=SUColor(255,255,255,255))\napply_preset(model,p)\nframe_camera()\nb=[g.get_name() for g in model.get_entities().get_groups()]\nresult={"grupos":b}`);
    return cods;
  }

  // dados de um bloco para a extensão do SketchUp
  const pacote=(b,r)=>({nome:limpo(b.nome||'Bloco'),categoria:limpo(b.categoria||'Outros'),dim:r.dim.map(Math.round),mats:matList(b),pecas:definicoes(b,r).map(d=>[d.nome,d.grupo,d.mat,d.ang,d.v.flat(),d.f,d.I,d.U])});
  const RUBY=`def self.montar(d,tex)
 m=Sketchup.active_model; raiz=m.definitions.add(d['nome']); mt={}; gr={}
 d['mats'].each{|id,n,r,g,b,a,me,ro| x=m.materials[n]; if x.nil? then x=m.materials.add(n); x.color=Sketchup::Color.new(r,g,b); t=tex[id]; if t then x.texture=[t[0],t[1].mm,t[2].mm] end; x.alpha=a/255.0 if a<255; if x.respond_to?(:roughness_factor=) then begin; x.metalness_enabled=true; x.metallic_factor=me; x.roughness_enabled=true; x.roughness_factor=ro; rescue StandardError; nil end end end; mt[id]=x}
 d['pecas'].each{|n,g,ma,an,vs,fs,is,us| c=m.definitions.add(n); mat=mt[ma]
  pt=(0...vs.size/3).map{|i| Geom::Point3d.new(vs[3*i].mm,vs[3*i+1].mm,vs[3*i+2].mm)}
  c.entities.build{|b| fs.each_with_index{|f,k| q=b.add_face(f.map{|i| pt[i]}); next unless q
    u=us==0 ? nil : us[k]
    if u && u!=0 then a=[]; (0...u.size/3).each{|j| a<<pt[f[u[3*j]]]<<Geom::Point3d.new(u[3*j+1],u[3*j+2],1)}; begin; q.position_material(mat,a,true); rescue StandardError; q.material=mat end end}}
  c.entities.grep(Sketchup::Edge).each{|e| w=e.faces; if w.size==2 && w[0].normal.angle_between(w[1].normal)<an.degrees then e.soft=true; e.smooth=true end}
  unless gr[g] then gr[g]=raiz.entities.add_group; gr[g].name=g end
  is.each{|t| t=t.dup; [12,13,14].each{|i| t[i]=t[i].mm.to_f}; i=gr[g].entities.add_instance(c,Geom::Transformation.new(t)); i.name=n; i.material=mat}}
 raiz
end`;
  function ruby(b,r){
    const J=JSON.stringify,T=texturas(b,128),A=TX.AB;
    return `# ${limpo(b.nome||'Bloco')} - cole tudo no Console Ruby do SketchUp e aperte Enter
module BlocoLais
${RUBY}
def self.imagem(id,n,k,s)
 a='${A}'; h={}; k.each_with_index{|c,i| h[a[i]]=(Sketchup.platform==:platform_win ? c.reverse : c)}
 ls=s.scan(/.{#{n}}/).reverse; by=ls.map{|l| l.each_char.map{|c| h[c]}}.flatten.pack('C*')
 r=Sketchup::ImageRep.new; r.set_data(n,n,24,0,by); f=File.join(Sketchup.temp_dir,"bloco_#{id.gsub(/[^a-z0-9]/i,'')}_#{s.hash.abs}.png"); r.save_file(f); f
end
end
begin
m=Sketchup.active_model; m.start_operation('Bloco',true)
tex={}
${Object.entries(T).map(([id,x])=>`tex[${J(id)}]=[BlocoLais.imagem(${J(id)},${x.N},${J(x.cores)},'${x.px}'),${x.w},${x.h}]`).join('\n')}
raiz=BlocoLais.montar(${J(pacote(b,r))
      .replace(/"(nome|categoria|dim|mats|pecas)":/g,'"$1"=>')},tex)
m.commit_operation; m.place_component(raiz)
rescue => e; m.abort_operation; UI.messagebox('Erro: '+e.message); end
`;
  }
  return {conferir,txDe,uvFace,alfa,pacote,texturas,RUBY,peca,montar,definicoes,matList,ruby,python,matrizes,ap,det,novell,sub,cross,dot,norm,len};
})();
if(typeof module!=='undefined')module.exports=Malha;
