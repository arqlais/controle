// Dois aparelhos abertos ao mesmo tempo: nenhum apaga o que o outro gravou na mesma ficha ou demanda.
// node tests/merge.mjs
import fs from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
const src = stripTypeScriptTypes(fs.readFileSync(new URL('../src/merge.ts', import.meta.url), 'utf8'))
const { merge3 } = await import('data:text/javascript,' + encodeURIComponent(src))
let falhas = 0
const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) falhas++ }
const base = { clients: [{ id: 'r', name: 'Rubi', email: '', history: [], panel: { token: 't', views: 1, semAcesso: ['x@x'], acessos: ['a@a', 'b@b'] } }], projects: [{ id: 'p', status: 'andamento', payments: [{ id: '1', paidDate: 'ok' }, { id: '2', paidDate: null }], review: [{ id: 's', status: 'enviada' }] }], deleted: ['z'] }
const c = (f) => { const x = structuredClone(base); f(x); return x }
const pc = c((d) => { Object.assign(d.clients[0], { email: 'rubi@x', history: [{ id: 'h1' }] }); Object.assign(d.clients[0].panel, { notifyEmail: 'rubi@x', acessos: ['a@a', 'c@c'] }); d.projects[0].review[0].status = 'aprovada'; d.deleted.push('k') })
const cel = c((d) => { d.clients[0].panel.views = 2; d.clients[0].history = [{ id: 'h2' }]; d.clients[0].panel.acessos = ['a@a', 'b@b', 'd@d']; d.projects[0].payments[1].paidDate = '2026-12-22'; d.deleted.push('w') })
for (const [n, a, b] of [['celular grava por último', cel, pc], ['computador grava por último', pc, cel]]) {
  const m = merge3(base, a, b), k = m.clients[0], p = m.projects[0]
  ok(k.panel.notifyEmail === 'rubi@x' && k.email === 'rubi@x' && k.panel.views === 2, `${n}: o e-mail cadastrado e a visita ficam`)
  ok(k.history.length === 2, `${n}: o histórico junta os dois`)
  ok(p.review[0].status === 'aprovada' && p.payments[1].paidDate === '2026-12-22', `${n}: aprovação e pagamento confirmados ficam`)
  ok([...k.panel.acessos].sort().join() === 'a@a,c@c,d@d', `${n}: acesso tirado continua fora e os novos entram`)
  ok(m.deleted.length === 3, `${n}: apagados dos dois lados continuam apagados`)
}
const del = merge3(base, { ...base, clients: [] }, base)
ok(del.clients.length === 0, 'apagar uma ficha continua valendo')
const back = c((d) => { d.projects[0].payments[0].paidDate = null })
ok(merge3(base, back, pc).projects[0].payments[0].paidDate === null, 'desfazer um pagamento continua valendo')
ok(merge3(base, c((d) => { d.clients[0].name = 'A' }), c((d) => { d.clients[0].name = 'B' })).clients[0].name === 'A', 'mesmo campo nos dois: vale este aparelho')
// revisões: o combinado é por imagem
const rv = fs.readFileSync(new URL('../src/review.ts', import.meta.url), 'utf8')
const { revisoesUsadas, mantemRevisoes } = await import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(rv.match(/export const stageOf = .*\n/)[0] + rv.slice(rv.indexOf('const contadas'), rv.indexOf('/** Aplica a resposta')))))
const img = (...cs) => ({ versions: cs.map((x) => ({ counted: x })) })
const duas = [img(true, false), img(true, false)]
ok(revisoesUsadas({ review: duas, revisionsUsed: 2 }) === 1, 'uma revisão em cada uma das 2 imagens conta 1')
ok(revisoesUsadas({ review: [img(true, true, false), img(true)], revisionsUsed: 3 }) === 2, 'duas revisões na mesma imagem contam 2')
ok(revisoesUsadas({ review: duas, revisionsUsed: 3 }) === 2 && revisoesUsadas({ review: duas, revisionsUsed: 1 }) === 0, 'mais e menos à mão mudam 1')
ok(revisoesUsadas({ revisionsUsed: 2 }) === 2, 'sem imagens no painel vale o número marcado à mão')
ok(revisoesUsadas({ review: [duas[0]], revisionsUsed: mantemRevisoes({ review: duas, revisionsUsed: 2 }, [duas[0]]) }) === 1, 'apagar uma imagem não muda a conta')
ok(revisoesUsadas({ review: [{ ...img(true, true), stage: 'cenas' }, { ...img(true), stage: 'renders' }], revisionsUsed: 3 }) === 1, 'ajustes nas cenas não contam, só nos renders')
// juntar dois cadastros: nada do outro fica para trás; excluir tira do ar só o que não é prova do combinado
{
  const mod = async (f) => import('data:text/javascript,' + encodeURIComponent(stripTypeScriptTypes(fs.readFileSync(new URL(`../src/${f}.ts`, import.meta.url), 'utf8'))))
  const { mergeClients } = await mod('mergeClients')
  const { linksDe, painelQueSobra } = await mod('linksOff')
  const ficha = (id, x) => ({ id, name: id, company: '', email: '', phone: '', instagram: '', city: '', document: '', origin: '', notes: '', history: [], createdAt: '2026-01-01', ...x })
  const a = ficha('a', { panel: { token: 'ta', hideProjects: ['p0'] } }), b = ficha('b', { panel: { token: 'tb', hideProjects: ['p1'] }, address: 'Rua 1', contractData: { person: 1 }, dataLink: { id: 'dl', status: 'enviado' } })
  const d = {
    clients: [a, b], projects: [{ id: 'p1', clientId: 'b', portal: { token: 'pt' } }], events: [],
    quotes: [{ id: 'q1', clientId: 'b', status: 'enviado', shareToken: 's1' }, { id: 'q2', clientId: 'b', status: 'aprovado', shareToken: 's2' }],
    contracts: [{ id: 'c1', clientId: 'b', status: 'enviado', signToken: 'k1' }, { id: 'c2', clientId: 'b', status: 'assinado', sign: {}, signToken: 'k2' }],
    briefings: [{ id: 'b1', clientId: 'b' }, { id: 'b2', clientId: 'b', answeredAt: 'x' }], docs: [{ id: 'd1', clientId: 'b' }], notices: [{ id: 'n1', clientId: 'b', link: 'clientes/b' }],
  }
  const j = mergeClients(d, 'a', 'b')
  ok(['projects', 'quotes', 'contracts', 'briefings', 'docs', 'notices'].every((k) => j[k].every((x) => x.clientId === 'a')), 'juntar cadastros: contratos, briefings e documentos também vão')
  ok(j.clients[0].address === 'Rua 1' && j.clients[0].contractData && j.clients[0].panel.token === 'ta', 'juntar cadastros: endereço e dados do contrato são completados')
  ok(j.clients[0].panel.hideProjects.join() === 'p0,p1' && painelQueSobra(a, b) === 'tb', 'juntar cadastros: demanda escondida continua escondida no painel')
  ok(j.deleted.includes('b'), 'juntar cadastros: o repetido não volta por outro aparelho')
  const l = linksDe(d, 'clients', 'b')
  ok([l.paineis, l.portais, l.propostas, l.briefings, l.dados].join('|') === 'tb|pt|s1|b1|dl' && !l.contratos.length, 'excluir cliente: os links saem do ar, a proposta aprovada fica')
  ok(linksDe(d, 'contracts', 'c1').contratos[0] === 'k1' && !linksDe(d, 'contracts', 'c2').contratos.length, 'excluir contrato: o link de assinar sai do ar, a cópia assinada fica')
}
console.log(falhas ? `${falhas} falha(s)` : 'tudo certo')
process.exit(falhas ? 1 : 0)
