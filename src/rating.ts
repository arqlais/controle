import { isUuid, uuidToB64, b64ToUuid } from './linkPack'
import { prettyLink } from './prettyLink'
import type { Project, ProjectRating, Review, Settings } from './types'

/* Avaliação do cliente depois da entrega: a profissional manda um link (#/avalie/…), o cliente dá as
   estrelas e escreve. A resposta volta pela função "avisos" (como as outras páginas públicas) e entra
   sozinha na demanda. As aprovadas (`site`) aparecem no portfólio pela função avaliacoes_portfolio(). */

export interface RatingLinkData {
  u: string // conta da profissional
  p: string // demanda
  s: string // serviço (o que foi feito)
  n: string // primeiro nome do cliente
  e: string // nome do estúdio
}

const enc = (o: unknown) => btoa(unescape(encodeURIComponent(JSON.stringify(o)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
const dec = <T,>(s: string): T | null => {
  try {
    return JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))) as T
  } catch {
    return null
  }
}

/* Serviço que aparece na avaliação: junta tudo o que foi feito para o cliente (serviço, itens do pacote,
   extras e, no personalizado, as linhas curtas da descrição), de todas as demandas dele.
   Comprido demais: encurta cada serviço (tira detalhes entre parênteses, depois de ":" ou " - "), sem deixar nenhum de fora.
   Dá para escrever à mão na demanda (avaliacao.service): aí vale o que foi escrito. */
