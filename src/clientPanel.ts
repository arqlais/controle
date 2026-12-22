import { CLOUD, publishPublicBlob, publishPublicFile, readPublicFile, removePublicFile, supabase } from './cloud'
import { prettyLink } from './prettyLink'
import { readShortCode, shortCode } from './linkPack'
import { viewingAsClient } from './viewAs'
import { linkOf } from './components/Briefing'
import { payWhen, projectPaid, projectTotal, quoteTotal, statusInfo } from './utils'
import type { Has } from './proposalTemplates'
import { resolveTemplate } from './proposalTemplates'
import { usesExclusiveContract } from './components/ContractDoc'
import type { BriefingAnswers, BriefingQuestion, BriefingSection, Client, ClientPanel, ContractSignature, Data, PanelFile, PanelLook, PanelSection } from './types'
import type { SavedDoc } from './docTypes'
import { processesOf } from './processes'
import { ratingLink } from './rating'
import { reviewForPanel, stagesFor, type PanelReview, type ReviewStage } from './review'
import { allTemplates } from './briefingTemplates'

const SERVICO = /^(modelagem|modelo|3d|render|renders|renderiza[cç][aã]o|imagem|imagens|extra|extras|adicional|adicionais|planta|plantas|humanizada|humaniza[cç][aã]o|executivo|maquete|tour|360|v[ií]deo|anima[cç][aã]o|ajuste|ajustes|revis[aã]o|corte|cortes|vista|vistas|prancha|pranchas|layout|diurna|noturna|interna|internas|externa|externas|fachada|fachadas|ia|ai|por|para|em|no|na|de|da|do|dos|das|e|com|\+|&|x|\d+)$/i
/** "modelagem", "render 4 imagens", "imagens extras"… é serviço, não um projeto separado do combo. */
/* Arquivos finais só depois do pagamento. Os entregues antes desta regra continuam liberados como estavam;
   a profissional pode liberar um projeto (ou um projeto do combo) antes, com "liberar mesmo assim". */
const REGRA_FINAIS = '2026-12-23'
export function finaisLiberados(p: Data['projects'][number], item?: NonNullable<Data['projects'][number]['items']>[number]): boolean {
  if (projectTotal(p) - projectPaid(p) <= 0.5) return true
  if (item) return !!item.finaisLiberados || (!!item.deliveredDate && item.deliveredDate < REGRA_FINAIS)
  return !!p.finaisLiberados || (!!p.deliveredDate && p.deliveredDate < REGRA_FINAIS)
}

export const soServico = (t: string) => t.trim().toLowerCase().replace(/[(),·:-]/g, ' ').split(/\s+/).filter(Boolean).every((w) => SERVICO.test(w))

export type PanelDoc = SavedDoc & { stages?: string[]; tpl?: { name: string; sections: BriefingSection[]; questions: BriefingQuestion[] } }

/* Painel do cliente: uma página só dele, aberta pelo link que o profissional manda.
   Junta as demandas (etapas, prazos, pagamentos), contratos, briefings, propostas, documentos e arquivos.
   Fica num arquivo público da conta (nome impossível de adivinhar) e se atualiza sozinho. */

export interface PanelProject {
  id: string
  ia?: boolean // render com inteligência artificial (o cliente vê o aviso sobre detalhes e entorno)
  title: string
  status: string
  startDate?: string
  dueDate?: string
  deliveredDate?: string | null
  waitPay?: boolean // arquivos finais prontos, liberados quando o pagamento for confirmado
  closed?: string // quando fechou (ordem dos projetos)
  quote?: { number?: number | string; title: string; share?: string; total?: number; parte?: number } // orçamento aprovado deste projeto (parte: valor do projeto dentro do combo)
  phases: { name: string; start?: string; due?: string; done?: boolean; note?: string; items?: { text: string; done: boolean }[] }[]
  payments?: { description: string; amount: number; when: string; paid: boolean; paidDate?: string | null; due?: string }[]
  total?: number
  paid?: number
  discount?: number // desconto dado (o cliente vê quanto economizou)
  filesLink?: string
  visits?: { date: string; title: string; notes: string; next?: string }[]
  review?: PanelReview // imagens para aprovar
  stages?: ReviewStage[] // o que vai chegar para aprovar, conforme o serviço
  noMark?: boolean // prévias sem marca d'água
  finalLink?: string // arquivos finais (Drive)
  finalFile?: { name: string; url: string } // arquivo final anexado
  finalSent?: string // mandados pelo WhatsApp nesta data
  revisions?: { used: number; included: number } // rodadas de ajuste usadas (aparece com as imagens)
  parts?: { id: string; title: string; price?: number; dueDate?: string; deliveredDate?: string; finalLink?: string; waitPay?: boolean }[] // combo: cada projeto do pacote, com a própria entrega
  combo?: string // pasta de um projeto do combo: nome do combo
  extras?: { title: string; value: number }[] // adicionais (o painel mostra orçamento + adicionais = total)
}

