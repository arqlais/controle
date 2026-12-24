import { CLOUD, publishPublicBlob, supabase } from './cloud'
import { viewingAsClient } from './viewAs'
import type { Project, ReviewScene, ReviewVersion } from './types'
import { addBusinessDays, today, uid } from './utils'

/* Imagens para aprovação: o profissional envia as versões de cada cena na demanda,
   o cliente vê na página dele, marca pontos com comentário e aprova (ou pede ajustes).
   A resposta volta pelo mesmo caminho dos recados (função "avisos") e entra sozinha na demanda. */

const useCloud = () => CLOUD && !viewingAsClient()

/* Etapas de cada serviço: o cliente vê separado e com a explicação certa. */
export type ReviewStage = 'cenas' | 'modelagem' | 'renders' | 'executivo'
export const STAGES: ReviewStage[] = ['cenas', 'modelagem', 'renders', 'executivo']
export const STAGE_INFO: Record<ReviewStage, { label: string; one: string; admin: string; client: string }> = {
  cenas: {
    label: 'cenas antes do render',
    one: 'cena',
    admin: 'Prints das cenas antes de renderizar: o cliente escolhe ângulo e material, aprova as que quer e descarta as que não quer.',
    client: 'Aprove as que quer, marque o que mudar ou descarte.',
  },
  modelagem: {
    label: 'modelagem',
    one: 'vista',
    admin: 'Prints do modelo 3D para o cliente conferir volumes, medidas e acabamentos.',
    client: 'Confira o modelo: toque no que mudar ou aprove.',
  },
  renders: {
    label: 'renders',
    one: 'imagem',
    admin: 'Imagens finais: o cliente marca pontos para ajustar ou aprova.',
    client: 'Toque no que ajustar ou aprove.',
  },
  executivo: {
    label: 'executivo',
    one: 'prancha',
    admin: 'Pranchas do executivo: mande o PDF inteiro, cada folha vira uma prancha para o cliente conferir.',
    client: 'Toque no que mudar ou aprove.',
  },
}
export const stageOf = (s: Pick<ReviewScene, 'stage'>): ReviewStage => s.stage ?? 'renders'
/** Etapa sugerida pelo nome do serviço da demanda. */
export function stageFor(serviceName = ''): ReviewStage {
  const t = serviceName.toLowerCase()
  if (/execut|prancha|detalhamento|planta/.test(t)) return 'executivo'
  if (/modela|3d|sketchup|maquete/.test(t) && !/render/.test(t)) return 'modelagem'
  return 'renders'
}

/** O que o cliente vai receber para aprovar, conforme o serviço (aparece no painel antes mesmo de chegar). */
export function stagesFor(text = ''): ReviewStage[] {
  const t = text.toLowerCase()
  const out: ReviewStage[] = []
  if (/modela|sketchup|maquete|3d/.test(t)) out.push('modelagem')
  // com modelagem, os prints da modelagem já são as cenas (a conferência das cenas vai pelo WhatsApp)
  if (/render|imagem|imagens|humaniza|perspectiva/.test(t)) out.push(...(out.includes('modelagem') ? [] : (['cenas'] as ReviewStage[])), 'renders')
  if (/execut|prancha|detalhament|marcenaria/.test(t)) out.push('executivo')
  return out
}

const isPdf = (f: File) => /pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)
/** Nome bonito a partir do arquivo: "sala_vista-01.png" → "sala vista 01". */
export const nameFromFile = (f: File) =>
  f.name
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60) || 'arquivo'

async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, bad) => {
    const i = new Image()
    i.onload = () => ok(i)
    i.onerror = () => bad(new Error('formato'))
    i.src = src
  })
}

const MARCA_FONTE = '"Helvetica Neue", "Segoe UI", Arial, sans-serif'
let medidor: CanvasRenderingContext2D | null = null
/** Desenho da marca d'água que o painel põe por cima (nada é gravado na imagem, para dar para ligar e desligar).
 *  Não mude as proporções: imagens antigas têm a marca gravada com elas, e as duas precisam combinar. */
