// @ts-nocheck
/* palco · motor de arte da planê.conteúdo (mesmo motor da fábrica)
   cada slide é uma página editorial montada com peças desenhadas (interface, cartões, anotações à mão),
   não foto de fundo com texto. tudo em DOM: dá para editar direto, animar e exportar em png/vídeo. */
import * as htmlToImage from 'html-to-image'
const W=1080,H=1350;
let BASE='/palco/';
const FONTES_T=()=>`
@font-face{font-family:'P DM Serif';src:url('${BASE}dmserif.woff2') format('woff2');font-weight:400;font-style:normal;font-display:block}
@font-face{font-family:'P Instrument';src:url('${BASE}instrument.woff2') format('woff2');font-weight:400;font-style:normal;font-display:block}
@font-face{font-family:'P Instrument';src:url('${BASE}instrument-italic.woff2') format('woff2');font-weight:400;font-style:italic;font-display:block}
@font-face{font-family:'P Caveat';src:url('${BASE}caveat.woff2') format('woff2');font-weight:500;font-display:block}
@font-face{font-family:'P Poppins';src:url('${BASE}poppins-400.woff2') format('woff2');font-weight:400;font-display:block}
@font-face{font-family:'P Poppins';src:url('${BASE}poppins-500.woff2') format('woff2');font-weight:500;font-display:block}
@font-face{font-family:'P Poppins';src:url('${BASE}poppins-600.woff2') format('woff2');font-weight:600;font-display:block}
@font-face{font-family:'P Poppins';src:url('${BASE}poppins-700.woff2') format('woff2');font-weight:700;font-display:block}
@font-face{font-family:'P Seasons';src:url('${BASE}the-seasons-italic.woff2') format('woff2');font-weight:400;font-style:italic;font-display:block}
@font-face{font-family:'P Cormorant';src:url('${BASE}cormorant-500.woff2') format('woff2');font-weight:500;font-display:block}
@font-face{font-family:'P Cormorant';src:url('${BASE}cormorant-500-italic.woff2') format('woff2');font-weight:500;font-style:italic;font-display:block}`;
const FAM={dm:"'P DM Serif',Georgia,serif",instrument:"'P Instrument',Georgia,serif",cormorant:"'P Cormorant',Georgia,serif",poppins:"'P Poppins',system-ui,sans-serif",seasons:"'P Seasons','P Instrument',Georgia,serif",caveat:"'P Caveat',cursive"};
const GRAO_OLD="url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='300' height='300'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='3' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .35 0 0 0 0 .3 0 0 0 0 .26 0 0 0 .55 0'/%3E%3C/filter%3E%3Crect width='300' height='300' filter='url(%23n)'/%3E%3C/svg%3E\")";
const CSS=()=>FONTES_T()+`
.palco{position:relative;width:${W}px;height:${H}px;overflow:hidden;background:var(--bg);color:var(--ink);font-family:var(--fTxt);-webkit-font-smoothing:antialiased;box-sizing:border-box;padding:76px 84px 84px;display:flex;flex-direction:column;text-transform:none;letter-spacing:normal;text-align:left;line-height:1.2;white-space:normal}
.palco *{box-sizing:border-box}
.palco .grao{position:absolute;inset:0;background-image:url(${graoUrl()});opacity:var(--grao);mix-blend-mode:multiply;pointer-events:none}
.palco .luz{position:absolute;inset:0;background:radial-gradient(120% 80% at 30% 10%,rgba(255,255,255,.35),transparent 60%),radial-gradient(90% 70% at 100% 100%,rgba(0,0,0,.07),transparent 70%);pointer-events:none}
.palco>.cab,.palco>.miolo,.palco>.nota{position:relative}
.cab{font:500 22px/1 var(--fTxt);color:var(--ink)}
.cab .ig{display:flex;align-items:center;gap:12px;opacity:.9}
.cab .ig svg{width:30px;height:30px;flex:none}
.cab .sub{display:flex;align-items:center;gap:22px;margin-top:24px;font:500 16px/1 var(--fTxt);letter-spacing:.24em;text-transform:uppercase;opacity:.7}
.palco.foco-peca .tit{font-size:calc(var(--ts) * .74)}
.palco.foco-titulo .tit{font-size:calc(var(--ts) * 1.12)}
.palco.foco-titulo .miolo>:not(.tit):not(.olho):not(.nota){zoom:.86}
.olho{display:flex;align-items:center;gap:16px;font:600 24px/1 var(--fTxt);letter-spacing:.12em;text-transform:lowercase;color:var(--dest);margin-bottom:-16px}
.olho::before{content:'';width:46px;height:2px;background:currentColor;flex:none}
.palco.centro .olho{justify-content:center}
.pontos{position:absolute;left:0;right:0;bottom:40px;display:flex;justify-content:center;gap:12px}
.pontos i{width:11px;height:11px;border-radius:50%;background:var(--ink);opacity:.2}
.pontos i.on{opacity:.85;width:30px;border-radius:6px}
.palco.comfecho .pontos{bottom:146px}
.cab .sub::before,.cab .sub::after{content:'';flex:1;height:1.5px;background:currentColor;opacity:.45}
.miolo{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:center;gap:46px;margin-top:36px}
.miolo.topo{justify-content:flex-start;margin-top:64px}
.tit{font-family:var(--fTit);font-weight:var(--titPeso);font-size:var(--ts,84px);line-height:1.04;letter-spacing:var(--titLs);margin:0;text-wrap:balance;outline:none}
.palco.centro .tit,.palco.centro .txt{text-align:center}
.tit .d,.txt .d,.etq .d,.chk .d,.faixa .d,.numero .d{font-family:var(--fDest);font-style:italic;font-weight:400;color:var(--dest);position:relative;white-space:nowrap;letter-spacing:0;font-size:1.06em}
.palco .d.up{font-family:var(--fTxt);font-style:normal;font-weight:700;letter-spacing:.01em;font-size:.92em}
.tit .d svg{position:absolute;left:-2%;width:104%;bottom:-.16em;height:.22em;overflow:visible}
.txt{text-wrap:pretty;font-family:var(--fTit);font-weight:var(--titPeso);font-size:48px;line-height:1.2;margin:0;outline:none}
.txt.sm{font-size:40px}
.nota{position:relative;font:500 var(--ns,46px)/1.05 var(--fMao);color:var(--mao);transform:rotate(var(--nr,-3deg));max-width:600px;z-index:3;outline:none;align-self:flex-end;text-align:right;margin-top:-8px}
.nota.esq{align-self:flex-start;text-align:left}.nota.centro{align-self:center;text-align:center}.nota.abs{position:absolute}
.nota svg{position:absolute;overflow:visible}
.p-linha{display:flex;gap:48px;align-items:center}
.p-linha>*{flex:1}
/* contador */
.contador{align-self:center;background:var(--escuro);color:var(--escuroInk);border-radius:34px;padding:42px 64px 46px;min-width:640px;box-shadow:0 30px 60px -24px rgba(40,25,20,.55),0 3px 0 rgba(255,255,255,.08) inset;transform:rotate(-2.2deg);position:relative}
.contador .rot{font:600 19px var(--fTxt);letter-spacing:.24em;text-transform:uppercase;opacity:.75;display:flex;gap:14px;align-items:center}
.contador .num{font:700 140px/1 var(--fTxt);letter-spacing:-.035em;margin-top:18px;font-variant-numeric:tabular-nums}
.contador .seta{position:absolute;right:46px;top:36px;font:500 46px var(--fTxt);color:var(--dest2)}
.contador.fim .num{color:var(--dest2)}
/* celular */
.cel{width:372px;height:760px;border-radius:62px;background:#171516;padding:13px;box-shadow:0 40px 70px -30px rgba(30,20,15,.6);transform:rotate(-3deg);flex:none!important;position:relative}
.cel .tela{width:100%;height:100%;border-radius:50px;overflow:hidden;position:relative;background:var(--card2)}
.cel .tela img{width:100%;height:100%;object-fit:cover;display:block}
.cel .ilha{position:absolute;top:24px;left:50%;transform:translateX(-50%);width:110px;height:32px;border-radius:20px;background:#171516;z-index:2}
.cel .topo{position:absolute;top:70px;left:22px;right:22px;display:flex;align-items:center;gap:10px;color:#fff;font:600 17px var(--fTxt);text-shadow:0 1px 6px rgba(0,0,0,.5)}
.cel .av{width:38px;height:38px;border-radius:50%;background:var(--card);border:2px solid #fff;flex:none}
.cel .leg{position:absolute;left:22px;right:22px;bottom:96px;color:#fff;font:700 30px/1.08 var(--fTxt);text-transform:uppercase;text-shadow:0 2px 12px rgba(0,0,0,.55)}
.cel .barra{position:absolute;left:0;right:0;bottom:0;height:84px;background:linear-gradient(transparent,rgba(0,0,0,.55));display:flex;gap:26px;align-items:center;padding:0 28px;color:#fff;font:500 18px var(--fTxt)}
.cel .barra i{width:26px;height:26px;border:2.5px solid #fff;border-radius:8px;display:block}
.cel .barra i.c{border-radius:50%}
/* posts */
.posts{display:flex;gap:34px;justify-content:center;align-items:flex-start}
.post{width:400px;background:#fff;border-radius:26px;padding:16px;box-shadow:0 28px 50px -26px rgba(40,25,20,.5);transform:rotate(var(--r,-2deg));color:#262626;flex:none}
.post .h{display:flex;gap:10px;align-items:center;font:600 17px var(--fTxt);padding:2px 4px 12px}
.post .h .av{width:36px;height:36px;border-radius:50%;background:var(--card2);flex:none}
.post .h small{display:block;font:400 13px var(--fTxt);color:#8a8a8a}
.post .h .pt{margin-left:auto;letter-spacing:2px;color:#8a8a8a}
.post .cap{aspect-ratio:4/5;border-radius:14px;overflow:hidden;position:relative;background:var(--escuro)}
.post .cap img{width:100%;height:100%;object-fit:cover;display:block}
.post .cap .gancho{position:absolute;left:22px;right:22px;top:12%;color:#fff;font:700 28px/1.1 var(--fTxt);text-transform:uppercase;text-align:center;text-shadow:0 2px 14px rgba(0,0,0,.6)}
.post .cap .play{position:absolute;left:50%;top:58%;width:74px;height:74px;margin:-37px;border-radius:50%;background:rgba(255,255,255,.35);backdrop-filter:blur(4px)}
.post .cap .play::after{content:'';position:absolute;left:29px;top:22px;border:15px solid transparent;border-left:23px solid #fff;border-right:0}
.post .cap .vw{position:absolute;left:16px;bottom:14px;color:#fff;font:600 19px var(--fTxt);text-shadow:0 1px 8px rgba(0,0,0,.6)}
.post .f{display:flex;gap:18px;padding:14px 6px 4px;align-items:center}
.post .f i{width:24px;height:22px;border:2.5px solid #262626;border-radius:7px;display:block}
.post .f i.cor{border-radius:50% 50% 50% 50%/60% 60% 40% 40%;border-color:var(--dest2);background:var(--dest2)}
.post .f i.sv{margin-left:auto;border-radius:3px 3px 0 0;width:20px}
/* etiqueta "por que prende" */
.etq{display:flex;gap:26px;align-items:stretch}
.etq .rot{background:var(--etq);color:var(--etqInk);font:var(--titPeso) 60px/1 var(--fTit);padding:18px 24px 22px;align-self:flex-start;transform:rotate(-1deg);white-space:nowrap}
.etq .ex{background:var(--card);padding:26px 32px;font:var(--titPeso) 38px/1.26 var(--fTit);flex:1;outline:none}
.posts+.etq,.cel+.etq{margin-top:-6px}
/* checklist */
.chk{display:flex;flex-direction:column;gap:38px}
.chk .it{display:flex;gap:30px;align-items:flex-start;font:var(--titPeso) 58px/1.12 var(--fTit);outline:none}
.chk .ck{width:62px;height:62px;flex:none;margin-top:2px}
.chk s{white-space:nowrap;text-decoration:none;position:relative;color:var(--mao);font-family:var(--fMao);font-size:1.05em}
.chk s::after{content:'';position:absolute;left:-4%;right:-4%;top:52%;height:4px;background:var(--mao);border-radius:3px;transform:rotate(-3deg)}
/* antes/depois */
.ad{display:flex;gap:26px;align-items:center}
.ad .bx{flex:1;padding:32px 34px;font:var(--titPeso) 40px/1.22 var(--fTit);outline:none}
.ad .a{background:var(--card);color:var(--ink);opacity:.9}
.ad .b{background:var(--etq);color:var(--etqInk);transform:rotate(-1.5deg);box-shadow:0 26px 40px -24px rgba(30,30,60,.5)}
.ad small{display:block;font:600 15px var(--fTxt);letter-spacing:.24em;text-transform:uppercase;opacity:.7;margin-bottom:12px}
.ad .flecha{font:400 70px var(--fTxt);color:var(--dest);flex:none}
/* moldes */
.moldes{display:flex;gap:22px;justify-content:center;padding:10px 0}
.molde{width:292px;background:#fbf9f6;border-radius:20px;padding:24px 26px 28px;box-shadow:0 22px 40px -22px rgba(40,25,20,.45);font:500 28px/1.28 var(--fTxt);color:#3a3a3a;transform:rotate(var(--r));outline:none}
.molde small{display:block;font:600 13px var(--fTxt);letter-spacing:.24em;text-transform:uppercase;color:#9a948e;margin-bottom:10px}
.molde b{color:var(--dest);font-weight:600}
.faixa .d{color:var(--etq)}
/* comentário */
.coment{display:flex;align-items:center;gap:20px;background:#fff;border-radius:999px;padding:16px 18px 16px 22px;box-shadow:0 22px 44px -22px rgba(40,25,20,.5);margin:0 10px}
.coment .av{width:56px;height:56px;border-radius:50%;background:var(--card2);flex:none}
.coment .w{flex:1;font:600 42px var(--fTxt);color:#262626;letter-spacing:.02em}
.coment .w::after{content:'';display:inline-block;width:3px;height:42px;background:#262626;vertical-align:-6px;margin-left:4px}
.coment .env{width:70px;height:70px;border-radius:50%;background:var(--dest2);flex:none;position:relative}
.coment .env::after{content:'';position:absolute;left:21px;top:22px;border:13px solid transparent;border-left:27px solid #fff;border-right:0;transform:rotate(-28deg)}
/* foto */
.foto{align-self:center;overflow:hidden;background:var(--card2);box-shadow:0 30px 60px -30px rgba(40,25,20,.55);flex:none!important}
.foto img{width:100%;height:100%;object-fit:cover;display:block}
.foto.arco{width:620px;height:720px;flex:0 1 720px!important;min-height:300px;border-radius:310px 310px 26px 26px}
.foto.ret{width:100%;height:600px;flex:0 1 600px!important;min-height:260px;border-radius:26px;transform:rotate(-1.2deg)}
.foto.meia{width:420px;height:560px;border-radius:210px 210px 22px 22px}
/* faixa com linhas (assinatura) */
.faixa{background:var(--card2);color:var(--ink);padding:26px 40px;font:var(--titPeso) 40px/1.2 var(--fTit);text-align:center;border-top:3px solid var(--dest);border-bottom:3px solid var(--dest);margin:0 -84px;outline:none}
.fecho{position:absolute;left:0;right:0;bottom:0;height:120px;background:var(--escuro);color:var(--escuroInk);display:flex;align-items:center;justify-content:center;gap:40px;font:500 24px var(--fTxt);letter-spacing:.06em}
.palco.comfecho{padding-bottom:190px}
.palco{padding-bottom:110px!important}.palco.comfecho{padding-bottom:200px!important}
/* espaço reservado para imagem */
.vaga{width:100%;height:100%;border:4px dashed var(--dest);border-radius:inherit;background:repeating-linear-gradient(-45deg,transparent 0 22px,rgba(0,0,0,.035) 22px 44px),var(--card);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;text-align:center;padding:40px;color:var(--ink)}
.vaga span{font-size:64px}.vaga b{font:600 30px var(--fTxt);text-transform:lowercase}.vaga small{font:400 26px/1.3 var(--fTxt);opacity:.75;max-width:90%}
.vaga.nacel,.vaga.nocard{border-radius:0;border-width:3px}.vaga.nocard{position:absolute;inset:0}.vaga.nacel small,.vaga.nocard small{font-size:20px}.vaga.nacel b,.vaga.nocard b{font-size:22px}.vaga.nacel span,.vaga.nocard span{font-size:44px}
/* número */
.numero{display:flex;align-items:baseline;gap:30px}
.numero .n{font:var(--titPeso) 330px/.85 var(--fTit);color:var(--dest);letter-spacing:-.04em}
.numero .t{font:var(--titPeso) 46px/1.2 var(--fTit);outline:none}
/* documento */
.doc{background:#fff;border-radius:18px;padding:28px 32px;box-shadow:0 30px 56px -28px rgba(40,25,20,.5);transform:rotate(2deg);color:#333;width:620px;align-self:flex-end}
.doc .dt{font:600 20px var(--fTxt);border-bottom:1.5px solid #eee;padding-bottom:12px;margin-bottom:16px}
.doc p{margin:0 0 12px;font:400 17px/1.45 var(--fTxt);color:#555}
.doc p b{color:#222}
.doc .ln{height:11px;border-radius:6px;background:#ececec;margin:12px 0}
`;
let gURL=null;function graoUrl(){if(gURL)return gURL;const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d'),d=x.createImageData(256,256);
  for(let i=0;i<d.data.length;i+=4){const v=Math.random();d.data[i]=88;d.data[i+1]=74;d.data[i+2]=64;d.data[i+3]=v<.5?0:Math.round((v-.5)*120)}x.putImageData(d,0,0);return gURL=c.toDataURL('image/png')}
