import type { Client, ClientPanel, Data } from './types'

/* Clientes duplicados (ex.: "Natasha Vieia" e "Natasha Vieira"): acha nomes quase iguais
   e junta os dois num só, levando orçamentos, demandas e anotações. */

export const normName = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()

function distance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0]
    row[0] = i
    for (let j = 1; j <= b.length; j++) {
      const cur = row[j]
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1))
      prev = cur
    }
  }
  return row[b.length]
}

/** Mesmo nome com um erro de digitação (Vieia × Vieira), sem acento ou com espaço a mais. */
export function similarName(a: string, b: string) {
  const x = normName(a)
  const y = normName(b)
  if (!x || !y) return false
  if (x === y) return true
  const wa = x.split(' ')
  const wb = y.split(' ')
  // precisa ter nome e sobrenome parecidos, não só o primeiro nome
  if (wa.length < 2 || wb.length < 2 || wa[0] !== wb[0]) return false
  const min = Math.min(x.length, y.length)
  return distance(x, y) <= (min >= 12 ? 2 : 1)
}

/** Pares de clientes que parecem a mesma pessoa. */
export function duplicatePairs(clients: Client[]): [Client, Client][] {
  const list = clients.filter((c) => !c.archived)
  const pairs: [Client, Client][] = []
  for (let i = 0; i < list.length; i++)
    for (let j = i + 1; j < list.length; j++) if (similarName(list[i].name, list[j].name)) pairs.push([list[i], list[j]])
  return pairs
}

const joinPanels = (a: ClientPanel, b: ClientPanel): ClientPanel => {
  const ids = (x?: string[], y?: string[]) => [...new Set([...(x ?? []), ...(y ?? [])])]
  return {
    ...a,
    contracts: ids(a.contracts, b.contracts),
    docs: ids(a.docs, b.docs),
    hideProjects: ids(a.hideProjects, b.hideProjects),
    files: [...(a.files ?? []), ...(b.files ?? []).filter((f) => !(a.files ?? []).some((x) => x.id === f.id))],
    links: [...(a.links ?? []), ...(b.links ?? []).filter((l) => !(a.links ?? []).some((x) => x.url === l.url))],
    notifyEmail: a.notifyEmail ?? b.notifyEmail,
    acessos: ids(a.acessos, b.acessos),
    semAcesso: ids(a.semAcesso, b.semAcesso),
  }
}

/** Junta `dropId` em `keepId`: tudo do outro vem para este, e o outro é apagado. */
export function mergeClients(data: Data, keepId: string, dropId: string, name?: string): Data {
  const keep = data.clients.find((c) => c.id === keepId)
  const drop = data.clients.find((c) => c.id === dropId)
  if (!keep || !drop || keep.id === drop.id) return data
  const fill = <K extends keyof Client>(k: K) => ((keep[k] as unknown as string)?.trim?.() ? keep[k] : drop[k])
  // o que só o outro cadastro tem (endereço, dados de faturamento…) completa este
  const vazio = (v: unknown) => v === undefined || v === null || v === ''
  const extra = Object.fromEntries(Object.entries(drop).filter(([k]) => vazio(keep[k as keyof Client]))) as Partial<Client>
  const merged: Client = {
    ...keep,
    ...extra,
    name: name?.trim() || keep.name,
    company: fill('company'),
    email: fill('email'),
    phone: fill('phone'),
    instagram: fill('instagram'),
    city: fill('city'),
    document: fill('document'),
    origin: fill('origin'),
    notes: [keep.notes, drop.notes].map((n) => n.trim()).filter(Boolean).filter((n, i, a) => a.indexOf(n) === i).join('\n'),
    favorite: keep.favorite || drop.favorite,
    history: [...keep.history, ...drop.history].sort((a, b) => (a.date < b.date ? 1 : -1)),
    createdAt: keep.createdAt < drop.createdAt ? keep.createdAt : drop.createdAt,
    // painel: fica o deste cadastro com o que o outro tinha a mais; se só o outro tinha, ele vem inteiro (o link continua o mesmo)
    ...(keep.panel?.enabled && drop.panel ? { panel: joinPanels(keep.panel, drop.panel) } : keep.panel?.enabled ? {} : drop.panel ? { panel: drop.panel } : {}),
    contractData: keep.contractData ?? drop.contractData,
    dataLink: keep.dataLink ?? drop.dataLink,
    partner: keep.partner ?? drop.partner,
  }
  const move = <T extends { clientId?: string }>(list: T[] | undefined) => list?.map((x) => (x.clientId === dropId ? { ...x, clientId: keepId } : x))
  return {
    ...data,
    clients: data.clients.filter((c) => c.id !== dropId).map((c) => (c.id === keepId ? merged : c)),
    projects: move(data.projects)!,
    quotes: move(data.quotes)!,
    contracts: move(data.contracts) ?? [],
    briefings: move(data.briefings),
    docs: move(data.docs),
    events: move(data.events)!,
    ...(data.arts ? { arts: move(data.arts) } : {}),
    notices: move(data.notices)?.map((n) => (n.link === `clientes/${dropId}` ? { ...n, link: `clientes/${keepId}` } : n)),
    deleted: [...(data.deleted ?? []), dropId].slice(-1500), // não volta por outro aparelho com a versão antiga
  }
}
