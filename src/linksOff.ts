import type { Client, Data } from './types'

/* Links públicos do que foi excluído saem do ar junto. Ficam de pé só os que são prova do combinado:
   proposta já aprovada e contrato já assinado (o cliente guarda o link da cópia dele). */

type Links = Pick<Data, 'clients' | 'projects' | 'quotes' | 'briefings' | 'contracts'>
export interface LinksOff {
  paineis: string[]
  portais: string[]
  propostas: string[]
  briefings: string[]
  dados: string[]
  contratos: string[]
}

/** Quais links deixam de valer quando este item é excluído. */
export function linksDe(d: Links, c: string, id: string): LinksOff {
  const client = c === 'clients' ? d.clients.find((x) => x.id === id) : undefined
  const doItem = (col: string, x: { id: string; clientId: string }) => (client ? x.clientId === id : c === col && x.id === id)
  const sim = (l: (string | undefined)[]) => l.filter((x): x is string => !!x)
  return {
    paineis: sim([client?.panel?.token]),
    portais: sim(d.projects.filter((p) => doItem('projects', p)).map((p) => p.portal?.token)),
    propostas: sim(d.quotes.filter((q) => doItem('quotes', q) && q.status !== 'aprovado' && !q.clientApproval).map((q) => q.shareToken)),
    briefings: client ? (d.briefings ?? []).filter((b) => b.clientId === id && !b.answeredAt).map((b) => b.id) : [],
    dados: sim([client?.dataLink?.status === 'enviado' ? client.dataLink.id : undefined]),
    contratos: sim(c === 'contracts' ? (d.contracts ?? []).filter((x) => x.id === id && !x.sign && x.status !== 'assinado').map((x) => x.signToken) : []),
  }
}

/** Tira do ar (sem travar a tela; se estiver sem internet, o que não saiu fica para tirar à mão). */
export async function tirarLinks(l: LinksOff, userId: string) {
  const jobs: Promise<unknown>[] = []
  if (l.paineis.length) jobs.push(import('./clientPanel').then((m) => Promise.all(l.paineis.map((t) => m.unpublishPanel(userId, t)))))
  if (l.portais.length) jobs.push(import('./studioApi').then((m) => Promise.all(l.portais.map((t) => m.unpublishPortal(t, userId)))))
  if (l.propostas.length) jobs.push(import('./proposalLink').then((m) => Promise.all(l.propostas.map((t) => m.unpublishProposal(userId, t)))))
  if (l.briefings.length) jobs.push(import('./briefingApi').then((m) => Promise.all(l.briefings.map((t) => m.deleteBriefingLink(t, userId)))))
  if (l.dados.length) jobs.push(import('./contractData').then((m) => Promise.all(l.dados.map((t) => m.cancelDataLink(t, userId)))))
  if (l.contratos.length) jobs.push(import('./contractSign').then((m) => Promise.all(l.contratos.map((t) => m.unpublishSign(t, userId)))))
  await Promise.allSettled(jobs)
}

/** Dois cadastros viraram um: o painel que sobrou (de quem foi juntado) sai do ar. */
export const painelQueSobra = (keep: Client, drop: Client) => (keep.panel?.token && drop.panel?.token && keep.panel.token !== drop.panel.token ? drop.panel.token : '')
