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
console.log(falhas ? `${falhas} falha(s)` : 'tudo certo')
process.exit(falhas ? 1 : 0)
