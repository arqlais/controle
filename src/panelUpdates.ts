import { CLOUD, supabase } from './cloud'
import { lowerKeepRS, money, projectPaid, projectTotal, today } from './utils'
import type { Client, Data, Project, ReviewScene } from './types'

/* Atualizações importantes do painel do cliente: sinal recebido, prévia para aprovar, hora do saldo
   e arquivos liberados. Cada uma vira uma mensagem pronta de WhatsApp (para a profissional mandar)
   e um e-mail para o cliente que cadastrou o e-mail no painel. */

export type PanelEventKind = 'sinal' | 'previa' | 'saldo' | 'entrega'
export interface PanelEvent {
  key: string
  kind: PanelEventKind
  project: Project
  label: string
  amount?: number
  avaliar?: boolean // entrega do último projeto e o cliente nunca avaliou: só aí pede a avaliação
}

const ORDER: PanelEventKind[] = ['sinal', 'previa', 'saldo', 'entrega']
export const EVENT_LABEL: Record<PanelEventKind, string> = {
  sinal: 'sinal recebido · pedir as informações',
  previa: 'prévia para aprovar',
  saldo: 'aprovou · falta o restante',
  entrega: 'arquivos liberados',
}

/** O que já aconteceu em cada demanda que aparece no painel (do mais antigo para o mais recente). */
export function panelEvents(d: Pick<Data, 'projects' | 'avaliacoes'>, c: Client): PanelEvent[] {
  const hidden = new Set(c.panel?.hideProjects ?? [])
  const out: PanelEvent[] = []
  for (const p of d.projects.filter((x) => x.clientId === c.id && !hidden.has(x.id) && x.status !== 'cancelado')) {
    const pays = [...p.payments].sort((a, b) => (a.dueDate || '').localeCompare(b.dueDate || ''))
    const due = Math.max(0, projectTotal(p) - projectPaid(p))
    const rv = (p.review ?? []).filter((x) => x.versions.length)
    const finais = rv.filter((x) => (x.stage ?? 'renders') !== 'cenas' && x.status !== 'descartada')
    const aprovou = finais.length > 0 && finais.every((x) => x.status === 'aprovada')
    if (pays[0]?.paidDate && !p.deliveredDate) out.push({ key: `sinal:${p.id}`, kind: 'sinal', project: p, label: EVENT_LABEL.sinal })
    const sent = rv.filter((x) => x.status === 'enviada')
    if (sent.length) {
      const day = sent.map((x) => x.versions[x.versions.length - 1].at.slice(0, 10)).sort().pop()
      out.push({ key: `previa:${p.id}:${day}`, kind: 'previa', project: p, label: EVENT_LABEL.previa })
    }
    if ((aprovou || p.deliveredDate) && due > 0.5) out.push({ key: `saldo:${p.id}`, kind: 'saldo', project: p, label: EVENT_LABEL.saldo, amount: due })
    if ((p.finalLink?.trim() || p.deliveredDate) && due <= 0.5) out.push({ key: `entrega:${p.id}`, kind: 'entrega', project: p, label: EVENT_LABEL.entrega })
  }
  // avaliação: uma vez só, quando tudo do cliente foi entregue e pago, e se ele nunca avaliou
  const meus = d.projects.filter((x) => x.clientId === c.id && x.status !== 'cancelado')
  const nome = c.name.trim().toLowerCase()
  const jaAvaliou = meus.some((x) => x.avaliacao?.stars || x.avaliacao?.at || x.avaliacao?.dispensada) || (d.avaliacoes ?? []).some((a) => (a.name ?? '').trim().toLowerCase() === nome)
  const tudo = meus.length > 0 && meus.every((x) => (x.deliveredDate || x.finalLink?.trim()) && projectTotal(x) - projectPaid(x) <= 0.5)
  if (tudo && !jaAvaliou) out.forEach((e) => { if (e.kind === 'entrega') e.avaliar = true })
  return out
}

