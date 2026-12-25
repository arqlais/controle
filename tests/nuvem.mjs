/* Teste da conta na nuvem com duas pontas de verdade: a profissional logada (em um ou dois aparelhos) e o cliente
   pelo link. Usa uma nuvem de mentira neste computador (tests/nuvem-servidor.mjs) e só dados fictícios.
   Uso: npm run test:nuvem */
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { sobeNuvem } from './nuvem-servidor.mjs'

const dir = process.argv[2] || 'dist-nuvem'
const NUVEM = 4410
const PORT = 4197
const ID = '11111111-1111-4111-8111-111111111111'
const OUTRA = '22222222-2222-4222-8222-222222222222'
// só na cópia de teste: deixa a página falar com a nuvem local
writeFileSync(`${dir}/index.html`, readFileSync(`${dir}/index.html`, 'utf8').replace("connect-src 'self' https:", `connect-src 'self' http://localhost:${NUVEM} https:`))
const n = await sobeNuvem(NUVEM, [
  { id: ID, email: 'dona@teste.com', senha: 'x', dona: true, nome: 'Dona Teste' },
  { id: OUTRA, email: 'outra@teste.com', senha: 'x', nome: 'Outra Conta' },
])
const web = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: dir, stdio: 'ignore' })
process.on('exit', () => web.kill())
await new Promise((r) => setTimeout(r, 900))
const exe = process.env.CHROMIUM || ['/opt/pw-browsers/chromium', '/usr/bin/google-chrome'].find((x) => existsSync(x))
const b = await chromium.launch({ ...(exe ? { executablePath: exe } : {}), args: ['--no-sandbox'] })
let fails = 0
const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) fails++ }
const espera = (ms) => new Promise((r) => setTimeout(r, ms))
const erros = []

