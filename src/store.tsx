import { RDL_ID, RDL_SERVICES, RDL_SETTINGS } from './rdl'
import { PLATFORM } from './plans'
import { BrandMark } from './components/PlaneMark'
import { NEWS } from './news'

/** Prévia "ver como cliente": já viu tudo menos a atualização mais recente. */
const previewSeenNews = () => {
  const last = NEWS.reduce((m, n) => (n.date > m ? n.date : m), '')
  return NEWS.filter((n) => n.date < last).map((n) => n.id)
}
import { organizeServices } from './serviceCatalog'
import { CLIENT_MESSAGES, CLIENT_PAYMENT_TERMS, CLIENT_SCHEDULE, CLIENT_SERVICES, DEFAULT_PAYMENT_METHODS, servicesFor } from './clientDefaults'
import { ARTIFACT } from './env'
import { CLOUD, SaveConflict, fetchRemote, publishAgenda, pushRemote, pushRemoteIf } from './cloud'
import { merge3 } from './merge'
import { guardaBase, juntaSemBase, leBase, marcaNaoEnviado, temNaoEnviado } from './syncLocal'
import { buildICS } from './ics'
import { CLIENT_DISPLAY, PALETTES } from './brand'
import { toast } from './components/dialog'
import { BASE_SETTINGS, DEFAULT_PROPOSAL, PAYMENT_TERMS } from './baseSettings'
export { DEFAULT_PROPOSAL, PAYMENT_TERMS }
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { Data, WorkProfile, MessageTemplate, Project, ServiceDef, Settings, SocialPost } from './types'
import { CLIENT_CONTRACTS } from './contractTemplates'
import { DEFAULT_BRIEFING } from './briefingQuestions'
import { DEFAULT_TASKS, addDays, payWhen, splitPayments, titleCase, today, uid } from './utils'

const KEY = 'lais3d-controle-v1'

// Preços da tabela do site (render V-Ray e IA). Os por m² são ponto de partida — ajuste em Configurações.
export const DEFAULT_SERVICES: ServiceDef[] = [
  { id: 'render-vray', name: 'renderização V-Ray', unit: 'imagem', pricing: 'pacote', price: 80, min: 0, hours: 4, tiers: [ { qty: 5, price: 370 }, { qty: 10, price: 710 }, { qty: 15, price: 975 } ] },
  { id: 'render-ia', name: 'renderização por IA', unit: 'imagem', pricing: 'pacote', price: 50, min: 0, hours: 1.5, tiers: [ { qty: 5, price: 240 }, { qty: 10, price: 460 }, { qty: 15, price: 630 } ] },
  { id: 'modelagem', name: 'modelagem 3d', unit: 'm²', pricing: 'm2', price: 2.7, base: 100, min: 250, hours: 0.08, tiers: [] },
  { id: 'detalhamento', name: 'detalhamento', unit: 'm²', pricing: 'm2', price: 1, base: 520, min: 0, hours: 0.1, tiers: [] },
  { id: 'executivo', name: 'executivo', unit: 'm²', pricing: 'm2', price: 5, base: 620, min: 0, hours: 0.12, tiers: [] },
  { id: 'pranchas', name: 'prancha', unit: 'prancha', pricing: 'unidade', price: 200, min: 0, hours: 3, tiers: [] },
  { id: 'mapas', name: 'mapa urbano', unit: 'mapa', pricing: 'unidade', price: 150, min: 0, hours: 2.5, tiers: [] },
  { id: 'diagramas', name: 'diagramas', unit: 'diagrama', pricing: 'unidade', price: 80, min: 0, hours: 1, tiers: [] },
  { id: 'diagramacao', name: 'diagramação', unit: 'prancha', pricing: 'unidade', price: 120, min: 0, hours: 2, tiers: [] },
  { id: 'planta-hum', name: 'planta humanizada', unit: 'planta', pricing: 'unidade', price: 300, min: 0, hours: 4, tiers: [] },
  { id: 'slides', name: 'apresentação em slides', unit: 'slide', pricing: 'unidade', price: 30, min: 150, hours: 0.75, tiers: [] },
  { id: 'personalizado', name: 'serviço personalizado', unit: 'projeto', pricing: 'livre', price: 0, min: 0, hours: 0, tiers: [] },
]

/** Listas que o cliente escolhe (quais plantas / quais detalhamentos) — editáveis em Configurações → preços. */
type ChecklistDefaults = Pick<ServiceDef, 'checklistTitle' | 'checklist' | 'checklistPrices' | 'customRate'>
const list = (title: string, items: [string, number][], customRate: number): ChecklistDefaults => ({
  checklistTitle: title,
  checklist: items.map(([n]) => n),
  checklistPrices: Object.fromEntries(items),
  customRate,
})
/** Listas que o cliente escolhe (quais plantas / quais detalhamentos), com o valor de cada uma por m².
    São pontos de partida: ajuste nomes e valores em Configurações → preços. */
export const DEFAULT_CHECKLISTS: Record<string, ChecklistDefaults> = {
  // calibrado pelos orçamentos reais (ex.: executivo completo 57 m² = R$ 990; 34 m² = R$ 820):
  // valor base do projeto + soma das plantas × m² × complexidade
  executivo: list(
    'plantas executivas',
    [
      ['planta de layout (mobiliário)', 0.6],
      ['planta de demolição', 0.4],
      ['planta de construção', 0.5],
      ['planta elétrica', 0.5],
      ['planta de iluminação', 0.5],
      ['planta de forro', 0.4],
      ['planta hidráulica', 0.5],
      ['planta de ar-condicionado', 0.3],
      ['paginação de piso/revestimentos', 0.5],
      ['planta de acabamentos', 0.4],
      ['planta de cobertura', 0.4],
      ['planta de situação/implantação', 0.3],
      ['cortes', 0.5],
      ['elevações', 0.5],
      ['fachadas', 0.4],
      ['quadro de esquadrias', 0.3],
    ],
    0.4,
  ),
  detalhamento: list(
    'detalhamentos (caso precise)',
    [
      ['marcenaria', 0.3],
      ['marmoraria (pedras)', 0.25],
      ['serralheria', 0.2],
      ['vidraçaria', 0.15],
      ['banheiros (áreas molhadas)', 0.25],
      ['cozinha', 0.25],
      ['forro e sancas', 0.15],
      ['painéis e revestimentos', 0.15],
      ['escadas e guarda-corpos', 0.25],
      ['portas e esquadrias', 0.2],
      ['paisagismo', 0.15],
    ],
    0.2,
  ),
}
/** Valor base de cada projeto (antes do m²), pelos orçamentos reais. */
export const DEFAULT_BASE: Record<string, number> = { executivo: 620, detalhamento: 520 }
/** R$/m² quando nenhuma planta é marcada (projeto completo típico). */
const NO_LIST_RATE: Record<string, number> = { executivo: 5, detalhamento: 1 }
/** Valores da versão anterior (estimados, acima do que é cobrado): quem ainda está com eles recebe os novos. */
const PRICES_V1: Record<string, Record<string, number>> = {
  executivo: { 'planta de layout (mobiliário)': 1.5, 'planta de demolição': 1, 'planta de construção': 1.5, 'planta elétrica': 1.5, 'planta de iluminação': 1.5, 'planta de forro': 1.2, 'planta hidráulica': 1.2, 'planta de ar-condicionado': 0.8, 'paginação de piso/revestimentos': 1.2, 'planta de acabamentos': 1, 'planta de cobertura': 0.8, 'planta de situação/implantação': 0.6, cortes: 1.2, elevações: 1.2, fachadas: 1, 'quadro de esquadrias': 0.6 },
  detalhamento: { marcenaria: 4, 'marmoraria (pedras)': 2.5, serralheria: 2, vidraçaria: 1.5, 'banheiros (áreas molhadas)': 2.5, cozinha: 2.5, 'forro e sancas': 1.5, 'painéis e revestimentos': 1.5, 'escadas e guarda-corpos': 2, 'portas e esquadrias': 1.5, paisagismo: 1.5 },
}
/** Como cada serviço é entregue (vai no PDF em "formatos de arquivos entregues"). */
/** Observações prontas por serviço (tiradas das propostas reais): aparecem como sugestão no orçamento. */
export const DEFAULT_NOTE_HINTS: Record<string, string[]> = {
  modelagem: [
    'a modelagem parte fielmente de uma planta baixa definida (dwg), com o conceito já definido pelo cliente.',
    'necessário planta baixa em dwg com medidas reais.',
    'necessário envio de referências e conceito.',
    'não inclui: desenvolvimento de conceito, alterações de layout ou de projeto, renderizações.',
  ],
  'render-vray': [
    'necessário modelagem 3d completa e definida (arquivo sketchup).',
    'desenvolvimento com base no arquivo sketchup e informações fornecidas.',
    'necessário envio de referências de materiais, iluminação e ângulos.',
    'não inclui: modelagem 3d ou alterações de projeto.',
  ],
  'render-ia': [
    'necessário modelagem 3d completa e definida (arquivo sketchup).',
    'desenvolvimento com base no arquivo sketchup e informações fornecidas.',
    'necessário envio de referências de materiais e estilo.',
    'não inclui: modelagem 3d ou alterações de projeto.',
  ],
  executivo: [
    'desenvolvimento a partir da planta baixa definida e referências fornecidas.',
    'necessário planta baixa com medidas reais (dwg ou pdf).',
    'arquivo precisa vir pronto para desenvolvimento do executivo.',
    'não inclui: alterações de layout, modelagem 3d, revisões decorrentes de mudanças no projeto após o início dos serviços.',
  ],
  detalhamento: [
    'detalhamento com base na modelagem e planta baixa já definidas.',
    'necessário planta baixa com medidas reais.',
    'não inclui: alterações de projeto ou modelagem 3d.',
  ],
}
/** Vale para qualquer serviço. */
export const GENERAL_NOTE_HINTS = [
  'orçamento baseado no material fornecido. alterações ou complementações de projeto após o início dos trabalhos poderão gerar revisão de prazo e orçamento.',
]