/** O momento atual (o mais adiantado) para a mensagem pronta. */
export const currentEvent = (list: PanelEvent[]) => {
  // entrega antiga não vira mensagem enquanto há projeto em andamento (só a das últimas duas semanas)
  const limite = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10)
  const vivos = list.some((e) => !e.project.deliveredDate)
  const uteis = vivos ? list.filter((e) => e.kind !== 'entrega' || (e.project.deliveredDate ?? '') >= limite) : list
  return [...uteis].sort((a, b) => ORDER.indexOf(b.kind) - ORDER.indexOf(a.kind))[0]
}

/** O nome do projeto na conversa: no combo, a parte das imagens que esperam resposta ("reforma térreo | joyce" vira "joyce"). */
function nomeNaConversa(p: Project, cenas: ReviewScene[]) {
  const ids = new Set(cenas.map((s) => s.item))
  const parte = ids.size === 1 && cenas[0].item ? p.items?.find((i) => i.id === cenas[0].item) : undefined
  return (parte ? parte.title.split('|').pop()! : p.title).trim()
}
const esperandoCliente = (p: Project) => (p.review ?? []).filter((s) => s.status === 'enviada' && s.versions.length)
const ateQuando = (cenas: ReviewScene[]) => cenas.map((s) => s.due ?? '').filter(Boolean).sort()[0]

/** Mensagem das imagens para aprovar (ou o lembrete): no jeito da Laís, em minúsculas e leve. */
export function mensagemImagens(p: Project, clientName: string, link: string, lembrar = false, cenas = esperandoCliente(p)) {
  const nome = clientName.trim().split(' ')[0]
  const n = cenas.length
  const ate = ateQuando(cenas)
  const pj = nomeNaConversa(p, cenas)
  const o = lembrar
    ? `passando para lembrar ${n === 1 ? 'da imagem' : n ? `das ${n} imagens` : 'das imagens'} de *${pj}* no seu painel. é rapidinho: é só aprovar ou tocar na imagem para marcar o que quer ajustar ☺️`
    : `as imagens de *${pj}* já estão no seu painel! ${n > 1 ? `são ${n} para você ver com calma: ` : ''}é só aprovar ou tocar na imagem para marcar o que quer ajustar ☺️`
  const prazo = ate && ate >= today() ? `\n\nconsegue me retornar até *${ate.slice(8, 10)}/${ate.slice(5, 7)}*? assim a gente segue no prazo 💗` : lembrar ? '\n\nassim que você me retornar, a gente segue 💗' : ''
  return lowerKeepRS(`oii${nome ? `, ${nome}` : ''}, tudo bem? ✨\n\n${o}${prazo}\n\n${link}`)
}

/** Pediu ajustes, mas ainda não escolheu quais imagens quer: pede a escolha. */
export function mensagemEscolher(clientName: string, link: string, fechadas: number, escolhidas: number) {
  const nome = clientName.trim().split(' ')[0]
  return lowerKeepRS(`oii${nome ? `, ${nome}` : ''}, tudo bem? ✨\n\nrecebi os seus ajustes! agora só falta me contar quais imagens você quer no final 🥰 seu pacote tem *${fechadas} ${fechadas === 1 ? 'imagem' : 'imagens'}*${escolhidas ? ` e você já escolheu *${escolhidas}*` : ''}.\n\né só abrir o painel e, nas que você quer, tocar em “quero esta, com os ajustes” ou em “aprovar”. o que você já marcou continua anotado ☺️\n\n${link}`)
}

