// planê.apê: loja (pedido com CPF, Pix na página, cartão no Asaas), entrega com marca de licença, bônus de 7 dias,
// plataforma do apê, recuperação de compras, reembolso e leitura automática dos orçamentos.
// Importado pelo index.ts da função "pagamentos". O preço nunca vem do navegador.

import { PDFDocument, StandardFonts, rgb, degrees } from 'npm:pdf-lib@1.17.1'
import { unzipSync } from 'npm:fflate@0.8.2'
import { makeConta } from './conta.ts'
import { frenteDoId, marcaDe } from './emails.ts'
import { BELEZA_ARQUIVOS, BELEZA_KITS } from './catalogo-beleza.ts'
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2'

type J = Record<string, any>
export interface Deps {
  db: SupabaseClient
  asaas: (path: string, init?: RequestInit) => Promise<J>
  json: (body: unknown, status?: number) => Response
  site: string
  env: (k: string, d?: string) => string
}

/* ===== preços (mesmas regras de src/ape/model.ts) ===== */
const PIX_PCT = 5
const TERMOS_VERSAO = '2026-11-07b'
const BONUS_DIAS = 7
const KIT_PLATAFORMA_MESES = 1
const ARQ: Record<string, [string, number]> = {
  compra: ['Guia de compra do imóvel', 19.9],
  financiamento: ['Guia do financiamento e dos seguros', 16.9],
  'planilha-compra': ['Planilha de custos da compra', 19.9],
  decorado: ['Checklist da visita e documentos', 12.9],
  checklist: ['Checklist de vistoria', 19.9],
  planilha: ['Planilha de obra e compras', 24.9],
  guia: ['Guia de orçamentos', 14.9],
  medidas: ['Guia de medidas', 16.9],
  entregas: ['Checklist de entregas da obra', 12.9],
  enxoval: ['Planilha do enxoval', 14.9],
  mudanca: ['Lista da mudança', 12.9],
  planner: ['Planner de decoração', 17.9],
  pedras: ['Guia das pedras para bancada', 16.9],
  pisos: ['Guia de pisos e revestimentos', 16.9],
  marcenaria: ['Guia da marcenaria planejada', 16.9],
  banheiro: ['Guia de louças, metais e box', 14.9],
  cozinha: ['Guia da cozinha e dos eletros', 14.9],
  iluminacao: ['Guia de iluminação', 14.9],
  eletrica: ['Guia de tomadas e elétrica', 12.9],
  tintas: ['Guia de tintas e paredes', 12.9],
  gesso: ['Guia de gesso, forro e sancas', 12.9],
  ar: ['Guia do ar-condicionado', 12.9],
  cortinas: ['Guia de cortinas e persianas', 12.9],
  seguranca: ['Guia de segurança e proteção do apê', 12.9],
}
/* outras frentes da planê (mesma loja): planê.arquivos e planê.arq. Começam ligados (os arquivos sobem pelo GitHub, etapa "importar"). */
const EXTRAS: Record<string, [string, number, boolean]> = {
  'beleza-fim-de-ano': ['Kit avisos de fim de ano', 19.9, true],
  'beleza-precos': ['Tabela de preços editável', 14.9, true],
  'beleza-anamnese': ['Fichas de anamnese', 19.9, true],
  'beleza-termo': ['Termo de consentimento e uso de imagem', 12.9, true],
  'beleza-vale': ['Vale-presente e cartão fidelidade', 12.9, true],
  'beleza-caixa': ['Planilha de agenda e caixa', 17.9, true],
  'free-proposta': ['Modelo de proposta', 19.9, true],
  'free-contrato': ['Modelo de contrato de prestação de serviço', 24.9, true],
  'free-briefing': ['Briefing para o cliente preencher', 12.9, true],
  'free-preco-hora': ['Calculadora de preço por hora', 16.9, true],
  'arq-proposta': ['Proposta de projeto de interiores', 24.9, true],
  'arq-contrato': ['Contrato de projeto de interiores', 29.9, true],
  'arq-briefing': ['Briefing residencial', 14.9, true],
  'arq-levantamento': ['Checklist de levantamento', 12.9, true],
  'arq-honorarios': ['Calculadora de honorários', 19.9, true],
  'arq-manual': ['Manual do cliente', 19.9, true],
}
const KIT_ARQ = { id: 'kit-arq-primeiro', nome: 'Kit primeiro cliente', pct: 30, combo: ['arq-proposta', 'arq-contrato', 'arq-briefing', 'arq-manual'], frente: 'arq' }
const KIT_BELEZA = { id: 'kit-beleza', nome: 'Kit atendimento completo', pct: 30, combo: ['beleza-anamnese', 'beleza-termo', 'beleza-precos', 'beleza-vale'], frente: 'arquivos' }
// catálogo de beleza (gerado junto com src/ape/catalogo-beleza.ts)
for (const [id, [nome, preco]] of Object.entries(BELEZA_ARQUIVOS)) if (!EXTRAS[id]) EXTRAS[id] = [nome, preco, true]
const KITS_EXTRAS = [KIT_ARQ, KIT_BELEZA, ...BELEZA_KITS]
/* cupons (painel → produtos e preços); sem nenhum salvo, vale o de lançamento das vitrines novas. Mesma regra de src/ape/model.ts */
type Cupom = { codigo: string; pct: number; ate?: string; frentes?: string[]; ativo?: boolean }
// o cupom de lançamento saiu (não vale mais, mesmo se ficou salvo no painel)
const CUPONS_PADRAO: Cupom[] = []
const CUPONS_FORA = ['LANCAMENTO']
// cupom exclusivo de quem pagou o sinal da vistoria da RDL: RDL + 6 primeiros caracteres da reserva
const CUPOM_RDL = /^RDL[0-9A-F]{6}$/
function acharCupom(cupons: Cupom[], codigo: string): Cupom | null {
  const hoje = new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)
  const c = cupons.find((x) => x.ativo !== false && !CUPONS_FORA.includes(String(x.codigo).trim().toUpperCase()) && String(x.codigo).trim().toUpperCase() === codigo.trim().toUpperCase())
  if (!c || !(Number(c.pct) > 0) || Number(c.pct) > 50) return null
  return c.ate && hoje > c.ate ? null : { ...c, pct: Number(c.pct) }
}
const ESCOLHAS = ['pedras', 'pisos', 'marcenaria', 'banheiro', 'cozinha', 'iluminacao', 'eletrica', 'tintas', 'gesso', 'ar', 'cortinas', 'seguranca']
const PLATAFORMA_PRECO = 89.9
const JUROS_PCT = 2.99
/** Crédito: o preço já leva o acréscimo (cobre as taxas do cartão) e parcela sem juros até semJurosMax,
 *  parcela mínima de R$ 5. Mesma conta do site. */
