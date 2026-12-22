import { CLOSING_LABEL, type Closing } from '../serviceTerms'
import { withPanelShare } from '../clientPanel'
import { rdlMode } from '../rdl'
import { FmtArea } from '../components/TextFormat'
import { QuoteTableSection } from '../components/PartnerTable'
import { useEffect, useMemo, useRef, useState } from 'react'
import { LockButton } from '../components/LockedPreview'
import { useAccess } from '../access'
import { proposalLink, proposalPayload, publishProposal, unpublishProposal } from '../proposalLink'
import type { ReactNode } from 'react'
import { DateInput } from '../components/DateInput'
import { DEFAULT_PROPOSAL, GENERAL_NOTE_HINTS, useStore } from '../store'
import { CLIENT_SCHEDULE } from '../clientDefaults'
import { duplicateQuote, moveProjectDate } from '../quoteActions'
import { DocLookPanel } from '../components/DocKit'
import { ClosingMessage } from '../components/ClosingMessage'
import { AI_APPLY_EVENT, AI_PREFILL_EVENT, AI_PREFILL_KEY, aiPrefill, type AIQuote } from '../aiQuote'
import { fillHtml, htmlToText } from '../contractHtml'
import { afterDeleteDrafts, draftRenumber, nextSentNumber, renumberPlan } from '../numbering'
import { go, href, setLeaveGuard } from '../router'
import { Icon } from '../components/Icon'
import { ClientForm } from '../components/forms'
import { ClientPicker } from '../components/ClientPicker'
import { QuoteDoc, isSlides } from '../components/Docs'
import { DocZoom, DocScale, usePdf } from '../components/Print'
import { Badge, DesktopNote, Empty, Field, Modal, MoneyInput, MoreMenu, Section, Segmented, ServiceOptions } from '../components/ui'
import { ask, askChoice, askDelete, toast } from '../components/dialog'
import { MessagesButton } from '../components/Messages'
import type { Complexity, Contract, QuoteAudience, Quote, QuoteItem, QuoteOption, QuoteStatus, ServiceDef, Settings } from '../types'
import { contractSettings, contractVars, fillContract, suggestTemplate } from '../contracts'
import { CloseDeal } from '../components/quick'
import { AskAIButton } from '../components/AskAI'
import { AudienceChooser, AudienceSwitch, QuoteStepsSection } from '../components/QuoteSteps'
import { cloneSteps, processesOf, quoteAudience, serviceAudience, servicesForAudience } from '../processes'
import { ARCH_SERVICES } from '../clientDefaults'
import { SLIDE_W } from '../components/Slides'
import { FreeEditModal } from '../components/DocKit'
import {
  BOTH,
  optionArea,
  MAX_OPTIONS,
  allLabel,
  comboSeparate,
  comboTotal,
  isCombo,
  canOpenFile,
  alreadyOpen,
  quoteFiles,
  checklistMatch,
  checklistPrice,
  checklistRate,
  withPartner,
  areaRate,
  hasAreaTiers,
  listShare,
  pricedByList,
  parseScopeReply,
  scopeQuestion,
  serviceAsk,
  daysBetween,
  packageMonths,
  packageText,
  nextQuoteNumber,
  COMPLEXITY,
  QUOTE_STATUS,
  cleanDetail,
  fmtDate,
  fmtDateLong,
  isStudent,
  isFinalClient,
  itemDetail,
  money,
  optionTotal,
  quoteNumber,
  quoteSubtotal,
  quoteTotal,
  suggestPrice,
  today,
  uid,
  unitRate,
  whatsappLink,
  templateText,
  estimateHours,
} from '../utils'

/** Serviço da tabela que corresponde a cada tipo de projeto (cliente final). */
const PROCESS_SERVICE: Record<string, string> = { interiores: 'arq-interiores', arquitetonico: 'arq-arquitetonico', consultoria: 'arq-consultoria', regularizacao: 'arq-regularizacao' }
/** Orçamento novo com a sugestão da IA por cima (quando veio do chat). */
const withAI = (q: Quote, fill: Partial<Quote> | null): Quote => (fill ? { ...q, ...fill, items: fill.items?.length ? fill.items : q.items, mode: 'escopo' } : q)

const newItem = (): QuoteItem => ({ id: uid(), service: '', title: '', detail: '', description: '', quantity: 1, complexity: 'media', price: 0, auto: true })
/** Rascunho: recalcula os serviços que seguem a tabela (a tabela pode ter mudado desde que o orçamento foi montado). */
function freshPrices(q: Quote, st: Settings, student: boolean): Quote {
  if (q.status !== 'rascunho') return q
  let changed = false
  const again = (items: QuoteItem[], floors: number) =>
    items.map((it) => {
      const sv = st.services.find((x) => x.id === it.service)
      if (!it.auto || it.joined || !sv || sv.pricing === 'livre') return it
      const price = Math.round(Math.max(0, suggestPrice(sv, it.quantity, it.complexity, student, st, it.description.split('\n'), !!q.openFile, floors) - (it.unitDiscount ?? 0) * it.quantity) * 100) / 100
      if (Math.abs(price - it.price) < 0.01) return it
      changed = true
      return { ...it, price }
    })
  const items = again(q.items, q.floors ?? 1)
  const options = q.options.map((o) => ({ ...o, items: again(o.items, o.floors ?? q.floors ?? 1) }))
  // ainda não foi enviado: a data acompanha o dia de hoje (a não ser que ela tenha escolhido uma data)
  const dated = !q.dateFixed && q.createdAt !== today()
  return changed || dated ? { ...q, items, options, ...(dated ? { createdAt: today() } : {}) } : q
}

const newOption = (): QuoteOption => ({ id: uid(), name: '', items: [newItem()], note: '', discount: 0, discountNote: '', deadlineDays: 10 })