export function marcaMedidas(w: number, h: number, text: string) {
  const size = Math.max(10, Math.round(Math.max(w, h) / 80))
  const espaco = Math.round(size * 0.3)
  const label = text.toLocaleUpperCase('pt-BR')
  medidor ??= document.createElement('canvas').getContext('2d')!
  medidor.font = `300 ${size}px ${MARCA_FONTE}`
  const tw = medidor.measureText(label).width + espaco * label.length + size * 8
  const step = size * 9
  const span = Math.hypot(w, h)
  const pontos: [number, number][] = []
  for (let y = -span / 2, row = 0; y <= span / 2; y += step, row++) for (let x = -span / 2 + (row % 2 ? tw / 2 : 0); x <= span / 2; x += tw) pontos.push([x, y])
  // claro com uma sombra escura fininha: aparece tanto no render quanto no print branco
  return { size, espaco, label, pontos, familia: MARCA_FONTE, sombra: Math.max(1, size * 0.06), escuro: 'rgba(47,58,69,0.34)', claro: 'rgba(255,255,255,0.5)' }
}

/** Reduz a imagem (até `max` px no lado maior, JPEG) e grava a marca d'água, se pedida. */
async function prep(src: string, max: number): Promise<{ blob: Blob; w: number; h: number }> {
  const img = await loadImage(src)
  const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * k))
  const h = Math.max(1, Math.round(img.naturalHeight * k))
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'
  g.fillRect(0, 0, w, h)
  g.drawImage(img, 0, 0, w, h)
  const blob = await new Promise<Blob>((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error('imagem'))), 'image/jpeg', 0.86))
  return { blob, w, h }
}

/** Uma imagem pronta para virar versão (de uma foto ou de uma folha de PDF). */
export interface ReviewSource {
  name: string
  page?: number
  src: string // endereço local (blob: ou data:)
}
/** Lê os arquivos escolhidos: imagem vira uma; PDF vira uma por folha (até 40). Formatos que o navegador não abre voltam em `skipped`. */
export async function readReviewFiles(files: File[]): Promise<{ list: ReviewSource[]; skipped: string[] }> {
  const list: ReviewSource[] = []
  const skipped: string[] = []
  for (const f of files) {
    try {
      if (isPdf(f)) {
        const { pdfPageImages } = await import('./pdfPages')
        const pages = await pdfPageImages(f, 40, 2000)
        pages.forEach((src, i) => list.push({ name: pages.length > 1 ? `${nameFromFile(f)} · folha ${i + 1}` : nameFromFile(f), page: i + 1, src }))
      } else if (/^image\//.test(f.type) || /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(f.name)) {
        const src = URL.createObjectURL(f)
        await loadImage(src) // confere se o navegador abre (HEIC só abre no iPhone/Mac)
        list.push({ name: nameFromFile(f), src })
      } else skipped.push(f.name)
    } catch {
      skipped.push(f.name)
    }
  }
  return { list, skipped }
}

/** Nova versão de uma cena. Sem nuvem (prévia), a imagem fica menor e guardada nos próprios dados. */
export async function uploadReviewVersion(userId: string, source: ReviewSource | File, n: number): Promise<ReviewVersion> {
  const id = uid()
  const at = new Date().toISOString()
  let src: string
  if (source instanceof File) {
    const { list } = await readReviewFiles([source])
    if (!list[0]) throw new Error('formato')
    src = list[0].src
  } else src = source.src
  if (!useCloud()) {
    const { blob, w, h } = await prep(src, 1400)
    const url = await new Promise<string>((ok, bad) => {
      const r = new FileReader()
      r.onload = () => ok(String(r.result))
      r.onerror = () => bad(r.error)
      r.readAsDataURL(blob)
    })
    return { id, n, url, w, h, at }
  }
  const { blob, w, h } = await prep(src, 2400)
  const path = `revisao/${id}.jpg`
  const url = await publishPublicBlob(userId, path, blob)
  return { id, n, url, path, w, h, at }
}

