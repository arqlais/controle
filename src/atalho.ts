import { SUPABASE_URL } from './cloud'
import { shortCode } from './linkPack'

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