export default function QuoteEditor({ id }: { id: string }) {
  const { data, upsert, remove, setSettings, userId } = useStore()
  const rawSettings = data.settings
  const found = data.quotes.find((q) => q.id === id)
  // rascunho: serviços que seguem a tabela abrem com o valor atual da tabela (enviados ficam como foram mandados)
  const [fresh] = useState(() => {
    if (!found) return undefined
    const c = data.clients.find((x) => x.id === found.clientId)
    return freshPrices(found, withPartner(data.settings, c), isStudent(c) && !!found.studentOn)
  })
  const [showFile, setShowFile] = useState(false) // "arquivo final" fica recolhido até ser usado
  const existing = fresh ?? found
  // sugestão da IA ("jogar pro orçamento"): entra no orçamento novo, tudo editável
  const [aiFill] = useState<Partial<Quote> | null>(() => {
    if (found || id !== 'novo') return null
    try {
      const raw = sessionStorage.getItem(AI_PREFILL_KEY)
      sessionStorage.removeItem(AI_PREFILL_KEY)
      return raw ? (JSON.parse(raw) as Partial<Quote>) : null
    } catch {
      return null
    }
  })
  const [q, setQ] = useState<Quote>(
    () =>
      existing ?? withAI({
        id: uid(),
        number: id === 'antigo' ? 0 : nextQuoteNumber(data),
        ...(id === 'antigo' ? { noNumber: true, dateFixed: true } : {}),
        clientId: '',
        title: '',
        mode: 'escopo',
        pdf: false,
        area: 0,
        clientLabel: '',
        items: [newItem()],
        options: [newOption(), newOption()],
        chosenOption: '',
        discount: 0,
        discountNote: '',
        files: rawSettings.proposal.files,
        filesAuto: true,
        schedule: rawSettings.proposal.schedule,
        urgency: false,
        deadlineDays: 10,
        validityDays: 15,
        revisions: rawSettings.defaultRevisions,
        paymentTerms: rawSettings.defaultPaymentTerms,
        notes: '',
        status: 'rascunho',
        sentAt: '',
        createdAt: today(), // a data da proposta é o dia em que ela é montada
        projectId: '',
      }, aiFill),
  )
  // parceiro com tabela de parceria: os serviços seguem os valores combinados com ele
  const partnerClient = data.clients.find((c) => c.id === q.clientId)
  const settings = useMemo(() => withPartner(rawSettings, partnerClient), [rawSettings, partnerClient])
  const partnerOn = !!partnerClient?.partner?.on
  // rascunho renumerado automaticamente (ex.: outro orçamento foi enviado): mostra o número novo
  const storedNumber = data.quotes.find((x) => x.id === q.id)?.number
  useEffect(() => {
    if (storedNumber && q.status === 'rascunho' && storedNumber !== q.number) setQ((x) => ({ ...x, number: storedNumber }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storedNumber])
  const [newClient, setNewClient] = useState<string | false>(false)
  const [editClient, setEditClient] = useState(false)
  const [dirty, setDirty] = useState(!existing)
  // valores atualizados pela tabela já ficam salvos (a lista mostra o total certo)
  useEffect(() => {
    if (fresh && fresh !== found) upsert('quotes', fresh)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const [view, setView] = useState<'editar' | 'ver'>('editar')
  // orçamento novo: pergunta para quem é (quem só atende escritórios não precisa escolher)
  const [asking, setAsking] = useState(() => !rdlMode() && !existing && id === 'novo' && data.settings.workProfile !== 'freelancer' && !aiFill?.audience)
  // "criar orçamento com isso" com este orçamento novo já aberto: preenche aqui mesmo
  useEffect(() => {
    if (id !== 'novo') return
    const on = () => {
      try {
        const raw = sessionStorage.getItem(AI_PREFILL_KEY)
        sessionStorage.removeItem(AI_PREFILL_KEY)
        const fill = raw ? (JSON.parse(raw) as Partial<Quote>) : null
        if (!fill) return
        setQ((x) => withAI(x, fill))
        setAsking(false)
        setDirty(true)
      } catch {
        /* sugestão ilegível: fica como está */
      }
    }
    window.addEventListener(AI_PREFILL_EVENT, on)
    return () => window.removeEventListener(AI_PREFILL_EVENT, on)
  }, [id])
  // "pôr neste orçamento" no chat da IA: troca os serviços pelos sugeridos (dá para desfazer editando)
  useEffect(() => {
    const on = (e: Event) => {
      const sug = (e as CustomEvent<AIQuote>).detail
      if (!sug) return
      const fill = aiPrefill(sug, quoteAudience(q), settings.services)
      set({ items: fill.items ?? q.items, ...(fill.title && !q.title ? { title: fill.title } : {}), ...(fill.deadlineDays ? { deadlineDays: fill.deadlineDays } : {}), ...(fill.notes && !q.notes ? { notes: fill.notes } : {}) })
    }
    window.addEventListener(AI_APPLY_EVENT, on)
    return () => window.removeEventListener(AI_APPLY_EVENT, on)
  })
  const audience = quoteAudience(q)
  const isFinal = audience === 'final'
  const [zoom, setZoom] = useState(false)
  const pdf = usePdf()
  // quem desligou o PDF (configurações → propostas) manda só o resumo no WhatsApp
  const { has, isOwner } = useAccess()
  // plano Essencial: sem PDF, o orçamento vai como texto pronto
  const pdfOn = has('propostaPdf') && !settings.proposal.pdfOff
  const showPdf = q.pdf && pdfOn

  // ---- não perder o que foi digitado ----
  const [touched, setTouched] = useState(false)
  const unsaved = dirty && touched
  const saveRef = useRef<() => Quote | null>(() => null)
  const deletingRef = useRef(false)
  const draftKey = `orcamento-em-edicao:${id}`
  // cópia de segurança no aparelho enquanto edita (fechou/travou/recarregou: dá para recuperar)
  const [recover, setRecover] = useState<{ q: Quote; at: string } | null>(() => {
    try {
      const d = JSON.parse(localStorage.getItem(draftKey) || 'null') as { q: Quote; at: string } | null
      return d && JSON.stringify(d.q) !== JSON.stringify(existing) ? d : null
    } catch {
      return null
    }
  })
  useEffect(() => {
    try {
      if (unsaved) localStorage.setItem(draftKey, JSON.stringify({ q, at: new Date().toISOString() }))
      else if (!recover) localStorage.removeItem(draftKey)
    } catch {
      /* sem armazenamento: segue sem a cópia */
    }
  }, [q, unsaved, draftKey, recover])
  // falta o cliente para salvar: avisa e leva até o campo
  const focusClient = () => {
    toast('Para enviar ou aprovar, escolha o cliente deste orçamento.')
    const el = document.getElementById('q-client') as HTMLInputElement | null
    if (!el) return
    el.scrollIntoView({ block: 'center', behavior: 'smooth' })
    setTimeout(() => el.focus({ preventScroll: true }), 300)
  }
  // recarregar / fechar a aba com alterações: o navegador pergunta antes
  useEffect(() => {
    if (!unsaved) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    // sair pelo menu, por um link ou pela setinha sem salvar: pergunta
    const confirmLeave = async () => {
      if (deletingRef.current) return true
      const choice = await askChoice('Este orçamento tem alterações que não foram salvas.', { confirmLabel: 'Salvar e sair', altLabel: 'Sair sem salvar' })
      if (choice === 'cancel') return false
      if (choice === 'confirm' && !saveRef.current()) return false // sem cliente: fica para completar
      try {
        localStorage.removeItem(draftKey)
      } catch {
        /* ok */
      }
      setTouched(false)
      return true
    }
    const leave = async (e: MouseEvent) => {
      const a = (e.target as HTMLElement).closest?.('a[href^="#"]') as HTMLAnchorElement | null
      if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey) return
      e.preventDefault()
      e.stopPropagation()
      if (!(await confirmLeave())) return
      const r = a.getAttribute('href')!.replace(/^#\/?/, '').split('/')
      go(r[0] || 'inicio', r[1])
    }
    document.addEventListener('click', leave, true)
    setLeaveGuard(confirmLeave)
    return () => {
      window.removeEventListener('beforeunload', warn)
      document.removeEventListener('click', leave, true)
      setLeaveGuard(null)
    }
  }, [unsaved, draftKey])

  if (id !== 'novo' && id !== 'antigo' && !existing) return <Empty title="Orçamento não encontrado" action={<a className="btn" href={href('orcamentos')}>Voltar</a>} />

  const client = data.clients.find((c) => c.id === q.clientId)
  // desconto de estudante: só quando marcado no orçamento (não entra sozinho)
  const isStudentClient = isStudent(client)
  const student = isStudentClient && !!q.studentOn
  const two = q.mode === 'opcoes'
  const displayName = client?.name || 'cliente'

  const set = (patch: Partial<Quote>) => {
    setQ((x) => ({ ...x, ...patch }))
    setDirty(true)
    setTouched(true)
  }
  // cliente final: proposta em slides com as etapas do seu processo; escritório parceiro: a folha de sempre
  const pickAudience = (a: QuoteAudience, processId?: string) => {
    if (a === 'final') {
      // processo escolhido no começo ('' = sem etapas); sem escolha, o primeiro da lista
      const proc = processId === '' ? undefined : processesOf(settings).find((x) => x.id === processId) ?? processesOf(settings)[0]
      const steps = processId !== undefined ? { steps: proc ? cloneSteps(proc.steps) : [], processId: proc?.id } : !q.steps?.length && proc ? { steps: cloneSteps(proc.steps), processId: proc.id } : {}
      // serviços de cliente final: se a tabela só tem serviços de freelancer, entra a tabela de arquitetura (editável em configurações → preços)
      let services = rawSettings.services
      if (!services.some((sv) => sv.id !== 'personalizado' && serviceAudience(sv) === 'final')) {
        services = [...services, ...ARCH_SERVICES.filter((x) => !services.some((y) => y.id === x.id))]
        setSettings({ services })
      }
      // o serviço do tipo do orçamento já entra, com o que está incluso em cada etapa (tudo editável)
      const sid = proc ? PROCESS_SERVICE[proc.id] : undefined
      const sv = sid ? services.find((x) => x.id === sid) : undefined
      const empty = !q.items.some((it) => it.service || it.title.trim())
      const items =
        sv && proc && empty
          ? (() => {
              const quantity = sv.pricing === 'm2' ? q.area || 0 : 1
              const description = proc.steps.map((st) => (st.items.length ? `${st.name}: ${st.items.join(', ')}` : st.name)).join('\n')
              return [{ ...newItem(), service: sv.id, title: sv.name, quantity, description, price: suggestPrice(sv, quantity, 'media', student, { ...settings, services }, description.split('\n'), !!q.openFile, floors) }]
            })()
          : undefined
      set({ audience: a, ...(a === 'final' && !q.layout && settings.proposal.finalLayout ? { layout: settings.proposal.finalLayout } : {}), pdf: pdfOn ? true : q.pdf, ...(q.paymentTerms === settings.defaultPaymentTerms ? { paymentTerms: 'Pix ou transferência. A 1ª parcela na assinatura; as outras, na entrega de cada etapa.' } : {}), ...(proc && !q.title ? { title: proc.name } : {}), ...steps, ...(items ? { items } : {}) })
    } else set({ audience: a })
  }
  const oa = (o: QuoteOption) => optionArea(q, o)
  const setOption = (oid: string, patch: Partial<QuoteOption>) => set({ options: q.options.map((o) => (o.id === oid ? { ...o, ...patch } : o)) })

  const sub = quoteSubtotal(q)
  const total = quoteTotal(q, settings.urgencyFee)
  const [closingMsg, setClosingMsg] = useState(false)
  const months = packageMonths(q)
  const payText = months ? packageText(months, two ? undefined : total) : q.paymentTerms

  // arquivo aberto / pavimentos: recalcula os serviços que seguem a tabela
  const floors = Math.max(1, q.floors ?? 1)
  const reprice = (patch: { openFile?: boolean; floors?: number }) => {
    const openFile = patch.openFile ?? !!q.openFile
    const fl = patch.floors ?? floors
    // valores digitados à mão: a taxa de arquivo aberto entra (ou sai) uma vez só
    const fee = 1 + (settings.openFileFee ?? 30) / 100
    const manual = (items: QuoteItem[]) =>
      patch.openFile === undefined
        ? items
        : items.map((it) => {
            const sv = settings.services.find((x) => x.id === it.service)
            if ((it.auto && sv && sv.pricing !== 'livre') || it.joined || alreadyOpen(sv) || !it.price) return it
            if (openFile && !it.openFee) return { ...it, price: Math.round(it.price * fee * 100) / 100, openFee: true }
            if (!openFile && it.openFee) return { ...it, price: Math.round((it.price / fee) * 100) / 100, openFee: undefined }
            return it
          })
    // descontos em R$ acompanham a taxa: o total final sobe na mesma proporção (cada opção separada; nas propostas + juntas, o desconto de fechar juntas também)
    const toggled = patch.openFile !== undefined && patch.openFile !== !!q.openFile
    const k = !toggled ? 1 : openFile ? fee : 1 / fee
    const scale = (n?: number) => (n && k !== 1 ? Math.round(n * k * 100) / 100 : n)
    set({
      ...patch,
      items: manual(repriceItems(q.items, openFile, fl)),
      discount: scale(q.discount) ?? 0,
      comboDiscount: scale(q.comboDiscount),
      // cada quadro usa os próprios pavimentos (se tiver)
      options: q.options.map((o) => ({ ...o, discount: scale(o.discount) ?? 0, items: manual(repriceItems(o.items, openFile, o.floors ?? fl)) })),
    })
  }
  const repriceItems = (items: QuoteItem[], openFile: boolean, fl: number, area?: { from: number; to: number }) =>
    items.map((it) => {
      const sv = settings.services.find((x) => x.id === it.service)
      if (!sv) return it
      // área nova: serviços por m² que estavam com a área antiga (ou sem área) acompanham
      const follow = area && sv.pricing === 'm2' && area.to > 0 && (it.quantity === area.from || !it.quantity || (!area.from && it.quantity === 50))
      const quantity = follow ? area.to : it.quantity
      // valor da IA: área, pavimentos ou arquivo aberto mudaram → passa a seguir a tabela
      const auto = it.auto || (!!it.ai && sv.pricing !== 'livre' && (area ? !!follow : !!(sv.perFloor || sv.deliveryOpen)))
      if (!auto || it.joined || sv.pricing === 'livre') return follow ? { ...it, quantity } : it
      const price = Math.max(0, suggestPrice(sv, quantity, it.complexity, student, settings, it.description.split('\n'), openFile, fl) - (it.unitDiscount ?? 0) * quantity)
      return { ...it, quantity, price, auto: true, ai: undefined }
    })
  const syncArea = (items: QuoteItem[], from: number, to: number, openFile: boolean, fl: number) => repriceItems(items, openFile, fl, { from, to })
  const setOpenFile = (openFile: boolean) => reprice({ openFile })
  const save = (patch: Partial<Quote> = {}) => {
    const next = { ...q, ...patch }
    // orçamento antigo: "enviado" na data do orçamento, não no dia em que foi lançado
    if (next.status !== 'rascunho' && !next.sentAt) next.sentAt = next.noNumber || next.imported ? next.createdAt : today()
    // sem cliente: fica como rascunho (para enviar ou aprovar, aí precisa do cliente)
    if (!next.clientId && next.status !== 'rascunho') {
      focusClient()
      return null
    }
    if (!next.clientId && !q.clientId && dirty) toast('Salvo como rascunho, ainda sem cliente. Escolha o cliente antes de enviar.')
    if (next.noNumber) {
      // orçamento antigo sem número: fica fora da numeração
      next.number = 0
    } else if (!next.number) {
      // nº 0: escolhe pela data — enviado sem PDF ocupa o número vago; rascunhos se reorganizam em ordem de data
      const others = data.quotes.filter((x) => x.id !== next.id)
      const plan = renumberPlan([...others.map((x) => (x.status !== 'rascunho' ? { ...x, pdf: true } : x)), { ...next, pdf: next.status === 'rascunho' ? next.pdf : false }])
      const to = new Map(plan.map((r) => [r.id, r.to]))
      next.number = to.get(next.id) ?? nextQuoteNumber(data)
      for (const x of others) if (x.status === 'rascunho' && to.has(x.id) && to.get(x.id) !== x.number) upsert('quotes', { ...x, number: to.get(x.id)! })
      toast(`Número definido pela data: ${quoteNumber(next)}.`)
    } else if (next.status !== 'rascunho' && (data.quotes.find((x) => x.id === next.id)?.status ?? 'rascunho') === 'rascunho') {
      // saiu do rascunho (enviado/aprovado): pega o próximo número depois do último enviado — não sobra número vago
      const n = nextSentNumber(data.quotes, next)
      if (n !== next.number) {
        next.number = n
        toast(`Enviado como ${quoteNumber(next)} (próximo número livre).`)
      }
    } else if (next.status === 'rascunho' && data.quotes.find((x) => x.id === next.id)?.status !== 'rascunho') {
      // voltou para rascunho: vai para depois do último número (os rascunhos se reorganizam pela data)
      const moves = new Map(draftRenumber([...data.quotes.filter((x) => x.id !== next.id), next]).map((r) => [r.id, r.number]))
      if (moves.has(next.id)) {
        next.number = moves.get(next.id)!
        toast(`Voltou para rascunho: agora é ${quoteNumber(next)}.`)
      }
      for (const x of data.quotes) if (x.id !== next.id && moves.has(x.id)) upsert('quotes', { ...x, number: moves.get(x.id)! })
    }
    upsert('quotes', next)
    setQ(next)
    setDirty(false)
    setTouched(false)
    try {
      localStorage.removeItem(draftKey)
    } catch {
      /* ok */
    }
    if (id === 'novo' || id === 'antigo') go('orcamentos', next.id)
    return next
  }

  saveRef.current = () => save()
  // excluir: sai sem a pergunta de "salvar alterações" (senão ela salvava o orçamento de volta)
  const deleteQuote = async () => {
    if (!(await askDelete(`a proposta ${quoteNumber(q)}`))) return
    deletingRef.current = true
    try {
      localStorage.removeItem(draftKey)
    } catch {
      /* ok */
    }
    // rascunhos seguintes descem para ocupar o número que ficou vago
    const moves = afterDeleteDrafts(data.quotes, new Set([q.id]))
    remove('quotes', q.id)
    for (const m of moves) {
      const x = data.quotes.find((o) => o.id === m.id)
      if (x) upsert('quotes', { ...x, number: m.number })
    }
    toast(`Proposta ${quoteNumber(q)} excluída.`)
    go('orcamentos')
  }
  // baixar o PDF de um rascunho reserva o próximo número depois do último enviado (o PDF já sai com o número certo)
  const reserve = () => {
    let cur = q
    if (q.status === 'rascunho' && q.clientId && !q.imported && !q.noNumber) {
      const n = nextSentNumber(data.quotes, q)
      const saved = n !== q.number || !q.pdfAt ? save({ number: n, pdfAt: q.pdfAt || new Date().toISOString() }) : null
      if (saved) cur = saved
    }
    return cur
  }
  const [freeEdit, setFreeEdit] = useState<Quote | null>(null)
  // contrato a partir deste orçamento: cliente, serviços, etapas, prazos e pagamento já preenchidos
  const makeContract = () => {
    const cur = unsaved ? save() ?? q : q
    const cs = contractSettings(settings, isOwner)
    const tpl = suggestTemplate(cs.templates, cur)
    if (!tpl) return toast('Crie um modelo de contrato primeiro (menu contratos).')
    const c: Contract = { id: uid(), title: `contrato · ${cur.title || client?.name || 'sem título'}`, quoteId: cur.id, clientId: cur.clientId, templateId: tpl.id, ...(tpl.html ? (() => { const html = fillHtml(tpl.html!, contractVars(settings, cur, client)); return { html, body: htmlToText(html) } })() : { body: fillContract(tpl.body, contractVars(settings, cur, client)) }), status: 'rascunho', createdAt: today() }
    upsert('contracts', c)
    const shared = withPanelShare(client, 'contracts', c.id)
    if (shared) upsert('clients', shared)
    toast(`Contrato criado com o modelo “${tpl.name}”. Revise antes de mandar.`)
    go('contratos', c.id)
  }
  const downloadPdf = (vector: boolean, frozen?: ReactNode) => {
    const cur = frozen && freeEdit ? freeEdit : reserve()
    const doc = frozen ?? <QuoteDoc s={settings} client={client} quote={cur} />
    if (isSlides(cur)) return pdf.downloadSlides(doc, `Proposta ${quoteNumber(cur)} - ${displayName}.pdf`)
    ;(vector ? pdf.downloadVector : pdf.download)(doc, `Proposta ${quoteNumber(cur)} - ${displayName}.pdf`)
  }
  // enviar ao cliente: marca como enviado, gera o PDF e manda junto com a mensagem (WhatsApp, e-mail…)
  const sendPdf = () => {
    const cur = q.status === 'rascunho' && q.clientId && !q.imported ? save({ status: 'enviado', pdfAt: q.pdfAt || new Date().toISOString() }) ?? q : q
    const name = `Proposta ${quoteNumber(cur)} - ${displayName}.pdf`
    pdf.send(<QuoteDoc s={settings} client={client} quote={cur} />, name, { text: text(), phone: client?.phone }, isSlides(cur))
  }
  // link da proposta: a cliente vê, escolhe a opção e aprova (sem conta); atualiza sozinho quando o orçamento muda
  const [shareUrl, setShareUrl] = useState('')
  const shareLink = async () => {
    if (!q.clientId) return focusClient()
    const token = q.shareToken || crypto.randomUUID()
    const patch: Partial<Quote> = { shareToken: token, ...(q.status === 'rascunho' && !q.imported ? { status: 'enviado' as const, pdfAt: q.pdfAt || new Date().toISOString() } : {}) }
    const cur = save(patch) ?? { ...q, ...patch }
    try {
      await publishProposal(userId, proposalPayload(settings, client, cur, has))
      setShareUrl(proposalLink(userId, token))
    } catch {
      toast('Não foi possível publicar o link agora. Confira a internet e tente de novo.')
    }
  }
  // tirar o link do ar: o endereço para de abrir (dá para gerar outro depois, com endereço novo)
  const unshareLink = async () => {
    if (!q.shareToken) return setShareUrl('')
    if (!(await ask('Tirar o link do ar? Quem tiver o endereço não consegue mais abrir a proposta. Dá para gerar um link novo depois.', { confirmLabel: 'Tirar do ar' }))) return
    try {
      await unpublishProposal(userId, q.shareToken)
    } catch {
      return toast('Não foi possível tirar do ar agora. Confira a internet e tente de novo.')
    }
    save({ shareToken: undefined })
    setShareUrl('')
    toast('Link tirado do ar.')
  }
  // a cliente aprovou pelo link enquanto este orçamento estava aberto: traz a aprovação e a opção escolhida
  useEffect(() => {
    const a = found?.clientApproval
    if (!a || q.clientApproval?.at === a.at) return
    setQ((prev) => ({ ...prev, clientApproval: a, chosenOption: found.chosenOption || prev.chosenOption }))
  }, [found?.clientApproval, found?.chosenOption, q.clientApproval?.at])
  const lastShared = useRef('')
  useEffect(() => {
    if (!existing?.shareToken || !existing.clientId) return
    const c = data.clients.find((x) => x.id === existing.clientId)
    const payload = proposalPayload(settings, c, existing, has)
    const sig = JSON.stringify({ ...payload, updatedAt: '' })
    if (sig === lastShared.current) return
    const first = !lastShared.current
    lastShared.current = sig
    if (first) return // abriu o orçamento: o link já está como foi publicado
    const t = setTimeout(() => void publishProposal(userId, payload).catch(() => undefined), 1200)
    return () => clearTimeout(t)
  }, [existing, settings, data.clients, has, userId])
  const duplicate = () => {
    if (unsaved && q.clientId) save() // guarda o que foi mexido neste antes de copiar
    const copy = duplicateQuote(q, data)
    upsert('quotes', copy)
    setTouched(false)
    go('orcamentos', copy.id)
    toast(`Duplicado como ${quoteNumber(copy)} · ${fmtDateLong(copy.createdAt)} (rascunho).`)
  }

  // sem PDF no plano: o texto vai completo (o que está incluso, prazo, validade e revisões), pronto para WhatsApp ou e-mail
  const full = !showPdf
  const line = (i: QuoteItem) =>
    `• ${i.title || 'serviço'}${cleanDetail(i.detail) ? ` · ${cleanDetail(i.detail)}` : ''} — ${money(i.price)}${full && i.description?.trim() ? `\n${i.description.trim().split('\n').map((l) => `   ${l.trim().replace(/^[-•]\s*/, '')}`).join('\n')}` : ''}`
  // enviar: com PDF vai a mensagem curta dela; copiar resumo: sempre o resumo com os valores
  const text = (short = true) => {
    // com PDF: a mensagem curta dela ("te encaminhei o pdf com a proposta…"), editável em configurações → mensagens
    if (showPdf && short) return templateText(settings, 'envio-orcamento', 'oii, {cliente}! te encaminhei o pdf com a proposta, é negociável ☺️ fico à disposição caso queira ajustar ou conversar sobre', client, undefined, q)
    const first = client?.name.split(' ')[0] ?? ''
    const head = [`*proposta ${quoteNumber(q)}${q.title ? ` — ${q.title}` : ''}*`, `oii${first ? `, ${first}` : ''}! segue o orçamento ✨`, '']
    const body = two
      ? [
          ...q.options.slice(0, MAX_OPTIONS).flatMap((o, i) => [`*${q.combo ? 'proposta' : 'opção'} ${i + 1}${o.name ? ` · ${o.name}` : ''}*`, ...o.items.map(line), `total: ${money(optionTotal(o))}`, '']),
          ...(isCombo(q) && q.comboDiscount ? [`*fechando ${allLabel(q).toLowerCase()} juntas: ${money(comboTotal(q))}* (em vez de ${money(comboSeparate(q))})`, ''] : []),
        ]
      : [...(q.urgency && q.urgencyHidden ? q.items.map((it) => ({ ...it, price: Math.round(it.price * (1 + settings.urgencyFee / 100) * 100) / 100 })) : q.items).map(line), q.urgency && !q.urgencyHidden ? `• taxa de urgência (${settings.urgencyFee}%) — ${money((sub * settings.urgencyFee) / 100)}` : '', q.discount ? `• desconto — −${money(q.discount)}` : '', '', `*investimento total: ${money(total)}*`, months ? `(pacote em ${months}× de ${money(Math.round((total / months) * 100) / 100)} por mês)` : '']
    const extra = full
      ? [q.deadlineDays && !two ? `prazo de entrega: ${q.deadlineDays} dias` : '', q.revisions ? `revisões inclusas: ${q.revisions}` : '', q.validityDays ? `proposta válida por ${q.validityDays} dias` : '', q.notes?.trim() ? `\n${q.notes.trim()}` : '']
      : []
    return [...head, ...body, payText ? `pagamento: ${payText}` : '', q.schedule ? `prazos: ${q.schedule}` : '', ...extra, '', 'é negociável ☺️ fico à disposição caso queira ajustar ou conversar sobre']
      .filter((l, i, arr) => l !== '' || arr[i - 1] !== '')
      .join('\n')
  }

  const approve = (paid?: 'sinal') => {
    if (two && !q.chosenOption) return toast(q.combo ? `Marque o que o cliente fechou: uma proposta ou ${allLabel(q)}.` : 'Marque qual opção o cliente escolheu.')
    if (q.projectId && data.projects.some((p) => p.id === q.projectId)) return go('projetos', q.projectId)
    if (!q.clientId) return toast('Escolha o cliente.')
    setClosingPaid(paid)
    setClosing(q) // a janela salva o orçamento aprovado junto com a demanda
  }
  const [closing, setClosing] = useState<Quote | null>(null)
  const [closingPaid, setClosingPaid] = useState<'sinal' | undefined>(undefined)

  const dupNumber = !q.noNumber && data.quotes.some((x) => x.id !== q.id && !x.noNumber && x.number === q.number)
  const preview = <QuoteDoc s={settings} client={client} quote={q} />

  return (
    <div className="page">
      <a href={href('orcamentos')} className="back">
        <Icon name="chevronL" size={16} /> orçamentos
      </a>
      {recover && (
        <div className="recover-note">
          <Icon name="alert" size={16} />
          <span className="grow">
            Há alterações deste orçamento que não foram salvas ({new Date(recover.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}).
          </span>
          <button
            className="btn small primary"
            onClick={() => {
              setQ(recover.q)
              setDirty(true)
              setTouched(true)
              setRecover(null)
              toast('Alterações recuperadas. Lembre de salvar.')
            }}
          >
            recuperar
          </button>
          <button
            className="link small muted-link"
            onClick={() => {
              try {
                localStorage.removeItem(draftKey)
              } catch {
                /* ok */
              }
              setRecover(null)
            }}
          >
            descartar
          </button>
        </div>
      )}
      <div className="page-head sticky-head">
        <div className="sticky-title">
          <p className="eyebrow">
            proposta {quoteNumber(q)} · {fmtDateLong(q.createdAt)} <Badge color={QUOTE_STATUS[q.status].color}>{QUOTE_STATUS[q.status].label}</Badge>
          </p>
          <h1>{q.title || 'novo orçamento'}</h1>
        </div>
        <div className="row gap-s wrap">
          {showPdf && (
            <button className="btn ghost qe-free-btn" onClick={() => setFreeEdit(reserve())} title="Mudar qualquer texto direto na proposta antes de baixar">
              <Icon name="pen" size={16} /> editar textos
            </button>
          )}
          {showPdf && (
            <button className="btn primary" disabled={pdf.busy} onClick={() => downloadPdf(false)}>
              <Icon name="download" size={16} /> {pdf.busy ? 'gerando…' : 'baixar PDF'}
            </button>
          )}
          {!showPdf && (
            <button
              className="btn primary"
              onClick={() =>
                navigator.clipboard
                  ?.writeText(text(false))
                  .then(() => toast('Orçamento copiado, organizado para colar no WhatsApp ou no e-mail.'))
                  .catch(() => toast('Não deu para copiar aqui.'))
              }
              title="Copia o orçamento inteiro, organizado, para colar no WhatsApp, e-mail ou onde quiser"
            >
              <Icon name="copy" size={16} /> copiar orçamento
            </button>
          )}
          {!showPdf && client?.email && (
            <a className="btn ghost" href={`mailto:${client.email}?subject=${encodeURIComponent(`Proposta ${quoteNumber(q)}${q.title ? ` · ${q.title}` : ''}`)}&body=${encodeURIComponent(text(false).replace(/\*/g, ''))}`} onClick={() => q.status === 'rascunho' && save({ status: 'enviado' })}>
              <Icon name="mail" size={16} /> e-mail
            </a>
          )}
          {showPdf && (
            <button className="btn ghost" disabled={pdf.busy} onClick={sendPdf} title="Gera o PDF e manda para o cliente junto com a mensagem (WhatsApp, e-mail…)">
              <Icon name="whatsapp" size={16} /> enviar
            </button>
          )}
          {!showPdf && client?.phone && (
            <a
              className="btn ghost"
              href={whatsappLink(client.phone, text())}
              target="_blank"
              rel="noreferrer"
              onClick={() => q.status === 'rascunho' && save({ status: 'enviado' })}
              title="Abre o WhatsApp com o orçamento escrito"
            >
              <Icon name="whatsapp" size={16} /> enviar
            </a>
          )}
          <MoreMenu>
            {showPdf && !isSlides(q) && (
              <button className="btn ghost" disabled={pdf.busy} onClick={() => downloadPdf(true)} title="Abre a janela de impressão: escolha “Salvar como PDF” (textos em vetor, selecionáveis)">
                <Icon name="download" size={16} /> PDF em vetor
              </button>
            )}
            {has('contratos') && !settings.contracts?.off && q.clientId && (
              <button className="btn ghost" onClick={makeContract} title="Contrato já preenchido com o cliente, os serviços, as etapas, os prazos e o pagamento deste orçamento">
                <Icon name="briefcase" size={16} /> gerar contrato
              </button>
            )}
            {!has('contratos') && <LockButton feature="contratos" label="gerar contrato" className="btn ghost" to="contratos" />}
            {q.status !== 'aprovado' && (
              <button className="btn ghost" onClick={() => void shareLink()} title="Link para a cliente ver a proposta, escolher a opção e aprovar pelo celular">
                <Icon name="link" size={16} /> link para aprovar
              </button>
            )}
            <MessagesButton client={client} quote={q} project={data.projects.find((p) => p.id === q.projectId)} />
            <button
              className="btn ghost"
              onClick={() =>
                navigator.clipboard
                  ?.writeText(text(false))
                  .then(() => toast('Resumo copiado.'))
                  .catch(() => toast('Não deu para copiar aqui.'))
              }
            >
              <Icon name="copy" size={16} /> copiar resumo
            </button>
            {existing && id !== 'novo' && (
              <button className="btn ghost" onClick={duplicate} title="Cópia com a data de hoje e o próximo número">
                <Icon name="copy" size={16} /> duplicar
              </button>
            )}
            <AskAIButton quote={q} />
            {existing && id !== 'novo' && id !== 'antigo' && (
              <button className="btn ghost danger only-mobile" onClick={deleteQuote}>
                <Icon name="trash" size={16} /> excluir orçamento
              </button>
            )}
          </MoreMenu>
          {existing && id !== 'novo' && id !== 'antigo' && (
            <button className="btn ghost danger icon-only hide-mobile" onClick={deleteQuote} title="Excluir este orçamento" aria-label="Excluir este orçamento">
              <Icon name="trash" size={16} />
            </button>
          )}
          <button className={`btn ${dirty ? 'primary' : 'ghost is-saved'}`} onClick={() => save()} disabled={!dirty}>
            {dirty ? 'salvar' : 'salvo'}
          </button>
        </div>
        {existing && (
          <div className="head-status">
            <Segmented<QuoteStatus>
              value={q.status}
              onChange={(st) => (st === 'aprovado' && !(q.projectId && data.projects.some((p) => p.id === q.projectId)) ? approve() : save({ status: st }))}
              options={(Object.keys(QUOTE_STATUS) as QuoteStatus[]).map((k) => ({ value: k, label: QUOTE_STATUS[k].label }))}
            />
            <button className="btn small primary" onClick={() => approve()}>
              <Icon name="check" size={14} /> {q.projectId ? 'abrir demanda' : 'aprovado → criar demanda'}
            </button>
          </div>
        )}
      </div>

      {q.clientApproval && q.status !== 'aprovado' && (
        <div className="quote-approved">
          <Icon name="check" size={18} />
          <div className="grow">
            <b>
              {client?.name.split(' ')[0] ?? 'A cliente'} aprovou pelo link em {fmtDate(q.clientApproval.at.slice(0, 10))}
              {q.clientApproval.label ? ` · ${q.clientApproval.label}` : ''}
            </b>
            {q.clientApproval.note && <p className="muted small">“{q.clientApproval.note}”</p>}
            {q.clientApproval.terms && (
              <details className="quote-terms">
                <summary className="small">aceitou os termos do serviço{q.clientApproval.email ? ` · cópia para ${q.clientApproval.email}` : ''}</summary>
                {q.clientApproval.terms.split('\n').map((l) => (
                  <p key={l.slice(0, 12)} className="small">
                    {l}
                  </p>
                ))}
              </details>
            )}
            {q.signalClaimedAt && (
              <p className="small">
                <b>Avisou que pagou o sinal em {fmtDate(q.signalClaimedAt.slice(0, 10))}.</b> Confira no banco antes de confirmar.
              </p>
            )}
          </div>
          <button className="btn primary small" onClick={() => approve(q.signalClaimedAt ? 'sinal' : undefined)}>
            {q.signalClaimedAt ? 'confirmar o sinal e criar a demanda' : 'fechar: criar demanda e pagamentos'}
          </button>
        </div>
      )}
      {!q.clientApproval && q.status === 'enviado' && q.shareToken && (
        <p className="quote-seen muted small">
          <Icon name="eye" size={14} />{' '}
          {q.viewedAt
            ? `${client?.name.split(' ')[0] ?? 'A cliente'} abriu o link em ${fmtDate(q.viewedAt.slice(0, 10))}${(q.views ?? 1) > 1 ? ` e voltou ${(q.views ?? 1) - 1}x (última em ${fmtDate((q.lastViewedAt ?? q.viewedAt).slice(0, 10))})` : ''}`
            : 'O link ainda não foi aberto.'}
        </p>
      )}
      <div className={`mobile-switch ${showPdf ? '' : 'is-hidden'}`}>
        <Segmented
          value={view}
          onChange={setView}
          options={[
            { value: 'editar', label: 'editar' },
            { value: 'ver', label: 'ver proposta' },
          ]}
        />
      </div>

      {showPdf && <DesktopNote>Mudar os textos direto na folha da proposta fica no computador ou tablet. Aqui você preenche tudo e baixa o PDF normalmente.</DesktopNote>}
      <div className={`quote-layout view-${showPdf ? view : 'editar'} ${showPdf ? '' : 'no-preview'}`}>
        <div className="stack quote-form">
          <Section title="dados">
            <div className="form-grid">
              {!rdlMode() && <AudienceSwitch value={audience} onChange={pickAudience} />}
              <Field label="Cliente" span={2} hint={partnerOn ? `Valores de parceria de ${partnerClient?.name} aplicados (ficha do cliente → valores de parceria).` : "O nome do cliente vai no campo “nome” da proposta."}>
                <div className="row gap-s">
                  <ClientPicker
                    id="q-client"
                    clients={data.clients}
                    value={q.clientId}
                    onChange={(cid) => {
                      const c = data.clients.find((x) => x.id === cid)
                      set({ clientId: cid })
                      // escolheu um cliente final e o orçamento ainda está no formato de parceiro: troca sozinho
                      if (!rdlMode() && isFinalClient(c) && !isFinal && q.status === 'rascunho') pickAudience('final')
                    }}
                    onCreate={(name) => setNewClient(name)}
                  />
                  {client && (
                    <button className="btn ghost small" onClick={() => setEditClient(true)} title="Editar dados do cliente">
                      <Icon name="edit" size={14} />
                    </button>
                  )}
                  <button className="btn ghost small" onClick={() => setNewClient('')} title="Novo cliente">
                    +
                  </button>
                </div>
              </Field>
              <Field
                className={dupNumber ? 'field-warn' : undefined}
                label="Nº e data"
                hint={
                  q.noNumber
                    ? 'Orçamento antigo: não usa número. Coloque a data real; depois marque como aprovado para lançar o financeiro nas datas certas.'
                    : dupNumber
                    ? `⚠ já existe outro orçamento ${quoteNumber(q)} · coloque 0 para o sistema escolher pela data`
                    : !q.number
                      ? '0 = ao salvar, o sistema escolhe o nº pela data (rascunhos se reorganizam; enviados não mudam).'
                    : q.status === 'rascunho' && !q.dateFixed
                      ? 'Rascunho: a data vai para o dia de hoje sempre que você abrir. Escolhendo outra data, ela fica.'
                    : q.createdAt === today() && isOwner
                      ? 'Orçamento antigo? coloque o nº e a data reais.'
                      : 'Vão no PDF e na lista.'
                }
              >
                <div className="num-date">
                  {q.noNumber ? <div className="readonly">sem nº</div> : <NumberInput id="q-number" value={q.number} onChange={(number) => set({ number })} />}
                  <DateInput
                    id="q-date"
                   
                    value={q.createdAt}
                    max={today()}
                    onChange={(e) => {
                      const d = e.target.value || today()
                      // orçamento antigo: o "enviado em" acompanha a data, para não aparecer como "aguardando há 0 dias"
                      set({ createdAt: d, dateFixed: d !== today() || undefined, sentAt: q.status !== 'rascunho' && (!q.sentAt || q.sentAt > d || q.sentAt === q.createdAt) ? d : q.sentAt, ...(q.noNumber && q.status === 'aprovado' && q.closedAt === q.createdAt ? { closedAt: d } : {}) })
                      // orçamento antigo já lançado: fechamento, pagamento e entrega acompanham a nova data
                      const p = q.noNumber && q.status === 'aprovado' && q.projectId ? data.projects.find((x) => x.id === q.projectId) : undefined
                      if (p && (!q.closedAt || q.closedAt === q.createdAt)) upsert('projects', moveProjectDate(p, q.createdAt, d))
                    }}
                  />
                </div>
{/* orçamento antigo (sem número): só aparece no que já foi lançado assim */}
                {q.noNumber && (
                <label className="check small" title="Para lançar um trabalho antigo, feito antes do sistema, sem ocupar número na sequência">
                  <input type="checkbox" checked={!!q.noNumber} onChange={(e) => set(e.target.checked ? { noNumber: true, number: 0, dateFixed: true } : { noNumber: undefined, number: nextQuoteNumber(data) })} /> orçamento antigo, sem número
                </label>
                )}
              </Field>
              <Field label="Projeto / título do quadro" span={2} hint="Aparece no topo do quadro de serviços.">
                <input id="q-title" value={q.title} onChange={(e) => set({ title: e.target.value })} placeholder="Ex.: renderização Casa Pampulha" />
              </Field>
              {!two && (
                <Field group label="Área (m²) e pavimentos" hint="Área em branco = não aparece no PDF · ≈ para área média · cada pavimento a mais encarece.">
                  <AreaFloors id="q" area={q.area} approx={!!q.areaApprox} floors={floors} fee={settings.floorFee ?? 50} hidden={!!q.floorsHidden} onHidden={(floorsHidden) => set({ floorsHidden })} onArea={(area) => set({ area, items: syncArea(q.items, q.area, area, !!q.openFile, floors) })} onApprox={(areaApprox) => set({ areaApprox })} onFloors={(f) => reprice({ floors: f })} />
                </Field>
              )}
              <Field group label="Modelo" span={2}>
                <Segmented<'escopo' | 'opcoes' | 'combo'>
                  value={isCombo(q) ? 'combo' : q.mode}
                  onChange={(m) =>
                    set({
                      mode: m === 'escopo' ? 'escopo' : 'opcoes',
                      combo: m === 'combo',
                      chosenOption: m !== 'combo' && q.chosenOption === BOTH ? '' : q.chosenOption,
                      options: q.options.length >= 2 ? q.options : [newOption(), newOption()],
                    })
                  }
                  options={[
                    { value: 'escopo', label: 'valor único' },
                    { value: 'opcoes', label: 'opções' },
                    { value: 'combo', label: 'propostas + juntas' },
                  ]}
                />
              </Field>
              {!has('propostaPdf') && (
                <div className="field field-check">
                  <LockButton feature="propostaPdf" label="gerar proposta em PDF" className="link small" />
                </div>
              )}
              {pdfOn && (
                <div className="field field-check">
                  <label className="check toggle">
                    <input id="q-pdf" type="checkbox" checked={q.pdf} onChange={(e) => set({ pdf: e.target.checked })} /> gerar proposta em PDF
                  </label>
                </div>
              )}
              {!isFinal && !q.openFile && !showFile && (
                <button type="button" className="link small q-more-btn span-2" onClick={() => setShowFile(true)}>
                  + arquivo final aberto (editável)?
                </button>
              )}
              {!isFinal && (q.openFile || showFile) && <Field
                group
                label="Arquivo final"
                span={2}
                hint={
                  !canOpenFile(q, settings.services)
                    ? 'Os serviços deste orçamento já vão abertos (ex.: modelagem em SketchUp): não soma nada.'
                    : q.openFile
                      ? `+${settings.openFileFee ?? 30}% já somado no valor dos serviços (menos os que já vão abertos, como a modelagem). Não aparece no PDF; a proposta só diz como será entregue.`
                      : `Pergunte ao cliente no início. Aberto soma +${settings.openFileFee ?? 30}% no valor dos serviços (menos os que já vão abertos).`
                }
              >
                <Segmented<'fechado' | 'aberto'>
                  value={q.openFile ? 'aberto' : 'fechado'}
                  onChange={(v) => setOpenFile(v === 'aberto')}
                  options={[
                    { value: 'fechado', label: 'fechado (PDF)' },
                    { value: 'aberto', label: `aberto (editável) · +${settings.openFileFee ?? 30}%` },
                  ]}
                />
              </Field>}
            </div>
            {q.status === 'aprovado' && (
              <div className="closed-row">
                <label htmlFor="q-closed">
                  <Icon name="check" size={14} /> fechou em
                </label>
                <DateInput
                  id="q-closed"
                 
                  value={q.closedAt || (q.projectId ? data.projects.find((x) => x.id === q.projectId)?.startDate : '') || ''}
                  min={q.createdAt}
                  max={today()}
                  onChange={(e) => {
                    const d = e.target.value
                    if (!d) return
                    set({ closedAt: d })
                    // a demanda começa no dia em que fechou; o que estava na data antiga do fechamento (sinal, pagamento de trabalho antigo) vai junto
                    const p = q.projectId ? data.projects.find((x) => x.id === q.projectId) : undefined
                    if (p) {
                      const moved = moveProjectDate(p, q.closedAt || p.startDate, d)
                      upsert('projects', { ...moved, startDate: d })
                    }
                  }}
                />
                <span className="muted small">{q.closedAt && q.closedAt > q.createdAt ? `${daysBetween(q.createdAt, q.closedAt)} ${Math.abs(Number(daysBetween(q.createdAt, q.closedAt))) === 1 ? 'dia' : 'dias'} depois do orçamento` : 'pode ser diferente da data do orçamento'}</span>
              </div>
            )}
            {!rdlMode() && isStudentClient && settings.studentDiscount > 0 && (
              <label className="check">
                <input
                  type="checkbox"
                  checked={!!q.studentOn}
                  onChange={(e) => {
                    const on = e.target.checked
                    set(freshPrices({ ...q, studentOn: on || undefined }, settings, on))
                  }}
                />
                <span>desconto de estudante ({settings.studentDiscount}%) nos valores da tabela</span>
              </label>
            )}
          </Section>

          {isFinal && (
            <Section title="apresentação">
              <Field group label="Formato da proposta" hint={isSlides(q) ? 'Slides 16:9: apresentação, etapas, prazos, investimento e pagamento por etapa.' : 'Folha única: serviços, valores e prazo, direto ao ponto (como a proposta de freelancer).'}>
                <Segmented
                  value={isSlides(q) ? 'slides' : 'folha'}
                  onChange={(v) => set({ layout: v })}
                  options={[
                    { value: 'slides', label: 'slides (apresentação)' },
                    { value: 'folha', label: 'folha única (objetiva)' },
                  ]}
                />
              </Field>
              {isSlides(q) && <Field label="Texto de abertura" hint="Aparece no slide “O seu projeto”. Em branco, vai um texto padrão. Seu “sobre” e as fotos de projetos ficam em Configurações → propostas.">
                <FmtArea rows={3} value={q.intro ?? ''} onChange={(intro) => set({ intro })} placeholder="Ex.: Um apartamento pensado para a rotina de vocês, com espaço para receber os amigos e muita luz natural." spellCheck lang="pt-BR" />
              </Field>}
            </Section>
          )}
          {pdfOn && <DocLookPanel fold />}
          <QuoteTableSection q={q} settings={settings} client={client} set={set} />
          {!two ? (
            <Section title="serviços" action={<ScopeTools q={q} settings={settings} phone={client?.phone ?? ''} student={student} onApply={(items) => set({ items })} />}>
              <ItemsEditor audience={audience} items={q.items} student={student} openFile={!!q.openFile} floors={floors} area={q.area} settings={settings} onChange={(items) => set({ items })} />
              <div className="quote-totals">
                <div>
                  <span>subtotal</span>
                  <b>{money(sub)}</b>
                </div>
                <label className="check">
                  <input type="checkbox" checked={q.urgency} onChange={(e) => set({ urgency: e.target.checked })} /> taxa de urgência (+{settings.urgencyFee}%)
                  {q.urgency && <b>{money((sub * settings.urgencyFee) / 100)}</b>}
                </label>
                {q.urgency && (
                  <label className="check small urgency-show">
                    <input type="checkbox" checked={!q.urgencyHidden} onChange={(e) => set({ urgencyHidden: !e.target.checked || undefined })} /> mostrar a urgência no PDF{q.urgencyHidden && <span className="muted"> · embutida nos serviços</span>}
                  </label>
                )}
                <div className="discount-row">
                  <span>desconto</span>
                  {[5, 10, 15].map((pct) => (
                    <button key={pct} className="btn small ghost" onClick={() => set({ discount: Math.round(sub * (1 + (q.urgency ? settings.urgencyFee / 100 : 0)) * pct) / 100 })}>
                      {pct}%
                    </button>
                  ))}
                  <MoneyInput value={q.discount} onChange={(n) => set({ discount: n })} />
                </div>
                <div className="grand">
                  <span>investimento total</span>
                  <b>{money(total)}</b>
                </div>
                <HourValue total={total} hours={estimateHours(q.items, settings.services)} cost={settings.hourlyCost ?? 0} />
                {months > 0 && (
                  <p className="package-line">
                    pacote em <b>{months}× de {money(Math.round((total / months) * 100) / 100)}</b> por mês{!q.discount ? ' · dica: pacote fechado costuma ter 5% a 10% de desconto (botões acima)' : ''}
                  </p>
                )}
                <Field label="Texto abaixo do total" hint="Em branco, o sistema escreve o desconto sozinho.">
                  <input value={q.discountNote} onChange={(e) => set({ discountNote: e.target.value })} placeholder="Ex.: valor especial para pacote fechado" spellCheck lang="pt-BR" autoCapitalize="sentences" autoCorrect="on" />
                </Field>
              </div>
              <NoteField value={q.notes} items={q.items} settings={settings} onChange={(notes) => set({ notes })} />
            </Section>
          ) : (
            <>
            {q.options.slice(0, MAX_OPTIONS).map((o, n) => (
              <Section
                key={o.id}
                title={`${q.combo ? 'proposta' : 'opção'} ${n + 1}`}
                action={
                  <span className="option-actions">
                    <label className="check small">
                      <input type="radio" name="chosen" checked={q.chosenOption === o.id} onChange={() => set({ chosenOption: o.id })} /> {q.combo ? 'cliente fechou só esta' : 'cliente escolheu esta'}
                    </label>
                    {n >= 2 && (
                      <button type="button" className="link small muted-link" onClick={() => set({ options: q.options.filter((x) => x.id !== o.id), chosenOption: q.chosenOption === o.id ? '' : q.chosenOption })}>
                        remover
                      </button>
                    )}
                  </span>
                }
              >
                <div className="form-grid option-head">
                  <Field label="Título do quadro" span={2} hint="Em branco, usa o título do projeto.">
                    <input value={o.name} onChange={(e) => setOption(o.id, { name: e.target.value })} placeholder={q.title || 'Ex.: renderização V-Ray'} />
                  </Field>
                  <Field group label="Área (m²) e pavimentos" hint="Deste quadro · em branco = não aparece no PDF.">
                    <AreaFloors
                      id={`q-opt${n + 1}`}
                      area={oa(o).area}
                      approx={oa(o).approx}
                      floors={oa(o).floors}
                      fee={settings.floorFee ?? 50}
                      hidden={oa(o).floorsHidden}
                      onHidden={(floorsHidden) => setOption(o.id, { floorsHidden })}
                      onArea={(area) => setOption(o.id, { area, items: syncArea(o.items, oa(o).area, area, !!q.openFile, oa(o).floors) })}
                      onApprox={(areaApprox) => setOption(o.id, { areaApprox })}
                      onFloors={(f) => setOption(o.id, { floors: f, items: repriceItems(o.items, !!q.openFile, f) })}
                    />
                  </Field>
                </div>
                <ItemsEditor audience={audience} items={o.items} student={student} openFile={!!q.openFile} floors={oa(o).floors} area={oa(o).area} settings={settings} onChange={(items) => setOption(o.id, { items })} />
                <div className="quote-totals">
                  <div className="discount-row">
                    <span>desconto</span>
                    <MoneyInput value={o.discount} onChange={(n) => setOption(o.id, { discount: n })} />
                  </div>
                  <div className="grand">
                    <span>total</span>
                    <b>{money(optionTotal(o))}</b>
                  </div>
                  <Field label="Texto abaixo do total" hint="Em branco, o sistema escreve o desconto sozinho.">
                    <input value={o.discountNote} onChange={(e) => setOption(o.id, { discountNote: e.target.value })} />
                  </Field>
                </div>
                <NoteField value={o.note} items={o.items} settings={settings} onChange={(note) => setOption(o.id, { note })} />
              </Section>
            ))}
            {q.options.length < MAX_OPTIONS && (
              <button type="button" id="q-add-option" className="btn ghost add-option" onClick={() => set({ options: [...q.options.slice(0, MAX_OPTIONS), newOption()] })}>
                + {q.combo ? 'proposta' : 'opção'} {q.options.length + 1}
              </button>
            )}
            </>
          )}

          {isCombo(q) && (
            <Section
              title={`fechando ${allLabel(q)} juntas`}
              action={
                <label className="check small">
                  <input type="radio" name="chosen" checked={q.chosenOption === BOTH} onChange={() => set({ chosenOption: BOTH })} /> cliente fechou {allLabel(q)}
                </label>
              }
            >
              <div className="quote-totals">
                <div>
                  <span>separadas</span>
                  <b>{money(comboSeparate(q))}</b>
                </div>
                <div className="discount-row">
                  <span>desconto</span>
                  {[5, 10, 15].map((pct) => (
                    <button key={pct} className="btn small ghost" onClick={() => set({ comboDiscount: Math.round(comboSeparate(q) * pct) / 100 })}>
                      {pct}%
                    </button>
                  ))}
                  <MoneyInput value={q.comboDiscount ?? 0} onChange={(n) => set({ comboDiscount: n })} />
                </div>
                <div className="grand">
                  <span>juntas</span>
                  <b>{money(comboTotal(q))}</b>
                </div>
              </div>
            </Section>
          )}

          {isFinal && <QuoteStepsSection steps={q.steps ?? []} processId={q.processId} total={two ? 0 : total} onChange={(patch) => set(patch)} />}

          <Section title="informações da proposta">
            <div className="form-grid">
              <Field group className="q-months" label="Pacote / parceria mensal" span={3} hint={months ? 'O total é dividido em parcelas mensais iguais. Ao aprovar, a demanda já sai com uma parcela por mês no financeiro.' : 'Cliente quer fechar vários serviços e pagar mês a mês? Escolha em quantos meses divide.'}>
                <select value={months} onChange={(e) => set({ months: Number(e.target.value) || undefined, ...(Number(e.target.value) && !q.discountNote ? { discountNote: 'valor especial para pacote fechado' } : {}) })}>
                  <option value={0}>não, pagamento normal</option>
                  {[2, 3, 4, 5, 6, 8, 10, 12].map((n) => (
                    <option key={n} value={n}>
                      {n} meses{!two ? ` · ${n}× de ${money(Math.round((total / n) * 100) / 100)}` : ''}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Pagamento" span={3} hint={months ? 'Texto automático do pacote (muda sozinho com o valor e os meses).' : undefined}>
                {months ? <div className="readonly">{payText}</div> : <FmtArea className="auto-grow" rows={1} value={q.paymentTerms} onChange={(v) => set({ paymentTerms: v.replace(/\n/g, ' ') })} />}
              </Field>
              <Field label="Prazos e cronograma" span={3}>
                <FmtArea className="auto-grow" rows={1} value={q.schedule} onChange={(v) => set({ schedule: v.replace(/\n/g, ' ') })} placeholder="Ex.: 10 dias úteis após o sinal." />
                <span className="q-suggest">
                  {[settings.proposal.schedule, CLIENT_SCHEDULE, DEFAULT_PROPOSAL.schedule, q.deadlineDays ? `${q.deadlineDays} dias úteis após a aprovação.` : ''].filter((x, i, a) => x && x !== q.schedule && a.indexOf(x) === i).map((x) => (
                    <button key={x} type="button" className="link small" onClick={() => set({ schedule: x })}>
                      {x}
                    </button>
                  ))}
                </span>
              </Field>
              <Field
                label="Formatos de arquivos entregues"
                span={3}
                hint={
                  q.filesAuto ? (
                    'Automático pelos serviços do orçamento. Pode escrever por cima.'
                  ) : (
                    <button type="button" className="link small" onClick={() => set({ filesAuto: true })}>
                      usar o texto automático pelos serviços
                    </button>
                  )
                }
              >
                <textarea className="auto-grow" rows={1} value={quoteFiles(q, settings.services)} onChange={(e) => set({ files: e.target.value.replace(/\n/g, ' '), filesAuto: false })} placeholder="Ex.: PDF fechado, pronto para execução." />
              </Field>
              <Field label="Rodadas de ajuste" hint="Controle interno.">
                <input type="number" min={0} inputMode="numeric" value={q.revisions} onFocus={(e) => e.target.select()} onChange={(e) => set({ revisions: Number(e.target.value) || 0 })} />
              </Field>
            </div>
          </Section>

          <FootWrap card={!existing}>
            {!existing && (
              <Segmented<QuoteStatus>
                value={q.status}
                // aprovado abre o fechamento: cria a demanda e lança os pagamentos no financeiro
                onChange={(s) => (s === 'aprovado' ? approve() : set({ status: s }))}
                options={(Object.keys(QUOTE_STATUS) as QuoteStatus[]).map((k) => ({ value: k, label: QUOTE_STATUS[k].label }))}
              />
            )}
            {(() => {
              // projetos que a cliente cancelou depois de fechado: a proposta fica como foi enviada
              const gone = (data.projects.find((x) => x.id === q.projectId)?.items ?? []).filter((i) => i.removed)
              return gone.length ? (
                <p className="small cancel-note">
                  Depois do fechamento, a cliente cancelou: {gone.map((i) => `${i.title} (${money(i.price)}${i.removedAt ? ` · ${fmtDate(i.removedAt)}` : ''})`).join(', ')}. A proposta continua como foi enviada; o valor foi ajustado na demanda.
                </p>
              ) : null
            })()}
            {q.closedValue || q.closedNote ? (
              <p className="small muted">
                {q.closedValue ? (
                  <>
                    Fechado por <b>{money(q.closedValue)}</b> · proposta de <s>{money(total)}</s>
                  </>
                ) : null}
                {q.closedNote ? (
                  <>
                    {q.closedValue ? <br /> : null}
                    Mudou no fechamento: {q.closedNote}
                  </>
                ) : null}
              </p>
            ) : null}
            {id !== 'novo' && total > 0 && (
              <button className="btn ghost block closing-btn" onClick={() => setClosingMsg(true)}>
                <Icon name="whatsapp" size={15} /> mensagem de fechamento (valor, entrada e Pix)
              </button>
            )}
            {closingMsg && <ClosingMessage q={q} total={total} phone={client?.phone} onClose={() => setClosingMsg(false)} />}
            {!existing && (
              <button className="btn primary block" onClick={() => approve()}>
                <Icon name="check" size={16} /> aprovado → criar demanda
              </button>
            )}
            <div className="row gap-s wrap">
              {existing && (
                <button
                  className="btn ghost small"
                  onClick={duplicate}
                >
                  <Icon name="copy" size={14} /> duplicar
                </button>
              )}
              {existing && (
                <button aria-label="Excluir" title="excluir" className="btn ghost danger small" onClick={deleteQuote}>
                  <Icon name="trash" size={14} />
                </button>
              )}
            </div>
          </FootWrap>
        </div>

        {showPdf && (
          <aside className="quote-preview">
            <div className="doc-zoomable" onClick={() => setZoom(true)} title="Ver maior">
              <DocScale width={isSlides(q) ? SLIDE_W : undefined}>{preview}</DocScale>
              <span className="doc-zoom-btn">
                <Icon name="eye" size={14} /> ver maior
              </span>
            </div>
            {zoom && <DocZoom width={isSlides(q) ? SLIDE_W : undefined} onClose={() => setZoom(false)}>{preview}</DocZoom>}
            <p className="muted small center">
              Pré-visualização do PDF · cores e textos padrão em{' '}
              <a className="link" href={href('config')}>
                configurações
              </a>
            </p>
          </aside>
        )}
      </div>

      {newClient !== false && <ClientForm name={newClient} type={isFinal ? 'final' : undefined} onClose={() => setNewClient(false)} onSaved={(c) => set({ clientId: c.id })} />}
      {editClient && client && <ClientForm initial={client} onClose={() => setEditClient(false)} />}
      {pdf.portal}
      {asking && (
        <AudienceChooser
          onPick={(a, pid) => {
            pickAudience(a, pid)
            setAsking(false)
          }}
          onClose={() => {
            pickAudience('parceiro')
            setAsking(false)
          }}
        />
      )}
      {shareUrl && (
        <Modal
          title="link para aprovar"
          onClose={() => setShareUrl('')}
          footer={
            <>
              <button className="btn ghost" onClick={() => void unshareLink()} title="O link para de abrir">
                <Icon name="eye-off" size={15} /> tirar do ar
              </button>
              <button
                className="btn ghost"
                onClick={() =>
                  navigator.clipboard
                    ?.writeText(shareUrl)
                    .then(() => toast('Link copiado.'))
                    .catch(() => toast('Selecione o link e copie.'))
                }
              >
                <Icon name="copy" size={15} /> copiar link
              </button>
              {client?.phone && (
                <a className="btn primary" href={whatsappLink(client.phone, templateText(settings, 'link-aprovacao', 'oii, {cliente}! aqui está a sua proposta, é só abrir, escolher a opção e aprovar por lá mesmo. qualquer dúvida me chama', client, undefined, q) + `\n\n${shareUrl}`)} target="_blank" rel="noreferrer" onClick={() => setShareUrl('')}>
                  <Icon name="whatsapp" size={15} /> mandar no WhatsApp
                </a>
              )}
            </>
          }
        >
          <p className="muted small">A cliente abre, escolhe e aprova pelo celular. Você é avisada quando ela abrir.</p>
          <label className="field">
            <span>como fecha pelo link</span>
            <select value={q.closing ?? 'termos'} onChange={(e) => save({ closing: e.target.value as Closing })}>
              {(Object.keys(CLOSING_LABEL) as Closing[]).map((k) => (
                <option key={k} value={k}>
                  {CLOSING_LABEL[k]}
                </option>
              ))}
            </select>
          </label>
          <p className="muted small">
            {(q.closing ?? 'termos') === 'termos'
              ? settings.pixKey?.trim()
                ? 'Ela aceita os termos do serviço (prazo, ajustes, pagamento, desistência) e já vê o Pix do sinal. Quando avisar que pagou, você confere e confirma.'
                : 'Ela aceita os termos do serviço. Para o Pix do sinal aparecer, cadastre a sua chave Pix em configurações.'
              : (q.closing ?? 'termos') === 'contrato'
                ? 'Ela aprova e fica sabendo que o contrato chega em seguida, para assinar pelo link.'
                : 'Ela só aprova. Pagamento e combinados ficam com você.'}
          </p>
          <p className="share-url">
            <a href={shareUrl} target="_blank" rel="noreferrer">
              {shareUrl}
            </a>
          </p>
        </Modal>
      )}
      {closing && <CloseDeal q={closing} paid={closingPaid} onClose={() => setClosing(null)} onDone={(id) => go('projetos', id)} />}
      {freeEdit && (
        <FreeEditModal
          doc={<QuoteDoc s={settings} client={client} quote={freeEdit} />}
          width={isSlides(freeEdit) ? SLIDE_W : 794}
          onClose={() => setFreeEdit(null)}
          onDownload={(frozen) => {
            downloadPdf(false, frozen)
            setFreeEdit(null)
          }}
        />
      )}
    </div>
  )
}

/** Botões das opções da lista (plantas, detalhamentos) + itens personalizados. Cada um marcado soma no valor. */
function ScopeChips({ s, text, onChange }: { s: ServiceDef; text: string; onChange: (text: string) => void }) {
  const [custom, setCustom] = useState('')
  const options = s.checklist!.filter((c) => c.trim())
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  const unit = s.pricing === 'm2' ? '/m²' : ''
  const priceTag = (v: number) => (v ? (hasAreaTiers(s) ? `peso ${v}%` : `${money(v)}${unit}`) : '')
  const own = lines.filter((l) => !checklistMatch(s, l))
  // remonta na ordem da lista, mantendo o jeito que você escreveu cada item
  const rebuild = (on: (c: string) => boolean, extra: string[]) =>
    onChange([...options.filter(on).map((c) => lines.find((l) => checklistMatch(s, l) === c) ?? c), ...extra].join('\n'))
  const isOn = (c: string) => lines.some((l) => checklistMatch(s, l) === c)
  const add = () => {
    const v = custom.trim()
    if (!v) return
    const match = checklistMatch(s, v)
    if (match) rebuild((c) => c === match || isOn(c), own)
    else if (!own.some((l) => l.toLowerCase() === v.toLowerCase())) rebuild(isOn, [...own, v])
    setCustom('')
  }
  return (
    <div className="scope-chips">
      {options.map((c) => {
        const on = isOn(c)
        return (
          <button
            key={c}
            type="button"
            className={`scope-chip ${on ? 'on' : ''}`}
            aria-pressed={on}
            title={priceTag(checklistPrice(s, c)) || undefined}
            onClick={() => rebuild((x) => (x === c ? !on : isOn(x)), own)}
          >
            {on && <Icon name="check" size={12} />}
            {c}
          </button>
        )
      })}
      {own.map((l) => (
        <button key={l} type="button" className="scope-chip on is-own" title={`item personalizado · ${priceTag(s.customRate ?? 0) || 'sem valor'} · toque para tirar`} onClick={() => rebuild(isOn, own.filter((x) => x !== l))}>
          {l}
          <Icon name="x" size={12} />
        </button>
      ))}
      <span className="scope-add">
        <input
          value={custom}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault()
              add()
            }
          }}
          onBlur={add}
          placeholder="+ outro (escreva e Enter)"
          aria-label="Adicionar item personalizado"
        />
      </span>
    </div>
  )
}

/** Perguntar ao cliente quais plantas/detalhamentos ele quer e marcar tudo colando a resposta. */
function ScopeTools({ q, settings, phone, student, onApply }: { q: Quote; settings: Settings; phone: string; student: boolean; onApply: (items: QuoteItem[]) => void }) {
  const [open, setOpen] = useState<'' | 'perguntar' | 'resposta'>('')
  const [reply, setReply] = useState('')
  // só pergunta sobre os serviços deste orçamento que precisam de escolha (ex.: quais plantas);
  // renderização e outros sem lista não entram
  const inQuote = [...new Set([...q.items, ...q.options.flatMap((o) => o.items)].map((i) => i.service).filter(Boolean))]
  // orçamento ainda sem serviço: pergunta tudo (como antes); com serviços: só os deles
  const ids = inQuote.length ? inQuote : undefined
  const question = scopeQuestion(settings.services, ids)
  const asking = settings.services.filter((s) => (!ids || ids.includes(s.id)) && s.checklist?.some((c) => c.trim()))
  if (!scopeQuestion(settings.services)) return null
  const found = reply.trim() ? parseScopeReply(reply, settings.services) : {}
  const count = Object.values(found).reduce((n, l) => n + l.length, 0)

  const apply = () => {
    let items = q.items.filter((i) => i.service || i.title.trim() || i.price > 0) // tira linhas em branco
    for (const [sid, picked] of Object.entries(found)) {
      const s = settings.services.find((x) => x.id === sid)
      if (!s || !picked.length) continue
      const cur = items.find((i) => i.service === sid)
      if (cur) {
        // o que foi escrito à mão (fora da lista) continua
        const own = cur.description.split('\n').filter((l) => l.trim() && !checklistMatch(s, l) && !picked.some((x) => x.toLowerCase() === l.trim().toLowerCase()))
        const lines = [...picked, ...own]
        const price = cur.auto && s.pricing !== 'livre' ? suggestPrice(s, cur.quantity, cur.complexity, student, settings, lines, !!q.openFile, q.floors ?? 1) : cur.price
        items = items.map((i) => (i === cur ? { ...i, description: lines.join('\n'), price } : i))
      } else {
        const quantity = s.pricing === 'm2' ? q.area || 50 : s.pricing === 'livre' ? 1 : picked.length
        const price = s.pricing === 'livre' ? 0 : suggestPrice(s, quantity, 'media', student, settings, picked, !!q.openFile, q.floors ?? 1)
        items = [...items, { ...newItem(), service: sid, title: s.name, quantity, price, detail: itemDetail(s, quantity, 'media'), description: picked.join('\n') }]
      }
    }
    onApply(items.length ? items : [newItem()])
    setReply('')
    setOpen('')
    toast(`${count} ${count === 1 ? 'item marcado' : 'itens marcados'} no orçamento.`)
  }
  const copy = () =>
    navigator.clipboard
      ?.writeText(question)
      .then(() => toast('Pergunta copiada. É só colar na conversa.'))
      .catch(() => toast('Selecione o texto e copie.'))

  return (
    <div className="row gap-s">
      {question && (
      <button className="btn small ghost" onClick={() => setOpen('perguntar')} title={`Perguntar ao cliente: ${asking.map((s) => (s.checklistTitle || s.name).toLowerCase()).join(', ')}`}>
        <Icon name="whatsapp" size={14} /> perguntar
      </button>
      )}
      <button className="btn small" onClick={() => setOpen('resposta')} title="Colar o que o cliente respondeu e marcar tudo sozinho">
        <Icon name="check" size={14} /> colar resposta
      </button>
      {open === 'perguntar' && (
        <Modal
          title={asking.length === 1 ? serviceAsk(asking[0]).replace(/\?$/, '').toLowerCase() + '?' : 'o que o cliente quer?'}
          onClose={() => setOpen('')}
          footer={
            <>
              <button aria-label="Copiar" title="copiar" className="btn ghost" onClick={copy}>
                <Icon name="copy" size={14} />
              </button>
              {phone && (
                <a className="btn primary" href={whatsappLink(phone, question)} target="_blank" rel="noreferrer">
                  <Icon name="whatsapp" size={14} /> abrir no WhatsApp
                </a>
              )}
            </>
          }
        >
          <p className="muted small" style={{ marginTop: 0 }}>
            Mande esta lista. Quando o cliente responder apagando o que não quer, cole a resposta em <b>colar resposta</b> e o orçamento se monta sozinho.
          </p>
          <textarea className="scope-text" readOnly rows={Math.min(22, question.split('\n').length + 1)} value={question} onFocus={(e) => e.target.select()} />
        </Modal>
      )}
      {open === 'resposta' && (
        <Modal
          title="colar resposta do cliente"
          onClose={() => setOpen('')}
          footer={
            <>
              <button className="btn ghost" onClick={() => setOpen('')}>
                cancelar
              </button>
              <button className="btn primary" disabled={!count} onClick={apply}>
                marcar no orçamento
              </button>
            </>
          }
        >
          <textarea
            className="scope-text"
            autoFocus
            rows={12}
            value={reply}
            onChange={(e) => setReply(e.target.value)}
            placeholder={'Cole aqui o que o cliente respondeu, ex.:\n\nplantas executivas:\n- planta de layout\n- planta elétrica\n\ndetalhamentos:\n- marcenaria'}
          />
          {count > 0 && (
            <div className="scope-found">
              {Object.entries(found).map(([sid, list]) => (
                <div key={sid}>
                  <b>{settings.services.find((x) => x.id === sid)?.name}</b> · {list.length}
                  <div className="muted small">{list.join(' · ')}</div>
                </div>
              ))}
            </div>
          )}
          {reply.trim() && !count && <p className="small text-warn">Não reconheci nenhum item. Confira se a resposta tem os títulos (ex.: “plantas executivas:”).</p>}
        </Modal>
      )}
    </div>
  )
}

/** Lista de serviços com preço pela tabela, desconto por unidade e valor editável. */
function ItemsEditor({ items, student, openFile, floors, area = 0, settings, audience, onChange }: { audience: QuoteAudience; items: QuoteItem[]; student: boolean; openFile: boolean; floors: number; area?: number; settings: Settings; onChange: (items: QuoteItem[]) => void }) {
  const service = (sid: string) => settings.services.find((s) => s.id === sid)
  // opções pouco usadas (cobrar junto, desconto por unidade) ficam em "mais opções" até serem usadas
  const [more, setMore] = useState<string[]>([])

  const recompute = (it: QuoteItem): QuoteItem => {
    const s = service(it.service)
    if (it.joined) return { ...it, detail: it.auto || !it.detail ? itemDetail(s, it.quantity, it.complexity) : it.detail, price: 0, unitDiscount: 0 }
    return {
      ...it,
      detail: it.auto || !it.detail ? itemDetail(s, it.quantity, it.complexity) : it.detail,
      price: it.auto && s && s.pricing !== 'livre' ? Math.max(0, suggestPrice(s, it.quantity, it.complexity, student, settings, it.description.split('\n'), openFile, floors) - (it.unitDiscount ?? 0) * it.quantity) : it.price,
    }
  }
  // valor sugerido pela IA: ao mexer na quantidade, área ou complexidade, passa a seguir a tabela
  const fromAI = (i: QuoteItem, patch: Partial<QuoteItem>): Partial<QuoteItem> =>
    i.ai && ('quantity' in patch || 'complexity' in patch || 'unitDiscount' in patch) ? { ...patch, auto: true, ai: undefined } : 'price' in patch || 'auto' in patch ? { ...patch, ai: undefined } : patch
  const setItem = (iid: string, patch: Partial<QuoteItem>) => onChange(items.map((i) => (i.id === iid ? recompute({ ...i, ...fromAI(i, patch) }) : i)))

  return (
    <div className="q-items">
      {items.map((it, n) => {
        const s = service(it.service)
        const lines = it.description.split('\n')
        const byList = pricedByList(s, lines)
        const suggestion = suggestPrice(s, it.quantity, it.complexity, student, settings, lines, openFile, floors)
        const openNote =
          (s?.perFloor && floors > 1 ? ` · ${floors} pavimentos +${(floors - 1) * (settings.floorFee ?? 50)}%` : '') +
          (openFile && s?.deliveryOpen ? ` · inclui arquivo aberto +${settings.openFileFee ?? 30}% (não aparece no PDF)` : '')
        const rate = s && (s.pricing === 'pacote' || s.pricing === 'unidade') ? unitRate(s, it.quantity) : 0
        return (
          <div key={it.id} className="q-item">
            <div className="q-item-head">
              <span className="q-n">{String(n + 1).padStart(2, '0')}</span>
              <select
                value={it.service}
                onChange={(e) => {
                  const ns = service(e.target.value)
                  setItem(it.id, {
                    service: e.target.value,
                    title: ns?.name ?? it.title,
                    quantity: ns?.pricing === 'm2' ? (area > 0 ? area : Math.max(it.quantity, 50)) : ns?.pricing === 'livre' ? 1 : it.quantity > 40 ? 1 : it.quantity,
                    auto: true,
                    detail: '',
                  })
                }}
              >
                <option value="">escolha o serviço…</option>
                <ServiceOptions services={servicesForAudience(settings.services, audience)} />
              </select>
              <button className="icon-btn subtle" onClick={() => onChange(items.filter((x) => x.id !== it.id))} aria-label="Remover serviço">
                <Icon name="x" size={14} />
              </button>
            </div>
            <div className="q-item-grid">
              <Field label="Serviço (na proposta)">
                <input value={it.title} onChange={(e) => setItem(it.id, { title: e.target.value })} placeholder="Ex.: renderização V-Ray" />
              </Field>
              {s && s.pricing !== 'livre' && !(byList && s.pricing !== 'm2') && (
                <Field label={s.pricing === 'm2' ? 'Área (m²)' : `Quantidade (${s.unit})`}>
                  <input type="number" min={0} inputMode="decimal" value={it.quantity || ''} placeholder="0" onFocus={(e) => e.target.select()} onChange={(e) => setItem(it.id, { quantity: Number(e.target.value) || 0 })} />
                </Field>
              )}
              {(s?.pricing === 'm2' || byList) && !s?.fixed && (
                <Field group label="Complexidade">
                  <Segmented<Complexity>
                    value={it.complexity}
                    onChange={(c) => setItem(it.id, { complexity: c })}
                    options={(Object.keys(COMPLEXITY) as Complexity[]).map((k) => ({ value: k, label: COMPLEXITY[k] }))}
                  />
                </Field>
              )}
              <Field label="Detalhe (ao lado do serviço)">
                <input value={it.detail} onChange={(e) => onChange(items.map((i) => (i.id === it.id ? { ...i, detail: e.target.value } : i)))} placeholder="Ex.: 5 imagens" />
              </Field>
              {s?.checklist?.some((c) => c.trim()) ? (
                <Field group span={2} label={`${s.checklistTitle || 'o que o cliente quer'} · toque para marcar`}>
                  <ScopeChips s={s} text={it.description} onChange={(description) => setItem(it.id, { description })} />
                </Field>
              ) : null}
              <Field label="O que está incluso" span={2} hint={s?.checklist?.length ? 'Os marcados acima entram aqui e somam no valor. Algo específico? use “+ outro” ou escreva numa linha nova.' : 'Enter para uma nova linha: cada linha aparece embaixo da outra na proposta.'}>
                <textarea
                  className="auto-grow"
                  rows={Math.max(1, it.description.split('\n').length)}
                  value={it.description}
                  onChange={(e) => setItem(it.id, { description: e.target.value })}
                  placeholder="Ambientes, nível de detalhe…"
                  spellCheck
                  lang="pt-BR"
                  autoCapitalize="sentences"
                  autoCorrect="on"
                />
              </Field>
              {(() => {
                const canJoin = n > 0
                const canDiscount = !it.joined && !byList && !!s && (s.pricing === 'pacote' || s.pricing === 'unidade')
                const open = more.includes(it.id) || !!it.joined || !!it.unitDiscount
                if (!(canJoin || canDiscount) || open) return null
                return (
                  <button type="button" className="link small q-more-btn span-2" onClick={() => setMore([...more, it.id])}>
                    + mais opções ({[canDiscount && 'desconto', canJoin && 'cobrar junto'].filter(Boolean).join(', ')})
                  </button>
                )
              })()}
              {n > 0 && (more.includes(it.id) || !!it.joined || !!it.unitDiscount) && (
                <div className="field span-2">
                  <label className="check toggle">
                    <input type="checkbox" checked={!!it.joined} onChange={(e) => {
                        // ao juntar, o valor deste serviço passa para o de cima (dá para ajustar lá o valor combinado)
                        const joined = e.target.checked
                        const own = recompute({ ...it, joined: false, auto: true }).price
                        onChange(
                          items.map((x, j) =>
                            j === n - 1
                              ? (() => {
                                  const price = Math.max(0, Math.round((x.price + (joined ? own : -own)) * 100) / 100)
                                  // ao separar de novo, se voltou ao valor da tabela, volta a seguir a tabela
                                  const table = recompute({ ...x, auto: true }).price
                                  return { ...x, price: !joined && Math.abs(price - table) < 0.01 ? table : price, auto: !joined && Math.abs(price - table) < 0.01 }
                                })()
                              : x.id === it.id
                                ? recompute({ ...it, joined, auto: true })
                                : x,
                          ),
                        )
                      }}
                    /> cobrar junto com o serviço de cima (um valor só para os dois)
                  </label>
                </div>
              )}
              {!it.joined && !byList && s && (s.pricing === 'pacote' || s.pricing === 'unidade') && (more.includes(it.id) || !!it.unitDiscount) && (
                <Field label={`Desconto por ${s.unit}`} hint={it.unitDiscount ? `fica ${money(Math.max(0, rate - it.unitDiscount))}/${s.unit}` : 'opcional'}>
                  <MoneyInput value={it.unitDiscount ?? 0} onChange={(v) => setItem(it.id, { unitDiscount: v, auto: true })} />
                </Field>
              )}
              {it.joined ? (
                <p className="muted small q-joined-note">Somado ao valor do serviço {String(n).padStart(2, '0')}: ajuste lá o valor combinado dos dois.</p>
              ) : (
              <Field
                label="Valor"
                hint={
                  s && hasAreaTiers(s)
                    ? `tabela: ${money(suggestion)} · faixa ${money(areaRate(s, it.quantity))}/m² × ${it.quantity} m² × complexidade ${it.complexity}${byList ? ` × ${Math.round(listShare(s, lines) * 100)}% das plantas` : ''}${s.base ? ` + base ${money(s.base)}` : ''}${s.min && suggestion <= s.min ? ` (valor mínimo ${money(s.min)})` : ''}${openNote}`
                    : s && byList
                    ? (() => {
                        const { rate: r, count } = checklistRate(s, lines)
                        const base = `${s.base && s.pricing === 'm2' ? `base ${money(s.base)} + ` : ''}${count} ${count === 1 ? 'item' : 'itens'} = ${money(r)}${s.pricing === 'm2' ? `/m² × ${it.quantity} m²` : ''} × ${settings.complexity[it.complexity]}`
                        return `tabela: ${money(suggestion)} · ${base}${s.min && suggestion <= s.min ? ` (valor mínimo ${money(s.min)})` : ''}${openNote}`
                      })()
                    : s && s.pricing !== 'livre'
                    ? `tabela: ${money(suggestion)}${rate ? ` · ${money(rate)}/${s.unit}` : ''}${s.pricing === 'm2' ? ` · ${s.base ? `base ${money(s.base)} + ` : ''}${money(s.price)}/m² × ${settings.complexity[it.complexity]}` : ''}${openNote}`
                    : 'digite o valor'
                }
              >
                <div className="row gap-s wrap">
                  <MoneyInput value={it.price} onChange={(v) => setItem(it.id, { price: v, auto: false })} />
                  {/* arredondar para a dezena de baixo ou de cima (ex.: 402,40 → 400 ou 410) */}
                  {it.price > 0 && it.price % 10 !== 0 && (
                    <span className="round-btns">
                      <button className="btn small ghost" onClick={() => setItem(it.id, { price: Math.floor(it.price / 10) * 10, auto: false })} title="Arredondar para baixo">
                        ↓ {(Math.floor(it.price / 10) * 10).toLocaleString('pt-BR')}
                      </button>
                      <button className="btn small ghost" onClick={() => setItem(it.id, { price: Math.ceil(it.price / 10) * 10, auto: false })} title="Arredondar para cima">
                        ↑ {(Math.ceil(it.price / 10) * 10).toLocaleString('pt-BR')}
                      </button>
                    </span>
                  )}
                  {s && s.pricing !== 'livre' && (!it.auto || Math.abs(Math.max(0, suggestion - (it.unitDiscount ?? 0) * it.quantity) - it.price) >= 0.01) && (
                    <button className="btn small ghost" onClick={() => setItem(it.id, { auto: true })} title="Usar o valor da tabela de preços (acompanha área, quantidade e complexidade)">
                      usar tabela · <span className="no-lower">{money(Math.max(0, suggestion - (it.unitDiscount ?? 0) * it.quantity))}</span>
                    </button>
                  )}
                </div>
              </Field>
              )}
            </div>
          </div>
        )
      })}
      <button className="btn small ghost add-item" onClick={() => onChange([...items, newItem()])}>
        <Icon name="plus" size={14} /> serviço
      </button>
    </div>
  )
}

/** Área (m²), "≈ estimada" e pavimentos: do orçamento ou de cada quadro. */
function AreaFloors({ id, area, approx, floors, fee, hidden, onArea, onApprox, onFloors, onHidden }: { id: string; area: number; approx: boolean; floors: number; fee: number; hidden: boolean; onArea: (n: number) => void; onApprox: (v: boolean) => void; onFloors: (n: number) => void; onHidden: (v: boolean) => void }) {
  return (
    <div className="area-field">
      <input id={`${id}-area`} type="number" min={0} inputMode="decimal" value={area || ''} placeholder="0" onFocus={(e) => e.target.select()} onChange={(e) => onArea(Number(e.target.value) || 0)} />
      <div className="area-extras">
        <label className={`area-approx ${approx ? 'on' : ''}`} title="Área estimada / em média: aparece como ≈ na proposta">
          <input type="checkbox" checked={approx} onChange={(e) => onApprox(e.target.checked)} />≈ estimada
        </label>
        <span className={`floors ${floors > 1 ? 'on' : ''}`} title={`Cada pavimento a mais soma ${fee}% nos serviços que encarecem (configurações → preços)`}>
          <button type="button" onClick={() => onFloors(Math.max(1, floors - 1))} disabled={floors <= 1} aria-label="Menos um pavimento">
            −
          </button>
          <b id={`${id}-floors`}>{floors}</b> pav.
          <button type="button" onClick={() => onFloors(Math.min(20, floors + 1))} aria-label="Mais um pavimento">
            +
          </button>
          {floors > 1 && (
            <input
              type="checkbox"
              className="floors-pdf"
              checked={!hidden}
              onChange={(e) => onHidden(!e.target.checked)}
              title={hidden ? 'Não aparece no PDF (marque para mostrar)' : 'Aparece no PDF (desmarque para esconder)'}
              aria-label="Mostrar pavimentos no PDF"
            />
          )}
        </span>
      </div>
    </div>
  )
}

/** Observação do quadro: texto livre + sugestões prontas dos serviços que estão nele (um toque coloca ou tira). */
function NoteField({ value, items, settings, onChange }: { value: string; items: QuoteItem[]; settings: Settings; onChange: (v: string) => void }) {
  const ids = [...new Set(items.map((i) => i.service).filter(Boolean))]
  const hints = [
    ...new Set(
      [...ids.flatMap((sid) => settings.services.find((x) => x.id === sid)?.noteHints ?? []), ...GENERAL_NOTE_HINTS].map((h) => h.trim()).filter(Boolean),
    ),
  ]
  const lines = value.split('\n').map((l) => l.trim()).filter(Boolean)
  const has = (h: string) => lines.some((l) => l.toLowerCase() === h.toLowerCase())
  const toggle = (h: string) => onChange((has(h) ? lines.filter((l) => l.toLowerCase() !== h.toLowerCase()) : [...lines, h]).join('\n'))
  const [open, setOpen] = useState(false)
  const used = hints.filter(has).length
  return (
    <Field label="Observação (dentro do quadro)" hint={open ? 'Toque para colocar ou tirar · dá para editar o texto à vontade.' : undefined}>
      <FmtArea spellCheck lang="pt-BR" autoCapitalize="sentences" autoCorrect="on" rows={Math.min(6, Math.max(2, lines.length + 1))} value={value} onChange={onChange} placeholder="Opcional" />
      {hints.length > 0 && (
        <button type="button" className="note-hints-toggle" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <Icon name="sparkle" size={13} /> observações prontas ({hints.length}){used ? ` · ${used} em uso` : ''}
          <Icon name="chevronR" size={13} className={open ? 'rot-down' : 'rot-up'} />
        </button>
      )}
      {open && hints.length > 0 && (
        <div className="note-hints">
          {hints.map((h) => (
            <button key={h} type="button" className={`note-hint ${has(h) ? 'is-on' : ''}`} onClick={() => toggle(h)} title={h}>
              <Icon name={has(h) ? 'check' : 'plus'} size={12} />
              <span>{h}</span>
            </button>
          ))}
        </div>
      )}
    </Field>
  )
}

/** Fim do orçamento: na proposta nova é o card "status"; depois de salva, só os avisos e os botões (duplicar/excluir), sem card. */
function FootWrap({ card, children }: { card: boolean; children: ReactNode }) {
  return card ? <Section title="status">{children}</Section> : <div className="quote-foot">{children}</div>
}

/** Nº do orçamento: campo de texto só com números (o campo "number" do iPhone não deixava apagar/trocar direito).
 *  Dá para apagar tudo e digitar de novo; vazio = 0 (o sistema escolhe pela data ao salvar). */
function NumberInput({ id, value, onChange }: { id: string; value: number; onChange: (n: number) => void }) {
  const [txt, setTxt] = useState(value ? String(value) : '')
  const focused = useRef(false)
  useEffect(() => {
    if (!focused.current) setTxt(value ? String(value) : '')
  }, [value])
  return (
    <input
      id={id}
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      autoComplete="off"
      value={txt}
      placeholder="0"
      onFocus={(e) => {
        focused.current = true
        const el = e.target
        setTimeout(() => el.setSelectionRange(0, el.value.length), 0)
      }}
      onBlur={() => {
        focused.current = false
        setTxt(value ? String(value) : '')
      }}
      onChange={(e) => {
        const t = e.target.value.replace(/\D/g, '').slice(0, 6)
        setTxt(t)
        onChange(Number(t) || 0)
      }}
      aria-label="Número do orçamento"
      title="Número do orçamento (vazio ou 0 = o sistema escolhe pela data)"
    />
  )
}

/** Quanto vale a sua hora neste orçamento (pelas horas médias da tabela) e aviso se ficou abaixo do valor da sua hora. */
function HourValue({ total, hours, cost }: { total: number; hours: number; cost: number }) {
  if (!(hours > 0) || !(total > 0)) return null
  const perHour = total / hours
  const low = cost > 0 && perHour < cost
  return (
    <p className={`hour-value ${low ? 'is-low' : ''}`}>
      <Icon name="clock" size={14} /> ≈ {hours.toLocaleString('pt-BR')} h de trabalho · <b>{money(perHour)} por hora</b>
      {low ? ` · abaixo do valor da sua hora (${money(cost)})` : cost > 0 ? ` · acima do valor da sua hora (${money(cost)})` : ''}
    </p>
  )
}
