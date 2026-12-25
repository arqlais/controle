import { Fragment, Suspense, lazy, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { photoModeOn, setPhotoMode } from './photoMode'
import { upgradeOwnerServices } from './pricingV2'
import { emptyData, hasDemoData, useStore } from './store'
import { BrandMark } from './components/PlaneMark'
import { ask, toast } from './components/dialog'
import { ARTIFACT } from './env'
import type { SyncStatus } from './store'
import { applyTheme, useDeviceDark } from './theme'
import { BRAND_KEY, signOut } from './components/Auth'
import { CLOUD } from './cloud'
import { draftRenumber } from './numbering'
import { AvatarGlyph } from './components/Avatar'
import { AIChat } from './components/AIChat'
import { StatusDialogHost } from './components/quick'
import { back, go, href, useRoute } from './router'
import { Icon } from './components/Icon'
import { KeepRS, Segmented, useDismiss } from './components/ui'
import { InstallGuide } from './components/InstallHint'
import { ClientForm, EventForm, ExpenseForm, ProjectForm } from './components/forms'
import { allPayments, isLate, matches, paymentDue, quoteNumber, setCustomColumns, setEventLabels, today } from './utils'
import Dashboard from './pages/Dashboard'
import Clients from './pages/Clients'
const ClientDetail = lazy(() => import('./pages/ClientDetail'))
import Projects from './pages/Projects'
const ProjectDetail = lazy(() => import('./pages/ProjectDetail'))
const HorasSketchup = lazy(() => import('./pages/HorasSketchup'))
import Finance from './pages/Finance'
import Agenda from './pages/Agenda'
import Quotes from './pages/Quotes'
const QuoteEditor = lazy(() => import('./pages/QuoteEditor'))
const SettingsPage = lazy(() => import('./pages/Settings'))
const Manual = lazy(() => import('./pages/Manual'))
const Instagram = lazy(() => import('./pages/Instagram'))
const GeradorBlocos = lazy(() => import('./components/GeradorBlocos'))
const Briefings = lazy(() => import('./pages/Briefings'))
const Panels = lazy(() => import('./pages/Panels'))
const Retro = lazy(() => import('./pages/Retro'))
const Processes = lazy(() => import('./pages/Processes'))
const Documents = lazy(() => import('./pages/Documents'))
import Profile, { profileImportant } from './pages/Profile'
const Contracts = lazy(() => import('./pages/Contracts'))
const Arts = lazy(() => import('./pages/Arts'))
const Reservas = lazy(() => import('./pages/Reservas'))
const ContractDataPage = lazy(() => import('./pages/ContractDataPage'))
const Admin = lazy(() => import('./pages/Admin'))
const ApeAdmin = lazy(() => import('./ape/ApeAdmin'))
const AffiliatesPage = lazy(() => import('./pages/Admin').then((m) => ({ default: m.AffiliatesPage })))
const Indique = lazy(() => import('./pages/Indique'))
const Mob = lazy(() => import('./pages/Mob'))
const Checkout = lazy(() => import('./pages/Checkout'))
import Suggestions from './pages/Suggestions'
import Feedback from './pages/Feedback'
import Avaliacoes from './pages/Avaliacoes'
import SubscriptionPage, { BlockedScreen, TrialBanner } from './pages/Subscription'
import { OwnerChat } from './components/OwnerChat'
import { useBriefingSync } from './briefingSync'
import { useContractDataSync } from './contractData'
import { CATALOG } from './serviceCatalog'
import { useClientInbox } from './avisar'
import { useShortLinks } from './shortLink'
import { usePublishStudioName } from './components/RatingSection'
import { NoticesButton } from './components/Notices'
import { ErrorBoundary } from './components/ErrorBoundary'
import { UpdateBanner } from './components/UpdateBanner'
import { ServicesSetup } from './components/ServicesSetup'
import { CLIENT_SERVICES, servicesFor } from './clientDefaults'
import { LockedView, TrialFeatureNote, lockPlan } from './components/LockedPreview'
import { ClientPanelSync } from './components/ClientPanel'
import { ProposalSync } from './components/ProposalSync'
import { markBetaDevice } from './beta'
import { INVITE_KEY } from './components/Signup'
import { useAccess } from './access'
const Landing = lazy(() => import('./pages/Landing'))
import { VerNoCelular, naMoldura } from './components/VerNoCelular'
import { setViewAsClient, setViewPlan, viewingAsClient, type ViewPlan } from './viewAs'
import { PREVIEW_CLIENT, notifyPlatformMode, platform, setPlatformSample, setPreviewPlan, setPreviewRole } from './platform'
import { useApeNovos } from './ape/novos'
import { pendingRatings } from './rating'
import { SIGNUP_KEY, demoData, hasLocalAccount, seedPreviewAccount, usageCounts } from './store'
import { ScreenHelp, Tour } from './components/Tour'
import { NewsButton, NewsHistory, NewsModal, WelcomeCard, useNews } from './components/News'
import { useInbox, useSuggestionUpdates } from './chat'
import { trialOver } from './platform'
import { misdatedOldQuotes } from './quoteActions'
import { DIRECT_KEY, OWNER_ONLY, PLANS, PLAN_LIST, PLATFORM, plansWith, type Feature, type PlanId } from './plans'
import { effectiveSettings } from './brand'
import { enterRdl, exitRdl, rdlMode, rdlRole, setRdlFavicon } from './rdl'
import { useRdlSync } from './rdlSync'

// menu em grupos: o dia a dia, clientes e vendas, e as ferramentas do estúdio
const NAV_GROUPS = [
  { key: 'dia', label: 'dia a dia' },
  { key: 'vendas', label: 'clientes e vendas' },
  { key: 'estudio', label: 'estúdio' },
] as const
const NAV: { page: string; label: string; icon: string; group: (typeof NAV_GROUPS)[number]['key'] }[] = [
  { page: 'inicio', label: 'início', icon: 'home', group: 'dia' },
  // RDL: as etapas de cada serviço ficam em vistorias (o quadro de demandas continua por trás, para o financeiro)
  ...(rdlMode() ? [] : [{ page: 'projetos', label: 'demandas', icon: 'folder', group: 'dia' as const }]),
  { page: 'agenda', label: 'agenda', icon: 'calendar', group: 'dia' },
  { page: 'financeiro', label: 'financeiro', icon: 'wallet', group: 'dia' },
  // RDL: reservas da vistoria que chegam pelo link (campanha San Levi)
  ...(rdlMode() ? [{ page: 'reservas', label: 'vistorias', icon: 'hardhat', group: 'vendas' as const }, { page: 'arts', label: 'ARTs', icon: 'pen', group: 'vendas' as const }] : []),
  { page: 'orcamentos', label: 'orçamentos', icon: 'file', group: 'vendas' },
  { page: 'clientes', label: 'clientes', icon: 'users', group: 'vendas' },
  ...(rdlMode() ? [] : [{ page: 'avaliacoes', label: 'avaliações', icon: 'heart', group: 'vendas' as const }]),
  ...(rdlMode() ? [] : [{ page: 'paineis', label: 'painel do cliente', icon: 'link', group: 'vendas' as const }]),
  { page: 'documentos', label: 'documentos', icon: 'briefcase', group: 'vendas' },
  // RDL: empresa de engenharia, sem as ferramentas de estúdio de design
  ...(rdlMode() ? [] : [
    { page: 'processos', label: 'etapas de trabalho', icon: 'layers', group: 'estudio' as const },
    { page: 'instagram', label: 'conteúdo', icon: 'instagram', group: 'estudio' as const },
    { page: 'blocos', label: 'gerador de blocos', icon: 'cube', group: 'estudio' as const },
  ]),
]
// telas que dividem um item do menu: abas no topo da tela (menu mais curto)
const SUBPAGES: Record<string, { page: string; label: string }[]> = {
  documentos: [
    { page: 'documentos', label: 'documentos' },
    { page: 'contratos', label: 'contratos' },
  ],
  ...(rdlMode()
    ? {}
    : {
        clientes: [
          { page: 'clientes', label: 'clientes' },
          { page: 'dados-contrato', label: 'dados para contrato' },
        ],
      }),
  paineis: [
    { page: 'paineis', label: 'painel do cliente' },
    ...(rdlMode() ? [] : [{ page: 'briefings', label: 'briefings' }]),
  ],
}
const menuItemOf = (page: string) => Object.keys(SUBPAGES).find((k) => SUBPAGES[k].some((s) => s.page === page)) ?? page
// menu enxuto da conta nova: o essencial do dia a dia
const SIMPLE_NAV = ['inicio', 'orcamentos', 'clientes', 'projetos', 'financeiro', 'agenda']
// o que é de cliente final e fica fora do menu de quem só presta serviço para escritórios
const FREELA_HIDDEN = ['briefings'] // o painel do cliente serve para qualquer cliente (escritório também)
// telas que dependem do plano (src/plans.ts)
// editor do site lais3d.com.br (onde a dona edita os PDFs)
const SITE_EDITOR = 'https://lais3d.com.br/admin'
// atalhos do estúdio laís 3d: só da dona, abrem em outra aba
const LAIS3D_LINKS = [
  { label: 'site', href: 'https://www.lais3d.com.br', icon: 'monitor', title: 'Site lais3d.com.br' },
  { label: 'painel do site', href: SITE_EDITOR, icon: 'edit', title: 'Painel do site: fotos, textos e PDFs' },
  { label: 'lavi prompt', href: 'https://claude.ai/artifact/4ahR9eDM3YgQs43LPBHKwh', icon: 'sparkle', title: 'Gerador de prompts de render' },
  { label: 'renders ia', href: 'https://claude.ai/code/project/chan_013z429HXCqcBgA4SaSnWMm8', icon: 'image', title: 'Projeto Laís · Renders IA no Claude' },
  { label: 'skills do claude', href: 'https://claude.ai/plugins?filter=skills-only', icon: 'cube', title: 'Skills: /render e agentes de render' },
]
const NEEDS: Record<string, Feature> = { 'dados-contrato': 'dadosContrato', contratos: 'contratos', instagram: 'instagram', blocos: 'modeloExclusivo', plataforma: 'painelDona', afiliados: 'painelDona', 'ape-admin': 'painelDona', briefings: 'briefing', documentos: 'propostaPdf', paineis: 'portal' }
// ajustes e dicas: grupo à parte, sempre no fim do menu e em outro tom
const TOOLS = [
  ...(rdlMode() ? [] : [{ page: 'manual', label: 'manual', icon: 'book' }]),
  { page: 'config', label: 'configurações', icon: 'settings' },
]

type Quick = 'projeto' | 'cliente' | 'evento' | 'despesa' | null

// sistema da RDL nesta aba (área restrita da RDL Engenharia, com dados e identidade próprios)
const RDL = rdlMode()
const SO_PLANE = new Set(['plataforma', 'afiliados', 'indique', 'mob', 'assinatura', 'sugestoes', 'avaliar', 'avaliacoes', 'briefings', 'manual', 'instagram', 'blocos', 'horas-sketchup', 'ape-admin'])
if (RDL) setRdlFavicon('RDL Engenharia')

export default function App() {
  const { data, setSettings, lastSaved, replaceAll, sync, userEmail, isSample, showSample, upsert, userId } = useStore()
  // RDL: reservas, clientes, serviços, financeiro, ARTs e agenda ligados entre si (qualquer tela)
  useRdlSync()
  // rascunhos de orçamento sempre depois do último número enviado/aprovado, em ordem de data
  // caixas de texto crescem com o conteúdo: nada fica escondido (o texto do contrato tem rolagem própria)
  useEffect(() => {
    const fit = (t: HTMLTextAreaElement) => {
      if (t.classList.contains('pf-contract-text') || t.dataset.fixed != null || !t.offsetParent) return
      t.style.height = 'auto'
      t.style.height = `${t.scrollHeight + 2}px`
    }
    const onInput = (e: Event) => e.target instanceof HTMLTextAreaElement && fit(e.target)
    let raf = 0
    const all = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => document.querySelectorAll('textarea').forEach((t) => fit(t as HTMLTextAreaElement)))
    }
    const mo = new MutationObserver((list) => list.some((m) => [...m.addedNodes].some((n) => n instanceof HTMLElement && (n.tagName === 'TEXTAREA' || !!n.querySelector?.('textarea')))) && all())
    mo.observe(document.body, { childList: true, subtree: true })
    document.addEventListener('input', onInput)
    window.addEventListener('resize', all)
    all()
    return () => {
      mo.disconnect()
      document.removeEventListener('input', onInput)
      window.removeEventListener('resize', all)
      cancelAnimationFrame(raf)
    }
  }, [])
  useEffect(() => {
    if (sync === 'loading' || isSample) return
    for (const r of draftRenumber(data.quotes)) {
      const q = data.quotes.find((x) => x.id === r.id)
      if (q) upsert('quotes', { ...q, number: r.number })
    }
  }, [data.quotes, sync, isSample, upsert])
  // olho: com dados de exemplo salvos, liga/desliga o aviso; com dados reais, mostra o exemplo só na tela
  const ownDemo = !isSample && (data.demo || hasDemoData(data))
  const exampleOn = isSample || (ownDemo && data.demo)
  const toggleExample = () => (isSample ? showSample(false) : ownDemo ? replaceAll({ ...data, demo: !data.demo }) : showSample(true))
  const { settings } = data
  const access = useAccess()
  // escolheu "assinar agora, sem teste" na página de vendas: abre o pagamento do plano assim que entra
  useEffect(() => {
    if (access.isOwner || !access.sub) return
    try {
      const plan = localStorage.getItem(DIRECT_KEY) as PlanId | null
      if (!plan) return
      localStorage.removeItem(DIRECT_KEY)
      if (PLANS[plan]) go('assinatura', plan)
    } catch {
      /* sem armazenamento: segue normal */
    }
  }, [access.isOwner, access.sub])
  // conta da dona: orçamentos antigos que entraram no mês em que foram lançados vão uma vez para a data do orçamento
  // (cópia de como estava fica guardada neste aparelho em "backup-datas-antigos")
  useEffect(() => {
    if (sync === 'loading' || isSample || !access.isOwner) return
    const list = misdatedOldQuotes(data)
    if (!list.length) return
    try {
      localStorage.setItem('backup-datas-antigos', JSON.stringify({ at: new Date().toISOString(), quotes: list.map((r) => r.q), projects: list.map((r) => r.p) }))
    } catch {
      /* sem espaço: segue mesmo assim */
    }
    for (const r of list) {
      upsert('projects', r.fixedP)
      upsert('quotes', r.fixedQ)
    }
    toast(`${list.length} ${list.length === 1 ? 'orçamento antigo foi para a data certa' : 'orçamentos antigos foram para as datas certas'} no financeiro.`)
  }, [data, sync, isSample, access.isOwner, upsert])
  // conta da dona: tabela nova (faixas de área, peso das plantas, detalhamento por peça/ambiente), uma vez só
  useEffect(() => {
    if (sync === 'loading' || isSample || !access.isOwner || settings.pricingV2) return
    setSettings({ services: upgradeOwnerServices(settings.services), pricingV2: true })
  }, [sync, isSample, access.isOwner, settings.pricingV2, settings.services, setSettings])
  // modo foto (só a dona): valores desfocados e sobrenome dos clientes escondido, para print
  const [photo, setPhoto] = useState(() => photoModeOn())
  const clientNames = data.clients.map((c) => c.name)
  const clientData = data.clients.flatMap((c) => [c.email, c.phone, c.company, c.companyLegal, c.document, c.companyDoc, c.address, c.instagram, c.cep].filter((x): x is string => !!x && x.trim().length >= 5))
  useEffect(() => {
    if (!access.isOwner) return
    setPhotoMode(photo, clientNames, clientData)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photo, access.isOwner, clientNames.join('|'), clientData.join('|')])
  const togglePhoto = () => {
    setPhoto((v) => !v)
    toast(photo ? 'Modo foto desligado.' : 'Modo foto: valores, sobrenomes e dados dos clientes escondidos. Pode tirar o print.')
  }
  // aparelho da dona: vê as novidades ainda em teste (inclusive em "ver como cliente")
  useEffect(() => {
    if (access.isOwner) markBetaDevice()
  }, [access.isOwner])
  // pediu convite do Estúdio na página de vendas: o pedido vai pelo chat assim que a conta existe
  useEffect(() => {
    if (access.isOwner || !access.sub) return
    let plan = ''
    try {
      plan = localStorage.getItem(INVITE_KEY) || ''
      localStorage.removeItem(INVITE_KEY)
    } catch {
      return
    }
    if (!plan || !(plan in PLANS)) return
    const text = `oi! quero conhecer o plano ${PLANS[plan as PlanId].name} ✨`
    void platform.send(access.sub.userId, text, false).then(() => platform.notice({ tipo: 'mensagem', text })).catch(() => undefined)
    try {
      localStorage.setItem(`convite-${plan}`, today())
    } catch {
      /* ok */
    }
  }, [access.isOwner, access.sub])
  // dona: caixa de entrada do chat (aviso de mensagem nova em qualquer tela)
  const inbox = useInbox(access.isOwner && !access.legacy, true)
  const apeNovos = useApeNovos(access.has('painelDona') && !access.legacy)
  const sugUpdates = useSuggestionUpdates(!access.isOwner && !access.legacy)
  // respostas de briefing que chegaram enquanto estava fora
  useBriefingSync(access.has('briefing'))
  // dados para contrato que os clientes mandaram pelo link
  useContractDataSync(access.has('dadosContrato'))
  // mapas urbanos (estudantes): entra uma vez na tabela da dona, com a lista de mapas e o valor por mapa
  useEffect(() => {
    if (access.isOwner && settings.mapsAdded && !settings.mapsFixed && !isSample) {
      setSettings({ mapsFixed: true, services: settings.services.map((x) => (x.id === 'fr-mapas-urbanos' ? { ...x, fixed: true } : x)) })
      return
    }
    if (!access.isOwner || settings.mapsAdded || isSample) return
    const m = CATALOG.freela.groups.flatMap((g) => g.services).find((x) => x.id === 'fr-mapas-urbanos')
    if (!m) return
    const has = settings.services.some((x) => x.id === m.id)
    setSettings({ mapsAdded: true, mapsFixed: true, ...(has ? {} : { services: [...settings.services, { ...m, tiers: [], checklist: [...(m.checklist ?? [])], checklistPrices: { ...(m.checklistPrices ?? {}) }, noteHints: [...(m.noteHints ?? [])], audience: 'ambos' as const }] }) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [access.isOwner, settings.mapsAdded, settings.mapsFixed, isSample])
  // assinaturas e recados que os clientes mandaram pelas páginas públicas
  useClientInbox(!access.legacy)
  useShortLinks(!access.legacy && !rdlMode())
  // página pública de avaliação (nome, contatos e serviço de cada demanda): atualiza sempre que algo muda, até nos links já enviados
  usePublishStudioName(!access.legacy && !rdlMode() && !isSample ? userId : '', data.settings, data.projects)
  const [chatSignal, setChatSignal] = useState(0)
  const openChat = () => setChatSignal((n) => n + 1)
  setEventLabels(settings.eventLabels)
  setCustomColumns(settings.customColumns) // colunas próprias do quadro ficam disponíveis para todas as telas
  const route = useRoute()
  // botão da dona: abre o sistema da RDL nesta aba · dentro da RDL: volta para a planê
  useEffect(() => {
    if (route.page === 'rdl' && !RDL) enterRdl()
    if (route.page === 'sair-rdl' && RDL) exitRdl()
  }, [route.page])
  // topo das páginas de item fixo: mede a barra de busca e marca quando o topo "grudou" (fica mais compacto).
  // Leve para o celular: no máximo uma leitura por quadro, só escreve quando o valor muda,
  // e o "grudou" tem folga (não fica liga-desliga quando a altura do topo muda).
  useEffect(() => {
    let raf = 0
    let last = { bar: -1, head: -1, stuck: false }
    const measure = () => {
      raf = 0
      const bar = document.querySelector<HTMLElement>('.topbar')
      const h = bar?.offsetHeight ?? 70
      if (h !== last.bar) document.documentElement.style.setProperty('--topbar-h', `${h}px`)
      const head = document.querySelector<HTMLElement>('.sticky-head')
      const y = window.scrollY
      // no celular o topo rola junto (não gruda): nada muda de tamanho durante a rolagem
      const stuck = !!head && window.innerWidth > 820 && (last.stuck ? y > 24 : y > 72)
      if (head && stuck !== head.classList.contains('is-stuck')) head.classList.toggle('is-stuck', stuck)
      const hh = head?.offsetHeight ?? 0
      if (hh !== last.head) document.documentElement.style.setProperty('--head-h', `${hh}px`)
      last = { bar: h, head: hh, stuck }
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure)
    }
    measure()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      if (raf) cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [route.page, route.id])
  useEffect(() => {
    try {
      if (settings.brandName?.trim()) localStorage.setItem(BRAND_KEY, settings.brandName.trim())
    } catch {
      /* ok */
    }
  }, [settings.brandName])
  const [quick, setQuick] = useState<Quick>(null)
  const [menuOpen, setMenuOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const addRef = useDismiss(addOpen, () => setAddOpen(false))
  const [organizing, setOrganizing] = useState(false)
  const [installGuide, setInstallGuide] = useState(false)
  const [dragNav, setDragNav] = useState<string | null>(null)
  // menu enxuto: quem é freelancer não vê o que é de cliente final (dá para mostrar de novo em "organizar menu")
  const navHidden = useMemo(() => settings.navHidden ?? (settings.workProfile === 'freelancer' && !access.isOwner ? FREELA_HIDDEN : []), [settings.navHidden, settings.workProfile, access.isOwner])
  // menu enxuto: some sozinho quando a pessoa já usa de verdade (3 orçamentos) ou pede "todas as funções"
  const simple = !!settings.simpleMenu && !access.isOwner && data.quotes.length < 3 && !organizing
  const toggleNav = (page: string) => setSettings({ navHidden: navHidden.includes(page) ? navHidden.filter((x) => x !== page) : [...navHidden, page] })
  // ordem do menu escolhida pela usuária (itens novos entram no fim)
  const nav = useMemo(() => {
    const order = settings.navOrder
    const g = (k: string) => NAV_GROUPS.findIndex((x) => x.key === k)
    // a ordem escolhida vale dentro de cada grupo; itens novos entram no fim do grupo
    // o que o plano não tem continua no menu (com cadeado): abre como vitrine, para dar vontade
    return NAV.filter((n) => (!NEEDS[n.page] || !OWNER_ONLY.includes(NEEDS[n.page]) || access.has(NEEDS[n.page])) && !(n.page === 'contratos' && settings.contracts?.off) && !(n.page === 'instagram' && (settings.instagramOff || RDL)) && (organizing || !navHidden.includes(n.page)) && (!simple || SIMPLE_NAV.includes(n.page))).sort((a, b) => {
      const ia = order.indexOf(a.page)
      const ib = order.indexOf(b.page)
      return g(a.group) - g(b.group) || (ia < 0 ? 99 + NAV.indexOf(a) : ia) - (ib < 0 ? 99 + NAV.indexOf(b) : ib)
    })
  }, [settings.navOrder, settings.contracts?.off, settings.instagramOff, access, organizing, navHidden, simple])
  // menu: o grupo plataforma fica recolhido (a escolha fica guardada no aparelho)
  const [platOpenSaved, setPlatOpenState] = useState(() => {
    try {
      return localStorage.getItem('menu-plataforma') === 'aberto'
    } catch {
      return false
    }
  })
  const setPlatOpenSaved = (v: boolean) => {
    setPlatOpenState(v)
    try {
      localStorage.setItem('menu-plataforma', v ? 'aberto' : 'fechado')
    } catch {
      /* sem espaço */
    }
  }
  // grupo laís 3d (atalhos da dona): recolhido como o da plataforma
  const [l3Open, setL3OpenState] = useState(() => {
    try {
      return localStorage.getItem('menu-lais3d') === 'aberto'
    } catch {
      return false
    }
  })
  // abre um grupo e fecha o outro (plataforma × laís 3d), para o menu caber sem cortar
  const setL3Open = (v: boolean) => {
    setL3OpenState(v)
    if (v) setPlatOpenSaved(false)
    try {
      localStorage.setItem('menu-lais3d', v ? 'aberto' : 'fechado')
    } catch {
      /* sem espaço */
    }
  }
  // grupos à parte, no fim do menu: plataforma (só a dona), sua conta (clientes) e ajustes e dicas
  const groups = useMemo(
    () =>
      [
        { key: 'plataforma', label: 'plataforma', items: access.has('painelDona') && !access.legacy ? [{ page: 'plataforma', label: 'painel', icon: 'crown' }, { page: 'afiliados', label: 'afiliados', icon: 'link' }, { page: 'ape-admin', label: 'lojas da planê', icon: 'home' }, { page: 'vendas', label: 'página de vendas', icon: 'eye' }, { page: 'rdl', label: 'RDL Engenharia', icon: 'hardhat' }] : [] },
        // dentro da RDL, só a dona tem o caminho de volta para a planê
        { key: 'rdl', label: 'RDL', items: RDL && rdlRole() === 'dona' ? [{ page: 'sair-rdl', label: 'voltar para a planê', icon: 'chevronL' }] : [] },
        { key: 'conta', label: 'sua conta', items: !access.isOwner && !RDL ? [{ page: 'assinatura', label: 'minha assinatura', icon: 'star' }, ...(settings.simpleMenu && data.quotes.length < 3 ? [] : [{ page: 'sugestoes', label: 'sugestões', icon: 'flag' }, { page: 'avaliar', label: 'deixar depoimento', icon: 'heart' }])] : [] },
        { key: 'ajustes', label: 'ajustes e dicas', items: TOOLS },
      ].filter((g) => g.items.length),
    [access, settings.simpleMenu, data.quotes.length],
  )
  // portfólio / site (do perfil): abre em outra aba
  const siteUrl = (() => {
    const w = (settings.website || (access.isOwner ? 'www.lais3d.com.br' : '')).trim()
    return w ? (/^https?:\/\//.test(w) ? w : `https://${w}`) : ''
  })()
  // dona: abrir o sistema como um cliente novo (na prévia, troca o "ver como")
  const openClientView = () => {
    setMenuOpen(false)
    if (CLOUD) setViewAsClient(true)
    else {
      // prévia: conta de cliente fictícia (nunca com o perfil da dona)
      if (!hasLocalAccount(PREVIEW_CLIENT)) {
        try {
          localStorage.setItem(SIGNUP_KEY, JSON.stringify({ name: 'Ana', studio: 'estúdio exemplo', demo: true }))
        } catch {
          /* ok */
        }
        seedPreviewAccount(PREVIEW_CLIENT)
      }
      setPreviewRole('cliente')
    }
    go('inicio')
  }
  const asClient = CLOUD && viewingAsClient()
  // termômetro de uso: manda só as contagens (nada do conteúdo) quando mudam, alguns segundos depois
  const lastUsage = useRef('')
  const usageSig = JSON.stringify(usageCounts(data))
  useEffect(() => {
    if (!CLOUD || access.isOwner || access.legacy || isSample || asClient || sync === 'loading' || usageSig === lastUsage.current) return
    const t = window.setTimeout(() => {
      lastUsage.current = usageSig
      void platform.reportUsage(JSON.parse(usageSig)).catch(() => undefined)
    }, 4000)
    return () => window.clearTimeout(t)
  }, [usageSig, access.isOwner, access.legacy, isSample, asClient, sync])
  // olhinho da dona: o painel da plataforma também mostra o exemplo (assinantes, conversas, depoimentos…)
  // liga antes de as telas buscarem os dados (senão o painel carregaria o real, vazio)
  const platformSample = CLOUD && isSample && access.isOwner
  setPlatformSample(platformSample, true)
  useEffect(() => {
    notifyPlatformMode()
  }, [platformSample])
  const backToOwner = () => {
    setMenuOpen(false)
    setViewAsClient(false)
    go('plataforma')
  }
  // passo a passo do primeiro acesso: aparece para quem assina até concluir/pular ("ver depois" = volta no dia seguinte)
  const [tourOpen, setTourOpen] = useState(false)
  const [welcomeOpen, setWelcomeOpen] = useState(false)
  useEffect(() => {
    if (sync !== 'loading' && !access.isOwner && !access.legacy && !settings.tour) {
      // conta nova: só o cartão de boas-vindas (curto). O passo a passo fica no "?" do topo, para quem quiser.
      if (!settings.welcomed) setWelcomeOpen(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sync === 'loading', access.isOwner])
  // primeiro passo obrigatório: o que faz e quanto cobra (conta nova com a tabela de exemplo, ou quem pediu para refazer)
  const untouchedServices = JSON.stringify(settings.services) === JSON.stringify(CLIENT_SERVICES) || JSON.stringify(settings.services) === JSON.stringify(servicesFor(settings.workProfile))
  // só conta nova de verdade (sem nada feito além do exemplo); quem já usa o sistema nunca é obrigado nem perde nada
  const freshAccount = (!data.quotes.length && !data.projects.length) || (hasDemoData(data) && data.quotes.length <= demoData(settings).quotes.length && data.projects.length <= demoData(settings).projects.length)
  const needsSetup = sync !== 'loading' && !access.isOwner && !access.legacy && (settings.servicesSetup === false || (settings.servicesSetup === undefined && untouchedServices && freshAccount))
  // "fazer depois": some até a próxima vez que abrir o sistema; no "ver como cliente" não abre sozinho
  const [setupLater, setSetupLater] = useState(false)
  const setupNow = needsSetup && !welcomeOpen && !tourOpen && !setupLater && (!asClient || settings.servicesSetup === false)
  // novidades: abre sozinha para quem assina quando há algo novo (depois do passo a passo); o sininho do topo reabre
  const news = useNews(!access.legacy)
  const [newsOpen, setNewsOpen] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const autoNews = useRef(false)
  useEffect(() => {
    // aparece na tela para todos (a dona também), uma vez por atualização; depois fica no histórico do sininho
    if (autoNews.current || tourOpen || welcomeOpen || sync === 'loading' || !news.fresh.length) return
    autoNews.current = true
    setNewsOpen(true)
    news.markShown()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tourOpen, welcomeOpen, access.isOwner, sync, news.fresh.length])
  // e-mail de boas-vindas: o site pede uma vez; a função no Supabase garante que só vai uma vez
  useEffect(() => {
    if (!CLOUD || access.isOwner || access.legacy || sync === 'loading') return
    try {
      if (localStorage.getItem('boas-vindas-email')) return
    } catch {
      return
    }
    platform
      .notice({ tipo: 'boas-vindas' })
      .then((r) => {
        if (r?.ok !== undefined) localStorage.setItem('boas-vindas-email', '1')
      })
      .catch(() => undefined) // função ainda não publicada: tenta na próxima vez
  }, [access.isOwner, access.legacy, sync])
  const closeNews = () => {
    setNewsOpen(false)
    news.markSeen()
  }
  const closeTour = (how: 'feito' | 'depois') => {
    setTourOpen(false)
    setSettings({ tour: how === 'feito' ? 'feito' : today() })
    if (how === 'feito') go('inicio')
  }
  const moveNav = (page: string, to: number) => {
    const pages = nav.map((n) => n.page).filter((p) => p !== page)
    pages.splice(Math.max(0, Math.min(to, pages.length)), 0, page)
    setSettings({ navOrder: pages })
  }

  const [dark, setDark] = useDeviceDark()
  // The Seasons é só da dona: nas contas de clientes vira a fonte padrão deles
  useEffect(() => {
    applyTheme(effectiveSettings(settings, access.has), dark)
    document.documentElement.dataset.menu = settings.menuLook ?? 'flutuante'
  }, [settings, dark, access, route.page === 'vendas'])
  useEffect(() => {
    setMenuOpen(false)
  }, [route.page, route.id])

  const alerts = useMemo(
    () => ({
      projetos: data.projects.filter(isLate).length,
      financeiro: allPayments(data).filter((x) => paymentDue(x.pay, x.project)).length,
      plataforma: inbox.unread + inbox.newSuggestions,
      sugestoes: sugUpdates.unseen.length,
      'ape-admin': apeNovos,
      avaliacoes: pendingRatings(data.projects, data.avaliacoes ?? []).length,
    }),
    [data, inbox.unread, inbox.newSuggestions, sugUpdates.unseen.length, apeNovos],
  )
  // plataforma aberta: a pessoa abriu, ou a tela atual é dela
  const platPages = groups.find((g) => g.key === 'plataforma')?.items.map((n) => n.page) ?? []
  const platOpen = platOpenSaved || platPages.includes(route.page)
  const platAlerts = (alerts.plataforma || 0) + (alerts['ape-admin'] || 0)
  // conta de cliente pausada, teste encerrado ou cancelada: dados guardados, só assinatura/chat/backup
  const locked = !access.isOwner && !!access.sub && (access.sub.blocked || trialOver(access.sub) || access.sub.status === 'cancelada')

  const page = (() => {
    if (locked && (route.page !== 'assinatura' || access.sub?.blocked)) return <BlockedScreen onChat={openChat} />
    // RDL: nada das páginas da planê abre aqui, nem digitando o endereço
    if (RDL && SO_PLANE.has(route.page)) return <Dashboard onQuick={setQuick} />
    const need = NEEDS[route.page]
    if (need === 'painelDona' && !access.has(need)) return <Upgrade onChat={openChat} />
    // ferramenta só da dona (instagram): quem assina cai no início
    if (need && OWNER_ONLY.includes(need) && !access.has(need)) return <Dashboard onQuick={setQuick} />
    const inner = withTabs(pageFor())
    if (need && !access.has(need)) return <LockedView feature={need}>{inner}</LockedView>
    return need && !OWNER_ONLY.includes(need) ? <TrialFeatureNote feature={need}>{inner}</TrialFeatureNote> : inner
  })()

  // abas das telas agrupadas (documentos | contratos, painel do cliente | briefings), só na lista
  function withTabs(el: ReactNode) {
    const group = SUBPAGES[menuItemOf(route.page)]
    if (!group || route.id) return el
    const tabs = group.filter((t) => !(t.page === 'contratos' && settings.contracts?.off) && !(NEEDS[t.page] && OWNER_ONLY.includes(NEEDS[t.page]) && !access.has(NEEDS[t.page])))
    if (tabs.length < 2) return el
    return (
      <>
        <div className="tabs page-tabs">
          <Segmented<string> value={route.page} onChange={(v) => go(v)} options={tabs.map((t) => ({ value: t.page, label: <KeepRS text={t.label} /> }))} />
        </div>
        {el}
      </>
    )
  }

  function pageFor() {
    switch (route.page) {
      case 'contratos':
        return <Contracts id={route.id} />
      case 'arts':
        return <Arts />
      case 'reservas':
        return RDL ? <Reservas id={route.id} /> : null
      case 'dados-contrato':
        return <ContractDataPage id={route.id} />
      case 'plataforma':
        return <Admin />
      case 'ape-admin':
        return <ApeAdmin />
      case 'afiliados':
        return <AffiliatesPage />
      case 'indique':
        return <Indique />
      case 'mob':
        return <Mob />
      case 'horas-sketchup':
        return <HorasSketchup />
      case 'assinatura':
        return route.id ? <Checkout key={route.id} planId={route.id} /> : <SubscriptionPage onChat={openChat} />
      case 'briefings':
        return <Briefings id={route.id} />
      case 'paineis':
        return <Panels id={route.id} />
      case 'processos':
        return <Processes />
      case 'documentos':
        return <Documents id={route.id} />
      case 'sugestoes':
        return <Suggestions unseen={sugUpdates.unseen} onSeen={sugUpdates.markSeen} />
      case 'avaliacoes':
        return <Avaliacoes />
      case 'avaliar':
        return <Feedback />
      case 'clientes':
        return route.id ? <ClientDetail key={route.id} id={route.id} /> : <Clients />
      case 'projetos':
        return route.id ? <ProjectDetail key={route.id} id={route.id} /> : <Projects />
      case 'financeiro':
        return <Finance />
      case 'retrospectiva':
        return <Retro />
      case 'agenda':
        return <Agenda />
      case 'orcamentos':
        return route.id ? <QuoteEditor key={route.id} id={route.id} /> : <Quotes />
      case 'config':
        return <SettingsPage />
      case 'instagram':
        return <Instagram />
      case 'blocos':
        return <GeradorBlocos />
      case 'manual':
        return <Manual />
      case 'perfil':
        return <Profile />
      default:
        return <Dashboard onQuick={setQuick} />
    }
  }

  // painel da planê.apê: tela inteira, com o menu próprio (sem o menu da planê ao lado)
  if (route.page === 'ape-admin' && access.has('painelDona') && !access.legacy)
    return (
      <Suspense fallback={<div className="loading-screen" />}>
        <ApeAdmin dark={dark} setDark={setDark} />
      </Suspense>
    )

  // a dona vê a página de vendas como um visitante, com uma barra para editar ou voltar
  if (route.page === 'vendas' && access.isOwner)
    return (
      <>
        <Suspense fallback={<div className="loading-screen" />}>
          <Landing />
        </Suspense>
        <div className="owner-sales-bar" role="region" aria-label="Você está vendo a página de vendas">
          <span>
            <Icon name="eye" size={15} /> você está vendo a <b>página de vendas</b>, como os visitantes
          </span>
          <button
            className="btn small ghost"
            onClick={() => {
              try {
                sessionStorage.setItem('tela:painel-aba', JSON.stringify('site'))
              } catch {
                /* ok */
              }
              go('plataforma')
            }}
          >
            <Icon name="edit" size={14} /> editar textos e foto
          </button>
          <button className="btn small primary" onClick={() => go('inicio')}>
            voltar ao sistema
          </button>
        </div>
      </>
    )

  return (
    <div className={`app ${menuOpen ? 'menu-open' : ''}`}>
      <aside className="sidebar">
        {/* a marca da plataforma fica sempre presente, discreta, acima do estúdio de quem usa */}
        {RDL ? (
          <a className="platform-mark rdl-plane" href={href('inicio')} aria-label={PLATFORM.name}>
            <BrandMark place="menu" size={30} spec={{ variant: 'quadrado', bg: '#012C60', line: '#FF8216' }} />
            {PLATFORM.name}
          </a>
        ) : (
          <a className="platform-mark" href={href('inicio')} aria-label={PLATFORM.name}>
            <BrandMark place="menu" size={34} />
            {PLATFORM.name}
          </a>
        )}
        {RDL ? (
          <a className="brand rdl-brand2" href={href('perfil')} title="RDL Engenharia e Representações">
            <span className="brand-photo rdl-photo">
              <img src={`${import.meta.env.BASE_URL}rdl/simbolo.png`} alt="" />
            </span>
            <span className="brand-text">
              <span className="brand-kicker">minha gestão</span>
              <span className="brand-name">
                RDL Engenharia<i>.</i>
              </span>
            </span>
          </a>
        ) : (
        <a className={`brand ${(settings.brandName || '').replace(/\.$/, '').length > 9 ? 'is-long' : ''}`} href={href('perfil')} title={`Perfil do estúdio e conta${userEmail ? ` (${userEmail})` : ''}`}>
          <span className={`brand-photo ${settings.logo ? '' : 'is-empty'}`}>
            <AvatarGlyph s={settings} size={24} />
            {profileImportant(settings).length > 0 && <em className="brand-dot" title={`Falta no perfil: ${profileImportant(settings).join(', ')}`} />}
          </span>
          <span className="brand-text">
            <span className="brand-kicker">minha gestão</span>
            <span className="brand-name">
              {(settings.brandName && settings.brandName !== 'meu estúdio' ? settings.brandName : settings.ownerName || settings.brandName || 'meu perfil').replace(/\.$/, '')}
              <i>.</i>
            </span>
          </span>
        </a>
        )}
        {asClient && (
          <button type="button" className="btn small primary view-as-back" onClick={backToOwner}>
            <Icon name="chevronL" size={14} /> voltar para a minha conta
          </button>
        )}
        <nav className={organizing ? 'organizing' : ''}>
          {nav.map((n, i) => {
            const count = alerts[n.page as keyof typeof alerts]
            const label = i === 0 || nav[i - 1].group !== n.group ? (n.group === 'estudio' && settings.workProfile === 'freelancer' ? 'ferramentas' : NAV_GROUPS.find((x) => x.key === n.group)?.label) : ''
            const off = navHidden.includes(n.page)
            return (
              <Fragment key={n.page}>
              {label && <span className="nav-group-label nav-main-label">{label}</span>}
              <a
                href={href(n.page)}
                className={`${menuItemOf(route.page) === n.page ? 'active' : ''} ${dragNav === n.page ? 'dragging' : ''} ${organizing && off ? 'is-off' : ''}`}
                // só dá para arrastar com "organizar menu" ligado (evita mudar sem querer)
                draggable={organizing}
                onDragStart={() => organizing && setDragNav(n.page)}
                onDragOver={(e) => {
                  if (!organizing) return
                  e.preventDefault()
                  if (dragNav && dragNav !== n.page) moveNav(dragNav, i)
                }}
                onDragEnd={() => setDragNav(null)}
                onClick={(e) => organizing && e.preventDefault()}
              >
                <Icon name={n.icon} />
                <span>{n.page === 'instagram' && access.has('modeloExclusivo') ? 'fábrica de conteúdo' : n.label}</span>
                {NEEDS[n.page] && !organizing ? (
                  !access.has(NEEDS[n.page]) ? (
                    <Icon name="lock" size={13} className="nav-lock" />
                  ) : access.sub?.status === 'trial' && !access.isOwner && plansWith(NEEDS[n.page]).length < PLAN_LIST.length ? (
                    <em className="nav-plan" title={`No teste está liberado. Depois do teste, só no plano ${lockPlan(NEEDS[n.page])}${plansWith(NEEDS[n.page]).length > 1 ? ' ou acima' : ''}.`}>{lockPlan(NEEDS[n.page])}</em>
                  ) : null
                ) : null}
                {count && !organizing ? <em className="nav-alert" title={n.page === 'avaliacoes' ? 'Avaliações novas para decidir' : 'Itens atrasados'}>{count}</em> : null}
                {organizing && (
                  <span className="nav-arrows">
                    <button type="button" className="icon-btn subtle" onClick={() => toggleNav(n.page)} aria-label={off ? 'Mostrar no menu' : 'Esconder do menu'} title={off ? 'mostrar no menu' : 'esconder do menu'}>
                      <Icon name={off ? 'eye-off' : 'eye'} size={14} />
                    </button>
                    <button type="button" className="icon-btn subtle" disabled={i === 0} onClick={() => moveNav(n.page, i - 1)} aria-label="Subir">
                      <Icon name="chevronL" size={14} className="rot-up" />
                    </button>
                    <button type="button" className="icon-btn subtle" disabled={i === nav.length - 1} onClick={() => moveNav(n.page, i + 1)} aria-label="Descer">
                      <Icon name="chevronL" size={14} className="rot-down" />
                    </button>
                  </span>
                )}
              </a>
              </Fragment>
            )
          })}
          {simple && (
            <button type="button" className="nav-more" onClick={() => setSettings({ simpleMenu: false })}>
              <Icon name="plus" />
              <span>todas as funções</span>
            </button>
          )}
          {!access.isOwner && !RDL && !organizing && !simple && (
            <a href={href('indique')} className={`nav-promo ${route.page === 'indique' ? 'active' : ''}`}>
              <span className="nav-promo-icon">
                <Icon name="gift" size={18} />
              </span>
              <span className="grow">
                <b>indique e ganhe</b>
                <small>1 mês grátis por amigo</small>
              </span>
            </a>
          )}
          {RDL && (
            <div className="nav-group is-rdl-site">
              <span className="nav-group-label">site dos moradores</span>
              <a className="is-tool" href={`${import.meta.env.BASE_URL}#/vistoria`} target="_blank" rel="noreferrer" title="Abrir a página de reserva, como o morador vê">
                <Icon name="eye" />
                <span>página de vendas</span>
              </a>
              <a className="is-tool" href={`${import.meta.env.BASE_URL}#/vistoria/teste`} target="_blank" rel="noreferrer" title="Testar a reserva e o painel como um morador (nada é salvo nem enviado)">
                <Icon name="user" />
                <span>testar como morador</span>
              </a>
            </div>
          )}
          {groups.map((g) => (
            <Fragment key={g.key}>
            <div className={`nav-group is-${g.key}${g.key === 'plataforma' && !platOpen ? ' is-closed' : ''}`}>
              {g.key === 'plataforma' ? (
                // plataforma: recolhida (abre com um toque); aberta sozinha quando a tela atual é dela
                <button type="button" className="nav-group-label nav-group-toggle" onClick={() => { if (!platOpen) setL3Open(false); setPlatOpenSaved(!platOpen) }} aria-expanded={platOpen}>
                  {g.label}
                  {!platOpen && platAlerts > 0 && <em className="nav-alert">{platAlerts}</em>}
                  <Icon name="chevronR" size={12} className={platOpen ? 'rot-90' : ''} />
                </button>
              ) : (
                <span className="nav-group-label">{g.label}</span>
              )}
              {(g.key !== 'plataforma' || platOpen) && g.items.map((n) => {
                const count = alerts[n.page as keyof typeof alerts]
                return (
                  <a key={n.page} href={href(n.page)} className={`is-tool ${route.page === n.page ? 'active' : ''}`} title={n.label} aria-label={n.label} onClick={(e) => organizing && e.preventDefault()}>
                    <Icon name={n.icon} />
                    <span>{n.label}</span>
                    {count && !organizing ? <em className="nav-alert" title={n.page === 'ape-admin' ? 'Orçamentos novos dos moradores' : 'Mensagens novas no chat'}>{count}</em> : null}
                  </a>
                )
              })}
              {g.key === 'plataforma' && platOpen && (
                <button type="button" className="is-tool nav-tour" onClick={() => openClientView()} title="Abrir o sistema como um cliente novo em teste grátis (nada é salvo)">
                  <Icon name="user" />
                  <span>ver como cliente</span>
                </button>
              )}
              {g.key === 'ajustes' && (
                <button type="button" className="is-tool nav-tour" onClick={() => setInstallGuide(true)} title="Pôr a planê na tela de início do celular" aria-label="App no celular">
                  <Icon name="smartphone" />
                  <span>app no celular</span>
                </button>
              )}
              {/* atalho para o portfólio: só da dona */}
              {g.key === 'ajustes' && siteUrl && access.isOwner && (
                <a className="is-tool" href={siteUrl} target="_blank" rel="noreferrer" title="Meu portfólio (abre em outra aba)" aria-label="Meu portfólio">
                  <Icon name="link" />
                  <span>meu portfólio ↗</span>
                </a>
              )}
              {g.key === 'ajustes' && (
                <button type="button" className={`is-tool nav-tour nav-organize ${organizing ? 'active' : ''}`} onClick={() => setOrganizing((v) => !v)} title={organizing ? 'Pronto' : 'Organizar menu'} aria-label={organizing ? 'Pronto' : 'Organizar menu'}>
                  <Icon name={organizing ? 'check' : 'list'} />
                  <span>{organizing ? 'pronto' : 'organizar menu'}</span>
                </button>
              )}
            </div>
            {/* atalhos do estúdio laís 3d: só da dona, logo abaixo da plataforma */}
            {g.key === 'plataforma' && access.isOwner && !RDL && (
              <div className={`nav-group is-plataforma is-lais3d${!l3Open ? ' is-closed' : ''}`}>
                <button type="button" className="nav-group-label nav-group-toggle" onClick={() => setL3Open(!l3Open)} aria-expanded={l3Open}>
                  laís 3d
                  <Icon name="chevronR" size={12} className={l3Open ? 'rot-90' : ''} />
                </button>
                {l3Open && LAIS3D_LINKS.map((l) => (
                  <a key={l.label} className="is-tool" href={l.href} target="_blank" rel="noreferrer" title={`${l.title} (abre em outra aba)`} aria-label={l.label}>
                    <Icon name={l.icon} />
                    <span>{l.label}</span>
                  </a>
                ))}
              </div>
            )}
            </Fragment>
          ))}
        </nav>
        <a href={href('perfil')} className={`profile-chip ${route.page === 'perfil' ? 'active' : ''}`} title="Perfil do estúdio e conta">
          <span className="profile-chip-avatar">
            <AvatarGlyph s={settings} size={18} />
          </span>
          <span className="grow">
            <b>{settings.ownerName || settings.brandName || 'meu perfil'}</b>
            <small>{userEmail || 'perfil do estúdio'}</small>
          </span>
          {profileImportant(settings).length > 0 && <em className="profile-chip-dot" title={`Falta no perfil: ${profileImportant(settings).join(', ')}`} />}
        </a>
        <div className="sidebar-foot">
          <button className="icon-btn" onClick={() => setDark(!dark)} title="Tema claro/escuro (só neste aparelho)">
            <Icon name={dark ? 'sun' : 'moon'} />
          </button>
          <button
            className={`icon-btn sample-toggle ${exampleOn ? 'is-on' : ''}`}
            onClick={toggleExample}
            title={exampleOn ? 'Ocultar exemplo' : 'Ver exemplo preenchido'}
            aria-label={exampleOn ? 'Ocultar exemplo' : 'Ver exemplo preenchido'}
          >
            <Icon name={exampleOn ? 'eye' : 'eye-off'} size={16} />
            <span>exemplo</span>
          </button>
          {access.isOwner && (
            <button className={`icon-btn photo-btn only-phone ${photo ? 'is-on' : ''}`} onClick={togglePhoto} aria-pressed={photo} aria-label="Modo foto" title="Modo foto: esconde valores e dados dos clientes para tirar print">
              <Icon name="camera" />
            </button>
          )}
          <SyncBadge sync={sync} lastSaved={lastSaved} />
          {CLOUD && (
            <button
              className="icon-btn nav-logout"
              title={`Sair da conta${userEmail ? ` (${userEmail})` : ''}`}
              aria-label="Sair da conta"
              onClick={async () => (await ask('Sair da conta neste aparelho? Seus dados continuam salvos na nuvem.', { confirmLabel: 'Sair' })) && signOut()}
            >
              <Icon name="logout" />
            </button>
          )}
        </div>
      </aside>
      <div className="scrim" onClick={() => setMenuOpen(false)} />

      <div className="main">
        <header className="topbar">
          <button className="icon-btn only-mobile" onClick={() => setMenuOpen(true)} aria-label="Menu">
            <Icon name="menu" />
          </button>
          {(route.page !== 'inicio' || route.id) && (
            <button className="back-btn" onClick={() => void back()} aria-label="Voltar" title="Voltar para a tela anterior">
              <Icon name="chevronL" size={18} />
              <span className="hide-mobile">voltar</span>
            </button>
          )}
          <GlobalSearch />
          {access.isOwner && (
            <button className={`icon-btn photo-btn hide-phone ${photo ? 'is-on' : ''}`} onClick={togglePhoto} aria-pressed={photo} aria-label="Modo foto" title={photo ? 'Modo foto ligado: toque para voltar ao normal' : 'Modo foto: esconde valores, sobrenomes e dados dos clientes para tirar print'}>
              <Icon name="camera" />
            </button>
          )}
          {access.isOwner && (
            <a className="icon-btn site-editor-btn" href={SITE_EDITOR} target="_blank" rel="noreferrer" aria-label="Editor do site (PDFs)" title="Editor do site lais3d.com.br, onde edita os PDFs (abre em outra aba)">
              <Icon name="edit" />
            </a>
          )}
          {!access.legacy && <NoticesButton />}
          {!access.legacy && <NewsButton count={news.unseen.length} onOpen={() => (news.unseen.length ? setNewsOpen(true) : setHistoryOpen(true))} />}
          <ScreenHelp onTour={!access.isOwner ? () => (go('inicio'), setTourOpen(true)) : undefined} />
          {/* um botão de criar por tela: nas listas que já têm o "+" próprio, o "novo" do topo não aparece */}
          {!(!route.id && ['inicio', 'projetos', 'clientes', 'agenda', 'financeiro', 'orcamentos', 'contratos'].includes(route.page)) && (
          <div className="add-menu" ref={addRef}>
            <button className="btn primary" aria-label="Novo" aria-expanded={addOpen} onClick={() => setAddOpen((v) => !v)}>
              <Icon name="plus" size={16} /> <span className="hide-mobile">Novo</span>
            </button>
            {addOpen && (
              <>
                <div className="click-away" onClick={() => setAddOpen(false)} />
                <div className="dropdown">
                  {(
                    [
                      ['projeto', 'Demanda / projeto', 'folder'],
                      ['cliente', 'Cliente', 'users'],
                      ['evento', 'Compromisso', 'calendar'],
                      ['despesa', 'Despesa', 'wallet'],
                    ] as const
                  ).map(([k, label, icon]) => (
                    <button
                      key={k}
                      onClick={() => {
                        setQuick(k)
                        setAddOpen(false)
                      }}
                    >
                      <Icon name={icon} size={16} /> {label}
                    </button>
                  ))}
                  <button
                    onClick={() => {
                      setAddOpen(false)
                      go('orcamentos', 'novo')
                    }}
                  >
                    <Icon name="file" size={16} /> Orçamento
                  </button>
                </div>
              </>
            )}
          </div>
          )}
        </header>
        <ClientPanelSync />
        <ProposalSync />
        <UpdateBanner />
        {tourOpen && <Tour has={(f) => access.has(f)} onClose={closeTour} />}
        {newsOpen && !tourOpen && !welcomeOpen && !setupNow && <NewsModal unseen={news.unseen} onClose={closeNews} onLater={news.unseen.length ? () => setNewsOpen(false) : undefined} onHistory={() => (closeNews(), setHistoryOpen(true))} />}
        {historyOpen && <NewsHistory onClose={() => setHistoryOpen(false)} />}
        {setupNow && (
          <ServicesSetup
            initialProfile={settings.workProfile}
            onLater={() => {
              setSetupLater(true)
              if (settings.servicesSetup === false) setSettings({ servicesSetup: undefined })
            }}
            onDone={(services, workProfile) => {
              // refazendo: o que já estava na tabela fica, e os novos entram no fim
              // conta nova com a tabela de exemplo: troca; em qualquer outro caso só acrescenta (nada do que já existe é apagado)
              const keep = untouchedServices && freshAccount ? [] : settings.services.filter((x) => !services.some((y) => y.id === x.id || y.name.trim().toLowerCase() === x.name.trim().toLowerCase()))
              setSettings({ services: [...keep, ...services], workProfile, servicesSetup: true })
              toast('Pronto! Sua tabela de preços está montada.')
            }}
          />
        )}
        {welcomeOpen && (
          <WelcomeCard
            name={access.sub?.name || settings.ownerName || ''}
            onTour={() => {
              setWelcomeOpen(false)
              setSettings({ welcomed: true, tour: 'feito' })
              go('orcamentos', 'novo')
            }}
            onSkip={() => {
              setWelcomeOpen(false)
              setSettings({ welcomed: true })
              closeTour('feito')
            }}
          />
        )}
        <main className="content">
        {(asClient || (ARTIFACT && !access.isOwner && !access.legacy)) && !naMoldura() && (
          <div className="plan-peek" role="region" aria-label="Você está vendo como cliente">
            <span className="plan-peek-label">
              <Icon name="eye" size={15} /> {asClient ? 'vendo como cliente' : 'prévia'} · plano:
            </span>
            <div className="plan-peek-opts" role="radiogroup" aria-label="Ver o sistema no plano">
              {(
                [
                  ['trial', 'teste grátis'],
                  ['essencial', PLANS.essencial.name],
                  ['completo', PLANS.completo.name],
                  ['estudio', PLANS.estudio.name],
                ] as [ViewPlan, string][]
              ).map(([v, label]) => {
                const cur = access.sub ? (access.sub.status === 'trial' ? 'trial' : access.sub.plan) : 'trial'
                return (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={cur === v}
                    className={cur === v ? 'is-on' : ''}
                    onClick={async () => {
                      if (asClient) setViewPlan(v)
                      else {
                        setPreviewPlan(v)
                        await access.refresh()
                      }
                      toast(v === 'trial' ? 'Vendo como quem está no teste grátis (tudo do Estúdio).' : `Vendo como assinante do ${PLANS[v].name}.`)
                    }}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
            {asClient && <VerNoCelular />}
            {asClient && (
              <button className="btn small primary" onClick={backToOwner}>
                voltar para a minha conta
              </button>
            )}
          </div>
        )}
          {isSample && (
            <div className="slim-banner" title="Só para ver: nada feito aqui é salvo">
              <Icon name="eye" size={14} />
              <span className="grow">exemplo · nada é salvo</span>
              <button className="btn small" onClick={() => showSample(false)}>
                meus dados
              </button>
            </div>
          )}
          <TrialBanner page={route.page} />
          {data.demo && (
            <div className="slim-banner" title="Clientes e valores fictícios para explorar">
              <Icon name="eye" size={14} />
              <span className="grow">dados de exemplo</span>
              <button
                className="btn small"
                onClick={async () =>
                  (await ask('Apagar os dados de exemplo e começar do zero? Suas configurações ficam.', { confirmLabel: 'Começar do zero', danger: true })) &&
                  replaceAll({ ...emptyData(), settings: data.settings })
                }
              >
                começar do zero
              </button>
              <button className="icon-btn subtle" aria-label="Ocultar aviso" title="ocultar" onClick={() => replaceAll({ ...data, demo: false })}>
                <Icon name="x" size={14} />
              </button>
            </div>
          )}
          <Fragment key={isSample ? 'exemplo' : 'real'}>
            {/* telas mais pesadas chegam só quando abertas */}
            <ErrorBoundary resetKey={`${route.page}/${route.id ?? ''}`}><Suspense fallback={<div className="page-loading" aria-busy="true" />}>{page}</Suspense></ErrorBoundary>
          </Fragment>
        </main>
        <StatusDialogHost />
        {access.has('assistenteIA') ? (
          <AIChat quoteId={route.page === 'orcamentos' && route.id && route.id !== 'novo' ? route.id : undefined} />
        ) : access.has('chatDona') && !RDL ? (
          <OwnerChat openSignal={chatSignal} />
        ) : null}
      </div>

      <nav className="bottom-nav">
        {/* 5 atalhos do dia a dia; o resto (orçamentos, manual, configurações, perfil) fica no menu do canto superior */}
        {nav.slice(0, 5).map((n) => (
          <a key={n.page} href={href(n.page)} className={menuItemOf(route.page) === n.page ? 'active' : ''}>
            <Icon name={n.icon} />
            <span>{n.label}</span>
          </a>
        ))}
      </nav>

      {installGuide && <InstallGuide onClose={() => setInstallGuide(false)} />}
      {quick === 'projeto' && <ProjectForm onClose={() => setQuick(null)} onSaved={(p) => go('projetos', p.id)} />}
      {quick === 'cliente' && <ClientForm onClose={() => setQuick(null)} onSaved={(c) => go('clientes', c.id)} />}
      {quick === 'evento' && <EventForm onClose={() => setQuick(null)} />}
      {quick === 'despesa' && <ExpenseForm onClose={() => setQuick(null)} />}
    </div>
  )
}

function GlobalSearch() {
  const { data } = useStore()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        ref.current?.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const results = useMemo(() => {
    const term = q.trim()
    if (term.length < 2) return []
    const has = (...s: (string | undefined)[]) => matches(term, ...s)
    return [
      ...data.clients.filter((c) => has(c.name, c.company, c.email, c.instagram, c.city)).map((c) => ({ kind: 'Cliente', label: c.name, sub: c.company, page: 'clientes', id: c.id })),
      ...data.projects
        .filter((p) => has(p.title, p.description, p.notes))
        .map((p) => ({ kind: 'Demanda', label: p.title, sub: data.clients.find((c) => c.id === p.clientId)?.name ?? '', page: 'projetos', id: p.id })),
      ...data.quotes.filter((x) => has(x.title, String(x.number), `#${x.number}`, data.clients.find((c) => c.id === x.clientId)?.name)).map((x) => ({ kind: 'Orçamento', label: `${quoteNumber(x)} ${x.title}`, sub: data.clients.find((c) => c.id === x.clientId)?.name ?? '', page: 'orcamentos', id: x.id })),
    ].slice(0, 10)
  }, [q, data])

  return (
    <div className="search">
      <Icon name="search" size={16} />
      <input
        ref={ref}
        value={q}
        onChange={(e) => {
          setQ(e.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Buscar cliente, projeto, orçamento…"
        type="search"
        name="busca-sistema"
        autoComplete="off"
        data-lpignore="true"
        data-1p-ignore
      />
      <kbd className="hide-mobile">Ctrl K</kbd>
      {open && results.length > 0 && (
        <div className="dropdown search-results">
          {results.map((r) => (
            <button
              key={r.kind + r.id}
              onMouseDown={() => {
                go(r.page, r.id)
                setQ('')
              }}
            >
              <span className="tag">{r.kind}</span>
              <span className="grow">{r.label}</span>
              <span className="muted small">{r.sub}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function SyncBadge({ sync, lastSaved }: { sync: SyncStatus; lastSaved: Date | null }) {
  const time = lastSaved?.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  const label =
    sync === 'saving' ? 'salvando…' : sync === 'offline' ? 'sem conexão' : time ? `salvo ${time}` : 'salvo'
  const full = sync === 'saving' ? 'Salvando…' : sync === 'offline' ? 'Sem conexão: salvo no aparelho, sobe sozinho quando a internet voltar' : sync === 'saved' ? `Salvo na nuvem${time ? ` às ${time}` : ''}` : 'Salvo neste navegador'
  return (
    <span title={full} className={`sync-status grow ${sync === 'saving' ? 'saving' : sync === 'offline' ? 'error' : ''}`}>
      <i /> {label}
    </span>
  )
}

/** Tela de um recurso que o plano atual não tem. */
function Upgrade({ onChat }: { onChat: () => void }) {
  return (
    <div className="page">
      <section className="card pf-blocked">
        <Icon name="star" size={28} />
        <h1>
          disponível no plano <em>Completo</em>
        </h1>
        <p className="muted">Este recurso faz parte do plano Completo da {PLATFORM.name}. Durante o teste grátis dá para trocar de plano quando quiser.</p>
        <div className="row gap-s wrap center">
          <a className="btn primary" href={href('assinatura')}>
            ver planos
          </a>
          <button className="btn" onClick={onChat}>
            <Icon name="chat" size={16} /> tirar dúvida
          </button>
        </div>
      </section>
    </div>
  )
}
