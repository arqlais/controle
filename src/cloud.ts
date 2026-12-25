import { createClient } from '@supabase/supabase-js'
import { HAS_CLOUD, SUPA_KEY, SUPA_URL } from './supaConfig'
import type { Data } from './types'
import { RDL_ID } from './rdl'

/* Nuvem (Supabase): login com e-mail e senha + os dados guardados numa
   única linha por usuária, protegida por RLS (só a dona lê e escreve).
   Sem as variáveis de ambiente, o sistema funciona só no navegador. */

const url = SUPA_URL
const key = SUPA_KEY

export const SUPABASE_URL = url
export const CLOUD = HAS_CLOUD
export const supabase = CLOUD ? createClient(url!, key!, { auth: { persistSession: true, autoRefreshToken: true } }) : null

const TABLE = 'workspace'
// sistema da RDL: uma linha só (id fixo), na tabela dela, separada das contas da planê
const where = (id: string): [string, string] => (id === RDL_ID ? ['rdl_workspace', 'id'] : [TABLE, 'user_id'])

export async function fetchRemote(userId: string): Promise<{ data: Data; updatedAt: string } | null> {
  const [t, k] = where(userId)
  const { data, error } = await supabase!.from(t).select('data, updated_at').eq(k, userId).maybeSingle()
  if (error) throw error
  return data ? { data: data.data as Data, updatedAt: data.updated_at as string } : null
}

export async function pushRemote(userId: string, payload: Data): Promise<string> {
  const updatedAt = new Date().toISOString()
  const [t, k] = where(userId)
  const { error } = await supabase!.from(t).upsert({ [k]: userId, data: payload, updated_at: updatedAt })
  if (error) throw error
  return updatedAt
}

/** Outro aparelho salvou depois da última versão que este conhecia. */
export class SaveConflict extends Error {}

/** Salva só se a nuvem ainda estiver na versão `expectedAt` (a última que este aparelho conhece).
 *  Se outro aparelho salvou antes, nada é gravado e vem um SaveConflict (para juntar as duas versões). */
export async function pushRemoteIf(userId: string, payload: Data, expectedAt: string): Promise<string> {
  if (!expectedAt) return pushRemote(userId, payload)
  const updatedAt = new Date(Math.max(Date.now(), Date.parse(expectedAt) + 1)).toISOString()
  const [t, k] = where(userId)
  const { data, error } = await supabase!.from(t).update({ data: payload, updated_at: updatedAt }).eq(k, userId).eq('updated_at', expectedAt).select('updated_at')
  if (error) throw error
  if (!data?.length) throw new SaveConflict('outro aparelho salvou antes')
  return data[0].updated_at as string
}

/* Agenda do celular: o sistema publica um arquivo .ics (formato de calendário) no
   Storage do Supabase, num endereço secreto. O iPhone, o Google Agenda e outros
   "assinam" esse endereço e buscam as novidades sozinhos. Nada de servidor extra:
   basta o bucket "agenda" criado pelo supabase/schema.sql. */
const BUCKET = 'agenda'
const agendaPath = (userId: string, token: string) => `${userId}/${token}.ics`
export const agendaUrl = (userId: string, token: string) => `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${agendaPath(userId, token)}`

/** Publica (ou apaga, sem token) a agenda da usuária. Remove links antigos. */
export async function publishAgenda(userId: string, token: string, ics: string) {
  const st = supabase!.storage.from(BUCKET)
  const { data: files, error: listError } = await st.list(userId)
  if (listError) throw listError
  // só os arquivos de agenda antigos (a pasta também guarda os briefings e as páginas dos clientes)
  const old = (files ?? []).filter((f) => f.name.endsWith('.ics') && f.name !== `${token}.ics`).map((f) => `${userId}/${f.name}`)
  if (old.length) await st.remove(old)
  if (!token) return
  const { error } = await st.upload(agendaPath(userId, token), new Blob([ics], { type: 'text/calendar' }), {
    upsert: true,
    contentType: 'text/calendar; charset=utf-8',
    cacheControl: '60',
  })
  if (error) throw error
}

/* Links curtos (briefing e página do cliente): o conteúdo vira um arquivo público na pasta da conta,
   no mesmo lugar da agenda. Quem tem o link lê; só a dona da conta escreve. */
export const publicFileUrl = (userId: string, name: string) => `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${userId}/${name}`
export async function publishPublicFile(userId: string, name: string, content: unknown) {
  const { error } = await supabase!.storage.from(BUCKET).upload(`${userId}/${name}`, new Blob([JSON.stringify(content)], { type: 'application/json' }), { upsert: true, contentType: 'application/json', cacheControl: '30' })
  if (error) throw error
}
export async function removePublicFile(userId: string, name: string) {
  const { error } = await supabase!.storage.from(BUCKET).remove([`${userId}/${name}`])
  if (error) throw error
}
export async function readPublicFile<T>(userId: string, name: string): Promise<T | null> {
  try {
    const r = await fetch(`${publicFileUrl(userId, name)}?t=${Date.now()}`)
    return r.ok ? ((await r.json()) as T) : null
  } catch {
    return null
  }
}

/** Arquivo qualquer (PDF, imagem…) na pasta pública da conta: quem tem o endereço abre. */
export async function publishPublicBlob(userId: string, name: string, blob: Blob) {
  const { error } = await supabase!.storage.from(BUCKET).upload(`${userId}/${name}`, blob, { upsert: true, contentType: blob.type || 'application/octet-stream', cacheControl: '3600' })
  if (error) throw error
  return publicFileUrl(userId, name)
}

/* Histórico de versões da conta (guardadas sozinhas no Supabase, as 14 mais recentes). */
export interface Version {
  id: number
  createdAt: string
  reason: string
  clients: number
  quotes: number
  projects: number
  size: number
}
export async function listVersions(): Promise<Version[]> {
  const { data, error } = await supabase!.rpc('minhas_versoes')
  if (error) throw error
  return ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    id: Number(r.id),
    createdAt: String(r.created_at),
    reason: String(r.reason ?? ''),
    clients: Number(r.clientes ?? 0),
    quotes: Number(r.orcamentos ?? 0),
    projects: Number(r.demandas ?? 0),
    size: Number(r.tamanho ?? 0),
  }))
}
export async function restoreVersion(id: number) {
  const { error } = await supabase!.rpc('restaurar_versao', { versao: id })
  if (error) throw error
}
