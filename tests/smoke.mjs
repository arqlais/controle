/* Teste de fumaça: as ações do dia a dia continuam funcionando depois de cada atualização.
   Uso: npm run test:smoke  (gera a versão de teste e abre no Chromium sem janela). */
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

const PORT = 4199
const server = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: process.argv[2] || 'dist-test', stdio: 'ignore' })
await new Promise((r) => setTimeout(r, 800))
const exe = process.env.CHROMIUM || (existsSync('/opt/pw-browsers/chromium') ? '/opt/pw-browsers/chromium' : undefined)
const browser = await chromium.launch(exe ? { executablePath: exe } : {})
let fails = 0
const ok = (cond, msg) => { console.log(`${cond ? '✓' : '✗'} ${msg}`); if (!cond) fails++ }

try {
  for (const vp of [{ width: 1440, height: 900, name: 'computador' }, { width: 375, height: 812, name: 'celular' }]) {
    const page = await browser.newPage({ viewport: vp })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`http://localhost:${PORT}/#/projetos`)
    await page.waitForTimeout(900)
    const stored = () => page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); return k ? JSON.parse(localStorage[k]) : null })
    const go = (h) => page.evaluate((h) => (location.hash = h), h)

    // 1. demanda com sinal pago: passa por TODAS as fases, inclusive voltar para "em alinhamento"
    await go('#/projetos'); await page.waitForTimeout(400)
    if (vp.width > 800) {
      const sel = page.locator('.kcard:not(.kcard-draft) select.status-select').first()
      const values = await sel.locator('option').evaluateAll((os) => os.map((o) => o.value))
      const id = await page.locator('.kcard').first().evaluate((el) => el.closest('[data-id]')?.getAttribute('data-id') ?? '')
      for (const v of [...values, 'briefing']) {
        const card = page.locator('.kcard:not(.kcard-draft) select.status-select').first()
        // o card muda de coluna: procura a demanda de novo pelo título
        await card.selectOption(v); await page.waitForTimeout(250)
        if (await page.locator('.modal').count()) { await page.locator('.modal-foot .btn').last().click(); await page.waitForTimeout(200) }
      }
      ok(errors.length === 0, `${vp.name}: quadro troca de fase sem erro`)
    }
    // mais direto: pega uma demanda com sinal pago e força cada fase pela lista
    await page.evaluate(() => localStorage.setItem('proj-view', 'lista'))
    await go('#/inicio'); await page.waitForTimeout(200); await go('#/projetos'); await page.waitForTimeout(500)
    // garante que os dados estão gravados (o exemplo só é salvo depois da primeira alteração)
    if (!(await stored())) {
      await go('#/orcamentos'); await page.waitForTimeout(400)
      const q = page.locator('select[aria-label="Status do orçamento"]').first()
      const v0 = await q.inputValue(); await q.selectOption(v0 === 'rascunho' ? 'enviado' : 'rascunho'); await page.waitForTimeout(200); await q.selectOption(v0); await page.waitForTimeout(300)
    }
    const data0 = await stored()
    const paid = data0?.projects.find((p) => p.payments[0]?.paidDate)
    if (paid) {
      await go(`#/projetos/${paid.id}`); await page.waitForTimeout(500)
      const statusSel = page.locator('select').filter({ has: page.locator('option[value="briefing"]') }).first()
      const all = await statusSel.locator('option').evaluateAll((os) => os.map((o) => o.value))
      for (const v of all) {
        await statusSel.selectOption(v); await page.waitForTimeout(250)
        // fases importantes perguntam antes (pagamentos, data de entrega): confirma
        if (await page.locator('.modal').count()) {
          if (v === 'entregue') { const box = page.locator('.modal .status-q input[type=checkbox]').first(); if (await box.count()) await box.check() }
          await page.locator('.modal-foot .btn').last().click(); await page.waitForTimeout(250)
        }
        const now = (await stored()).projects.find((p) => p.id === paid.id).status
        ok(now === v, `${vp.name}: demanda com sinal pago vai para "${v}"`)
        if (v === 'entregue') {
          const pr = (await stored()).projects.find((p) => p.id === paid.id)
          ok(!!pr.deliveredDate && pr.tasks.every((t) => t.done), `${vp.name}: ao entregar, pergunta e registra data e etapas`)
        }
      }
    } else ok(false, `${vp.name}: não achei demanda com sinal pago no exemplo`)

    // 2. orçamento: status muda na lista
    await go('#/orcamentos'); await page.waitForTimeout(500)
    const qsel = page.locator('select[aria-label="Status do orçamento"]').first()
    for (const v of ['recusado', 'enviado', 'rascunho']) {
      await qsel.selectOption(v); await page.waitForTimeout(250)
      ok((await qsel.inputValue()) === v, `${vp.name}: orçamento muda para "${v}"`)
    }

    // 3. pagamento: marcar e desfazer no financeiro
    await go('#/financeiro'); await page.waitForTimeout(500)
    const before = (await stored())?.projects.flatMap((p) => p.payments).filter((x) => x.paidDate).length ?? 0
    const btn = page.getByRole('button', { name: /marcar pago/i }).first()
    if (await btn.count()) {
      await btn.click(); await page.waitForTimeout(300)
      const after = (await stored()).projects.flatMap((p) => p.payments).filter((x) => x.paidDate).length
      ok(after === before + 1, `${vp.name}: marcar pagamento`)
    }

    // 3b. orçamento: colar a resposta do cliente marca as plantas; campo de m² apaga o zero; cobrar junto
    await go('#/orcamentos/novo'); await page.waitForTimeout(500)
    // orçamento novo pergunta para quem é
    if (await page.locator('.aud-option').count()) await page.locator('.aud-option[data-audience=parceiro]').click()
    await page.getByRole('button', { name: 'colar resposta' }).click()
    await page.locator('.scope-text').fill('plantas executivas:\n- planta de layout (mobiliário)\n- \u2060planta elétrica\n\ndetalhamentos (caso precise):\n- marcenaria\n- serralheria com vidraçaria')
    await page.getByRole('button', { name: 'marcar no orçamento' }).click(); await page.waitForTimeout(300)
    const descs = await page.locator('.q-item textarea').evaluateAll((els) => els.map((e) => e.value))
    ok(descs.length === 2 && descs[0].includes('planta elétrica') && descs[1].includes('serralheria com vidraçaria'), `${vp.name}: resposta do cliente vira executivo + detalhamento`)
    const qty = page.locator('.q-item').first().locator('input[type=number]').first()
    await qty.fill(''); await qty.type('34')
    ok((await qty.inputValue()) === '34', `${vp.name}: área do serviço aceita 34 sem sobrar o 0`)
    // cada planta marcada soma no valor (área grande para não cair no valor mínimo)
    await qty.fill('300'); await page.waitForTimeout(100)
    const priceOf = () => page.locator('.q-item').first().locator('.money-input input').last().inputValue().then(Number)
    const priceBefore = await priceOf()
    await page.locator('.q-item').first().getByRole('button', { name: 'planta de forro' }).click(); await page.waitForTimeout(150)
    ok((await priceOf()) > priceBefore, `${vp.name}: marcar uma planta aumenta o valor pelo m²`)
    // arquivo aberto: soma a taxa interna e muda o texto de entrega, sem falar da taxa no PDF
    const closedPrice = await priceOf()
    await page.locator('.q-more-btn', { hasText: 'arquivo final' }).click(); await page.waitForTimeout(100)
    await page.getByRole('button', { name: 'aberto (editável)', exact: false }).last().click(); await page.waitForTimeout(150)
    const filesText = await page.locator('.field', { hasText: 'formatos de arquivos entregues' }).locator('textarea').inputValue()
    ok((await priceOf()) > closedPrice && /aberto/.test(filesText), `${vp.name}: arquivo aberto soma a taxa e muda a entrega`)
    await page.getByRole('button', { name: 'fechado (PDF)' }).click(); await page.waitForTimeout(150)
    // pavimentos: cada um a mais encarece
    const onePrice = await priceOf()
    await page.getByRole('button', { name: 'Mais um pavimento' }).click(); await page.waitForTimeout(150)
    ok((await priceOf()) > onePrice, `${vp.name}: 2 pavimentos encarecem o executivo`)
    await page.getByRole('button', { name: 'Menos um pavimento' }).click(); await page.waitForTimeout(150)
    await page.locator('.q-item').nth(1).locator('.q-more-btn').click(); await page.waitForTimeout(100)
    await page.locator('.q-item').nth(1).getByText('cobrar junto com o serviço de cima').click(); await page.waitForTimeout(200)
    ok((await page.getByText('Somado ao valor do serviço 01').count()) === 1, `${vp.name}: cobrar dois serviços juntos`)

    // 3c. duas propostas: fechando as duas juntas sai mais barato
    await go('#/orcamentos/novo'); await page.waitForTimeout(500)
    // orçamento novo pergunta para quem é
    if (await page.locator('.aud-option').count()) await page.locator('.aud-option[data-audience=parceiro]').click()
    await page.getByRole('button', { name: 'propostas + juntas' }).click(); await page.waitForTimeout(150)
    await page.locator('.q-item-head select').nth(0).selectOption('render-vray')
    await page.locator('.q-item-head select').nth(1).selectOption('render-ia'); await page.waitForTimeout(150)
    const comboSec = page.locator('section.card', { has: page.locator('h3', { hasText: 'fechando as duas juntas' }) })
    await comboSec.getByRole('button', { name: '10%' }).click(); await page.waitForTimeout(150)
    const [sep, joint] = await comboSec.locator('.quote-totals b').allInnerTexts()
    const num = (t) => Number(t.replace(/[^\d,]/g, '').replace(',', '.'))
    ok(num(joint) > 0 && num(joint) < num(sep), `${vp.name}: duas propostas com desconto para fechar juntas`)

    // 3d. cliente final: escolhe o tipo de projeto e a proposta sai em slides com as etapas
    await go('#/orcamentos/novo'); await page.waitForTimeout(500)
    {
      if (await page.locator('.aud-option').count()) {
        await page.locator('.aud-option[data-audience=final]').click(); await page.waitForTimeout(200)
        await page.locator('.proc-card').first().click(); await page.waitForTimeout(400)
      } else {
        await page.locator('.field', { hasText: 'para quem é' }).getByRole('button', { name: 'cliente final' }).click(); await page.waitForTimeout(400)
      }
      await page.locator('#q-client').fill('Mar'); await page.waitForTimeout(150)
      ok(await page.locator('.cp-list li').count() > 0, `${vp.name}: cliente aparece enquanto digita`)
      await page.keyboard.press('Enter'); await page.waitForTimeout(300)
      await page.getByRole('button', { name: 'propostas + juntas' }).click(); await page.waitForTimeout(400)
      ok(await page.locator('.sp-rail li').count() >= 3, `${vp.name}: proposta de cliente final com as etapas`)
      ok(await page.locator('.sp-combo-total').count() >= 1, `${vp.name}: slides mostram o valor fechando juntas`)
    }

    // 3e. documentos e etapas de trabalho
    await go('#/documentos'); await page.waitForTimeout(600)
    ok(await page.locator('.docs-card-icon').count() === 3 && await page.locator('.docs-card:not(.docs-card-icon)').count() === 4, `${vp.name}: documentos (proposta, recibo, contrato + guia, placa, briefing, apresentação)`)
    await page.locator('.docs-card:not(.docs-card-icon)').nth(1).click(); await page.waitForTimeout(500)
    await page.getByLabel('Para onde o QR code leva').fill('@estudio'); await page.waitForTimeout(200)
    ok(await page.locator('.pq-code path').count() === 1, `${vp.name}: placa de obra gera o QR code`)
    await page.locator('.dk-page .back').click(); await page.waitForTimeout(300)
    ok(await page.getByRole('button', { name: 'Voltar sem salvar' }).count() === 1, `${vp.name}: documento pergunta antes de sair sem salvar`)
    await page.getByRole('button', { name: 'Salvar e voltar' }).click(); await page.waitForTimeout(300)
    await go('#/processos'); await page.waitForTimeout(400)
    ok(await page.locator('.step-card').count() > 0, `${vp.name}: etapas de trabalho (cliente final)`)

    // 3e2. manual por plano
    await go('#/manual'); await page.waitForTimeout(400)
    await page.locator('.manual-plan-tabs button', { hasText: 'Essencial' }).click(); await page.waitForTimeout(150)
    const offEss = await page.locator('.manual-tool.is-off').count()
    await page.locator('.manual-plan-tabs button', { hasText: 'Estúdio' }).click(); await page.waitForTimeout(150)
    ok(offEss > 0 && await page.locator('.manual-tool.is-off').count() === 0, `${vp.name}: manual mostra o que cada plano tem`)
    await page.locator('.manual-track button', { hasText: 'cliente final' }).click(); await page.waitForTimeout(150)
    ok(await page.locator('.manual-step').count() === 8, `${vp.name}: manual tem a jornada do cliente final`)

    // 3f. link do briefing abre só com a cópia que vai dentro dele (sem nuvem)
    const packed = await page.evaluate(async () => {
      const payload = { title: 'Teste', clientName: 'Ana', studio: 'estúdio', owner: 'Laís', accent: '#a88a80', intro: 'oi', phone: '31999999999', sections: [{ id: 'a', title: 'a' }], questions: [{ id: 'q1', section: 'a', label: 'Quer TV?', kind: 'choice', options: ['sim', 'não'] }, { id: 'q2', section: 'a', label: 'Polegadas', kind: 'choice', options: ['32', '43'], showIf: { q: 'q1', is: 'sim' } }] }
      const res = new Response(new Blob([new TextEncoder().encode(JSON.stringify(payload))]).stream().pipeThrough(new CompressionStream('deflate-raw')))
      const out = new Uint8Array(await res.arrayBuffer()); let s = ''; for (const b of out) s += String.fromCharCode(b)
      return 'z' + btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
    })
    await go(`#/briefing/00000000-0000-0000-0000-00000000000${vp.width > 800 ? 1 : 2}/${packed}`); await page.waitForTimeout(700)
    ok((await page.locator('.bf-public h1').first().textContent()) === 'Teste', `${vp.name}: link do briefing abre pela cópia do link`)
    await page.locator('.bf-cover .bf-send').click(); await page.waitForTimeout(300)
    await page.getByRole('radio', { name: 'sim' }).click(); await page.waitForTimeout(150)
    ok(await page.locator('.bf-sub').count() === 1, `${vp.name}: sub-pergunta aparece com a resposta`)
    await page.getByText('enviar respostas').click(); await page.waitForTimeout(500)
    ok(await page.locator('a[href*="whatsapp"], a[href*="wa.me"]').count() >= 1, `${vp.name}: sem nuvem, as respostas vão pelo WhatsApp`)
    await go('#/inicio'); await page.waitForTimeout(400)

    // 4. todas as páginas abrem sem erro e sem passar da largura da tela
    for (const r of ['inicio', 'projetos', 'clientes', 'financeiro', 'agenda', 'orcamentos', 'config', 'manual', 'perfil', 'orcamentos/novo', 'documentos', 'processos', 'briefings']) {
      await go(`#/${r}`); await page.waitForTimeout(300)
      const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)
      ok(!wide, `${vp.name}: página ${r} cabe na tela`)
    }
    ok(errors.length === 0, `${vp.name}: nenhum erro de JavaScript${errors.length ? ' → ' + errors.join(' | ') : ''}`)
    await page.close()
  }
  // 4b. contrato: link de assinatura → cliente assina no celular → confirmação colada vale
  {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`http://localhost:${PORT}/#/contratos`); await page.waitForTimeout(900)
    await page.locator('text=Contrato — Renders').first().click(); await page.waitForTimeout(700)
    await page.getByRole('button', { name: /criar link de assinatura/ }).click(); await page.waitForTimeout(1000)
    const link = await page.locator('.sg-link input').inputValue()
    ok(link.includes('#/assinar/'), 'contrato: cria o link de assinatura')
    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, permissions: ['geolocation'], geolocation: { latitude: -19.92, longitude: -43.94 } })
    const m = await mctx.newPage()
    m.on('pageerror', (e) => errors.push(e.message))
    await m.goto(link.replace(/^https?:\/\/[^/]+\//, `http://localhost:${PORT}/`)); await m.waitForTimeout(1200)
    ok(await m.locator('.cs-doc .contract-page').count() > 0, 'contrato: cliente abre o contrato pelo link')
    await m.getByPlaceholder('como no documento').fill('Beatriz Souza Lima'); await m.getByPlaceholder('só os números').fill('12345678909')
    await m.getByPlaceholder('para receber a cópia').fill('beatriz@exemplo.com')
    // assinatura desenhada com o "dedo"
    await m.locator('.sp-area').scrollIntoViewIfNeeded()
    const pad = await m.locator('.sp-area').boundingBox()
    await m.mouse.move(pad.x + 40, pad.y + pad.height * 0.6); await m.mouse.down()
    for (let k = 1; k <= 12; k++) await m.mouse.move(pad.x + 40 + k * 20, pad.y + pad.height * (0.6 + 0.2 * Math.sin(k)), { steps: 2 })
    await m.mouse.up(); await m.waitForTimeout(200)
    await m.locator('.cs2-agree input').last().check(); await m.getByRole('button', { name: 'assinar contrato' }).click(); await m.waitForTimeout(800)
    ok(await m.locator('.cd-done .sg-glyph').count() === 1, 'contrato: assinatura desenhada com o dedo')
    const wa = await m.locator('.cs2-done-acts a').getAttribute('href')
    const msg = decodeURIComponent(new URL(wa).searchParams.get('text'))
    ok(/código da assinatura: z/.test(msg), 'contrato: assinatura gera a confirmação para o WhatsApp')
    await page.locator('.sg-paste textarea').fill(msg); await page.getByRole('button', { name: 'registrar assinatura' }).click(); await page.waitForTimeout(500)
    ok(((await page.locator('.sg-done b').textContent()) ?? '').includes('Beatriz Souza Lima'), 'contrato: confirmação colada registra a assinatura')
    ok(await page.locator('.c-signed').count() > 0 && await page.locator('.c-sign .sg-glyph, .lc-sign-box .sg-glyph').count() > 0, 'contrato: assinatura desenhada aparece no PDF')
    ok(await page.locator('.c-cert').count() > 0, 'contrato: PDF ganha o certificado de assinatura')
    ok(errors.length === 0, `contrato: nenhum erro de JavaScript${errors.length ? ' → ' + errors.join(' | ') : ''}`)
    await m.close(); await page.close()
  }
  // 4b2. anexar o próprio contrato (Word) vira modelo editável, com sugestões de etiquetas
  {
    const { default: JSZip } = await import('jszip')
    const P = (t, b) => `<w:p><w:r>${b ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${t}</w:t></w:r></w:p>`
    const zip = new JSZip()
    zip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${[P('Contrato de Arquitetura', true), P('Contratante: Maria da Silva, CPF 123.456.789-09.'), P('Cláusula 1 – Do valor', true), P('O valor é de R$ 12.500,00.'), P('__________________'), P('CONTRATANTE')].join('')}</w:body></w:document>`)
    const buffer = await zip.generateAsync({ type: 'nodebuffer' })
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`http://localhost:${PORT}/#/contratos`); await page.waitForTimeout(900)
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: /anexar meu contrato/ }).first().click()])
    await fc.setFiles({ name: 'Meu contrato.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer }); await page.waitForTimeout(1200)
    const text = await page.locator('.ct-templates .pf-contract-text').inputValue()
    ok(/^CONTRATO DE ARQUITETURA/.test(text) && text.includes('CLÁUSULA 1') && !/CONTRATANTE\s*$/.test(text) && !text.includes('____') && await page.getByRole('button', { name: 'usar o desenho do arquivo' }).count() === 1, 'contrato: Word anexado entra no modelo do sistema (títulos de cláusula, sem linhas de assinatura) com opção de usar o desenho do arquivo')
    ok(await page.locator('.ct-swap-list li').count() >= 2, 'contrato: sugere trocar CPF e valor por etiquetas')
    await page.locator('.ct-swap-manual input').fill('Maria da Silva'); await page.locator('.ct-swap-manual .btn').click(); await page.waitForTimeout(300)
    ok((await page.locator('.ct-templates .pf-contract-text').inputValue()).includes('{contratante}'), 'contrato: troca o nome do cliente pela etiqueta')
    ok(errors.length === 0, `contrato anexado: nenhum erro de JavaScript${errors.length ? ' → ' + errors.join(' | ') : ''}`)
    await page.close()
  }
  // 4b3. anexar o próprio briefing (Word) vira modelo com partes, perguntas e opções
  {
    const { default: JSZip } = await import('jszip')
    const P = (t, b) => `<w:p><w:r>${b ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${t}</w:t></w:r></w:p>`
    const zip = new JSZip()
    zip.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${[P('Meu Briefing', true), P('Sobre você', true), P('1. Nome completo:'), P('2. Quais ambientes?'), P('☐ Sala'), P('☐ Cozinha'), P('3. Envie fotos do espaço.')].join('')}</w:body></w:document>`)
    const buffer = await zip.generateAsync({ type: 'nodebuffer' })
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`http://localhost:${PORT}/#/briefings`); await page.waitForTimeout(900)
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.getByRole('button', { name: /anexar meu briefing/ }).click()])
    await fc.setFiles({ name: 'Meu briefing.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer }); await page.waitForTimeout(1500)
    const t = await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); return JSON.parse(localStorage[k]).settings.briefingTemplates.at(-1) })
    ok(t?.name === 'Meu Briefing' && t.sections.length === 1 && t.questions.length === 3, 'briefing: Word anexado vira modelo (partes e perguntas)')
    ok(t?.questions[1]?.kind === 'multi' && t.questions[1].options?.join('/') === 'Sala/Cozinha' && t.questions[2]?.kind === 'photos', 'briefing: opções de marcar e pergunta de fotos reconhecidas')
    ok((await page.evaluate(() => location.hash)).startsWith('#/briefings/meu-'), 'briefing: abre o modelo importado para editar')
    ok(errors.length === 0, `briefing anexado: nenhum erro de JavaScript${errors.length ? ' → ' + errors.join(' | ') : ''}`)
    await page.close()
  }
  // 4c. assinatura chega sozinha + painel do cliente (link, recado e central de avisos)
  {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, permissions: ['geolocation'], geolocation: { latitude: -19.92, longitude: -43.94 } })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`http://localhost:${PORT}/#/contratos`); await page.waitForTimeout(900)
    await page.locator('text=Contrato — Renders').first().click(); await page.waitForTimeout(700)
    await page.getByRole('button', { name: /criar link de assinatura/ }).click(); await page.waitForTimeout(1000)
    const link = await page.locator('.sg-link input').inputValue()
    const contractHash = await page.evaluate(() => location.hash)
    const m = await ctx.newPage()
    m.on('pageerror', (e) => errors.push(e.message))
    await m.goto(link.replace(/^https?:\/\/[^/]+\//, `http://localhost:${PORT}/`)); await m.waitForTimeout(1200)
    await m.getByPlaceholder('como no documento').fill('Beatriz Souza Lima'); await m.getByPlaceholder('só os números').fill('12345678909')
    await m.getByPlaceholder('para receber a cópia').fill('beatriz@exemplo.com')
    await m.locator('.sp-area').scrollIntoViewIfNeeded()
    const pad = await m.locator('.sp-area').boundingBox()
    await m.mouse.move(pad.x + 40, pad.y + pad.height * 0.6); await m.mouse.down()
    for (let k = 1; k <= 8; k++) await m.mouse.move(pad.x + 40 + k * 25, pad.y + pad.height * 0.5, { steps: 2 })
    await m.mouse.up()
    await m.locator('.cs2-agree input').last().check(); await m.getByRole('button', { name: 'assinar contrato' }).click(); await m.waitForTimeout(900)
    await m.close()
    await page.bringToFront(); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(1200)
    await page.evaluate((h) => (location.hash = h), contractHash); await page.waitForTimeout(600)
    ok(((await page.locator('.sg-done b').textContent().catch(() => '')) ?? '').includes('Beatriz Souza Lima'), 'contrato: assinatura pelo link chega sozinha no sistema')
    ok(await page.locator('.nt-count').count() === 1, 'avisos: assinatura aparece na central de avisos')
    const cid = await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); const d = JSON.parse(localStorage[k]); return d.contracts.find((c) => c.sign)?.clientId })
    await page.evaluate((id) => (location.hash = `#/clientes/${id}`), cid); await page.waitForTimeout(700)
    await page.getByRole('button', { name: /criar o painel/ }).click(); await page.waitForTimeout(800)
    const plink = await page.locator('.pn-link-row:not(.pn-newlink) input').inputValue()
    ok(plink.includes('#/cliente/'), 'painel: cria o link do painel do cliente')
    await page.locator('.pn-share summary').click()
    const boxes = page.locator('.pn-share input[type=checkbox]:not(:disabled):not(:checked)')
    for (let n = await boxes.count(); n > 0; n--) { await boxes.first().check(); await page.waitForTimeout(80) }
    const pub = await ctx.newPage()
    pub.on('pageerror', (e) => errors.push(e.message))
    await pub.goto(`http://localhost:${PORT}/${plink.slice(plink.indexOf('#'))}`); await pub.waitForTimeout(1500)
    ok(await pub.locator('.cp-gate').count() === 1, 'painel: pede o e-mail para as atualizações ao abrir')
    await pub.locator('.cp-gate input').fill('cliente@exemplo.com'); await pub.locator('.cp-gate-go').click(); await pub.waitForTimeout(500)
    { const t = await pub.title(); ok(/painel do cliente/.test(t) && !/planê/i.test(t), `painel: aba do navegador com o nome do estúdio (${t})`) }
    ok(await pub.locator('.cp-passos li').count() > 0, 'painel: cliente vê os projetos com etapas')
    ok(await pub.locator('.cp-doc.is-ok').count() > 0, 'painel: cliente vê o contrato assinado')
    await pub.locator('.cp-doc.is-ok .btn').first().click(); await pub.waitForTimeout(800)
    ok(await pub.locator('.pn-viewer .c-signed, .pn-viewer .sg-glyph, .pn-viewer .c-sign-typed').count() > 0, 'painel: contrato assinado abre com a assinatura')
    await pub.keyboard.press('Escape')
    await pub.locator('.cp-nv-falar, .pn-fab:visible, .cp-stick-btn.is-falar').first().click(); await pub.waitForTimeout(300)
    await pub.locator('.cp-chat textarea').fill('Pode me mandar a planta atualizada?')
    await pub.getByRole('button', { name: 'Enviar' }).click(); await pub.waitForTimeout(500)
    ok(await pub.locator('.cp-bubble.is-me').count() === 1, 'painel: cliente manda recado pelo chat')
    await pub.close()
    await page.bringToFront(); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(1200)
    await page.locator('.nt-wrap .icon-btn').click(); await page.waitForTimeout(300)
    ok(await page.locator('.nt-list li', { hasText: 'Recado' }).count() === 1, 'avisos: recado do painel aparece na central')
    // imagens para aprovação: envia a versão na demanda → cliente marca um ponto e pede ajustes → volta para a demanda
    await page.keyboard.press('Escape')
    const pidImg = await page.evaluate((cid) => { const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); const d = JSON.parse(localStorage[k]); return d.projects.find((p) => p.clientId === cid)?.id }, cid)
    if (pidImg) {
      await page.evaluate((h) => (location.hash = h), `#/projetos/${pidImg}`); await page.waitForTimeout(700)
      await page.getByRole('button', { name: 'Cena' }).click()
      await page.locator('.rv-add input').fill('Sala · vista 1'); await page.getByRole('button', { name: 'Criar' }).click(); await page.waitForTimeout(300)
      const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAQAAAADCAIAAAA7ljmRAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDK+mmyAAAAABJRU5ErkJggg==', 'base64')
      await page.locator('.rv-card input[type=file]').setInputFiles({ name: 'render.png', mimeType: 'image/png', buffer: png }); await page.waitForTimeout(1200)
      ok(await page.locator('.rv-shot img').count() === 1, 'imagens: versão 1 enviada na demanda')
      ok(/^\d{2}\/\d{2}\/\d{4}$/.test(await page.locator('.rv-due .date-input input').inputValue()), 'imagens: versão enviada ganha prazo de resposta')
      await page.keyboard.press('Escape')
      await page.waitForTimeout(2600) // o painel se publica de novo sozinho
      const pub2 = await ctx.newPage()
      pub2.on('pageerror', (e) => errors.push(e.message))
      await pub2.goto(`http://localhost:${PORT}/${plink.slice(plink.indexOf('#'))}`); await pub2.waitForTimeout(1500)
      await pub2.getByRole('button', { name: 'ver e aprovar' }).click(); await pub2.waitForTimeout(900)
      ok(await pub2.locator('#pn-bloco-imagens .cpr-scene').count() === 1, 'imagens: cliente vê a imagem para aprovar')
      ok(await pub2.locator('.cpr-due').count() === 1, 'imagens: cliente vê o prazo para responder')
      await pub2.locator('.cpr-shot').scrollIntoViewIfNeeded(); await pub2.waitForTimeout(300)
      const shot = await pub2.locator('.cpr-shot').boundingBox()
      await pub2.mouse.click(shot.x + shot.width * 0.3, shot.y + shot.height * 0.4); await pub2.waitForTimeout(200)
      await pub2.locator('.cpr-list input').first().fill('madeira mais clara')
      await pub2.getByRole('button', { name: /pedir ajustes/ }).click(); await pub2.waitForTimeout(500)
      ok(await pub2.locator('.cpr-scene .pn-sent').count() === 1, 'imagens: cliente marca um ponto e pede ajustes')
      await pub2.close()
      await page.bringToFront(); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(1500)
      const pj = await page.evaluate((id) => { const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); const d = JSON.parse(localStorage[k]); return d.projects.find((p) => p.id === id) }, pidImg)
      const sc = pj?.review?.[0]
      ok(sc?.status === 'ajustes' && sc.versions[0].pins?.[0]?.text === 'madeira mais clara', 'imagens: o ponto marcado chega na demanda')
      ok(!!sc?.versions[0].counted, 'imagens: pedir ajustes conta uma revisão')
      // resposta que chegou pelo WhatsApp: registrar a aprovação na demanda
      await page.evaluate((h) => (location.hash = h), `#/projetos/${pidImg}`); await page.waitForTimeout(700)
      await page.locator('.rv-mini').first().click(); await page.waitForTimeout(300)
      await page.getByRole('button', { name: /respondeu pelo WhatsApp/ }).click()
      await page.locator('.rv-zap textarea').fill('pode seguir, ficou ótimo')
      await page.locator('.rv-zap').getByRole('button', { name: 'registrar' }).click(); await page.waitForTimeout(400)
      const pj2 = await page.evaluate((id) => { const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); const d = JSON.parse(localStorage[k]); return d.projects.find((p) => p.id === id) }, pidImg)
      ok(pj2?.review?.[0]?.status === 'aprovada' && pj2.review[0].via === 'whatsapp', 'imagens: aprovação pelo WhatsApp fica registrada')
      // cenas antes do render: vários arquivos de uma vez, cada um vira uma cena com o nome do arquivo
      await page.keyboard.press('Escape'); await page.waitForTimeout(200)
      await page.locator('.rv-stage', { hasText: 'cenas antes do render' }).click()
      const pngs = ['sala_vista-01.png', 'cozinha vista 2.png'].map((name) => ({ name, mimeType: 'image/png', buffer: png }))
      await page.locator('input.rv-multi').setInputFiles(pngs); await page.waitForTimeout(800)
      ok(await page.locator('.oc-grupo').count() === 2, 'envio: antes de subir, as imagens já vêm separadas por ambiente para conferir')
      await page.getByRole('button', { name: 'enviar 2 cenas' }).click(); await page.waitForTimeout(1800)
      const pj3 = await page.evaluate((id) => { const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); const d = JSON.parse(localStorage[k]); return d.projects.find((p) => p.id === id) }, pidImg)
      const cenas = (pj3?.review ?? []).filter((s) => s.stage === 'cenas')
      ok(cenas.length === 2 && cenas[0].name === 'Sala 1' && cenas[1].name === 'Cozinha 1' && cenas.every((s) => s.versions.length === 1), 'envio: vários arquivos de uma vez já entram separados por ambiente')
      ok(await page.locator('.rv-room').count() === 2, 'envio: cenas agrupadas por ambiente na demanda')
      await page.waitForTimeout(2600)
      const pub3 = await ctx.newPage()
      await pub3.setViewportSize({ width: 390, height: 844 })
      pub3.on('pageerror', (e) => errors.push(e.message))
      await pub3.goto(`http://localhost:${PORT}/${plink.slice(plink.indexOf('#'))}`); await pub3.waitForTimeout(1500)
      await pub3.locator('.cp-tabbar button', { hasText: 'imagens' }).click(); await pub3.waitForTimeout(300)
      ok(await pub3.locator('.cpr-stage-head', { hasText: 'cenas antes do render' }).count() === 1, 'envio: cliente vê as cenas separadas, com explicação')
      ok(/phone=\d+&text=.*Sala%201/.test((await pub3.locator('.cpr-zap').first().getAttribute('href')) ?? ''), 'envio: cada imagem tem o WhatsApp já falando daquela cena')
      await pub3.getByRole('button', { name: 'não quero esta cena' }).first().click(); await pub3.waitForTimeout(500)
      await page.bringToFront(); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(1200)
      const pj4 = await page.evaluate((id) => { const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); const d = JSON.parse(localStorage[k]); return d.projects.find((p) => p.id === id) }, pidImg)
      ok((pj4?.review ?? []).some((s) => s.stage === 'cenas' && s.status === 'descartada'), 'envio: cliente descarta a cena que não quer e volta para a demanda')
      ok(await pub3.locator('.cpr-shot').first().locator('.cpr-marca').count() === 1, 'envio: uma marca d’água só, por cima da imagem')
      await pub3.close()
      // render com o mesmo nome da cena: liga sozinho para o cliente comparar; arquivos finais pelo Drive
      await page.evaluate((h) => (location.hash = h), `#/projetos/${pidImg}`); await page.waitForTimeout(700)
      await page.locator('.rv-stage', { hasText: 'renders' }).click()
      await page.locator('input.rv-multi').setInputFiles([{ name: 'cozinha_vista_2.png', mimeType: 'image/png', buffer: png }]); await page.waitForTimeout(1500)
      await page.locator('.rv-finais summary').click(); await page.locator('.rv-final input').fill('https://drive.google.com/drive/folders/teste'); await page.locator('.rv-final input').blur(); await page.waitForTimeout(300)
      const pj5 = await page.evaluate((id) => { const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); const d = JSON.parse(localStorage[k]); return d.projects.find((p) => p.id === id) }, pidImg)
      const rnd = (pj5?.review ?? []).find((s) => s.stage === 'renders' && s.name === 'Cozinha 1')
      ok(!!rnd?.from && rnd.from === cenas[1].id && pj5.finalLink?.includes('drive.google'), 'envio: render liga sozinho à cena certa (mesmo ambiente) e o link do Drive fica salvo')
      await page.locator('.rv-mini', { hasText: 'Cozinha 1' }).first().click(); await page.waitForTimeout(300)
      await page.locator('.rv-shot .cpr-cmp button', { hasText: 'comparar' }).first().click()
      ok(await page.locator('.rv-shot.is-compare .cpr-before').count() === 1, 'envio: no editor, comparar no canto do render mostra a cena para arrastar')
      await page.locator('.rv-shot .cpr-cmp button[aria-label="Parar de comparar"]').first().click(); await page.keyboard.press('Escape')
      await page.waitForTimeout(2600)
      const pub4 = await ctx.newPage()
      pub4.on('pageerror', (e) => errors.push(e.message))
      await pub4.goto(`http://localhost:${PORT}/${plink.slice(plink.indexOf('#'))}`); await pub4.waitForTimeout(1500)
      await pub4.getByRole('button', { name: 'ver e aprovar' }).click(); await pub4.waitForTimeout(900)
      ok(await pub4.locator('.cpr-past, .cpr-stage-head', { hasText: /cenas/i }).count() === 0, 'envio: com o render, as cenas não aparecem separadas')
      await pub4.locator('.cpr-cmp button', { hasText: 'comparar com a cena' }).first().click()
      ok(await pub4.locator('.cpr-shot.is-compare .cpr-before').count() === 1, 'envio: comparar no canto do render mostra a barra de arrastar com a cena')
      ok(await pub4.locator('.cpr-final:not(.is-rate)').count() === 1, 'envio: cliente vê os arquivos finais (ou o aviso de que saem depois do pagamento)')
      await pub4.locator('.cpr-zoom').first().click(); await pub4.waitForTimeout(400)
      ok(await pub4.locator('.cpr-big .cpr-shot.is-compare').count() === 1, 'envio: ampliar abre a imagem grande, com o comparar')
      await pub4.keyboard.press('Escape'); await pub4.waitForTimeout(300)
      ok(await pub4.locator('.cpr-big').count() === 0, 'envio: Esc fecha a imagem grande')
      await pub4.close()
      // "já paguei" no painel: avisa a dona, nada libera sozinho; ela confirma e o link do Drive aparece
      const proj = () => page.evaluate((id) => { const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); return JSON.parse(localStorage[k]).projects.find((p) => p.id === id) }, pidImg)
      await page.evaluate((id) => {
        const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); const d = JSON.parse(localStorage[k])
        d.settings.pixKey = d.settings.pixKey || '11951233515'
        const p = d.projects.find((x) => x.id === id)
        p.payments = [{ id: 'par1', description: 'Sinal', amount: 50, dueDate: '2026-01-10', paidDate: '2026-01-10', method: 'Pix', on: 'fechamento' }, { id: 'par2', description: 'Restante', amount: 50, dueDate: '2099-01-10', paidDate: null, method: 'Pix', on: 'fechamento' }]
        p.value = 100; p.discount = 0; p.extras = []; p.items = undefined; p.finaisLiberados = undefined; p.deliveredDate = null
        p.review.forEach((x) => { if (x.status !== 'descartada') x.status = 'aprovada' })
        localStorage[k] = JSON.stringify(d)
      }, pidImg)
      await page.reload(); await page.waitForTimeout(3600)
      const pub5 = await ctx.newPage()
      pub5.on('pageerror', (e) => errors.push(e.message))
      const abre = async () => { await pub5.goto('about:blank'); await pub5.goto(`http://localhost:${PORT}/${plink.slice(plink.indexOf('#'))}`); await pub5.waitForTimeout(1500) }
      await abre()
      ok(await pub5.locator('.cp-pagar').count() === 1, 'pagamento: com tudo aprovado, o topo do painel destaca que falta pagar')
      if (process.env.SHOTS) { await pub5.screenshot({ path: `${process.env.SHOTS}/pg0.png` }); for (const w of [360, 390, 1024, 1920]) { await pub5.setViewportSize({ width: w, height: 900 }); await pub5.waitForTimeout(400); console.log('largura', w, await pub5.evaluate(() => document.documentElement.scrollWidth - innerWidth), await pub5.locator('.cp-pagar').count()); await pub5.screenshot({ path: `${process.env.SHOTS}/pg0-${w}.png` }) } await pub5.setViewportSize({ width: 1366, height: 900 }); await pub5.waitForTimeout(400) }
      await pub5.locator('button', { hasText: 'pagar com Pix' }).first().click(); await pub5.waitForTimeout(300)
      if (process.env.SHOTS) await pub5.screenshot({ path: `${process.env.SHOTS}/pg1.png` })
      await pub5.getByRole('button', { name: 'já paguei' }).click(); await pub5.waitForTimeout(500)
      ok(await pub5.locator('.pn-pix-ok').count() === 1, 'pagamento: cliente toca em "já paguei" e vê que está em conferência')
      if (process.env.SHOTS) await pub5.screenshot({ path: `${process.env.SHOTS}/pg2.png` })
      await page.bringToFront(); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(1300)
      const a1 = (await proj()).payments.find((x) => x.id === 'par2')
      ok(a1.claimedAt && !a1.paidDate, 'pagamento: o aviso chega na demanda e nada é marcado como pago sozinho')
      ok(/avisou que pagou/.test(await page.locator('.pd-cli h2').textContent()), 'demanda: o painel do cliente no topo mostra o que fazer agora')
      if (process.env.SHOTS) { await page.locator('.pay-avisou').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/pg3.png` }) }
      await page.waitForTimeout(2400); await abre()
      ok(await pub5.locator('button', { hasText: 'pagar com Pix' }).count() === 0 && await pub5.locator('a[href*="drive.google"]').count() === 0, 'pagamento: em conferência, não cobra de novo e o link do Drive segue trancado')
      if (process.env.SHOTS) await pub5.screenshot({ path: `${process.env.SHOTS}/pg4.png`, fullPage: true })
      await page.bringToFront(); await page.getByRole('button', { name: 'ainda não caiu' }).click(); await page.waitForTimeout(2800); await abre()
      ok(await pub5.locator('button', { hasText: 'pagar com Pix' }).count() > 0, 'pagamento: "ainda não caiu" devolve a cobrança para o painel')
      await pub5.locator('button', { hasText: 'pagar com Pix' }).first().click(); await pub5.waitForTimeout(300)
      await pub5.getByRole('button', { name: 'já paguei' }).click(); await pub5.waitForTimeout(500)
      await page.bringToFront(); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(1300)
      await page.evaluate(() => (location.hash = '#/paineis')); await page.waitForTimeout(800)
      if (process.env.SHOTS) { await page.locator('.pnl-msg.is-pago').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/pg5.png` }); await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(500); await page.locator('.pnl-msg.is-pago').scrollIntoViewIfNeeded(); await page.screenshot({ path: `${process.env.SHOTS}/pg6.png` }); await page.setViewportSize({ width: 1366, height: 900 }); await page.waitForTimeout(400) }
      await page.locator('.pnl-msg.is-pago .is-main').click(); await page.waitForTimeout(2800); await abre()
      ok((await proj()).payments.every((x) => x.paidDate) && await pub5.locator('a[href*="drive.google"]').count() > 0, 'pagamento: dona confirma com um toque e o link do Drive libera no painel')
      if (process.env.SHOTS) await pub5.screenshot({ path: `${process.env.SHOTS}/pg7.png`, fullPage: true })
      await pub5.close()
    }
    ok(errors.length === 0, `painel: nenhum erro de JavaScript${errors.length ? ' → ' + errors.join(' | ') : ''}`)
    await ctx.close()
  }
  // 4d. fechar pelo link: cliente aceita os termos, paga o sinal por Pix e avisa → dona confirma e a demanda nasce
  {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const data = () => page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); return k ? JSON.parse(localStorage[k]) : null })
    await page.goto(`http://localhost:${PORT}/#/orcamentos`); await page.waitForTimeout(900)
    const sq = page.locator('select[aria-label="Status do orçamento"]').first()
    const v0 = await sq.inputValue(); await sq.selectOption(v0 === 'rascunho' ? 'enviado' : 'rascunho'); await page.waitForTimeout(200); await sq.selectOption(v0); await page.waitForTimeout(400)
    await page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); const d = JSON.parse(localStorage[k]); d.settings.pixKey = d.settings.pixKey || '11951233515'; localStorage[k] = JSON.stringify(d) })
    const qid = (await data()).quotes.find((q) => q.status === 'enviado' && q.clientId && !q.projectId)?.id
    await page.goto(`http://localhost:${PORT}/#/orcamentos/${qid}`); await page.waitForTimeout(900)
    await page.locator('.more-menu > .btn').first().click(); await page.waitForTimeout(200)
    await page.locator('button[title^="Link para a cliente"]').first().click(); await page.waitForTimeout(1000)
    ok(await page.locator('.modal select').first().inputValue() === 'termos', 'fechamento: link sai com termos + Pix do sinal')
    const link = await page.locator('.modal .share-url a').getAttribute('href')
    await page.keyboard.press('Escape')
    const cli = await ctx.newPage()
    await cli.setViewportSize({ width: 390, height: 844 })
    cli.on('pageerror', (e) => errors.push(e.message))
    await cli.goto(`http://localhost:${PORT}/${link.slice(link.indexOf('#'))}`); await cli.waitForTimeout(1300)
    const opt = cli.locator('.pp-choice input'); if (await opt.count()) await opt.first().check()
    await cli.locator('.pp-field input').first().fill('Beatriz Souza Lima')
    ok(await cli.locator('.pp-terms').count() === 1 && await cli.locator('.pp-go').isDisabled(), 'fechamento: só aprova depois de aceitar os termos')
    await cli.locator('.pp-check input').check()
    await cli.locator('.pp-go').click(); await cli.waitForTimeout(900)
    ok(await cli.locator('.pp-pix').count() === 1, 'fechamento: depois de aprovar aparece o Pix do sinal')
    await cli.getByRole('button', { name: /já fiz o Pix/ }).click(); await cli.waitForTimeout(700)
    await page.bringToFront(); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(1300)
    const q1 = (await data()).quotes.find((q) => q.id === qid)
    ok(q1?.clientApproval?.terms && q1.signalClaimedAt, 'fechamento: termos aceitos e aviso de pagamento chegam no orçamento')
    await page.reload(); await page.waitForTimeout(900)
    await page.getByRole('button', { name: /confirmar o sinal/ }).click(); await page.waitForTimeout(600)
    await page.locator('.modal-foot .btn').last().click(); await page.waitForTimeout(900)
    const d2 = await data(); const q2 = d2.quotes.find((q) => q.id === qid); const p2 = d2.projects.find((p) => p.id === q2?.projectId)
    ok(q2?.status === 'aprovado' && p2?.payments[0]?.paidDate, 'fechamento: dona confirma o sinal e a demanda nasce com o 1º pagamento recebido')
    await cli.reload(); await cli.waitForTimeout(1200)
    ok(((await cli.locator('.pp-approve').textContent()) ?? '').includes('projeto começando'), 'fechamento: cliente vê que o projeto começou')
    ok(errors.length === 0, `fechamento: nenhum erro de JavaScript${errors.length ? ' → ' + errors.join(' | ') : ''}`)
    await ctx.close()
  }
  // 4e. à noite (22h em Brasília já é "amanhã" em UTC): datas certas; o que foi excluído sai do ar para o cliente
  {
    const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 }, timezoneId: 'America/Sao_Paulo', locale: 'pt-BR' })
    await ctx.clock.install({ time: new Date('2027-01-31T22:10:00-03:00') })
    const page = await ctx.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const url = `http://localhost:${PORT}/`
    const data = () => page.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); return k ? JSON.parse(localStorage[k]) : null })
    const abre = async (p, h) => { await p.goto('about:blank'); await p.goto(url + h); await p.waitForTimeout(1200) }
    await abre(page, '#/orcamentos')
    const sq = page.locator('select[aria-label="Status do orçamento"]').first()
    const v0 = await sq.inputValue(); await sq.selectOption(v0 === 'rascunho' ? 'enviado' : 'rascunho'); await page.waitForTimeout(200); await sq.selectOption(v0); await page.waitForTimeout(400)
    const [qid, cid] = await page.evaluate(() => {
      const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); const d = JSON.parse(localStorage[k])
      const q = d.quotes.find((x) => x.status === 'enviado' && x.clientId && !x.projectId)
      Object.assign(q, { sentAt: '2027-01-26', validityDays: 5 }) // vale até hoje, 31/01
      localStorage[k] = JSON.stringify(d); return [q.id, q.clientId]
    })
    await abre(page, `#/orcamentos/${qid}`)
    await page.locator('.more-menu > .btn').first().click(); await page.waitForTimeout(200)
    await page.locator('button[title^="Link para a cliente"]').first().click(); await page.waitForTimeout(1000)
    const link = await page.locator('.modal .share-url a').getAttribute('href')
    await page.keyboard.press('Escape')
    const cli = await ctx.newPage()
    cli.on('pageerror', (e) => errors.push(e.message))
    await abre(cli, link.slice(link.indexOf('#')))
    ok(await cli.locator('.pp-go').count() === 1 && await cli.locator('.pf-note.is-warn').count() === 0, 'noite: no último dia a proposta ainda vale até meia-noite')
    const pub = await page.evaluate((tk) => JSON.parse(localStorage['propostas-publicas'])[tk], link.split('/').pop())
    ok(pub.s.services.length > 0 && pub.s.services.length < 4 && pub.s.services.every((x) => !x.price && !x.areaTiers && !x.hours && !x.tiers.length), 'proposta: a tabela de valores não vai junto na página da cliente')
    await page.bringToFront()
    await page.evaluate((tk) => { localStorage['avisos-de-clientes'] = JSON.stringify([{ id: 'v1', kind: 'visualizou', ref: 'v1', payload: { painel: tk }, created_at: new Date().toISOString() }]); document.dispatchEvent(new Event('visibilitychange')) }, pub.token); await page.waitForTimeout(1200)
    const visto = (await data()).quotes.find((q) => q.id === qid)?.viewedAt
    await abre(page, `#/orcamentos/${qid}`)
    ok(visto?.startsWith('2027-02-01') && /abriu o link em 31 de jan/.test(await page.locator('body').innerText()), 'noite: "abriu o link em" mostra o dia daqui, não o de amanhã')
    // mudou na lista (sem abrir o orçamento): a página da cliente acompanha
    const muda = async (v) => { await abre(page, '#/orcamentos'); await page.locator('tr', { hasText: 'Renders — Casa Pampulha' }).first().locator('select[aria-label="Status do orçamento"]').selectOption(v); await page.waitForTimeout(2200); await abre(cli, link.slice(link.indexOf('#'))); return cli.locator('.pp-go').count() }
    ok(await muda('recusado') === 0, 'proposta: marcada como "não fechou" na lista, a cliente não consegue mais aprovar')
    ok(await muda('enviado') === 1, 'proposta: voltou para "enviado", a cliente pode aprovar de novo')
    await abre(page, '#/instagram')
    await page.locator('button:visible', { hasText: 'ideias prontas' }).first().click(); await page.waitForTimeout(500)
    ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'fábrica: ideias prontas cabem na tela')
    await page.locator('.back-btn').click(); await page.waitForTimeout(400)
    ok((await page.evaluate(() => location.hash)) === '#/inicio', 'voltar: tela aberta direto pelo endereço volta para o início')
    // despesa mensal que acabou: sai dos meses seguintes e continua nos anteriores
    const gasto = async (dica) => { await page.evaluate((u) => { const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); const d = JSON.parse(localStorage[k]); d.expenses = [{ id: 'e1', description: 'Licença', category: 'software', amount: 170, date: '2026-10-05', recurring: true, until: u || undefined, notes: '' }]; localStorage[k] = JSON.stringify(d) }, dica); await abre(page, '#/financeiro'); return page.locator('.stat', { hasText: /despesas/i }).first().innerText() }
    const antes = await gasto(''), fim = await gasto('2026-12-10')
    await page.getByRole('button', { name: 'Mês anterior' }).click(); await page.waitForTimeout(300)
    ok(/170,00/.test(antes) && /R\$\s*0,00/.test(fim) && /170,00/.test(await page.locator('.stat', { hasText: /despesas/i }).first().innerText()), 'financeiro: despesa mensal encerrada para de contar e o passado fica')
    // aviso antigo de algo já excluído sai da fila; o novo de fora continua esperando
    await page.evaluate(() => { const r = (id, dias) => ({ id, kind: 'visualizou', ref: `${id}|x`, payload: { painel: id }, created_at: new Date(Date.now() - dias * 864e5).toISOString() }); localStorage['avisos-de-clientes'] = JSON.stringify([r('velho', 40), r('recente', 1)]) })
    await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await page.waitForTimeout(1200)
    ok(await page.evaluate(() => JSON.parse(localStorage['avisos-de-clientes']).map((r) => r.id).join()) === 'recente', 'avisos: o de algo já excluído não fica preso na fila')
    // painel no ar → excluir o cliente tira o painel e a proposta em aberto do ar
    await abre(page, `#/clientes/${cid}`)
    await page.getByRole('button', { name: /criar o painel/ }).click(); await page.waitForTimeout(800)
    const plink = await page.locator('.pn-link-row:not(.pn-newlink) input').inputValue()
    await abre(cli, plink.slice(plink.indexOf('#')))
    ok(!/não está mais no ar/.test(await cli.locator('body').innerText()), 'excluir: antes, o painel do cliente abre')
    // o painel leva só o que é deste cliente: nada dos outros, nem anotação interna, custo ou horas
    const vaza = await page.evaluate(({ id, token }) => {
      const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); const d = JSON.parse(localStorage[k])
      const pub = JSON.stringify(JSON.parse(localStorage['paineis-publicos'])[token])
      const de = d.projects.filter((p) => p.clientId !== id), c = d.clients.find((x) => x.id === id)
      const segredos = [...d.clients.filter((x) => x.id !== id).flatMap((x) => [x.name, x.email]), ...de.flatMap((p) => [p.id, p.title]), ...d.projects.map((p) => p.notes), c.notes, ...d.expenses.map((e) => e.description), '"timeLogs"', '"costs"', '"estimatedHours"', '"areaTiers"']
      return segredos.filter((x) => x && x.length > 3 && pub.includes(x))
    }, { id: cid, token: plink.split('/').pop() })
    ok(vaza.length === 0, `isolamento: o painel só leva o que é deste cliente${vaza.length ? ' → ' + vaza.join(' | ') : ''}`)
    await page.bringToFront(); await page.locator('.danger-row .btn.danger').click(); await page.waitForTimeout(300)
    await page.locator('.modal-foot .btn').last().click(); await page.waitForTimeout(1200)
    ok(!(await data()).clients.some((c) => c.id === cid) && !(await data()).quotes.some((q) => q.clientId === cid), 'excluir: o cliente e os orçamentos dele saem do sistema')
    await abre(cli, plink.slice(plink.indexOf('#')))
    ok(/não está mais no ar/.test(await cli.locator('body').innerText()), 'excluir: o painel do cliente excluído sai do ar')
    await abre(cli, link.slice(link.indexOf('#')))
    ok(/não está mais no ar/.test(await cli.locator('body').innerText()), 'excluir: a proposta em aberto do cliente excluído sai do ar')
    await abre(page, '#/clientes')
    ok(!(await data()).clients.some((c) => c.id === cid), 'excluir: depois de recarregar, o cliente não volta')
    ok(errors.length === 0, `noite e excluir: nenhum erro de JavaScript${errors.length ? ' → ' + errors.join(' | ') : ''}`)
    await ctx.close()
  }
  // 5. plataforma (prévia): página de vendas → cadastro → chat com a dona → painel da dona
  {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await page.goto(`http://localhost:${PORT}/`)
    await page.waitForTimeout(900)
    ok(await page.locator('.lp-hero h1').count() === 1, 'plataforma: página de vendas abre sem login')
    ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), 'plataforma: página de vendas cabe no celular')
    await page.locator('.lp-top .btn.primary').click(); await page.waitForTimeout(300)
    await page.fill('#signup-name', 'Cliente Teste')
    await page.locator('.wp-option[data-profile="ambos"]').click()
    await page.locator('button.auth-submit').click(); await page.waitForTimeout(300)
    ok(await page.locator('.pf-signup .auth-error').count() === 1, 'plataforma: sem aceitar os termos não cria a conta')
    await page.locator('#signup-terms').check()
    await page.locator('button.auth-submit').click(); await page.waitForTimeout(900)
    ok(await page.locator('.pf-trial-banner', { hasText: 'teste grátis' }).count() === 1, 'plataforma: cadastro entra no teste grátis')
    ok(await page.locator('.nw-welcome').count() === 1, 'plataforma: cartão de boas-vindas aparece no primeiro acesso')
    await page.getByRole('button', { name: /fazer minha proposta/ }).click(); await page.waitForTimeout(400)
    ok(await page.evaluate(() => location.hash.includes('orcamentos/novo')), 'plataforma: boas-vindas leva direto para a primeira proposta')
    await page.evaluate(() => (location.hash = '#/inicio')); await page.waitForTimeout(400)
    ok(await page.locator('.tour').count() === 0, 'plataforma: passo a passo não abre sozinho')
    await page.locator('.screen-help .icon-btn').click(); await page.waitForTimeout(200)
    await page.getByRole('button', { name: /rever o passo a passo/ }).click(); await page.waitForTimeout(300)
    ok(await page.locator('.tour').count() === 1, 'plataforma: passo a passo abre pelo "?" do topo')
    await page.locator('#tour-next').click(); await page.waitForTimeout(200)
    ok(await page.evaluate(() => location.hash.includes('config')), 'plataforma: passo a passo leva até a tela explicada')
    await page.locator('.tour .icon-btn').click(); await page.waitForTimeout(300)
    ok(await page.locator('.tour').count() === 0, 'plataforma: passo a passo fecha com "ver depois"')
    ok(await page.locator('.ai-fab.pf-chat-fab').count() === 1, 'plataforma: cliente tem chat com a dona (sem IA)')
    await page.locator('.pf-chat-fab').click(); await page.waitForTimeout(200)
    await page.locator('.pf-chat .rich-box').click()
    await page.keyboard.type('mensagem de teste')
    await page.locator('.pf-chat .btn.primary').click()
    const sent = await page.locator('.pf-chat .ai-msg', { hasText: 'mensagem de teste' }).first().waitFor({ timeout: 8000 }).then(() => true, () => false)
    ok(sent, `plataforma: mensagem enviada no chat${sent ? '' : ` → tela: ${(await page.locator('.pf-chat').innerText().catch(() => 'chat fechado')).slice(0, 300).replace(/\n/g, ' | ')} · erros: ${errors.join(' | ') || 'nenhum'}`}`)
    // negrito pela barrinha + emoji, e Enter manda
    await page.locator('.pf-chat .rich-box').click()
    await page.keyboard.type('importante')
    await page.keyboard.press('ControlOrMeta+A')
    await page.locator('.pf-chat .rich-tools .msg-tool').first().click()
    await page.keyboard.press('End')
    await page.locator('.pf-chat .rich-tools .msg-tool.emoji').click()
    await page.locator('.pf-chat .rich-emojis .msg-tool').first().click()
    await page.locator('.pf-chat .rich-box').press('Enter')
    const bold = await page.locator('.pf-chat .ai-msg b', { hasText: 'importante' }).first().waitFor({ timeout: 5000 }).then(() => true, () => false)
    ok(bold, `plataforma: mensagem com negrito e emoji${bold ? '' : ` → ${await page.locator('.pf-chat .ai-msg').last().innerHTML().catch(() => '')}`}`)
    await page.locator('.pf-chat-fab').click().catch(() => undefined) // fecha o chat
    // testando o Essencial: contratos aparecem como prévia, bloqueados
    await page.evaluate(() => (location.hash = '#/assinatura'))
    const tryBtn = page.locator('.pf-plan', { has: page.locator('h3', { hasText: /^Essencial$/ }) }).getByRole('button', { name: /testar este plano/ })
    const found = await tryBtn.waitFor({ timeout: 8000 }).then(() => true, () => false)
    ok(found, `plataforma: tela de assinatura mostra os planos${found ? '' : ` → tela: ${(await page.locator('main').innerText().catch(() => '')).slice(0, 400).replace(/\n/g, ' | ')} · erros: ${errors.join(' | ') || 'nenhum'}`}`)
    await tryBtn.click(); await page.waitForTimeout(200)
    await page.locator('.modal-foot .btn').last().click(); await page.waitForTimeout(500)
    await page.evaluate(() => (location.hash = '#/contratos')); await page.waitForTimeout(300)
    ok(await page.locator('.lk-banner').count() === 1 && await page.locator('.lk-view').count() === 1, 'plataforma: Essencial vê contratos só como prévia bloqueada')
    await page.locator('.pf-preview-btn').click()
    await page.locator('.pf-preview-menu button', { hasText: 'dona' }).click(); await page.waitForTimeout(700)
    await page.evaluate(() => (location.hash = '#/plataforma')); await page.waitForTimeout(500)
    await page.locator('.pf-tabs .segmented button', { hasText: 'conversas' }).click(); await page.waitForTimeout(300)
    ok(await page.locator('.pf-thread', { hasText: 'importante' }).count() === 1, 'plataforma: dona recebe a conversa')
    await page.locator('.pf-thread', { hasText: 'importante' }).click(); await page.waitForTimeout(300)
    ok(await page.locator('.pf-thread-view .ai-msg b', { hasText: 'importante' }).count() === 1, 'plataforma: dona vê a formatação da mensagem')
    ok(await page.locator('.pf-thread-view .rich-ai').count() === 1, 'plataforma: botão responder com IA na conversa')
    await page.locator('.pf-thread-view .rich-ai').click(); await page.waitForTimeout(300)
    ok(await page.locator('.toast', { hasText: 'chave do Gemini' }).count() >= 1, 'plataforma: sem chave, a IA explica onde colocar')
    await page.evaluate(() => (location.hash = '#/mob')); await page.waitForTimeout(500)
    ok(await page.locator('.mob h1', { hasText: 'marcenaria' }).count() === 1, 'planê.mob: a dona vê a página do plugin')
    await page.screenshot({ path: 'dist-test/mob-dona.png', fullPage: true })
    for (const r of ['plataforma', 'contratos', 'contratos/modelos', 'config', 'mob']) {
      await page.evaluate((h) => (location.hash = h), `#/${r}`); await page.waitForTimeout(300)
      ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), `plataforma: página ${r} cabe no celular`)
    }
    ok(errors.length === 0, `plataforma: nenhum erro de JavaScript${errors.length ? ' → ' + errors.join(' | ') : ''}`)
    await page.close()
  }
  // planê.apê: cadastro do morador, compra em grupo, envio de orçamento e painel da dona
  for (const vp of [{ width: 1280, height: 860, name: 'computador' }, { width: 375, height: 812, name: 'celular' }]) {
    const page = await browser.newPage({ viewport: vp })
    await page.addInitScript(() => localStorage.setItem('ape-cookies', 'true'))
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text().slice(0, 200)) })
    await page.goto(`http://localhost:${PORT}/#/ape`)
    const gate = await page.locator('#g-nome').waitFor({ timeout: 8000 }).then(() => true, () => false)
    ok(gate, `apê ${vp.name}: pede o cadastro na entrada`)
    await page.fill('#g-nome', 'Maria Teste Silva'); await page.fill('#g-torre', '2'); await page.fill('#g-ap', '304'); await page.fill('#g-tel', '11988887777')
    await page.locator('.ape-gate button[type=submit]').click(); await page.waitForTimeout(400)
    ok(await page.locator('.ape-tile-b .s.top').count() >= 1, `apê ${vp.name}: mostra o "mais compensa"`)
    await page.locator('.ape-tile-b').first().click(); await page.waitForTimeout(300)
    await page.locator('.ape-ficha .ape-grupo-check').first().click(); await page.waitForTimeout(300)
    ok(await page.locator('.ape-ficha .ape-grupo.on').count() >= 1, `apê ${vp.name}: entra na compra em grupo`)
    await page.locator('.ape-ficha .ape-x').click(); await page.waitForTimeout(200)
    await page.evaluate(() => (location.hash = '#/ape/enviar')); await page.waitForTimeout(300)
    await page.locator('.ape-link-btn', { hasText: 'cole o texto' }).click()
    await page.fill('textarea[aria-label="Texto do orçamento"]', 'Loja Teste\nPiso vinílico colado 30 m²\nTotal: R$ 3.000,00\nÀ vista: R$ 2.850,00\nPrazo: 5 dias')
    await page.getByRole('button', { name: 'ler o texto' }).click(); await page.waitForTimeout(600)
    ok(/Loja Teste/.test(await page.locator('.ape-lido').innerText().catch(() => '')), `apê ${vp.name}: lê o orçamento colado`)
    await page.locator('form.ape-form button[type=submit]').click(); await page.waitForTimeout(600)
    ok(await page.locator('.ape-done').count() === 1, `apê ${vp.name}: publica o orçamento na comparação`)
    for (const h of ['#/ape', '#/ape/enviar', '#/ape/loja', '#/ape/checkout', '#/ape/minha:demo', '#/ape-admin']) {
      await page.evaluate((h) => (location.hash = h), h); await page.waitForTimeout(500)
      ok(!(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)), `apê ${vp.name}: ${h} cabe na tela`)
    }
    if (await page.locator('.bottom-nav').isVisible().catch(() => false)) await page.locator('.bottom-nav a', { hasText: /orçamentos/i }).click().catch(() => {})
    else await page.locator('.sidebar nav a', { hasText: /orçamentos/i }).click().catch(() => {})
    await page.waitForTimeout(200)
    await page.locator('.ape-adm-sub button', { hasText: /enviados/i }).click().catch(() => {})
    await page.waitForTimeout(300)
    ok(await page.locator('.ape-envio', { hasText: 'Loja Teste' }).count() === 1, `apê ${vp.name}: dona recebe o orçamento enviado`)
    ok(errors.length === 0, `apê ${vp.name}: nenhum erro de JavaScript${errors.length ? ' → ' + errors.join(' | ') : ''}`)
    await page.close()
  }
  // horas vindas da planê.mob (SketchUp): lança por dia no projeto e mandar de novo não duplica
  {
    const page = await browser.newPage({ viewport: { width: 375, height: 812 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const pac = Buffer.from(JSON.stringify({ v: 1, p: 'Teste Horas', k: 'c:/projetos/teste horas', e: { modelagem: 7200, marcenaria: 3600, detalhamento: 0 }, d: [['20261217', 3600, 1800, 0], ['20261218', 3600, 1800, 0]] })).toString('base64url')
    const lancar = async () => {
      await page.goto(`http://localhost:${PORT}/#/horas-sketchup?d=${pac}`); await page.reload(); await page.waitForTimeout(900)
      const sel = page.locator('select[aria-label="Projeto"]')
      const id = await sel.locator('option').nth(1).getAttribute('value')
      await sel.selectOption(id)
      await page.locator('button.btn.primary', { hasText: 'lançar' }).click(); await page.waitForTimeout(500)
      return id
    }
    const doSketchUp = (id) => page.evaluate((id) => { const k = Object.keys(localStorage).find((x) => x.startsWith('lais3d')); return (JSON.parse(localStorage[k]).projects.find((p) => p.id === id)?.timeLogs || []).filter((t) => t.id.startsWith('su-')) }, id)
    const id = await lancar()
    const l1 = await doSketchUp(id)
    await lancar()
    const l2 = await doSketchUp(id)
    ok(l1.length === 2 && l2.length === 2 && Math.abs(l2.reduce((s, t) => s + t.hours, 0) - 3) < 0.01, `horas do SketchUp: lança 2 dias (3 h) e mandar de novo não duplica (${l1.length} → ${l2.length})`)
    ok(errors.length === 0, `horas do SketchUp: nenhum erro de JavaScript${errors.length ? ' → ' + errors.join(' | ') : ''}`)
    await page.close()
  }
} finally {
  await browser.close()
  server.kill()
}
console.log(fails ? `\n${fails} falha(s)` : '\ntudo certo')
process.exit(fails ? 1 : 0)