const hoje = new Date().toISOString().slice(0, 10)
const mais = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10)
const cliente = (id, name, email) => ({ id, name, company: '', type: 'arquiteto', email, phone: '11999990000', instagram: '', city: '', document: '', origin: '', notes: '', favorite: false, history: [], archived: false, createdAt: hoje })
const item = (id, title, price) => ({ id, service: 'render-vray', title, detail: '', description: '', quantity: 1, complexity: 'media', price })
const orc = (id, number, clientId, title, price, status) => ({ id, number, clientId, title, mode: 'escopo', pdf: true, area: 0, clientLabel: '', options: [], chosenOption: '', discountNote: '', files: 'PDF', schedule: '', items: [item('i' + id, title, price)], discount: 0, urgency: false, deadlineDays: 10, validityDays: 15, revisions: 2, paymentTerms: '', notes: '', status, sentAt: hoje, createdAt: hoje, projectId: '' })
const conta = () => ({
  version: 1, expenses: [], events: [], docs: [], briefings: [], contracts: [], notices: [], posts: [],
  clients: [cliente('cli1', 'Cliente Fictícia Um', 'um@exemplo.com'), cliente('cli2', 'Cliente Fictício Dois', 'dois@exemplo.com')],
  projects: ['cli1', 'cli2'].map((c, i) => ({ id: `pj${i + 1}`, clientId: c, title: i ? 'Projeto do Dois' : 'Projeto da Um', service: 'render', status: 'modelagem', value: 1000, discount: 0, startDate: hoje, dueDate: mais(8), deliveredDate: null, notes: 'anotação interna secreta', payments: [{ id: `pg${i}a`, description: 'Sinal', amount: 500, dueDate: hoje, paidDate: hoje, method: 'Pix', on: 'fechamento' }, { id: `pg${i}b`, description: 'Restante', amount: 500, dueDate: mais(8), paidDate: null, method: 'Pix', on: 'entrega' }], extras: [], tasks: [], timeLogs: [], timerStart: null, createdAt: hoje, estimatedHours: 5 })),
  quotes: [orc('q1', 1, 'cli1', 'Render da sala', 800, 'enviado'), orc('q2', 2, 'cli2', 'Render da cozinha', 900, 'enviado')],
  settings: { welcomed: true, tour: 'feito', brandName: 'estúdio teste', ownerName: 'Dona', pixKey: '11999990000' },
})
const zera = (d = conta()) => { n.t.workspace = [{ user_id: ID, data: d, updated_at: '2026-01-10T10:00:00.000Z' }]; for (const k of ['client_events', 'email_log', 'briefing_links']) n.t[k] = []; n.arquivos.clear(); n.emails.length = 0 }
const nuvem = () => n.t.workspace.find((w) => w.user_id === ID).data
const outroAparelho = (f) => { const w = n.t.workspace.find((x) => x.user_id === ID); const d = structuredClone(w.data); f(d); w.data = d; w.updated_at = new Date().toISOString() }
const sessao = await (await fetch(`http://localhost:${NUVEM}/auth/v1/token?grant_type=password`, { method: 'POST', body: JSON.stringify({ email: 'dona@teste.com', password: 'x' }) })).json()
const contexto = async (logada, viewport = { width: 1366, height: 860 }) => {
  const c = await b.newContext({ viewport })
  if (logada) await c.addInitScript((x) => { localStorage['sb-localhost-auth-token'] = x }, JSON.stringify(sessao))
  return c
}
const abre = async (c, h, ms = 2300) => {
  const p = await c.newPage()
  p.on('pageerror', (e) => erros.push(`${h}: ${e.message}`))
  p.on('dialog', (d) => d.accept())
  await p.goto(`http://localhost:${PORT}/${h.startsWith('#') ? h : '#/' + h}`)
  await espera(ms)
  return p
}
const vai = async (p, h) => { await p.evaluate((x) => (location.hash = x), `#/${h}`); await espera(700) }
const volta = async (p) => { await p.bringToFront(); await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')) }); await espera(2200) }
const publicos = (t) => [...n.arquivos.keys()].filter((k) => k.includes(t))
const lendo = (t) => publicos(t).map((k) => n.arquivos.get(k).corpo.toString()).join('\n')
const statusQ = (p) => p.locator('select[aria-label="Status do orçamento"]')

try {
  if (process.env.SO !== 'cliente') {
    // ---------- nada se perde entre aparelhos ----------
    zera()
    let c = await contexto(true)
    let p = await abre(c, 'orcamentos')
    ok((await statusQ(p).count()) === 2, 'conta: entra e mostra os dados da nuvem')
    await p.close()
    outroAparelho((d) => d.clients.push(cliente('cli3', 'Criada No Celular', '')))
    n.estado.fora = true
    p = await abre(c, 'orcamentos', 14000)
    ok((await p.getByText('sem conexão').count()) > 0 && (await statusQ(p).count()) === 2, 'sem internet: abre com a cópia deste aparelho e avisa')
    await statusQ(p).first().selectOption('rascunho'); await espera(1500)
    n.estado.fora = false
    await volta(p); await espera(1500)
    ok(nuvem().clients.some((x) => x.id === 'cli3'), 'sem internet: a cópia antiga não apaga o que foi criado em outro aparelho')
    ok(nuvem().quotes.some((x) => x.status === 'rascunho'), 'sem internet: a mudança feita aqui é enviada quando a conexão volta')
    await statusQ(p).first().selectOption('enviado'); await espera(60); await p.close(); await espera(500)
    p = await abre(c, 'orcamentos', 3500)
    ok(nuvem().quotes.every((x) => x.status === 'enviado'), 'fechar a aba logo depois de mudar não perde a mudança')
    // dois aparelhos abertos
    const c2 = await contexto(true); const p2 = await abre(c2, 'orcamentos')
    await Promise.all([statusQ(p).nth(0).selectOption('rascunho'), statusQ(p2).nth(1).selectOption('recusado')]); await espera(3200)
    for (const x of [p, p2]) if (await x.locator('.modal').count()) await x.keyboard.press('Escape')
    await volta(p); await volta(p2)
    const st = nuvem().quotes.map((q) => q.status).sort().join()
    ok(st === 'rascunho,recusado', `dois aparelhos mexendo ao mesmo tempo: ficam as duas mudanças (${st})`)
    await c.close(); await c2.close()
  }

  // ---------- painel do cliente ----------
  zera()
  const adm = await contexto(true)
  const a = await abre(adm, 'clientes/cli1')
  if (await a.getByRole('button', { name: 'ver depois' }).count()) { await a.getByRole('button', { name: 'ver depois' }).click(); await espera(400) }
  await a.getByRole('button', { name: /criar o painel/ }).click(); await espera(3500)
  const link = await a.locator('.pn-link-row:not(.pn-newlink) input').first().inputValue()
  const token = nuvem().clients[0].panel?.token
  ok(link.includes('#/') && !!token, 'painel: criado e salvo na conta')
  ok(publicos('painel-').every((k) => k.startsWith('paineis/')) && publicos('painel-').length === 1, 'painel: guardado só na pasta privada')
  ok(!/anotação interna secreta|Projeto do Dois|dois@exemplo/.test(lendo('painel-')), 'painel: sem anotação interna e sem nada de outro cliente')
  const cel = await contexto(false, { width: 390, height: 844 })
  const h = link.slice(link.indexOf('#'))
  let cli = await abre(cel, h, 3000)
  ok(await cli.locator('.cp-gate').count() === 1 && !(await cli.locator('body').innerText()).includes('Projeto da Um'), 'acesso: sem confirmar o e-mail o cliente não vê nada')
  await cli.locator('.cp-gate input').fill('curioso@exemplo.com'); await cli.locator('.cp-gate-go').click(); await espera(900)
  ok(/não tem acesso/.test(await cli.locator('.cp-gate').innerText()) && !n.emails.length, 'acesso: e-mail de outra pessoa é recusado e não recebe código')
  await cli.locator('.cp-gate input').fill('um@exemplo.com'); await cli.locator('.cp-gate-go').click(); await espera(900)
  const cod = n.emails.at(-1)?.subject.match(/\d{6}/)?.[0]
  await cli.locator('.cp-gate-cod').fill('000000'); await cli.locator('.cp-gate-go').click(); await espera(700)
  ok(/errado|vencido/.test(await cli.locator('.cp-gate').innerText()), 'acesso: código errado não entra')
  await cli.locator('.cp-gate-cod').fill(cod ?? ''); await cli.locator('.cp-gate-go').click(); await espera(1800)
  const txt = await cli.locator('body').innerText()
  ok(/Projeto da Um/i.test(txt) && !/Projeto do Dois/i.test(txt), 'acesso: com o código, o cliente vê o projeto dele e só o dele')
  await cli.close(); cli = await abre(cel, h, 2500)
  ok(await cli.locator('.cp-gate').count() === 0, 'acesso: o aparelho confirmado fica lembrado')

  // profissional muda etapa e prazo → aparece para o cliente
  await vai(a, 'projetos/pj1')
  outroAparelho((d) => { d.projects[0].title = 'Projeto da Um Revisado'; d.projects[0].dueDate = mais(20) })
  await volta(a); await espera(2500); await cli.reload(); await espera(2500)
  ok(/Projeto da Um Revisado/i.test(await cli.locator('body').innerText()), 'sincronia: mudança da profissional aparece no painel do cliente')

  // recado do cliente → central de avisos
  await cli.locator('nav').getByText('falar').last().click(); await espera(500)
  if (process.env.SHOTS) await cli.screenshot({ path: `${process.env.SHOTS}/falar.png` })
  await cli.locator('textarea:visible').fill('Tudo certo com o prazo?'); await cli.getByRole('button', { name: 'Enviar' }).click(); await espera(900)
  await volta(a)
  ok(nuvem().notices?.some((x) => /recado/i.test(x.title + x.text + x.kind)), 'sincronia: recado do cliente chega na central de avisos')

  // ---------- proposta: aprovar pelo link ----------
  await vai(a, 'orcamentos/q1'); await espera(500)
  await a.locator('.more-menu > .btn').first().click(); await espera(250)
  await a.locator('button[title^="Link para a cliente"]').first().click(); await espera(1800)
  const plink = await a.locator('.modal .share-url a').getAttribute('href')
  await a.keyboard.press('Escape'); await espera(1500)
  const prop = lendo('proposta-')
  ok(prop.includes('Render da sala'), 'proposta: publicada')
  ok(!/"tiers":\[\{|"hours":[1-9]|"min":[1-9]|urgencyFee.*margin/.test(prop) && JSON.parse(prop).s.services.length <= 1, 'proposta: a tabela de preços do estúdio não vai junto')
  outroAparelho((d) => { d.quotes[0].items[0].price = 850 })
  await vai(a, 'inicio'); await volta(a); await espera(1500)
  ok(JSON.parse(lendo('proposta-')).total === 850, 'proposta: valor mudado fora do editor atualiza o link sozinho')
  const pg = await abre(cel, plink.slice(plink.indexOf('#')), 2500)
  ok(/850/.test(await pg.locator('body').innerText()), 'proposta: cliente vê o valor certo')
  await pg.locator('.pp-field input').first().fill('Cliente Fictícia Um')
  // o valor muda com a página do cliente já aberta: ela precisa ver o novo antes de aprovar
  outroAparelho((d) => { d.quotes[0].items[0].price = 870 }); await volta(a)
  const t0 = Date.now(); while (JSON.parse(lendo('proposta-')).total !== 870 && Date.now() - t0 < 12000) await espera(250)
  ok(Date.now() - t0 < 12000, `proposta: link atualizado em ${((Date.now() - t0) / 1000 + 2.2).toFixed(1)}s`)
  await pg.bringToFront()
  if (await pg.locator('.pp-check input').count()) await pg.locator('.pp-check input').check()
  await pg.locator('.pp-go').click(); await espera(1200)
  ok(/atualizada agora/.test(await pg.locator('body').innerText()) && /870/.test(await pg.locator('.pp-go').innerText()) && !n.t.client_events.some((x) => x.kind === 'aprovacao'), 'proposta: valor mudou com a página aberta → cliente vê o novo antes de aprovar')
  await pg.locator('.pp-go').click(); await espera(1500)
  if (await pg.getByRole('button', { name: /já fiz o Pix/ }).count()) { await pg.getByRole('button', { name: /já fiz o Pix/ }).click(); await espera(900) }
  await volta(a)
  ok(nuvem().quotes[0].clientApproval?.total === 870, 'proposta: aprovação do cliente chega no orçamento')
  ok(n.emails.some((m) => /aprov/i.test(m.subject)), 'proposta: a profissional recebe o e-mail da aprovação')
  await vai(a, 'orcamentos/q1'); await espera(600)
  outroAparelho((d) => { d.quotes[0].items[0].price = 990 }); await volta(a); await vai(a, 'inicio'); await vai(a, 'orcamentos/q1'); await espera(500)
  ok(/Atenção ao valor/i.test(await a.locator('.quote-approved').innerText()), 'proposta: valor mudado depois da aprovação avisa a profissional')
  // duplicar um orçamento já enviado: a cópia não herda o link nem a aprovação
  await a.locator('.more-menu > .btn').first().click(); await espera(250)
  await a.locator('.more-menu button', { hasText: /duplicar/i }).first().click(); await espera(1800)
  const copia = nuvem().quotes.find((q) => !['q1', 'q2'].includes(q.id))
  ok(copia && !copia.shareToken && !copia.clientApproval && !copia.signalClaimedAt && copia.status === 'rascunho', 'orçamento: a cópia começa sem o link, a aprovação e o pagamento do original')

  // avisos antigos de um orçamento que não existe mais não seguram os novos
  n.t.client_events.push(...Array.from({ length: 55 }, (_, i) => ({ id: `velho${i}`, user_id: ID, kind: 'visualizou', ref: `x${i}`, payload: { painel: 'nao-existe' }, seen_at: null, created_at: new Date(Date.now() - 9 * 864e5).toISOString() })))
  n.t.client_events.push({ id: 'novo1', user_id: ID, kind: 'recado', ref: 'r-novo', payload: { painel: token, texto: 'recado depois da fila' }, seen_at: null, created_at: new Date().toISOString() })
  await volta(a); await volta(a); await espera(1000)
  ok(nuvem().notices?.some((x) => /depois da fila/.test(x.text ?? '')), 'avisos: os de itens apagados não travam os novos')

  // ---------- briefing ----------
  await vai(a, 'briefings'); await espera(600)
  outroAparelho((d) => { const id = '33333333-3333-4333-8333-333333333333'; d.briefings = [{ id, clientId: 'cli1', title: 'Briefing teste', status: 'enviado', createdAt: hoje, sentAt: hoje, questions: [{ id: 'p1', section: 's', label: 'Qual o estilo?', kind: 'text' }] }]; n.t.briefing_links = [{ id, user_id: ID, payload: { v: 1, title: 'Briefing teste', studio: 'estúdio teste', clientName: 'Cliente', questions: [{ id: 'p1', section: 's', label: 'Qual o estilo?', kind: 'text' }], sections: [{ id: 's', title: 'Sobre' }] }, answers: null, answered_at: null }] })
  await volta(a)
  await fetch(`http://localhost:${NUVEM}/rest/v1/rpc/responder_briefing`, { method: 'POST', body: JSON.stringify({ p_id: '33333333-3333-4333-8333-333333333333', p_answers: { p1: 'minimalista' } }) })
  await volta(a); await espera(1500)
  ok(nuvem().briefings?.[0]?.status === 'respondido', 'briefing: as respostas do cliente chegam na conta')

  // ---------- outra conta não enxerga nada ----------
  const s2 = await (await fetch(`http://localhost:${NUVEM}/auth/v1/token?grant_type=password`, { method: 'POST', body: JSON.stringify({ email: 'outra@teste.com', password: 'x' }) })).json()
  const pede = async (corpo, tk) => (await fetch(`http://localhost:${NUVEM}/functions/v1/avisos`, { method: 'POST', headers: { 'content-type': 'application/json', ...(tk ? { authorization: `Bearer ${tk}` } : {}) }, body: JSON.stringify(corpo) })).json()
  const r1 = await pede({ tipo: 'painel', u: ID, id: token }, s2.access_token)
  ok(!r1.data && r1.precisa, 'segurança: outra conta logada não abre o painel sem o código')
  const ap = await cli.evaluate(() => Object.keys(localStorage).map((k) => localStorage[k]).find((v) => /^[\w-]+\.\d{13}\.[\w-]+$/.test(v)))
  await vai(a, 'clientes/cli2'); await a.getByRole('button', { name: /criar o painel/ }).click(); await espera(3500)
  const token2 = nuvem().clients.find((x) => x.id === 'cli2').panel?.token
  const r2 = await pede({ tipo: 'painel', u: ID, id: token2, aparelho: ap ?? 'x.9999999999999.x' })
  ok(!!token2 && !r2.data, 'segurança: o acesso de um cliente não abre o painel de outro')

  // ---------- apagar tira tudo do ar ----------
  const antesDe = { painel: publicos(`painel-${token}`).length, proposta: publicos('proposta-').length }
  await vai(a, 'clientes/cli1'); await espera(600)
  await a.locator('.danger-row button', { hasText: 'Excluir' }).click(); await espera(500)
  await a.locator('.modal-foot .btn, .modal .btn.danger').last().click(); await espera(3500)
  ok(!nuvem().clients.some((x) => x.id === 'cli1') && !nuvem().projects.some((x) => x.clientId === 'cli1'), 'apagar: cliente e projetos saem da conta')
  ok(antesDe.painel === 1 && antesDe.proposta === 1 && publicos(`painel-${token}`).length === 0 && publicos('proposta-').length === 0, 'apagar: painel e proposta do cliente saem do ar')
  ok((n.t.briefing_links ?? []).length === 0, 'apagar: link do briefing sai do ar')
  ok(publicos(`painel-${token2}`).length === 1, 'apagar: o painel do outro cliente continua no ar')
  await cli.reload(); await espera(2500)
  ok(!/Projeto da Um/i.test(await cli.locator('body').innerText()), 'apagar: quem abre o link antigo não vê mais nada')
  if (process.env.SHOTS) await cli.screenshot({ path: `${process.env.SHOTS}/link-fora.png` })
  ok(erros.length === 0, `nenhum erro de JavaScript${erros.length ? ' → ' + [...new Set(erros)].join(' | ') : ''}`)
} catch (e) {
  ok(false, `o teste parou: ${e.message.split('\n')[0]}`)
  if (process.env.SHOTS) for (const c of b.contexts()) for (const [i, p] of c.pages().entries()) await p.screenshot({ path: `${process.env.SHOTS}/parou-${b.contexts().indexOf(c)}-${i}.png` }).catch(() => {})
  console.log(e.stack.split('\n').find((l) => l.includes('nuvem.mjs')))
}
await b.close()
n.fecha()
console.log(fails ? `${fails} problema(s)` : 'tudo certo')
process.exit(fails ? 1 : 0)