export async function removeReviewVersion(userId: string, v: ReviewVersion) {
  if (v.path && useCloud()) await supabase!.storage.from('agenda').remove([`${userId}/${v.path}`]).catch(() => undefined)
}

export const lastVersion = (s: ReviewScene) => s.versions[s.versions.length - 1]

/** Prazo padrão para o cliente responder uma versão: 3 dias úteis. */
export const REVIEW_DAYS = 3
export const reviewDue = (from = today()) => addBusinessDays(from, REVIEW_DAYS)
/** Dias de atraso da resposta do cliente (0 = no prazo ou já respondeu). */
export const reviewLate = (s: Pick<ReviewScene, 'status' | 'due'>, hoje = today()) =>
  s.status === 'enviada' && s.due && s.due < hoje ? Math.round((Date.parse(hoje) - Date.parse(s.due)) / 864e5) : 0

export const REVIEW_STATUS: Record<ReviewScene['status'], string> = { enviada: 'aguardando o cliente', ajustes: 'ajustes pedidos', aprovada: 'aprovada', descartada: 'o cliente não quis' }

/** O que o cliente manda de volta (vai no campo "code" do aviso). */
export interface ReviewFeedback {
  p: string // demanda
  s: string // cena
  v: number // versão que ele viu
  ok: boolean // aprovou
  drop?: boolean // cenas: o cliente não quer esta
  mod?: boolean // confirmou também a modelagem
  pins: { x: number; y: number; text: string }[]
  note?: string
}

const contadas = (s: Pick<ReviewScene, 'versions'>) => s.versions.filter((v) => v.counted).length
const somaContadas = (review: Project['review']) => (review ?? []).reduce((a, s) => a + contadas(s), 0)
/** O limite é da imagem renderizada: ajustes nas cenas e na modelagem (antes do render) não entram na conta. */
const naConta = (s: ReviewScene) => (stageOf(s) === 'cenas' || stageOf(s) === 'modelagem' ? 0 : contadas(s))
/** Rodadas de revisão usadas. O combinado é por imagem: uma rodada em cada uma de duas imagens conta 1, não 2.
   `revisionsUsed` guarda a soma dos pedidos mais o que foi ajustado à mão; aqui a soma vira a imagem que mais usou. */
export const revisoesUsadas = (p: Pick<Project, 'review' | 'revisionsUsed'>) =>
  Math.max(0, (p.revisionsUsed ?? 0) - somaContadas(p.review) + Math.max(0, ...(p.review ?? []).map(naConta)))
/** Tirar uma imagem não muda a conta: devolve o `revisionsUsed` que mantém as rodadas de antes. */
export const mantemRevisoes = (p: Pick<Project, 'review' | 'revisionsUsed'>, review: ReviewScene[]) =>
  revisoesUsadas(p) + somaContadas(review) - Math.max(0, ...review.map(naConta))

/** Aplica a resposta do cliente na demanda. Pedir ajustes num render conta uma revisão (uma vez por versão). */
export function applyReview(p: Project, fb: ReviewFeedback, at: string, name?: string): { next: Project; scene?: ReviewScene } {
  const scenes = p.review ?? []
  const scene = scenes.find((x) => x.id === fb.s)
  const ver = scene?.versions.find((x) => x.n === fb.v)
  if (!scene || !ver) return { next: p }
  const pins = fb.pins
    .filter((x) => x.text.trim())
    .slice(0, 30)
    .map((x) => ({ id: uid(), x: Math.min(1, Math.max(0, x.x)), y: Math.min(1, Math.max(0, x.y)), text: x.text.trim().slice(0, 500), at }))
  const count = !fb.ok && !fb.drop && !ver.counted
  const nextVer: ReviewVersion = { ...ver, pins: [...(ver.pins ?? []), ...pins], ...(fb.note?.trim() ? { note: fb.note.trim().slice(0, 1000) } : {}), ...(count ? { counted: true } : {}) }
  const isLast = lastVersion(scene).n === fb.v
  const nextScene: ReviewScene = {
    ...scene,
    versions: scene.versions.map((x) => (x.id === ver.id ? nextVer : x)),
    // resposta sobre uma versão antiga não muda a situação da cena
    ...(isLast ? (fb.drop ? { status: 'descartada' as const } : fb.ok ? { status: 'aprovada' as const, approvedAt: at, approvedVersion: fb.v, ...(fb.mod ? { modelagemOk: at } : {}), ...(name ? { by: name } : {}) } : { status: 'ajustes' as const }) : {}),
    // mudou de ideia: a aprovação de antes deixa de valer
    ...(isLast && !fb.ok ? { approvedAt: undefined, approvedVersion: undefined, modelagemOk: undefined } : {}),
    ...(isLast ? { via: undefined } : {}),
  }
  return {
    next: { ...p, review: scenes.map((x) => (x.id === scene.id ? nextScene : x)), ...(count ? { revisionsUsed: (p.revisionsUsed ?? 0) + 1 } : {}) },
    scene: nextScene,
  }
}