export interface PanelPayload {
  v: 1
  studio: string
  owner: string
  accent: string
  colors?: { accent: string; soft: string; ink: string; bg: string; surface: string; text: string } // paleta do profissional
  top?: 'escuro' | 'suave' | 'claro' // estilo do topo
  logo?: string
  phone?: string
  email?: string
  instagram?: string
  website?: string
  pix?: string // chave Pix (só quando os pagamentos aparecem)
  pixName?: string // nome de quem recebe (vai no código Pix)
  pixCity?: string
  client: string // primeiro nome
  clientFull: string
  message?: string
  s: Record<string, unknown> // o que o desenho das folhas usa (contrato, documentos)
  rate?: string // uma avaliação por cliente: só quando tudo foi entregue e pago, e se ainda não avaliou
  projects: PanelProject[]
  contracts: { id: string; title: string; status: string; body: string; html?: string; letterhead?: import('./types').Letterhead; pdfPages?: string[]; signLink?: string; sign?: ContractSignature; ownerSign?: ContractSignature; exclusive: boolean }[]
  briefings: { id: string; title: string; answered: boolean; link?: string; answeredAt?: string; questions?: BriefingQuestion[]; sections?: BriefingSection[]; answers?: BriefingAnswers }[]
  quotes: { id: string; number: number; title: string; total: number; status: string; date: string; closedAt?: string; validityDays: number; share?: string; open?: boolean }[]
  docs: PanelDoc[]
  files: Omit<PanelFile, 'path'>[]
  links?: { label: string; url: string }[]
  look?: PanelLook
  cover?: string
  coverPos?: { x: number; y: number; zoom: number; fit?: boolean }
  capas?: Record<string, string>
  greeting?: string
  next?: { date: string; text: string }
  hide?: PanelSection[]
  updatedAt: string
}

const QUOTE_STATUS: Record<string, string> = { rascunho: 'em preparo', enviado: 'aguardando sua resposta', aprovado: 'aprovada', recusado: 'não fechada' }
const CONTRACT_STATUS: Record<string, string> = { rascunho: 'em preparo', enviado: 'para assinar', assinado: 'assinado' }

/** Uma contagem só de etapas, igual em início, demandas, ficha e painel: o cronograma, se houver; senão o checklist (com o que já se marca sozinho). */
export function etapasDe(p: Data['projects'][number]) {
  const pronto = !!entregaDe(p)
  const list = (p.phases?.length ? p.phases.map((x) => ({ name: x.name, done: !!x.done })) : autoTasks(p)).map((x) => (pronto ? { ...x, done: true } : x))
  const done = list.filter((x) => x.done).length
  return { list, done, total: list.length, agora: list.find((x) => !x.done)?.name, conta: list.length ? `${done}/${list.length}` : '' }
}

/** Data de entrega para o painel: a da demanda; senão, demanda marcada como entregue (ou com todos os
 *  projetos do pacote entregues) usa a última entrega conhecida. Só leitura: não muda a demanda. */
export function entregaDe(p: Data['projects'][number]): string {
  if (p.deliveredDate) return p.deliveredDate
  const itens = (p.items ?? []).filter((i) => !i.removed && i.title.trim())
  const datas = itens.map((i) => i.deliveredDate ?? '').filter(Boolean).sort()
  const todos = itens.length > 1 && datas.length === itens.length
  if (p.status !== 'entregue' && !todos) return ''
  return datas.pop() || p.finalSentAt || p.dueDate || p.startDate?.slice(0, 10) || p.createdAt.slice(0, 10)
}

