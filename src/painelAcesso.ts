import { CLOUD, readPublicFile, supabase } from './cloud'
import { readShortCode } from './linkPack'
import { viewingAsClient } from './viewAs'
import type { PanelPayload } from './clientPanel'

/* O que a página do cliente precisa para abrir o painel (pedir ao servidor, código, miniaturas).
   Fica separado de src/clientPanel.ts, que monta o painel e precisa do sistema inteiro. */

export const useCloud = () => CLOUD && !viewingAsClient()
export const fileName = (token: string) => `painel-${token}.json`
export const LOCAL = 'paineis-publicos'
export const readLocal = (): Record<string, PanelPayload> => {
  try {
    return JSON.parse(localStorage.getItem(LOCAL) || '{}')
  } catch {
    return {}
  }
}

/** Link do painel: curto (conta + painel) na nuvem; sem nuvem, só abre neste navegador (prévia). */
export type PainelMeta = Pick<PanelPayload, 'studio' | 'owner' | 'client' | 'accent' | 'colors' | 'logo' | 'look' | 'top'>
export type PainelResposta = { ok?: boolean; data?: PanelPayload; mail?: string; aparelho?: string; precisa?: boolean; meta?: PainelMeta; enviado?: boolean; desafio?: string; erro?: string; fora?: boolean; dona?: boolean; teste?: boolean | string }
/** Link de teste do painel (24 h, só para ver): ?teste=… no endereço. */
export const testeDoLink = () => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('teste') ?? ''
const apKey = (id: string) => `pn-aparelho:${id}`
/** O que prova que este aparelho já entrou no painel com o código. */
export const aparelhoDe = (id: string) => {
  try {
    return localStorage.getItem(apKey(id)) || ''
  } catch {
    return ''
  }
}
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