let cssPronto=false;
function escopo(css){return css.replace(/(^|})\s*([^{}@\s][^{}]*)\{/g,(m,fim,sel)=>`${fim}\n${sel.split(',').map(x=>{x=x.trim();return x.startsWith('.palco')?x:'.palco '+x}).join(',')}{`)}
function injetaCss(){if(cssPronto)return;const s=document.createElement('style');s.id='palco-css';s.textContent=escopo(CSS());document.head.appendChild(s);cssPronto=true}

/* ---------- estilos ---------- */
const ESTILOS={
  argila:{nome:'argila',bg:'#efe7df',ink:'#3e4d59',dest:'#a5634a',dest2:'#a5634a',etq:'#3e4d59',etqInk:'#f5f2ee',mao:'#a5634a',card:'#e4d8cd',card2:'#d6c4b4',escuro:'#3e4d59',escuroInk:'#f5f2ee',tit:'dm',destF:'instrument',txt:'poppins',maoF:'caveat',grao:.5,titPeso:400,titLs:'-.012em'},
  _linho:{nome:'linho rosé',bg:'#f2ebe6',ink:'#3e4d59',dest:'#ab8e86',dest2:'#ab8e86',etq:'#3e4d59',etqInk:'#f5f2ee',mao:'#ab8e86',card:'#e8dcd6',card2:'#d9c4bd',escuro:'#3e4d59',escuroInk:'#f5f2ee',tit:'dm',destF:'seasons',txt:'poppins',maoF:'caveat',grao:.38,titPeso:400,titLs:'-.012em'},
  galeria:{nome:'galeria',bg:'#f7f5f1',ink:'#1f1f1f',dest:'#1f1f1f',dest2:'#b0533a',etq:'#1f1f1f',etqInk:'#f7f5f1',mao:'#b0533a',card:'#ecebe6',card2:'#dcd9d1',escuro:'#1f1f1f',escuroInk:'#f7f5f1',tit:'instrument',destF:'instrument',txt:'poppins',maoF:'caveat',grao:.22,titPeso:400,titLs:'-.02em'},
  noite:{nome:'noite',bg:'#25221f',ink:'#efe7dc',dest:'#e0b49a',dest2:'#e0b49a',etq:'#e0b49a',etqInk:'#25221f',mao:'#e0b49a',card:'#34302c',card2:'#45403a',escuro:'#efe7dc',escuroInk:'#25221f',tit:'dm',destF:'instrument',txt:'poppins',maoF:'caveat',grao:.35,titPeso:400,titLs:'-.012em'}
};
function estiloMarca(neg,moderno){const c=(neg&&neg.cores)||[];const ok=x=>/^#[0-9a-f]{6}$/i.test(x||'');
  const fundo=ok(c[0])?c[0]:'#f5f2ee',ink=ok(c[1])?c[1]:'#3e4d59',dest=ok(c[2])?c[2]:'#ab8e86';
  return moderno?{nome:'moderno',bg:fundo,ink,dest,dest2:dest,etq:ink,etqInk:fundo,mao:dest,card:mistura(fundo,dest,.22),card2:mistura(fundo,dest,.45),escuro:ink,escuroInk:fundo,tit:'poppins',destF:'seasons',txt:'poppins',maoF:'caveat',grao:.25,titPeso:600,titLs:'-.03em'}
  :{nome:'o estilo da marca',bg:mistura(fundo,dest,.06),ink,dest,dest2:dest,etq:ink,etqInk:fundo,mao:dest,card:mistura(fundo,dest,.22),card2:mistura(fundo,dest,.45),escuro:ink,escuroInk:fundo,tit:'dm',destF:'seasons',txt:'poppins',maoF:'caveat',grao:.38,titPeso:400,titLs:'-.012em'}}
