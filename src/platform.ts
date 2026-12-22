import { viewingAsClient } from './viewAs'
import { PREVIEW_KEY, esquecerLinha, linhaRecente, type PlanConfig } from './planConfig'
import { ARTIFACT } from './env'
import { CLOUD, supabase } from './cloud'
import { PLANS, TRIAL_DAYS, previewCreatedAt, type PlanId, type SubStatus } from './plans'
import { DEFAULT_SITE, DEFAULT_TERMS, EMPTY_COMPANY, freshSite, type Company, type SiteContent } from './siteContent'

/* ============================================================
   Plataforma: assinaturas, chat com a dona e horários online.
   Na nuvem, tudo passa pelo Supabase (tabelas de supabase/plataforma.sql,
   protegidas por RLS). Na prévia (Artifact), os mesmos dados são simulados
   neste aparelho, com assinantes e conversas fictícios.
   ============================================================ */

export interface Subscription {
  userId: string
  email: string
  name: string
  studio: string
  plan: PlanId
  status: SubStatus
  trialEnds: string // ISO
  blocked: boolean
  testMode: boolean // assinatura em modo teste (sem cobrança real)
  createdAt: string
  lastSeen: string
  canceledAt?: string | null
  deletedAt?: string | null // a própria pessoa apagou a conta (não dá mais para reativar)
  requestedPlan?: PlanId | null // pediu para assinar (a dona libera)
  requestedAt?: string | null
  requestedCycle?: Cycle | null
  refCode?: string | null // código de indicação desta pessoa
  referredBy?: string | null // quem indicou (userId)
  refRewardedAt?: string | null // mês grátis de quem indicou já liberado
  bonusMonths?: number // meses grátis a usar
  refUsed?: string | null // código do link usado no cadastro (assinante ou afiliado)
}

/** Como a dona recebe: Pix (vira QR Code com o valor certo) e links de cartão do Mercado Pago / PagSeguro por plano. */
export interface PayConfig {
  pixKey: string
  pixName: string // nome do recebedor (como está no banco)
  pixCity: string
  cardLinks: Record<string, string> // `${plano}-${ciclo}` → link de pagamento
  note: string // recado curto na tela de pagamento
  mpOn?: boolean // pagamento automático (Asaas) ligado (função "pagamentos" publicada no Supabase)
}
/** Aba do navegador: nome, frase e ícone (a dona troca no painel → página de vendas). */
export interface TabBrand {
  title: string
  slogan: string
  icon: string // imagem (data URL) ou '' = o ícone padrão
  marks?: Partial<Record<import('./components/PlaneMark').MarkPlace, import('./components/PlaneMark').MarkSpec>> // logotipo de cada lugar do site
}
export const EMPTY_PAY: PayConfig = { pixKey: '', pixName: '', pixCity: '', cardLinks: {}, note: '' }

/** Afiliado: parceiro (influencer, professora, perfil de arquitetura) que divulga e ganha comissão em dinheiro. */
export interface AffiliatePayout {
  id: string
  date: string // AAAA-MM-DD
  amount: number
  note: string
}
export interface Affiliate {
  id: string
  code: string // vai no link: ?indica=codigo
  token: string // link secreto do painel do parceiro
  active: boolean
  createdAt: string
  name: string
  contact: string // instagram ou WhatsApp
  pix: string
  commission: number // % de cada pagamento
  months: number // por quantos meses de cada assinante
  discount: number // % de desconto no 1º mês para quem vem pelo link
  notes: string
  payouts: AffiliatePayout[]
}
/** Números do afiliado (a dona vê tudo; o parceiro vê pelo link secreto). */
export interface AffiliateStats {
  name: string
  code: string
  active: boolean
  commission: number
  months: number
  discount: number
  signups: number
  paying: number
  earned: number // comissão gerada
  paidOut: number // já repassado
  people: { name: string; status: SubStatus; since: string }[]
}
export const AFFILIATE_DEFAULT = { commission: 15, months: 6, discount: 10 }
/** Comissão: soma o que cada pessoa do link pagou nos primeiros N meses × a %. */
export function affiliateStats(a: Affiliate, subs: Subscription[], ctrl: Record<string, SubAdmin>): AffiliateStats {
  const people = subs.filter((x) => x.refUsed === a.code && !x.deletedAt)
  const paid = people.reduce((t, x) => {
    const until = new Date(x.createdAt)
    until.setMonth(until.getMonth() + a.months)
    const lim = until.toISOString().slice(0, 10)
    // só conta pagamento com mais de 30 dias: já passou o prazo de estorno e de cancelamento
    const safe = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)
    return t + (ctrl[x.userId]?.payments ?? []).filter((p) => p.date < lim && p.date <= safe).reduce((n, p) => n + p.amount, 0)
  }, 0)
  return {
    name: a.name,
    code: a.code,
    active: a.active,
    commission: a.commission,
    months: a.months,
    discount: a.discount,
    signups: people.length,
    paying: people.filter((x) => x.status === 'ativa' || x.status === 'atrasada').length,
    earned: Math.round(paid * a.commission) / 100,
    paidOut: a.payouts.reduce((n, p) => n + p.amount, 0),
    people: people.map((x) => ({ name: (x.name || 'alguém').split(' ')[0], status: x.status, since: x.createdAt })),
  }
}
const affFromRow = (r: Row): Affiliate => {
  const d = (r.data ?? {}) as Partial<Affiliate>
  return {
    name: '', contact: '', pix: '', notes: '', payouts: [], ...AFFILIATE_DEFAULT, ...d,
    id: String(r.id), code: String(r.code), token: String(r.token), active: r.active !== false, createdAt: String(r.created_at ?? ''),
  }
}

/** Quem a pessoa indicou (visto por ela). */
export interface MyReferral {
  name: string
  status: 'testando' | 'assinou' | 'não continuou'
  createdAt: string
  rewarded: boolean
}

/** Dados de cobrança preenchidos na assinatura (como numa compra). */
export type Cycle = 'mensal' | 'semestral' | 'anual'
export type PayMethod = 'pix' | 'cartao' | 'boleto'
export interface Billing {
  fullName: string
  doc: string // CPF ou CNPJ
  phone: string
  email: string
  cep: string
  address: string
  number: string
  complement: string
  city: string
  profession: string
  source: string // como conheceu
  payMethod: PayMethod
  cycle: Cycle
  installments?: number // cartão no semestral/anual: em quantas vezes (1 = à vista)
  acceptedAt: string // quando aceitou os termos
}

/** Controle da dona sobre um assinante (só ela vê). */
export interface SubPayment {
  id: string
  date: string // AAAA-MM-DD
  amount: number
  method: 'pix' | 'cartao'
  note: string
}
export interface SubAdmin {
  cycle?: Cycle
  method?: 'pix' | 'cartao'
  paidUntil?: string // AAAA-MM-DD: vale até (a próxima cobrança)
  notes?: string
  payments?: SubPayment[]
  archived?: boolean // a dona tirou da lista (conta de teste, cadastro antigo): some das contas e dos números
}

/** Um acesso registrado (data e hora, IP e aparelho). */
export interface AccessEntry {
  at: string
  ip: string
  ua: string
}

/** Termômetro de uso de uma conta: só contagens, nunca o conteúdo. */
export interface Usage {
  quotes: number
  clients: number
  projects: number
  contracts: number
  docs: number
  briefings: number
  lastQuoteAt: string // AAAA-MM-DD ('' = nenhum)
  updatedAt: string
}
export type UsageLevel = 'bem' | 'comecou' | 'olhou'
/** "usando bem": 3+ orçamentos e um nos últimos 30 dias · "começou": algum orçamento ou cliente · "só olhou": nada ainda. */
export function usageLevel(u?: Usage): UsageLevel {
  if (!u) return 'olhou'
  const recent = !!u.lastQuoteAt && Date.now() - Date.parse(u.lastQuoteAt) < 30 * 86_400_000
  if (u.quotes >= 3 && recent) return 'bem'
  if (u.quotes > 0 || u.clients > 0 || u.projects > 0) return 'comecou'
  return 'olhou'
}