/** Etapas da demanda com o que já dá para marcar sozinho (sinal pago, cenas aprovadas, entrega…). */
export function autoTasks(p: Data['projects'][number]) {
  const rv = (p.review ?? []).filter((x) => x.versions.length)
  const ok = (x: { status: string }) => x.status === 'aprovada' || x.status === 'descartada'
  const of = (st: string) => rv.filter((x) => (x.stage ?? 'renders') === st)
  const cenas = of('cenas'), model = of('modelagem'), finais = rv.filter((x) => (x.stage ?? 'renders') !== 'cenas')
  const paid = p.payments.filter((x) => x.paidDate).length
  const allPaid = p.payments.length > 0 && paid === p.payments.length
  const rules: [RegExp, boolean][] = [
    [/sinal/i, paid > 0],
    [/cenas/i, cenas.length > 0 && cenas.every(ok)],
    [/modelo para aprovar|prévia do modelo/i, model.length > 0 && model.every(ok)],
    [/^renders$/i, of('renders').length > 0],
    [/prévia final|final aprovad/i, finais.length > 0 && finais.every(ok)],
    [/pagamento e entrega|entrega pelo drive/i, !!p.deliveredDate || (allPaid && !!p.finalLink?.trim())],
  ]
  const list = p.tasks.map((t) => ({ name: t.text, done: t.done || rules.some(([re, v]) => v && re.test(t.text)) }))
  // o que vem antes de uma etapa pronta também já passou
  const last = list.map((x) => x.done).lastIndexOf(true)
  return list.map((x, i) => (i < last ? { ...x, done: true } : x))
}