function mistura(a,b,k){const p=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));const x=p(a),y=p(b);return '#'+x.map((v,i)=>Math.round(v+(y[i]-v)*k).toString(16).padStart(2,'0')).join('')}
function vars(e){const f=k=>FAM[k]||FAM.dm;return `--bg:${e.bg};--ink:${e.ink};--dest:${e.dest};--dest2:${e.dest2||e.dest};--etq:${e.etq};--etqInk:${e.etqInk};--mao:${e.mao};--card:${e.card};--card2:${e.card2};--escuro:${e.escuro};--escuroInk:${e.escuroInk};--fTit:${f(e.tit)};--fDest:${f(e.destF)};--fTxt:${f(e.txt||'poppins')};--fMao:${f(e.maoF||'caveat')};--grao:${e.grao??.4};--titPeso:${e.titPeso||400};--titLs:${e.titLs||'-.01em'}`}

/* ---------- utilidades ---------- */
const esc=s=>String(s??'').replace(/[&<>"]/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[m]));
const SUB=`<svg viewBox="0 0 200 20" preserveAspectRatio="none"><path d="M2 13 C 40 6, 90 4, 130 9 S 185 15, 198 6" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round"/></svg>`;
const caixaAlta=x=>/[A-ZÀ-Ý]/.test(x)&&x===x.toUpperCase();
function rico(t,sub){return esc(t).replace(/\*([^*]+)\*/g,(_,x)=>`<span class="d${caixaAlta(x)?' up':''}">${esc(x).replace(/&amp;/g,'&')}${sub?SUB:''}</span>`)}
function tamTit(t){const n=String(t||'').replace(/\*/g,'').length;return n<=26?96:n<=42?86:n<=60?76:n<=80?66:58}
const SETAS={
  esq:`<svg width="120" height="70" style="left:-128px;top:-6px"><path d="M115 40 C 80 60, 40 55, 10 22" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M8 40 L 9 20 L 28 25" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  cima:`<svg width="70" height="110" style="left:-10px;top:-112px"><path d="M40 105 C 50 70, 30 40, 30 8" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M16 22 L 30 6 L 44 22" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  baixo:`<svg width="70" height="90" style="left:-58px;top:20px"><path d="M50 4 C 20 20, 18 50, 26 82" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M12 68 L 26 84 L 40 68" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  dir:`<svg width="120" height="70" style="right:-128px;top:-6px"><path d="M5 40 C 40 60, 80 55, 110 22" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round"/><path d="M112 40 L 111 20 L 92 25" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`};
const IG=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><circle cx="17.3" cy="6.7" r="1.1" fill="currentColor" stroke="none"/></svg>`;
const CHECK=`<svg class="ck" viewBox="0 0 52 52"><circle cx="26" cy="26" r="22" fill="none" stroke="var(--dest2)" stroke-width="3"/><path d="M15 27 L 23 35 L 38 18" fill="none" stroke="var(--dest2)" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

/* ---------- peças ---------- */
function vaga(b,ctx,cls){if(ctx.exporta||!b.pedir)return '';return `<div class="vaga ${cls||''}"><span>📷</span><b>coloque aqui</b><small>${esc(b.pedir)}</small></div>`}
function foto(fotos,i){if(i==null||i==='')return '';const u=fotos&&fotos.length?fotos[((i|0)%fotos.length+fotos.length)%fotos.length]:null;return u?`<img alt="" src="${esc(u)}">`:''}
let ord=0;const A=(tipo,d,extra='')=>`data-a="${tipo}" data-d="${d}" ${extra}`;
const PECAS={
  contador(b){const v=parseInt(String(b.valor||'0').replace(/\D/g,''))||0;return `<div class="contador" ${A('sobe',.15)}><div class="rot">▶ ${esc(b.rotulo||'visualizações')}</div><div class="num" ${A('conta',.35,`data-v="${v}"`)}>${v.toLocaleString('pt-BR')}</div><div class="seta" ${A('aparece',1.9)}>↗</div></div>`},
  celular(b,fotos,ctx){const im=foto(fotos,b.foto);return `<div class="cel" ${A('sobe',.2)}><div class="tela">${im||vaga(b,ctx,'nacel')}<div class="ilha"></div><div class="topo"><span class="av"></span>${esc(b.perfil||'')}</div>${b.legenda?`<div class="leg">${esc(b.legenda)}</div>`:''}<div class="barra"><i class="c"></i><i></i><i></i></div></div></div>`},
  posts(b,fotos,ctx){const its=(b.itens||[]).slice(0,2);return `<div class="posts">${its.map((p,k)=>`<div class="post" style="--r:${k?2.5:-2.5}deg" ${A('sobe',.2+k*.25)}><div class="h"><span class="av"></span><div>${esc(p.perfil||'')}<small>áudio original</small></div><span class="pt">•••</span></div><div class="cap">${p.foto!=null&&fotos&&fotos.length?foto(fotos,p.foto):(p.pedir&&!ctx.exporta?vaga(p,ctx,'nocard'):'')}${p.gancho?`<div class="gancho">${esc(p.gancho)}</div>`:''}<div class="play"></div>${p.views?`<div class="vw">▶ ${esc(p.views)}</div>`:''}</div><div class="f"><i class="cor"></i><i class="c" style="border-radius:50%"></i><i></i><i class="sv"></i></div></div>`).join('')}</div>`},
  etiqueta(b){return `<div class="etq" ${A('sobe',.6)}><div class="rot" ${A('carimba',.75)}>${esc(b.titulo||'Por que prende:')}</div><div class="ex" data-k="texto">${rico(b.texto)}</div></div>`},
  checklist(b){return `<div class="chk">${(b.itens||[]).slice(0,4).map((it,k)=>{let t=rico(it.texto);if(it.riscar){const r=esc(it.riscar);t=t.replace(r,`<s>${r}</s>`)}return `<div class="it" ${A('sobe',.25+k*.35)}>${CHECK}<div data-k="itens.${k}.texto">${t}</div></div>`}).join('')}</div>`},
  antesdepois(b){return `<div class="ad"><div class="bx a" ${A('sobe',.2)}><small>${esc(b.rotuloA||'original')}</small><span data-k="antes">“${esc(b.antes)}”</span></div><div class="flecha" ${A('aparece',.7)}>→</div><div class="bx b" ${A('sobe',1)}><small>${esc(b.rotuloB||'no meu projeto')}</small><span data-k="depois">“${esc(b.depois)}”</span></div></div>`},
  moldes(b){const r=[-5,2,6];return `<div class="moldes">${(b.itens||[]).slice(0,3).map((m,k)=>`<div class="molde" style="--r:${r[k]}deg" ${A('sobe',.2+k*.2)}><small>molde ${String(k+1).padStart(2,'0')}</small>${esc(m).replace(/\[([^\]]+)\]/g,'<b>[$1]</b>')}</div>`).join('')}</div>`},
  comentario(b){return `<div class="coment" ${A('sobe',.4)}><span class="av"></span><span class="w" ${A('digita',.9,`data-w="${esc(b.palavra||'EU QUERO')}"`)}>${esc(b.palavra||'EU QUERO')}</span><span class="env"></span></div>`},
  foto(b,fotos,ctx){const im=foto(fotos,b.foto);if(!im&&(ctx.exporta||!b.pedir))return '';return `<div class="foto ${b.forma==='ret'?'ret':b.forma==='meia'?'meia':'arco'}" ${A('sobe',.15)}>${im||vaga(b,ctx)}</div>`},
  numero(b){return `<div class="numero" ${A('sobe',.2)}><div class="n">${esc(b.valor)}</div><div class="t" data-k="texto">${rico(b.texto)}</div></div>`},
  documento(b){return `<div class="doc" ${A('sobe',.3)}><div class="dt">${esc(b.titulo||'roteiro')}</div>${(b.linhas||[]).slice(0,4).map(l=>`<p>${esc(l).replace(/^([^:]+:)/,'<b>$1</b>')}</p>`).join('')}<div class="ln" style="width:90%"></div><div class="ln" style="width:70%"></div></div>`},
  faixa(b){return `<div class="faixa" data-k="texto" ${A('sobe',.4)}>${rico(b.texto)}</div>`},
  texto(b){return `<p class="txt ${b.pequeno?'sm':''}" data-k="texto" ${A('sobe',.3)}>${rico(b.texto)}</p>`}
};
const NOTACL={'baixo-esq':'esq','baixo-centro':'centro'};const NOTAPOS={
  'baixo-dir':'right:84px;bottom:70px;text-align:right','baixo-esq':'left:84px;bottom:70px','meio-dir':'right:70px;top:48%;text-align:right','topo-dir':'right:84px;top:190px;text-align:right','baixo-centro':'left:50%;bottom:64px;transform:translateX(-50%) rotate(-3deg);text-align:center'};

function html(sl,estilo,ctx){ctx=ctx||{};const fotos=ctx.fotos||[];const e=estilo||ESTILOS.argila;
  const bl=(sl.blocos||[]).map((b,i)=>{const f=PECAS[b.tipo];return f?f(b,fotos,ctx).replace(/^<(\w+)/,`<$1 data-b="${i}"`):''});
  // celular ou foto meia + texto lado a lado
  const n=sl.nota?`<div class="nota ${NOTACL[sl.notaPos]||''}" data-k="nota" ${A('escreve',1.4)}>${esc(sl.nota)}${SETAS[sl.notaSeta]||''}</div>`:'';
  const olho=sl.cab?`<div class="olho" ${A('aparece',0)}>${esc(sl.cab)}</div>`:'';
  let miolo='';const tit=sl.titulo?olho+`<h2 class="tit" data-k="titulo" ${A('sobe',0)} style="--ts:${sl.ts||tamTit(sl.titulo)}px">${rico(sl.titulo,true)}</h2>`:olho;
  const lado=(sl.blocos||[]).findIndex(b=>b.tipo==='celular'||(b.tipo==='foto'&&b.forma==='meia'));
  if(lado>=0&&sl.blocos.length>1){const outro=bl.filter((_,i)=>i!==lado).join('');miolo=tit+`<div class="p-linha">${bl[lado]}<div style="display:flex;flex-direction:column;gap:34px">${outro}${n.replace('class="nota','class="nota esq')}</div></div>`}
  else if(sl.notaAntes&&bl.length){const u=bl.pop();miolo=(sl.tituloDepois?bl.join('')+tit:tit+bl.join(''))+n+u}
  else miolo=(sl.tituloDepois?bl.join('')+tit:tit+bl.join(''))+n;
  const fe=sl.fecho?`<div class="fecho" ${A('aparece',.2)}>${esc(ctx.perfil||'')}${ctx.site?`<span>${esc(ctx.site)}</span>`:''}</div>`:'';
  return `<div class="palco ${sl.alinha==='centro'?'centro':''} ${sl.fecho?'comfecho':''} ${sl.foco==='peca'?'foco-peca':sl.foco==='titulo'?'foco-titulo':''}" style="${vars(e)}"><div class="grao"></div><div class="luz"></div>
  <div class="cab" ${A('aparece',0)}>${ctx.perfil?`<div class="ig">${IG}<span>${esc(ctx.perfil)}</span></div>`:''}</div>
  <div class="miolo ${sl.topo?'topo':''}">${miolo}</div>${ctx.tot>1?`<div class="pontos">${Array.from({length:ctx.tot},(_,i)=>`<i class="${i===ctx.n?'on':''}"></i>`).join('')}</div>`:''}${fe}</div>`}

/* ---------- animação (determinística: serve para prévia e para o vídeo) ---------- */
const DUR={sobe:.7,aparece:.5,escreve:1.1,conta:1.5,digita:.8,carimba:.35};
const ease=p=>1-Math.pow(1-p,3);
function anima(raiz,t){raiz.querySelectorAll('[data-a]').forEach(el=>{const tipo=el.dataset.a,d=+el.dataset.d||0,p=Math.max(0,Math.min(1,(t-d)/DUR[tipo])),q=ease(p);
  if(el.__base===undefined)el.__base=el.style.transform||'';
  if(tipo==='sobe'){el.style.opacity=q;el.style.translate=`0 ${(1-q)*46}px`}
  else if(tipo==='aparece')el.style.opacity=q;
  else if(tipo==='carimba'){el.style.opacity=p>0?1:0;el.style.scale=String(1+(1-q)*.25)}
  else if(tipo==='escreve'){el.style.clipPath=`inset(-40px ${(1-q)*100}% -40px -140px)`}
  else if(tipo==='conta'){const v=+el.dataset.v||0;el.textContent=Math.round(v*ease(p)).toLocaleString('pt-BR');el.closest('.contador')?.classList.toggle('fim',p>=1)}
  else if(tipo==='digita'){const w=el.dataset.w||'';el.textContent=w.slice(0,Math.ceil(w.length*p))}})}
function fixa(raiz){anima(raiz,99)}

/* ---------- montar ---------- */
function altConteudo(m){const f=m.firstElementChild,l=m.lastElementChild;if(!f)return 0;return l.getBoundingClientRect().bottom-f.getBoundingClientRect().top}
function encaixa(p){const m=p.querySelector('.miolo');if(!m)return;m.style.zoom='';const h=m.clientHeight;if(!h)return;let k=1;
  for(let i=0;i<6&&m.scrollHeight>m.clientHeight+2;i++){k*=Math.max(.8,m.clientHeight/m.scrollHeight)*.98;m.style.zoom=k}
  if(k===1){const esc0=p.getBoundingClientRect().height/p.offsetHeight||1;const c=altConteudo(m)/esc0;if(c>0&&c<h*.72){let z=Math.min(1.2,h*.8/c);m.style.zoom=z;let lim=0;while(lim++<8&&z>1&&[...m.children].some(x=>{const r=x.getBoundingClientRect(),pr=p.getBoundingClientRect();return r.left<pr.left+56*esc0||r.right>pr.right-56*esc0})){z=Math.max(1,z-.05);m.style.zoom=z}}}}
function monta(alvo,sl,estilo,ctx){injetaCss();alvo.innerHTML=html(sl,estilo,ctx);const p=alvo.firstElementChild;fixa(p);encaixa(p);return p}

/* ---------- exportar ---------- */
let fontCss=null;
async function fontesEmbutidas(base){if(fontCss)return fontCss;const F=FONTES_T();const urls=[...F.matchAll(/url\('([^']+)'\)/g)].map(m=>m[1]);let css=F;
  for(const u of urls){try{const b=await (await fetch(new URL(u,base||location.href))).blob();const d=await new Promise(r=>{const fr=new FileReader();fr.onload=()=>r(fr.result);fr.readAsDataURL(b)});css=css.split(`url('${BASE}${u}')`).join(`url('${BASE}${d}')`)}catch(e){}}
  return fontCss=css}
async function paraCanvas(no){const css=await fontesEmbutidas();return htmlToImage.toCanvas(no,{width:W,height:H,pixelRatio:1,fontEmbedCSS:css,cacheBust:false,skipAutoScale:true,style:{transform:'none',margin:'0'}})}
async function paraPng(no){const cv=await paraCanvas(no);return new Promise(r=>cv.toBlob(r,'image/png'))}
async function prontas(){injetaCss();await Promise.all(["400 60px 'P DM Serif'","italic 400 60px 'P Instrument'","400 60px 'P Instrument'","500 40px 'P Caveat'","400 30px 'P Poppins'","500 30px 'P Poppins'","600 30px 'P Poppins'","700 30px 'P Poppins'","italic 400 60px 'P Seasons'"].map(f=>document.fonts.load(f).catch(()=>{})))}
/* vídeo de um slide: captura os quadros e grava em tempo real */
async function video(no,{seg=4,fps=20,progresso}={}){const n=Math.round(seg*fps),quadros=[];
  for(let i=0;i<n;i++){anima(no,i/fps);quadros.push(await createImageBitmap(await paraCanvas(no)));progresso&&progresso(i/n*.85)}fixa(no);
  const cv=document.createElement('canvas');cv.width=W;cv.height=H;const ctx=cv.getContext('2d');ctx.drawImage(quadros[0],0,0);
  const tipo=['video/mp4;codecs=avc1','video/mp4','video/webm;codecs=vp9','video/webm'].find(t=>window.MediaRecorder&&MediaRecorder.isTypeSupported(t));
  if(!tipo)throw new Error('este navegador não grava vídeo');
  const st=cv.captureStream(fps),rec=new MediaRecorder(st,{mimeType:tipo,videoBitsPerSecond:9e6}),ped=[];rec.ondataavailable=e=>e.data.size&&ped.push(e.data);
  const fim=new Promise(r=>rec.onstop=r);rec.start();const t0=performance.now();
  await new Promise(ok=>{const loop=()=>{const i=Math.floor((performance.now()-t0)/1000*fps);if(i>=n+fps){rec.stop();return ok()}ctx.drawImage(quadros[Math.min(i,n-1)],0,0);progresso&&progresso(.85+.15*Math.min(1,i/n));requestAnimationFrame(loop)};loop()});
  await fim;quadros.forEach(q=>q.close());return {blob:new Blob(ped,{type:tipo.split(';')[0]}),ext:tipo.includes('mp4')?'mp4':'webm'}}

export const Palco={base:(b)=>{BASE=b},encaixa,W,H,ESTILOS,FAM,mistura,estiloMarca,html,monta,anima,fixa,paraPng,paraCanvas,video,prontas,PECAS:Object.keys(PECAS),injetaCss};

