import { useEffect, useRef } from 'react'
import { CLOUD, supabase } from './cloud'
import { useStore } from './store'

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
  const atual = useRef(data)
  atual.current = data
  useEffect(() => {
    if (!enabled || !CLOUD || busy.current) return
    const c = data.clients.find((x) => x.panel?.enabled && !x.panel.short)
    if (!c?.panel) return
    busy.current = true
    void registerShort(c.panel.token).then((code) => {
      busy.current = false
      const ja = atual.current.clients.find((x) => x.id === c.id) // a ficha de agora, não a de antes da resposta
      if (code && ja?.panel) upsert('clients', { ...ja, panel: { ...ja.panel, short: code } })
    })
  }, [enabled, data.clients, upsert, userId])
}
