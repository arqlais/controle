import { useEffect, useRef } from 'react'
import { CLOUD, SUPABASE_URL, supabase } from './cloud'
import { useStore } from './store'
import { shortCode } from './linkPack'

/* Link curto do painel: useplane.com.br/#/c/k7m2qx9 em vez do endereço comprido.
   O código sai da conta + painel (sempre o mesmo para o mesmo painel); a função "avisos"
   guarda o atalho na pasta pública, e a página #/c/ abre o painel de verdade. */

const B62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
export async function shortId(userId: string, token: string): Promise<string> {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${userId}:${token}`)))
  let out = ''
  for (let i = 0; i < 7; i++) out += B62[h[i] % 62]
  return out
}

/** Registra o atalho na nuvem. Devolve o código (ou '' se não deu). */
export async function registerShort(token: string): Promise<string> {
  if (!CLOUD || !supabase) return ''
  try {
    const { data, error } = await supabase.functions.invoke('avisos', { body: { tipo: 'atalho', id: token } })
    const code = (data as { code?: string } | null)?.code ?? ''
    return error || !/^[0-9a-zA-Z]{7}$/.test(code) ? '' : code
  } catch {
    return ''
  }
}

/** No sistema aberto: dá link curto aos painéis que ainda não têm (um por vez, sem travar nada). */
export function useShortLinks(enabled: boolean) {
  const { data, upsert, userId } = useStore()
  const busy = useRef(false)
  useEffect(() => {
    if (!enabled || !CLOUD || busy.current) return
    const c = data.clients.find((x) => x.panel?.enabled && !x.panel.short)
    if (!c?.panel) return
    busy.current = true
    void registerShort(c.panel.token).then((code) => {
      busy.current = false
      if (code) upsert('clients', { ...c, panel: { ...c.panel!, short: code } })
    })
  }, [enabled, data.clients, upsert, userId])
}

/** Página #/c/<código>: lê o atalho e abre o painel (mantém o ?ver=…). */
export async function openShort(code: string): Promise<boolean> {
  try {
    const r = await fetch(`${SUPABASE_URL}/storage/v1/object/public/agenda/atalhos/${encodeURIComponent(code)}.json?t=${Date.now()}`)
    if (!r.ok) return false
    const a = (await r.json()) as { u?: string; t?: string }
    const long = a.u && a.t ? shortCode(a.u, a.t) || a.t : ''
    if (!long) return false
    const q = location.hash.split('?')[1]
    location.replace(`${location.pathname}#/cliente/${long}${q ? `?${q}` : ''}`)
    return true
  } catch {
    return false
  }
}