/** Sugestão de melhoria enviada por quem usa. */
export type SuggestionStatus = 'recebida' | 'analisando' | 'planejada' | 'feita' | 'nao_agora'
export type SuggestionCategory = 'nova' | 'melhoria' | 'problema' | 'outro'
export interface Suggestion {
  id: string
  userId: string
  category: SuggestionCategory
  title: string
  body: string
  status: SuggestionStatus
  reply: string
  createdAt: string
  updatedAt: string
}
export const SUGGESTION_STATUS: Record<SuggestionStatus, { label: string; color: string }> = {
  recebida: { label: 'recebida', color: '#7d8c99' },
  analisando: { label: 'em análise', color: '#b08a7e' },
  planejada: { label: 'planejada', color: '#566779' },
  feita: { label: 'feita ✓', color: '#4f6475' },
  nao_agora: { label: 'não por agora', color: '#9aa3ab' },
}
/** Depoimento de quem usa: a pessoa autoriza, a dona escolhe se vai para a página de vendas. */
export interface Feedback {
  id: string
  userId: string
  name: string
  role: string
  text: string
  stars: number
  allowPublish: boolean
  published: boolean
  createdAt: string
}
export type PublicFeedback = Pick<Feedback, 'name' | 'role' | 'text' | 'stars'>
const fbFromRow = (r: Row): Feedback => ({
  id: String(r.id),
  userId: String(r.user_id),
  name: String(r.name ?? ''),
  role: String(r.role ?? ''),
  text: String(r.text ?? ''),
  stars: Number(r.stars ?? 5),
  allowPublish: !!r.allow_publish,
  published: !!r.published,
  createdAt: String(r.created_at),
})

export const SUGGESTION_CATEGORY: Record<SuggestionCategory, string> = { nova: 'função nova', melhoria: 'melhoria', problema: 'algo não funciona', outro: 'outra ideia' }

export interface ChatMessage {
  id: string
  clientId: string
  fromOwner: boolean
  body: string
  createdAt: string
  readAt?: string | null
  deletedAt?: string | null // apagada por quem mandou: aparece como "mensagem apagada"
}

export interface OnlineHours {
  days: { on: boolean; from: string; to: string }[] // 0 = domingo … 6 = sábado
  away: string // mensagem fora do horário
}

export const DEFAULT_HOURS: OnlineHours = {
  days: [
    { on: false, from: '09:00', to: '18:00' },
    { on: true, from: '09:00', to: '18:00' },
    { on: true, from: '09:00', to: '18:00' },
    { on: true, from: '09:00', to: '18:00' },
    { on: true, from: '09:00', to: '18:00' },
    { on: true, from: '09:00', to: '17:00' },
    { on: false, from: '09:00', to: '13:00' },
  ],
  away: 'agora estamos fora do horário, mas respondemos assim que possível ☺️',
}

/** Quem está usando o sistema e o que o plano libera. */
export interface AccessInfo {
  role: 'dona' | 'cliente'
  sub: Subscription | null
  legacy: boolean // plataforma ainda não instalada no Supabase: sistema igual ao de hoje
}

/* ---------------- horários (sempre no horário de Brasília) ---------------- */

const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const DAY_NAMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado']
const DAY_SHORT = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const toMin = (hm: string) => {
  const [h, m] = hm.split(':').map(Number)
  return (h || 0) * 60 + (m || 0)
}
const hLabel = (hm: string) => {
  const [h, m] = hm.split(':')
  return `${Number(h)}h${m && m !== '00' ? m : ''}`
}

function brasilia(d = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? ''
  return { day: Math.max(0, WD.indexOf(get('weekday'))), min: (Number(get('hour')) % 24) * 60 + Number(get('minute')) }
}

export function isOnline(h: OnlineHours, d = new Date()) {
  const { day, min } = brasilia(d)
  const x = h.days[day]
  return !!x?.on && min >= toMin(x.from) && min < toMin(x.to)
}

/** "hoje às 14h", "amanhã às 9h", "segunda às 9h" (ou '' se nenhum dia estiver marcado). */
export function nextOnline(h: OnlineHours, d = new Date()) {
  const { day, min } = brasilia(d)
  for (let i = 0; i < 8; i++) {
    const wd = (day + i) % 7
    const x = h.days[wd]
    if (!x?.on) continue
    if (i === 0 && min >= toMin(x.from)) continue
    return `${i === 0 ? 'hoje' : i === 1 ? 'amanhã' : DAY_NAMES[wd]} às ${hLabel(x.from)}`
  }
  return ''
}

/** Resumo: "seg a sex, 9h–18h · sáb, 9h–13h". */
export function hoursSummary(h: OnlineHours) {
  const groups: { a: number; b: number; from: string; to: string }[] = []
  // começa na segunda para "seg a sex" sair natural
  for (const wd of [1, 2, 3, 4, 5, 6, 0]) {
    const x = h.days[wd]
    if (!x?.on) continue
    const last = groups[groups.length - 1]
    if (last && last.from === x.from && last.to === x.to && (last.b + 1) % 7 === wd) last.b = wd
    else groups.push({ a: wd, b: wd, from: x.from, to: x.to })
  }
  if (!groups.length) return 'sem horário fixo'
  return groups.map((g) => `${DAY_SHORT[g.a]}${g.a !== g.b ? ` a ${DAY_SHORT[g.b]}` : ''}, ${hLabel(g.from)}–${hLabel(g.to)}`).join(' · ')
}

/* ---------------- utilidades ---------------- */

export const trialDaysLeft = (s: Subscription | null) => (s ? Math.ceil((new Date(s.trialEnds).getTime() - Date.now()) / 86_400_000) : 0)
export const trialOver = (s: Subscription | null) => !!s && s.status === 'trial' && trialDaysLeft(s) <= 0
const addDaysISO = (days: number, from = new Date()) => new Date(from.getTime() + days * 86_400_000).toISOString()

/* ============================================================
   Nuvem (Supabase)
   ============================================================ */

// erro de "tabela/função não existe": o SQL da plataforma ainda não foi rodado
const notInstalled = (e: { code?: string; message?: string } | null) => !!e && (['42P01', '42883', 'PGRST202', 'PGRST205'].includes(e.code ?? '') || /does not exist|could not find/i.test(e.message ?? ''))

type Row = Record<string, unknown>
const subFromRow = (r: Row): Subscription => ({
  userId: String(r.user_id),
  email: String(r.email ?? ''),
  name: String(r.name ?? ''),
  studio: String(r.studio ?? ''),
  plan: (r.plan as PlanId) ?? 'essencial',
  status: (r.status as SubStatus) ?? 'trial',
  trialEnds: String(r.trial_ends ?? addDaysISO(TRIAL_DAYS)),
  blocked: !!r.blocked,
  testMode: r.test_mode !== false,
  createdAt: String(r.created_at ?? ''),
  lastSeen: String(r.last_seen ?? r.created_at ?? ''),
  canceledAt: (r.canceled_at as string | null) ?? null,
  deletedAt: (r.deleted_at as string | null) ?? null,
  requestedPlan: (r.requested_plan as PlanId | null) ?? null,
  requestedAt: (r.requested_at as string | null) ?? null,
  requestedCycle: (r.requested_cycle as Cycle | null) ?? null,
  refCode: (r.ref_code as string | null) ?? null,
  referredBy: (r.referred_by as string | null) ?? null,
  refRewardedAt: (r.ref_rewarded_at as string | null) ?? null,
  bonusMonths: Number(r.bonus_months ?? 0),
  refUsed: (r.ref_used as string | null) ?? null,
})
const sugFromRow = (r: Row): Suggestion => ({
  id: String(r.id),
  userId: String(r.user_id),
  category: (r.category as SuggestionCategory) ?? 'outro',
  title: String(r.title ?? ''),
  body: String(r.body ?? ''),
  status: (r.status as SuggestionStatus) ?? 'recebida',
  reply: String(r.reply ?? ''),
  createdAt: String(r.created_at),
  updatedAt: String(r.updated_at ?? r.created_at),
})
const msgFromRow = (r: Row): ChatMessage => ({
  id: String(r.id),
  clientId: String(r.client_id),
  fromOwner: !!r.from_owner,
  body: String(r.body ?? ''),
  createdAt: String(r.created_at),
  readAt: (r.read_at as string | null) ?? null,
  deletedAt: (r.deleted_at as string | null) ?? null,
})