export const DEFAULT_DELIVERY: Record<string, Pick<ServiceDef, 'delivery' | 'deliveryOpen'>> = {
  'render-vray': { delivery: 'imagens em PNG/JPG em alta resolução', deliveryOpen: '' },
  'render-ia': { delivery: 'imagens em PNG/JPG em alta resolução', deliveryOpen: '' },
  modelagem: { delivery: 'arquivo aberto em SketchUp 2026', deliveryOpen: '' },
  detalhamento: { delivery: 'PDF fechado, pronto para execução', deliveryOpen: 'PDF pronto para execução + arquivo aberto (editável) do layout' },
  executivo: { delivery: 'PDF fechado, pronto para execução', deliveryOpen: 'PDF pronto para execução + arquivo aberto (editável) do layout' },
  pranchas: { delivery: 'PDF em alta resolução', deliveryOpen: '' },
  diagramacao: { delivery: 'PDF em alta resolução', deliveryOpen: '' },
  mapas: { delivery: 'PNG/JPG em alta resolução', deliveryOpen: '' },
  diagramas: { delivery: 'PNG/JPG em alta resolução', deliveryOpen: '' },
  'planta-hum': { delivery: 'PNG/JPG em alta resolução', deliveryOpen: '' },
  slides: { delivery: 'apresentação em PDF', deliveryOpen: 'PDF + arquivo aberto (editável) da apresentação' },
}

/** Primeira versão das listas (sem valores): quem ainda está com ela recebe a lista completa. */
const OLD_CHECKLISTS: Record<string, string[]> = {
  executivo: ['planta de layout (mobiliário)', 'planta de demolição', 'planta de construção', 'planta elétrica', 'planta de iluminação', 'planta de forro', 'planta hidráulica', 'paginação de piso/revestimentos', 'cortes', 'elevações'],
  detalhamento: ['marcenaria', 'marmoraria (pedras)', 'serralheria'],
}

/** Preços calibrados pelos orçamentos reais de julho em diante. Só troca valores que ainda
    estão no padrão antigo (o que foi ajustado à mão fica como está). */
function recalibrate(x: ServiceDef): ServiceDef {
  const tiers = (t: ServiceDef['tiers']) => t.map((y) => `${y.qty}:${y.price}`).join('|')
  if (x.id === 'modelagem' && x.price === 6 && x.min === 350 && x.base === undefined) return { ...x, price: 2.7, base: 100, min: 250 }
  // imagens seguem a tabela padrão do site (a recalibração tinha baixado a IA por engano)
  if (x.id === 'render-ia' && x.price === 49 && tiers(x.tiers) === '5:175|10:350|15:630') return { ...x, price: 50, tiers: [ { qty: 5, price: 240 }, { qty: 10, price: 460 }, { qty: 15, price: 630 } ] }
  if (x.id === 'executivo' && x.base === 570) return { ...x, base: 620 }
  if (x.id === 'detalhamento' && x.base === 480) return { ...x, base: 520 }
  return x
}

/** Nomes antigos (com maiúscula / plural) → nomes atuais, sem perder os preços já ajustados. */
/** Serviço de slides entrou depois: aparece uma vez só (se ela apagar, não volta). */
function addSlides(done: boolean | undefined, list: ServiceDef[]): ServiceDef[] {
  if (done || list.some((x) => x.id === 'slides')) return list
  const slides = DEFAULT_SERVICES.find((x) => x.id === 'slides')!
  const at = list.findIndex((x) => x.id === 'personalizado')
  const item = { ...slides, ...DEFAULT_DELIVERY.slides }
  return at < 0 ? [...list, item] : [...list.slice(0, at), item, ...list.slice(at)]
}

function migrateServices(list: ServiceDef[]): ServiceDef[] {
  const renamed: Record<string, string> = {
    'render-vray': 'renderização V-Ray', 'render-ia': 'renderização por IA', modelagem: 'modelagem 3d', detalhamento: 'detalhamento',
    executivo: 'executivo', pranchas: 'prancha', mapas: 'mapa urbano', 'planta-hum': 'planta humanizada', personalizado: 'serviço personalizado',
  }
  const old = new Set(['Renderização V-Ray', 'Renderização I.A', 'Modelagem 3D', 'Detalhamento', 'Projeto executivo', 'Mapas urbanos', 'Pranchas e monografia', 'Planta humanizada', 'Serviço personalizado'])
  const out = list.map((x) => (renamed[x.id] && old.has(x.name) ? { ...x, name: renamed[x.id] } : x))
  for (const d of DEFAULT_SERVICES) if (!out.some((x) => x.id === d.id) && ['diagramas', 'diagramacao', 'planta-hum'].includes(d.id)) out.splice(out.length - 1, 0, d)
  // detalhamento: as três formas de cobrar lado a lado (por m², por peça, por ambiente)
  const DETALH: Record<string, [string, string]> = { detalhamento: ['detalhamento por m² (antigo)', 'detalhamento (por m²)'], 'detalhamento-itens': ['detalhamento de itens', 'detalhamento (por peça)'], 'detalhamento-amb': ['detalhamento de ambientes', 'detalhamento (por ambiente)'] }
  for (let i = 0; i < out.length; i++) {
    const r = DETALH[out[i].id]
    if (r && out[i].name === r[0]) out[i] = { ...out[i], name: r[1] }
  }
  return out.map((w) => {
    const y = recalibrate(w)
    const y2 = y.noteHints === undefined && DEFAULT_NOTE_HINTS[y.id] ? { ...y, noteHints: DEFAULT_NOTE_HINTS[y.id] } : y
    const z = y2.delivery === undefined && DEFAULT_DELIVERY[y2.id] ? { ...y2, ...DEFAULT_DELIVERY[y2.id] } : y2
    // pavimentos a mais encarecem: executivo, detalhamento e modelagem (imagem é preço por imagem; ajustável por serviço)
    const x = z.perFloor === undefined ? { ...z, perFloor: ['executivo', 'detalhamento', 'modelagem'].includes(z.id) } : z
    const d = DEFAULT_CHECKLISTS[x.id]
    if (!d) return x
    const untouched = x.checklist === undefined || (!x.checklistPrices && x.checklist.join('|') === OLD_CHECKLISTS[x.id]?.join('|'))
    const rebase = x.base === undefined ? { base: DEFAULT_BASE[x.id], min: 0, price: NO_LIST_RATE[x.id] ?? x.price } : {}
    if (untouched) return { ...x, ...d, checklistTitle: x.checklistTitle || d.checklistTitle, ...rebase }
    // valores da primeira estimativa (acima do real) → valores calibrados pelos orçamentos
    const v1 = PRICES_V1[x.id]
    const isV1 = v1 && x.checklistPrices && Object.entries(x.checklistPrices).every(([k, v]) => v1[k] === undefined || v1[k] === v)
    if (isV1 && x.base === undefined)
      return {
        ...x,
        ...rebase,
        customRate: d.customRate,
        checklistPrices: Object.fromEntries(Object.entries(x.checklistPrices!).map(([k, v]) => [k, d.checklistPrices?.[k] ?? (v1[k] !== undefined ? d.customRate ?? v : v)])),
      }
    // lista já editada: só completa os valores que faltam
    return x.checklistPrices ? x : { ...x, checklistPrices: Object.fromEntries((x.checklist ?? []).map((c) => [c, d.checklistPrices?.[c] ?? d.customRate ?? 0])), customRate: x.customRate ?? d.customRate }
  })
}

/** Mensagens padrão — editáveis em Configurações. {variáveis} são preenchidas com os dados do caso.
 *  No jeito dela: tudo em minúsculas, leve e acolhedor; *negrito* e _itálico_ do WhatsApp nas palavras-chave. */
