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

/* Serviço que aparece na avaliação: junta tudo o que foi feito na demanda (serviço, itens do pacote,
   extras e, no personalizado, as linhas curtas da descrição). Se ficar comprido, resume em termos gerais. */
const LIMITE = 60
const GERAIS: [RegExp, string][] = [
  [/modelagem|modelo\s*3d|\b3d\b|sketchup/i, 'modelagem 3D'],
  [/render|imagens?\b|perspectiva|v-?ray|lumion|enscape/i, 'render'],
  [/humaniza/i, 'planta humanizada'],
  [/book/i, 'book'],
  [/execut|detalhament/i, 'projeto executivo'],
  [/interiores|layout|mobili/i, 'projeto de interiores'],
  [/mapa/i, 'mapas'],
  [/diagrama/i, 'diagramas'],
  [/prancha|banca|\btcc\b/i, 'pranchas'],
  [/slide|apresenta/i, 'apresentação'],
  [/v[íi]deo|anima|tour/i, 'vídeo'],
]
const limpa = (l: string) => l.replace(/^[\s·•\-–—*✓✔>]+/, '').replace(/[.;:,]+$/, '').trim()
const junta = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`)
// "Render" depois do primeiro vira "render"; siglas (3D, BIM) ficam como estão
const minuscula = (x: string) => (/^[A-ZÀ-Ú][a-zà-ú]/.test(x) ? x[0].toLowerCase() + x.slice(1) : x)

export function joinServices(partes: string[]): string {
  const vistos: string[] = []
  for (const bruto of partes) {
    const x = limpa(bruto)
    const k = x.toLowerCase()
    if (!x || vistos.some((v) => v.toLowerCase().includes(k))) continue
    // um nome mais completo substitui o mais curto que ele contém
    const i = vistos.findIndex((v) => k.includes(v.toLowerCase()))
    if (i >= 0) vistos[i] = x
    else vistos.push(x)
  }
  if (!vistos.length) return ''
  const tudo = junta(vistos.map((x, i) => (i ? minuscula(x) : x)))
  if (tudo.length <= LIMITE) return tudo
  // comprido demais: resume pelos tipos de serviço, na ordem em que aparecem
  const tipos: string[] = []
  let soltos = 0
  for (const x of vistos) {
    const achados = GERAIS.filter(([re]) => re.test(x)).map(([, t]) => t)
    if (!achados.length) soltos++
    achados.forEach((t) => !tipos.includes(t) && tipos.push(t))
  }
  if (tipos.length && !soltos) {
    const r = junta(tipos)
    if (r.length <= LIMITE) return r[0].toUpperCase() + r.slice(1)
  }
  if (tipos.length) {
    const r = `${tipos.slice(0, 3).join(', ')} e outros serviços`
    if (r.length <= LIMITE + 10) return r[0].toUpperCase() + r.slice(1)
  }
  const resto = vistos.length - 1
  return `${vistos[0].slice(0, 50)} e mais ${resto} ${resto > 1 ? 'serviços' : 'serviço'}`
}

export const serviceLabel = (p: Project, st: Settings) => {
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
  }
  ;(p.items ?? []).filter((i) => !i.removed).forEach((i) => partes.push(i.title))
  ;(p.extras ?? []).forEach((e) => partes.push(e.title))
  return (joinServices(partes) || p.title?.trim() || sv?.name || 'projeto').trim().slice(0, 80)
}
export const studioLabel = (st: Settings) => (st.brandName || st.ownerName || '').replace(/\.$/, '')

/* Link curto: conta (22 letras) . nome do estúdio . demanda (só no link de um cliente).
   O nome e o serviço do cliente não vão no link: a mensagem do WhatsApp já chama pelo nome. */
/* o nome do estúdio fica num arquivo público da conta (avaliacao.json), não no link */
const curto = (userId: string, p?: string) => `${uuidToB64(userId)}${p ? `.${p}` : ''}`
export const RATING_FILE = 'avaliacao.json'
export function ratingLink(userId: string, p: Project, clientName: string, st: Settings) {
  if (isUuid(userId) && !p.id.includes('.')) return prettyLink('a', curto(userId, p.id))
  const data: RatingLinkData = { u: isUuid(userId) ? uuidToB64(userId) : 'previa', p: p.id, s: serviceLabel(p, st), n: (clientName || '').split(' ')[0], e: studioLabel(st) }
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
  return `oii! 💗 tudo bem? tô juntando a opinião de quem já trabalhou comigo e a sua é muito importante pra mim.\n\nse puder, me conta como foi? leva 1 minutinho: as estrelinhas, uma frase sobre o trabalho e, se quiser, uma sugestão do que posso melhorar (essa parte só eu vejo).\n\nisso me ajuda demais a crescer e a mostrar meu trabalho pra novos clientes:\n${link}\n\nobrigada de coração! ✨`
}

export function readRatingLink(code: string): (RatingLinkData & { userId: string }) | null {
  const parts = code.split('.')
  if (parts[0]?.length === 22 && parts.length <= 3) {
    try {
      const userId = b64ToUuid(parts[0])
      // conta.demanda (curto) ou conta.estúdio.demanda (de 18/12, antes do arquivo público)
      const meio = parts.length >= 2 ? dec<unknown>(parts[1]) : null
      const temNome = typeof meio === 'string'
      const e = temNome ? (meio as string) : ''
      const p = parts.length === 3 ? parts[2] : !temNome && parts[1] ? parts[1] : GERAL
      if (isUuid(userId)) return { u: parts[0], userId, e, p, s: '', n: '' }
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
  return `oii${first ? `, ${first.toLowerCase()}` : ''}! tudo bem? 💗 foi muito bom trabalhar com você.\n\nse puder, me conta como foi? é bem rapidinho e me ajuda demais a crescer e mostrar meu trabalho pra novos clientes:\n${link}\n\nobrigada de coração! sigo disponível pro que precisar.`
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
export const needsRating = (p: Project) => p.status === 'entregue' && !p.avaliacao?.pedidaEm && !p.avaliacao?.at && !p.avaliacao?.dispensada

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
