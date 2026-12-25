/* O que este aparelho sabe da nuvem, guardado entre uma abertura e outra:
   - "não enviado": houve mudança aqui que ainda não chegou na conta (fechou a aba, ficou sem internet);
   - "base": a última versão da nuvem que este aparelho conheceu. Com ela dá para juntar as mudanças
     daqui com as de outro aparelho sem uma apagar a outra.
   A base fica no IndexedDB (o localStorage não tem espaço para duas cópias). */
import type { Data } from './types'

const KEY = (userId: string) => `nao-enviado:${userId}`
export const temNaoEnviado = (userId?: string) => {
  try {
    return !!userId && localStorage.getItem(KEY(userId)) === '1'
  } catch {
    return false
  }
}
export const marcaNaoEnviado = (userId: string, sim: boolean) => {
  try {
    if (sim) localStorage.setItem(KEY(userId), '1')
    else localStorage.removeItem(KEY(userId))
  } catch {
    /* sem espaço */
  }
}

const abre = () =>
  new Promise<IDBDatabase>((ok, erro) => {
    const r = indexedDB.open('conta-base', 1)
    r.onupgradeneeded = () => r.result.createObjectStore('base')
    r.onsuccess = () => ok(r.result)
    r.onerror = () => erro(r.error)
  })

export async function guardaBase(userId: string, data: Data) {
  try {
    const db = await abre()
    await new Promise<void>((ok, erro) => {
      const t = db.transaction('base', 'readwrite')
      t.objectStore('base').put(data, userId)
      t.oncomplete = () => ok()
      t.onerror = t.onabort = () => erro(t.error)
    })
    db.close()
  } catch {
    /* navegador sem IndexedDB (aba anônima antiga): junta sem a base */
  }
}

export async function leBase(userId: string): Promise<Data | null> {
  try {
    const db = await abre()
    const d = await new Promise<Data | null>((ok, erro) => {
      const r = db.transaction('base').objectStore('base').get(userId)
      r.onsuccess = () => ok((r.result as Data) ?? null)
      r.onerror = () => erro(r.error)
    })
    db.close()
    return d
  } catch {
    return null
  }
}

/** Sem saber a base, não dá para dizer quem mudou o quê: vale a nuvem, mais o que só existe aqui. */
export function juntaSemBase(mine: Data, theirs: Data): Data {
  const out = { ...theirs } as unknown as Record<string, unknown>
  const gone = new Set(theirs.deleted ?? [])
  for (const [k, v] of Object.entries(mine)) {
    if (k === 'deleted' || !Array.isArray(v)) continue
    const lista = (out[k] as { id: string }[] | undefined) ?? []
    const tem = new Set(lista.map((x) => x.id))
    const novos = (v as { id: string }[]).filter((x) => x?.id && !tem.has(x.id) && !gone.has(x.id))
    if (novos.length) out[k] = [...lista, ...novos]
  }
  return out as unknown as Data
}