export const DEFAULT_MESSAGES: MessageTemplate[] = [
  { id: 'apresentacao', name: 'apresentação · prospectar escritório', text: 'oii, tudo bem? ✨\n\nmeu nome é {meu_nome}, atuo como freelancer para arquitetos e designers que buscam ganhar tempo terceirizando suas demandas!\n\ntrabalho com *_detalhamento, executivo, modelagem 3d e renders (vray ou ia, ia tem um ótimo custo benefício e um resultado incrível)_*, sempre com bastante cuidado nos detalhes e pensando em facilitar a execução na obra.\n\nse em algum momento você precisar de apoio para a demanda do escritório, vou amar conversar 💗\n\n_posso te enviar meu portfólio?_' },
  { id: 'parceria', name: 'parceria · portfólio', text: 'estou à disposição para parcerias. será um prazer trabalhar juntas!\n\nofereço serviços de *detalhamento, executivo, modelagem e renderização*\n(vray ou ia, _ia tem ótimo custo benefício com resultados incríveis_, no site você consegue comparar print x ia) ✨\n\nsite portfólio:\n{site}\n\ninstagram:\n{instagram}' },
  { id: 'primeiro-contato', name: 'primeiro contato', text: 'oii, {cliente}, tudo bem? ✨ aqui é a {meu_nome}, obrigada pelo contato 💗\n\nme conta um pouquinho do projeto: o que você precisa (*renders, modelagem, detalhamento ou executivo*), quantas imagens ou a metragem, e para quando precisa? assim já te passo um orçamento certinho ☺️' },
  { id: 'envio-orcamento', name: 'envio do orçamento (pdf)', text: 'oii, {cliente}! te encaminhei o pdf com a proposta, _é negociável_ ☺️ fico à disposição caso queira ajustar ou conversar sobre' },
  { id: 'retorno', name: 'cobrar resposta do orçamento', text: 'oii, {cliente}, tudo bem? ✨ passando para saber se conseguiu ver a proposta {proposta} ({projeto}). se quiser ajustar alguma coisa é só me falar, fico à disposição ☺️' },
  { id: 'aprovado', name: 'orçamento aprovado · pedir sinal', text: 'que ótimo, {cliente}! fico muito feliz 💗\n\npara darmos início, o sinal é de *{valor_parcela}* via pix (chave: {pix}). assim que confirmar, me envia por favor os arquivos do projeto (dwg/skp) e as referências ✨' },
  { id: 'sinal-recebido', name: 'sinal recebido · início', text: 'oii, {cliente}! sinal recebido, obrigada 💗 já comecei o projeto {projeto} e a previsão de entrega é *{prazo}*. alterações e demora no retorno podem mudar a data (fins de semana e feriados não contam). qualquer novidade te aviso por aqui ✨' },
  { id: 'retorno-ajustes', name: 'cobrar retorno dos ajustes', text: 'oii, {cliente}, tudo bem? ✨ passando para saber se já conseguiu ver os ajustes do projeto {projeto}. fico no aguardo do seu retorno para seguirmos ☺️' },
  { id: 'retorno-aprovacao', name: 'cobrar aprovação do projeto', text: 'oii, {cliente}, tudo bem? ✨ passando para saber se conseguiu ver o projeto {projeto} e se está tudo de acordo. fico no aguardo para seguirmos ☺️' },
  { id: 'previa', name: 'envio de prévia para aprovação', text: 'oii, {cliente}! segue a prévia do projeto {projeto} ✨ dá uma olhada com calma e me diz se está tudo de acordo ou se prefere algum ajuste ☺️' },
  { id: 'cobranca', name: 'lembrete de pagamento', text: 'oii, {cliente}, tudo bem? ✨ passando para lembrar da parcela "{parcela}" do projeto {projeto}, de *{valor_parcela}*, com vencimento em {vencimento}. chave pix: {pix}\n\nobrigada 💗' },
  { id: 'cobranca-atraso', name: 'pagamento em atraso', text: 'oii, {cliente}, tudo bem? a parcela "{parcela}" do projeto {projeto}, de *{valor_parcela}*, venceu em {vencimento}. consegue verificar pra mim? chave pix: {pix}\n\nqualquer coisa me avisa, obrigada 💗' },
  { id: 'entrega', name: 'entrega final', text: 'oii, {cliente}! projeto {projeto} finalizado 🎉 os arquivos finais estão aqui: {arquivos}\n\nfoi um prazer trabalhar com você 💗 se puder, me conta o que achou do resultado ✨' },
  { id: 'depoimento', name: 'pedir depoimento / indicação', text: 'oii, {cliente}! espero que o projeto tenha ficado do jeitinho que você queria ✨ se puder deixar um depoimento rápido ou me indicar para alguém, me ajuda muito 💗' },
]

// textos padrão antigos: quem não editou recebe os novos (as editadas ficam como ela deixou)
const OLD_MESSAGE_TEXTS: Record<string, string> = Object.fromEntries(
  ([
    ['primeiro-contato', 'Oi, {cliente}! Tudo bem? Aqui é a {meu_nome}. Obrigada pelo contato! Me conta um pouquinho do projeto: o que você precisa (renders, modelagem, detalhamento…), quantas imagens ou a metragem, e para quando você precisa? Assim já te passo um orçamento certinho.'],
    ['envio-orcamento', 'Oi, {cliente}! Segue a proposta {proposta} do projeto {projeto}, no valor de {valor}. Qualquer dúvida ou ajuste é só me chamar!'],
    ['retorno', 'Oi, {cliente}! Tudo bem? Passando para saber se conseguiu ver a proposta {proposta} ({projeto}). Qualquer ajuste é só me falar. 😊'],
    ['aprovado', 'Que ótimo, {cliente}! Fico muito feliz 🤍 Para darmos início, o sinal é de {valor_parcela} via pix (chave: {pix}). Assim que confirmar, me envia por favor os arquivos do projeto (DWG/SKP) e as referências.'],
    ['sinal-recebido', 'Oi, {cliente}! Sinal recebido, obrigada! Já comecei o projeto {projeto} e a previsão de entrega é {prazo}. Alterações e demora no retorno podem mudar a data (fins de semana e feriados não contam). Qualquer novidade te aviso por aqui.'],
    ['previa', 'Oi, {cliente}! Segue a prévia do projeto {projeto}. Dá uma olhada com calma e me diz se está tudo de acordo ou se prefere algum ajuste. 😊'],
    ['cobranca', 'Oi, {cliente}! Tudo bem? Passando para lembrar da parcela "{parcela}" do projeto {projeto}, de {valor_parcela}, com vencimento em {vencimento}. Chave pix: {pix}. Obrigada!'],
    ['cobranca-atraso', 'Oi, {cliente}! Tudo bem? A parcela "{parcela}" do projeto {projeto}, de {valor_parcela}, venceu em {vencimento}. Consegue verificar para mim? Chave pix: {pix}. Obrigada!'],
    ['entrega', 'Oi, {cliente}! Projeto {projeto} finalizado 🎉 Os arquivos finais estão aqui: {arquivos}. Foi um prazer trabalhar com você! Se puder, me conta o que achou do resultado.'],
    ['depoimento', 'Oi, {cliente}! Espero que o projeto tenha ficado do jeitinho que você queria. Se puder deixar um depoimento rápido ou me indicar para alguém, me ajuda muito! 🤍'],
  ] as [string, string][]),
)

// mensagens novas que entraram depois (uma vez só: se ela apagar, não volta)
const LATER_MESSAGES = ['retorno-ajustes', 'retorno-aprovacao']
function addNewMessages(list: MessageTemplate[]): MessageTemplate[] {
  const seen = new Set(list.map((m) => m.id))
  const add = DEFAULT_MESSAGES.filter((m) => LATER_MESSAGES.includes(m.id) && !seen.has(m.id))
  return add.length ? [...list, ...add] : list
}

export function migrateMessages(list: MessageTemplate[] | undefined): MessageTemplate[] {
  if (!list?.length) return DEFAULT_MESSAGES
  const fresh = new Map(DEFAULT_MESSAGES.map((m) => [m.id, m]))
  const kept = list.map((m) => (OLD_MESSAGE_TEXTS[m.id] === m.text && fresh.has(m.id) ? { ...fresh.get(m.id)! } : m))
  const missing = DEFAULT_MESSAGES.filter((m) => ['apresentacao', 'parceria', 'retorno-ajustes', 'retorno-aprovacao'].includes(m.id) && !kept.some((k) => k.id === m.id))
  return [...missing, ...kept]
}


/** Sinal pago em demanda "aguardando sinal" → passa para "em execução". */
function autoStatus(raw: Project, prev?: Project): Project {
  // parcelas "na conclusão" acompanham o prazo combinado da demanda (sem prazo = sem data)
  const p = { ...raw, payments: raw.payments.map((x) => (!x.paidDate && payWhen(x) === 'conclusao' ? { ...x, on: 'conclusao' as const, dueDate: raw.dueDate || '' } : x)) }
  // só no momento em que o sinal PASSA a ser pago: "em alinhamento" vira "em execução".
  // Depois disso a fase é livre (dá para voltar para "em alinhamento" quando quiser).
  const signalJustPaid = !!p.payments[0]?.paidDate && !(prev?.payments.find((x) => x.id === p.payments[0].id)?.paidDate)
  if (p.status !== 'briefing' || !signalJustPaid || (prev && prev.status !== 'briefing')) return p
  return { ...p, status: 'producao', tasks: p.tasks.map((t) => (/sinal/i.test(t.text) ? { ...t, done: true } : t)) }
}

/** Perfil da Laís: usado só na prévia (Artifact) e para completar dados antigos dela.
 *  Conta nova de outra pessoa começa com o perfil em branco (DEFAULT_SETTINGS). */
export const LAIS_PROFILE = {
  brandName: 'laís',
  tagline: 'renderização · modelagem · detalhamento',
  ownerName: 'Laís',
  legalName: 'Laís Amaral Vieira',
  email: 'arq.laisav@gmail.com',
  phone: '+55 11 96928-8192',
  instagram: '@lais_3d',
  website: 'lais3d.com.br',
  pixKey: '11951233515',
}

export const DEFAULT_SETTINGS: Settings = { ...BASE_SETTINGS, services: migrateServices(DEFAULT_SERVICES), messages: DEFAULT_MESSAGES }

export function emptyData(): Data {
  return { version: 1, clients: [], projects: [], expenses: [], events: [], quotes: [], posts: [], contracts: [], briefings: [], settings: DEFAULT_SETTINGS }
}

const cacheKey = (userId?: string) => (userId ? `${KEY}:${userId}` : KEY)
/** Esquece a cópia deste navegador (usado ao voltar uma versão: a da nuvem passa a valer inteira). */
export function clearLocalCopy(userId?: string) {
  try {
    localStorage.removeItem(cacheKey(userId))
  } catch {
    /* ok */
  }
}

