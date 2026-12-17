import { isUuid, uuidToB64, b64ToUuid } from './linkPack'
import type { Project, ProjectRating, Settings } from './types'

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

export const serviceLabel = (p: Project, st: Settings) => {
  const sv = (st.services ?? []).find((x) => x.id === p.service)
  return (sv?.name || p.title || 'projeto').trim()
}
export const studioLabel = (st: Settings) => (st.brandName || st.ownerName || '').replace(/\.$/, '')

export function ratingLink(userId: string, p: Project, clientName: string, st: Settings) {
  const data: RatingLinkData = { u: isUuid(userId) ? uuidToB64(userId) : 'previa', p: p.id, s: serviceLabel(p, st), n: (clientName || '').split(' ')[0], e: studioLabel(st) }
  return `${location.origin}${location.pathname}#/avalie/${enc(data)}`
}

export function readRatingLink(code: string): (RatingLinkData & { userId: string }) | null {
  const d = dec<RatingLinkData>(code)
  if (!d || !d.p) return null
  const userId = d.u === 'previa' ? '' : b64ToUuid(d.u)
  return { ...d, userId }
}

/** Mensagem pronta para mandar com o link (minúscula, curta, do jeito da Laís). */
export function ratingMessage(clientName: string, service: string, link: string) {
  const first = (clientName || '').split(' ')[0]
  return `oii${first ? `, ${first.toLowerCase()}` : ''}! 💗 foi muito bom fazer ${service.toLowerCase()} com você.\n\nse puder, deixa uma avaliação rapidinha sobre o meu trabalho? leva 1 minutinho e me ajuda muito:\n${link}\n\nobrigada! ✨`
}

/** Demanda entregue que ainda não pediu avaliação (nem recebeu, nem foi dispensada). */
export const needsRating = (p: Project) => p.status === 'entregue' && !p.avaliacao?.pedidaEm && !p.avaliacao?.at && !p.avaliacao?.dispensada

/** O que o cliente manda (vai no campo "code" do aviso). */
export interface RatingFeedback {
  p: string
  stars: number
  role?: string
  pode: boolean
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
  }
  return { ...p, avaliacao: r }
}
