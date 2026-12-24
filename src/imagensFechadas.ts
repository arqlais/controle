import type { Data, Extra, Project, ProjectItem, Quote, QuoteItem, ReviewScene } from './types'
import { BOTH, isCombo, shownOptions, today, uid } from './utils'

/* Quantas imagens o cliente fechou em cada projeto: sai do orçamento aprovado e soma os adicionais
   ("+8 imagens | casa térrea"). A profissional pode corrigir o número na demanda. */

const SERVICO = /^(modelagem|modelo|3d|render|renders|renderiza[cç][aã]o|imagem|imagens|extra|extras|adicional|adicionais|planta|plantas|humanizada|humaniza[cç][aã]o|executivo|maquete|tour|360|v[ií]deo|anima[cç][aã]o|ajuste|ajustes|revis[aã]o|corte|cortes|vista|vistas|prancha|pranchas|layout|diurna|noturna|interna|internas|externa|externas|fachada|fachadas|ia|ai|por|para|em|no|na|de|da|do|dos|das|e|com|\+|&|x|\d+)$/i
/** "modelagem", "render 4 imagens", "imagens extras"… é serviço, não um projeto separado do combo. */
export const soServico = (t: string) => t.trim().toLowerCase().replace(/[(),·:-]/g, ' ').split(/\s+/).filter(Boolean).every((w) => SERVICO.test(w))

/** Projetos de um combo: cada item com nome próprio (serviços e itens repetidos não contam). Vazio = um projeto só. */
export function partesDoCombo(p: Project): ProjectItem[] {
  const parts = (p.items ?? []).filter((i) => !i.removed && i.title.trim())
  if (parts.length < 2) return []
  // modelagem + render da mesma demanda são serviços, não projetos: só vira combo quando cada item tem nome próprio
  // serviços e adicionais do pacote ("imagens extras") não contam como projeto do combo
  const nomeados = parts.filter((i) => !soServico(i.title))
  // combo só com projetos de nomes diferentes (itens repetidos, como "10 imagens" duas vezes, são o mesmo projeto)
  return new Set(nomeados.map((i) => i.title.trim().toLowerCase())).size < 2 ? [] : nomeados
}

const limpo = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
const NUM = /(\d+)\s*(?:imagens|imagem|renders?)\b/i
export const quantasImagens = (t: string) => Number(NUM.exec(t)?.[1] ?? 0)

const doItem = (i: QuoteItem, d: Data) => quantasImagens(`${i.detail} ${i.title}`) || (d.settings.services.find((s) => s.id === i.service)?.unit === 'imagem' ? Math.max(0, Math.round(i.quantity || 0)) : 0)
const soma = (l: QuoteItem[], d: Data) => l.reduce((n, i) => n + doItem(i, d), 0)

/** De qual projeto do combo é o adicional: o que tem mais palavras em comum com o nome dele. */
function parteDoExtra(titulo: string, partes: ProjectItem[]) {
  const t = new Set(limpo(titulo).split(' '))
  const nota = partes.map((x) => limpo(x.title).split(' ').filter((w) => w.length > 2 && t.has(w)).length)
  const max = Math.max(0, ...nota)
  return max && nota.filter((n) => n === max).length === 1 ? partes[nota.indexOf(max)].id : undefined
}

/** Imagens dos adicionais já lançados (deste projeto do combo, se for um). */
export function imagensExtras(p: Project, item?: string) {
  const partes = partesDoCombo(p)
  return (p.extras ?? []).reduce((n, x) => {
    const q = quantasImagens(x.title) || (/imagens?|renders?/i.test(x.title) ? Math.round(x.quantity ?? 0) : 0)
    return q && (!item || (x.auto ?? parteDoExtra(x.title, partes)) === item) ? n + q : n
  }, 0)
}

/** O que foi fechado no orçamento desta demanda (as propostas escolhidas) e a proposta deste projeto do combo. */
function fechado(p: Project, d: Data, item?: ProjectItem) {
  const q: Quote | undefined = d.quotes.find((x) => x.projectId === p.id)
  const opcoes = !q ? [] : isCombo(q) && q.chosenOption === BOTH ? shownOptions(q) : q.mode === 'opcoes' ? q.options.filter((o) => o.id === q.chosenOption) : []
  const dele = item && (opcoes.find((x) => limpo(x.name) === limpo(item.title)) ?? opcoes.find((x) => !!limpo(x.name) && (limpo(item.title).includes(limpo(x.name)) || limpo(x.name).includes(limpo(item.title)))))
  return { q, opcoes, dele }
}