const MAX = 60
/* o que é cobrança e não serviço ("30% adicional", taxa de urgência, deslocamento…) não vai para a avaliação */
const cobranca = /\d+\s*%|adicional|acr[ée]scimo|taxa|urg[êe]ncia|desconto|deslocamento|sinal|frete|imposto|nota fiscal|juros|parcela|multa/i
const limpa = (l: string) => l.replace(/^[\s·•\-–—*✓✔>]+/, '').replace(/[.;:,]+$/, '').trim()
const junta = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`)
// "Render" depois do primeiro vira "render"; siglas (3D, BIM) ficam como estão
const minuscula = (x: string) => (/^[A-ZÀ-Ú][a-zà-ú]/.test(x) ? x[0].toLowerCase() + x.slice(1) : x)
const enxuga = (x: string) => limpa(x.replace(/\s*\([^)]*\)/g, '').split(/\s+[-–—]\s+|:/)[0])
const palavras = (x: string, n: number) => x.split(/\s+/).slice(0, n).join(' ').replace(/\s+(de|do|da|dos|das|em|no|na|e|com|por|para|pra)$/i, '')

export function joinServices(partes: string[]): string {
  const unicos = (xs: string[]) => {
    const vistos: string[] = []
    for (const bruto of xs) {
      const x = limpa(bruto)
      const k = x.toLowerCase()
      if (!x || vistos.some((v) => v.toLowerCase().includes(k))) continue
      // um nome mais completo substitui o mais curto que ele contém
      const i = vistos.findIndex((v) => k.includes(v.toLowerCase()))
      if (i >= 0) vistos[i] = x
      else vistos.push(x)
    }
    return vistos
  }
  const frase = (xs: string[]) => junta(xs.map((x, i) => (i ? minuscula(x) : x)))
  let vistos = unicos(partes)
  if (!vistos.length) return ''
  for (const passo of [(x: string) => x, enxuga, (x: string) => palavras(enxuga(x), 3), (x: string) => palavras(enxuga(x), 2)]) {
    vistos = unicos(vistos.map(passo))
    const t = frase(vistos)
    if (t.length <= MAX) return t
  }
  // ainda comprido: os primeiros serviços inteiros + "e outros" (nunca corta no meio de uma palavra)
  for (let k = vistos.length - 1; k >= 1; k--) {
    const t = `${vistos.slice(0, k).map((x, i) => (i ? minuscula(x) : x)).join(', ')} e outros`
    if (t.length <= MAX + 10) return t
  }
  return inteiro(vistos[0])
}
/** Corta só entre palavras. */
const inteiro = (x: string) => (x.length <= MAX ? x : x.slice(0, MAX + 1).replace(/\s+\S*$/, '').replace(/[,;:\s]+$/, ''))

/** O que foi feito numa demanda, em partes (sem juntar). */
function partesDe(p: Project, st: Settings): string[] {
  const sv = (st.services ?? []).find((x) => x.id === p.service)
  const partes: string[] = []
  if (sv && sv.id !== 'personalizado') partes.push(sv.name)
  else {
    // personalizado: vale o que foi escrito na descrição (linhas curtas viram serviços; texto corrido, só a 1ª linha)
    const nota = /prazo|entreg|valor|r\$|pag|obs|cliente|contato|endere|whats|@|http|\d{1,2}\/\d{1,2}/i
    const linhas = (p.description || '').split('\n').map(limpa).filter((l) => l && !nota.test(l))
    const curtas = linhas.filter((l) => l.length <= 45)
    if (linhas.length && curtas.length === linhas.length) partes.push(...curtas.slice(0, 8))
    else if (linhas[0]) partes.push(linhas[0].slice(0, 80))
    else if (p.title?.trim()) partes.push(p.title.trim())
  }
  ;(p.items ?? []).filter((i) => !i.removed).forEach((i) => partes.push(i.title))
  ;(p.extras ?? []).forEach((e) => partes.push(e.title))
  // sem quantidade: "10 imagens" vira "imagens" (o cliente não precisa ver o número)
  const semNumero = (x: string) => limpa(x.replace(/\(\s*\d+[^)]*\)/g, '').replace(/\b\d+\s*x\s+/gi, '').replace(/(^|\s)\d+\s+(?=[a-zà-ú])/gi, '$1').replace(/\s{2,}/g, ' '))
  return partes.filter((x) => x && !cobranca.test(x)).map(semNumero).filter(Boolean)
}

const entregue = (x: Project) => x.status === 'entregue' || !!x.deliveredDate || !!x.avaliacao?.at || !!x.avaliacao?.pedidaEm
/** Demandas do mesmo cliente que entram na avaliação (o cliente avalia uma vez só). */
export function clientGroup(p: Project, all: Project[] = []): Project[] {
  if (!p.clientId) return [p]
  const g = all.filter((x) => x.clientId === p.clientId && entregue(x))
  return g.some((x) => x.id === p.id) ? g : [...g, p]
}
/** A demanda onde fica a avaliação do cliente: a já avaliada, a já pedida ou a entrega mais recente. */
export function ratingTarget(p: Project, all: Project[] = []): Project {
  const g = clientGroup(p, all)
  const quando = (x: Project) => x.deliveredDate || x.dueDate || x.startDate || ''
  return g.find((x) => x.avaliacao?.at) || g.find((x) => x.avaliacao?.pedidaEm) || [...g].sort((a, b) => quando(b).localeCompare(quando(a)))[0] || p
}

export const serviceLabel = (p: Project, st: Settings, all?: Project[]) => {
  const t = all ? ratingTarget(p, all) : p
  // escrito por você na demanda (ou confirmado pelo cliente ao avaliar): vale esse
  const fixo = t.avaliacao?.service?.trim()
  if (fixo) return fixo
  const grupo = all ? clientGroup(t, all) : [t]
  const partes = grupo.flatMap((x) => partesDe(x, st))
  return (joinServices(partes) || inteiro(t.title?.trim() || '') || 'projeto').trim()
}
export const studioLabel = (st: Settings) => (st.brandName || st.ownerName || '').replace(/\.$/, '')

/* Link curto: conta (22 letras) . nome do estúdio . demanda (só no link de um cliente).
   O nome e o serviço do cliente não vão no link: a mensagem do WhatsApp já chama pelo nome. */
/* o nome do estúdio fica num arquivo público da conta (avaliacao.json), não no link */
const curto = (userId: string, p?: string, sv?: string) => `${uuidToB64(userId)}${p ? `.${p}` : ''}${p && sv ? `.${enc(sv)}` : ''}`
/** Quantas letras do código da demanda vão no link (a página e a planê acham a demanda pelo começo do código). */
export const CURTO = 8
/** Acha a demanda pelo código do link: o código inteiro (links antigos) ou só o começo (links curtos). */
export const matchProject = <T extends { id: string }>(list: T[], code: string): T | undefined =>
  list.find((x) => x.id === code) ?? (code.length >= 6 && code.length < 30 ? list.find((x) => x.id.replace(/-/g, '').startsWith(code)) : undefined)
export const RATING_FILE = 'avaliacao.json' // antigo: versões velhas da planê ainda gravam aqui
// atual: só a versão nova grava (o serviço escrito na demanda não é sobrescrito por uma aba antiga aberta)
export const RATING_FILE_V2 = 'avaliacao-2.json'
export function ratingLink(userId: string, p0: Project, clientName: string, st: Settings, all?: Project[]) {
  // um link por cliente: vai para a demanda onde fica a avaliação, com todos os serviços juntos
  const p = all ? ratingTarget(p0, all) : p0
  const s = serviceLabel(p, st, all)
  // link curto: conta + começo do código da demanda. O serviço vem do arquivo público (avaliacao-2.json)
  if (isUuid(userId) && !p.id.includes('.')) return prettyLink('a', curto(userId, p.id.replace(/-/g, '').slice(0, CURTO)))
  const data: RatingLinkData = { u: isUuid(userId) ? uuidToB64(userId) : 'previa', p: p.id, s, n: (clientName || '').split(' ')[0], e: studioLabel(st) }
  return `${location.origin}${location.pathname}#/avalie/${enc(data)}`
}

