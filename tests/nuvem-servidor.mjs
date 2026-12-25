/* Nuvem de mentira para os testes: imita o que o sistema usa do Supabase (login, tabelas com a regra
   "cada conta só vê o que é dela", arquivos e funções) e roda a função "avisos" DE VERDADE.
   Nada sai do computador: e-mails ficam guardados em `emails`. */
import http from 'node:http'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createRequire, stripTypeScriptTypes } from 'node:module'
import { randomUUID } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import path from 'node:path'

const SERVICO = 'chave-de-servico-de-teste'
const UNICO = { client_events: ['user_id', 'kind', 'ref'], email_log: ['user_id', 'kind', 'ref'], workspace: ['user_id'], subscriptions: ['user_id'], billing_info: ['user_id'], usage_stats: ['user_id'], platform_settings: ['id'], briefing_links: ['id'], portal_links: ['id'], admins: ['user_id'] }
// tabelas em que a pessoa logada só enxerga as próprias linhas (como nas regras do banco)
const DONO = { workspace: 'user_id', client_events: 'user_id', briefing_links: 'user_id', portal_links: 'user_id', subscriptions: 'user_id', billing_info: 'user_id', usage_stats: 'user_id', suggestions: 'user_id', support_messages: 'client_id', email_log: 'user_id' }