/** Nome que aparece: nome de arquivo gerado (magnific, IMG_123, código aleatório) vira "Cena 1", "Cena 2"... */
const RAW = /magnific|generate|scratch|^(img|dsc|pxl|image|screenshot|captura|whatsapp)|\(\d+\)$|\b(?=[a-z0-9]*\d)(?=[a-z0-9]*[a-z])[a-z0-9]{8,}\b|\b(?=[a-zA-Z]*[a-z])(?=[a-zA-Z]*[A-Z][a-zA-Z]*[A-Z])[a-zA-Z0-9]{8,}\b/i
export const sceneLabel = (stage: ReviewStage, n: number) => `${stage === 'modelagem' ? 'Vista' : stage === 'executivo' ? 'Prancha' : 'Cena'} ${n}`
export function sceneName(s: ReviewScene, all: ReviewScene[]) {
  if (!RAW.test(s.name)) return s.name
  const st = stageOf(s)
  return sceneLabel(st, all.filter((x) => stageOf(x) === st).findIndex((x) => x.id === s.id) + 1)
}

/** O que vai para a página do cliente (sem caminhos internos). */
export function reviewForPanel(p: Project) {
  const list = (p.review ?? []).filter((s) => s.versions.length)
  if (!list.length) return undefined
  const grupos = new Map<string, ReviewScene[]>()
  for (const s of list) {
    const k = `${s.item ?? ''}|${stageOf(s)}`
    grupos.set(k, [...(grupos.get(k) ?? []), s])
  }
  return [...grupos.values()].flatMap((g) => emOrdem(g, p.review ?? [])).map((s) => ({
    id: s.id,
    name: sceneName(s, p.review ?? []),
    status: s.status,
    stage: stageOf(s),
    ...(salaDe(s, p.review ?? []) ? { room: salaDe(s, p.review ?? []) } : {}),
    ...(s.from ? { from: s.from } : {}),
    ...(s.base ? { base: { url: s.base.url, w: s.base.w, h: s.base.h, at: s.base.at, ...(s.base.marked ? { marked: true } : {}) } } : {}),
    approvedVersion: s.approvedVersion,
    ...(s.status === 'enviada' && s.due ? { due: s.due } : {}),
    ...(s.via ? { via: s.via } : {}),
    ...(s.item ? { item: s.item } : {}),
    ...(naConta(s) ? { ajustes: naConta(s) } : {}), // ajustes já pedidos nesta imagem
    versions: s.versions.map((v) => ({ n: v.n, url: v.url, w: v.w, h: v.h, at: v.at, ...(v.marked ? { marked: true } : {}), pins: (v.pins ?? []).map((x) => ({ x: x.x, y: x.y, text: x.text, done: !!x.done })), note: v.note })),
  }))
}
export type PanelReview = NonNullable<ReturnType<typeof reviewForPanel>>