/** Escolhas do cadastro (nome, estúdio, começar com exemplo), guardadas até a primeira entrada. */
export const SIGNUP_KEY = 'cadastro-inicio'
/** Padrões de uma conta nova de cliente: visual próprio (a fonte e a paleta da Laís são exclusivas dela)
 *  e serviços, mensagens e pagamento genéricos. */
export function clientSettings(settings: Settings): Settings {
  const kit = PALETTES.find((p) => p.name === 'grafite')!
  return {
    ...settings,
    accent: kit.accent,
    accentSoft: kit.accentSoft,
    accentInk: kit.accentInk,
    background: kit.background,
    surface: kit.surface,
    text: kit.text,
    displayFont: CLIENT_DISPLAY,
    customFont: '',
    services: CLIENT_SERVICES,
    messages: CLIENT_MESSAGES,
    messagesV2: true,
    messagesV3: true,
    defaultPaymentTerms: CLIENT_PAYMENT_TERMS,
    paymentMethods: DEFAULT_PAYMENT_METHODS,
    proposal: { ...settings.proposal, schedule: CLIENT_SCHEDULE },
  }
}

/** Primeira vez do sistema da RDL: identidade, dados da empresa e serviços de vistoria já prontos. */
function rdlFirstRun(settings: Settings): Data {
  const st: Settings = { ...clientSettings(settings), ...RDL_SETTINGS, services: RDL_SERVICES, rdlServicosV2: true, simpleMenu: false } as Settings
  return { ...emptyData(), settings: st }
}

function firstRunData(settings: Settings): Data {
  let info: { name?: string; studio?: string; demo?: boolean; profile?: WorkProfile } = {}
  try {
    info = JSON.parse(localStorage.getItem(SIGNUP_KEY) || '{}')
    localStorage.removeItem(SIGNUP_KEY)
  } catch {
    /* ok */
  }
  const st: Settings = {
    ...clientSettings(settings),
    ...(info.studio ? { brandName: info.studio } : {}),
    ...(info.name ? { ownerName: info.name } : {}),
    ...(info.profile ? { workProfile: info.profile, services: servicesFor(info.profile) } : {}),
    simpleMenu: true, // conta nova: menu só com o essencial até a pessoa pedir "todas as funções"
  }
  return info.demo ? demoData(st) : { ...emptyData(), settings: st }
}

export const hasLocalAccount = (userId: string) => {
  try {
    return !!localStorage.getItem(cacheKey(userId))
  } catch {
    return false
  }
}

/** Prévia: a conta de cliente criada no cadastro começa com o que foi escolhido lá. */
export function seedPreviewAccount(userId: string) {
  try {
    localStorage.setItem(cacheKey(userId), JSON.stringify(firstRunData(DEFAULT_SETTINGS)))
  } catch {
    /* ok */
  }
}

function load(userId?: string): Data {
  try {
    const raw = localStorage.getItem(cacheKey(userId))
    if (!raw) return ARTIFACT ? demoData({ ...DEFAULT_SETTINGS, ...LAIS_PROFILE }) : emptyData()
    return normalize(JSON.parse(raw))
  } catch {
    return ARTIFACT ? demoData({ ...DEFAULT_SETTINGS, ...LAIS_PROFILE }) : emptyData()
  }
}

/** Garante que dados antigos/importados tenham todos os campos. */
/** Tira o que foi apagado (em qualquer aparelho) de todas as listas. */
function dropDeleted(d: Data): Data {
  if (!d.deleted?.length) return d
  const gone = new Set(d.deleted)
  const keep = <T extends { id: string }>(l: T[] | undefined) => (l ?? []).filter((x) => !gone.has(x.id))
  return { ...d, clients: keep(d.clients), projects: keep(d.projects), quotes: keep(d.quotes), expenses: keep(d.expenses), events: keep(d.events), posts: keep(d.posts), contracts: keep(d.contracts), briefings: keep(d.briefings), docs: keep(d.docs), arts: keep(d.arts), vistorias: keep(d.vistorias), avaliacoes: keep(d.avaliacoes) }
}
/** Junta o que foi apagado aqui com o que veio da nuvem (vale o apagado dos dois lados). */
export function withDeleted(remote: Partial<Data>, local?: Partial<Data>): Partial<Data> {
  const all = [...new Set([...(remote.deleted ?? []), ...(local?.deleted ?? [])])].slice(-1500)
  return all.length ? { ...remote, deleted: all } : remote
}

export function normalize(d: Partial<Data>): Data {
  return dropDeleted({ ...normalizeBase(d), deleted: d.deleted?.length ? d.deleted : undefined })
}

function normalizeBase(d: Partial<Data>): Data {
  const base = emptyData()
  return {
    version: 1,
    demo: d.demo,
    clients: (d.clients ?? []).map((c) => ({ ...c, name: titleCase(c.name), type: (c.type as string) === 'incorporadora' ? 'construtora' : c.type, history: c.history ?? [] })),
    projects: (d.projects ?? []).map((p) => ({
      ...p,
      timerStart: p.timerStart ?? null,
      payments: p.payments ?? [],
      extras: p.extras ?? [],
      tasks: p.tasks ?? [],
      timeLogs: p.timeLogs ?? [],
    })),
    expenses: d.expenses ?? [],
    events: d.events ?? [],
    posts: d.posts ?? [],
    contracts: d.contracts ?? [],
    briefings: d.briefings ?? [],
    docs: d.docs ?? [],
    arts: d.arts ?? [],
    vistorias: d.vistorias ?? [],
    avaliacoes: d.avaliacoes ?? [],
    notices: (d.notices ?? []).slice(-200),
    quotes: (d.quotes ?? []).map((q) => ({
      ...q,
      sentAt: q.sentAt ?? (q.status === 'rascunho' ? '' : q.createdAt),
      mode: q.mode ?? 'escopo',
      pdf: q.pdf ?? true,
      area: q.area ?? 0,
      clientLabel: q.clientLabel ?? '',
      schedule: q.schedule ?? DEFAULT_PROPOSAL.schedule,
      paymentTerms: !q.paymentTerms || /^50% (no aceite|de entrada|de sinal)/.test(q.paymentTerms) ? PAYMENT_TERMS : q.paymentTerms,
      options: (q.options ?? []).map((o) =>
        o.items
          ? o
          : {
              ...o,
              // opção antiga (lista de textos + valor único) vira serviços
              items: (o.included ?? []).filter(Boolean).map((t, i) => ({
                id: uid(),
                service: '',
                title: t,
                detail: '',
                description: '',
                quantity: 1,
                complexity: 'media' as const,
                price: i === 0 ? o.price ?? 0 : 0,
                auto: false,
              })),
              note: o.summary ?? '',
              discount: 0,
              discountNote: '',
            },
      ),
      chosenOption: q.chosenOption ?? '',
      discountNote: q.discountNote ?? '',
      files: q.files ?? DEFAULT_PROPOSAL.files,
      items: q.items.map((i) => {
        const old = i as typeof i & { unitPrice?: number }
        return i.price !== undefined
          ? i
          : { ...i, title: '', detail: '', complexity: 'media' as const, price: (old.quantity ?? 1) * (old.unitPrice ?? 0), auto: false }
      }),
    })),
    settings: migrateSettings(
      {
        ...base.settings,
        ...(d.settings ?? {}),
        // modelo novo da proposta substitui o anterior (version < 2)
        proposal: (d.settings?.proposal?.version ?? 0) >= 2 ? { ...DEFAULT_PROPOSAL, ...d.settings!.proposal } : DEFAULT_PROPOSAL,
        email: d.settings?.email ?? '',
        // antes desta versão o teto do MEI vinha ligado por padrão; ela trabalha como pessoa física
        meiLimit: d.settings?.proposal ? (d.settings.meiLimit ?? 0) : 0,
        // pagamento padrão do modelo (textos antigos são trocados)
        defaultPaymentTerms: !d.settings?.defaultPaymentTerms || /^50% (no aceite|de entrada|de sinal)/.test(d.settings.defaultPaymentTerms) ? PAYMENT_TERMS : d.settings.defaultPaymentTerms,
        phone: d.settings?.phone ?? '',
        instagram: d.settings?.instagram ?? '',
        website: d.settings?.website ?? '',
        // padrão de rodadas de ajuste passou a ser 1 (uma vez só; depois vale o que ela escolher)
        defaultRevisions: d.settings?.revisionsV1 ? d.settings.defaultRevisions : 1,
        revisionsV1: true,
        complexity: { ...base.settings.complexity, ...(d.settings?.complexity ?? {}) },
        services: organizeOnce(d, addSlides(d.settings?.slidesV1, (!d.settings?.services || d.settings.services.some((x) => !x.pricing) ? migrateServices(DEFAULT_SERVICES) : migrateServices(d.settings.services.map((x) => ({ ...x, tiers: x.tiers ?? [], min: x.min ?? 0 })))).map((x) =>
          // imagens não encarecem por pavimento (uma vez só; depois vale o que ela marcar)
          !d.settings?.imagesV1 && (x.id === 'render-vray' || x.id === 'render-ia') ? { ...x, perFloor: false } : x,
        ))),
        imagesV1: true,
        slidesV1: true,
        servicesGroupsV1: !!d.settings?.servicesGroupsV1 || !defaultTable(d),
        // mensagens no jeito dela (uma vez só; as que ela editou ficam como estão)
        messages: !d.settings?.messagesV2 ? migrateMessages(d.settings?.messages) : d.settings.messagesV3 ? (d.settings.messages ?? DEFAULT_MESSAGES) : addNewMessages(d.settings.messages ?? DEFAULT_MESSAGES),
        messagesV2: true,
        messagesV3: true,
      },
      d.settings,
    ),
  }
}