export async function sobeNuvem(porta, usuarios) {
  const t = { admins: [], platform_settings: [{ id: 1, data: {} }] }
  const arquivos = new Map() // "bucket/caminho" → { corpo, tipo }
  const emails = []
  const estado = { fora: false, atraso: 0, pedidos: [] }
  const users = usuarios.map((u) => ({ id: u.id, email: u.email, senha: u.senha, user: { id: u.id, aud: 'authenticated', role: 'authenticated', email: u.email, email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: { provider: 'email' }, user_metadata: { name: u.nome ?? '' }, identities: [], created_at: '2026-01-01T00:00:00Z' } }))
  for (const u of usuarios) if (u.dona) t.admins.push({ user_id: u.id })
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
  const jwt = (id) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: id, role: 'authenticated', exp: Math.floor(Date.now() / 1000) + 36000 })}.teste`
  const quem = (req) => {
    const tk = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '')
    if (tk === SERVICO) return { servico: true }
    try {
      const { sub } = JSON.parse(Buffer.from(tk.split('.')[1], 'base64url'))
      return { uid: users.some((u) => u.id === sub) ? sub : null }
    } catch {
      return { uid: null }
    }
  }
  const sessao = (u) => ({ access_token: jwt(u.id), token_type: 'bearer', expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, refresh_token: 'r-' + u.id, user: u.user })
  const val = (row, campo) => campo.split(/->>?/).reduce((o, k) => (o == null ? o : o[k]), row)
  const compara = (row, campo, exp) => {
    let neg = false
    if (exp.startsWith('not.')) (neg = true), (exp = exp.slice(4))
    const i = exp.indexOf('.')
    const [op, v] = [exp.slice(0, i), exp.slice(i + 1)]
    const x = val(row, campo)
    const s = x == null ? null : String(x)
    const datas = /_at$|criado|atualizado/.test(campo)
    const n = (a) => (datas ? Date.parse(a) : isNaN(Number(a)) ? a : Number(a))
    const r = op === 'eq' ? (datas ? n(s) === n(v) : s === v) : op === 'neq' ? s !== v : op === 'is' ? (v === 'null' ? x == null : String(x) === v) : op === 'in' ? v.slice(1, -1).split(',').map((y) => y.replace(/^"|"$/g, '')).includes(s) : op === 'like' ? new RegExp('^' + v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*') + '$').test(s ?? '') : op === 'gte' ? n(s) >= n(v) : op === 'lt' ? n(s) < n(v) : op === 'gt' ? n(s) > n(v) : op === 'lte' ? n(s) <= n(v) : true
    return neg ? !r : r
  }
  const colunas = (rows, sel) => (!sel || sel === '*' ? rows : rows.map((r) => Object.fromEntries(sel.split(',').map((c) => { const [a, b] = c.includes(':') ? c.split(':') : [c, c]; return [a, val(r, b)] }))))

  const rpcs = {
    sou_dona: (q) => t.admins.some((a) => a.user_id === q.uid),
    garantir_assinatura: (q) => {
      t.subscriptions ??= []
      if (q.uid && !t.subscriptions.some((s) => s.user_id === q.uid)) { const u = users.find((x) => x.id === q.uid); t.subscriptions.push({ user_id: q.uid, email: u.email, name: u.user.user_metadata.name, studio: '', plan: 'estudio', status: 'trial', trial_ends: new Date(Date.now() + 7 * 864e5).toISOString(), blocked: false, created_at: new Date().toISOString() }) }
      return t.subscriptions.filter((s) => s.user_id === q.uid)
    },
    briefing_publico: (_q, b) => { const r = (t.briefing_links ?? []).find((x) => x.id === b.p_id); return r ? { payload: r.payload, answered: !!r.answered_at, answers: null } : null },
    responder_briefing: (_q, b) => { const r = (t.briefing_links ?? []).find((x) => x.id === b.p_id); if (!r || r.answered_at) return false; r.answers = b.p_answers; r.answered_at = new Date().toISOString(); return true },
    portal_publico: (_q, b) => (t.portal_links ?? []).find((x) => x.id === b.p_id)?.payload ?? null,
    minhas_versoes: () => [],
  }

  let avisos = null
  const servidor = http.createServer(async (req, res) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' }
    const sai = (st, corpo, h = {}) => { res.writeHead(st, { ...cors, 'content-type': 'application/json', ...h }); res.end(corpo === undefined ? '' : typeof corpo === 'string' || Buffer.isBuffer(corpo) ? corpo : JSON.stringify(corpo)) }
    if (req.method === 'OPTIONS') return sai(200, '')
    const partes = []
    for await (const c of req) partes.push(c)
    const bruto = Buffer.concat(partes)
    const q = quem(req)
    if (estado.fora && !q.servico) return req.socket.destroy()
    if (estado.atraso) await new Promise((r) => setTimeout(r, estado.atraso))
    const url = new URL(req.url, 'http://x')
    const p = url.pathname
    estado.pedidos.push(`${req.method} ${p}`)
    let json = {}
    try { json = JSON.parse(bruto.toString() || '{}') } catch { /* arquivo */ }

    if (p === '/auth/v1/token') {
      const u = url.searchParams.get('grant_type') === 'refresh_token' ? users.find((x) => 'r-' + x.id === json.refresh_token) : users.find((x) => x.email === json.email && x.senha === json.password)
      return u ? sai(200, sessao(u)) : sai(400, { error: 'invalid_grant', error_description: 'Invalid login credentials', code: 'invalid_credentials', msg: 'Invalid login credentials' })
    }
    if (p === '/auth/v1/user') return q.uid ? sai(200, users.find((u) => u.id === q.uid).user) : sai(401, { msg: 'sem sessão' })
    if (p.startsWith('/auth/v1/admin/users/')) return sai(200, users.find((u) => u.id === p.split('/').pop())?.user ?? {})
    if (p.startsWith('/auth/v1/logout')) return sai(204)

    if (p.startsWith('/functions/v1/')) {
      if (p !== '/functions/v1/avisos' || !avisos) return sai(200, { ok: false })
      const r = await avisos(new Request('http://x' + p, { method: 'POST', headers: { authorization: req.headers.authorization ?? '', 'content-type': 'application/json' }, body: bruto }))
      return sai(r.status, await r.text())
    }

    if (p.startsWith('/storage/v1/object/')) {
      let c = decodeURIComponent(p.slice('/storage/v1/object/'.length))
      if (c.startsWith('list/')) { const b = c.slice(5); const pre = `${b}/${json.prefix ? json.prefix.replace(/\/?$/, '/') : ''}`; return sai(200, [...arquivos.keys()].filter((k) => k.startsWith(pre)).map((k) => ({ name: k.slice(pre.length), id: k }))) }
      const meu = (k) => q.servico || (q.uid && k.split('/')[1] === q.uid)
      if (req.method === 'GET' || req.method === 'HEAD') {
        const publico = c.startsWith('public/')
        c = c.replace(/^(public|authenticated)\//, '')
        const a = arquivos.get(c)
        if (!a || (publico ? c.startsWith('paineis/') : !meu(c))) return sai(400, { statusCode: '404', error: 'not_found', message: 'Object not found' })
        return sai(200, a.corpo, { 'content-type': a.tipo })
      }
      if (req.method === 'DELETE') { const tirados = []; for (const x of json.prefixes ?? []) if (meu(`${c}/${x}`) && arquivos.delete(`${c}/${x}`)) tirados.push({ name: x }); return sai(200, tirados) }
      if (!meu(c)) return sai(403, { statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' })
      // o navegador manda o arquivo dentro de um formulário
      const m = (req.headers['content-type'] ?? '').match(/boundary=(.+)$/)
      let corpo = bruto, tipo = req.headers['content-type'] ?? ''
      if (m) {
        const f = await new Response(bruto, { headers: { 'content-type': req.headers['content-type'] } }).formData()
        const blob = [...f.values()].find((v) => typeof v !== 'string')
        corpo = Buffer.from(await blob.arrayBuffer()); tipo = blob.type
      }
      arquivos.set(c, { corpo, tipo })
      return sai(200, { Key: c, Id: randomUUID() })
    }

    if (p.startsWith('/rest/v1/rpc/')) { const f = rpcs[p.split('/').pop()]; const r = f ? f(q, json) : null; return sai(200, r ?? null) }
    if (p.startsWith('/rest/v1/')) {
      const nome = p.split('/').pop()
      const tab = (t[nome] ??= [])
      const ver = (r) => q.servico || (DONO[nome] ? q.uid && r[DONO[nome]] === q.uid : !['admins'].includes(nome))
      const filtros = [...url.searchParams].filter(([k]) => !['select', 'order', 'limit', 'offset', 'on_conflict', 'columns'].includes(k))
      const casa = (r) => ver(r) && filtros.every(([k, v]) => compara(r, k, v))
      const prefere = req.headers.prefer ?? ''
      const objeto = (req.headers.accept ?? '').includes('pgrst.object')
      const manda = (rows, st = 200) => {
        const l = colunas(rows, url.searchParams.get('select'))
        if (req.method === 'HEAD') return sai(200, undefined, { 'content-range': `0-0/${rows.length}` })
        if (objeto) return l.length === 1 ? sai(st, l[0]) : sai(406, { code: 'PGRST116', details: `The result contains ${l.length} rows`, message: 'x' })
        sai(st, l, { 'content-range': `0-${l.length}/${l.length}` })
      }
      if (req.method === 'GET' || req.method === 'HEAD') {
        let rows = tab.filter(casa)
        const o = url.searchParams.get('order')?.split('.')
        if (o) rows = [...rows].sort((a, b) => (a[o[0]] < b[o[0]] ? -1 : 1) * (o[1] === 'desc' ? -1 : 1))
        const lim = Number(url.searchParams.get('limit') ?? 0)
        return manda(lim ? rows.slice(0, lim) : rows)
      }
      if (req.method === 'POST') {
        const novos = Array.isArray(json) ? json : [json]
        const saida = []
        for (const n of novos) {
          const r = { ...(UNICO[nome]?.[0] === 'id' ? {} : { id: randomUUID() }), created_at: new Date().toISOString(), ...(nome === 'email_log' ? { sent_at: new Date().toISOString() } : {}), ...(nome === 'client_events' ? { seen_at: null } : {}), ...(DONO[nome] && q.uid ? { [DONO[nome]]: q.uid } : {}), ...n }
          if (!ver(r)) return sai(403, { code: '42501', message: 'new row violates row-level security policy' })
          const ig = UNICO[nome] && tab.find((x) => UNICO[nome].every((k) => String(x[k]) === String(r[k])))
          if (ig && !prefere.includes('merge-duplicates')) return prefere.includes('ignore-duplicates') ? sai(201, []) : sai(409, { code: '23505', message: 'duplicate key value' })
          if (ig) Object.assign(ig, n)
          else tab.push(r)
          saida.push(ig ?? r)
        }
        return prefere.includes('return=representation') ? manda(saida, 201) : sai(201, '')
      }
      if (req.method === 'PATCH') { const rows = tab.filter(casa); rows.forEach((r) => Object.assign(r, json)); return prefere.includes('return=representation') ? manda(rows) : sai(204) }
      if (req.method === 'DELETE') { t[nome] = tab.filter((r) => !casa(r)); return sai(204) }
    }
    sai(404, {})
  })
  await new Promise((r) => servidor.listen(porta, r))

  // a função "avisos" do repositório, com o que ela espera do Deno
  try {
    const raiz = process.cwd()
    const dir = path.join(raiz, 'node_modules/.cache/avisos-teste')
    mkdirSync(dir, { recursive: true })
    const pega = createRequire(path.join(raiz, 'package.json')).resolve('@supabase/supabase-js')
    for (const f of ['index.ts', 'contrato-pdf.ts']) {
      const ts = readFileSync(path.join(raiz, 'supabase/functions/avisos', f), 'utf8')
      const js = stripTypeScriptTypes(ts, { mode: 'transform' })
      writeFileSync(path.join(dir, f.replace('.ts', '.mjs')), js.replace(/npm:@supabase\/supabase-js@2/g, pathToFileURL(pega).href).replace('./contrato-pdf.ts', './contrato-pdf.mjs').replace(/from (['"])npm:([^'"@]+)(@[^'"]*)?\1/g, "from '$2'"))
    }
    const fetchReal = globalThis.fetch
    globalThis.fetch = async (u, o) => {
      const end = String(u?.url ?? u)
      if (end.startsWith(`http://localhost:${porta}`)) return fetchReal(u, o)
      if (/brevo|sendinblue/.test(end)) { emails.push(JSON.parse(o.body)); return new Response('{}', { status: 201 }) }
      return new Response('', { status: 404 })
    }
    globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: `http://localhost:${porta}`, SUPABASE_SERVICE_ROLE_KEY: SERVICO, BREVO_API_KEY: 'teste' })[k] }, serve: (f) => (avisos = f) }
    await import(pathToFileURL(path.join(dir, 'index.mjs')).href + '?' + porta)
  } catch (e) {
    console.log('função avisos não carregou:', e.message)
  }
  return { t, arquivos, emails, estado, fecha: () => servidor.close(), temAvisos: () => !!avisos }
}
