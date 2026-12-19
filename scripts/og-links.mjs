/* Artes de prévia dos links públicos (WhatsApp): fonte da planê (Poppins + The Seasons). Uso: node scripts/og-links.mjs */
import { chromium } from 'playwright-core'
import { writeFileSync, readFileSync } from 'node:fs'
const [,, outDir = 'public/og', fontDir = 'src/fonts'] = process.argv
const P = {
  star: 'm12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z',
  image: 'M4 5h16a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1M3 16l5-5 5 5 3-3 5 5M15.5 10.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3',
  file: 'M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8zM14 3v5h5M9 13h6M9 17h6',
  pen: 'M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16zM13.5 6.5l4 4',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z',
}
const svg = (d, s = 44) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`
const ARTS = {
  avaliacao: { kick: 'avaliação', title: 'como foi o seu <em>projeto?</em>', sub: 'Leva um minuto: as estrelas e uma frase.', icons: Array(5).fill(P.star) },
  painel: { kick: 'painel do projeto', title: 'o seu projeto, <em>num lugar só</em>', sub: 'Imagens para aprovar, etapas, prazos e arquivos.', icons: [P.image] },
  proposta: { kick: 'proposta', title: 'a sua proposta <em>chegou</em>', sub: 'Veja os detalhes, escolha e aprove pelo celular.', icons: [P.file] },
  contrato: { kick: 'contrato', title: 'contrato para <em>assinar</em>', sub: 'Leia com calma e assine pelo celular.', icons: [P.pen] },
  briefing: { kick: 'briefing', title: 'vamos começar o seu <em>projeto</em>', sub: 'Responda no seu tempo, do celular ou do computador.', icons: [P.edit] },
}
const FONT = readFileSync(fontDir + '/the-seasons-italic.woff2').toString('base64')
const browser = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium' })
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
for (const [k, a] of Object.entries(ARTS)) {
  await page.setContent(`<!doctype html><html><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Poppins:wght@200;300;400&display=block"><style>
  @font-face { font-family: Seasons; src: url(data:font/woff2;base64,${FONT}); }
  *{box-sizing:border-box} body{margin:0;width:1200px;height:630px;background:#f5f1ee;font-family:Poppins,sans-serif;color:#3e4b57;display:flex;align-items:center;}
  .wrap{padding:0 110px;width:100%}
  .icons{display:flex;gap:14px;color:#a88a80;margin-bottom:46px}
  .kick{font-size:18px;font-weight:300;letter-spacing:.34em;text-transform:uppercase;color:#a88a80;display:flex;align-items:center;gap:18px;margin-bottom:22px}
  .kick:before{content:'';width:46px;height:1px;background:#a88a80}
  h1{margin:0;font-weight:300;font-size:64px;line-height:1.1;letter-spacing:-.03em;max-width:1000px;white-space:nowrap}
  h1 em{font-family:Seasons,serif;font-weight:400;font-style:italic;color:#a88a80;font-size:1.12em;letter-spacing:0;padding-left:.16em}
  p{margin:30px 0 0;font-size:26px;font-weight:300;color:#6b7680}
  .line{position:absolute;left:110px;right:110px;bottom:64px;height:1px;background:#e2d8d2}
  </style></head><body><div class="wrap"><div class="icons">${a.icons.map((d) => svg(d)).join('')}</div><div class="kick">${a.kick}</div><h1>${a.title}</h1><p>${a.sub}</p></div><div class="line"></div></body></html>`)
  await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(600); console.log(k, await page.evaluate(() => document.fonts.check('300 20px Poppins')))
  writeFileSync(`${outDir}/${k}.jpg`, await page.screenshot({ type: 'jpeg', quality: 88 }))
}
await browser.close()
