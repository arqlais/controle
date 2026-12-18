import type { Client } from './types'
import { fold } from './utils'

/* Orçamento anexado (PDF, print ou texto colado): tira o nº da proposta, a data, o cliente,
   os serviços com valor e o total. Sem IA: lê o que está escrito. A pessoa confere tudo antes de salvar. */

export interface ReadQuote {
  number: number | null
  date: string // aaaa-mm-dd ('' = não achou)
  clientId: string // cliente já cadastrado que aparece no texto
  clientName: string // nome achado no texto (quando não é de ninguém cadastrado)
  title: string
  items: { title: string; price: number }[]
  total: number // total escrito no orçamento (0 = não achou)
}

const MONEY = /R\$\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)/gi
const toNum = (s: string) => Number(s.replace(/\./g, '').replace(',', '.')) || 0
const NOT_ITEM = /(total|investimento|subtotal|desconto|sinal|entrada|saldo|parcela|à vista|a vista|pix|cart[aã]o|valor por|por m²|por imagem|\d+\s*x\s*de|\d+%)/i

/** Texto de um arquivo: PDF (texto do próprio PDF) ou imagem (leitura no aparelho). */
export async function textOfFile(f: File): Promise<string> {
  if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) {
    const { fromPdf } = await import('./contractImport')
    return fromPdf(f)
  }
  if (/^image\//i.test(f.type)) {
    const { textoDaImagem } = await import('./ape/leitura')
    return textoDaImagem(f)
  }
  return f.text()
}

export function readQuote(text: string, clients: Client[]): ReadQuote {
  const lines = text
    .split(/\n+/)
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
  const flat = lines.join(' ')

  // nº da proposta: "proposta nº 175", "orçamento #175", "#175", "nº 175"
  // (um número seguido de "/" é data, não nº)
  const num =
    flat.match(/#\s?(\d{1,5})\b(?![/.]\d)/) ??
    flat.match(/\bn[º°o]\.?\s*(\d{1,5})\b(?![/.]\d)/i) ??
    flat.match(/(?:proposta|or[cç]amento)[^\d#]{0,24}#?\s*(\d{1,5})\b(?![/.]\d)/i)
  const number = num ? Number(num[1]) : null

  const d = flat.match(/\b(\d{1,2})[/.](\d{1,2})[/.](\d{2,4})\b/)
  const date = d ? `${d[3].length === 2 ? `20${d[3]}` : d[3]}-${d[2].padStart(2, '0')}-${d[1].padStart(2, '0')}` : ''

  // cliente: o nome mais longo de quem já está cadastrado que aparece no texto
  const ft = fold(flat)
  const known = clients
    .filter((c) => !c.archived && c.name.trim().length > 2 && ft.includes(fold(c.name)))
    .sort((a, b) => b.name.length - a.name.length)[0]
  // "Para: Fulana", "Cliente: Fulana" (o resto da linha)
  const namedLine = lines.map((l) => l.match(/^(?:[Pp]ara|[Cc]liente|[Nn]ome do cliente|[Nn]ome)\s*:?\s+([A-ZÁÉÍÓÚÂÊÔÃÕÇ][^\d:]{2,60})$/)).find(Boolean)
  const named = namedLine ? [namedLine[0], namedLine[1].trim()] : null

  // serviços: linha com R$ e um nome (o nome pode estar na linha de cima, quando o PDF separa em colunas)
  const items: ReadQuote['items'] = []
  const totals: number[] = []
  let pending = ''
  for (const line of lines) {
    const values = [...line.matchAll(MONEY)].map((m) => toNum(m[1]))
    if (!values.length) {
      pending = line
      continue
    }
    const label = line
      .replace(MONEY, ' ')
      .replace(/^[\s\d.)•–—-]+/, '')
      .replace(/[\s:–—-]+$/, '')
      .trim()
    const name = label.length >= 3 ? label : pending
    pending = ''
    if (/total|investimento/i.test(name)) totals.push(values[values.length - 1])
    else if (name && !NOT_ITEM.test(name) && name.length <= 140) items.push({ title: name.charAt(0).toUpperCase() + name.slice(1), price: values[values.length - 1] })
  }
  const all = [...flat.matchAll(MONEY)].map((m) => toNum(m[1]))
  const total = totals.length ? totals[totals.length - 1] : items.length ? 0 : Math.max(0, ...all)
  const title = (lines.find((l) => /(projeto|renders?|imagens?|interiores|executivo|reforma|apartamento|casa)\b/i.test(l) && !/R\$\s*\d/i.test(l) && l.length <= 80) ?? '').replace(/\s+(valor|valores|pre[cç]o)$/i, '')
  return { number, date, clientId: known?.id ?? '', clientName: known ? '' : (named?.[1] ?? ''), title, items, total }
}