const MODELAGEM = /modelag|modelo 3d/
/** Contratou a modelagem? Aí os ajustes nas cenas são livres (dentro do conceito) e, ao aprovar as cenas, o cliente confirma a modelagem. */
export function contratouModelagem(p: Project, d: Data, itemId?: string): boolean {
  const item = itemId ? p.items?.find((i) => i.id === itemId) : undefined
  const nome = (id: string) => d.settings.services.find((s) => s.id === id)?.name ?? ''
  const tem = (l: QuoteItem[]) => l.some((i) => MODELAGEM.test(limpo(`${i.title} ${nome(i.service)}`)))
  const { q, opcoes, dele } = fechado(p, d, item)
  if (item) return MODELAGEM.test(limpo(item.title)) || (dele ? tem(dele.items) : MODELAGEM.test(limpo(nome(p.service))))
  if (q && tem(opcoes.length ? opcoes.flatMap((o) => o.items) : q.mode === 'opcoes' ? [] : q.items)) return true
  return MODELAGEM.test(limpo([p.title, nome(p.service), ...(p.items ?? []).filter((i) => !i.removed).map((i) => i.title)].join(' ')))
}

function doOrcamento(p: Project, d: Data, item?: ProjectItem): number {
  if (item && quantasImagens(item.title)) return quantasImagens(item.title)
  const { q, opcoes, dele } = fechado(p, d, item)
  if (item) return dele ? soma(dele.items, d) : 0
  if (q) return soma(opcoes.length ? opcoes.flatMap((o) => o.items) : q.mode === 'opcoes' ? [] : q.items, d)
  const dosItens = (p.items ?? []).filter((i) => !i.removed).reduce((n, i) => n + quantasImagens(i.title), 0)
  if (dosItens) return dosItens
  return quantasImagens(p.title) || (d.settings.services.find((s) => s.id === p.service)?.unit === 'imagem' ? Math.max(0, Math.round(p.quantity || 0)) : 0)
}

/** Total de imagens fechadas (0 = não sei: o contador não aparece). */
export function imagensFechadas(p: Project, d: Data, itemId?: string): number {
  const item = itemId ? p.items?.find((i) => i.id === itemId) : undefined
  const base = (item ? item.imagens : p.imagens) ?? doOrcamento(p, d, item)
  return base > 0 ? base + imagensExtras(p, itemId) : 0
}

/** Quanto ela cobrou por imagem adicional da última vez (para já vir preenchido). */
export function valorImagemExtra(d: Data): number {
  const l = d.projects.flatMap((p) => (p.extras ?? []).map((x) => ({ n: quantasImagens(x.title) || x.quantity || 0, x }))).filter((y) => y.n > 0 && /imagens?|renders?/i.test(y.x.title) && y.x.value > 0)
  const u = l.sort((a, b) => b.x.date.localeCompare(a.x.date))[0]
  return u ? Math.round((u.x.unitPrice || u.x.value / u.n) * 100) / 100 : 0
}

/** Aprovou mais imagens do que fechou: o adicional entra sozinho, como parcela à parte, e acompanha as respostas
    (sobe, desce ou sai). Depois de pago (ou avisado como pago) não muda mais. Sem valor por imagem conhecido, não lança nada. */
export function comAdicional(p: Project, d: Data): Project {
  if (p.deliveredDate) return p
  const partes = partesDoCombo(p)
  let out = p
  for (const parte of partes.length ? partes : [undefined]) {
    if (parte?.deliveredDate) continue
    const chave = parte?.id ?? 'projeto'
    const livre = (x: Extra) => {
      const y = out.payments.find((z) => z.id === x.paymentId)
      return !!y && !y.paidDate && !y.claimedAt
    }
    const vivo = (out.extras ?? []).find((x) => x.auto === chave && livre(x))
    const sem: Project = vivo ? { ...out, extras: out.extras!.filter((x) => x.id !== vivo.id), payments: out.payments.filter((y) => y.id !== vivo.paymentId) } : out
    const fechadas = imagensFechadas(sem, d, parte?.id)
    const dela = (s: ReviewScene) => !parte || (s.item ?? partes[0].id) === parte.id
    const lista = (p.review ?? []).filter((s) => dela(s) && s.versions.length)
    const etapa = lista.some((s) => s.stage === 'cenas') ? 'cenas' : 'modelagem'
    const n = lista.filter((s) => s.stage === etapa && s.status === 'aprovada').length - fechadas
    const unitario = vivo?.unitPrice || valorImagemExtra(d)
    if (!fechadas || n <= 0 || !unitario) {
      out = sem
      continue
    }
    if (vivo?.quantity === n) continue
    const title = `+${n} ${n === 1 ? 'imagem' : 'imagens'}${parte ? ` | ${parte.title.replace(/\s*\|\s*/g, ' ')}` : ''}`
    const value = Math.round(n * unitario * 100) / 100
    const paymentId = vivo?.paymentId ?? uid()
    const antes = vivo && out.payments.find((y) => y.id === vivo.paymentId)
    out = {
      ...sem,
      extras: [...(sem.extras ?? []), { id: vivo?.id ?? uid(), date: vivo?.date ?? today(), title, value, mode: 'separado', quantity: n, unitPrice: unitario, paymentId, auto: chave }],
      payments: [...sem.payments, { ...(antes ?? { dueDate: p.dueDate || '', paidDate: null, method: 'Pix', on: 'conclusao' as const }), id: paymentId, description: `Adicional · ${title}`, amount: value }],
    }
  }
  return out
}