/** Tabela de exemplo sem mexer (conta nova): fica como está até a pessoa montar a dela. */
const defaultTable = (d: Partial<Data>) => {
  const raw = JSON.stringify(d.settings?.services ?? null)
  return !d.settings?.services || raw === JSON.stringify(CLIENT_SERVICES) || raw === JSON.stringify(servicesFor(d.settings?.workProfile))
}
/** Uma vez só: serviços sem área vão para a área certa e repetidos sem uso se juntam (valores e orçamentos não mudam). */
function organizeOnce(d: Partial<Data>, list: ServiceDef[]): ServiceDef[] {
  if (d.settings?.servicesGroupsV1 || defaultTable(d)) return list
  const used = new Set<string>()
  for (const q of d.quotes ?? []) for (const i of [...(q.items ?? []), ...(q.options ?? []).flatMap((o) => o.items ?? [])]) if (i.service) used.add(i.service)
  for (const p of d.projects ?? []) if (p.service) used.add(p.service)
  return organizeServices(list, d.settings?.workProfile, used)
}

/** Dados salvos com a identidade antiga recebem as cores e fontes do site. */
function migrateSettings(s: Settings, saved?: Partial<Settings>): Settings {
  if ((saved?.themeVersion ?? 0) >= 2) return s
  const v = DEFAULT_SETTINGS
  return {
    ...s,
    themeVersion: 2,
    brandName: !saved?.brandName || saved.brandName === 'Lais 3D' ? v.brandName : s.brandName,
    tagline: !saved?.tagline || saved.tagline === 'Visualização arquitetônica' ? v.tagline : s.tagline,
    ownerName: !saved?.ownerName || saved.ownerName === 'Lais' ? v.ownerName : s.ownerName,
    accent: v.accent,
    accentSoft: v.accentSoft,
    accentInk: v.accentInk,
    background: v.background,
    surface: v.surface,
    text: v.text,
    displayFont: v.displayFont,
    bodyFont: v.bodyFont,
    radius: v.radius,
    uppercaseLabels: v.uppercaseLabels,
  }
}

type Collection = 'clients' | 'projects' | 'expenses' | 'events' | 'quotes' | 'posts' | 'contracts' | 'briefings' | 'docs' | 'notices' | 'arts' | 'vistorias' | 'avaliacoes'
type Item<C extends Collection> = NonNullable<Data[C]>[number]

export type SyncStatus = 'local' | 'loading' | 'saving' | 'saved' | 'offline'

interface Store {
  data: Data
  upsert: <C extends Collection>(c: C, item: Item<C>) => void
  remove: (c: Collection, id: string) => void
  setSettings: (patch: Partial<Settings>) => void
  replaceAll: (d: Data) => void
  lastSaved: Date | null
  sync: SyncStatus
  userEmail: string
  userId: string
  agenda: AgendaStatus // publicação da agenda do celular
  publishAgendaNow: () => Promise<boolean>
  isSample: boolean // mostrando o exemplo (não salva)
  showSample: (on: boolean) => void
}

export interface AgendaStatus {
  state: 'idle' | 'ok' | 'erro'
  at?: Date
  error?: string
}

/** Erro de conexão (não chegou a falar com o servidor), e não de permissão. */
export const isNetworkError = (msg?: string) => /networkerror|failed to fetch|load failed|network ?request failed|fetch resource|err_|timeout|aborted/i.test(msg ?? '')

// só republica quando o conteúdo da agenda muda (a hora de geração não conta)
const agendaSignature = (ics: string) => ics.replace(/^DTSTAMP:.*$/gm, '')

const Ctx = createContext<Store | null>(null)

const hasContent = (d: Data) => !d.demo && (d.clients.length > 0 || d.projects.length > 0 || d.quotes.length > 0 || d.expenses.length > 0)