const cloud = {
  /** Pede um aviso por e-mail à função "avisos" do Supabase (a chave do Brevo fica só lá). */
  async notice(body: { tipo: 'boas-vindas' | 'ativada' | 'novidade' | 'campanha' | 'mensagem' | 'resposta' | 'sugestao' | 'sugestao-atualizada'; userId?: string; id?: string; title?: string; text?: string; subject?: string; eyebrow?: string; button?: string; url?: string; para?: string; teste?: boolean }): Promise<{ ok?: boolean; enviados?: number; erro?: string; motivo?: string }> {
    const { data, error } = await supabase!.functions.invoke('avisos', { body })
    if (error) {
      // mostra o motivo de verdade (função não publicada, JWT, erro do Brevo…)
      const ctx = (error as { context?: Response }).context
      let detail = ''
      try {
        detail = ctx && typeof ctx.text === 'function' ? await ctx.text() : ''
      } catch {
        /* sem corpo */
      }
      throw new Error(`${ctx?.status ? `${ctx.status} ` : ''}${detail || error.message}`.slice(0, 300))
    }
    return (data ?? {}) as { ok?: boolean; enviados?: number; erro?: string; motivo?: string }
  },
  async emailLog(): Promise<{ userId: string; kind: string; ref: string; sentAt: string }[]> {
    const { data, error } = await supabase!.from('email_log').select('*').order('sent_at', { ascending: false }).limit(60)
    if (error) return []
    return (data ?? []).map((r) => ({ userId: String(r.user_id), kind: String(r.kind), ref: String(r.ref), sentAt: String(r.sent_at) }))
  },
  async access(_plan?: string): Promise<AccessInfo> {
    const sb = supabase!
    const admin = await sb.rpc('sou_dona')
    if (admin.error) {
      if (notInstalled(admin.error)) return { role: 'dona', sub: null, legacy: true }
      throw admin.error
    }
    if (admin.data === true) return { role: 'dona', sub: null, legacy: false }
    // cria a assinatura em teste grátis na primeira entrada (o plano vem do cadastro)
    const { data, error } = await sb.rpc('garantir_assinatura', { plano: 'estudio' })
    if (error) throw error
    const row = (Array.isArray(data) ? data[0] : data) as Row | null
    return { role: 'cliente', sub: row ? subFromRow(row) : null, legacy: false }
  },
  async touch() {
    await supabase!.rpc('marcar_acesso')
  },
  // durante o teste: troca o plano testado (não ativa nada)
  async choosePlan(plan: PlanId) {
    const { error } = await supabase!.rpc('escolher_plano', { plano: plan })
    if (error) throw error
  },
  // pedir para assinar: quem ativa é a dona (na fase 2, o pagamento)
  async requestPlan(plan: PlanId, billing: Billing) {
    const { error: e1 } = await supabase!.from('billing_info').upsert({ user_id: (await supabase!.auth.getUser()).data.user?.id, data: billing, updated_at: new Date().toISOString() })
    if (e1) throw e1
    let { error } = await supabase!.rpc('pedir_assinatura', { plano: plan, ciclo: billing.cycle })
    // banco ainda sem o semestral (arquivo do Supabase não rodado de novo): pede assim mesmo; o ciclo certo fica nos dados de cobrança
    if (error && billing.cycle === 'semestral') ({ error } = await supabase!.rpc('pedir_assinatura', { plano: plan, ciclo: 'mensal' }))
    if (error) throw error
  },
  /** Salva os dados de cobrança: os próprios (userId vazio) ou, pela dona, os de um assinante. */
  async saveBilling(userId: string | null, billing: Billing) {
    const id = userId || (await supabase!.auth.getUser()).data.user?.id
    const { error } = await supabase!.from('billing_info').upsert({ user_id: id, data: billing, updated_at: new Date().toISOString() })
    if (error) throw error
  },
  /** A própria pessoa desativa (tudo guardado) ou apaga a conta (apaga os dados do sistema). */
  async closeAccount(apagar: boolean) {
    const { error } = await supabase!.rpc('encerrar_minha_conta', { apagar })
    if (error) throw error
  },
  async myBilling(): Promise<Billing | null> {
    const { data } = await supabase!.from('billing_info').select('data').maybeSingle()
    return (data?.data as Billing | undefined) ?? null
  },
  async allBilling(): Promise<Record<string, Billing>> {
    const { data, error } = await supabase!.from('billing_info').select('user_id, data')
    if (error) throw error
    return Object.fromEntries((data ?? []).map((r) => [String(r.user_id), r.data as Billing]))
  },
  async subAdmin(): Promise<Record<string, SubAdmin>> {
    const { data, error } = await supabase!.from('subscriber_admin').select('user_id, data')
    if (error) return {} // SQL ainda não rodado: segue sem o controle
    return Object.fromEntries((data ?? []).map((r) => [String(r.user_id), r.data as SubAdmin]))
  },
  async saveSubAdmin(userId: string, d: SubAdmin) {
    const { error } = await supabase!.from('subscriber_admin').upsert({ user_id: userId, data: d, updated_at: new Date().toISOString() })
    if (error) throw error
  },
  /** Exclui de vez a conta de um assinante (login, assinatura, dados e arquivos). Só a dona; nunca a conta de uma dona. */
  async deleteAccount(userId: string) {
    const { data, error } = await supabase!.functions.invoke('avisos', { body: { tipo: 'apagar-conta', userId } })
    if (error) throw error
    if (!(data as { ok?: boolean })?.ok) throw new Error((data as { erro?: string })?.erro || 'não apagou')
  },
  /** A própria conta manda as contagens (tabela ainda não criada: ignora em silêncio). */
  async reportUsage(u: Omit<Usage, 'updatedAt'>) {
    const id = (await supabase!.auth.getUser()).data.user?.id
    if (!id) return
    await supabase!.from('usage_stats').upsert({ user_id: id, quotes: u.quotes, clients: u.clients, projects: u.projects, contracts: u.contracts, docs: u.docs, briefings: u.briefings, last_quote_at: u.lastQuoteAt || null, updated_at: new Date().toISOString() })
  },
  async usage(): Promise<Record<string, Usage>> {
    const { data, error } = await supabase!.from('usage_stats').select('*')
    if (error) return {}
    return Object.fromEntries(
      (data ?? []).map((r) => [String(r.user_id), { quotes: Number(r.quotes) || 0, clients: Number(r.clients) || 0, projects: Number(r.projects) || 0, contracts: Number(r.contracts) || 0, docs: Number(r.docs) || 0, briefings: Number(r.briefings) || 0, lastQuoteAt: String(r.last_quote_at ?? ''), updatedAt: String(r.updated_at ?? '') }]),
    )
  },
  async suggestions(): Promise<Suggestion[]> {
    const { data, error } = await supabase!.from('suggestions').select('*').order('created_at', { ascending: false }).limit(1000)
    if (error) throw error
    return (data ?? []).map(sugFromRow)
  },
  async suggest(s: Pick<Suggestion, 'category' | 'title' | 'body'>) {
    const { error } = await supabase!.from('suggestions').insert({ category: s.category, title: s.title, body: s.body })
    if (error) throw error
  },
  async feedbacks(): Promise<Feedback[]> {
    const { data, error } = await supabase!.from('feedbacks').select('*').order('created_at', { ascending: false }).limit(500)
    if (error) throw error
    return (data ?? []).map(fbFromRow)
  },
  async sendFeedback(f: Pick<Feedback, 'name' | 'role' | 'text' | 'stars' | 'allowPublish'>) {
    const { error } = await supabase!.from('feedbacks').insert({ name: f.name, role: f.role, text: f.text, stars: f.stars, allow_publish: f.allowPublish })
    if (error) throw error
  },
  async setFeedbackPublished(id: string, published: boolean) {
    const { error } = await supabase!.from('feedbacks').update({ published }).eq('id', id)
    if (error) throw error
  },
  async deleteFeedback(id: string) {
    const { error } = await supabase!.from('feedbacks').delete().eq('id', id)
    if (error) throw error
  },
  async publishedFeedbacks(): Promise<PublicFeedback[]> {
    const { data, error } = await supabase!.rpc('depoimentos_publicados')
    if (error) throw error
    return (data ?? []) as PublicFeedback[]
  },
  async answerSuggestion(id: string, patch: Pick<Suggestion, 'status' | 'reply'>) {
    const { error } = await supabase!.from('suggestions').update({ status: patch.status, reply: patch.reply, updated_at: new Date().toISOString() }).eq('id', id)
    if (error) throw error
  },
  /** Acessos de uma conta (só a dona vê): para o comprovante do assinante. */
  async accessLog(userId: string): Promise<AccessEntry[]> {
    const { data, error } = await supabase!.from('access_log').select('at, ip, ua').eq('user_id', userId).order('at', { ascending: false }).limit(500)
    if (error) return [] // SQL ainda não rodado
    return (data ?? []).map((r) => ({ at: String(r.at), ip: (r.ip as string) || '', ua: (r.ua as string) || '' }))
  },
  async messages(clientId: string) {
    const { data, error } = await supabase!.from('support_messages').select('*').eq('client_id', clientId).order('created_at').limit(500)
    if (error) throw error
    return (data ?? []).map(msgFromRow)
  },
  async allMessages() {
    const { data, error } = await supabase!.from('support_messages').select('*').order('created_at').limit(3000)
    if (error) throw error
    return (data ?? []).map(msgFromRow)
  },
  async send(clientId: string, body: string, fromOwner: boolean) {
    const { error } = await supabase!.from('support_messages').insert({ client_id: clientId, body, from_owner: fromOwner })
    if (error) throw error
  },
  /** A dona apaga uma mensagem que mandou sem querer (some para as duas). */
  async removeMessage(id: string) {
    const { error } = await supabase!.rpc('apagar_mensagem', { msg: id })
    if (error) throw error
  },
  async markRead(clientId: string) {
    await supabase!.rpc('marcar_lidas', { cliente: clientId })
  },
  subscribe(onChange: () => void) {
    const ch = supabase!
      .channel(`suporte-${Math.random().toString(36).slice(2)}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'support_messages' }, () => onChange())
      .subscribe()
    return () => void supabase!.removeChannel(ch)
  },
  async affiliates(): Promise<Affiliate[]> {
    const { data, error } = await supabase!.from('affiliates').select('*').order('created_at', { ascending: false })
    if (error) throw new Error('Rode o SQL de atualização no Supabase para liberar os afiliados.')
    return ((data ?? []) as Row[]).map(affFromRow)
  },
  async saveAffiliate(a: Affiliate) {
    const { id, code, token, active, createdAt, ...data } = a
    void createdAt
    const row: Row = { code, active, data }
    if (id) row.id = id
    if (token) row.token = token
    const { data: saved, error } = await supabase!.from('affiliates').upsert(row).select('*').single()
    if (error) throw new Error(/duplicate|unique/i.test(error.message) ? 'Esse código já está em uso. Escolha outro.' : error.message)
    return affFromRow(saved as Row)
  },
  async removeAffiliate(id: string) {
    const { error } = await supabase!.from('affiliates').delete().eq('id', id)
    if (error) throw error
  },
  async affiliateDiscount(code: string): Promise<number> {
    const { data } = await supabase!.rpc('desconto_afiliado', { codigo: code })
    return Number(data ?? 0)
  },
  async affiliatePanel(token: string): Promise<AffiliateStats | null> {
    const { data, error } = await supabase!.rpc('painel_afiliado', { chave: token })
    if (error) throw error
    return (data as AffiliateStats | null) ?? null
  },
  async myReferrals(): Promise<MyReferral[]> {
    const { data, error } = await supabase!.rpc('minhas_indicacoes')
    if (error) throw error
    return ((data ?? []) as Row[]).map((r) => ({ name: String(r.nome ?? ''), status: (r.situacao as MyReferral['status']) ?? 'testando', createdAt: String(r.criado ?? ''), rewarded: !!r.premiado }))
  },
  async subscribers() {
    const { data, error } = await supabase!.from('subscriptions').select('*').order('created_at', { ascending: false })
    if (error) throw error
    return (data ?? []).map(subFromRow)
  },
  async updateSubscriber(userId: string, patch: Partial<Subscription>) {
    const row: Row = {}
    if (patch.plan) row.plan = patch.plan
    if (patch.status) row.status = patch.status
    if (patch.blocked !== undefined) row.blocked = patch.blocked
    if (patch.trialEnds) row.trial_ends = patch.trialEnds
    if (patch.canceledAt !== undefined) row.canceled_at = patch.canceledAt
    if (patch.requestedPlan !== undefined) row.requested_plan = patch.requestedPlan
    if (patch.requestedAt !== undefined) row.requested_at = patch.requestedAt
    if (patch.requestedCycle !== undefined) row.requested_cycle = patch.requestedCycle
    if (patch.refRewardedAt !== undefined) row.ref_rewarded_at = patch.refRewardedAt
    if (patch.bonusMonths !== undefined) row.bonus_months = patch.bonusMonths
    const { error } = await supabase!.from('subscriptions').update(row).eq('user_id', userId)
    if (error) throw error
  },
  async hours(): Promise<OnlineHours> {
    const h = (await cloudSettings()).hours
    return h?.days?.length === 7 ? h : DEFAULT_HOURS
  },
  async saveHours(h: OnlineHours) {
    await patchCloudSettings({ hours: h })
  },
  async site(): Promise<SiteContent> {
    return freshSite({ ...DEFAULT_SITE, ...((await cloudSettings()).site ?? {}) })
  },
  async saveSite(site: SiteContent) {
    await patchCloudSettings({ site })
  },
  async terms(): Promise<string> {
    return (await cloudSettings()).terms || DEFAULT_TERMS
  },
  async saveTerms(terms: string) {
    await patchCloudSettings({ terms })
  },
  async savePlanConfig(c: PlanConfig) {
    await patchCloudSettings({ plans: c.plans, trialDays: c.trialDays, trialV2: c.trialV2, launched: c.launched === true, annualFreeMonths: c.annualFreeMonths, cardFee: c.cardFee, cardFee6: c.cardFee6, semesterDiscount: c.semesterDiscount, google: c.google === true, invite: c.invite === true, inviteCode: c.inviteCode ?? '' })
  },
  async company(): Promise<Company> {
    return { ...EMPTY_COMPANY, ...((await cloudSettings()).company ?? {}) }
  },
  async payConfig(): Promise<PayConfig> {
    return { ...EMPTY_PAY, ...((await cloudSettings()).payment ?? {}) }
  },
  async savePayConfig(payment: PayConfig) {
    await patchCloudSettings({ payment })
  },
  async tabBrand(): Promise<TabBrand | null> {
    return (await cloudSettings()).tab ?? null
  },
  /** Link seguro do Asaas para pagar (o valor é calculado no servidor). */
  async mpCheckout(plano: string, ciclo: string, forma: 'pix' | 'cartao'): Promise<string> {
    const { data, error } = await supabase!.functions.invoke('pagamentos', { body: { acao: 'criar', plano, ciclo, forma } })
    if (error) {
      const ctx = (error as { context?: Response }).context
      let msg = ''
      try {
        msg = ctx && typeof ctx.json === 'function' ? ((await ctx.json()) as { erro?: string }).erro ?? '' : ''
      } catch {
        /* sem corpo */
      }
      throw new Error(msg || 'Não foi possível abrir o pagamento agora.')
    }
    const url = (data as { url?: string } | null)?.url
    if (!url) throw new Error((data as { erro?: string } | null)?.erro || 'Não foi possível abrir o pagamento agora.')
    return url
  },
  async saveTabBrand(tab: TabBrand) {
    await patchCloudSettings({ tab })
  },
  async saveCompany(company: Company) {
    await patchCloudSettings({ company })
  },
}

/* ajustes da plataforma: uma linha só (id 1), com horários, página de vendas e termos */
interface PlatformData {
  hours?: OnlineHours
  site?: Partial<SiteContent>
  terms?: string
  plans?: PlanConfig['plans']
  trialDays?: number
  trialV2?: boolean
  launched?: boolean // assinaturas abertas (a função de pagamentos confere isto)
  annualDiscount?: number
  annualFreeMonths?: number
  cardFee?: number
  cardFee6?: number
  semesterDiscount?: number
  google?: boolean
  invite?: boolean
  inviteCode?: string
  company?: Company
  payment?: PayConfig
  tab?: TabBrand
}
async function cloudSettings(fresca = false): Promise<PlatformData> {
  const pronta = fresca ? null : await linhaRecente()
  if (pronta) return pronta as PlatformData
  const { data } = await supabase!.from('platform_settings').select('data').eq('id', 1).maybeSingle()
  return (data?.data as PlatformData | undefined) ?? {}
}
async function patchCloudSettings(patch: PlatformData) {
  const cur = await cloudSettings(true)
  const { error } = await supabase!.from('platform_settings').upsert({ id: 1, data: { ...cur, ...patch } })
  esquecerLinha()
  if (error) throw error
}

/* ============================================================
   Prévia (Artifact): mesmos dados, simulados neste aparelho
   ============================================================ */

export const PREVIEW_CLIENT = 'previa-cliente'
const LKEY = 'previa-plataforma-v1'
interface LocalDB {
  subs: Subscription[]
  messages: ChatMessage[]
  hours: OnlineHours
  billing?: Record<string, Billing>
  subAdmin?: Record<string, SubAdmin>
  suggestions?: Suggestion[]
  feedbacks?: Feedback[]
  site?: Partial<SiteContent>
  terms?: string
  company?: Company
  affiliates?: Affiliate[]
  payment?: PayConfig
  tab?: TabBrand
}
const ago = (days: number, hours = 0) => new Date(Date.now() - days * 86_400_000 - hours * 3_600_000).toISOString()

// assinantes fictícios (só na prévia; nenhum dado real)
function seed(): LocalDB {
  const s = (userId: string, name: string, studio: string, plan: PlanId, status: SubStatus, since: number, seen: number, extra: Partial<Subscription> = {}): Subscription => ({
    userId,
    email: `${name.split(' ')[0].toLowerCase()}@exemplo.com`,
    name,
    studio,
    plan,
    status,
    trialEnds: status === 'trial' ? addDaysISO(TRIAL_DAYS - since) : addDaysISO(TRIAL_DAYS, new Date(ago(since))),
    blocked: false,
    testMode: true,
    createdAt: ago(since),
    lastSeen: ago(seen, 3),
    ...extra,
  })
  const subs = [
    s('ex-1', 'Beatriz Nogueira', 'Nogueira Interiores', 'completo', 'ativa', 58, 0, { refCode: 'bea7k2q' }),
    s('ex-2', 'Rafael Menezes', 'RM Visualização 3D', 'essencial', 'ativa', 44, 1, { refCode: 'raf3m9x', referredBy: 'ex-1', refRewardedAt: ago(30) }),
    s('ex-3', 'Camila Duarte', 'Studio Duarte', 'completo', 'trial', 5, 0, { lastSeen: new Date(Date.now() - 60_000).toISOString(), refCode: 'cam5d1p', referredBy: 'ex-1' }),
    s('ex-4', 'Júlia Prado', 'Prado Arquitetura', 'essencial', 'trial', 6, 2, { requestedPlan: 'completo', requestedAt: ago(0, 5), refCode: 'jul8p4r' }),
    s('ex-5', 'Thiago Lemos', 'Lemos Arq', 'essencial', 'atrasada', 71, 9, { refUsed: 'ana-arq' }),
    s('ex-7', 'Larissa Costa', 'Costa Interiores', 'completo', 'trial', 3, 0, { refUsed: 'ana-arq' }),
    s('ex-6', 'Marina Faria', 'Faria & Co.', 'completo', 'cancelada', 90, 20, { canceledAt: ago(6) }),
  ]
  const m = (clientId: string, fromOwner: boolean, body: string, daysAgo: number, hoursAgo: number, read = true): ChatMessage => ({
    id: Math.random().toString(36).slice(2),
    clientId,
    fromOwner,
    body,
    createdAt: ago(daysAgo, hoursAgo),
    readAt: read ? ago(daysAgo, hoursAgo - 1) : null,
  })
  const messages = [
    m('ex-1', false, 'oi! consigo colocar meu logo na proposta?', 3, 5),
    m('ex-1', true, 'oii, Beatriz! consegue sim: perfil do estúdio → foto/logo. ele aparece no topo do sistema e nos documentos ☺️', 3, 4),
    m('ex-1', false, 'deu certo, obrigada!!', 3, 3),
    m('ex-3', false, 'como faço para o orçamento virar demanda depois que a cliente aprova?', 0, 2, false),
    m('ex-4', false, 'o teste grátis tem todas as funções?', 1, 6),
    m('ex-4', true, 'tem sim! durante o teste você usa tudo do plano que escolheu. dá para trocar de plano quando quiser em “minha assinatura”.', 1, 5),
  ]
  const sg = (userId: string, category: SuggestionCategory, title: string, body: string, status: SuggestionStatus, reply: string, days: number): Suggestion => ({
    id: Math.random().toString(36).slice(2),
    userId,
    category,
    title,
    body,
    status,
    reply,
    createdAt: ago(days),
    updatedAt: ago(Math.max(0, days - 1)),
  })
  const suggestions = [
    sg('ex-1', 'nova', 'modelo de orçamento por ambiente', 'seria ótimo montar o orçamento por cômodo (sala, cozinha…) e somar no final.', 'planejada', 'amei a ideia! entra numa das próximas atualizações ☺️', 12),
    sg('ex-2', 'melhoria', 'exportar o financeiro em PDF', 'para mandar para o contador junto com o CSV.', 'analisando', '', 4),
    sg('ex-3', 'problema', 'prazo não aparece no celular', 'a data de entrega some quando o nome do projeto é muito grande.', 'recebida', '', 1),
    sg('ex-4', 'nova', 'lembrete de aniversário do cliente', '', 'feita', 'pronto! já está em clientes → aniversário.', 20),
  ]
  const billing: Record<string, Billing> = {
    'ex-4': { fullName: 'Júlia Prado', doc: '123.456.789-09', phone: '(31) 99999-0000', email: 'julia@exemplo.com', cep: '30130-000', address: 'Rua Exemplo, Centro', number: '100', complement: '', city: 'Belo Horizonte - MG', profession: 'arquiteta', source: 'Instagram', payMethod: 'pix', cycle: 'anual', acceptedAt: ago(0, 5) },
  }
  // depoimentos de exemplo (fictícios, só na prévia)
  const fb = (userId: string, name: string, role: string, text: string, allow: boolean, published: boolean, days: number): Feedback => ({ id: `fb-${userId}`, userId, name, role, text, stars: 5, allowPublish: allow, published, createdAt: ago(days) })
  const feedbacks = [
    fb('ex-1', 'Carolina M.', 'arquiteta', 'parei de esquecer de cobrar o saldo. a mensagem já sai pronta.', true, true, 9),
    fb('ex-2', 'Diego R.', 'artista 3D', 'meu orçamento levava uma hora. agora, dez minutos.', true, true, 7),
    fb('ex-3', 'Lívia S.', 'designer de interiores', 'finalmente sei quanto eu lucro por mês.', true, true, 5),
    fb('ex-4', 'Júlia P.', 'arquiteta', 'o contrato sair preenchido me economiza uma tarde inteira.', true, false, 1),
    fb('ex-5', 'Thiago L.', 'arquiteto', 'gostei, mas queria mais modelos de proposta.', false, false, 0),
  ]
  // controle de cobrança fictício (pago até, pagamentos e anotações)
  const day = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10)
  const pay = (id: string, daysAgo: number, amount: number, method: 'pix' | 'cartao') => ({ id, date: day(-daysAgo), amount, method, note: '' })
  const subAdmin: Record<string, SubAdmin> = {
    'ex-1': { cycle: 'mensal', method: 'cartao', paidUntil: day(12), notes: 'indicou a Camila. gosta de novidades de PDF.', payments: [pay('p1', 49, 59.9, 'cartao'), pay('p2', 18, 59.9, 'cartao')] },
    'ex-2': { cycle: 'mensal', method: 'pix', paidUntil: day(3), notes: '', payments: [pay('p3', 34, 39.9, 'pix')] },
    'ex-5': { cycle: 'mensal', method: 'pix', paidUntil: day(-6), notes: 'pediu para pagar dia 15.', payments: [pay('p4', 64, 39.9, 'pix'), pay('p5', 36, 39.9, 'pix')] },
  }
  const affiliates: Affiliate[] = [
    { id: 'af-1', code: 'ana-arq', token: 'parceira-exemplo', active: true, createdAt: ago(80), name: 'Ana (perfil de exemplo)', contact: '@perfil.exemplo', pix: 'chave de exemplo', commission: 15, months: 6, discount: 10, notes: 'divulga nos stories uma vez por mês.', payouts: [{ id: 'po1', date: day(-30), amount: 11.97, note: 'pix' }] },
  ]
  const payment: PayConfig = { pixKey: 'pix@exemplo.com.br', pixName: 'Planê Exemplo', pixCity: 'Belo Horizonte', cardLinks: { 'completo-mensal': 'https://www.mercadopago.com.br' }, note: 'Assim que o pagamento cair, sua conta é liberada.' }
  return { subs, messages, hours: DEFAULT_HOURS, suggestions, billing, feedbacks, subAdmin, affiliates, payment }
}

const listeners = new Set<() => void>()
let memDB: LocalDB | null = null
/* Exemplo (olhinho) da dona no site de verdade: o painel mostra assinantes, conversas,
   sugestões e depoimentos fictícios, só na memória (nada vai para a nuvem). */
let sampleMode = false
/** Ajustes da plataforma que valem de verdade mesmo com o painel mostrando o exemplo (planos, pagamento, aba). */
const REAL_ALWAYS = new Set(['savePlanConfig', 'payConfig', 'savePayConfig', 'tabBrand', 'saveTabBrand'])
let sampleDB: LocalDB | null = null
const modeListeners = new Set<() => void>()
/** Avisa quem mostra dados da plataforma que o exemplo foi ligado/desligado (recarregar). */
export function onPlatformMode(f: () => void) {
  modeListeners.add(f)
  return () => {
    modeListeners.delete(f)
  }
}
export const notifyPlatformMode = () => modeListeners.forEach((f) => f())
export function setPlatformSample(on: boolean, silent = false) {
  if (on === sampleMode) return
  sampleMode = on
  sampleDB = on ? seed() : null
  if (!silent) listeners.forEach((l) => l())
}
const role = () => (sampleMode ? 'dona' : getPreviewRole())
const roleNow = role

function readDB(): LocalDB {
  if (sampleMode) return (sampleDB ??= seed())
  if (memDB) return memDB
  try {
    const raw = localStorage.getItem(LKEY)
    memDB = raw ? (JSON.parse(raw) as LocalDB) : seed()
  } catch {
    memDB = seed()
  }
  return memDB
}
function writeDB(db: LocalDB) {
  if (sampleMode) {
    sampleDB = db
    listeners.forEach((l) => l())
    return
  }
  memDB = db
  try {
    localStorage.setItem(LKEY, JSON.stringify(db))
  } catch {
    /* sem armazenamento: vale só enquanto a página estiver aberta */
  }
  listeners.forEach((l) => l())
}
export function resetPreviewData() {
  writeDB(seed())
}

// cliente da prévia: criado no "cadastro" (ou ao escolher ver como cliente)
/** Prévia: a dona vê a conta de cliente em cada plano (teste grátis do Completo ou plano ativo). */
export function setPreviewPlan(v: 'trial' | PlanId) {
  const db = readDB()
  const trialEnds = new Date(Date.now() + TRIAL_DAYS * 86_400_000).toISOString()
  writeDB({
    ...db,
    subs: db.subs.map((x) =>
      x.userId === PREVIEW_CLIENT ? { ...x, plan: v === 'trial' ? 'completo' : v, status: v === 'trial' ? 'trial' : 'ativa', trialEnds, createdAt: previewCreatedAt(), requestedPlan: null, requestedAt: null, blocked: false } : x,
    ),
  })
}

export function previewSignup(name: string, studio: string, email: string, plan: PlanId) {
  const db = readDB()
  const sub: Subscription = {
    userId: PREVIEW_CLIENT,
    email: email || 'voce@exemplo.com',
    name: name || 'Você (prévia)',
    studio: studio || 'seu estúdio',
    plan,
    status: 'trial',
    trialEnds: addDaysISO(TRIAL_DAYS),
    blocked: false,
    testMode: true,
    createdAt: new Date().toISOString(),
    lastSeen: new Date().toISOString(),
    refCode: 'voce123',
    referredBy: db.subs.find((x) => x.refCode && x.refCode === readRef())?.userId ?? null,
    refUsed: readRef() || null,
  }
  writeDB({ ...db, subs: [sub, ...db.subs.filter((x) => x.userId !== PREVIEW_CLIENT)] })
}

const local = {
  // prévia: nenhum e-mail sai de verdade
  async notice(_body: { tipo: string; userId?: string; id?: string; title?: string; text?: string; subject?: string; eyebrow?: string; button?: string; url?: string; para?: string; teste?: boolean }) {
    return { ok: true, enviados: 0 }
  },
  async emailLog() {
    return [] as { userId: string; kind: string; ref: string; sentAt: string }[]
  },
  async access(_plan?: string): Promise<AccessInfo> {
    const role = roleNow()
    if (role !== 'cliente') return { role: 'dona', sub: null, legacy: false }
    let sub = readDB().subs.find((x) => x.userId === PREVIEW_CLIENT)
    if (!sub) {
      previewSignup('', '', '', 'completo')
      sub = readDB().subs.find((x) => x.userId === PREVIEW_CLIENT)!
    }
    return { role: 'cliente', sub, legacy: false }
  },
  async touch() {
    const db = readDB()
    writeDB({ ...db, subs: db.subs.map((x) => (x.userId === PREVIEW_CLIENT ? { ...x, lastSeen: new Date().toISOString() } : x)) })
  },
  async choosePlan(plan: PlanId) {
    const db = readDB()
    writeDB({ ...db, subs: db.subs.map((x) => (x.userId === PREVIEW_CLIENT && x.status === 'trial' ? { ...x, plan } : x)) })
  },
  async requestPlan(plan: PlanId, billing: Billing) {
    const db = readDB()
    const now = new Date().toISOString()
    writeDB({
      ...db,
      billing: { ...(db.billing ?? {}), [PREVIEW_CLIENT]: billing },
      subs: db.subs.map((x) => (x.userId === PREVIEW_CLIENT ? { ...x, requestedPlan: plan, requestedAt: now, requestedCycle: billing.cycle } : x)),
      messages: [...db.messages, { id: Math.random().toString(36).slice(2), clientId: PREVIEW_CLIENT, fromOwner: false, body: `quero assinar o plano ${PLANS[plan as PlanId]?.name ?? plan} (${billing.cycle}) ✨`, createdAt: now, readAt: null }],
    })
  },
  async saveBilling(userId: string | null, billing: Billing) {
    const db = readDB()
    writeDB({ ...db, billing: { ...(db.billing ?? {}), [userId || PREVIEW_CLIENT]: billing } })
  },
  async closeAccount(apagar: boolean) {
    const db = readDB()
    const now = new Date().toISOString()
    writeDB({ ...db, subs: db.subs.map((x) => (x.userId === PREVIEW_CLIENT ? { ...x, status: 'cancelada' as const, canceledAt: now, requestedPlan: null, blocked: apagar, deletedAt: apagar ? now : x.deletedAt } : x)) })
  },
  async myBilling() {
    return readDB().billing?.[PREVIEW_CLIENT] ?? null
  },
  async allBilling() {
    return readDB().billing ?? {}
  },
  async subAdmin() {
    return readDB().subAdmin ?? {}
  },
  async saveSubAdmin(userId: string, d: SubAdmin) {
    const db = readDB()
    writeDB({ ...db, subAdmin: { ...(db.subAdmin ?? {}), [userId]: d } })
  },
  async deleteAccount(userId: string) {
    const db = readDB()
    const { [userId]: _gone, ...rest } = db.subAdmin ?? {}
    writeDB({ ...db, subs: db.subs.filter((x) => x.userId !== userId), messages: db.messages.filter((m) => m.clientId !== userId), subAdmin: rest })
  },
  async reportUsage(_u: Omit<Usage, 'updatedAt'>) {
    /* prévia: nada é enviado */
  },
  // prévia: números de exemplo, sempre os mesmos para cada assinante
  async usage(): Promise<Record<string, Usage>> {
    const out: Record<string, Usage> = {}
    readDB().subs.forEach((x, i) => {
      const k = [0, 14, 3, 0, 27, 6, 1][i % 7]
      out[x.userId] = { quotes: k, clients: Math.ceil(k * 0.7), projects: Math.ceil(k * 0.5), contracts: Math.floor(k / 4), docs: Math.floor(k / 5), briefings: Math.floor(k / 6), lastQuoteAt: k ? new Date(Date.now() - (i % 3 === 0 ? 45 : 3) * 86_400_000).toISOString().slice(0, 10) : '', updatedAt: new Date().toISOString() }
    })
    return out
  },
  async suggestions() {
    const all = readDB().suggestions ?? []
    // na nuvem, o cliente só recebe as dele (regra do banco); aqui imita isso
    return (role() === 'dona' ? all : all.filter((x) => x.userId === PREVIEW_CLIENT)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  },
  async suggest(x: Pick<Suggestion, 'category' | 'title' | 'body'>) {
    const db = readDB()
    const now = new Date().toISOString()
    writeDB({ ...db, suggestions: [...(db.suggestions ?? []), { ...x, id: Math.random().toString(36).slice(2), userId: PREVIEW_CLIENT, status: 'recebida', reply: '', createdAt: now, updatedAt: now }] })
  },
  async feedbacks(): Promise<Feedback[]> {
    const all = readDB().feedbacks ?? []
    return role() === 'cliente' ? all.filter((x) => x.userId === PREVIEW_CLIENT) : all
  },
  async sendFeedback(f: Pick<Feedback, 'name' | 'role' | 'text' | 'stars' | 'allowPublish'>) {
    const db = readDB()
    writeDB({ ...db, feedbacks: [{ ...f, id: Math.random().toString(36).slice(2), userId: PREVIEW_CLIENT, published: false, createdAt: new Date().toISOString() }, ...(db.feedbacks ?? [])] })
  },
  async setFeedbackPublished(id: string, published: boolean) {
    const db = readDB()
    writeDB({ ...db, feedbacks: (db.feedbacks ?? []).map((x) => (x.id === id ? { ...x, published: published && x.allowPublish } : x)) })
  },
  async deleteFeedback(id: string) {
    const db = readDB()
    writeDB({ ...db, feedbacks: (db.feedbacks ?? []).filter((x) => x.id !== id) })
  },
  async publishedFeedbacks(): Promise<PublicFeedback[]> {
    return (readDB().feedbacks ?? []).filter((x) => x.published && x.allowPublish).map(({ name, role, text, stars }) => ({ name, role, text, stars }))
  },
  async answerSuggestion(id: string, patch: Pick<Suggestion, 'status' | 'reply'>) {
    const db = readDB()
    writeDB({ ...db, suggestions: (db.suggestions ?? []).map((x) => (x.id === id ? { ...x, ...patch, updatedAt: new Date().toISOString() } : x)) })
  },
  async accessLog(userId: string): Promise<AccessEntry[]> {
    // prévia: acessos de exemplo a partir do cadastro e do último acesso
    const sub = readDB().subs.find((x) => x.userId === userId)
    if (!sub) return []
    const start = Date.parse(sub.createdAt || new Date().toISOString())
    const end = Date.parse(sub.lastSeen || new Date().toISOString())
    const n = Math.max(1, Math.min(12, Math.round((end - start) / 86_400_000 / 2)))
    return Array.from({ length: n }, (_, i) => ({ at: new Date(end - ((end - start) * i) / n).toISOString(), ip: '177.12.34.56', ua: i % 2 ? 'iPhone · Safari' : 'Windows · Chrome' }))
  },
  async messages(clientId: string) {
    return readDB().messages.filter((x) => x.clientId === clientId)
  },
  async allMessages() {
    return readDB().messages
  },
  async send(clientId: string, body: string, fromOwner: boolean) {
    const db = readDB()
    writeDB({ ...db, messages: [...db.messages, { id: Math.random().toString(36).slice(2), clientId, fromOwner, body, createdAt: new Date().toISOString(), readAt: null }] })
  },
  async removeMessage(id: string) {
    const db = readDB()
    writeDB({ ...db, messages: db.messages.map((x) => (x.id === id ? { ...x, body: 'apagada', deletedAt: new Date().toISOString() } : x)) })
  },
  async markRead(clientId: string) {
    const db = readDB()
    const ownerSide = role() === 'dona'
    writeDB({ ...db, messages: db.messages.map((x) => (x.clientId === clientId && x.fromOwner !== ownerSide && !x.readAt ? { ...x, readAt: new Date().toISOString() } : x)) })
  },
  subscribe(onChange: () => void) {
    listeners.add(onChange)
    return () => void listeners.delete(onChange)
  },
  async affiliates(): Promise<Affiliate[]> {
    return readDB().affiliates ?? []
  },
  async saveAffiliate(a: Affiliate) {
    const db = readDB()
    const list = db.affiliates ?? []
    if (list.some((x) => x.code === a.code && x.id !== a.id) || db.subs.some((x) => x.refCode === a.code)) throw new Error('Esse código já está em uso. Escolha outro.')
    const saved = { ...a, id: a.id || Math.random().toString(36).slice(2), token: a.token || Math.random().toString(36).slice(2, 14), createdAt: a.createdAt || new Date().toISOString() }
    writeDB({ ...db, affiliates: [saved, ...list.filter((x) => x.id !== saved.id)] })
    return saved
  },
  async removeAffiliate(id: string) {
    const db = readDB()
    writeDB({ ...db, affiliates: (db.affiliates ?? []).filter((x) => x.id !== id) })
  },
  async affiliateDiscount(code: string) {
    return readDB().affiliates?.find((x) => x.code === code.toLowerCase() && x.active)?.discount ?? 0
  },
  async affiliatePanel(token: string) {
    const db = readDB()
    const a = db.affiliates?.find((x) => x.token === token)
    return a ? affiliateStats(a, db.subs, db.subAdmin ?? {}) : null
  },
  async myReferrals(): Promise<MyReferral[]> {
    const db = readDB()
    const me = db.subs.find((x) => x.userId === PREVIEW_CLIENT)
    return db.subs
      .filter((x) => me && x.referredBy === me.userId)
      .map((x) => ({ name: (x.name || 'alguém').split(' ')[0], status: x.status === 'ativa' ? 'assinou' : x.status === 'trial' ? 'testando' : 'não continuou', createdAt: x.createdAt, rewarded: !!x.refRewardedAt }))
  },
  async subscribers() {
    return readDB().subs
  },
  async updateSubscriber(userId: string, patch: Partial<Subscription>) {
    const db = readDB()
    writeDB({ ...db, subs: db.subs.map((x) => (x.userId === userId ? { ...x, ...patch } : x)) })
  },
  async hours() {
    return readDB().hours ?? DEFAULT_HOURS
  },
  async saveHours(h: OnlineHours) {
    writeDB({ ...readDB(), hours: h })
  },
  async site(): Promise<SiteContent> {
    return freshSite({ ...DEFAULT_SITE, ...(readDB().site ?? {}) })
  },
  async saveSite(site: SiteContent) {
    writeDB({ ...readDB(), site })
  },
  async terms() {
    return readDB().terms || DEFAULT_TERMS
  },
  async saveTerms(terms: string) {
    writeDB({ ...readDB(), terms })
  },
  async savePlanConfig(c: PlanConfig) {
    localStorage.setItem(PREVIEW_KEY, JSON.stringify(c))
  },
  async company(): Promise<Company> {
    return { ...EMPTY_COMPANY, ...(readDB().company ?? {}) }
  },
  async payConfig(): Promise<PayConfig> {
    return { ...EMPTY_PAY, ...(readDB().payment ?? {}) }
  },
  async savePayConfig(payment: PayConfig) {
    writeDB({ ...readDB(), payment })
  },
  async tabBrand(): Promise<TabBrand | null> {
    return readDB().tab ?? null
  },
  async mpCheckout(_plano: string, _ciclo: string, _forma: 'pix' | 'cartao'): Promise<string> {
    throw new Error('Na prévia o pagamento não abre. No site, abre a página segura do Asaas.')
  },
  async saveTabBrand(tab: TabBrand) {
    writeDB({ ...readDB(), tab })
  },
  async saveCompany(company: Company) {
    writeDB({ ...readDB(), company })
  },
}

/** Backend em uso: nuvem de verdade ou simulação da prévia. */
/* "Ver como cliente" (dona): nada é enviado e nada da conta dela aparece como se fosse do cliente. */
const asClientGuard = (b: typeof cloud): typeof cloud => ({
  ...b,
  // "ver como cliente": nada é contado
  async reportUsage(...a: Parameters<typeof cloud.reportUsage>) {
    if (!viewingAsClient()) return b.reportUsage(...a)
  },
  async choosePlan(...a: Parameters<typeof cloud.choosePlan>) {
    if (!viewingAsClient()) return b.choosePlan(...a)
  },
  async requestPlan(...a: Parameters<typeof cloud.requestPlan>) {
    if (!viewingAsClient()) return b.requestPlan(...a)
  },
  async closeAccount(...a: Parameters<typeof cloud.closeAccount>) {
    if (!viewingAsClient()) return b.closeAccount(...a)
  },
  async saveBilling(...a: Parameters<typeof cloud.saveBilling>) {
    if (!viewingAsClient()) return b.saveBilling(...a)
  },
  async send(...a: Parameters<typeof cloud.send>) {
    if (!viewingAsClient()) return b.send(...a)
  },
  async removeMessage(...a: Parameters<typeof cloud.removeMessage>) {
    if (!viewingAsClient()) return b.removeMessage(...a)
  },
  async suggest(...a: Parameters<typeof cloud.suggest>) {
    if (!viewingAsClient()) return b.suggest(...a)
  },
  async sendFeedback(...a: Parameters<typeof cloud.sendFeedback>) {
    if (!viewingAsClient()) return b.sendFeedback(...a)
  },
  // vendo como cliente: não manda e-mail de boas-vindas em nome de ninguém
  async notice(...a: Parameters<typeof cloud.notice>) {
    return viewingAsClient() ? { ok: true, enviados: 0 } : b.notice(...a)
  },
  async suggestions() {
    return viewingAsClient() ? [] : b.suggestions()
  },
  async feedbacks() {
    return viewingAsClient() ? [] : b.feedbacks()
  },
  async myBilling() {
    return viewingAsClient() ? null : b.myBilling()
  },
})
const cloudGuarded = CLOUD ? asClientGuard(cloud) : null
// no site de verdade, com o exemplo ligado pela dona, tudo do painel vem do exemplo em memória
export const platform: typeof cloud = CLOUD
  ? (new Proxy(cloudGuarded!, { get: (t, k) => (sampleMode && !REAL_ALWAYS.has(String(k)) ? (local as unknown as Record<PropertyKey, unknown>)[k] : (t as unknown as Record<PropertyKey, unknown>)[k]) }) as typeof cloud)
  : (local as unknown as typeof cloud)

/* ---------------- perfil da prévia ("ver como") ---------------- */

export type PreviewRole = 'visitante' | 'cliente' | 'dona'
const RKEY = 'previa-perfil'
const roleListeners = new Set<(r: PreviewRole) => void>()
let previewRole: PreviewRole = (() => {
  if (!ARTIFACT) return 'dona'
  // sem endereço de tela: a prévia abre na página de vendas
  let hash = ''
  try {
    hash = window.location.hash
  } catch {
    /* ok */
  }
  if (!hash || hash === '#/' || hash === '#/vendas') return 'visitante'
  try {
    const saved = localStorage.getItem(RKEY) as PreviewRole | null
    return saved === 'cliente' || saved === 'dona' ? saved : 'dona'
  } catch {
    return 'dona'
  }
})()
export const getPreviewRole = () => previewRole
export function setPreviewRole(r: PreviewRole) {
  previewRole = r
  try {
    if (r !== 'visitante') localStorage.setItem(RKEY, r)
  } catch {
    /* ok */
  }
  roleListeners.forEach((l) => l(r))
}
export const onPreviewRole = (l: (r: PreviewRole) => void) => {
  roleListeners.add(l)
  return () => void roleListeners.delete(l)
}

/* ---------------- indicação ---------------- */

const REF_KEY = 'plane-indicacao'
/** Guarda o código de quem indicou quando a pessoa chega pelo link (…?indica=código). Vale por 60 dias. */
export function captureRef() {
  try {
    const code = new URLSearchParams(location.search).get('indica') || new URLSearchParams(location.hash.split('?')[1] ?? '').get('indica')
    if (code && /^[a-z0-9-]{3,20}$/i.test(code)) localStorage.setItem(REF_KEY, JSON.stringify({ code: code.toLowerCase(), at: Date.now() }))
  } catch {
    /* sem armazenamento: segue sem indicação */
  }
}
export function readRef(): string {
  try {
    const v = JSON.parse(localStorage.getItem(REF_KEY) || 'null') as { code: string; at: number } | null
    return v && Date.now() - v.at < 60 * 86_400_000 ? v.code : ''
  } catch {
    return ''
  }
}
/** Link de indicação de quem assina. */
export const refLink = (code: string) => `${location.origin}${location.pathname}?indica=${code}#/vendas`

/* ---------------- cadastro ---------------- */

export async function signUp(input: { email: string; password: string; name: string; studio: string; plan: PlanId }) {
  if (!CLOUD) {
    previewSignup(input.name, input.studio, input.email, input.plan)
    return { needsConfirm: false }
  }
  const { data, error } = await supabase!.auth.signUp({
    email: input.email,
    password: input.password,
    options: { data: { name: input.name, studio: input.studio, plan: input.plan, ...(readRef() ? { ref: readRef() } : {}) }, emailRedirectTo: window.location.origin + window.location.pathname },
  })
  if (error) throw error
  return { needsConfirm: !data.session }
}