export function panelPayload(d: Data, client: Client, panel: ClientPanel, has: Has, userId?: string): PanelPayload {
  const st = d.settings
  const hidden = new Set(panel.hideProjects ?? [])
  const projects = d.projects
    .filter((p) => p.clientId === client.id && !hidden.has(p.id))
    .map((p) => ({ p, q: d.quotes.find((q) => q.projectId === p.id && q.status !== 'rascunho' && q.status !== 'recusado') }))
    // por ordem de fechamento: o mais recente primeiro
    .sort((a, b) => (b.q?.closedAt || b.p.startDate || b.p.createdAt).localeCompare(a.q?.closedAt || a.p.startDate || a.p.createdAt))
    .map<PanelProject>(({ p, q }) => {
      const entregue = entregaDe(p) || undefined
      return {
      ...(q ? { quote: { number: q.number, title: q.title, total: q.closedValue || quoteTotal(q, st.urgencyFee), ...(q.shareToken ? { share: q.shareToken } : {}) }, closed: (q.closedAt || p.startDate || '').slice(0, 10) || undefined } : p.startDate ? { closed: p.startDate.slice(0, 10) } : {}),
      id: p.id,
      title: p.title,
      status: statusInfo(p.status).label,
      startDate: p.startDate || undefined,
      dueDate: p.dueDate || undefined,
      deliveredDate: entregue,
      // cronograma; sem cronograma, as etapas de trabalho da demanda (entregue: todas prontas)
      phases: (p.phases?.length ? p.phases.map((x) => ({ name: x.name, start: x.start, due: x.due, done: x.done, note: x.note || undefined, ...(x.checklist?.length ? { items: x.checklist.map((t) => ({ text: t.text, done: t.done || !!x.done })) } : {}) })) : autoTasks(p)).map((x) => (entregue ? { ...x, done: true } : x)),
      ...(panel.showPayments
        ? {
            payments: p.payments.filter((x) => x.amount > 0 || !x.paidDate).map((x) => ({ description: x.description, amount: x.amount, when: payWhen(x) === 'conclusao' ? 'na conclusão' : 'no fechamento', paid: !!x.paidDate, paidDate: x.paidDate, due: x.dueDate || undefined })),
            total: projectTotal(p),
            paid: projectPaid(p),
            ...(p.extras?.length ? { extras: p.extras.map((x) => ({ title: x.quantity && !/^\s*[+×x]?\s*\d/i.test(x.title) ? `${x.quantity} × ${x.title}` : x.title, value: x.value })) } : {}),
            ...(p.discount > 0 ? { discount: p.discount } : {}),
          }
        : {}),
      ...(p.filesLink ? { filesLink: p.filesLink } : {}),
      ...(() => {
        if (entregue) return {}
        const sv = [st.services?.find((x) => x.id === p.service)?.name, p.title, ...(p.items ?? []).filter((x) => !x.removed).map((x) => x.title)].join(' ')
        const stages = stagesFor(sv)
        return stages.length ? { stages } : {}
      })(),
      ...(() => {
        const sv = [st.services?.find((x) => x.id === p.service)?.name, p.title, ...(p.items ?? []).filter((x) => !x.removed).map((x) => x.title)].join(' ')
        return /\bIA\b|intelig[eê]ncia artificial/i.test(sv) ? { ia: true } : {}
      })(),
      ...(reviewForPanel(p) ? { review: reviewForPanel(p), revisions: { used: p.revisionsUsed ?? 0, included: p.revisionsIncluded ?? 0 }, ...(p.reviewMark === false ? { noMark: true } : {}) } : {}),
      // arquivos finais só depois do pagamento confirmado; entregue e pago, o painel pede a avaliação
      ...(() => {
        const pago = finaisLiberados(p)
        const link = p.finalLink?.trim()
        const out: Partial<PanelProject> = {}
        if (link && pago) out.finalLink = link
        if (p.finalFile && pago) out.finalFile = { name: p.finalFile.name, url: p.finalFile.url }
        if (p.finalSentAt) out.finalSent = p.finalSentAt
        if ((link || p.finalFile) && !pago) out.waitPay = true
        return out
      })(),
      ...(() => {
        const parts = (p.items ?? []).filter((i) => !i.removed && i.title.trim())
        if (parts.length < 2) return {}
        // modelagem + render da mesma demanda são serviços, não projetos: só vira combo quando cada item tem nome próprio
        // serviços e adicionais do pacote ("imagens extras") não contam como projeto do combo
        const nomeados = parts.filter((i) => !soServico(i.title))
        // combo só com projetos de nomes diferentes (itens repetidos, como "10 imagens" duas vezes, são o mesmo projeto)
        if (new Set(nomeados.map((i) => i.title.trim().toLowerCase())).size < 2) return {}
        return {
          parts: nomeados.map((i) => {
            const link = i.deliveredDate ? i.finalLink?.trim() : ''
            const livre = finaisLiberados(p, i)
            // demanda entregue: projeto do pacote sem data conta como entregue junto
            const em = i.deliveredDate || entregue
            return { id: i.id, title: i.title, price: i.price, ...(i.dueDate ? { dueDate: i.dueDate } : {}), ...(em ? { deliveredDate: em } : {}), ...(link && livre ? { finalLink: link } : {}), ...(link && !livre ? { waitPay: true } : {}) }
          }),
        }
      })(),
      ...(panel.showVisits ? { visits: (p.visits ?? []).map((v) => ({ date: v.date, title: v.title, notes: v.notes, next: v.next })).sort((a, b) => b.date.localeCompare(a.date)) } : {}),
      }
    })
  // avaliação: uma por cliente, só quando todos os projetos foram entregues e pagos, e se nunca avaliou
  const meus = d.projects.filter((p) => p.clientId === client.id && p.status !== 'cancelado')
  const nome = client.name.trim().toLowerCase()
  const jaAvaliou = meus.some((p) => p.avaliacao?.stars || p.avaliacao?.at || p.avaliacao?.dispensada) || (d.avaliacoes ?? []).some((a) => (a.name ?? '').trim().toLowerCase() === nome)
  const tudoPronto = meus.length > 0 && meus.every((p) => (p.deliveredDate || p.finalLink?.trim()) && projectTotal(p) - projectPaid(p) <= 0.5)
  const ultimo = [...meus].sort((a, b) => (b.deliveredDate || '').localeCompare(a.deliveredDate || ''))[0]
  const rate = userId && tudoPronto && !jaAvaliou && ultimo ? ratingLink(userId, ultimo, client.name, st, meus) : undefined
  const shareC = new Set(panel.contracts ?? [])
  const contracts = (d.contracts ?? [])
    .filter((c) => c.clientId === client.id && shareC.has(c.id))
    .map((c) => ({ id: c.id, title: c.title, status: CONTRACT_STATUS[c.status] ?? c.status, body: c.body, ...(c.html ? { html: c.html } : {}), ...(c.letterhead ? { letterhead: c.letterhead } : {}), ...(c.pdfPages?.length ? { pdfPages: c.pdfPages } : {}), signLink: c.sign ? undefined : c.signLink, sign: c.sign, ownerSign: c.ownerSign, exclusive: usesExclusiveContract(has, c.body) }))
  const briefings = panel.showBriefings
    ? (d.briefings ?? [])
        .filter((b) => b.clientId === client.id)
        .map((b) => {
          const answered = b.status === 'respondido'
          // fotos anexadas ficam guardadas só para o profissional
          const answers = answered ? Object.fromEntries(Object.entries(b.answers ?? {}).filter(([k]) => b.questions.find((q) => q.id === k)?.kind !== 'photos')) : undefined
          return { id: b.id, title: b.title, answered, link: answered ? undefined : linkOf(b), answeredAt: b.answeredAt, ...(answered ? { questions: b.questions.map((q) => ({ ...q, images: undefined, optionImages: undefined })), sections: b.sections, answers } : {}) }
        })
    : []
  const quotes = panel.showQuotes
    ? d.quotes
        .filter((q) => q.clientId === client.id && q.status !== 'rascunho')
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((q) => ({ id: q.id, number: q.number, title: q.title, total: q.closedValue || quoteTotal(q, st.urgencyFee), status: q.clientApproval && q.status === 'enviado' ? 'aprovada por você' : QUOTE_STATUS[q.status] ?? q.status, date: (q.sentAt || q.createdAt).slice(0, 10), closedAt: q.closedAt, validityDays: q.validityDays, ...(q.shareToken ? { share: q.shareToken, open: q.status === 'enviado' && !q.clientApproval } : {}) }))
    : []
  const shareD = new Set(panel.docs ?? [])
  const docs = (d.docs ?? [])
    .filter((x) => x.clientId === client.id && shareD.has(x.id))
    .map<PanelDoc>((x) => {
      if (x.kind === 'apresentacao') {
        const project = d.projects.find((p) => p.id === x.deck?.projectId)
        const stages = project?.phases?.length ? project.phases.map((y) => y.name) : processesOf(st)[0]?.steps.map((y) => y.name) ?? []
        const stage = x.deck?.stage ?? (project?.phases?.length ? Math.max(0, project.phases.findIndex((y) => !y.done)) : 2)
        return { ...x, deck: { ...x.deck, stage }, stages }
      }
      if (x.kind === 'briefing') {
        const t = allTemplates(st.briefingTemplates, st.hiddenBriefings)
        const tpl = t.find((y) => y.id === x.briefingTpl) ?? t[0]
        return tpl ? { ...x, tpl: { name: tpl.name, sections: tpl.sections, questions: tpl.questions } } : x
      }
      return x
    })
  const tpl = resolveTemplate(st.proposal, has)
  return {
    v: 1,
    studio: st.brandName || st.ownerName || '',
    owner: st.ownerName || '',
    accent: st.accent,
    colors: { accent: st.accent, soft: st.accentSoft, ink: st.accentInk, bg: st.background, surface: st.surface, text: st.text },
    ...(panel.top && panel.top !== 'escuro' ? { top: panel.top } : {}),
    logo: st.logo && st.logo.length < 250_000 ? st.logo : undefined,
    phone: st.phone || undefined,
    email: st.email || undefined,
    instagram: st.instagram || undefined,
    website: st.website || undefined,
    pix: panel.showPayments && st.pixKey ? st.pixKey : undefined,
    ...(panel.showPayments && st.pixKey ? { pixName: st.legalName || st.ownerName || st.brandName || '', pixCity: st.city || '' } : {}),
    client: client.name.split(' ')[0] ?? '',
    clientFull: client.name,
    message: panel.message?.trim() || undefined,
    // o modelo da folha fica decidido aqui (com o plano de quem publica)
    s: { proposal: { ...st.proposal, template: tpl.id }, legalName: st.legalName, ownerName: st.ownerName, brandName: st.brandName, email: st.email, phone: st.phone, instagram: st.instagram, website: st.website, logo: st.logo, signature: st.signature, customFont: st.customFont },
    projects,
    ...(rate ? { rate } : {}),
    contracts,
    briefings,
    quotes,
    docs,
    files: (panel.files ?? []).map(({ path: _p, ...f }) => f),
    links: (panel.links ?? []).filter((l) => l.url.trim()).map((l) => ({ label: l.label.trim() || 'link do projeto', url: l.url.trim() })),
    look: panel.look ?? 'suave',
    ...(panel.cover ? { cover: panel.cover, ...(panel.coverPos ? { coverPos: panel.coverPos } : {}) } : {}),
    ...(panel.capas && Object.keys(panel.capas).length ? { capas: panel.capas } : {}),
    ...(panel.greeting?.trim() ? { greeting: panel.greeting.trim() } : {}),
    ...(panel.next?.date || panel.next?.text?.trim() ? { next: { date: panel.next.date, text: panel.next.text.trim() } } : {}),
    ...(panel.hide?.length ? { hide: panel.hide } : {}),
    updatedAt: new Date().toISOString(),
  }
}