const CARTAO_PCT = 10
const SEM_JUROS_MAX = 6
/** Mesmas taxas e a mesma conta do site (src/ape/model.ts): o crédito nunca deixa menos que o Pix. */
const TAXA_CARTAO = { avista: 2.99, ate6: 3.49, ate12: 3.99, fixo: 0.49, antecipacao: 1.99, pix: 1.99 }
const custoCartaoPct = (n: number) => (n <= 1 ? TAXA_CARTAO.avista : n <= 6 ? TAXA_CARTAO.ate6 : TAXA_CARTAO.ate12) + TAXA_CARTAO.antecipacao * (n <= 1 ? 1 : (n + 1) / 2)
function precoCartao(pix: number, pct: number, n: number) {
  if (pix <= 0) return 0
  const minimo = (pix - TAXA_CARTAO.pix + TAXA_CARTAO.fixo) / (1 - custoCartaoPct(n) / 100)
  const c = (v: number) => Math.round(v * 100) / 100
  return c(Math.ceil(c(Math.max(pix * (1 + pct / 100), minimo)) + 0.1) - 0.1)
}
function parcelar(total: number, n: number, semJurosMax: number) {
  if (n <= 1) return { n: 1, parcela: c2(total), total: c2(total) }
  if (n > semJurosMax) return null
  const parcela = c2(total / n)
  return parcela < 5 ? null : { n, parcela, total: c2(total) }
}
const KITS: Record<string, [string, number, string[]]> = {
  'kit-compra': ['Kit vou comprar', 35, ['compra', 'financiamento', 'planilha-compra', 'decorado']],
  'kit-chaves': ['Kit chaves na mão', 23, ['checklist', 'entregas', 'mudanca']],
  'kit-obra': ['Kit obra sem susto', 29, ['planilha', 'guia', 'medidas']],
  'kit-completo': ['Kit completo', 63, ['compra', 'financiamento', 'planilha-compra', 'decorado', 'checklist', 'planilha', 'guia', 'medidas', 'entregas', 'enxoval', 'mudanca', 'planner', ...ESCOLHAS]],
  'kit-escolhas': ['Kit escolhas da obra', 45, ESCOLHAS],
}
const c2 = (n: number) => Math.round(n * 100) / 100
const reais = (v: unknown) => {
  const n = parseFloat(String(v ?? '').replace(/[^\d,.]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}
export const precoKit = (soma: number, pct: number) => c2(Math.max(0.9, Math.floor(soma * (1 - pct / 100) - 0.9 + 1e-9) + 0.9))
type Item = { id: string; nome: string; preco: number; cat: string; combo: string[]; frente?: string }
/** Estilos dos arquivos (o criativo é o arquivo sem sufixo; os outros terminam em "--<estilo>"). */
export const ESTILOS = ['delicado', 'criativo', 'minimalista', 'elegante'] as const
const estiloDe = (id: string) => { const m = id.match(/^(.*)--(delicado|criativo|minimalista|elegante)$/); return m ? { base: m[1], estilo: m[2] } : { base: id, estilo: '' } }
/** Presente do 8º dia das lojas de arquivos (arte exclusiva, não está à venda). */
export const PRESENTE_NOME = 'Presente · Planner 2027 do seu negócio'
const PARTES: Record<string, string> = { stories: 'stories', feed: 'feed', 'cartoes-a6': 'cartões A6' }

const REVISAO_PADRAO = ['arquivos', 'arq']

export function makeApe({ db, asaas, json, site, env }: Deps) {

  async function loja() {
    const { data } = await db.from('ape_ajustes').select('data').eq('id', 1).maybeSingle()
    const a = (data?.data ?? {}) as J
    const map: Record<string, Item> = {}
    let saved = Number(a.lojaV ?? 0) >= 7 && Array.isArray(a.produtos) ? (a.produtos as J[]) : null
    if (saved && Number(a.lojaV ?? 0) < 8) {
      // loja v8 (igual ao site): plataforma a R$ 89,90, kit completo com todos os arquivos e os arquivos novos
      saved = saved.map((p) => (p.id === 'plataforma' ? { ...p, preco: PLATAFORMA_PRECO } : p.id === 'kit-completo' ? { ...p, combo: KITS['kit-completo'][2], kitPct: KITS['kit-completo'][1] } : p))
      for (const id of ESCOLHAS) if (!saved.some((p) => p.id === id)) saved.push({ id, nome: ARQ[id][0], preco: ARQ[id][1], cat: 'arquivos', ativo: true })
      if (!saved.some((p) => p.id === 'kit-escolhas')) saved.push({ id: 'kit-escolhas', nome: KITS['kit-escolhas'][0], cat: 'combos', ativo: true, combo: ESCOLHAS, kitPct: KITS['kit-escolhas'][1], preco: 0 })
    }
    if (saved) {
      // produtos das outras frentes que o painel ainda não salvou (loja v9): entram com o padrão
      for (const [id, [nome, preco, ativo]] of Object.entries(EXTRAS)) if (!saved.some((p) => p.id === id)) saved.push({ id, nome, preco, cat: 'arquivos', ativo, frente: frenteDoId(id) })
      for (const k of KITS_EXTRAS) if (!saved.some((p) => p.id === k.id)) saved.push({ id: k.id, nome: k.nome, cat: 'combos', ativo: true, combo: k.combo, kitPct: k.pct, preco: 0, frente: k.frente })
      for (const p of saved) if (p.ativo !== false && ['arquivos', 'combos', 'plataforma'].includes(p.cat ?? 'arquivos')) map[p.id] = { id: p.id, nome: String(p.nome), preco: reais(p.preco), cat: p.cat ?? 'arquivos', combo: Array.isArray(p.combo) ? p.combo.map(String) : [], frente: p.frente || frenteDoId(String(p.id)) }
      // kit com % de desconto: o preço sai da soma dos arquivos (igual ao site)
      for (const p of saved) if (map[p.id] && p.cat === 'combos' && Number(p.kitPct) > 0) map[p.id].preco = precoKit(map[p.id].combo.reduce((t, id) => t + (map[id]?.cat === 'arquivos' ? map[id].preco : reais(saved.find((x) => x.id === id)?.preco)), 0), Number(p.kitPct))
    } else {
      for (const [id, [nome, preco]] of Object.entries(ARQ)) map[id] = { id, nome, preco, cat: 'arquivos', combo: [] }
      for (const [id, [nome, pct, combo]] of Object.entries(KITS)) map[id] = { id, nome, preco: precoKit(combo.reduce((t, x) => t + ARQ[x][1], 0), pct), cat: 'combos', combo }
      map.plataforma = { id: 'plataforma', nome: 'Plataforma do apê (12 meses)', preco: PLATAFORMA_PRECO, cat: 'plataforma', combo: [] }
      for (const [id, [nome, preco, ativo]] of Object.entries(EXTRAS)) if (ativo) map[id] = { id, nome, preco, cat: 'arquivos', combo: [], frente: frenteDoId(id) }
      for (const k of KITS_EXTRAS) map[k.id] = { id: k.id, nome: k.nome, preco: precoKit(k.combo.reduce((t, x) => t + (EXTRAS[x]?.[1] ?? 0), 0), k.pct), cat: 'combos', combo: k.combo, frente: k.frente }
    }
    // cada estilo é um produto à parte (mesmo preço): "<id>--<estilo>"; kits no estilo levam os arquivos no mesmo estilo
    for (const it of Object.values(map)) {
      if (!['arquivos', 'combos'].includes(it.cat) || !['arquivos', 'arq'].includes(it.frente || frenteDoId(it.id))) continue
      for (const e of ESTILOS) map[`${it.id}--${e}`] = { ...it, id: `${it.id}--${e}`, nome: `${it.nome} · ${e}`, combo: it.combo.map((c) => `${c}--${e}`) }
    }
    const canva: Record<string, string> = a.canva && typeof a.canva === 'object' ? a.canva : {}
    // o preço da tabela é o do Pix (sem desconto em cima); o crédito leva o acréscimo e parcela sem juros
    const pixPct = 0
    const cartaoPct = a.cartaoPct != null && Number.isFinite(Number(a.cartaoPct)) ? Math.min(30, Math.max(0, Number(a.cartaoPct))) : CARTAO_PCT
    const semJurosMax = a.semJurosMax != null && Number.isFinite(Number(a.semJurosMax)) ? Math.min(12, Math.max(1, Math.floor(Number(a.semJurosMax)))) : SEM_JUROS_MAX
    const cupons: Cupom[] = (Array.isArray(a.cupons) ? a.cupons : CUPONS_PADRAO).map((c: Cupom) => (c.codigo === 'LANCAMENTO' && c.pct === 15 ? { ...c, pct: 10 } : c))
    // lojas em revisão: vendem normalmente, mas os arquivos só abrem quando a dona libera (padrão: arquivos e arq em revisão)
    const revisao: string[] = Array.isArray(a.revisao) ? a.revisao.map(String) : REVISAO_PADRAO
    return { map, pixPct, cartaoPct, semJurosMax, cupons, canva, revisao }
  }
  /** Frentes do pedido que ainda estão em revisão (arquivos seguram até a dona liberar). */
  async function emRevisao(ped: J, revisao?: string[]) {
    const rv = revisao ?? (await loja()).revisao
    const fs = ((ped.itens ?? []) as J[]).filter((i) => i.id !== 'plataforma').map((i) => String(i.frente || frenteDoId(String(i.id))))
    return fs.some((f) => rv.includes(f))
  }

  function conta(ids: string[], map: Record<string, Item>, forma: 'pix' | 'cartao', pixPct: number, cupom: Cupom | null = null, cartaoPct = CARTAO_PCT, semJ = SEM_JUROS_MAX) {
    let uniq = [...new Set(ids)].filter((id) => map[id])
    const noKit = new Set(uniq.flatMap((id) => (map[id].cat === 'combos' ? map[id].combo : [])))
    uniq = uniq.filter((id) => !(map[id].cat === 'arquivos' && noKit.has(id)))
    const itens = uniq.map((id) => ({ id, nome: map[id].nome, preco: map[id].preco, cat: map[id].cat, frente: map[id].frente || frenteDoId(id) }))
    const subtotal = c2(itens.reduce((t, i) => t + i.preco, 0))
    // cupom só nos itens das frentes dele; o Pix vem depois, sobre o que sobrou (igual ao site)
    const cupomDesc = cupom ? c2(itens.filter((i) => !cupom.frentes?.length || cupom.frentes.includes(i.frente || 'apzinho')).reduce((t, i) => t + i.preco, 0) * cupom.pct / 100) : 0
    const base = c2(subtotal - cupomDesc)
    const pix = forma === 'pix' ? c2(base * pixPct / 100) : 0
    // crédito: o mesmo valor com o acréscimo que cobre as taxas do cartão (igual ao site)
    const total = forma === 'cartao' ? precoCartao(base, cartaoPct, semJ) : c2(base - pix)
    return { itens, subtotal, cupomDesc, desconto: c2(cupomDesc + pix), total }
  }

  const cpfOk = (v: string) => {
    const d = v.replace(/\D/g, '')
    if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false
    const dv = (n: number) => {
      let s = 0
      for (let i = 0; i < n; i++) s += Number(d[i]) * (n + 1 - i)
      const r = (s * 10) % 11
      return r === 10 ? 0 : r
    }
    return dv(9) === Number(d[9]) && dv(10) === Number(d[10])
  }
  const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v)
  const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10)

  async function cliente(nome: string, cpf: string, email: string, tel: string) {
    const achado = await asaas(`/customers?cpfCnpj=${cpf}&limit=1`).catch(() => ({}) as J)
    const id = achado.data?.[0]?.id
    if (id) return String(id)
    const c = await asaas('/customers', { method: 'POST', body: JSON.stringify({ name: nome, cpfCnpj: cpf, email, mobilePhone: tel, notificationDisabled: true }) })
    return String(c.id)
  }

  async function criar(body: J) {
    const nome = String(body.nome ?? '').trim().replace(/\s+/g, ' ').slice(0, 120)
    const tel = String(body.tel ?? '').replace(/\D/g, '').slice(0, 13)
    const email = String(body.email ?? '').trim().toLowerCase().slice(0, 160)
    const cpf = String(body.cpf ?? '').replace(/\D/g, '')
    const forma: 'pix' | 'cartao' = body.forma === 'cartao' ? 'cartao' : 'pix'
    const falta = [nome.split(' ').length < 2 && 'nome completo', !cpfOk(cpf) && 'CPF válido', !emailOk(email) && 'e-mail válido', tel.length < 10 && 'telefone com DDD'].filter(Boolean)
    if (falta.length) return json({ erro: `Confira: ${falta.join(', ')}.` }, 400)
    if (body.aceite !== true) return json({ erro: 'Aceite os termos de uso antes de pagar.' }, 400)
    const { map, pixPct, cartaoPct, semJurosMax, cupons } = await loja()
    const cod = String(body.cupom ?? '').trim().toUpperCase().slice(0, 40)
    let cupom = cod && !CUPOM_RDL.test(cod) ? acharCupom(cupons, cod) : null
    if (CUPOM_RDL.test(cod)) {
      // confere na RDL: reserva ativa com o sinal pago (ou cortesia)
      const { data: rs } = await db.from('rdl_reservas').select('id,status').eq('cancelada', false)
      const ok = (rs ?? []).some((x: { id: string; status?: Record<string, unknown> }) => x.id.replace(/-/g, '').slice(0, 6).toUpperCase() === cod.slice(3) && !!(x.status?.sinal || x.status?.cortesia))
      if (!ok) return json({ erro: `O cupom ${cod} não é válido (ele vale para quem pagou o sinal da vistoria da RDL). Tire o cupom para continuar.` }, 400)
      cupom = { codigo: cod, pct: 10, ativo: true }
    }
    // cada cupom vale uma vez por CPF (compras pagas; pedido que não foi pago não conta)
    if (cupom) {
      const { data: usados } = await db.from('ape_pedidos').select('id').eq('cpf', cpf).eq('cupom', cupom.codigo).eq('status', 'pago').limit(1)
      if (usados?.length) return json({ erro: `O cupom ${cupom.codigo} já foi usado neste CPF (vale uma vez por pessoa). Tire o cupom para continuar.`, cupomUsado: true }, 400)
    }
    const c = conta(Array.isArray(body.itens) ? body.itens.map(String).slice(0, 30) : [], map, forma, pixPct, cupom, cartaoPct, semJurosMax)
    if (!c.itens.length) return json({ erro: 'O carrinho está vazio.' }, 400)
    if (c.total < 5) return json({ erro: 'Valor mínimo de R$ 5,00.' }, 400)
    // cartão parcelado: o servidor refaz a conta (não confia no valor que veio do site); sem juros até semJurosMax
    const nParc = forma === 'cartao' ? Math.min(12, Math.max(1, Math.floor(Number(body.parcelas) || 1))) : 1
    const parc = parcelar(c.total, nParc, semJurosMax)
    if (!parc) return json({ erro: `Escolha até ${semJurosMax} parcelas, de pelo menos R$ 5,00.` }, 400)
    const morador = /^[0-9a-f-]{36}$/i.test(String(body.morador ?? '')) ? String(body.morador) : null
    const aceite = { versao: TERMOS_VERSAO, em: new Date().toISOString() }
    const { data: ped, error } = await db.from('ape_pedidos').insert({ morador, nome, tel, email, cpf, aceite, itens: c.itens, subtotal: c.subtotal, desconto: c.desconto, total: c.total, forma, parcelas: parc.n, ...(cupom ? { cupom: cupom.codigo } : {}) }).select('id, token').single()
    if (error || !ped) throw new Error(error?.message ?? 'não deu para criar o pedido')
    await contaApi.lead({ email, nome, tel }, 'carrinho').catch(() => null)
    const customer = await cliente(nome, cpf, email, tel)
    const pay: J = {
      customer,
      billingType: forma === 'cartao' ? 'CREDIT_CARD' : 'PIX',
      // parcelado sem juros: manda o total e o Asaas divide (não sobra nem falta centavo)
      ...(parc.n > 1 ? { installmentCount: parc.n, totalValue: c.total } : { value: c.total }),
      dueDate: hojeBR(),
      description: (marcaDe(c.itens).nome + ' · ' + c.itens.map((i) => i.nome).join(' + ') + (cupom ? ` · cupom ${cupom.codigo}` : '') + (parc.n > 1 ? ` · ${parc.n}x de R$ ${parc.parcela.toFixed(2).replace('.', ',')} sem juros` : '')).slice(0, 480),
      externalReference: `ape|${ped.id}`,
      callback: { successUrl: `${site.replace(/\/$/, '')}/${marcaDe(c.itens).path}/#pedido:${ped.token}`, autoRedirect: true },
    }
    let made: J
    try {
      made = await asaas('/payments', { method: 'POST', body: JSON.stringify(pay) })
    } catch (e) {
      if (!/callback|successUrl|dom[ií]nio|domain/i.test(String(e))) throw e
      delete pay.callback
      made = await asaas('/payments', { method: 'POST', body: JSON.stringify(pay) })
    }
    let pix: J | null = null
    if (forma === 'pix') {
      const q = await asaas(`/payments/${made.id}/pixQrCode`).catch(() => null)
      if (q?.payload) pix = { img: q.encodedImage, copia: q.payload, expira: q.expirationDate }
    }
    await db.from('ape_pedidos').update({ asaas_pagamento: made.id, asaas_cliente: customer, pix }).eq('id', ped.id)
    return json({ token: ped.token, total: c.total, forma, pix, url: forma === 'cartao' ? made.invoiceUrl : null })
  }

  /** Libera a plataforma do apê de quem comprou (ou ganhou 1 mês no kit completo). */
  async function liberarPlataforma(ped: J) {
    const ids = ((ped.itens ?? []) as J[]).map((i) => String(i.id))
    const dias = (ids.includes('plataforma') ? 365 : 0) + (ids.includes('kit-completo') ? 30 * KIT_PLATAFORMA_MESES : 0)
    if (!dias) return null
    // acesso de teste da dona: não vence (fica até ela tirar o acesso no painel)
    const teste = ped.obs === 'teste da dona'
    const { data: ja } = await db.from('ape_plataforma').select('token, validade').eq('pedido', ped.id).maybeSingle()
    if (ja) {
      if (teste && ja.validade < '2099-01-01') {
        await db.from('ape_plataforma').update({ validade: '2099-12-31' }).eq('pedido', ped.id)
        return { ...ja, validade: '2099-12-31' }
      }
      return ja
    }
    if (teste) {
      const { data: t } = await db.from('ape_plataforma').insert({ nome: ped.nome, email: ped.email, cpf: ped.cpf, tel: ped.tel, pedido: ped.id, validade: '2099-12-31', cortesia: true }).select('token, validade').single()
      return t
    }
    // a mesma pessoa já tem acesso? soma os dias no acesso dela
    if (ped.cpf) {
      const { data: outro } = await db.from('ape_plataforma').select('id, token, validade').eq('cpf', ped.cpf).order('validade', { ascending: false }).limit(1).maybeSingle()
      if (outro) {
        const base = outro.validade > hojeBR() ? new Date(outro.validade) : new Date(hojeBR())
        base.setDate(base.getDate() + dias)
        const validade = base.toISOString().slice(0, 10)
        await db.from('ape_plataforma').update({ validade }).eq('id', outro.id)
        return { token: outro.token, validade }
      }
    }
    const v = new Date(hojeBR())
    v.setDate(v.getDate() + dias)
    const { data: novo } = await db.from('ape_plataforma').insert({ nome: ped.nome, email: ped.email, cpf: ped.cpf, tel: ped.tel, pedido: ped.id, validade: v.toISOString().slice(0, 10), cortesia: !!ped.cortesia }).select('token, validade').single()
    return novo
  }

  async function marcarPago(id: string, p: J) {
    const { data: ped } = await db.from('ape_pedidos').update({ status: 'pago', pago_em: new Date().toISOString(), asaas_pagamento: String(p.id ?? ''), forma: p.billingType === 'CREDIT_CARD' ? 'cartao' : 'pix', pix: null }).eq('id', id).eq('status', 'pendente').select('*').maybeSingle()
    if (ped) {
      if (await emRevisao(ped)) await db.from('ape_pedidos').update({ aguarda_revisao: true }).eq('id', ped.id)
      await liberarPlataforma(ped)
      await contaApi.emailCompra(ped, await emRevisao(ped)).catch(() => null)
      await contaApi.avisarVenda(ped).catch(() => null)
      await contaApi.lead(ped, 'cliente').catch(() => null)
    }
  }

  const PAGO = ['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH']
  async function porToken(token: string) {
    if (!/^[0-9a-f-]{36}$/i.test(token)) return null
    const { data } = await db.from('ape_pedidos').select('*').eq('token', token).maybeSingle()
    return data as J | null
  }
  async function conferir(ped: J) {
    if (ped.status !== 'pendente') return ped
    let ok: J | undefined
    if (ped.asaas_pagamento) {
      const p = await asaas(`/payments/${ped.asaas_pagamento}`).catch(() => ({}) as J)
      if (PAGO.includes(String(p.status))) ok = p
    } else if (ped.asaas_link) {
      const r = await asaas(`/payments?paymentLink=${ped.asaas_link}&limit=10`).catch(() => ({}) as J)
      ok = ((r.data ?? []) as J[]).find((x) => PAGO.includes(String(x.status)))
    }
    if (ok) {
      await marcarPago(ped.id, ok)
      return { ...ped, status: 'pago', pago_em: new Date().toISOString() }
    }
    return ped
  }

  /** Lista o que a pessoa pode baixar: arquivos de cada produto e, depois de 7 dias, o bônus. */
  async function entregas(ped: J) {
    const { map, canva, revisao } = await loja()
    const itens = (ped.itens ?? []) as J[]
    const segura = (id: string) => revisao.includes(map[id]?.frente || frenteDoId(estiloDe(id).base))
    const todos = [...new Set(itens.flatMap((i) => (map[i.id]?.cat === 'combos' ? map[i.id].combo : KITS[i.id]?.[2] ?? [i.id])))].filter((id) => id !== 'plataforma')
    // loja em revisão: o pedido fica pago, mas os arquivos dela só aparecem quando a dona liberar
    const ids = todos.filter((id) => !segura(id))
    const revisando = todos.length > ids.length
    const marca = marcaDe(itens as { id: string; frente?: string }[])
    const st = db.storage.from('ape-arquivos')
    const out: { produto: string; nome: string; path: string; tipo: string; cor: string; baixa: string; parte?: string }[] = []
    const links: { produto: string; estilo: string; url: string }[] = []
    const pasta = async (id: string, produto: string) => {
      const { base, estilo } = estiloDe(id)
      const { data: todos } = await st.list(base, { limit: 500 })
      const validos = (todos ?? []).filter((f) => f.name && !f.name.startsWith('.') && f.id)
      const doEstilo = (n: string) => (estilo === 'criativo' ? !/--(delicado|minimalista|elegante)\./.test(n) : n.includes(`--${estilo}.`))
      // produto sem arquivos neste estilo (ex.: manual da planê.arq): entrega o que tiver
      const files = estilo && validos.some((f) => doEstilo(f.name)) ? validos.filter((f) => doEstilo(f.name)) : validos
      for (const f of files) {
        const cor = (f.name.match(/-(azul|rosa|roxa|verde)\.[^.]+$/i) || [])[1]?.toLowerCase() || ''
        const ext = (f.name.match(/\.[^.]+$/) || [''])[0].toLowerCase()
        const resto = f.name.slice(0, -ext.length).replace(/--(delicado|criativo|minimalista|elegante)$/, '')
        const parte = resto.startsWith(base + '-') ? PARTES[resto.slice(base.length + 1)] ?? '' : ''
        // nome bonito no download: "Kit stories do mês · elegante (stories) - planê.arquivos.pptx"
        const baixa = `${produto.replace(/[\\/:*?"<>|]/g, '')}${parte ? ` (${parte})` : ''}${cor ? ` (${cor})` : ''} - ${marca.nome}${ext}`
        out.push({ produto, nome: f.name, path: `${base}/${f.name}`, tipo: ext === '.pdf' ? 'pdf' : /\.xlsx?$/.test(ext) ? 'planilha' : ext === '.pptx' ? 'apresentacao' : ext === '.docx' ? 'word' : 'arquivo', cor, baixa, parte })
      }
      const url = canva[id] || (estilo ? '' : canva[`${id}--criativo`])
      if (url) links.push({ produto, estilo, url })
    }
    for (const id of ids) await pasta(id, map[id]?.nome ?? ARQ[id]?.[0] ?? EXTRAS[id]?.[0] ?? id)
    const libera = ped.pago_em ? new Date(new Date(ped.pago_em).getTime() + BONUS_DIAS * 864e5) : null
    // presente das lojas de arquivos: depois de 7 dias (sem cancelamento), uma arte exclusiva (planner do ano),
    // no estilo que a pessoa comprou (pasta "presente-<loja>", arquivos "presente-<loja>--<estilo>")
    const presente = !!libera && libera.getTime() <= Date.now() && marca.id !== 'apzinho' && !ped.cancelamento?.status && !revisando
    if (presente) {
      const estilo = ids.map((id) => estiloDe(id).estilo).find(Boolean) || 'delicado'
      await pasta(`presente-${marca.id === 'arq' ? 'arq' : 'arquivos'}--${estilo}`, PRESENTE_NOME)
    }
    // o bônus (manutenção do 1º ano) é do apê: compra só de outras frentes não tem
    const bonusLiberado = !!libera && libera.getTime() <= Date.now() && marca.id === 'apzinho'
    if (bonusLiberado) await pasta('bonus', 'Bônus - manutenção e garantias do 1º ano')
    return { revisao: revisando, arquivos: out, canva: links, bonus: { liberado: bonusLiberado || presente, em: libera?.toISOString() ?? null, tipo: marca.id === 'apzinho' ? 'apzinho' : 'presente' } }
  }

  async function pedido(body: J) {
    let ped = await porToken(String(body.token ?? ''))
    if (!ped) return json({ erro: 'Pedido não encontrado.' }, 404)
    ped = await conferir(ped)
    const base = { status: ped.status, itens: ped.itens ?? [], subtotal: ped.subtotal, desconto: ped.desconto, total: ped.total, forma: ped.forma, nome: ped.nome, email: ped.email, criado: ped.criado, cortesia: ped.cortesia }
    if (ped.status === 'pendente') return json({ ...base, pix: ped.pix ?? null })
    if (ped.status !== 'pago') return json(base)
    const plat = await liberarPlataforma(ped)
    if (!ped.email_enviado) await contaApi.emailCompra(ped, await emRevisao(ped)).catch(() => null)
    const e = await entregas(ped)
    return json({ ...base, pago_em: ped.pago_em, ...e, plataforma: plat ? { token: plat.token, validade: plat.validade } : null })
  }

  /** Baixa um arquivo: PDF sai com a licença de quem comprou no rodapé de cada página (feito uma vez e guardado). */
  async function baixar(body: J) {
    const ped = await porToken(String(body.token ?? ''))
    if (!ped || ped.status !== 'pago') return json({ erro: 'Pedido não liberado.' }, 403)
    const path = String(body.path ?? '')
    const e = await entregas(ped)
    const f = e.arquivos.find((a) => a.path === path)
    if (!f) return json({ erro: 'Arquivo não encontrado.' }, 404)
    const st = db.storage.from('ape-arquivos')
    let final = path
    if (f.tipo === 'pdf') {
      final = `entregas/${ped.id}/${path.replace(/\//g, '__')}`
      const { data: ja } = await st.list(`entregas/${ped.id}`, { search: path.replace(/\//g, '__') })
      if (!ja?.some((x) => x.name === path.replace(/\//g, '__'))) {
        const { data: blob } = await st.download(path)
        if (!blob) return json({ erro: 'Arquivo indisponível.' }, 404)
        try {
          const bytes = await licenciar(new Uint8Array(await blob.arrayBuffer()), ped)
          await st.upload(final, bytes, { contentType: 'application/pdf', upsert: true })
        } catch {
          final = path // PDF protegido ou fora do padrão: entrega o original
        }
      }
    }
    const { data: u } = await st.createSignedUrl(final, 60 * 30, { download: f.baixa || f.nome })
    await db.from('ape_pedidos').update({ baixados: Number(ped.baixados ?? 0) + 1 }).eq('id', ped.id)
    return u?.signedUrl ? json({ url: u.signedUrl }) : json({ erro: 'Não deu para gerar o link.' }, 500)
  }

  async function licenciar(src: Uint8Array, ped: J) {
    const pdf = await PDFDocument.load(src)
    const font = await pdf.embedFont(StandardFonts.Helvetica)
    const cpf = String(ped.cpf ?? '').replace(/\D/g, '')
    const cpfM = cpf.length === 11 ? `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**` : ''
    const quem = `${ped.nome}${cpfM ? ` · CPF ${cpfM}` : ''} · pedido ${String(ped.token).slice(0, 8)}`
    // só caracteres que a fonte padrão aceita
    const limpa = (s: string) => s.normalize('NFC').replace(/[^\x20-\x7E\xA0-\xFF]/g, '') // Latin-1: acentos e "·" ficam
    // sem link nem contato da planê na arte (quem recebe a ficha é a cliente da profissional):
    // só uma marca discreta na lateral, para identificar cópias
    const m = marcaDe((ped.itens ?? []) as { id: string; frente?: string }[])
    const linha = limpa(`licenciado para ${quem} · uso pessoal e intransferível`)
    for (const page of pdf.getPages()) {
      const { width, height } = page.getSize()
      const s = Math.min(5.2, (height * 0.6) / Math.max(1, font.widthOfTextAtSize(linha, 1)))
      page.drawText(linha, { x: width - 5, y: height * 0.2, size: s, font, color: rgb(0.62, 0.6, 0.58), opacity: 0.45, rotate: degrees(90) })
    }
    pdf.setTitle(pdf.getTitle() ?? m.nome)
    pdf.setAuthor(`${m.nome} · useplane.com.br`)
    pdf.setSubject(limpa(`Licenciado para ${quem}`))
    return await pdf.save()
  }

  /** Recupera as compras pelo CPF e e-mail (os dois precisam bater). */
  async function recuperar(body: J) {
    const cpf = String(body.cpf ?? '').replace(/\D/g, '')
    const email = String(body.email ?? '').trim().toLowerCase()
    if (!cpfOk(cpf) || !emailOk(email)) return json({ erro: 'Confira o CPF e o e-mail.' }, 400)
    const { data } = await db.from('ape_pedidos').select('token, criado, total, status, itens').eq('cpf', cpf).eq('email', email).order('criado', { ascending: false }).limit(20)
    const { data: plat } = await db.from('ape_plataforma').select('token, validade').eq('cpf', cpf).order('validade', { ascending: false }).limit(1).maybeSingle()
    return json({ pedidos: (data ?? []).map((p) => ({ token: p.token, criado: p.criado, total: p.total, status: p.status, itens: ((p.itens ?? []) as J[]).map((i) => i.nome) })), plataforma: plat ?? null })
  }

  /** Devolve no Asaas (se pago), marca o pedido e fecha downloads e plataforma. */
  async function reembolsarPedido(id: string, manual = false) {
    const { data: ped } = await db.from('ape_pedidos').select('*').eq('id', id).maybeSingle()
    if (!ped) return
    // manual: a dona já devolveu por fora (ex.: o Asaas sem saldo para estornar); só fecha o acesso
    if (!manual && ped.asaas_pagamento && !ped.cortesia && ped.status === 'pago') {
      // parcelado: estorna o parcelamento inteiro (todas as parcelas), não só uma
      const pg = await asaas(`/payments/${ped.asaas_pagamento}`).catch(() => ({}) as J)
      if (pg?.installment) await asaas(`/installments/${pg.installment}/refund`, { method: 'POST', body: '{}' })
      else await asaas(`/payments/${ped.asaas_pagamento}/refund`, { method: 'POST', body: '{}' })
    }
    else if (ped.asaas_pagamento && ped.status === 'pendente') await asaas(`/payments/${ped.asaas_pagamento}`, { method: 'DELETE' }).catch(() => null)
    const ontem = new Date(Date.now() - 864e5).toISOString().slice(0, 10)
    await db.from('ape_pedidos').update({ status: ped.status === 'pago' ? 'reembolsado' : 'cancelado', cancelado_em: new Date().toISOString(), pix: null }).eq('id', ped.id)
    await db.from('ape_plataforma').update({ validade: ontem }).eq('pedido', ped.id)
  }
  const contaApi = makeConta({ db, asaas, json, site, env }, reembolsarPedido)

  /** Reenvia o aviso de reembolso para o cliente (só a dona). */
  /** Rotina diária (idempotente, sem dados na resposta): lembrete único do Pix não pago e aviso do bônus liberado. */
  async function rotina() {
    const agora = Date.now()
    let lembretes = 0, bonus = 0
    const { data: pend } = await db.from('ape_pedidos').select('*').eq('status', 'pendente').is('lembrete_em', null)
      .lt('criado', new Date(agora - 60 * 60e3).toISOString()).gt('criado', new Date(agora - 26 * 60 * 60e3).toISOString()).limit(40)
    for (const ped of pend ?? []) {
      // não lembra quem já pagou outro pedido depois
      const { count } = await db.from('ape_pedidos').select('id', { count: 'exact', head: true }).eq('email', ped.email).eq('status', 'pago').gte('criado', ped.criado)
      await db.from('ape_pedidos').update({ lembrete_em: new Date().toISOString() }).eq('id', ped.id)
      if (!count && (await contaApi.emailLembretePix(ped).catch(() => false))) lembretes++
    }
    const { revisao } = await loja()
    // pedidos que esperavam a revisão: quando a loja é liberada, avisa por e-mail que os arquivos abriram
    let liberados = 0
    const { data: espera } = await db.from('ape_pedidos').select('*').eq('status', 'pago').eq('aguarda_revisao', true).limit(40)
    for (const ped of espera ?? []) {
      if (await emRevisao(ped, revisao)) continue
      await db.from('ape_pedidos').update({ aguarda_revisao: false, pago_em: new Date().toISOString() }).eq('id', ped.id)
      if (!ped.cancelamento?.status && (await contaApi.emailLiberado(ped).catch(() => false))) liberados++
    }
    const { data: pagos } = await db.from('ape_pedidos').select('*').eq('status', 'pago').eq('cortesia', false).eq('bonus_email', false).eq('aguarda_revisao', false)
      .lte('pago_em', new Date(agora - BONUS_DIAS * 864e5).toISOString()).limit(40)
    for (const ped of pagos ?? []) {
      await db.from('ape_pedidos').update({ bonus_email: true }).eq('id', ped.id)
      // apê: calendário de manutenção; arquivos e arq: o mesmo arquivo nos outros estilos
      const temArq = ((ped.itens ?? []) as J[]).some((i) => i.id !== 'plataforma')
      if (temArq && !ped.cancelamento?.status && (await contaApi.emailBonus(ped).catch(() => false))) bonus++
    }
    const lidos = await lerPendentes().catch(() => 0)
    return json({ ok: true, lembretes, bonus, liberados, lidos })
  }

  async function avisarReembolso(req: Request, body: J) {
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: u } = await db.auth.getUser(jwt)
    if (!u?.user) return json({ erro: 'Entre na sua conta.' }, 401)
    const { data: adm } = await db.from('admins').select('user_id').eq('user_id', u.user.id).maybeSingle()
    if (!adm) return json({ erro: 'Só a dona.' }, 403)
    const { data: ped } = await db.from('ape_pedidos').select('*').eq('id', String(body.id ?? '')).maybeSingle()
    if (!ped) return json({ erro: 'Pedido não encontrado.' }, 404)
    const ok = await contaApi.emailReembolso(ped)
    return ok ? json({ ok: true }) : json({ erro: 'O Brevo não enviou: use "testar e-mail" em ver como cliente para ver o motivo.' }, 400)
  }

  /** Reembolso (só a dona, logada): devolve no Asaas, fecha os downloads e a plataforma do pedido. */
  async function reembolsar(req: Request, body: J) {
    const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    const { data: u } = await db.auth.getUser(jwt)
    if (!u?.user) return json({ erro: 'Entre na sua conta.' }, 401)
    const { data: adm } = await db.from('admins').select('user_id').eq('user_id', u.user.id).maybeSingle()
    if (!adm) return json({ erro: 'Só a dona pode reembolsar.' }, 403)
    const { data: ped } = await db.from('ape_pedidos').select('*').eq('id', String(body.id ?? '')).maybeSingle()
    if (!ped) return json({ erro: 'Pedido não encontrado.' }, 404)
    try {
      await reembolsarPedido(ped.id, body.manual === true)
      if (ped.status === 'pago') await contaApi.emailReembolso(ped).catch(() => null)
    } catch (e) {
      // o Asaas devolve usando o saldo da conta: sem saldo, avisa para a dona devolver por fora e marcar
      if (/saldo insuficiente/i.test(String(e))) return json({ erro: 'O Asaas ainda não tem saldo para devolver esse valor (o estorno usa o saldo da sua conta).', semSaldo: true }, 400)
      throw e
    }
    return json({ ok: true })
  }

  /* ===== leitura automática do orçamento: um arquivo por vez, já no formato da comparação ===== */
  const NICHOS = 'piso-vinilico, piso-ceramico, piso-laminado, revestimentos, marcenaria, marmoraria, box, gesso, eletrica, hidraulica, aquecedor, vistoria, impermeabilizacao, serralheria, ar, pintura, cortinas, telas, vidros, iluminacao, moveis, eletros, mao-de-obra, outros'
  const b64 = (buf: ArrayBuffer) => {
    const u = new Uint8Array(buf)
    let s = ''
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000))
    return btoa(s)
  }
  /** Chave do Gemini: o segredo GEMINI_API_KEY ou a chave que uma admin colocou na planê (configurações → assistente). */
  const MODELOS = ['gemini-3.8-flash', 'gemini-flash-latest', 'gemini-3.5-flash-lite', 'gemini-flash-lite-latest', 'gemini-3.5-flash']
  async function geminiKey() {
    const k = env('GEMINI_API_KEY').trim()
    if (k) return k
    const { data: adms } = await db.from('admins').select('user_id')
    for (const a of adms ?? []) {
      const { data: ws } = await db.from('workspace').select('data').eq('user_id', a.user_id).maybeSingle()
      const key = String((ws?.data as J | undefined)?.settings?.aiKey ?? '').trim()
      if (key) return key
    }
    return ''
  }
  const PROMPT = (hoje: string, texto: string) => `Você lê orçamentos de obra, reforma ou móveis (PDF, foto ou texto) e devolve só JSON, sem comentários. Hoje é ${hoje}.
O material pode ter MAIS DE UM orçamento: de fornecedores diferentes, ou do mesmo fornecedor para serviços diferentes (ex.: marcenaria da cozinha e box do banheiro, ou piso e rodapé com totais separados). Cada orçamento separado vira um item da lista. Itens de um mesmo orçamento com um total só ficam juntos.
Formato: {"orcamentos": [ORCAMENTO, ...]}
ORCAMENTO:
{"fornecedor": "empresa ou profissional que fez o orçamento (nunca o cliente)", "nicho": um destes ids: ${NICHOS} (se nenhum servir, use "novo"), "nicho_novo": "só quando nicho for novo: nome curto da pasta, no singular e com inicial maiúscula, ex.: Portas, Fechadura digital",
"servico": "o que está sendo orçado, até 10 palavras", "resumo": "1 frase simples: o que é e o preço que importa",
"contato": "nome do vendedor", "whatsapp": "só dígitos com DDD", "telefone": "só dígitos", "email": "", "instagram": "", "cnpj": "só dígitos", "endereco": "",
"valor_total": número ou null (preço cheio/a prazo), "valor_avista": número ou null, "desconto_avista_pct": número ou null, "parcelas_max": número ou null, "valor_parcela": número ou null, "juros": true/false/null,
"area_m2": número ou null, "prazo": "prazo de execução ou entrega", "garantia": "", "validade": "AAAA-MM-DD ou vazio (válido por N dias: conte a partir da data do orçamento)", "pagamento": "condições de pagamento",
"itens": [{"descricao": "item como está escrito, curto", "qtd": número ou null, "unidade": "m², un, ml, vb...", "valor": número ou null (total do item)}],
"materiais": ["marca, linha, espessura, acabamento ou especificação citada"],
"inclui": ["o que o orçamento diz que inclui (mão de obra, frete, instalação...)"],
"nao_inclui": ["o que diz que NÃO inclui ou fica por conta do cliente"],
"alertas": ["o que está vago ou costuma gerar custo extra e não aparece (ex.: frete, rodapé, retirada de entulho, regularização)"],
"opcoes": [{"nome": "opção de material ou modelo, ex.: Quartzo branco", "valor_total": número, "valor_avista": número ou null}] (só se o orçamento tiver opções alternativas de material/modelo com totais diferentes; senão []),
"completude": 1 a 5}
PRINTS DE CONVERSA (WhatsApp, Instagram, e-mail): o fornecedor é a loja ou o profissional que está mandando o orçamento. Procure, nesta ordem: o nome no topo da conversa (nome do contato ou da empresa), o nome que assina a mensagem, a marca ou loja citada no texto ("aqui é da Loja X", "Mercogas", "Loja do Aquecedor"), logotipo, @ do Instagram, site ou e-mail. Os balões de quem pergunta e o nome do aparelho são do cliente: ignore. Se o número de WhatsApp aparecer no topo, use em "whatsapp".
PRODUTO TAMBÉM CONTA: o orçamento pode ser de um produto (aquecedor, chuveiro, geladeira, cooktop, coifa, ar-condicionado, luminária, porta, torneira…), não só de serviço. Em "servico" escreva o produto e o modelo principal, ex.: "Aquecedor a gás 15 L Rinnai". Nunca deixe "servico" vazio se o produto ou o serviço aparece em algum lugar.
NOME E CONTATOS: "fornecedor" escrito do jeito certo, com a primeira letra de cada palavra maiúscula (siglas como RDL ficam em maiúsculas), SEM emoji, sem @, sem telefone e sem frase de propaganda ("Aproveitem nossas promoções" não é nome). Se tiver Instagram (@perfil ou link instagram.com) ou site, coloque em "instagram". "servico" diz o serviço de verdade (ex.: "Vistoria de entrega com laudo e ART", "Bancadas em quartzo"), nunca só "Orçamento" ou "Proposta".
COMO ESCOLHER O NICHO: vistoria de entrega, laudo, ART, engenheiro para receber as chaves → vistoria; aquecedor (a gás, elétrico, solar, boiler) → aquecedor; chuveiro, torneira, misturador, registro, bomba, caixa d'água, encanamento → hidraulica; geladeira, fogão, cooktop, forno, micro-ondas, coifa, depurador, lava-louça, máquina de lavar → eletros; lustre, luminária, spot, trilho, fita de LED → iluminacao; tomada, disjuntor, quadro, fiação → eletrica; split, multi-split, ar de janela → ar; pedra, bancada, granito, quartzo, mármore → marmoraria; armário planejado → marcenaria; sofá, mesa, cama, cadeira → moveis; persiana, cortina → cortinas; tela de proteção → telas; espelho, vidro → vidros; porta, grade, portão de ferro → serralheria. Se nada servir, use "novo" e dê o nome da pasta em "nicho_novo" (nunca "outros" para um produto ou serviço que dá para nomear).
Regras: números em reais sem R$ (1234.5). O preço pode estar escrito de muitos jeitos: "R$ 3.500,00", "3500", "3,5 mil", "R$3.500", à mão, numa tabela, com o valor antigo riscado e o novo ao lado (use o novo, o que vale), ou só como parcelas ("10x de 350": total 3500). Sem total escrito, some os itens. Leia com atenção a imagem inteira, inclusive carimbos, rodapés e textos pequenos, antes de deixar valor_total null. Na dúvida se é um orçamento ou dois, separe quando o serviço (nicho) ou o fornecedor muda. Com opções de material, valor_total é o da primeira opção e cada opção vai em \"opcoes\". Não invente: o que não estiver escrito fica null, "" ou []. Ignore dados do cliente. Português, frases curtas, sem emojis.${texto ? `\nTEXTO:\n"""${texto}"""` : ''}`

  /** Chama o Gemini (vários modelos, com nova tentativa) e devolve a lista de orçamentos já com a pasta certa. */
  async function chamarIA(key: string, parts: J[], texto: string): Promise<{ lista?: J[]; erro?: string; status?: number }> {
    // tenta do modelo mais novo para o mais antigo (o Google desliga modelos antigos para contas novas)
    let r: Response | null = null
    // duas voltas: se todos estiverem ocupados (503) ou no limite (429), espera um pouco e tenta de novo
    volta: for (let tentativa = 0; tentativa < 2; tentativa++) {
    if (tentativa) await new Promise((ok) => setTimeout(ok, 2500))
    for (const model of MODELOS) {
      const cfg: J = { temperature: 0.1, responseMimeType: 'application/json', ...(model.startsWith('gemini-2.5') ? { thinkingConfig: { thinkingBudget: 0 } } : {}) }
      r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify({ contents: [{ role: 'user', parts: [...parts, { text: PROMPT(hojeBR(), texto) }] }], generationConfig: cfg }) })
      // modelo indisponível, sem cota ou instável: tenta o próximo (cada modelo tem a sua cota)
      if (r.ok || (r.status === 400 && !/model|not (found|supported)|no longer/i.test(await r.clone().text().catch(() => ''))) || r.status === 403) break volta
    }
    if (r && r.status !== 503 && r.status !== 429) break
    }
    if (!r) return { erro: 'não deu para ler agora' }
    const out = (await r.json().catch(() => ({}))) as J
    if (!r.ok) {
      const msg = String(out.error?.message ?? '')
      console.log('ape-ler: Gemini respondeu', r.status, msg.slice(0, 300))
      return { status: r.status, erro: r.status === 400 && /api key/i.test(msg) ? 'chave do Gemini inválida' : r.status === 403 ? `chave sem permissão para o Gemini${msg ? `: ${msg.slice(0, 120)}` : ''}` : r.status === 402 ? 'créditos do Gemini acabaram' : r.status === 429 ? 'limite do Gemini atingido' : r.status === 503 ? 'o Gemini está sobrecarregado agora, tente de novo em instantes' : 'não deu para ler agora' }
    }
    const txt = String(out.candidates?.[0]?.content?.parts?.map((x: J) => x.text ?? '').join('') ?? '')
    let v: J = {}
    try {
      v = JSON.parse(txt.replace(/```(json)?/g, '').trim())
    } catch {
      /* resposta fora do formato: devolve vazio */
    }
    const lista = (Array.isArray(v.orcamentos) ? v.orcamentos : [v]).filter((o: J) => o && typeof o === 'object' && (o.fornecedor || o.valor_total != null || o.servico)).slice(0, 12) as J[]
    for (const o of lista) {
      if (NICHOS.split(', ').includes(String(o.nicho)) && o.nicho !== 'outros') continue
      // pasta nova criada sozinha (ex.: "Portas"): vira x:Portas; sem nome, fica para a pessoa escolher
      const novo = String(o.nicho_novo ?? '').replace(/[^\p{L}\p{N} \-]/gu, '').trim().slice(0, 40)
      o.nicho = novo.length >= 2 ? `x:${novo.charAt(0).toUpperCase()}${novo.slice(1)}` : o.nicho === 'outros' ? 'outros' : ''
      delete o.nicho_novo
    }
    return { lista }
  }

  /** Orçamentos enviados que ainda estão "lendo" (a pessoa saiu antes): a IA lê e completa só o que está vazio. */
  async function lerPendentes() {
    const key = await geminiKey()
    if (!key) return 0
    const { data: pend } = await db.from('ape_orcamentos').select('id, data').eq('data->>lendo', 'true').lt('criado', new Date(Date.now() - 10 * 60e3).toISOString()).limit(8)
    let n = 0
    for (const o of pend ?? []) {
      const { data: envs } = await db.from('ape_envios').select('arquivos').eq('orcamento', o.id)
      const parts: J[] = []
      for (const e of envs ?? []) for (const a of (e.arquivos ?? []) as J[]) {
        if (!String(a.path ?? '').startsWith('envios/') || parts.length >= 3) continue
        const { data: f } = await db.storage.from('ape-envios').download(String(a.path))
        if (f && f.size <= 15 * 1024 * 1024) parts.push({ inlineData: { mimeType: f.type || (String(a.path).endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'), data: b64(await f.arrayBuffer()) } })
      }
      const atual = o.data as J
      let novo: J = { ...atual, lendo: false }
      const textoMsg = typeof atual.texto_original === 'string' ? atual.texto_original.slice(0, 6000) : ''
      if (parts.length || textoMsg) {
        const res = await chamarIA(key, parts, parts.length ? '' : textoMsg)
        if (res.erro && (res.status === 429 || res.status === 503)) continue // tenta na próxima rodada
        const ia = (res.lista ?? [])[0] ?? {}
        for (const [k, v] of Object.entries(ia)) {
          const vazio = (x: unknown) => x == null || x === '' || (Array.isArray(x) && !x.length)
          if (!vazio(v) && vazio(novo[k])) novo[k] = v
        }
        if (ia.nicho && ia.nicho !== 'outros' && (atual.nicho === 'outros' || atual.nicho_auto)) novo.nicho = ia.nicho
        // nome do fornecedor que era só palpite (ex.: "Bom dia" de uma mensagem): a IA corrige
        if (atual.forn_auto && typeof ia.fornecedor === 'string' && ia.fornecedor.trim()) { novo.fornecedor = ia.fornecedor.trim(); novo.forn_auto = false }
      }
      novo.nicho_auto = false
      await db.from('ape_orcamentos').update({ data: novo, atualizado: new Date().toISOString() }).eq('id', o.id)
      n++
    }
    return n
  }

  async function ler(body: J) {
    const morador = String(body.morador ?? '')
    if (!/^[0-9a-f-]{36}$/i.test(morador)) return json({ erro: 'faça o cadastro' }, 400)
    const { data: m } = await db.from('ape_moradores').select('id').eq('id', morador).maybeSingle()
    if (!m) return json({ erro: 'faça o cadastro' }, 400)
    const desde = new Date(Date.now() - 864e5).toISOString()
    const { count } = await db.from('ape_leituras').select('id', { count: 'exact', head: true }).eq('morador', morador).gte('criado', desde)
    if ((count ?? 0) >= 40) return json({ erro: 'limite de leituras por hoje' }, 429)
    const key = await geminiKey()
    if (!key) return json({ erro: 'leitura automática desligada' }, 503)
    const path = String(body.arquivo ?? (Array.isArray(body.arquivos) ? body.arquivos[0] : '') ?? '')
    const parts: J[] = []
    if (path.startsWith('envios/')) {
      const { data: f } = await db.storage.from('ape-envios').download(path)
      if (f && f.size <= 15 * 1024 * 1024) parts.push({ inlineData: { mimeType: f.type || (path.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg'), data: b64(await f.arrayBuffer()) } })
    }
    const texto = String(body.texto ?? '').slice(0, 12000)
    if (!parts.length && !texto.trim()) return json({ erro: 'nada para ler' }, 400)
    await db.from('ape_leituras').insert({ morador })
    const res = await chamarIA(key, parts, texto)
    if (res.erro) return json({ erro: res.erro, status: res.status }, 502)
    const lista = res.lista!
    return json({ orcamento: lista[0] ?? {}, orcamentos: lista })
  }

  /* ===== arquivos da loja enviados criptografados (pelo GitHub): só este servidor tem a chave para abrir ===== */
  async function chave() {
    const { data: ja } = await db.from('ape_segredos').select('dados').eq('id', 'arquivos').maybeSingle()
    if (ja) return json({ publica: (ja.dados as J).publica })
    const par = await crypto.subtle.generateKey({ name: 'RSA-OAEP', modulusLength: 3072, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['encrypt', 'decrypt'])
    const publica = await crypto.subtle.exportKey('jwk', par.publicKey)
    const privada = await crypto.subtle.exportKey('jwk', par.privateKey)
    await db.from('ape_segredos').insert({ id: 'arquivos', dados: { publica, privada } })
    return json({ publica })
  }
  const FONTE = /^https:\/\/raw\.githubusercontent\.com\/arqlais\/controle\/[0-9a-f]{7,40}\/ape-import\/[\w.-]+\.bin$/
  async function importar(body: J) {
    const url = String(body.url ?? '')
    if (!FONTE.test(url)) return json({ erro: 'endereço não aceito' }, 400)
    const { data: seg } = await db.from('ape_segredos').select('dados').eq('id', 'arquivos').maybeSingle()
    if (!seg) return json({ erro: 'sem chave' }, 400)
    const r = await fetch(url)
    if (!r.ok) return json({ erro: `não baixou (${r.status})` }, 400)
    const buf = new Uint8Array(await r.arrayBuffer())
    if (buf.length > 40 * 1024 * 1024) return json({ erro: 'grande demais' }, 400)
    // formato: [2 bytes: tamanho da chave cifrada][chave AES cifrada com RSA-OAEP][12 bytes IV][zip cifrado com AES-GCM]
    const n = (buf[0] << 8) | buf[1]
    const priv = await crypto.subtle.importKey('jwk', (seg.dados as J).privada, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, ['decrypt'])
    const aesRaw = await crypto.subtle.decrypt({ name: 'RSA-OAEP' }, priv, buf.slice(2, 2 + n))
    const aes = await crypto.subtle.importKey('raw', aesRaw, 'AES-GCM', false, ['decrypt'])
    const iv = buf.slice(2 + n, 14 + n)
    const zip = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aes, buf.slice(14 + n)))
    const arquivos = unzipSync(zip)
    if (body.destino === 'envios') {
      // orçamentos reais mandados pela dona: vão para a pasta dos envios, com o caminho que o SQL usa
      const st2 = db.storage.from('ape-envios')
      const feitos2: string[] = []
      for (const [nome, dados] of Object.entries(arquivos)) {
        if (nome.endsWith('/')) continue
        const path = `envios/importados/${nome.split('/').pop()}`
        const { error } = await st2.upload(path, dados, { contentType: /\.pdf$/i.test(nome) ? 'application/pdf' : 'image/jpeg', upsert: true })
        if (!error) feitos2.push(path)
      }
      return json({ ok: true, guardados: feitos2 })
    }
    const { map } = await loja()
    const ids = [...Object.keys(map).filter((id) => map[id].cat === 'arquivos' && !estiloDe(id).estilo), 'bonus', 'presente-arquivos', 'presente-arq'].sort((a, b) => b.length - a.length)
    const st = db.storage.from('ape-arquivos')
    const feitos: string[] = []
    const fora: string[] = []
    // estilo que mudou de nome ("chique" virou "elegante"): tira os arquivos antigos das pastas dos produtos
    const { data: pastas } = await st.list('', { limit: 1000 })
    for (const pasta of pastas ?? []) {
      if (pasta.name === 'entregas' || pasta.id) continue
      const { data: fs0 } = await st.list(pasta.name, { limit: 200 })
      const velhos0 = (fs0 ?? []).filter((f) => /--chique\./.test(f.name)).map((f) => `${pasta.name}/${f.name}`)
      if (velhos0.length) await st.remove(velhos0)
    }
    for (const [nome, dados] of Object.entries(arquivos)) {
      if (nome.endsWith('/') || nome.startsWith('__')) continue
      const base = nome.split('/').pop()!.replace(/\.[^.]+$/, '').toLowerCase()
      const id = ids.find((x) => base === x || base.startsWith(x + '-'))
      if (!id) {
        fora.push(nome)
        continue
      }
      const arq = nome.split('/').pop()!
      const ext = (arq.match(/\.([^.]+)$/) || [])[1]?.toLowerCase() || ''
      const tipo = ({ pdf: 'application/pdf', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' } as Record<string, string>)[ext] || 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      const { error } = await st.upload(`${id}/${arq}`, dados, { contentType: tipo, upsert: true })
      if (error) fora.push(`${nome} (${error.message})`)
      else feitos.push(`${id}/${arq}`)
    }
    // entregas já marcadas (PDF com a licença) são refeitas com os arquivos novos
    const { data: velhos } = await st.list('entregas', { limit: 1000 })
    for (const pasta of velhos ?? []) {
      const { data: fs } = await st.list(`entregas/${pasta.name}`, { limit: 100 })
      if (fs?.length) await st.remove(fs.map((f) => `entregas/${pasta.name}/${f.name}`))
    }
    return json({ ok: true, guardados: feitos.length, arquivos: feitos, fora })
  }

  /** Teste da IA (pelo GitHub): faz uma pergunta mínima com a chave guardada e devolve só a resposta do Google. */
  async function testarIa() {
    const key = await geminiKey()
    if (!key) return json({ chave: 'nenhuma' })
    const body = JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Responda só: ok' }] }] })
    const tenta = async (url: string, h: Record<string, string>) => {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...h }, body }).catch((e) => ({ ok: false, status: 0, json: async () => ({ error: { message: String(e) } }) }) as unknown as Response)
      const o = (await r.json().catch(() => ({}))) as J
      return { status: r.status, msg: String(o.error?.message ?? o.candidates?.[0]?.content?.parts?.[0]?.text ?? '').slice(0, 300) }
    }
    return json({
      chave: `${key.slice(0, 3)}… (${key.length} caracteres)`,
      gemini: Object.fromEntries(await Promise.all(MODELOS.map(async (m) => [m, await tenta(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { 'x-goog-api-key': key })]))),

    })
  }

  /** O morador aprovado (ou a dona) vê os arquivos originais de um orçamento, como foram mandados. */
  async function verOriginal(req: Request, body: J) {
    const id = String(body.orcamento ?? '')
    let pode = false
    const morador = String(body.morador ?? '')
    if (/^[0-9a-f-]{36}$/i.test(morador)) {
      const { data: m } = await db.from('ape_moradores').select('aprovado, condominio').eq('id', morador).maybeSingle()
      pode = !!m?.aprovado && (m.condominio ?? 'San Levi') === 'San Levi'
    }
    // conta logada (e-mail e senha) de um morador aprovado também abre
    const sess = String(body.sessao ?? '')
    if (!pode && /^[0-9a-f-]{36}$/i.test(sess)) {
      const { data: se } = await db.from('ape_sessoes').select('cliente, expira').eq('token', sess).maybeSingle()
      if (se && (!se.expira || new Date(se.expira).getTime() > Date.now())) {
        const { data: cl } = await db.from('ape_clientes').select('morador').eq('id', se.cliente).maybeSingle()
        if (cl?.morador) {
          const { data: m2 } = await db.from('ape_moradores').select('aprovado, condominio').eq('id', cl.morador).maybeSingle()
          pode = !!m2?.aprovado && (m2.condominio ?? 'San Levi') === 'San Levi'
        }
      }
    }
    if (!pode) {
      const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
      const { data: u } = jwt ? await db.auth.getUser(jwt) : { data: { user: null } }
      if (u?.user) pode = !!(await db.from('admins').select('user_id').eq('user_id', u.user.id).maybeSingle()).data
    }
    if (!pode) return json({ erro: 'só para moradores do San Levi' }, 403)
    const { data: envs } = await db.from('ape_envios').select('arquivos').eq('orcamento', id)
    const st = db.storage.from('ape-envios')
    const out: { nome: string; tipo: string; url: string }[] = []
    for (const e of envs ?? []) for (const a of (e.arquivos ?? []) as J[]) {
      if (!a.path) continue
      const { data: u } = await st.createSignedUrl(String(a.path), 60 * 30)
      if (u?.signedUrl) out.push({ nome: String(a.nome ?? 'arquivo'), tipo: String(a.tipo ?? ''), url: u.signedUrl })
    }
    return json({ arquivos: out })
  }

  return { verOriginal, criar, pedido, baixar, recuperar, reembolsar, ler, marcarPago, chave, importar, testarIa, conta: contaApi.conta, decidir: contaApi.decidir, depoimentos: contaApi.depoimentos, erroPagamento: contaApi.erroPagamento, mensagem: contaApi.mensagem, chatEnviar: contaApi.chatEnviar, chatLer: contaApi.chatLer, chatResponder: contaApi.chatResponder, testarEmail: contaApi.testarEmail, avisarReembolso, rotina }
}