/** Com `userId`, os dados vivem na nuvem; o navegador guarda só uma cópia de trabalho. */
export function StoreProvider({ children, userId, userEmail = '', preview = false }: { children: ReactNode; userId?: string; userEmail?: string; preview?: boolean }) {
  // preview: "ver como cliente" da dona — conta nova de cliente só em memória (nada é salvo)
  const cloud = CLOUD && !!userId && !preview
  // "ver como cliente": como uma assinante que já usa o sistema e ainda não viu a última atualização
  // (as novidades da atualização mais recente abrem sozinhas, igual abrem para quem assina)
  const [data, setData] = useState<Data>(() => (preview ? { ...emptyData(), settings: { ...clientSettings(DEFAULT_SETTINGS), brandName: 'estúdio exemplo', ownerName: 'Ana', welcomed: true, tour: 'feito', newsSeen: previewSeenNews() } } : userId === RDL_ID && !CLOUD && !hasLocalAccount(RDL_ID) ? rdlFirstRun(DEFAULT_SETTINGS) : load(userId)))
  const [agenda, setAgenda] = useState<AgendaStatus>({ state: 'idle' })
  const agendaSent = useRef('')
  const publishAgendaFor = useCallback(
    async (d: Data, force = false) => {
      if (!cloud || !userId) return false
      const token = d.settings.calendarToken
      const ics = token ? buildICS(d, `${(d.settings.brandName || 'meu estúdio').replace(/\.$/, '')} · agenda`) : ''
      const sig = `${token}|${agendaSignature(ics)}`
      if (!force && sig === agendaSent.current) return true
      try {
        await publishAgenda(userId, token, ics)
        agendaSent.current = sig
        setAgenda({ state: 'ok', at: new Date() })
        return true
      } catch (e) {
        const error = e instanceof Error ? e.message : String(e)
        setAgenda({ state: 'erro', error })
        // falha de conexão (internet, bloqueador, rede instável): tenta de novo sozinha daqui a 1 minuto
        if (isNetworkError(error) && !agendaRetry.current)
          agendaRetry.current = setTimeout(() => {
            agendaRetry.current = undefined
            void latestPublish.current(latestData.current, true)
          }, 60_000)
        return false
      }
    },
    [cloud, userId],
  )
  const agendaRetry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const latestPublish = useRef(publishAgendaFor)
  latestPublish.current = publishAgendaFor
  const latestData = useRef(data)
  latestData.current = data
  // voltou a internet: publica na hora
  useEffect(() => {
    const on = () => void latestPublish.current(latestData.current)
    window.addEventListener('online', on)
    return () => window.removeEventListener('online', on)
  }, [])
  // modo exemplo: dados fictícios só em memória — nada é salvo nem enviado para a nuvem
  const [sample, setSample] = useState<Data | null>(null)
  const sampleOn = useRef(false)
  sampleOn.current = !!sample
  const setActive = useCallback((fn: (d: Data) => Data) => (sampleOn.current ? setSample((d) => (d ? fn(d) : d)) : setData(fn)), [])
  const [lastSaved, setLastSaved] = useState<Date | null>(null)
  const [sync, setSync] = useState<SyncStatus>(cloud ? 'loading' : 'local')
  const first = useRef(true)
  // a versão exata que veio da nuvem: só ela não é reenviada (se algo mudou aqui no mesmo instante, envia)
  const veioDaNuvem = useRef<Data | null>(null)
  const remoteAt = useRef<string>('') // updated_at da última versão conhecida da nuvem
  const pending = useRef(false)
  const baseGuardada = useRef<Data | null>(null) // a base que já está guardada neste aparelho
  const baseRef = useRef<Data | null>(null) // última versão que este aparelho sabe que está na nuvem

  /* Junta a versão deste aparelho com a que está na nuvem. Se nada daqui ficou por enviar, vale a nuvem:
     a cópia deste aparelho pode ser antiga e não pode passar por cima do que foi feito em outro. */
  const juntar = async (mine: Data, remoto: Data, base: Data | null): Promise<{ data: Data; theirs: Data }> => {
    const theirs = normalize(withDeleted(remoto, mine))
    if (base) return { data: normalize(merge3(base, mine, theirs)), theirs }
    if (!temNaoEnviado(userId)) return { data: theirs, theirs }
    const antes = await leBase(userId!)
    return { data: normalize(antes ? merge3(antes, mine, theirs) : juntaSemBase(mine, theirs)), theirs }
  }

  /* Salva na nuvem sem apagar o que outro aparelho salvou nesse meio-tempo:
     se a nuvem mudou (ou se este aparelho abriu sem internet e ainda não a viu), junta as duas versões
     e tenta de novo. Devolve o que ficou salvo. */
  const saveToCloud = async (d: Data): Promise<Data> => {
    let at = remoteAt.current
    let base = baseRef.current
    for (let i = 0; i < 4; i++) {
      if (at || i > 0) {
        try {
          at = await pushRemoteIf(userId!, d, at)
          remoteAt.current = at
          baseRef.current = d
          return d
        } catch (e) {
          if (!(e instanceof SaveConflict)) throw e
        }
      }
      const remote = await fetchRemote(userId!)
      if (!remote) {
        if (at) throw new Error('a conta não foi encontrada na nuvem')
        continue // conta nova: a próxima volta cria
      }
      const j = await juntar(d, remote.data, base)
      d = j.data
      base = j.theirs
      at = remote.updatedAt
    }
    throw new Error('não foi possível salvar: a conta mudou várias vezes seguidas')
  }
  // depois de juntar com outro aparelho: mostra a versão junta sem perder o que foi digitado enquanto isso
  const applySaved = (sent: Data, saved: Data) => {
    if (saved === sent) return
    if (dataRef.current === sent) {
      veioDaNuvem.current = saved
      setData(saved)
    } else setData((cur) => normalize(merge3(sent, cur, saved)))
  }

  /** Envia e só dá por salvo se nada mudou na tela enquanto enviava. */
  const envia = async (sent: Data) => {
    const saved = await saveToCloud(sent)
    if (dataRef.current === sent) {
      pending.current = false
      marcaNaoEnviado(userId!, false)
      setSync('saved')
      setLastSaved(new Date())
      if (saved === sent) {
        baseGuardada.current = saved
        void guardaBase(userId!, saved)
      }
    }
    applySaved(sent, saved)
  }
  const enviaRef = useRef(envia)
  enviaRef.current = envia

  // 1) ao entrar: busca a versão da nuvem antes de qualquer envio
  useEffect(() => {
    if (!cloud) return
    let alive = true
    ;(async () => {
      try {
        const remote = await fetchRemote(userId!)
        if (!alive) return
        if (remote) {
          // o que foi feito aqui e não chegou a ser enviado (sem internet, aba fechada na hora) entra junto
          const { data: d, theirs } = await juntar(dataRef.current, remote.data, null)
          if (!alive) return
          remoteAt.current = remote.updatedAt
          baseRef.current = theirs
          if (JSON.stringify(d) === JSON.stringify(normalize(remote.data))) veioDaNuvem.current = d
          setData(d)
          // ao entrar, garante que a agenda do celular está em dia (ex.: se a última publicação falhou)
          if (d.settings.calendarToken) void publishAgendaFor(d)
        } else {
          // primeira vez: sobe o que já existia neste navegador (se for real)
          const local = load(userId)
          const legacy = load()
          const fresh = userId === RDL_ID ? rdlFirstRun(local.settings) : firstRunData(local.settings)
          const start = hasContent(local) ? local : hasContent(legacy) ? legacy : fresh
          remoteAt.current = await pushRemote(userId!, start)
          baseRef.current = start
          veioDaNuvem.current = start
          setData(start)
        }
        setSync('saved')
        setLastSaved(new Date())
      } catch {
        if (alive) setSync('offline')
      }
    })()
    return () => {
      alive = false
    }
  }, [cloud, userId])

  // 2) a cada mudança: cópia local na hora, nuvem logo em seguida
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    if (preview) {
      setLastSaved(new Date())
      return
    }
    try {
      localStorage.setItem(cacheKey(userId), JSON.stringify(data))
      // marca antes de enviar: se a aba fechar agora, a mudança é enviada na próxima abertura
      if (cloud && data !== veioDaNuvem.current) marcaNaoEnviado(userId!, true)
      if (cloud && baseRef.current && baseRef.current !== baseGuardada.current) {
        baseGuardada.current = baseRef.current
        void guardaBase(userId!, baseRef.current)
      }
    } catch {
      if (!cloud) toast('Não foi possível salvar neste navegador. Faça um backup em Configurações.')
    }
    if (!cloud) {
      setLastSaved(new Date())
      return
    }
    if (data === veioDaNuvem.current) {
      marcaNaoEnviado(userId!, false)
      return
    }
    if (sync === 'loading') return
    pending.current = true
    setSync('saving')
    const t = setTimeout(async () => {
      try {
        await envia(data)
        if (data.settings.calendarToken || agendaSent.current) void publishAgendaFor(data)
      } catch {
        setSync('offline')
      }
    }, 700)
    return () => clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data])

  // 3) ao voltar para a aba / reconectar: pega alterações feitas em outro aparelho
  useEffect(() => {
    if (!cloud) return
    const refresh = async () => {
      // trocou de aba ou bloqueou o celular com algo por enviar: envia já, sem esperar
      if (document.visibilityState !== 'visible') {
        if (pending.current && remoteAt.current) await enviaRef.current(dataRef.current).catch(() => setSync('offline'))
        return
      }
      try {
        if (pending.current) return await enviaRef.current(dataRef.current) // ficou sem internet: reenvia
        const remote = await fetchRemote(userId!)
        if (remote && Date.parse(remote.updatedAt) > Date.parse(remoteAt.current || '0')) {
          // junta o que mudou lá com o que mudou aqui (nada se perde); o que foi apagado aqui continua apagado
          const mine = dataRef.current
          const { data: merged, theirs } = await juntar(mine, remote.data, baseRef.current)
          if (dataRef.current !== mine) return // mexeu na tela enquanto juntava: a próxima volta junta
          remoteAt.current = remote.updatedAt
          baseRef.current = theirs
          if (JSON.stringify(merged) === JSON.stringify(theirs)) veioDaNuvem.current = merged
          setData(merged)
        }
        setSync('saved')
      } catch {
        setSync('offline')
      }
    }
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    window.addEventListener('online', refresh)
    const iv = setInterval(refresh, 60_000)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
      window.removeEventListener('online', refresh)
      clearInterval(iv)
    }
  }, [cloud, userId])

  const dataRef = useRef(data)
  dataRef.current = data
  const viewRef = useRef(data)
  viewRef.current = sample ?? data

  const upsert = useCallback(<C extends Collection>(c: C, raw: Item<C>) => {
    setActive((d) => {
      const list = (d[c] ?? []) as Item<C>[]
      const prev = list.find((x) => x.id === raw.id)
      // a tela montou o item com a versão que ela via; se ele mudou nesse instante (chegou da nuvem, dois avisos
      // juntos), junta campo a campo em vez de passar por cima
      const visto = ((viewRef.current[c] ?? []) as Item<C>[]).find((x) => x.id === raw.id)
      const novo = prev && visto && prev !== visto ? merge3(visto, raw, prev) : raw
      const item = (c === 'projects' ? autoStatus(novo as Project, prev as Project | undefined) : novo) as Item<C>
      const exists = list.some((x) => x.id === item.id)
      const next = exists ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item]
      return { ...d, [c]: next }
    })
  }, [])

  const remove = useCallback((c: Collection, id: string) => {
    if (sampleOn.current) toast('Você está vendo o exemplo: nada é apagado de verdade. Toque no olho (“exemplo”) para voltar aos seus dados.')
    setActive((d) => {
      // guarda o id apagado: se outro aparelho aberto salvar a versão antiga, o item não volta
      const next: Data = { ...d, [c]: ((d[c] ?? []) as { id: string }[]).filter((x) => x.id !== id), deleted: [...(d.deleted ?? []), id].slice(-1500) }
      // limpeza em cascata
      if (c === 'clients') {
        const pids = new Set(d.projects.filter((p) => p.clientId === id).map((p) => p.id))
        const dele = (l?: { id: string; clientId?: string }[]) => (l ?? []).filter((x) => x.clientId === id).map((x) => x.id)
        next.deleted = [...(next.deleted ?? []), ...pids, ...dele(d.quotes), ...dele(d.briefings), ...dele(d.docs)].slice(-1500)
        next.projects = d.projects.filter((p) => p.clientId !== id)
        next.quotes = d.quotes.filter((q) => q.clientId !== id)
        next.briefings = (d.briefings ?? []).filter((b) => b.clientId !== id)
        next.docs = (d.docs ?? []).filter((x) => x.clientId !== id)
        next.events = d.events.map((e) => (pids.has(e.projectId) ? { ...e, projectId: '' } : e))
      }
      if (c === 'projects') {
        next.events = d.events.map((e) => (e.projectId === id ? { ...e, projectId: '' } : e))
        next.quotes = d.quotes.map((q) => (q.projectId === id ? { ...q, projectId: '', projectRemoved: true } : q))
      }
      return next
    })
  }, [])

  const setSettings = useCallback((patch: Partial<Settings>) => {
    setActive((d) => ({ ...d, settings: { ...d.settings, ...patch } }))
  }, [])

  const replaceAll = useCallback((d: Data) => setActive(() => normalize(d)), [setActive])

  const view = sample ?? data
  const showSample = useCallback(
    (on: boolean) => setSample(on ? { ...demoData(data.settings), demo: false } : null),
    [data.settings],
  )
  const publishAgendaNow = useCallback(() => publishAgendaFor(dataRef.current, true), [publishAgendaFor])
  const value = useMemo(
    () => ({ data: view, upsert, remove, setSettings, replaceAll, lastSaved, sync, userEmail, userId: userId ?? '', agenda, publishAgendaNow, isSample: !!sample, showSample }),
    [view, upsert, remove, setSettings, replaceAll, lastSaved, sync, userEmail, userId, agenda, publishAgendaNow, sample, showSample],
  )
  // a tela de entrada fica até o P terminar de se desenhar (0,8 s + um respiro), mesmo que os dados cheguem antes
  const introShown = useRef(false)
  const [introHold, setIntroHold] = useState(false)
  useEffect(() => {
    if (sync !== 'loading' || introShown.current) return
    introShown.current = true
    setIntroHold(true)
    setTimeout(() => setIntroHold(false), 1000)
  }, [sync])
  // tela de entrada: sempre com a marca da plataforma (o estúdio de quem usa aparece depois, dentro do sistema)
  if (sync === 'loading' || introHold) return <div className="loading-screen"><BrandMark place="carregando" size={64} className="is-drawing" /><span className="brand-name">{PLATFORM.name}</span><p className="muted small">carregando seus dados…</p></div>
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useStore() {
  const s = useContext(Ctx)
  if (!s) throw new Error('StoreProvider ausente')
  return s
}