const useCloud = () => CLOUD && !viewingAsClient()
const fileName = (token: string) => `painel-${token}.json`
const LOCAL = 'paineis-publicos'
const readLocal = (): Record<string, PanelPayload> => {
  try {
    return JSON.parse(localStorage.getItem(LOCAL) || '{}')
  } catch {
    return {}
  }
}

/** Link do painel: curto (conta + painel) na nuvem; sem nuvem, só abre neste navegador (prévia). */
export const panelLink = (userId: string, token: string, short?: string) => {
  if (short && useCloud()) return prettyLink('c', short)
  const code = useCloud() ? shortCode(userId, token) : ''
  return prettyLink('cliente', code || token)
}

export async function publishPanel(userId: string, token: string, payload: PanelPayload): Promise<boolean> {
  if (!useCloud()) {
    const all = readLocal()
    all[token] = payload
    try {
      localStorage.setItem(LOCAL, JSON.stringify(all))
    } catch {
      /* sem espaço */
    }
    return false
  }
  // pasta privada: o painel só sai pela função (dona logada, aparelho confirmado ou código no e-mail)
  if (await painelPrivado()) {
    const { error } = await supabase!.storage.from(PRIVADO).upload(`${userId}/${fileName(token)}`, new Blob([JSON.stringify(payload)], { type: 'application/json' }), { upsert: true, contentType: 'application/json', cacheControl: '0' })
    if (!error) {
      await removePublicFile(userId, fileName(token)).catch(() => undefined) // a cópia pública antiga sai
      return true
    }
  }
  await publishPublicFile(userId, fileName(token), payload)
  return true
}