/** Texto da marca d'água: "prévia · @instagram" (ou o nome do estúdio, se não houver Instagram). */
export function markText(instagram?: string, nome?: string) {
  const h = (instagram ?? '').trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/[/?#].*$/, '').replace(/^@/, '')
  return `prévia · ${h ? `@${h}` : nome || 'planê'}`
}

/** A imagem já tem a marca gravada? De 19/12 (22h) a 22/12 (3h30) ela era gravada no envio, mas sem anotar:
 *  sem isto, essas imagens ganhavam uma segunda marca por cima. */
export const temMarca = (v: { marked?: boolean; at?: string }) => !!v.marked || (!!v.at && v.at >= '2026-12-19T22:08' && v.at < '2026-12-22T03:30')

/** O print de comparar tem a marca gravada? (só os enviados entre 21/12 à noite e 22/12) */
export const printTemMarca = (b: { marked?: boolean; at?: string }) => !!b.marked || (!!b.at && b.at >= '2026-12-21T23:19' && b.at < '2026-12-22T03:30')
/** Texto da marca que combina com a imagem: as de antes de 22/12 foram gravadas com o nome do estúdio. */
export const textoDaMarca = (v: { marked?: boolean; at?: string }, instagram?: string, nome?: string) => (temMarca(v) && !v.marked ? `prévia · ${nome || 'planê'}` : markText(instagram, nome))

/* ---------- Organização automática: ambiente pelo nome do arquivo e render ligado à cena certa ---------- */
const ROOMS: [RegExp, string][] = [
  [/area\s*gourmet|espaco\s*gourmet|gourmet/, 'Área gourmet'],
  [/sala\s*(de\s*)?jantar|jantar/, 'Sala de jantar'],
  [/sala\s*(de\s*)?(estar|tv)|living|estar/, 'Sala de estar'],
  [/home\s*office|escritorio|office/, 'Escritório'],
  [/quarto\s*(do\s*)?casal|suite\s*master|master/, 'Quarto do casal'],
  [/quarto\s*(do\s*|de\s*)?(bebe|crianca|infantil|menin[oa]s?)|infantil|bebe/, 'Quarto infantil'],
  [/suite/, 'Suíte'],
  [/quarto|dormitorio|dorm\b/, 'Quarto'],
  [/lavabo/, 'Lavabo'],
  [/banheiro|banho|wc\b/, 'Banheiro'],
  [/cozinha|kitchen/, 'Cozinha'],
  [/lavanderia|area\s*de\s*servico/, 'Lavanderia'],
  [/varanda|sacada|terraco|balcony/, 'Varanda'],
  [/closet/, 'Closet'],
  [/hall|entrada|recepcao/, 'Hall'],
  [/fachada|facade|frente/, 'Fachada'],
  [/piscina|pool/, 'Piscina'],
  [/jardim|paisagismo|quintal/, 'Jardim'],
  [/garagem/, 'Garagem'],
  [/corredor|circulacao/, 'Corredor'],
  [/vitrine/, 'Vitrine'],
  [/loja|showroom/, 'Loja'],
  [/sala/, 'Sala'],
]
const plain = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[_\-.]+/g, ' ')
/** Ambiente que aparece no nome (do arquivo ou da cena), ou nada. */
export function roomOf(name: string): string | undefined {
  const t = plain(name)
  return ROOMS.find(([re]) => re.test(t))?.[1]
}

