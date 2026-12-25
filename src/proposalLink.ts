import { CLOUD, publishPublicFile, readPublicFile, removePublicFile } from './cloud'
import { prettyLink } from './prettyLink'
import { readShortCode, shortCode } from './linkPack'
import { viewingAsClient } from './viewAs'
import { BOTH, allLabel, comboTotal, isCombo, optionTotal, packageMonths, quoteFiles, quoteNumber, quoteServices, quoteSubtotal, quoteTotal, shownOptions } from './utils'
import type { Client, Quote, QuoteApproval, QuoteItem, ServiceDef, Settings } from './types'
import type { Has } from './proposalTemplates'
import { publicLook } from './proposalTemplates'
import { isSlides } from './components/Docs'
import type { Closing, SignalRule } from './serviceTerms'

/* Link da proposta: a cliente abre (sem conta), vê a proposta, escolhe a opção e aprova.
   Fica num arquivo público da conta (nome impossível de adivinhar), atualizado quando o orçamento muda.
   A aprovação volta pela função "avisos" (como os recados do painel) e aparece na central de avisos. */

export interface ProposalChoice {
  id: string
  label: string // "opção 1 · interiores completo"
  total: number
}

export interface ProposalPayload {
  v: 1
  token: string
  studio: string
  owner: string
  accent: string
  logo?: string
  phone?: string
  client: string // primeiro nome
  clientFull: string
  number: string
  title: string
  total: number
  validUntil?: string
  s: Partial<Settings> // o que o desenho da proposta usa
  quote: Quote
  slides: boolean
  choices: ProposalChoice[] // vazio = valor único
  open: boolean // ainda dá para aprovar (enviada, sem resposta)
  approval?: QuoteApproval
  closing?: Closing // vazio = termos + Pix do sinal
  signal?: SignalRule // quanto é o sinal (para o Pix)
  pix?: { key: string; name: string; city: string } // sem chave cadastrada: sem Pix na página
  signalPaid?: boolean // o sinal foi confirmado (orçamento fechado)
  updatedAt: string
}