/** Link geral (sem demanda): serve para qualquer cliente, antigo ou novo. Fica fixo na central de avaliações. */
export const GERAL = 'geral'
export function generalRatingLink(userId: string, st: Settings) {
  if (isUuid(userId)) return prettyLink('a', curto(userId))
  const data: RatingLinkData = { u: isUuid(userId) ? uuidToB64(userId) : 'previa', p: GERAL, s: '', n: '', e: studioLabel(st) }
  return `${location.origin}${location.pathname}#/avalie/${enc(data)}`
}
export function generalRatingMessage(link: string) {
  return `oii! 💗 tudo bem? tô juntando a opinião de quem já trabalhou comigo e a sua é muito importante pra mim.\n\nse puder, me conta como foi? leva 1 minutinho: as estrelinhas, uma frase sobre o trabalho e, se quiser, uma sugestão do que posso melhorar (essa parte só eu vejo).\n\nisso me ajuda demais a crescer e a mostrar meu trabalho pra novos clientes ⭐\n${link}\n\nobrigada de coração! ✨`
}

export function readRatingLink(code: string): (RatingLinkData & { userId: string }) | null {
  const parts = code.split('.')
  if (parts[0]?.length === 22 && parts.length <= 3) {
    try {
      const userId = b64ToUuid(parts[0])
      // conta.demanda (curto), conta.demanda.serviço (atual) ou conta.estúdio.demanda (de 18/12, antes do arquivo público)
      const meio = parts.length >= 2 ? dec<unknown>(parts[1]) : null
      const temNome = typeof meio === 'string'
      const e = temNome ? (meio as string) : ''
      const fim = !temNome && parts.length === 3 ? dec<unknown>(parts[2]) : null
      const s = typeof fim === 'string' ? fim.slice(0, 80) : ''
      const p = temNome && parts.length === 3 ? parts[2] : parts[1] ? parts[1] : GERAL
      if (isUuid(userId)) return { u: parts[0], userId, e, p, s, n: '' }
    } catch {
      /* segue para o formato antigo */
    }
  }
  const d = dec<RatingLinkData>(code)
  if (!d || !d.p) return null
  const userId = d.u === 'previa' ? '' : b64ToUuid(d.u)
  return { ...d, userId }
}

/** Mensagem pronta para mandar com o link (minúscula, curta, do jeito da Laís). */
export function ratingMessage(clientName: string, _service: string, link: string) {
  const first = (clientName || '').split(' ')[0]
  return `oii${first ? `, ${first.toLowerCase()}` : ''}! tudo bem? 💗 foi muito bom trabalhar com você.\n\nse puder, me conta como foi? ⭐ é bem rapidinho e me ajuda demais a crescer e mostrar meu trabalho pra novos clientes:\n${link}\n\nobrigada de coração! sigo disponível pro que precisar.`
}

