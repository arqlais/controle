// Teste do acesso ao painel do cliente (servidor simulado, sem rede e sem dados reais): roda no GitHub.
import { store, log, ws, events } from './mock.ts'
let handler: (r: Request) => Promise<Response>
;(Deno as any).serve = (h: any) => { handler = h }
Deno.env.set('SUPABASE_SERVICE_ROLE_KEY', 'segredo-teste')
let ultimoMail = ''
const of = globalThis.fetch
globalThis.fetch = (async (u: any, o: any) => { if (String(u).includes('brevo')) { ultimoMail = o.body; return new Response('{}', { status: 201 }) } return of(u, o) }) as any
await import('../../supabase/functions/avisos/index.ts')
const U = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', A = '11111111-1111-4111-8111-111111111111', B = '22222222-2222-4222-8222-222222222222'
store.agenda[`${U}/painel-${A}.json`] = JSON.stringify({ v: 1, studio: 'laís 3d', client: 'Natasha', projects: [{ id: 'x', total: 2140 }] })
store.paineis[`${U}/painel-${B}.json`] = JSON.stringify({ v: 1, studio: 'laís 3d', client: 'Rubi', projects: [{ id: 'y', total: 100 }] })
ws.push({ user_id: U, clients: [{ email: 'Nat@ex.com', panel: { token: A, acessos: ['socia@ex.com'], semAcesso: [] } }] })
const call = async (b: any, auth = 'anon') => (await handler(new Request('http://x', { method: 'POST', headers: { authorization: `Bearer ${auth}` }, body: JSON.stringify({ tipo: 'painel', ...b }) }))).json()
let f = 0
const ok = (c: boolean, m: string) => { console.log(c ? '✓' : '✗', m); if (!c) f++ }
ok((await call({ saude: true })).painel === 2, 'saúde')
let r = await call({ u: U, id: A })
ok(r.precisa && !r.data && !JSON.stringify(r).includes('projects'), 'sem código: só a entrada, sem projetos')
ok(!store.agenda[`${U}/painel-${A}.json`] && !!store.paineis[`${U}/painel-${A}.json`], 'painel antigo passou para a pasta privada')
ok(!!(await call({ u: U, id: A }, 'DONA')).data, 'dona logada abre direto')
r = await call({ u: U, id: A, mail: 'nat@ex.com' })
ok(r.enviado && !!r.desafio && /\d{6} é o seu código/.test(ultimoMail), 'código enviado por e-mail')
const cod = ultimoMail.match(/(\d{6}) é o seu código/)![1]
const errado = cod === '000000' ? '111111' : '000000'
ok(!(await call({ u: U, id: A, mail: 'nat@ex.com', codigo: errado, desafio: r.desafio })).data, 'código errado não entra')
ok(!(await call({ u: U, id: A, mail: 'outro@ex.com', codigo: cod, desafio: r.desafio })).data, 'código certo com outro e-mail não entra')
ok(!(await call({ u: U, id: B, mail: 'nat@ex.com', codigo: cod, desafio: r.desafio })).data, 'código de um painel não abre outro')
const bom = await call({ u: U, id: A, mail: 'nat@ex.com', codigo: cod, desafio: r.desafio })
ok(bom.ok && bom.data?.client === 'Natasha' && !!bom.aparelho, 'código certo entra e lembra o aparelho')
ok((await call({ u: U, id: A, aparelho: bom.aparelho })).data?.client === 'Natasha', 'aparelho lembrado entra sem código')
ok(!(await call({ u: U, id: B, aparelho: bom.aparelho })).data, 'aparelho de um painel não abre o de outro cliente')
const [m, e, s] = bom.aparelho.split('.')
ok(!(await call({ u: U, id: A, aparelho: `${m}.${Number(e) + 1}.${s}` })).data, 'aparelho alterado não entra')
for (let i = 0; i < 6; i++) await call({ u: U, id: A, mail: 'nat@ex.com', codigo: errado, desafio: r.desafio })
ok(!(await call({ u: U, id: A, mail: 'nat@ex.com', codigo: cod, desafio: r.desafio })).data, 'depois de 5 tentativas, o código trava')
for (let i = 0; i < 4; i++) await call({ u: U, id: A, mail: 'nat@ex.com' })
ok(!!(await call({ u: U, id: A, mail: 'nat@ex.com' })).erro, 'limite de códigos por 15 minutos')
ok((await call({ u: U, id: '33333333-3333-4333-8333-333333333333' })).fora === true, 'painel que não existe: fora do ar')
ok((await call({ u: 'x', id: A })).ok === false, 'endereço inválido recusado')
// e-mails autorizados
const rx = await call({ u: U, id: A, mail: 'estranho@ex.com' })
ok(!rx.enviado && rx.negado && /não tem acesso/.test(rx.erro), 'e-mail não autorizado: não recebe código')
ok(events.some((e) => e.ref === `acesso|${A}|estranho@ex.com`), 'pedido de acesso chega para a dona')
log.length = 0
const rs = await call({ u: U, id: A, mail: 'socia@ex.com' })
ok(rs.enviado, 'e-mail liberado pela dona recebe o código')
const apS = await (async () => { const c = ultimoMail.match(/(\d{6}) é o seu código/)![1]; return (await call({ u: U, id: A, mail: 'socia@ex.com', codigo: c, desafio: rs.desafio })).aparelho })()
ok(!!apS, 'e-mail liberado entra')
ws[0].clients[0].panel.semAcesso = ['socia@ex.com']
ok(!(await call({ u: U, id: A, aparelho: apS })).data, 'acesso removido: aparelho lembrado não entra mais')
ok(!(await call({ u: U, id: A, mail: 'socia@ex.com' })).enviado, 'acesso removido: não recebe código')
ok((await call({ u: U, id: A, aparelho: bom.aparelho })).data?.client === 'Natasha', 'e-mail da ficha continua entrando')
// ficha sem e-mail: o primeiro confirmado fica, outro não entra
ws[0].clients.push({ email: '', panel: { token: B } })
log.length = 0
const r1 = await call({ u: U, id: B, mail: 'rubi@ex.com' })
const c1 = ultimoMail.match(/(\d{6}) é o seu código/)![1]
ok(!!(await call({ u: U, id: B, mail: 'rubi@ex.com', codigo: c1, desafio: r1.desafio })).data, 'sem e-mail na ficha: o primeiro confirmado entra')
ok(!(await call({ u: U, id: B, mail: 'outra@ex.com' })).enviado, 'depois do primeiro, outro e-mail não recebe código')
console.log(f ? `${f} falha(s)` : 'tudo certo')
Deno.exit(f ? 1 : 0)
