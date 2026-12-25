/* Contas do financeiro: parcelas, totais, cancelamentos e despesas mensais. Uso: node tests/contas.mjs */
import { rolldown } from 'rolldown'
import { mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
const out = path.resolve('node_modules/.cache/contas')
mkdirSync(out, { recursive: true })
const r = await rolldown({ input: 'src/utils.ts', platform: 'node', external: [/^react/], transform: { define: { 'import.meta.env': '({})' } }, logLevel: 'silent' })
await r.write({ dir: out, format: 'esm', entryFileNames: 'utils.mjs' })
globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} }
const u = await import(pathToFileURL(`${out}/utils.mjs`).href + `?${Date.now()}`)
let fails = 0
const ok = (c, m) => { console.log(`${c ? '✓' : '✗'} ${m}`); if (!c) fails++ }
const soma = (l) => Math.round(l.reduce((s, x) => s + x.amount, 0) * 100) / 100

let bate = true
for (let i = 0; i < 4000; i++) {
  const total = Math.round(Math.random() * 2000000) / 100
  if (soma(u.splitPayments(total, '50/50', '2026-01-01', '2026-02-01')) !== total) bate = false
  const m = 2 + (i % 23)
  if (soma(u.monthlyPayments(total, m, '2026-01-31')) !== total) bate = false
}
ok(bate, 'parcelas: 50/50 e pacote mensal sempre somam o total, até o centavo')
ok(u.addMonths('2026-01-31', 1) === '2026-02-28' && u.monthlyPayments(300, 3, '2026-12-31').map((x) => x.dueDate).join() === '2026-12-31,2027-01-31,2027-02-28', 'parcelas: fim de mês e virada de ano')
const pago = (id, amount, d) => ({ id, description: '', amount, dueDate: d, paidDate: d, method: 'Pix' })
const aberto = (id, amount, d) => ({ ...pago(id, amount, d), paidDate: null })
const pj = (o) => ({ id: 'p', clientId: 'c', title: '', status: 'producao', value: 0, discount: 0, extras: [], payments: [], ...o })
const p1 = pj({ value: 0.3, payments: [pago('a', 0.1, '2026-03-01'), pago('b', 0.2, '2026-03-02')] })
ok(u.projectOpen(p1) === 0, 'demanda paga: não sobra resto de centavo em aberto')
ok(u.projectOpen(pj({ value: 1000, discount: 100, extras: [{ id: 'e', value: 150 }], payments: [pago('a', 450, '2026-03-01')] })) === 600, 'demanda: valor − desconto + adicionais − pago')
const d = { settings: { cardFee: 5 }, clients: [], expenses: [{ id: 'x', description: 'licença', amount: 50, date: '2026-01-10', recurring: true, until: '2026-03-31' }, { id: 'y', description: 'curso', amount: 80, date: '2026-02-05', recurring: false }], projects: [pj({ status: 'cancelado', payments: [pago('a', 200, '2026-02-10'), aberto('b', 200, '2026-02-20')] }), pj({ id: 'q', payments: [{ ...pago('c', 100, '2026-02-11'), method: 'Cartão de crédito' }] })] }
const f = u.monthSummary(d, '2026-02')
ok(f.received === 300 && f.toReceive === 0, 'demanda cancelada: o sinal pago conta como recebido e o resto não é cobrado')
ok(f.fees === 5 && f.expenses === 135 && f.profit === 165, 'mês: taxa do cartão e despesas saem do lucro')
ok(u.monthSummary(d, '2026-03').expenses === 50 && u.monthSummary(d, '2026-04').expenses === 0, 'despesa mensal encerrada: para depois do último mês e não muda os anteriores')
ok(u.monthEnd('2026-02') === '2026-02-28' && u.monthEnd('2028-02') === '2028-02-29', 'fim do mês')
const q = { mode: 'escopo', items: [{ price: 333.33 }], options: [], discount: 0, urgency: true, chosenOption: '' }
ok(u.quoteTotal(q, 30) === 433.33, 'orçamento: urgência arredonda no centavo')
console.log(fails ? `${fails} problema(s)` : 'tudo certo')
process.exit(fails ? 1 : 0)