/* ---------- dados de exemplo ---------- */

/** Os dados de exemplo ainda estão no sistema (mesmo com o aviso oculto)? */
export const hasDemoData = (d: Data) => d.clients.some((c) => c.name === 'Mariana Costa' && c.company === 'Costa Arquitetura')

export function demoData(settings: Settings): Data {
  const t = today()
  const c = (name: string, company: string, type: Data['clients'][number]['type'], city: string, origin: string) => ({
    id: uid(),
    name,
    company,
    type,
    email: `${name.split(' ')[0].toLowerCase()}@exemplo.com`,
    phone: '(31) 99999-0000',
    instagram: `@${name.split(' ')[0].toLowerCase()}.arq`,
    city,
    document: '',
    origin,
    notes: '',
    favorite: false,
    archived: false,
    history: [] as { id: string; date: string; text: string }[],
    createdAt: addDays(t, -120),
  })
  const clients: Data['clients'] = [
    c('Mariana Costa', 'Costa Arquitetura', 'escritorio', 'Belo Horizonte', 'Indicação'),
    c('Rafael Lima', 'Lima Interiores', 'designer', 'Nova Lima', 'Instagram'),
    c('Construtora Horizonte', 'Horizonte Engenharia', 'construtora', 'Contagem', 'Site'),
    c('Beatriz Souza', '', 'arquiteto', 'Belo Horizonte', 'Indicação'),
    c('Pedro Alves', 'UFMG', 'estudante', 'Belo Horizonte', 'Faculdade'),
  ]
  clients[0].favorite = true
  clients[0].history = [
    { id: uid(), date: addDays(t, -30), text: 'Prefere receber prévias em baixa resolução pelo WhatsApp antes do render final.' },
    { id: uid(), date: addDays(t, -6), text: 'Fechou o living e a cozinha do Savassi; pediu mais uma vista da bancada.' },
  ]
  const [mari, rafa, horiz, bia, pedro] = clients

  const mk = (
    client: string,
    title: string,
    service: string,
    quantity: number,
    value: number,
    status: Data['projects'][number]['status'],
    priority: Data['projects'][number]['priority'],
    startOffset: number,
    dueOffset: number,
    mode: Parameters<typeof splitPayments>[1],
    paidCount: number,
  ) => {
    const start = addDays(t, startOffset)
    const due = addDays(t, dueOffset)
    const payments = splitPayments(value, mode, start, due).map((p, i) => (i < paidCount ? { ...p, paidDate: p.dueDate } : p))
    return {
      id: uid(),
      clientId: client,
      title,
      service,
      quantity,
      description: '',
      status,
      priority,
      startDate: start,
      dueDate: due,
      deliveredDate: status === 'entregue' ? due : null,
      value,
      discount: 0,
      payments,
      revisionsIncluded: 2,
      revisionsUsed: status === 'revisao' ? 1 : 0,
      estimatedHours: quantity * 6,
      timeLogs: status === 'briefing' ? [] : [{ id: uid(), date: start, hours: quantity * 3, note: 'Modelagem e setup de luz' }],
      tasks: DEFAULT_TASKS.map((text, i) => ({
        id: uid(),
        text,
        // quantas etapas já foram feitas em cada status
        done: i < (({ briefing: 0, producao: 2, revisao: 4, aguardando: 4, entregue: 6, pausado: 1, cancelado: 0 } as Record<string, number>)[status] ?? 0),
      })),
      filesLink: '',
      timerStart: null,
      notes: '',
      createdAt: start,
    }
  }

  const projects: Data['projects'] = [
    mk(mari.id, 'Apartamento Savassi — living e cozinha', 'render-vray', 4, 1800, 'producao', 'alta', -6, 3, '50-50', 1),
    mk(rafa.id, 'Suíte master — Casa Vila da Serra', 'render-vray', 3, 1350, 'revisao', 'media', -12, 1, '50-50', 1),
    mk(horiz.id, 'Edifício Aurora — fachada e áreas comuns', 'render-vray', 6, 3300, 'briefing', 'media', 2, 20, '50-50', 0),
    mk(bia.id, 'Planta humanizada — Casa Pampulha', 'planta-hum', 2, 600, 'aguardando', 'baixa', -9, -1, 'avista', 1),
    mk(mari.id, 'Loja Lourdes — fachada', 'render-vray', 2, 1100, 'entregue', 'media', -40, -25, '50-50', 2),
    mk(horiz.id, 'Decorado — apartamento 2 quartos', 'render-vray', 5, 2250, 'entregue', 'alta', -70, -50, '50-50', 1),
    mk(pedro.id, 'Renders para TCC — biblioteca', 'render-ia', 2, 600, 'producao', 'baixa', -3, 9, '50-50', 1),
    mk(rafa.id, 'Home office — Buritis', 'render-vray', 2, 900, 'entregue', 'media', -100, -85, 'avista', 1),
  ]

  const expenses = [
    { id: uid(), description: 'D5 Render Pro', category: 'software' as const, amount: 190, date: addDays(t, -150), recurring: true, notes: '' },
    { id: uid(), description: 'SketchUp Pro', category: 'software' as const, amount: 170, date: addDays(t, -150), recurring: true, notes: '' },
    { id: uid(), description: 'Carnê-leão (IR)', category: 'impostos' as const, amount: 120, date: addDays(t, -150), recurring: true, notes: '' },
    { id: uid(), description: 'Biblioteca de modelos 3D', category: 'cursos' as const, amount: 120, date: addDays(t, -10), recurring: false, notes: '' },
    { id: uid(), description: 'Anúncio Instagram', category: 'marketing' as const, amount: 80, date: addDays(t, -4), recurring: false, notes: '' },
  ]

  const events: Data['events'] = [
    { id: uid(), title: 'Call de briefing — Edifício Aurora', date: addDays(t, 1), time: '10:00', type: 'reuniao' as const, projectId: projects[2].id, notes: '', done: false },
    { id: uid(), title: 'Orientação TCC', date: addDays(t, 2), time: '14:00', type: 'faculdade' as const, projectId: '', notes: '', done: false },
    { id: uid(), title: 'Entrega prévia living', date: addDays(t, 1), time: '18:00', type: 'entrega' as const, projectId: projects[0].id, notes: '', done: false },
    { id: uid(), title: 'Prova — Urbanismo', date: addDays(t, 6), time: '19:00', type: 'faculdade' as const, projectId: '', notes: '', done: false },
  ]

  const quotes: Data['quotes'] = [
    {
      id: uid(),
      number: 1,
      clientId: bia.id,
      title: 'Renders — Casa Pampulha',
      mode: 'escopo' as const,
      pdf: true,
      area: 0,
      clientLabel: '',
      options: [],
      chosenOption: '',
      discountNote: '',
      files: 'PDF e arquivo editável do layout.',
      schedule: DEFAULT_PROPOSAL.schedule,
      items: [
        { id: uid(), service: 'render-vray', title: 'renderização V-Ray', detail: '5 imagens', description: 'living, jantar, cozinha e 2 vistas da fachada', quantity: 5, complexity: 'media' as const, price: 370, auto: true },
        { id: uid(), service: 'modelagem', title: 'modelagem 3d', detail: '', description: 'modelagem completa a partir do DWG, com mobiliário', quantity: 140, complexity: 'media' as const, price: 1092, auto: true },
      ],
      discount: 62,
      urgency: false,
      deadlineDays: 10,
      validityDays: 15,
      revisions: 2,
      paymentTerms: settings.defaultPaymentTerms,
      notes: '',
      status: 'enviado' as const,
      sentAt: addDays(t, -5),
      createdAt: addDays(t, -5),
      projectId: '',
    },
  ]

  // instagram: algumas postagens do mês (exemplo)
  const post = (days: number, time: string, format: SocialPost['format'], pillar: string, title: string, status: SocialPost['status']): SocialPost => ({
    id: uid(),
    date: addDays(t, days),
    time,
    format,
    pillar,
    title,
    hook: title,
    script: '',
    caption: '',
    art: '',
    cta: 'orçamento pelo link da bio',
    hashtags: '#arquitetura #render3d #designdeinteriores',
    status,
  })
  const posts: SocialPost[] = [
    post(-6, '12:00', 'carrossel', 'dicas', 'como escolher a iluminação da sala', 'postado'),
    post(-2, '19:00', 'reels', 'portfolio', 'antes × depois: Casa Pampulha', 'postado'),
    post(1, '12:00', 'post', 'processo', 'como é contratar um projeto comigo', 'pronto'),
    post(3, '19:00', 'reels', 'portfolio', 'tour pelo living do Apartamento Savassi', 'produzindo'),
    post(6, '12:00', 'carrossel', 'dicas', '5 erros comuns na planta do apartamento', 'ideia'),
  ]
  // contrato de exemplo, já preenchido com os dados do orçamento enviado
  const q0 = quotes[0]
  const vars: Record<string, string> = {
    contratante: bia.name,
    doc_contratante: 'CPF 123.456.789-09',
    endereco_contratante: 'Rua das Flores, 120, Belo Horizonte',
    email_contratante: bia.email,
    telefone_contratante: bia.phone,
    contratada: settings.legalName || settings.ownerName || 'Ana Ribeiro',
    doc_contratada: 'CPF 987.654.321-00',
    endereco_contratada: 'Av. Afonso Pena, 1000, Belo Horizonte',
    email_contratada: settings.email || 'ana@exemplo.com',
    telefone_contratada: settings.phone || '(31) 99999-0000',
    projeto: q0.title,
    servicos: '• renderização V-Ray (5 imagens)\n• modelagem 3d',
    valor: 'R$ 1.400,00',
    valor_extenso: 'mil e quatrocentos reais',
    pagamento: settings.defaultPaymentTerms,
    prazo: '10 dias úteis',
    prazo_dias: '10',
    quantidade: '5',
    entrada: 'R$ 700,00',
    saldo: 'R$ 700,00',
    foro: 'Belo Horizonte/MG',
    revisoes: '2',
    arquivos: q0.files,
    orcamento: '#001',
    cidade: 'Belo Horizonte - MG',
    data: new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }),
    etapas: '1. Modelagem 3D — a partir do DWG, com mobiliário\n2. Renderização — 5 imagens em alta resolução\n3. Ajustes — até 2 rodadas',
    cronograma: '• Modelagem 3D: 5 dias úteis\n• Renderização: 5 dias úteis\n• Ajustes: 3 dias úteis',
    prazo_total: '13 dias úteis',
    pagamento_etapas: '• 50% (R$ 700,00) na assinatura deste contrato\n• 50% (R$ 700,00) na entrega das imagens finais',
  }
  const tpl = CLIENT_CONTRACTS[0]
  const contracts = [{ id: uid(), title: `Contrato — ${q0.title}`, quoteId: q0.id, clientId: bia.id, templateId: tpl.id, body: tpl.body.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m), status: 'enviado' as const, createdAt: addDays(t, -3) }]

  // cliente final de exemplo (plano Estúdio): ficha completa, briefing respondido, cronograma, obra, custos e painel
  const fam: Data['clients'][number] = c('Juliana e Marcos Prado', '', 'final', 'Belo Horizonte', 'Instagram')
  fam.profile = { profession: 'médica e engenheiro', marital: 'casada(o)', household: 'o casal e a filha Helena, de 4 anos', kids: '1 (4 anos)', pets: 'um gato, o Tom', routine: 'os dois trabalham fora; à noite e no fim de semana cozinham juntos e recebem os pais', style: 'aconchegante, contemporâneo', propertyType: 'apartamento', propertyOwnership: 'próprio', propertyAddress: 'Rua Paraíba, 500 — Funcionários', propertyArea: '120', investment: 'R$ 80 a 100 mil', deadline: 'mudar em março' }
  fam.panel = { token: 'exemplo-familia', enabled: true, showPayments: true, showVisits: true, showQuotes: true, showBriefings: true, message: 'Estamos no anteprojeto: a apresentação está marcada para quinta.', next: { date: addDays(t, 4), text: 'apresentação do anteprojeto' } }
  clients.push(fam)
  const reforma: Data['projects'][number] = mk(fam.id, 'Reforma apartamento Funcionários — interiores', 'render-vray', 1, 14500, 'producao', 'alta', -20, 60, '50-50', 1)
  reforma.kind = 'final'
  reforma.phases = [
    { id: uid(), name: 'Levantamento e briefing', start: addDays(t, -20), due: addDays(t, -15), done: true, doneAt: addDays(t, -15) },
    { id: uid(), name: 'Estudo preliminar', start: addDays(t, -14), due: addDays(t, -4), done: true, doneAt: addDays(t, -5) },
    { id: uid(), name: 'Anteprojeto', start: addDays(t, -3), due: addDays(t, 10) },
    { id: uid(), name: 'Projeto executivo', start: addDays(t, 11), due: addDays(t, 40) },
    { id: uid(), name: 'Acompanhamento de obra', start: addDays(t, 41), due: addDays(t, 120) },
  ]
  reforma.visits = [
    { id: uid(), date: addDays(t, -18), title: 'Levantamento do apartamento', notes: 'Medidas conferidas com a planta. Pé-direito 2,60 m; viga na sala a 2,35 m.', next: 'Pedir planta elétrica ao condomínio.', photos: [] },
    { id: uid(), date: addDays(t, -2), title: 'Visita com o marceneiro', notes: 'Conferidos os pontos da cozinha e do home office.', next: 'Orçamento da marcenaria até sexta.', photos: [] },
  ]
  reforma.costs = [
    { id: uid(), date: addDays(t, -18), description: 'Deslocamento (Uber)', category: 'deslocamento', amount: 46 },
    { id: uid(), date: addDays(t, -10), description: 'Impressão das pranchas A3', category: 'impressão', amount: 38 },
  ]
  reforma.portal = { token: 'exemplo-obra', enabled: true, showPayments: true, showFiles: true, showVisits: true, message: 'Anteprojeto em andamento.' }
  projects.push(reforma)
  events.push({ id: uid(), title: 'Apresentação do anteprojeto — Prado', date: addDays(t, 4), time: '19:00', type: 'reuniao' as const, projectId: reforma.id, notes: 'levar amostras de piso', done: false })
  quotes.push({ ...quotes[0], id: uid(), number: 2, clientId: fam.id, title: 'Projeto de interiores — Apartamento Funcionários', area: 120, status: 'aprovado' as const, sentAt: addDays(t, -25), createdAt: addDays(t, -26), projectId: reforma.id, items: [{ id: uid(), service: 'render-vray', title: 'projeto de interiores completo', detail: '120 m²', description: 'estudo, anteprojeto, executivo e acompanhamento', quantity: 1, complexity: 'media' as const, price: 14500, auto: false }], discount: 0 })
  quotes.push({ ...quotes[0], id: uid(), number: 0, clientId: rafa.id, title: 'Renders — Cozinha gourmet', status: 'rascunho' as const, sentAt: '', createdAt: t, items: [quotes[0].items[0]], discount: 0 })
  const answers: Record<string, string | string[]> = { nome: fam.name, profissao: 'médica e engenheiro', 'estado-civil': 'casada(o)', moradores: 'nós dois e a Helena, de 4 anos', filhos: '1, de 4 anos', pets: 'um gato', 'trabalho-casa': 'às vezes', visitas: 'muito', cozinha: 'cozinham todo dia', rotina: 'cozinhamos juntos à noite e recebemos a família no domingo', 'tipo-imovel': 'apartamento', posse: 'próprio', metragem: '120', 'endereco-obra': 'Rua Paraíba, 500 — Funcionários', situacao: 'precisa de reforma', ambientes: ['sala de estar', 'cozinha', 'suíte', 'quarto de criança', 'home office'], manter: 'o aparador da avó e a mesa de jantar', precisa: 'bancada grande na cozinha e muito armário', incomoda: 'a cozinha fechada e escura', estilo: ['aconchegante', 'contemporâneo'], cores: 'madeira clara, verde-oliva, linho', 'nao-quer': 'nada muito brilhante' }
  const briefings = [{ id: 'exemplo-briefing', clientId: fam.id, title: 'Briefing — Apartamento Funcionários', questions: DEFAULT_BRIEFING, answers, status: 'respondido' as const, createdAt: addDays(t, -24), answeredAt: addDays(t, -22) }]
  const docs = [
    { id: uid(), clientId: fam.id, kind: 'obra' as const, title: 'Lista de compras — Apartamento Funcionários', work: { kind: 'compras' as const, title: 'Lista de compras', date: t, layout: 'tabela' as const, projectId: reforma.id, items: [
      { id: uid(), group: 'cozinha', title: 'Cooktop 5 bocas', desc: 'inox, indução', qty: 1, price: 3200, done: true },
      { id: uid(), group: 'cozinha', title: 'Torneira gourmet', desc: 'monocomando preta', qty: 1, price: 890 },
      { id: uid(), group: 'sala', title: 'Sofá 3 lugares', desc: 'linho cru, 2,40 m', qty: 1, price: 6900 },
      { id: uid(), group: 'iluminação', title: 'Pendente bancada', desc: 'cúpula de vidro', qty: 3, price: 420 },
    ] }, createdAt: addDays(t, -6), updatedAt: addDays(t, -1) },
  ]
  const notices = [
    { id: uid(), at: addDays(t, -22) + 'T10:00:00', kind: 'briefing' as const, title: 'Briefing respondido', text: `${fam.name} respondeu o briefing.`, clientId: fam.id, link: 'briefings', read: true },
    { id: uid(), at: addDays(t, -1) + 'T18:20:00', kind: 'recado' as const, title: 'Mensagem no painel do cliente', text: 'Podemos trocar a reunião para sexta?', clientId: fam.id, read: false },
  ]

  return { version: 1, demo: true, clients, projects, expenses, events, quotes, posts, contracts, briefings, docs, notices, settings } as Data
}


/** Termômetro de uso: só contagens do que a pessoa fez (sem os dados de exemplo), nunca o conteúdo. */
export function usageCounts(d: Data) {
  const demoNames = new Set(demoData(d.settings).clients.map((c) => c.name))
  const demoIds = new Set(d.clients.filter((c) => demoNames.has(c.name)).map((c) => c.id))
  const real = <T extends { clientId?: string }>(l: T[] = []) => l.filter((x) => !x.clientId || !demoIds.has(x.clientId))
  const quotes = real(d.quotes)
  const last = quotes.map((q) => q.createdAt).filter(Boolean).sort().at(-1) ?? ''
  return {
    quotes: quotes.length,
    clients: d.clients.filter((c) => !demoIds.has(c.id)).length,
    projects: real(d.projects).length,
    contracts: real(d.contracts).length,
    docs: real(d.docs).length,
    briefings: real(d.briefings as { clientId?: string }[]).length,
    lastQuoteAt: last.slice(0, 10),
  }
}
