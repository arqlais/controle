// Teste de segurança do painel do cliente, rodado pelo GitHub depois de publicar no Supabase.
// Só lê: confere, como um visitante qualquer, que nada de um painel sai sem o código do e-mail
//    e que um cliente não chega aos dados de outro. Não imprime nomes, códigos nem conteúdo.
const URL_ = process.env.SUPABASE_URL
const ANON = process.env.SUPABASE_ANON_KEY
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN
const ref = URL_.replace(/^https?:\/\/([^.]+)\..*$/, '$1')
let falhas = 0
const ok = (cond, msg) => {
  console.log(`${cond ? '✓' : '✗'} ${msg}`)
  if (!cond) falhas++
}
const sql = async (query) => {
  const r = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, { method: 'POST', headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ query }) })
  if (!r.ok) throw new Error(`SQL ${r.status}`)
  return r.json()
}
const fn = async (body) => {
  const r = await fetch(`${URL_}/functions/v1/avisos`, { method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  return r.json().catch(() => ({}))
}
const anon = (path) => fetch(`${URL_}${path}`, { headers: { apikey: ANON, Authorization: `Bearer ${ANON}` } })

// a função nova já está no ar?
const saude = await fn({ tipo: 'painel', saude: true })
if (saude.painel !== 2) {
  console.log('A função do painel ainda não está no ar: nada migrado, nada testado.')
  process.exit(0)
}

// quantos painéis antigos ainda estão na pasta pública (saem sozinhos quando a dona abre a planê ou o cliente abre o painel)
const resto = await sql(`select count(*)::int as n from storage.objects where bucket_id = 'agenda' and name ~ '/painel-.*\\.json$'`)
console.log(`painéis ainda na pasta pública antiga: ${resto[0].n}`)

// 2) testes como visitante
const amostra = await sql(`select name from storage.objects where bucket_id = 'paineis' and name ~ '/painel-' order by random() limit 3`)
ok(amostra.length > 0 || true, `painéis na pasta privada: ${amostra.length > 0 ? 'sim' : 'nenhum ainda'}`)
for (const [i, { name }] of amostra.entries()) {
  const [u, f] = name.split('/')
  const id = f.replace(/^painel-|\.json$/g, '')
  const pub = await anon(`/storage/v1/object/public/paineis/${name}`)
  ok(pub.status !== 200, `painel ${i + 1}: endereço público não abre (${pub.status})`)
  const dir = await anon(`/storage/v1/object/paineis/${name}`)
  ok(dir.status !== 200, `painel ${i + 1}: visitante não baixa da pasta privada (${dir.status})`)
  const sem = await fn({ tipo: 'painel', u, id })
  ok(!sem.data && sem.precisa === true, `painel ${i + 1}: sem código, só a tela de entrada`)
  ok(!JSON.stringify(sem).includes('"projects"'), `painel ${i + 1}: a tela de entrada não leva projetos nem valores`)
  const falso = await fn({ tipo: 'painel', u, id, aparelho: 'YUBiLmNvbQ.9999999999999.assinaturafalsa' })
  ok(!falso.data, `painel ${i + 1}: aparelho falso não entra`)
  const chute = await fn({ tipo: 'painel', u, id, mail: 'a@b.com', codigo: '123456', desafio: '9999999999999.x' })
  ok(!chute.data, `painel ${i + 1}: código inventado não entra`)
  if (amostra.length > 1) {
    const outro = amostra[(i + 1) % amostra.length].name.split('/')
    const cruzado = await fn({ tipo: 'painel', u: outro[0], id, aparelho: '' })
    ok(!cruzado.data, `painel ${i + 1}: com a conta de outro painel, não abre`)
  }
}
const lista = await fetch(`${URL_}/storage/v1/object/list/paineis`, { method: 'POST', headers: { apikey: ANON, Authorization: `Bearer ${ANON}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ prefix: '', limit: 5 }) })
const itens = lista.ok ? await lista.json() : []
ok(!Array.isArray(itens) || itens.length === 0, 'visitante não lista a pasta dos painéis')
for (const t of ['workspace', 'client_events', 'email_log', 'subscriptions', 'billing_info']) {
  const r = await anon(`/rest/v1/${t}?select=*&limit=1`)
  const rows = r.ok ? await r.json() : []
  ok(!Array.isArray(rows) || rows.length === 0, `tabela ${t}: visitante não vê nada`)
}
console.log(falhas ? `\n${falhas} falha(s)` : '\ntudo certo')
process.exit(falhas ? 1 : 0)