/** Ambiente da cena: o escolhido na organização ou o que aparece no nome. */
export const salaDe = (s: ReviewScene, all: ReviewScene[]) => s.room || roomOf(sceneName(s, all)) || ''
// a ordem de quem entra na casa: de fora para dentro, da sala para os quartos
const CAMINHO = ['Fachada', 'Garagem', 'Hall', 'Vitrine', 'Loja', 'Sala', 'Sala de estar', 'Sala de jantar', 'Cozinha', 'Lavabo', 'Escritório', 'Lavanderia', 'Área gourmet', 'Varanda', 'Piscina', 'Jardim', 'Corredor', 'Quarto do casal', 'Suíte', 'Closet', 'Banheiro', 'Quarto infantil', 'Quarto']
export const ordemDaSala = (room: string) => {
  if (!room) return 999
  const k = CAMINHO.indexOf(roomOf(room) ?? '')
  return k < 0 ? 500 : k
}
/** Cenas de uma etapa por ambiente: na ordem que ela conferiu ou, sem isso, como quem entra na casa. Dentro do ambiente, a ordem de envio. */
export function emOrdem(list: ReviewScene[], all: ReviewScene[]): ReviewScene[] {
  if (list.some((s) => stageOf(s) === 'executivo')) return list
  const m = new Map<string, ReviewScene[]>()
  for (const s of list) m.set(salaDe(s, all), [...(m.get(salaDe(s, all)) ?? []), s])
  const conferida = all.some((s) => s.ord && s.item === list[0]?.item)
  return [...m.entries()].sort((a, b) => (conferida ? (a[0] ? 0 : 1) - (b[0] ? 0 : 1) : ordemDaSala(a[0]) - ordemDaSala(b[0]))).flatMap(([, x]) => x)
}
/** "Cozinha 1"; se o ambiente já termina em número, "Quarto 2 · 1". */
export const nomeNaSala = (room: string, n: number) => (/\d$/.test(room) ? `${room} · ${n}` : `${room} ${n}`)

/** Organização por ambiente: nova ordem e nome das cenas de uma etapa. Nome dado à mão continua; os numerados acompanham o ambiente.
 *  O render ligado a uma cena que mudou de nome continua ligado a ela. */
export function organizarCenas(all: ReviewScene[], list: { id: string; room: string }[]): ReviewScene[] {
  const naSala = new Map<string, number>()
  const novas = list.flatMap(({ id, room }) => {
    const s = all.find((x) => x.id === id)
    if (!s) return []
    const antes = sceneName(s, all)
    const auto = antes !== s.name || /^(cena|vista|prancha|imagem) \d+$/i.test(antes) || [s.room, roomOf(antes)].some((r) => !!r && antes.startsWith(r) && /^( ·)? \d+$/.test(antes.slice(r.length)))
    const n = (naSala.get(room) ?? 0) + 1
    naSala.set(room, n)
    return [{ s, antes, nova: { ...s, ord: true, room: room || undefined, name: room && auto ? nomeNaSala(room, n) : s.name } }]
  })
  const ids = new Set(novas.map((x) => x.s.id))
  let k = 0
  return all
    .map((x) => (ids.has(x.id) ? novas[k++].nova : x))
    .map((x) => {
      if (stageOf(x) !== 'renders' || ids.has(x.id)) return x
      const c = novas.find((y) => stageOf(y.s) !== 'renders' && y.s.item === x.item && (x.from ? x.from === y.s.id : x.name.trim().toLowerCase() === y.antes.trim().toLowerCase()))
      return c ? { ...x, from: c.s.id, ...(x.name === c.antes ? { name: c.nova.name, room: c.nova.room } : {}) } : x
    })
}

/** Assinatura leve da imagem (contornos em 32x20) para achar a cena de onde o render saiu. */
export async function imageSig(src: string): Promise<Float32Array | undefined> {
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => {
      const i = new Image()
      i.crossOrigin = 'anonymous'
      i.onload = () => ok(i)
      i.onerror = () => bad(new Error('img'))
      i.src = src
    })
    const W = 32, H = 20
    const c = document.createElement('canvas')
    c.width = W
    c.height = H
    const g = c.getContext('2d', { willReadFrequently: true })
    if (!g) return undefined
    g.drawImage(img, 0, 0, W, H)
    const d = g.getImageData(0, 0, W, H).data
    const L = new Float32Array(W * H)
    for (let i = 0; i < W * H; i++) L[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2]
    const out = new Float32Array(W * H * 2)
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const k = y * W + x
        out[k * 2] = L[k + 1] - L[k - 1]
        out[k * 2 + 1] = L[k + W] - L[k - W]
      }
    let m = 0
    for (const v of out) m += v * v
    m = Math.sqrt(m) || 1
    for (let i = 0; i < out.length; i++) out[i] /= m
    return out
  } catch {
    return undefined
  }
}
export function sigMatch(a?: Float32Array, b?: Float32Array) {
  if (!a || !b || a.length !== b.length) return 0
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]
  return s
}