const addDays = (iso: string, n: number) => {
  const d = new Date(iso.slice(0, 10) + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Cliente final com etapas: o sinal é a parte da 1ª etapa. */
const firstStepPct = (q: Quote) => (q.audience === 'final' ? (q.steps ?? []).find((x) => x.name.trim() && x.percent > 0)?.percent ?? 0 : 0)

/** Opções que a cliente pode escolher (com "as duas juntas" quando há desconto do combo). */
export function proposalChoices(q: Quote): ProposalChoice[] {
  if (q.mode !== 'opcoes') return []
  const opts = shownOptions(q)
  const word = q.combo ? 'proposta' : 'opção'
  const list = opts.map((o, i) => ({ id: o.id, label: `${word} ${i + 1}${o.name ? ` · ${o.name}` : ''}`, total: optionTotal(o) }))
  if (isCombo(q)) list.push({ id: BOTH, label: `${allLabel(q)} juntas`, total: comboTotal(q) })
  return list
}

/** Valor que a cliente vê no link para a opção (vazio = valor único). */
export const approvedTotal = (st: Settings, q: Quote, option = '') => proposalChoices(q).find((c) => c.id === option)?.total ?? quoteTotal(q, st.urgencyFee)
/** Aprovou por um valor e o orçamento mudou depois: devolve o de agora (senão, nada). */
export const totalMudou = (st: Settings, q: Quote) => {
  const a = q.clientApproval
  if (typeof a?.total !== 'number') return undefined
  const agora = approvedTotal(st, q, a.option)
  return Math.abs(agora - a.total) >= 0.01 ? agora : undefined
}

/** Da tabela de preços, a página pública só leva os serviços desta proposta e só o que a folha desenha:
    nada de valor por m², mínimo, horas, pacotes ou preço de outros serviços. */
const servicosDaFolha = (q: Quote, services: ServiceDef[]): ServiceDef[] =>
  quoteServices(q, services).map((x) => ({ id: x.id, name: x.name, unit: x.unit, pricing: x.pricing, price: 0, tiers: [], min: 0, hours: 0, ...(x.checklist?.some((c) => c.trim()) ? { checklist: ['lista'] } : {}) }))

/** Orçamento sem as contas internas: taxa de arquivo aberto, urgência embutida, desconto de estudante, visitas ao link. */
function paraCliente(q: Quote, st: Settings): Quote {
  const files = quoteFiles(q, st.services)
  const { openFile: _o, studentOn: _s, views: _v, viewedAt: _va, lastViewedAt: _l, closedValue: _cv, urgencyHidden, ...x } = q
  const limpo = (it: QuoteItem): QuoteItem => {
    const { openFee: _f, ai: _a, ...r } = it
    return r
  }
  let items = x.items.map(limpo)
  let urgency = x.urgency
  if (urgency && urgencyHidden && x.mode !== 'opcoes') {
    // urgência embutida: os valores já saem com ela somada, e o total fica igual ao da proposta em PDF
    const total = Math.round(quoteSubtotal(q) * (1 + st.urgencyFee / 100) * 100) / 100
    items = items.map((it) => ({ ...it, price: Math.round(it.price * (1 + st.urgencyFee / 100) * 100) / 100 }))
    const dif = Math.round((total - items.reduce((n, it) => n + it.price, 0)) * 100) / 100
    const maior = items.reduce((m, it, i) => (it.price > items[m].price ? i : m), 0)
    if (dif && items[maior]) items[maior] = { ...items[maior], price: Math.round((items[maior].price + dif) * 100) / 100 }
    urgency = false
  }
  return { ...x, items, urgency, options: x.options.map((o) => ({ ...o, items: o.items.map(limpo) })), files, filesAuto: false }
}

export function proposalPayload(st: Settings, client: Client | undefined, q: Quote, has: Has): ProposalPayload {
  const slides = isSlides(q)
  // dados internos não vão para a página pública
  const { table: _t, closedNote: _c, projectId: _p, clientApproval: _a, signalClaimedAt: _s, pdfAt: _d, processId: _i, ...rest } = q
  const quote = paraCliente({ ...rest, projectId: '' } as Quote, st)
  return {
    v: 1,
    token: q.shareToken ?? '',
    studio: st.brandName || st.ownerName || '',
    owner: st.ownerName || '',
    accent: st.accent,
    logo: st.logo && st.logo.length < 250_000 ? st.logo : undefined,
    phone: st.phone || undefined,
    client: client?.name.split(' ')[0] ?? '',
    clientFull: client?.name ?? '',
    number: quoteNumber(q),
    title: q.title,
    total: quoteTotal(q, st.urgencyFee),
    validUntil: q.validityDays && q.sentAt ? addDays(q.sentAt, q.validityDays) : undefined,
    s: {
      ...publicLook(st, has),
      legalName: st.legalName,
      ownerName: st.ownerName,
      brandName: st.brandName,
      email: st.email,
      phone: st.phone,
      instagram: st.instagram,
      website: st.website,
      logo: st.logo,
      signature: st.signature,
      services: servicosDaFolha(quote, st.services),
      urgencyFee: quote.urgency ? st.urgencyFee : 0,
      ...(slides ? { about: st.about, portfolio: st.portfolio, portfolioPos: st.portfolioPos } : {}),
    },
    quote,
    slides,
    choices: proposalChoices(q),
    open: q.status === 'enviado' && !q.clientApproval,
    approval: q.clientApproval ? { ...q.clientApproval, email: undefined } : undefined,
    closing: q.closing ?? 'termos',
    signal: packageMonths(q) ? { months: packageMonths(q) } : { pct: firstStepPct(q) || 50 },
    ...((q.closing ?? 'termos') === 'termos' && st.pixKey?.trim() ? { pix: { key: st.pixKey.trim(), name: st.legalName || st.ownerName || st.brandName || '', city: st.city || '' } } : {}),
    signalPaid: q.status === 'aprovado' && !!q.projectId,
    updatedAt: new Date().toISOString(),
  }
}

const useCloud = () => CLOUD && !viewingAsClient()
const fileName = (token: string) => `proposta-${token}.json`
const LOCAL = 'propostas-publicas'
const readLocal = (): Record<string, ProposalPayload> => {
  try {
    return JSON.parse(localStorage.getItem(LOCAL) || '{}')
  } catch {
    return {}
  }
}

/** Link curto (conta + proposta) na nuvem; sem nuvem, só abre neste navegador (prévia). */
export const proposalLink = (userId: string, token: string) => {
  const code = useCloud() ? shortCode(userId, token) : ''
  return prettyLink('proposta', code || token)
}

export async function publishProposal(userId: string, payload: ProposalPayload): Promise<boolean> {
  if (!useCloud()) {
    const all = readLocal()
    all[payload.token] = payload
    try {
      localStorage.setItem(LOCAL, JSON.stringify(all))
    } catch {
      /* sem espaço */
    }
    return false
  }
  await publishPublicFile(userId, fileName(payload.token), payload)
  return true
}

/** Tira o link do ar: quem tiver o endereço passa a ver "proposta indisponível". */
export async function unpublishProposal(userId: string, token: string) {
  if (!useCloud()) {
    const all = readLocal()
    delete all[token]
    try {
      localStorage.setItem(LOCAL, JSON.stringify(all))
    } catch {
      /* ok */
    }
    return
  }
  await removePublicFile(userId, fileName(token))
}

export async function loadProposal(raw: string): Promise<{ data: ProposalPayload; userId?: string } | null> {
  const code = raw.includes('.') ? readShortCode(raw) : null
  if (code && CLOUD) {
    const file = await readPublicFile<ProposalPayload>(code.userId, fileName(code.id))
    return file ? { data: file, userId: code.userId } : null
  }
  const local = readLocal()[raw]
  return local ? { data: local } : null
}