/** Resposta aos apontamentos do cliente: cada ponto que ele marcou, com a resposta logo embaixo. */
export function mensagemResposta(clientName: string, link: string, cenas: { nome: string; pontos: { texto: string; resposta?: string }[] }[]) {
  const nome = clientName.trim().split(' ')[0]
  const blocos = cenas.map((c) => `*${c.nome}*\n${c.pontos.map((x, i) => `${c.pontos.length > 1 ? `${i + 1}. ` : ''}_“${x.texto.trim()}”_${x.resposta?.trim() ? `\n${x.resposta.trim()}` : ''}`).join('\n\n')}`)
  return lowerKeepRS(`oii${nome ? `, ${nome}` : ''}, tudo bem? ✨\n\nvi os seus apontamentos:\n\n${blocos.join('\n\n')}\n\n${link}`)
}

/** Mensagem pronta de WhatsApp para o momento (emojis só aqui, na conversa). */
export function eventMessage(e: PanelEvent, clientName: string, link: string) {
  if (e.kind === 'previa') return mensagemImagens(e.project, clientName, link)
  const nome = clientName.trim().split(' ')[0] || ''
  const oi = `oii${nome ? `, ${nome}` : ''}, tudo bem?`
  const pj = `*${e.project.title}*`
  const t =
    e.kind === 'sinal'
      ? `${oi} ✨\n\nsinal recebido, obrigada! 💗 para eu começar ${pj}, me manda por aqui as informações e os arquivos (plantas, medidas e referências)?\n\ntudo do projeto fica no seu painel:\n${link}`
      : e.kind === 'saldo'
        ? `${oi} ✨\n\nque bom que você aprovou 🥰 para eu liberar os arquivos finais de ${pj}, falta o pagamento de *${money(e.amount ?? 0)}*. dá para pagar pelo pix direto no painel e, assim que eu confirmar, o link dos arquivos aparece lá:\n${link}`
        : !e.avaliar
          ? `${oi} ✨\n\nseus arquivos finais de ${pj} estão liberados 🎉 estão no seu painel:\n${link}`
          : `${oi} ✨\n\nseus arquivos finais de ${pj} estão liberados 🎉 estão no seu painel, e lá também dá para me contar como foi (leva menos de um minuto, me ajuda muito 💗):\n${link}`
  return lowerKeepRS(t)
}

/** Manda o e-mail do momento para o cliente (só para o e-mail que ele mesmo cadastrou no painel). */
export async function sendPanelMail(o: { to: string; painel: string; evento: PanelEventKind; ref: string; nome: string; studio: string; titulo: string; valor?: number; link: string; avaliar?: boolean }) {
  if (!CLOUD || !supabase) return false
  const { data, error } = await supabase.functions.invoke('avisos', { body: { tipo: 'painel-aviso', ...o } })
  return !error && !!(data as { ok?: boolean } | null)?.ok
}

export interface EmailEnviado {
  evento: PanelEventKind
  key: string // o mesmo `key` do acontecimento
  para?: string // só nos que você mandou pelo botão
  at: string
}
/** E-mails que já saíram para o cliente deste painel, do mais novo para o mais antigo (null = não deu para ler). */
export async function emailsDoPainel(painel: string): Promise<EmailEnviado[] | null> {
  if (!CLOUD || !supabase) return []
  try {
    const { data, error } = await supabase.functions.invoke('avisos', { body: { tipo: 'painel-emails', painel } })
    const l = (data as { emails?: { evento: PanelEventKind; ref: string; at: string }[] } | null)?.emails
    if (error || !l) return null
    return l.filter((x) => EVENT_LABEL[x.evento]).map((x) => {
      const [key, para] = x.ref.split('|')
      return { evento: x.evento, key, para, at: x.at }
    })
  } catch {
    return null
  }
}

/** E-mails que os clientes cadastraram nos painéis (registro do servidor, o mais novo de cada painel). */
export async function cadastrosDoPainel(): Promise<{ painel: string; mail: string }[]> {
  if (!CLOUD || !supabase) return []
  try {
    const { data } = await supabase.functions.invoke('avisos', { body: { tipo: 'painel-cadastros' } })
    return (data as { cadastros?: { painel: string; mail: string }[] } | null)?.cadastros ?? []
  } catch {
    return []
  }
}