const PRIVADO = 'paineis'
let saude: Promise<boolean> | null = null
/** A função que entrega o painel já está no ar? (até estar, tudo segue como antes, sem derrubar nenhum link) */
export function painelPrivado(): Promise<boolean> {
  if (!CLOUD || !supabase) return Promise.resolve(false)
  saude ??= supabase.functions
    .invoke('avisos', { body: { tipo: 'painel', saude: true } })
    .then(({ data }) => (data as { painel?: number } | null)?.painel === 2)
    .catch(() => false)
    .then((ok) => {
      if (!ok) saude = null // tenta de novo na próxima
      return ok
    })
  return saude
}

export type PainelMeta = Pick<PanelPayload, 'studio' | 'owner' | 'client' | 'accent' | 'colors' | 'logo' | 'look' | 'top'>
export type PainelResposta = { ok?: boolean; data?: PanelPayload; mail?: string; aparelho?: string; precisa?: boolean; meta?: PainelMeta; enviado?: boolean; desafio?: string; erro?: string; fora?: boolean; dona?: boolean; teste?: boolean | string }
/** Link de teste do painel (24 h, só para ver): ?teste=… no endereço. */
export const testeDoLink = () => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('teste') ?? ''
/** A dona logada gera um link de teste do painel, que vale 24 horas. */
export async function gerarTestePainel(userId: string, id: string): Promise<string> {
  const { data } = await supabase!.functions.invoke('avisos', { body: { tipo: 'painel', u: userId, id, gerarTeste: true } })
  const t = (data as PainelResposta | null)?.teste
  return typeof t === 'string' ? t : ''
}
const apKey = (id: string) => `pn-aparelho:${id}`
/** Pede o painel ao servidor (com o aparelho já confirmado, o e-mail ou o código). */
export async function pedirPainel(userId: string, id: string, extra: { mail?: string; codigo?: string; desafio?: string } = {}): Promise<PainelResposta | null> {
  let aparelho = testeDoLink()
  try {
    aparelho = aparelho || localStorage.getItem(apKey(id)) || ''
  } catch {
    /* sem localStorage */
  }
  try {
    const { data, error } = await supabase!.functions.invoke('avisos', { body: { tipo: 'painel', u: userId, id, aparelho, ...extra } })
    const r = (data ?? null) as PainelResposta | null
    if (error && !r) return null
    if (r?.aparelho) {
      try {
        localStorage.setItem(apKey(id), r.aparelho)
      } catch {
        /* segue */
      }
    }
    return r
  } catch {
    return null
  }
}