/** Lembrete curto para quem recebeu o link e ainda não avaliou. */
export function ratingReminder(clientName: string, link: string) {
  const first = (clientName || '').split(' ')[0]
  return `oii${first ? `, ${first.toLowerCase()}` : ''}! tudo bem? 💗 te mandei o link da avaliação, mas não sei se chegou a ver ou se acabou esquecendo. tô mandando de novo pra te lembrar, é bem rapidinho e significa muito pra mim ⭐\n${link}\n\nobrigada de coração!`
}

/** Demanda entregue que ainda não pediu avaliação (nem recebeu, nem foi dispensada). */
/** Avaliações que chegaram e ainda esperam a decisão: vai ou não para o portfólio (avisos e menu). */
export function pendingRatings(projects: Project[], loose: Review[] = []) {
  const espera = (r?: ProjectRating) => !!r?.at && !r.vista && !r.site && !!r.pode && !!(r.text ?? '').trim()
  return [
    ...projects.filter((p) => espera(p.avaliacao)).map((p) => ({ key: `p:${p.id}`, who: p.avaliacao!.name || 'cliente', stars: p.avaliacao!.stars ?? 5 })),
    ...loose.filter((v) => espera(v)).map((v) => ({ key: `r:${v.id}`, who: v.name || 'cliente', stars: v.stars ?? 5 })),
  ]
}
/** Precisa pedir avaliação: entregue, é a demanda principal do cliente e ninguém do grupo foi pedido, avaliado ou dispensado. */
export const needsRating = (p: Project, all?: Project[]) => {
  if (p.status !== 'entregue') return false
  const g = all ? clientGroup(p, all) : [p]
  if (g.some((x) => x.avaliacao?.pedidaEm || x.avaliacao?.at || x.avaliacao?.dispensada)) return false
  return !all || ratingTarget(p, all).id === p.id
}

/** O que o cliente manda (vai no campo "code" do aviso). */
export interface RatingFeedback {
  p: string
  stars: number
  role?: string
  pode: boolean
  s?: string // serviço (já vem preenchido; o cliente pode mudar)
  m?: string // sugestão de melhoria (particular)
}

export function applyRating(p: Project, fb: RatingFeedback, text: string, name: string, at: string): Project {
  const r: ProjectRating = {
    ...(p.avaliacao ?? {}),
    stars: Math.min(5, Math.max(1, Math.round(fb.stars || 5))),
    text: text.trim().slice(0, 1200),
    name: name.trim().slice(0, 80),
    role: (fb.role ?? '').trim().slice(0, 80),
    at,
    pode: !!fb.pode,
    site: false,
    sugestao: (fb.m ?? '').trim().slice(0, 1200) || undefined,
    ...(fb.s?.trim() ? { service: fb.s.trim().slice(0, 80) } : {}),
  }
  return { ...p, avaliacao: r }
}

/** Avaliação do link geral vira um item da central (id fixo pelo aviso: não duplica). */
export function ratingToReview(id: string, fb: RatingFeedback, text: string, name: string, at: string): Review {
  return {
    id,
    origem: 'link',
    stars: Math.min(5, Math.max(1, Math.round(fb.stars || 5))),
    text: text.trim().slice(0, 1200),
    name: name.trim().slice(0, 80),
    role: (fb.role ?? '').trim().slice(0, 80),
    service: (fb.s ?? '').trim().slice(0, 80),
    at,
    pode: !!fb.pode,
    site: false,
    sugestao: (fb.m ?? '').trim().slice(0, 1200) || undefined,
  }
}

/** Nome como aparece no portfólio: primeiro nome + inicial do sobrenome (igual à função do banco). */
export function publicName(name = '') {
  const w = name.trim().split(/\s+/).filter(Boolean)
  if (!w.length) return ''
  return w.length > 1 ? `${w[0]} ${w[w.length - 1][0].toUpperCase()}.` : w[0]
}