// miniaturas das entregas (fotos das pastas do Drive), pedidas depois que o painel abriu
export type GrupoDrive = { id: string; nome: string; fotos: string[] }
export type Miniaturas = { mini: Record<string, string[]>; grupos: Record<string, GrupoDrive[]> }
export async function pedirMiniaturas(userId: string, id: string): Promise<Miniaturas> {
  let aparelho = testeDoLink()
  try {
    aparelho = aparelho || localStorage.getItem(apKey(id)) || ''
  } catch {
    /* sem localStorage */
  }
  try {
    const { data } = await supabase!.functions.invoke('avisos', { body: { tipo: 'painel', u: userId, id, aparelho, miniaturas: true } })
    const m = data as Partial<Miniaturas> | null
    return { mini: m?.mini ?? {}, grupos: m?.grupos ?? {} }
  } catch {
    return { mini: {}, grupos: {} }
  }
}

export async function unpublishPanel(userId: string, token: string) {
  if (!useCloud()) {
    const all = readLocal()
    delete all[token]
    localStorage.setItem(LOCAL, JSON.stringify(all))
    return
  }
  await removePublicFile(userId, fileName(token)).catch(() => undefined)
  await supabase!.storage.from(PRIVADO).remove([`${userId}/${fileName(token)}`]).catch(() => undefined)
}

export async function loadPanel(raw: string): Promise<{ data?: PanelPayload; userId?: string; gate?: PainelMeta; mail?: string } | null> {
  const code = raw.includes('.') ? readShortCode(raw) : null
  if (code && CLOUD) {
    const r = await pedirPainel(code.userId, code.id)
    if (r?.ok && r.data) return { data: r.data, userId: code.userId, mail: r.mail }
    if (r?.precisa && r.meta) return { gate: r.meta, userId: code.userId }
    if (r?.fora) return null
    // função ainda não publicada: lê como antes
    const file = await readPublicFile<PanelPayload>(code.userId, fileName(code.id))
    return file ? { data: file, userId: code.userId } : null
  }
  const local = readLocal()[raw]
  return local ? { data: local } : null
}

/** Envia um arquivo para o painel. Sem nuvem (prévia), só arquivos pequenos, guardados no próprio painel. */
export async function uploadPanelFile(userId: string, file: File): Promise<PanelFile> {
  const id = crypto.randomUUID()
  const at = new Date().toISOString()
  if (!useCloud()) {
    if (file.size > 1_500_000) throw new Error('grande')
    const url = await new Promise<string>((ok, bad) => {
      const r = new FileReader()
      r.onload = () => ok(String(r.result))
      r.onerror = () => bad(r.error)
      r.readAsDataURL(file)
    })
    return { id, name: file.name, url, size: file.size, type: file.type, at }
  }
  const safe = file.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\w.-]+/g, '-').slice(-80)
  const path = `arquivos/${id}-${safe}`
  const url = await publishPublicBlob(userId, path, file)
  return { id, name: file.name, url, path, size: file.size, type: file.type, at }
}

export async function removePanelFile(userId: string, f: PanelFile) {
  if (f.path && useCloud()) await supabase!.storage.from('agenda').remove([`${userId}/${f.path}`]).catch(() => undefined)
}

/** Documento ou contrato novo de um cliente com painel: já entra no painel (o profissional desmarca se não quiser mostrar). */
export function withPanelShare(client: Client | undefined, key: 'docs' | 'contracts', id: string): Client | null {
  const p = client?.panel
  if (!client || !p?.enabled || (p[key] ?? []).includes(id)) return null
  return { ...client, panel: { ...p, [key]: [...(p[key] ?? []), id] } }
}

/** Link do painel para a dona abrir numa aba nova e ver exatamente como o cliente vê (não manda nada, não conta como aberto). */
export const lookLink = (userId: string, token: string, gate = true) => `${location.origin}${location.pathname}#/cliente/${(useCloud() && shortCode(userId, token)) || token}${gate ? '?olhar=1' : ''}`
