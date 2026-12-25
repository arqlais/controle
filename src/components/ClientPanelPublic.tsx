import { hojeLocal } from '../hoje'
import { aparelhoDe, loadPanel, pedirMiniaturas, pedirPainel, type Miniaturas, type PainelMeta } from '../painelAcesso'
import { markText, temMarca } from '../review'
import { Marca } from './Marca'
import { useVisitaCliente } from '../visitas'
import { Fragment, Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { isRdlBrand } from '../rdl'
import qrcode from 'qrcode-generator'
import { pixPayload } from '../pix'
import { BASE_SETTINGS } from '../baseSettings'
import { daysUntil, money, uid, whatsappLink, PRAZO_NOTA } from '../utils'
import { avisar } from '../avisarEnvio'
import { readShortCode, shortCode } from '../linkPack'
import type { PanelDoc, PanelPayload, PanelProject } from '../clientPanel'
import type { Settings } from '../types'
import { Icon } from './Icon'
import { cleanHtml } from '../contractHtml'
type IconName = Parameters<typeof Icon>[0]['name']
import { Modal } from './ui'
import { DocScale, usePdf } from './Print'
import { WORK_KINDS } from '../workDocs'
import { PAGE } from './docs/DocPage'
import { VerNoCelular, naMoldura } from './VerNoCelular'
import { cenaDoLink, ReviewPublic, scenesToReview } from './ReviewPublic'
import { useFlutuante } from './useFlutuante'
import type { PartesDoOrcamento } from './OrcamentoPdf'
import { ProjetoFinalizado, jaAvaliouAqui, type FotoFinal } from './ProjetoFinalizado'
// folhas (contrato, briefing, pranchas): só baixam quando a cliente abre um documento
const ContractDoc = lazy(() => import('./ContractDoc').then((m) => ({ default: m.ContractDoc })))
const BriefingSheetDoc = lazy(() => import('./docs/BriefingSheet').then((m) => ({ default: m.BriefingSheetDoc })))
const MeasureGuideDoc = lazy(() => import('./docs/MeasureGuide').then((m) => ({ default: m.MeasureGuideDoc })))
const PlaqueDoc = lazy(() => import('./docs/Plaque').then((m) => ({ default: m.PlaqueDoc })))
const DeckDoc = lazy(() => import('./docs/Deck').then((m) => ({ default: m.DeckDoc })))
const OrcamentoPdf = lazy(() => import('./OrcamentoPdf'))
const WorkDocView = lazy(() => import('./docs/WorkDocView').then((m) => ({ default: m.WorkDocView })))

/* Painel do cliente final: abre pelo link, sem conta. Mostra tudo o que o profissional compartilhou. */

const fmt = (iso?: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '')
const size = (n?: number) => (!n ? '' : n > 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(n / 1000))} KB`)

type Tab = 'inicio' | 'imagens' | 'pagamentos' | 'arquivos' | 'falar'
type Viewer = { title: string; node: ReactNode; w: number; h: number; file: string; slides?: boolean; flow?: boolean }

/** Painel de teste aberto em aba nova (#/cliente/teste-aba): os dados vêm do "painel de teste" desta mesma planê. */
export const TESTE_ABA = 'painel-teste-aba'
const readTeste = (): PanelPayload | null => {
  try {
    return JSON.parse(localStorage.getItem(TESTE_ABA) ?? 'null') as PanelPayload | null
  } catch {
    return null
  }
}

export function ClientPanelPublic({ id, data: given, preview: prev, demo: dem }: { id: string; data?: PanelPayload; preview?: boolean; demo?: boolean }) {
  const aba = id === 'teste-aba' && !given
  const [teste, setTeste] = useState<PanelPayload | null>(() => (aba ? readTeste() : null))
  // muda junto quando você marca etapas e pagamentos no painel de teste
  useEffect(() => {
    if (!aba) return
    const on = (e: StorageEvent) => e.key === TESTE_ABA && setTeste(readTeste())
    window.addEventListener('storage', on)
    return () => window.removeEventListener('storage', on)
  }, [aba])
  const data = aba ? teste ?? undefined : given
  const preview = prev || aba
  const demo = dem || aba
  const [d, setD] = useState<PanelPayload | null | undefined>(data)
  const [owner, setOwner] = useState('')
  const [gate, setGate] = useState<PainelMeta | null>(null)
  useEffect(() => {
    if (data) return setD(data)
    if (aba) return setD(null)
    loadPanel(id).then(
      (r) => {
        if (aoVivo.current) return
        setOwner(r?.userId ?? '')
        if (r?.gate) return setGate(r.gate)
        // aparelho já confirmado: o e-mail fica lembrado (não pergunta de novo)
        if (r?.mail && !store.get<string>(mailKey(id), '')) store.set(mailKey(id), r.mail)
        setD(r?.data ?? null)
      },
      () => !aoVivo.current && setD(null),
    )
  }, [id, data])
  // dentro do editor da dona (mesmo site): recebe cada ajuste na hora, sem recarregar a página
  const aoVivo = useRef(false)
  useEffect(() => {
    if (data || window.parent === window) return
    const f = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return
      const m = e.data as { tipo?: string; painel?: PanelPayload; dona?: string } | null
      if (m?.tipo !== 'painel-previa' || !m.painel) return
      aoVivo.current = true
      setGate(null)
      if (m.dona) setOwner(m.dona)
      setD(m.painel)
    }
    window.addEventListener('message', f)
    window.parent.postMessage({ tipo: 'painel-pronto' }, window.location.origin)
    return () => window.removeEventListener('message', f)
  }, [data])
  // link com "?ver=imagens" (mandado no WhatsApp) já abre na parte certa
  useEffect(() => {
    if (!d || preview) return
    const ver = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('ver')
    if (!ver || !/^[a-z]+$/.test(ver)) return
    const t = window.setTimeout(() => document.getElementById(`pn-${ver}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 300)
    return () => window.clearTimeout(t)
  }, [d, preview])

  const treinoD = useMemo(() => (d && TREINO() ? semRespostas(d) : null), [d])
  const wrap = (children: ReactNode) => (
    <div className={`bf-public pn-public ${preview && !aba ? 'is-preview' : ''}`} style={{ ['--bf-accent' as string]: d?.accent || '#a88a80' }}>
      <div className="bf-card">{children}</div>
      {!isRdlBrand(d?.studio, owner) && <p className="bf-foot"><a href="https://useplane.com.br" target="_blank" rel="noreferrer">feito com planê · useplane.com.br</a></p>}
    </div>
  )
  if (gate && d === undefined)
    return wrap(
      <CodeGate
        meta={gate}
        owner={owner}
        token={id}
        onData={(x, mail) => {
          store.set(mailKey(id), mail)
          void avisar({ user: owner, kind: 'email', ref: `email|${panelId(id)}|${mail}`, cliente: x.clientFull, titulo: 'e-mail para as atualizações', aparelho: aparelhoDe(panelId(id)), clienteEmail: mail, painel: panelId(id), studio: x.studio }).catch(() => false)
          setGate(null)
          setD(x)
        }}
      />,
    )
  if (d === undefined) return wrap(<p className="muted">carregando…</p>)
  if (d === null) return wrap(<p>{aba ? 'Abra o painel de teste na planê e toque em "abrir em nova aba".' : 'Este painel não está mais no ar. Fale com quem te enviou o link.'}</p>)
  return wrap(<Panel d={treinoD ?? d} owner={owner} preview={preview} demo={demo} token={id} aba={aba} />)
}

/** Pode cobrar agora? Sinal sim; o pagamento "na conclusão" só depois da aprovação final ou da entrega. */
function canPay(p: PanelProject, x: NonNullable<PanelProject['payments']>[number]) {
  if (x.when !== 'na conclusão' || p.deliveredDate) return true
  const finais = (p.review ?? []).filter((s) => s.stage !== 'cenas' && s.status !== 'descartada')
  return finais.length > 0 && finais.every((s) => s.status === 'aprovada')
}

/** Fase do pagamento final: tudo aprovado (ou entregue) e os arquivos ainda trancados. */
function fasePagar(p: PanelProject) {
  if (p.finalLink) return false
  if (p.deliveredDate) return true
  const finais = (p.review ?? []).filter((s) => s.stage !== 'cenas' && s.status !== 'descartada')
  return finais.every((s) => s.status === 'aprovada') && (finais.length > 0 || !!p.waitPay)
}

/** Celular (até 640 px): o painel vira telas separadas por abas. */
function useCelular() {
  const q = '(max-width: 640px)'
  const [on, setOn] = useState(() => typeof window !== 'undefined' && window.matchMedia(q).matches)
  useEffect(() => {
    const m = window.matchMedia(q)
    const f = () => setOn(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return on
}
const dm = (iso?: string | null) => (iso ? iso.slice(0, 10).split('-').reverse().slice(0, 2).join('/') : '')

const daysTo = (iso?: string | null) => (iso ? daysUntil(iso.slice(0, 10)) : null)
const inDays = (n: number) => (n > 1 ? `faltam ${n} dias` : n === 1 ? 'é amanhã' : n === 0 ? 'é hoje' : 'prazo em ajuste')

const SECTION_OF: Record<string, string> = { imagens: '#pn-imagens', pagamentos: '#pn-pagamentos', arquivos: '#pn-documentos, #pn-links' }

const TREINO = () => /[?&]treino=/.test(window.location.hash)
/** Para o teste do passo a passo: as mesmas imagens, como se o cliente ainda não tivesse respondido nada. */
const semRespostas = (d: PanelPayload): PanelPayload => ({
  ...d,
  projects: d.projects.map((p) => (p.deliveredDate || !p.review ? p : { ...p, review: p.review.map((s) => ({ ...s, status: 'enviada' as const, approvedVersion: undefined, versions: s.versions.map((v, i) => (i === s.versions.length - 1 ? { ...v, pins: [], note: undefined } : v)) })) })),
})

function Panel({ d: dAll, owner, preview, demo, token, aba }: { d: PanelPayload; owner: string; preview?: boolean; demo?: boolean; token: string; aba?: boolean }) {
  // vários projetos: só o que está em andamento (ou com pagamento em aberto) aparece inteiro;
  // os já entregues ficam arquivados em pastinhas, e cada pasta abre o projeto sozinho
  const [pasta, setPasta] = useState<string | null>(null)
  const { d, arquivados, partes } = useMemo(() => {
    const aberto = (p: PanelProject) => !p.deliveredDate || (typeof p.total === 'number' && p.total - (p.paid ?? 0) > 0.5)
    // combo em andamento: cada projeto já entregue vira uma pasta própria (com as imagens e o link dele);
    // o pagamento continua um só, no combo
    const primeira = (p: PanelProject) => p.parts?.[0]?.id
    const daParte = (p: PanelProject, id: string) => (s: { item?: string }) => s.item === id || (!s.item && primeira(p) === id)
    const base = dAll.projects.map((p) => {
      const feitos = aberto(p) ? (p.parts ?? []).filter((x) => x.deliveredDate) : []
      if (!feitos.length) return p
      const fora = (s: { item?: string }) => !feitos.some((x) => daParte(p, x.id)(s))
      return { ...p, review: p.review?.filter(fora) }
    })
    const partes: PanelProject[] = dAll.projects.flatMap((p) =>
      aberto(p)
        ? (p.parts ?? [])
            .filter((x) => x.deliveredDate)
            .map((x) => ({
              id: `${p.id}~${x.id}`,
              title: x.title,
              combo: p.title,
              status: 'Entregue',
              deliveredDate: x.deliveredDate,
              // as etapas do combo falam dos outros projetos: a pasta de um projeto entregue mostra só ele
              phases: [],
              ...(x.finalLink ? { finalLink: x.finalLink } : {}),
              ...(x.waitPay ? { waitPay: true } : {}),
              ...(p.quote ? { quote: { ...p.quote, ...(typeof x.price === 'number' ? { parte: x.price } : {}) } } : {}),
              ...(p.discount ? { discount: p.discount } : {}),
              ...(p.review ? { review: p.review.filter(daParte(p, x.id)) } : {}),
              ...(p.noMark ? { noMark: true } : {}),
            }))
        : [],
    )
    const vivos = base.some(aberto) ? base.filter(aberto) : base.slice(0, 1)
    const arq = base.filter((p) => !vivos.includes(p)).sort((a, b) => (b.deliveredDate || '').localeCompare(a.deliveredDate || ''))
    const sel = pasta ? [...base, ...partes].filter((p) => p.id === pasta) : []
    // pasta de projeto entregue: só o que chegou (sem etapas "em breve"); os arquivos ficam em "arquivos e links"
    const pastaAberta = sel.map((p) => ({ ...p, stages: undefined, finalLink: undefined, waitPay: undefined, _final: p.finalLink, _wait: p.waitPay }))
    return { d: { ...dAll, projects: sel.length ? pastaAberta : vivos }, arquivados: arq, partes }
  }, [dAll, pasta])
  // arquivos da pasta aberta (mostrados só em "arquivos e links")
  const final0 = (d.projects[0] as { _final?: string } | undefined)?._final ?? ''
  const wait0 = !!(d.projects[0] as { _wait?: boolean } | undefined)?._wait
  const abrirPasta = (id: string | null) => {
    setPasta(id)
    document.getElementById('pn-topo')?.scrollIntoView({ block: 'start' })
  }
  // "ver como o cliente vê" (aba nova, ?olhar=1): a página real, com a entrada do e-mail, mas sem mandar nada nem contar como aberta
  // aberta pela dona logada neste navegador: entra sem e-mail (o cliente, em qualquer outro aparelho, vê a entrada)
  // só vale com a sessão da dona neste navegador: um cliente com o mesmo link (mesmo com ?olhar=1) cai na entrada normal
  const souDona = !preview && isOwnerHere(owner)
  const olhar = souDona
  // link de teste (24 h): só para ver, não conta como visita
  const quiet = preview || olhar || /[?&](teste|treino)=/.test(window.location.hash)
  // "testar como cliente": as respostas de verdade não aparecem nem mudam
  const [tkImagens] = useState(() => (TREINO() ? `treino-${Date.now()}` : token))
  // botão flutuante do WhatsApp some enquanto o cliente aprova (para não ficar por cima do que ele escreve)
  // abas: o cliente vê uma parte de cada vez (link com ?ver=imagens já abre na aba certa)
  const [tab, setTab] = useState<Tab>(() => {
    const ver = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('ver') ?? ''
    return (['imagens', 'pagamentos', 'arquivos'] as Tab[]).find((t) => ver === t || (t === 'arquivos' && /documentos|links/.test(ver))) ?? 'inicio'
  })
  const [chat, setChat] = useState(false)
  const celular = useCelular()
  // nome da aba do navegador: o estúdio de quem manda o painel, e a aba aberta (nada de "planê" para o cliente)
  useEffect(() => {
    if (preview) return
    document.title = `${(d.studio || 'Seu projeto').replace(/(^|\s)(\p{L})/gu, (_m, sp: string, l: string) => sp + l.toUpperCase())} · painel do cliente`
  }, [d.studio, preview])
  // e-mail para as atualizações: pedido logo que o cliente abre (uma vez neste aparelho)
  const olharKey = `olhar-entrou:${token}`
  const [gate, setGate] = useState(() => {
    // painel de teste dentro da planê: sem a entrada, que cobria os controles (ela aparece em "abrir em nova aba")
    if (preview) return !!demo && !!aba
    // a dona logada (editar ao vivo, ver como o cliente vê) entra direto; só o cliente vê a entrada do e-mail
    // link de teste (24 h): entra direto, só para ver
    if (olhar || /[?&]teste=/.test(window.location.hash)) return false
    return !store.get<string>(mailKey(token), '')
  })
  useEffect(() => {
    if (!preview && /[?&]ver=recado\b/.test(window.location.hash)) setChat(true)
  }, [preview])
  // registra que o cliente abriu (uma vez por dia): aparece na sua lista de painéis
  useEffect(() => {
    if (quiet || !owner) return
    const panel = token.includes('.') ? readShortCode(token)?.id ?? token : token
    const day = hojeLocal()
    const k = `abriu:${panel}:${day}`
    try {
      if (localStorage.getItem(k)) return
      localStorage.setItem(k, '1')
    } catch {
      /* segue */
    }
    void avisar({ user: owner, kind: 'abriu', ref: `pn|${panel}|${day}`, cliente: d.clientFull, titulo: 'painel', painel: panel, studio: d.studio })
  }, [quiet, owner, token, d.clientFull, d.studio])
  const panelId = token.includes('.') ? readShortCode(token)?.id ?? token : token
  useVisitaCliente({ on: !quiet && !!owner, user: owner, panel: panelId, cliente: d.clientFull || d.client || '', studio: d.studio, tab: celular ? tab : 'inicio' })
  const s = { ...BASE_SETTINGS, ...(d.s as Partial<Settings>) } as Settings
  const pdf = usePdf()
  const [view, setView] = useState<Viewer | null>(null)
  const [payPix, setPayPix] = useState<PixPay | null>(null)
  const docsCount = d.docs.length + d.files.length
  // o saldo "na conclusão" só vira cobrança quando o cliente aprova a prévia final (ou o projeto é entregue)
  // "já paguei": fica em conferência até a profissional confirmar (ou devolver, se ainda não caiu)
  const [avisados, setAvisados] = useState<Record<string, string>>({})
  const emConferencia = (x: PixPay) => {
    if (x.paid || !x.id) return false
    const meu = avisados[x.id] || (quiet ? '' : store.get(`pix-avisado:${x.id}`, '')) || ''
    return !!x.claimed || (!!meu && meu > (x.claimBack ?? ''))
  }
  const avisarPago = async (x: PixPay) => {
    const at = new Date().toISOString()
    const pj = x.project ?? ''
    const ok = quiet || (await avisar({ user: owner, kind: 'pagamento', ref: `pix|${x.id}|${Date.now().toString(36)}`, cliente: d.clientFull, titulo: `${money(x.amount)}${pj ? ` · ${pj}` : ''}`, texto: `${x.description}: ${money(x.amount)} por Pix`, painel: token.includes('.') ? readShortCode(token)?.id ?? token : token, studio: d.studio }))
    if (!ok) return false
    if (!quiet) store.set(`pix-avisado:${x.id}`, at)
    setAvisados((a) => ({ ...a, [x.id!]: at }))
    return true
  }
  const conferindo = d.projects.some((p) => (p.payments ?? []).some((x) => emConferencia(x)))
  const unpaid = d.projects.flatMap((p) => (p.payments ?? []).filter((x) => !x.paid && canPay(p, x) && !emConferencia(x)).map((x) => ({ ...x, project: p.title })))
  const toSign = d.contracts.filter((c) => !c.sign && c.signLink)
  const toAnswer = d.briefings.filter((b) => !b.answered && b.link)
  const hidden = new Set(d.hide ?? [])
  const nav: { id: string; label: string; icon: IconName; n?: number; show: boolean }[] = [
    { id: 'pn-imagens', label: 'imagens', icon: 'image', n: scenesToReview(d) || undefined, show: dAll.projects.some((p) => p.review?.length || p.stages?.length || p.finalLink || p.parts?.some((x) => x.finalLink)) },
    { id: 'pn-projetos', label: d.projects.length > 1 ? 'projetos' : 'etapas', icon: 'layers', show: d.projects.length > 0 && !hidden.has('etapas') },
    { id: 'pn-pagamentos', label: 'pagamentos', icon: 'wallet', n: unpaid.length || undefined, show: d.projects.some((p) => p.payments?.length) && !hidden.has('pagamentos') },
    { id: 'pn-documentos', label: 'documentos', icon: 'file', n: docsCount || undefined, show: (docsCount > 0 || d.contracts.length > 0 || d.briefings.length > 0 || d.quotes.length > 0) && !hidden.has('documentos') },
    { id: 'pn-links', label: 'links', icon: 'link', show: (d.links ?? []).length > 0 && !hidden.has('links') },
    { id: 'pn-recado', label: 'falar', icon: 'chat', show: !hidden.has('recado') },
  ]
  const open = (v: Viewer) => (void import('../docs.css'), setView(v))
  const to = (e: React.MouseEvent | null, t: Tab) => {
    e?.preventDefault()
    setTab(t)
    const el = t === 'inicio' ? document.getElementById('pn-topo') : document.querySelector(SECTION_OF[t])
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  // menu acompanha a parte que está na tela
  useEffect(() => {
    if (preview || celular) return
    const ids: Tab[] = ['inicio', 'imagens', 'pagamentos', 'arquivos']
    const onScroll = () => {
      let cur: Tab = 'inicio'
      for (const t of ids) {
        const el = t === 'inicio' ? document.getElementById('pn-topo') : document.querySelector(SECTION_OF[t])
        if (el && el.getBoundingClientRect().top < window.innerHeight * 0.4) cur = t
      }
      setTab(cur)
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [preview, celular])
  const tabs: { id: Tab; label: string; icon: IconName; n?: number; show: boolean }[] = [
    { id: 'inicio', label: 'início', icon: 'home', show: true },
    { id: 'imagens', label: 'imagens', icon: 'image', n: scenesToReview(d) || undefined, show: nav[0].show },
    { id: 'pagamentos', label: 'pagamentos', icon: 'wallet', n: unpaid.length || undefined, show: nav[2].show },
    { id: 'arquivos', label: 'arquivos', icon: 'folder', n: docsCount || undefined, show: nav[3].show || nav[4].show },
  ]
  const tabBar = tabs
    .filter((x) => x.show)
    .map((x) => (
      <button key={x.id} type="button" className={tab === x.id ? 'is-on' : ''} onClick={() => to(null, x.id)} aria-current={tab === x.id ? 'page' : undefined}>
        <Icon name={x.icon} size={18} />
        <span>{x.label}</span>
        {x.n ? <b>{x.n}</b> : null}
      </button>
    ))
  const openDoc = (x: PanelDoc) => {
    const w = x.kind === 'placa' ? PAGE.poster : x.kind === 'apresentacao' ? PAGE.slide : PAGE.a4
    const node = x.html ? (
      <div className="dk-frozen" dangerouslySetInnerHTML={{ __html: cleanHtml(x.html) }} />
    ) : x.kind === 'obra' && x.work ? (
      <WorkDocView s={s} doc={x.work} clientName={d.clientFull} projectName={d.projects.find((p) => p.id === x.work?.projectId)?.title} />
    ) : x.kind === 'guia' ? (
      <MeasureGuideDoc s={s} data={x.guide} />
    ) : x.kind === 'placa' ? (
      <PlaqueDoc s={s} data={x.plaque} />
    ) : x.kind === 'apresentacao' ? (
      <DeckDoc s={s} data={x.deck} stages={x.stages ?? []} />
    ) : x.tpl ? (
      <BriefingSheetDoc s={s} tpl={x.tpl} client={d.clientFull} />
    ) : null
    if (node) open({ title: x.title, node, w: w[0], h: w[1], file: `${x.title}.pdf` })
  }

  // resumo: a demanda em andamento (ou a mais recente)
  const main = d.projects.find((p) => !p.deliveredDate) ?? d.projects[0]
  const mDone = main ? main.phases.filter((x) => x.done).length : 0
  const mNow = main?.phases.find((x) => !x.done)
  const mPct = main ? (main.phases.length ? Math.round((mDone / main.phases.length) * 100) : main.deliveredDate ? 100 : 0) : 0
  // prazo: no combo, o do próximo projeto a entregar; prazo que já passou não aparece para o cliente (fica "a combinar")
  const parteAgora = main && !main.deliveredDate ? (main.parts ?? []).find((x) => !x.deliveredDate) : undefined
  const prazoBruto = main && !main.deliveredDate ? parteAgora?.dueDate ?? main.dueDate : undefined
  const prazo = prazoBruto && (daysTo(prazoBruto) ?? 0) >= 0 ? prazoBruto : undefined
  const days = main && !main.deliveredDate ? daysTo(prazo) : null
  const payTotal = d.projects.reduce((n, p) => n + (p.total ?? 0), 0)
  const payPaid = d.projects.reduce((n, p) => n + (p.paid ?? 0), 0)
  const nextPay = [...unpaid].sort((x, y) => (x.due || '9999').localeCompare(y.due || '9999'))[0]
  const showPay = d.projects.some((p) => p.payments?.length)
  const c = d.colors
  const vars = {
    ['--bf-accent' as string]: c?.accent || d.accent || '#a88a80',
    ['--cp-accent' as string]: c?.accent || d.accent || '#a88a80',
    ['--cp-soft' as string]: c?.soft || `color-mix(in srgb, ${d.accent || '#a88a80'} 35%, #fff)`,
    ['--cp-ink' as string]: c?.ink || d.accent || '#a88a80',
    ['--cp-bg' as string]: c?.bg || '#f7f4f1',
    ['--cp-text' as string]: c?.text || '#33383d',
  }
  const hide = new Set(d.hide ?? [])
  const look = d.top === 'suave' ? 'suave' : d.top === 'claro' ? 'claro' : 'marcante' // topo escolhido no editor (padrão: escuro)
  // menu, conversa e botão flutuante ficam fora do painel (presos à tela, com as cores da marca)
  const layer = (node: ReactNode) => createPortal(<div className={`cp-layer is-${look}${preview && !aba ? ' is-preview' : ''}${celular ? ' is-cel' : ''}`} style={vars}>{node}</div>, document.body)
  const nextDays = d.next?.date ? daysTo(d.next.date) : null
  const toReview = scenesToReview(d)
  // computador: ao descer, o topo (nome, etapa de agora, prazo, %) fica preso numa faixa no alto
  const [stuck, setStuck] = useState(false)
  const [abertoCel, setAbertoCel] = useState<string | null>(null)
  useEffect(() => {
    const el = document.getElementById('pn-topo')
    if (!el || (preview && !aba)) return
    const io = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting && e.boundingClientRect.bottom < 0), { threshold: 0 })
    io.observe(el)
    return () => io.disconnect()
  }, [preview, aba])
  const todos = hide.has('fazer') ? 0 : toReview + toSign.length + toAnswer.length + (nextPay && !d.projects.some((p) => fasePagar(p) && (p.payments ?? []).some((x) => x === nextPay || x.id === nextPay.id)) ? 1 : 0)

  // pastas: em andamento = aberta, sem papel; entregue = fechada, com papel e ✓ (sempre, mesmo a mais recente)
  const temPastas = arquivados.length > 0 || d.projects.length > 0 // um modelo só, com um ou vários projetos
  // fotos das pastas do Drive de cada entrega, para reconhecer o projeto de relance
  const [{ mini, grupos }, setMini] = useState<Miniaturas>({ mini: {}, grupos: {} })
  useEffect(() => {
    if (preview || !temPastas) return
    let vivo = true
    void pedirMiniaturas(owner, panelId).then((m) => vivo && setMini(m))
    return () => {
      vivo = false
    }
  }, [preview, temPastas, owner, panelId])
  // tudo entregue e pago: a tela de "projeto finalizado" abre sozinha uma vez neste aparelho; depois, pelo cartão das estrelas
  const [finalizado, setFinalizado] = useState(false)
  const rate = dAll.rate && !jaAvaliouAqui(dAll.rate) ? dAll.rate : undefined
  // uma vez por avaliação: o próximo projeto que terminar abre a tela de novo
  const finalKey = `finalizado-visto:${panelId}:${(rate ?? '').split(/[./#]/).pop()}`
  const temMini = Object.keys(mini).length + Object.keys(grupos).length > 0
  useEffect(() => {
    if (!rate || gate || preview || window.parent !== window || store.get<boolean>(finalKey, false)) return
    // espera as fotos chegarem para abrir já completa (ou segue sem elas)
    const t = window.setTimeout(() => {
      if (document.querySelector('.orc-bg, .cp-chat-bg, .cp-drawer-bg, .modal-backdrop')) return // a cliente está vendo outra janela: fica para a próxima visita
      store.set(finalKey, true)
      setFinalizado(true)
    }, temMini ? 700 : 3200)
    return () => window.clearTimeout(t)
  }, [rate, gate, preview, finalKey, temMini])
  const telaFinal = () => {
    if (!finalizado || !dAll.rate) return null
    const ps = [...dAll.projects].sort((a, b) => (b.deliveredDate || '').localeCompare(a.deliveredDate || ''))
    const grande = (u: string): FotoFinal => ({ url: miniPequena(u).replace('=w200-h200-c', '=w640-h480-c'), reserva: u })
    const doDrive = ps.flatMap((p) => [p.finalLink, ...(p.parts ?? []).map((x) => x.finalLink)]).flatMap((u) => (u ? grupos[u]?.flatMap((g) => g.fotos) ?? mini[u] ?? [] : []))
    const doPainel = ps.flatMap((p) =>
      (p.review ?? [])
        .filter((x) => x.versions.length && x.status !== 'descartada' && x.stage !== 'cenas')
        .map((x): FotoFinal => {
          const v = x.versions[x.versions.length - 1]
          return { url: v.url, ...(!p.noMark && !temMarca(v) ? { marca: { w: v.w, h: v.h, texto: markText(d.instagram, d.studio || d.owner) } } : {}) }
        }),
    )
    return layer(
      <ProjetoFinalizado
        rate={dAll.rate}
        cliente={d.client}
        nome={d.clientFull}
        studio={d.studio || d.owner}
        titulo={ps.length > 1 ? `${ps.length} projetos entregues` : (ps[0]?.title ?? 'seu projeto')}
        data={ps.length > 1 ? undefined : fmt(ps[0]?.deliveredDate) || undefined}
        fotos={(doDrive.length ? doDrive.map(grande) : doPainel).slice(0, 3)}
        phone={d.phone}
        site={d.website}
        soVer={quiet}
        onClose={() => setFinalizado(false)}
      />,
    )
  }
  // pastas: em andamento = aberta, sem papel; entregue = fechada, com papel e ✓ e a data
  // a linha de baixo nunca leva "…": cada pedaço aparece inteiro ou some
  const curto = (t: string) => (t.includes('|') ? t.split('|').pop()!.trim() : t.trim())
  const tipoDe = (t: string) => (t.includes('|') ? t.split('|')[0].trim() : '')
  const folder = (o: { key: string; title: string; sub: string[]; estado: 'andamento' | 'seguir' | 'entregue'; sel?: boolean; novo?: boolean; label: string; onClick: () => void; expanded?: boolean }) => (
    <button key={o.key} type="button" className={`cp-pasta is-${o.estado}${o.estado === 'entregue' ? '' : ' is-aberta'}${o.sel ? ' is-sel' : ''}`} onClick={o.onClick} aria-label={o.label} aria-expanded={o.expanded}>
      {o.novo && <span className="cp-pasta-novo">novo</span>}
      <span className="cp-pasta-fundo" aria-hidden="true" />
      {o.estado === 'entregue' && <span className="cp-pasta-papel" aria-hidden="true" />}
      <span className="cp-pasta-frente">
        <span className="cp-pasta-txt">
          <b>{o.title}</b>
          <span className="cp-pasta-sub">
            {[o.sub[0] ?? '', o.sub[1] ?? ''].map((x, i) => (
              <small key={i} aria-hidden={x ? undefined : true}>
                {i === 0 && <Icon name={o.estado === 'entregue' ? 'check' : o.estado === 'andamento' ? 'clock' : 'calendar'} size={11} />}
                {x || '\u00a0'}
              </small>
            ))}
          </span>
        </span>
      </span>
    </button>
  )
  const ehCombo = (p: PanelProject) => (p.parts?.length ?? 0) > 1
  const emEtapa = (nome: string | undefined, p?: PanelProject) => {
    const e = (nome ?? '').toLowerCase().trim().replace(/^(em|na|no)\s+/, '')
    if (!e) return 'em andamento'
    // só os nomes dos projetos do combo (ex.: "joyce"), nunca o tipo de serviço
    const nomes = [...d.projects, ...(p ? [p] : [])].flatMap((x) => (x.parts ?? []).map((y) => y.title))
    const ehNome = nomes.some((t) => {
      const c = (t.includes('|') ? t.split('|').pop()! : t).trim().toLowerCase()
      return !!c && (c === e || c.includes(e) || e.includes(c))
    })
    return ehNome ? 'em andamento' : `em ${e}`
  }
  useLayoutEffect(() => {
    const medir = () =>
      document.querySelectorAll<HTMLElement>('.cp-pasta-sub small').forEach((el) => {
        el.classList.remove('is-fora')
        if (el.scrollWidth > el.clientWidth + 1) el.classList.add('is-fora')
      })
    medir()
    window.addEventListener('resize', medir)
    return () => window.removeEventListener('resize', medir)
  })
  const ultimaEntrega = (p: PanelProject) => (p.parts ?? []).map((x) => x.deliveredDate ?? '').sort().pop() ?? ''
  const vistoKey = (p: PanelProject) => `pn-combo-visto:${p.id}`
  const [vistos, setVistos] = useState<Record<string, string>>({})
  const visto = (p: PanelProject) => {
    if (vistos[p.id] !== undefined) return vistos[p.id]
    try {
      return localStorage.getItem(vistoKey(p)) ?? ''
    } catch {
      return ''
    }
  }
  const recente = (dia: string) => !!dia && Date.now() - new Date(`${dia.slice(0, 10)}T12:00:00`).getTime() <= 15 * 86400000
  const novo = (p: PanelProject) => ehCombo(p) && recente(ultimaEntrega(p)) && ultimaEntrega(p) > visto(p)
  // pastas: um padrão só. Toda pasta abre num bloco logo abaixo das pastas; um bloco por vez.
  // Ao entrar, o projeto em andamento já vem aberto; fechar qualquer outro volta para ele.
  const [aberta, setAberta] = useState<string | null | undefined>(undefined)
  const [foco, setFoco] = useState<string | null>(null)
  const [orc, setOrc] = useState<PanelProject | null>(null)
  const layoutNovo = temPastas && !pasta
  const padrao = layoutNovo ? null : d.projects.find((p) => !p.deliveredDate)?.id ?? null
  const abertaId = aberta === undefined ? padrao : aberta
  const marcarVisto = (p: PanelProject) => {
    if (!ehCombo(p)) return
    const u = ultimaEntrega(p)
    setVistos((v) => ({ ...v, [p.id]: u }))
    try {
      localStorage.setItem(vistoKey(p), u)
    } catch {
      /* sem espaço: o "novo" volta na próxima visita */
    }
  }
  const rolarAoBloco = () =>
    requestAnimationFrame(() => {
      const el = document.getElementById('cp-bloco')
      if (!el) return
      const r = el.getBoundingClientRect()
      if (r.top < 0 || r.top > window.innerHeight - 120) el.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  const fecharBloco = () => {
    setAberta(undefined)
    setParteSel(null)
  }
  const abrir = (id: string) => {
    if (id === abertaId) {
      if (id !== padrao) {
        fecharBloco()
        if ((history.state as { pnBloco?: boolean } | null)?.pnBloco) history.back()
      }
      return
    }
    const p = [...d.projects, ...arquivados].find((x) => x.id === id)
    if (p) marcarVisto(p)
    setAberta(id)
    setParteSel(null)
    setFoco(null)
    // botão voltar do celular fecha o bloco, sem sair do painel
    if (id !== padrao) {
      const st = { ...(history.state ?? {}), pnBloco: true }
      if ((history.state as { pnBloco?: boolean } | null)?.pnBloco) history.replaceState(st, '')
      else history.pushState(st, '')
    }
    rolarAoBloco()
  }
  useEffect(() => {
    const volta = () => {
      setAberta(undefined)
      setParteSel(null)
    }
    window.addEventListener('popstate', volta)
    return () => window.removeEventListener('popstate', volta)
  }, [])
  // pasta de um projeto entregue de dentro do combo (ex.: "última imagem entregue")
  const abrirParte = (id: string) => {
    const [pai, parte] = id.split('~')
    if (!parte) return abrir(pai)
    if (pai !== abertaId) abrir(pai)
    setParteSel(parte)
    rolarAoBloco()
  }
  // combo aberto: as pastinhas seguem a ordem do cronograma; o projeto em andamento já vem escolhido
  const [parteSel, setParteSel] = useState<string | null>(null)
  // link de uma imagem (mandado pelo WhatsApp): abre o projeto dela e vai até a imagem
  useEffect(() => {
    const id = cenaDoLink()
    if (!id) return
    const p = [...d.projects, ...arquivados].find((x) => x.review?.some((r) => r.id === id))
    if (!p) return
    setAberta(p.id)
    setParteSel(ehCombo(p) ? p.review?.find((r) => r.id === id)?.item ?? null : null)
    let n = 0
    const t = window.setInterval(() => {
      const el = [...document.querySelectorAll<HTMLElement>('[data-cena]')].find((x) => x.dataset.cena === id && x.offsetHeight)
      if (el) el.scrollIntoView({ block: 'start' })
      if (el ? ++n > 3 : ++n > 12) window.clearInterval(t)
    }, 350)
    return () => window.clearInterval(t)
    // só ao abrir o link
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const ordemPartes = (p: PanelProject) => {
    const pos = (t: string) => {
      const a = curto(t).toLowerCase()
      const i = p.phases.findIndex((f) => {
        const b = f.name.trim().toLowerCase()
        return !!b && (b.includes(a) || a.includes(b) || t.toLowerCase().includes(b))
      })
      return i < 0 ? 999 : i
    }
    const grupo = (x: NonNullable<PanelProject['parts']>[number]) => (x.deliveredDate ? 0 : 1)
    return [...(p.parts ?? [])]
      .map((x, i) => ({ x, i }))
      .sort((a, b) => grupo(a.x) - grupo(b.x) || (a.x.deliveredDate ?? '').localeCompare(b.x.deliveredDate ?? '') || pos(a.x.title) - pos(b.x.title) || a.i - b.i)
      .map((o) => o.x)
  }
  // conteúdo do bloco, sempre nesta ordem: situação e data; etapas; imagens; arquivos finais; orçamento
  const conteudo = (alvo: PanelProject, opts: { etapas?: boolean } = {}) => (
    <>
      {opts.etapas && !alvo.deliveredDate && alvo.phases.length > 0 && !hide.has('etapas') && (
        <div className="cp-bloco-etapas">
          <Journey p={alvo} aberto />
        </div>
      )}
      {(alvo.review?.length || alvo.finalLink || alvo.waitPay) && <ReviewPublic dona={souDona} d={{ ...dAll, projects: [alvo] }} owner={owner} token={tkImagens} preview={quiet} swipe={celular} sid={temPastas ? 'pn-bloco-imagens' : undefined} />}
    </>
  )
  const orcamentoDe = (p: PanelProject) =>
    (p.quote || p.total) && (
      <div className="cp-arqs cp-bloco-orc">
        <QuoteCard p={p} onOpen={setOrc} />
      </div>
    )
  const situacaoDe = (p: PanelProject) => {
    if (p.deliveredDate)
      return (
        <div className="cp-combo-det">
          <span>
            <small>situação</small>
            <b>concluído</b>
          </span>
          <span>
            <small>entregue em</small>
            <b>{fmt(p.deliveredDate)}</b>
          </span>
        </div>
      )
    const agora = p.phases.find((x) => !x.done)
    return (
      <div className="cp-combo-det">
        <span>
          <small>situação</small>
          <b>{emEtapa(agora?.name, p)}</b>
        </span>
        {p.dueDate && (daysTo(p.dueDate) ?? 0) >= 0 && (
          <span>
            <small>prazo</small>
            <b>{fmt(p.dueDate)}</b>
          </span>
        )}
      </div>
    )
  }
  const bloco = (lista = false) => {
    const p = [...d.projects, ...arquivados].find((x) => x.id === abertaId)
    if (!p) return null
    const cabeca = (extra?: ReactNode) => (
      <div className="cp-combo-head">
        <b>{p.title}</b>
        <span className="cp-bloco-dir">
          {extra}
          {p.id !== padrao && (
            <button type="button" className="cp-bloco-fechar" aria-label={`Fechar ${p.title}`} onClick={() => abrir(p.id)}>
              <Icon name="chevronD" size={16} />
            </button>
          )}
        </span>
      </div>
    )
    if (!ehCombo(p))
      return (
        <div id="cp-bloco" className={lista ? 'cp-lr-det' : 'cp-combo-gaveta cp-bloco'}>
          {!lista && cabeca()}
          {lista && p.deliveredDate ? (
            <p className="cp-sub-info so-cel">
              <small>entregue em</small> <b>{fmt(p.deliveredDate)}</b>
            </p>
          ) : (
            situacaoDe(p)
          )}
          {conteudo(p, { etapas: true })}
          {orcamentoDe(p)}
        </div>
      )
    const partesOrd = ordemPartes(p)
    const agoraId = partesOrd.find((x) => !x.deliveredDate)?.id
    const feitas = partesOrd.filter((x) => x.deliveredDate).length
    const selId = lista && parteSel === '' ? undefined : parteSel && partesOrd.some((x) => x.id === parteSel) ? parteSel : agoraId ?? partesOrd[partesOrd.length - 1]?.id
    const sel = partesOrd.find((x) => x.id === selId)
    const fase = sel && p.phases.find((f) => {
      const b = f.name.trim().toLowerCase()
      const a = curto(sel.title).toLowerCase()
      return !!b && (b.includes(a) || a.includes(b))
    })
    const pp = sel ? partes.find((y) => y.id === `${p.id}~${sel.id}`) : undefined
    const situacao = !sel ? '' : sel.deliveredDate ? 'concluído' : sel.id === agoraId ? 'em andamento' : 'a seguir'
    const nomeSel = sel ? curto(sel.title).toLowerCase() : ''
    const naoNome = (t?: string) => (t && t.trim().toLowerCase() !== nomeSel && !nomeSel.includes(t.trim().toLowerCase()) ? t.trim() : '')
    const fazendo = sel && !sel.deliveredDate && sel.id === agoraId ? naoNome(fase?.note) || naoNome(fase?.items?.find((t) => !t.done)?.text) || naoNome(mNow?.name) || '' : ''
    // imagens e arquivos do projeto escolhido: entregue = a pasta dele; em andamento = só as imagens dele
    const primeira = p.parts?.[0]?.id
    const alvo: PanelProject | undefined = !sel
      ? undefined
      : sel.deliveredDate
        ? pp ?? { ...p, id: `${p.id}~${sel.id}`, title: sel.title, phases: [], deliveredDate: sel.deliveredDate, review: (p.review ?? []).filter((r) => r.item === sel.id || (!r.item && primeira === sel.id)), finalLink: sel.finalLink }
        : sel.id === agoraId
          ? { ...p, review: (p.review ?? []).filter((r) => r.item === sel.id || (!r.item && primeira === sel.id)), finalLink: undefined, waitPay: undefined }
          : undefined
    const escolher = (id: string) => {
      setParteSel(id)
      requestAnimationFrame(() => {
        const el = document.getElementById('cp-combo-det')
        if (el) {
          const r = el.getBoundingClientRect()
          if (r.bottom > window.innerHeight || r.top < 0) el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        }
      })
    }
    // o que a subpasta mostra: na lista abre logo abaixo dela; nas pastas, embaixo de todas
    // (na lista, nome, situação e data já estão na linha da pastinha: aqui só o que ela não mostra)
    const detalhe = sel && lista ? (
      <>
        {sel.deliveredDate ? (
          <p className="cp-sub-info so-cel">
            <small>entregue em</small> <b>{fmt(sel.deliveredDate)}</b>
          </p>
        ) : (
          <p className="cp-sub-info">
            <small>{sel.id === agoraId ? 'fazendo agora' : 'começa depois'}</small> {sel.id === agoraId && <b>{fazendo ? fazendo.toLowerCase() : 'projeto em andamento'}</b>}
          </p>
        )}
        {alvo && conteudo(alvo)}
      </>
    ) : sel && (
      <>
        <div id="cp-combo-det" className="cp-combo-det">
          <span className="cp-combo-det-nome">
            <small>{tipoDe(sel.title) || 'projeto'}</small>
            <b>{curto(sel.title)}</b>
          </span>
          <span>
            <small>{sel.deliveredDate ? 'entregue em' : 'o que está sendo feito'}</small>
            <b>{sel.deliveredDate ? fmt(sel.deliveredDate) : fazendo ? fazendo.toLowerCase() : sel.id === agoraId ? 'em andamento' : 'começa depois'}</b>
          </span>
          <span>
            <small>situação</small>
            <b>{situacao}</b>
          </span>
          <span>
            {sel.dueDate && !sel.deliveredDate && (
              <>
                <small>prazo</small>
                <b>{fmt(sel.dueDate)}</b>
              </>
            )}
          </span>
        </div>
        {alvo && conteudo(alvo)}
      </>
    )
    return (
      <div id="cp-bloco" className={lista ? 'cp-lr-det is-combo' : 'cp-combo-gaveta cp-bloco'}>
        {!lista &&
          cabeca(
            <small>
              {feitas} de {partesOrd.length} entregues
            </small>,
          )}
        {lista ? (
          <div className="cp-lr-partes">
            {partesOrd.map((x) => {
              const est = x.deliveredDate ? 'entregue' : x.id === agoraId ? 'andamento' : 'seguir'
              const ab = x.id === selId
              return (
                <div key={x.id} className={`cp-sub${ab ? ' is-open' : ''}`}>
                  {linhaProj({
                key: x.id,
                sub: true,
                titulo: curto(x.title),
                desc: tipoDe(x.title) || (x.finalLink ? 'arquivos finais' : ''),
                estado: est,
                data: x.deliveredDate ? fmt(x.deliveredDate) : x.dueDate && (daysTo(x.dueDate) ?? 0) >= 0 ? `até ${dm(x.dueDate)}` : '',
                pag: '',
                aberta: ab,
                onClick: () => (ab ? setParteSel('') : escolher(x.id)),
              })}
                  {ab && <div id="cp-combo-det" className="cp-sub-det">{detalhe}</div>}
                </div>
              )
            })}
          </div>
        ) : (
        <div className={`cp-pastas is-combo n${Math.min(partesOrd.length, 4)}`}>
          {partesOrd.map((x) =>
            folder({
              key: x.id,
              title: curto(x.title),
              estado: x.deliveredDate ? 'entregue' : x.id === agoraId ? 'andamento' : 'seguir',
              sub: x.deliveredDate ? [`${fmt(x.deliveredDate)}`, x.finalLink ? 'arquivos finais' : 'concluído'] : x.id === agoraId ? ['em andamento', x.dueDate ? `prazo ${dm(x.dueDate)}` : ''] : ['a seguir', x.dueDate ? `prazo ${dm(x.dueDate)}` : ''],
              sel: x.id === selId,
              label: `${curto(x.title)}: ${x.deliveredDate ? 'entregue' : x.id === agoraId ? 'em andamento' : 'a seguir'}`,
              onClick: () => escolher(x.id),
            }),
          )}
        </div>
        )}
        {!lista && detalhe}
        {orcamentoDe(p)}
      </div>
    )
  }
  const dentroDe = (p: PanelProject) => {
    if (ehCombo(p)) return `${p.parts!.length} projetos`
    const imgs = (p.review ?? []).filter((x) => x.stage !== 'cenas').length
    if (p.finalLink || p.finalFile) return 'arquivos finais'
    return imgs ? `${imgs} ${imgs > 1 ? 'imagens' : 'imagem'}` : 'concluído'
  }
  // menu "imagens": prévia de todas as imagens já feitas (as mais recentes); o resto fica no Drive
  const galeria = (soEntregues = false) => {
    const todos = [...dAll.projects]
    const fotos = todos
      .flatMap((p) => (soEntregues && !p.deliveredDate ? [] : p.review ?? []).filter((x) => x.versions.length && x.status !== 'descartada' && x.stage !== 'cenas').map((x) => ({ s: x, p, v: x.versions[x.versions.length - 1] })))
    // o projeto mais recente primeiro; dentro dele, na ordem do ambiente (sala 1, 2, 3, cozinha 1, 2…)
    const doProjeto = (x: (typeof fotos)[number]) => `${x.p.id}~${x.s.item ?? ''}`
    const recentes = new Map<string, string>()
    for (const x of fotos) if ((x.v.at || '') > (recentes.get(doProjeto(x)) ?? '')) recentes.set(doProjeto(x), x.v.at || '')
    fotos.sort((a, b) => (recentes.get(doProjeto(b)) ?? '').localeCompare(recentes.get(doProjeto(a)) ?? '') || doProjeto(a).localeCompare(doProjeto(b)))
    // entregas que estão no Drive (projeto ou parte do combo), da mais recente para a mais antiga
    type Entrega = { id: string; t: string; q?: string; url: string; pastas?: Record<string, string> }
    const entregas: Entrega[] = todos
      .flatMap((p): Entrega[] =>
        ehCombo(p)
          ? (p.parts ?? []).filter((x) => x.finalLink).map((x) => ({ id: `${p.id}~${x.id}`, t: curto(x.title), q: x.deliveredDate || undefined, url: x.finalLink as string }))
          : p.finalLink
            ? [{ id: p.id, t: p.title, q: p.deliveredDate || undefined, url: p.finalLink, pastas: p.pastas }]
            : [],
      )
      .sort((a, b) => (b.q || '').localeCompare(a.q || ''))
    if (!fotos.length && !entregas.length) return null
    // um cartão por casa/apartamento: pasta do Drive com subpastas vira uma entrada para cada uma.
    // a mesma pasta em duas entregas aparece uma vez só, com a data da própria entrega
    const pastaId = (u: string) => u.match(/folders\/([\w-]+)/)?.[1] ?? u
    const nomeCasa = (n: string) => n.replace(/^\d+\s*[.\-–)]\s*/, '').trim().toLowerCase()
    const nomes = new Map(Object.values(grupos).flat().map((g) => [g.id, nomeCasa(g.nome)]))
    const diretas = new Set(entregas.filter((x) => !grupos[x.url]).map((x) => pastaId(x.url)))
    const casas = entregas.flatMap((x) => {
      const g = grupos[x.url]
      if (!g) return [{ ...x, t: nomes.get(pastaId(x.url)) || x.t, fotos: mini[x.url] ?? [] }]
      return g.filter((y) => !diretas.has(y.id)).map((y) => ({ id: `${x.id}~${y.id}`, t: nomeCasa(y.nome) || x.t, q: x.pastas?.[y.id] ?? x.q, url: `https://drive.google.com/drive/folders/${y.id}`, fotos: y.fotos }))
    }).sort((a, b) => (b.q || '').localeCompare(a.q || ''))
    // número da entrega: 1 é a primeira, a mais recente fica com o maior (não muda quando entra uma nova)
    const datadas = casas.filter((x) => x.q)
    const numero = new Map(datadas.map((x, i) => [x.id, datadas.length - i]))
    // "ver todas no Drive": a pasta geral (a que tem as outras dentro). Sem uma geral, não aparece (cada projeto já tem o seu link)
    const geral = entregas.filter((x) => grupos[x.url]).sort((a, b) => grupos[b.url].length - grupos[a.url].length)[0]
    const drive = geral?.url
    const mostra = fotos.slice(0, celular ? 4 : 8)
    const abrirDaFoto = (p: PanelProject, item?: string) => (ehCombo(p) && item ? abrirParte(`${p.id}~${item}`) : abrir(p.id))
    return (
      <section id="pn-imagens" className="cp-section cp-galeria">
        <h2 className="cp-h">
          <Icon name="image" size={17} /> imagens
          {fotos.length > 0 && <small className="cp-galeria-n">{fotos.length}</small>}
        </h2>
        {mostra.length > 0 && (
        <div className="cp-galeria-grid">
          {mostra.map((x) => (
            <button key={`${x.p.id}-${x.s.id}`} type="button" className="cp-galeria-foto" onClick={() => abrirDaFoto(x.p, x.s.item)} aria-label={`Ver ${x.s.name}`}>
              <img src={x.v.url} alt="" loading="lazy" draggable={false} />
              {!x.p.noMark && !temMarca(x.v) && <Marca w={x.v.w} h={x.v.h} text={markText(d.instagram, d.studio || d.owner)} />}
              <span className="cp-galeria-nome">{x.s.name}</span>
            </button>
          ))}
        </div>
        )}
        {entregas.length > 0 && (
          <ul className="cp-galeria-drive">
            {casas.map((x) => (
              <li key={x.id} className={x.fotos.length ? 'has-fotos' : ''}>
                {x.fotos.length ? (
                  <a className="cp-galeria-thumbs" href={x.url} target="_blank" rel="noreferrer" aria-label={`Ver as imagens de ${x.t} no Drive`}>
                    {x.fotos.slice(0, celular ? 5 : 6).map((u) => (
                      <img key={u} src={miniPequena(u)} alt="" width={64} height={64} decoding="async" draggable={false} referrerPolicy="no-referrer" onError={(e) => trocaMini(e.currentTarget, u)} />
                    ))}
                  </a>
                ) : null}
                <a href={x.url} target="_blank" rel="noreferrer">
                  <i aria-hidden="true">
                    <Icon name="image" size={16} />
                  </i>
                  <span>
                    <b>
                      {numero.has(x.id) && <span className="cp-num">{numero.get(x.id)}.</span>}
                      {x.t}
                    </b>
                    <small>{x.q ? `entregue em ${fmt(x.q)}` : 'arquivos finais'}</small>
                  </span>
                  <em>
                    ver no Drive <i className="cp-seta" aria-hidden="true"><Icon name="arrowRight" size={14} /></i>
                  </em>
                </a>
              </li>
            ))}
          </ul>
        )}
        {drive && casas.length > 1 && (
          <a className="btn small cp-galeria-mais" href={drive} target="_blank" rel="noreferrer">
            <Icon name="folder" size={14} /> ver todas no Drive
          </a>
        )}
      </section>
    )
  }
  // "aprovar imagens": abre o projeto em andamento e vai até as imagens dele
  const irAprovar = (e: React.MouseEvent | null) => {
    if (!temPastas) return to(e, 'imagens')
    e?.preventDefault()
    // celular: as imagens ficam na aba própria
    if (celular) {
      setTab('imagens')
      window.scrollTo({ top: 0 })
      return
    }
    const alvo = d.projects.find((p) => !p.deliveredDate && scenesToReview({ ...d, projects: [p] }) > 0) ?? d.projects.find((p) => !p.deliveredDate)
    if (alvo && alvo.id !== abertaId) abrir(alvo.id)
    setTimeout(() => document.getElementById('pn-bloco-imagens')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 160)
  }
  const pastasGrid = () => (
    <>
      <div className="cp-pastas">
        {d.projects.map((p) => {
          if (p.deliveredDate)
            return folder({ key: p.id, title: p.title, estado: 'entregue', sub: [`${fmt(ehCombo(p) ? ultimaEntrega(p) || p.deliveredDate : p.deliveredDate)}`, dentroDe(p)], sel: abertaId === p.id, novo: novo(p), label: `Abrir a pasta ${p.title}`, onClick: () => abrir(p.id), expanded: abertaId === p.id })
          const agora = p.phases.find((x) => !x.done)
          const nParts = p.parts?.length ?? 0
          const nFeitas = p.parts?.filter((x) => x.deliveredDate).length ?? 0
          const etapa = emEtapa(agora?.name, p)
          const agoraParte = nParts > 1 ? ordemPartes(p).find((x) => !x.deliveredDate) : undefined
          const pct = p.phases.length ? Math.round((p.phases.filter((x) => x.done).length / p.phases.length) * 100) : 0
          const linha2 = agoraParte ? `agora: ${curto(agoraParte.title)}` : p.dueDate ? `prazo ${dm(p.dueDate)}` : `${pct}% pronto`
          return folder({ key: p.id, title: p.title, estado: 'andamento', sub: [nParts > 1 ? `${nFeitas} de ${nParts} entregues` : etapa, linha2], sel: abertaId === p.id, novo: novo(p), label: `${p.title}: em andamento`, onClick: () => abrir(p.id), expanded: abertaId === p.id })
        })}
        {arquivados.map((p) => folder({ key: p.id, title: p.title, estado: 'entregue', sub: [`${fmt(ehCombo(p) ? ultimaEntrega(p) || p.deliveredDate || '' : p.deliveredDate || '')}`, dentroDe(p)], sel: abertaId === p.id, novo: novo(p), label: `Abrir a pasta ${p.title}`, onClick: () => abrir(p.id), expanded: abertaId === p.id }))}
      </div>
      {bloco()}
    </>
  )

  // ===== painel organizado: pastinha (fechada/aberta) com foto ou o desenho padrão, lista de projetos e o cartão "agora"
  // imagem ainda em aprovação que não tem a marca gravada: leva a camada por cima
  const marcaDaFoto = (p: PanelProject, url: string) => {
    const v = !p.noMark && !p.deliveredDate && url ? (p.review ?? []).flatMap((x) => x.versions).find((x) => x.url === url) : undefined
    return v && !temMarca(v) ? <Marca w={v.w} h={v.h} text={markText(d.instagram, d.studio || d.owner)} /> : null
  }
  const fotoDe = (p: PanelProject): string => {
    const raiz = p.id.split('~')[0]
    const esc = p.id.includes('~') ? '' : dAll.capas?.[raiz] ?? ''
    if (esc === 'pasta') return ''
    if (esc) return esc
    // automática: a última imagem enviada; depois as fotos do Drive
    const rev = (p.review ?? [])
      .filter((x) => x.versions.length && x.status !== 'descartada' && x.stage !== 'cenas')
      .map((x) => x.versions[x.versions.length - 1])
      .pop()
    if (rev) return rev.url
    const links = [p.finalLink, ...(p.parts ?? []).map((x) => x.finalLink)].filter(Boolean) as string[]
    for (const l of links) if (mini[l]?.length) return mini[l][0]
    return ''
  }
  // pastinha: um desenho só para todas; aberta = a frente inclina para fora e os papéis aparecem
  const pastinha = (aberta: boolean, grande = false) => (
    <svg className={`cp-pz${aberta ? ' is-open' : ''}${grande ? ' is-grande' : ''}`} viewBox="0 0 64 52" aria-hidden="true">
      <path className="cp-pz-fundo" d="M6 10V6.5A3.5 3.5 0 0 1 9.5 3h13a4 4 0 0 1 3 1.4L28.6 8H54.500a3.5 3.5 0 0 1 3.500 3.500V46a3.500 3.500 0 0 1-3.500 3.500h-45A3.500 3.500 0 0 1 6 46Z" />
      <g className="cp-pz-papel">
        <rect x="11" y={aberta ? 11.5 : 13} width="42" height="32" rx="1.5" />
        {aberta && <path d="M15.500 17h24M15.500 21.500h33" />}
      </g>
      <path className="cp-pz-frente" d={aberta ? 'M4.800 26h54.400a2.800 2.800 0 0 1 2.750 3.350l-3.350 17.300a3.500 3.500 0 0 1-3.450 2.850H8.850a3.500 3.500 0 0 1-3.450-2.850L2.050 29.350A2.800 2.800 0 0 1 4.800 26Z' : 'M9.500 17.500h45A3.500 3.500 0 0 1 58 21v25a3.500 3.500 0 0 1-3.500 3.500h-45A3.500 3.500 0 0 1 6 46V21a3.500 3.500 0 0 1 3.500-3.500Z'} />
    </svg>
  )
  const CHIP: Record<string, [string, string]> = { andamento: ['em andamento', 'clock'], entregue: ['entregue', 'check'], seguir: ['a seguir', 'calendar'] }
  const linhaProj = (o: { key: string; titulo: string; desc: string; estado: 'andamento' | 'entregue' | 'seguir'; data: string; pag: string; pagFalta?: boolean; aberta: boolean; sub?: boolean; novo?: boolean; onClick: () => void }) => (
    <button key={o.key} type="button" className={`cp-lr${o.sub ? ' is-sub' : ''}${o.aberta ? ' is-open' : ''}`} onClick={o.onClick} aria-expanded={o.aberta}>
      {pastinha(o.estado === 'andamento' || o.aberta)}
      <span className="cp-lr-nome">
        <b>
          {o.titulo}
          {o.novo && <em className="cp-lr-novo">novo</em>}
        </b>
        {o.desc && <small>{o.desc}</small>}
      </span>
      <span className={`cp-chip is-${o.estado}`}>
        <Icon name={CHIP[o.estado][1]} size={12} /> {CHIP[o.estado][0]}
      </span>
      <span className="cp-lr-data">{o.data}</span>
      <span className={`cp-lr-pag${o.pagFalta ? ' is-falta' : ''}`}>{o.pag}</span>
      <span className="cp-lr-seta">
        <Icon name="chevronD" size={16} />
      </span>
    </button>
  )
  // teste do passo a passo: já abre o projeto que tem imagens
  useEffect(() => {
    if (celular || !TREINO()) return
    const t = window.setTimeout(() => {
      const p = d.projects.find((x) => !x.deliveredDate && x.review?.length)
      if (p && !document.querySelector('.cpr-treino')) abrir(p.id)
      window.setTimeout(() => document.querySelector('.cpr-treino')?.scrollIntoView({ block: 'center' }), 500)
    }, 300)
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const pagDe = (p: PanelProject): [string, boolean] => {
    const t = p.total ?? 0
    if (!(t > 0) || hide.has('pagamentos')) return ['', false]
    const f = Math.max(0, t - (p.paid ?? 0))
    return f > 0.5 ? [`falta ${money(f)}`, true] : ['quitado', false]
  }
  const listaProjetos = () => {
    const vivos = d.projects.filter((p) => !p.deliveredDate)
    const feitos = [...d.projects.filter((p) => p.deliveredDate), ...arquivados].sort((a, b) => (b.deliveredDate ?? '').localeCompare(a.deliveredDate ?? ''))
    const todosP = [...vivos, ...feitos]
    return (
      <section id="pn-projetos" className="cp-nv-sec">
        <p className="cp-nv-lbl">
          {todosP.length > 1 ? <>seus projetos <span>· {todosP.length}</span></> : 'seu projeto'}
        </p>
        <div className="cp-lr-cab" aria-hidden="true">
          <span />
          <span>projeto</span>
          <span>situação</span>
          <span>data</span>
          <span>pagamento</span>
          <span />
        </div>
        <div className="cp-lista">
          {todosP.map((p) => {
            const combo = ehCombo(p)
            const nF = p.parts?.filter((x) => x.deliveredDate).length ?? 0
            const est = p.deliveredDate ? 'entregue' : 'andamento'
            const [pag, pf] = pagDe(p)
            const desc = combo ? `${nF} de ${p.parts!.length} entregues` : p.deliveredDate ? dentroDe(p) : p.phases.length > 4 ? `${p.phases.filter((x) => x.done).length} de ${p.phases.length} etapas prontas` : emEtapa(p.phases.find((x) => !x.done)?.name, p)
            const data = p.deliveredDate ? fmt(ehCombo(p) ? ultimaEntrega(p) || p.deliveredDate : p.deliveredDate) : p.dueDate && (daysTo(p.dueDate) ?? 0) >= 0 ? `até ${dm(p.dueDate)}` : ''
            const ab = abertaId === p.id
            return (
              <div key={p.id} className={`cp-lr-item${ab ? ' is-open' : ''}`}>
                {linhaProj({ key: p.id, titulo: p.title, desc, estado: est, data, pag, pagFalta: pf, aberta: ab, novo: novo(p), onClick: () => (ab ? (fecharBloco(), (history.state as { pnBloco?: boolean } | null)?.pnBloco && history.back()) : abrir(p.id)) })}
                {ab && bloco(true)}
              </div>
            )
          })}
        </div>
      </section>
    )
  }
  // hora do pagamento final: o que falta e o que acontece depois (paga, a profissional confirma, o link aparece sozinho)
  const alvoPagar = (() => {
    if (hide.has('pagamentos')) return null
    for (const p of d.projects) {
      if (!fasePagar(p)) continue
      const abertos = (p.payments ?? []).filter((x) => !x.paid && canPay(p, x))
      const x = abertos.find((y) => !emConferencia(y)) ?? abertos[0]
      if (x) return { p, x: { ...x, project: p.title }, conf: emConferencia(x) }
    }
    return null
  })()
  const pagarCard = () => {
    if (!alvoPagar) return null
    const { p, x, conf } = alvoPagar
    const quem = (d.owner || d.studio || '').split(' ')[0] || 'a profissional'
    const passos = ['você paga', `${quem} confirma`, 'o link aparece aqui']
    const agora = conf ? 1 : 0
    return (
      <section className="cp-pagar" aria-label="Pagamento final">
        <div className="cp-pagar-txt">
          <small>{p.title}</small>
          <h2>{conf ? 'pagamento em conferência' : 'tudo aprovado, falta só o pagamento'}</h2>
          <p>
            {(p.payments ?? []).filter((y) => !y.paid).length > 1 ? 'Assim que todas as parcelas estiverem pagas e confirmadas' : conf ? `Assim que ${quem} confirmar o pagamento` : `Assim que você pagar e ${quem} confirmar`}, o link dos arquivos finais aparece aqui <b>automaticamente</b>.
          </p>
        </div>
        <div className="cp-pagar-acao">
          <strong>{money(x.amount)}</strong>
          {d.pix && (
            <button type="button" className={`btn${conf ? '' : ' primary'}`} onClick={() => setPayPix(x)}>
              <Icon name={conf ? 'clock' : 'wallet'} size={15} /> {conf ? 'ver o aviso' : 'pagar com Pix'}
            </button>
          )}
        </div>
        <ol className="cp-pagar-passos">
          {passos.map((t, i) => (
            <li key={t} className={i < agora ? 'is-feito' : i === agora ? 'is-agora' : ''}>
              <i>{i < agora ? <Icon name="check" size={12} /> : i === 2 ? <Icon name="download" size={12} /> : i + 1}</i>
              <span>{t}</span>
            </li>
          ))}
        </ol>
      </section>
    )
  }
  const agoraCard = () => {
    const p = d.projects.find((x) => !x.deliveredDate)
    if (!p) return null
    const combo = ehCombo(p)
    const parte = combo ? ordemPartes(p).find((x) => !x.deliveredDate) : undefined
    const titulo = parte ? curto(parte.title) : p.title
    const desc = parte ? [tipoDe(parte.title), `parte do ${p.title}`].filter(Boolean).join(' · ') : p.phases.length && !hide.has('etapas') ? `${p.phases.filter((x) => x.done).length} de ${p.phases.length} etapas prontas` : 'projeto em andamento'
    const foto = parte ? fotoDe({ ...p, id: `${p.id}~${parte.id}`, review: (p.review ?? []).filter((x) => x.item === parte.id), parts: undefined, finalLink: undefined }) : fotoDe(p)
    // a capa é do painel todo (fica no topo): aqui só entra foto deste projeto
    const capa = foto
    const fases = p.phases
    const iAgora = fases.findIndex((x) => !x.done)
    // prazo que já passou não aparece (fica "a combinar")
    const prazoP = [parte?.dueDate, p.dueDate].find((x) => x && (daysTo(x) ?? 0) >= 0)
    const t = p.total ?? 0
    const faltaP = Math.max(0, t - (p.paid ?? 0))
    const nRev = scenesToReview({ ...d, projects: [p] })
    const payP = nextPay && !alvoPagar && (p.payments ?? []).includes(nextPay) ? nextPay : undefined
    return (
      <section className="cp-nv-sec">
        <p className="cp-nv-lbl">agora</p>
        <div className={`cp-agora${capa || !d.cover ? '' : ' sem-foto'}`}>
          {!capa && !d.cover && <div className="cp-agora-foto is-pasta">{pastinha(true, true)}</div>}
          {capa && (
            <div className="cp-agora-foto">
              <img src={capa} alt="" decoding="async" draggable={false} referrerPolicy="no-referrer" />
              {marcaDaFoto(p, capa)}
            </div>
          )}
          <div className="cp-agora-txt">
            <div className="cp-agora-cab">
              <span>
                <b>{titulo}</b>
                <small>{desc}</small>
              </span>
              <span className="cp-chip is-andamento">
                <Icon name="clock" size={12} /> {fases.length > 4 ? 'em andamento' : emEtapa(fases[iAgora]?.name, p)}
              </span>
            </div>
            {fases.length > 0 && !hide.has('etapas') && (
              <ol className={`cp-passos${fases.length > 4 ? ' is-muitos' : ''}`} style={{ ['--n' as string]: fases.length }}>
                {fases.map((f, i) => (
                  <li key={i} className={f.done ? 'is-feito' : i === iAgora ? 'is-agora' : ''}>
                    <i />
                    <b>{curto(f.name).replace(/ & /g, ' e ')}</b>
                    <small>{f.done ? 'pronto' : i === iAgora ? 'agora' : f.due ? `até ${dm(f.due)}` : ''}</small>
                  </li>
                ))}
              </ol>
            )}
            {fases.length > 4 && !hide.has('etapas') && (
              <p className="cp-passos-txt">
                <b>{fases[iAgora]?.name ?? 'tudo pronto'}</b>
                <small>{iAgora < 0 ? 'pronto' : 'agora'}</small>
              </p>
            )}
            <dl className="cp-agora-dados">
              <div>
                <dt>fica pronto</dt>
                <dd>{prazoP ? fmt(prazoP) : 'a combinar'}</dd>
              </div>
              <div>
                <dt>imagens</dt>
                <dd>{nRev ? `${nRev} a aprovar` : (p.review ?? []).some((x) => x.versions.length && (!parte || x.item === parte.id)) ? 'em dia' : 'em breve'}</dd>
              </div>
              {t > 0 && !hide.has('pagamentos') && (
                <div>
                  <dt>falta pagar</dt>
                  <dd>{faltaP > 0.5 ? money(faltaP) : 'nada'}</dd>
                </div>
              )}
            </dl>
            <p className="cp-prazo-nota">{PRAZO_NOTA}</p>
            <div className="cp-agora-acoes">
              {nRev > 0 ? (
                <button type="button" className="btn primary" onClick={() => irAprovar(null)}>
                  <Icon name="image" size={15} /> ver e aprovar
                </button>
              ) : payP && d.pix && canPay(p, payP) ? (
                <button type="button" className="btn primary" onClick={() => setPayPix({ ...payP, project: p.title })}>
                  <Icon name="wallet" size={15} /> pagar com Pix
                </button>
              ) : null}
              <button type="button" className={`btn${nRev > 0 || (payP && d.pix && canPay(p, payP)) ? '' : ' primary'}`} onClick={() => (abertaId === p.id ? rolarAoBloco() : abrir(p.id))}>
                ver detalhes
              </button>
            </div>
          </div>
        </div>
      </section>
    )
  }
  // o que precisa da cliente e o que você deixou para ela: contrato, briefing, próximo encontro e recado
  const avisos = () => {
    const fazer = hide.has('fazer') ? [] : [
      ...toSign.map((k) => ({ id: k.id, icon: 'pen', b: 'assinar o contrato', s: 'leva uns 2 minutos', href: k.signLink, cta: 'ler e assinar' })),
      ...toAnswer.map((b) => ({ id: b.id, icon: 'clip', b: 'responder o briefing', s: 'pode pular o que não souber', href: b.link, cta: 'responder' })),
    ]
    if (!fazer.length && !d.next && !d.message) return null
    return (
      <section className="cp-nv-sec cp-avisos">
        {fazer.map((x) => (
          <a key={x.id} className="cp-aviso is-fazer" href={x.href}>
            <Icon name={x.icon} size={18} />
            <span>
              <b>{x.b}</b>
              <small>{x.s}</small>
            </span>
            <em>{x.cta}</em>
          </a>
        ))}
        {d.next && (d.next.date || d.next.text) && (
          <p className="cp-aviso">
            <Icon name="calendar" size={18} />
            <span>
              <b>{d.next.text || 'próximo encontro'}</b>
              <small>{[d.next.text ? 'próximo encontro' : '', d.next.date ? fmt(d.next.date) : 'a combinar', nextDays === 0 ? 'hoje' : nextDays === 1 ? 'amanhã' : ''].filter(Boolean).join(' · ')}</small>
            </span>
          </p>
        )}
        {d.message && (
          <p className="cp-aviso">
            <Icon name="chat" size={18} />
            <span>{d.message}</span>
          </p>
        )}
      </section>
    )
  }
  // capa geral do painel: junto do cabeçalho, sem parecer foto de um projeto
  const topoFino = () =>
    d.cover ? (
      <div className="cp-topo-capa">
        {topoNome()}
        <div className="cp-capa-geral">
          {d.coverPos?.fit && <img className="ph-backdrop" src={d.cover} alt="" aria-hidden />}
          <img src={d.cover} alt="" decoding="async" draggable={false} style={coverStyle(d.coverPos)} onError={(e) => e.currentTarget.parentElement?.style.setProperty('display', 'none')} />
        </div>
      </div>
    ) : (
      topoNome()
    )
  const topoNome = () => (
    <header id="pn-topo" className="cp-nv-topo">
      <span className="cp-iniciais" aria-hidden="true">
        {iniciais(d.clientFull || d.client)}
      </span>
      <span className="cp-nv-oi">
        <h1>{d.client ? <span className="cp-oi">Oi, <span className="cp-who">{d.client}!</span></span> : 'Seu painel'}</h1>
        <small>
          {d.greeting ? `${d.greeting} · ` : `seu painel${d.studio ? ` com ${d.studio}` : ''} · `}{celular ? 'atualizado ' : 'atualizado em '}{new Date(d.updatedAt).toLocaleDateString('pt-BR', celular ? { day: '2-digit', month: '2-digit' } : undefined)}
        </small>
      </span>
      {!celular && !hide.has('recado') && (
        <button type="button" className="btn cp-nv-falar" onClick={() => setChat(true)}>
          <Icon name="chat" size={15} /> falar com {d.owner || d.studio}
        </button>
      )}
    </header>
  )

  // orçamento: janela flutuante por cima do painel, no computador e no celular
  const telaOrc = () =>
    orc &&
    layer(
      <OrcamentoFlutuante
        p={orc}
        owner={owner}
        onClose={() => setOrc(null)}
        onDuvida={() => {
          setOrc(null)
          if (celular) (setTab('falar'), window.scrollTo({ top: 0 }))
          else setChat(true)
        }}
      />,
    )

  // computador: faixa fixa (opção 1, escura) que aparece quando o topo sai da tela, na largura do layout
  const [faixaPos, setFaixaPos] = useState<{ left: number; width: number } | null>(null)
  useEffect(() => {
    if (!stuck || celular) return
    const medir = () => {
      const g = (document.querySelector('.cp .cp-nv-grid') ?? document.querySelector('.cp .cp-grid')) as HTMLElement | null
      if (!g) return setFaixaPos(null)
      const r = g.getBoundingClientRect()
      setFaixaPos({ left: Math.round(r.left), width: Math.round(r.width) })
    }
    medir()
    window.addEventListener('resize', medir)
    return () => window.removeEventListener('resize', medir)
  }, [stuck, celular])
  const faixa = () => {
    if (!main) return null
    const combo = (main.parts?.length ?? 0) > 1 ? main.parts! : null
    const feitas = combo?.filter((x) => x.deliveredDate).length ?? 0
    const tudo = d.projects.every((p) => p.deliveredDate)
    const falta = Math.max(0, payTotal - payPaid)
    const quem = (d.owner || d.studio || '').split(' ')[0]
    const curto = (t: string) => (t.includes('|') ? t.split('|').pop()!.trim() : t)
    const titulo = tudo ? 'tudo entregue' : `${curto(parteAgora?.title ?? main.title)} · ${emEtapa(mNow?.name, main)}`
    const finais = d.projects.map((p) => p.finalLink).find(Boolean)
    const botao =
      toReview > 0 ? (
        <a className="cp-stick-btn" href="#pn-imagens" onClick={(e) => irAprovar(e)}>
          aprovar {toReview === 1 ? '1 imagem' : `${toReview} imagens`}
        </a>
      ) : nextPay && d.pix ? (
        <button type="button" className="cp-stick-btn" onClick={() => setPayPix(nextPay)}>
          pagar com Pix
        </button>
      ) : tudo && falta < 0.5 && finais ? (
        <a className="cp-stick-btn" href={finais} target="_blank" rel="noreferrer">
          baixar arquivos
        </a>
      ) : !hide.has('recado') ? (
        <button type="button" className="cp-stick-btn is-falar" onClick={() => setChat(true)}>
          falar com {quem}
        </button>
      ) : d.phone ? (
        <a className="cp-stick-btn is-falar" href={whatsappLink(d.phone, 'Oi! Estou vendo o meu painel do projeto.')} target="_blank" rel="noreferrer">
          falar com {quem}
        </a>
      ) : null
    return (
      <div className="cp-stick" role="status" style={faixaPos ? { left: faixaPos.left, width: faixaPos.width } : undefined}>
        <Avatar d={d} />
        <span className="cp-stick-proj">
          <b>{titulo}</b>
          {!tudo && main.phases.length > 0 && (
            <span className="cp-stick-linha">
              <span className="cp-stick-etapas" aria-hidden="true">
                {main.phases.map((x, i) => (
                  <i key={i} className={x.done ? 'is-done' : x === mNow ? 'is-now' : ''} />
                ))}
              </span>
              <em>{Math.round((main.phases.filter((x) => x.done).length / main.phases.length) * 100)}%</em>
            </span>
          )}
        </span>
        {combo && !tudo && (
          <span className="cp-stick-item">
            <small>combo</small>
            <b>
              {feitas} de {combo.length} entregues
            </b>
          </span>
        )}
        {showPay && !hide.has('pagamentos') && falta >= 0.5 && (
          <span className="cp-stick-item">
            <small>falta</small>
            <b>{money(falta)}</b>
          </span>
        )}
        {botao}
      </div>
    )
  }

  const paySection = showPay && !hide.has('pagamentos') && (
            <section id="pn-pagamentos" className="cp-section">
              <h2 className="cp-h">
                <Icon name="wallet" size={17} /> pagamentos
              </h2>
              {d.projects
                .filter((p) => p.payments?.length)
                .map((p) => (
                  <div key={p.id} className="cp-card">
                    {(d.projects.length > 1 || temPastas) && <p className="cp-card-title">{p.title}</p>}
                    {typeof p.total === 'number' && p.total > 0 && (
                      <div className="cp-fin">
                        <dl className="cp-fin-grid">
                          <div>
                            <dt>pago</dt>
                            <dd>{money(p.paid ?? 0)}</dd>
                          </div>
                          <div>
                            <dt>falta</dt>
                            <dd>{money(Math.max(0, p.total - (p.paid ?? 0)))}</dd>
                          </div>
                        </dl>
                        <div className="cp-bar is-big">
                          <i style={{ width: `${Math.min(100, Math.round(((p.paid ?? 0) / p.total) * 100))}%` }} />
                        </div>
                        {(() => {
                          // orçamento diferente do total: mostra a conta (orçamento + adicionais = total)
                          const base = p.quote?.total
                          if (typeof base !== 'number' || typeof p.quote?.parte === 'number' || Math.abs(base - p.total) < 0.5)
                            return (
                              <p className="cp-fin-conta">
                                <b>total</b>
                                <em>
                                  <b>{money(p.total)}</b>
                                </em>
                              </p>
                            )
                          return (
                            <p className="cp-fin-conta">
                              <span>orçamento</span>
                              <em>{money(base)}</em>
                              {ajustesDoOrcamento(p, base, p.total).map((x, i) => (
                                <Fragment key={i}>
                                  <span>{x.nome === 'adicional' && x.sub ? `adicional · ${x.sub.split(' · ')[0]}` : x.nome}</span>
                                  <em>
                                    {x.sinal} {money(x.valor)}
                                  </em>
                                </Fragment>
                              ))}
                              <b>total</b>
                              <em>
                                <b>{money(p.total)}</b>
                              </em>
                            </p>
                          )
                        })()}
                        {p.discount ? (
                          <p className="cp-fin-save">
                            <Icon name="gift" size={14} /> <span>
                              você economizou <b>{money(p.discount)}</b>
                            </span>
                          </p>
                        ) : null}
                      </div>
                    )}
                    <ul className="cp-pays">
                      {(p.payments ?? []).map((x, i) => {
                        // só é atraso quando já dá para pagar
                        const conf = emConferencia(x)
                        const late = !x.paid && !conf && canPay(p, x) && x.due && daysTo(x.due)! < 0
                        return (
                          <li key={i} className={x.paid ? 'is-paid' : late ? 'is-late' : ''}>
                            <span className="cp-pay-ico">
                              <Icon name={x.paid ? 'check' : late ? 'alert' : 'clock'} size={14} />
                            </span>
                            <span className="grow">
                              <b>{x.description.split('|')[0].trim()}</b>
                              {x.description.includes('|') && <small>{x.description.split('|').slice(1).join(' · ').trim()}</small>}
                              <small>{x.paid ? `pago${x.paidDate ? ` em ${fmt(x.paidDate)}` : ''}` : conf ? 'você avisou que pagou · em conferência' : !canPay(p, x) ? 'ao aprovar a versão final' : x.due ? `${late ? 'venceu' : 'vence'} em ${fmt(x.due)}` : x.when}</small>
                            </span>
                            <span className="cp-pay-val">{money(x.amount)}</span>
                            {!x.paid && d.pix && canPay(p, x) && (
                              <button type="button" className="btn small cp-pay-pix" onClick={() => setPayPix({ ...x, project: p.title })}>
                                <Icon name={conf ? 'clock' : 'wallet'} size={13} /> {conf ? 'ver o aviso' : 'pagar com Pix'}
                              </button>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                ))}
              {temPastas && celular &&
                (() => {
                  // os outros projetos (no computador a lista ao lado já mostra o pagamento de cada um)
                  const lin = dAll.projects.filter((p) => typeof p.total === 'number' && p.total > 0 && !d.projects.some((x) => x.id === p.id && x.payments?.length))
                  if (!lin.length) return null
                  return (
                    <div className="cp-card cp-pay-resumo">
                      <ul>
                        {lin.map((p) => {
                          const falta = Math.max(0, (p.total ?? 0) - (p.paid ?? 0))
                          return (
                            <li key={p.id}>
                              <span>
                                <b>{p.title}</b>
                              </span>
                              {/* sem somar o que a cliente já investiu: quitado fica só "quitado" */}
                              <em className={falta > 0.5 ? '' : 'is-ok'}>{falta > 0.5 ? `falta ${money(falta)}` : 'quitado'}</em>
                              <i className={falta > 0.5 ? 'is-falta' : 'is-ok'} aria-hidden="true">
                                <Icon name={falta > 0.5 ? 'clock' : 'check'} size={13} />
                              </i>
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  )
                })()}
            </section>
          )
  // o que falta assinar ou responder já está nos avisos do topo: aqui ficam só os outros
  const avisado = layoutNovo && !hide.has('fazer')
  const contratosDoc = avisado ? d.contracts.filter((k) => !toSign.some((x) => x.id === k.id)) : d.contracts
  const briefingsDoc = avisado ? d.briefings.filter((b) => !toAnswer.some((x) => x.id === b.id)) : d.briefings
  const docsSection = (docsCount > 0 || contratosDoc.length > 0 || briefingsDoc.length > 0 || d.quotes.length > 0) && !hide.has('documentos') && (
            <section id="pn-documentos" className="cp-section">
              <h2 className="cp-h">
                <Icon name="file" size={17} /> documentos
              </h2>
              <div className="cp-docs">
                {contratosDoc.map((k) => (
                  <div key={k.id} className={`cp-doc ${k.sign ? 'is-ok' : 'is-todo'}`}>
                    <span className="cp-doc-ico">
                      <Icon name={k.sign ? 'check' : 'pen'} size={18} />
                    </span>
                    <b>{k.title}</b>
                    <small>{k.sign ? `assinado em ${fmt(k.sign.at)}` : 'contrato para assinar'}</small>
                    {!k.sign && k.signLink ? (
                      <a className="btn small primary" href={k.signLink}>
                        ler e assinar
                      </a>
                    ) : (
                      <button className="btn small" onClick={() => open({ title: k.title, node: <ContractDoc s={s} body={k.body} html={k.html} letterhead={k.letterhead} pdfPages={k.pdfPages} clientName={d.clientFull} exclusive={k.exclusive} signed={k.sign} ownerSigned={k.ownerSign} />, w: PAGE.a4[0], h: PAGE.a4[1], file: `Contrato - ${k.title}.pdf`, flow: true })}>
                        <Icon name="eye" size={14} /> ver
                      </button>
                    )}
                  </div>
                ))}
                {briefingsDoc.map((b) => (
                  <div key={b.id} className={`cp-doc ${b.answered ? 'is-ok' : 'is-todo'}`}>
                    <span className="cp-doc-ico">
                      <Icon name={b.answered ? 'check' : 'clip'} size={18} />
                    </span>
                    <b>{b.title}</b>
                    <small>{b.answered ? `briefing respondido em ${fmt(b.answeredAt)}` : 'briefing esperando as suas respostas'}</small>
                    {b.answered ? (
                      <button className="btn small" onClick={() => open({ title: b.title, node: <BriefingSheetDoc s={s} tpl={{ name: b.title, sections: b.sections ?? [], questions: b.questions ?? [] }} client={d.clientFull} answers={b.answers ?? {}} />, w: PAGE.a4[0], h: PAGE.a4[1], file: `Briefing - ${b.title}.pdf` })}>
                        <Icon name="eye" size={14} /> ver
                      </button>
                    ) : (
                      b.link && (
                        <a className="btn small primary" href={b.link}>
                          responder
                        </a>
                      )
                    )}
                  </div>
                ))}
                {d.docs.map((x) => (
                  <div key={x.id} className="cp-doc">
                    <span className="cp-doc-ico">
                      <Icon name={x.kind === 'obra' ? WORK_KINDS[x.work?.kind ?? 'memorial'].icon : x.kind === 'placa' ? 'hardhat' : x.kind === 'apresentacao' ? 'layers' : x.kind === 'briefing' ? 'clip' : 'ruler'} size={18} />
                    </span>
                    <b>{x.title}</b>
                    <small>atualizado em {fmt(x.updatedAt)}</small>
                    <button className="btn small" onClick={() => openDoc(x)}>
                      <Icon name="eye" size={14} /> ver
                    </button>
                  </div>
                ))}
                {d.files.map((f) => (
                  <div key={f.id} className="cp-doc">
                    <span className="cp-doc-ico">
                      <Icon name={f.type?.startsWith('image/') ? 'image' : 'file'} size={18} />
                    </span>
                    <b>{f.name}</b>
                    <small>
                      {fmt(f.at)}
                      {f.size ? ` · ${size(f.size)}` : ''}
                    </small>
                    <a className="btn small" href={f.url} target="_blank" rel="noreferrer" download={f.url.startsWith('data:') ? f.name : undefined}>
                      <Icon name="download" size={14} /> abrir
                    </a>
                  </div>
                ))}
                {d.quotes.map((q) => (
                  <div key={q.id} className="cp-doc">
                    <span className="cp-doc-ico">
                      <Icon name="wallet" size={18} />
                    </span>
                    <b>{q.title || 'proposta'}</b>
                    <small>
                      proposta {q.number ? `nº ${q.number} · ` : ''}
                      {q.status}
                    </small>
                    <span className="cp-doc-val">{money(q.total)}</span>
                    {q.share && (
                      <a className={`btn small ${q.open ? 'primary' : ''}`} href={`${location.pathname}#/proposta/${(owner && shortCode(owner, q.share)) || q.share}`} target={preview ? '_blank' : undefined} rel="noreferrer">
                        {q.open ? 'ver e aprovar' : 'ver proposta'}
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </section>
          )
  const linksSection = (d.links ?? []).length > 0 && !hide.has('links') && (
            <section id="pn-links" className="cp-section">
              <h2 className="cp-h">
                <Icon name="link" size={17} /> links do projeto
              </h2>
              <div className="pn-link-cards">
                {(d.links ?? []).map((l, i) => (
                  <a key={i} className="pn-link-card" href={l.url} target="_blank" rel="noreferrer">
                    <span className="pn-ico">
                      <Icon name={linkIcon(l.url)} size={16} />
                    </span>
                    <span className="grow">
                      <b>{l.label}</b>
                      <small>{l.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}</small>
                    </span>
                    <Icon name="arrowRight" size={15} />
                  </a>
                ))}
              </div>
            </section>
          )
  const pastaArquivos = pasta && d.projects[0] && (
            <section className="cp-section">
              <h2 className="cp-h">
                <Icon name="link" size={17} /> arquivos e links
              </h2>
              <div className="cp-arqs">
                {final0 ? (
                  <a className="cp-arq" href={final0} target="_blank" rel="noreferrer">
                    <Icon name="download" size={16} />
                    <span>
                      <b>arquivos finais</b>
                      <small>{/drive\.google|docs\.google/.test(final0) ? 'pasta no Google Drive' : 'abrir para baixar'}</small>
                    </span>
                  </a>
                ) : d.projects[0].finalFile ? (
                  <a className="cp-arq" href={d.projects[0].finalFile.url} target="_blank" rel="noreferrer" download>
                    <Icon name="download" size={16} />
                    <span>
                      <b>arquivos finais</b>
                      <small>{d.projects[0].finalFile.name}</small>
                    </span>
                  </a>
                ) : (
                  <div className="cp-arq is-vazio">
                    <Icon name={d.projects[0].finalSent ? 'whatsapp' : 'download'} size={16} />
                    <span>
                      <b>arquivos finais</b>
                      <small>{d.projects[0].finalSent ? `enviados pelo WhatsApp em ${fmt(d.projects[0].finalSent)}` : wait0 ? 'liberados depois do pagamento' : 'chegam aqui na entrega'}</small>
                    </span>
                  </div>
                )}
                {d.projects[0].filesLink && (
                  <a className="cp-arq" href={d.projects[0].filesLink} target="_blank" rel="noreferrer">
                    <Icon name="folder" size={16} />
                    <span>
                      <b>arquivos do projeto</b>
                      <small>o que foi enviado para começar</small>
                    </span>
                  </a>
                )}
                <QuoteCard p={d.projects[0]} onOpen={setOrc} />
              </div>
            </section>
          )



  // ===== celular: telas separadas (início, imagens, pagamentos, falar), sem rolar tudo numa página só =====
  // topo (capa, oi, %) e cartões de resumo: iguais no computador e no celular
  const topoHero = () => (
    <>
      <header id="pn-topo" className={`cp-hero ${d.cover ? 'has-cover' : ''}`}>
        {d.cover && (
          <div className="cp-cover">
            {d.coverPos?.fit && <img className="ph-backdrop" src={d.cover} alt="" aria-hidden />}
            <img src={d.cover} alt="Capa do projeto" style={coverStyle(d.coverPos)} />
          </div>
        )}
        <div className="cp-hero-text">
          <div className="cp-brand">
            {/* a foto da profissional já fica em "fale comigo": aqui vão as iniciais da cliente */}
            <span className="cp-iniciais" aria-hidden="true">
              {iniciais(d.clientFull || d.client)}
            </span>
            <span>
              <b>seu painel</b>
              <small>
                {d.studio ? `${d.studio} · ` : ''}atualizado em {new Date(d.updatedAt).toLocaleDateString('pt-BR')}
              </small>
            </span>
          </div>
          <h1>{d.client ? <span className="cp-oi">Oi, <span className="cp-who">{d.client}!</span></span> : 'Seu painel'}</h1>
          <p>{d.greeting || 'Tudo do seu projeto num lugar só, sempre atualizado.'}</p>
          {d.next && (
            <p className="cp-next">
              <span className="cp-next-ico">
                <Icon name="calendar" size={15} />
              </span>
              <span>
                <small>próximo encontro{d.next.date ? ` · ${fmt(d.next.date)}${nextDays !== null && nextDays >= 0 && nextDays <= 7 ? ` (${nextDays === 0 ? 'hoje' : nextDays === 1 ? 'amanhã' : `em ${nextDays} dias`})` : ''}` : ''}</small>
                <b>{d.next.text || 'a combinar'}</b>
              </span>
            </p>
          )}
          {d.message && (
            <p className="cp-message">
              <Icon name="chat" size={15} /> {d.message}
            </p>
          )}
        </div>
        {main && (
          <div className="cp-prog">
            <div className="cp-ring" style={{ ['--p' as string]: mPct }} aria-label={`${mPct}% do projeto concluído`}>
              <div>
                <b>{mPct}%</b>
                <small>{main.deliveredDate ? 'entregue' : 'concluído'}</small>
              </div>
            </div>
            {main.phases.length > 0 && (
              <span className="cp-prog-txt">
                <b>{mDone} de {main.phases.length}</b>
                <small>etapas prontas</small>
              </span>
            )}
          </div>
        )}
      </header>
    </>
  )
  const resumoTiles = () => (
    <>
      {main && !hide.has('resumo') && (
        <div className="cp-glance">
          <div className="cp-tile">
            <span className="cp-tile-ico">
              <Icon name="layers" size={18} />
            </span>
            <small>{main.deliveredDate ? 'situação' : 'etapa de agora'}</small>
            <b>{main.deliveredDate ? 'projeto entregue' : mNow?.name ?? main.status}</b>
            {main.phases.length > 0 && <em>{mDone} de {main.phases.length} {main.phases.length === 1 ? 'etapa pronta' : 'etapas prontas'}</em>}
          </div>
          <div className="cp-tile">
            <span className="cp-tile-ico">
              <Icon name="calendar" size={18} />
            </span>
            <small>{main.deliveredDate ? 'entregue em' : 'fica pronto em'}</small>
            <b>{main.deliveredDate ? fmt(main.deliveredDate) : prazo ? fmt(prazo) : 'a combinar'}</b>
            {days !== null && <em>{inDays(days)}</em>}
          </div>
          {showPay && (
            <div className="cp-tile">
              <span className="cp-tile-ico">
                <Icon name="wallet" size={18} />
              </span>
              <small>{d.projects.filter((p) => p.payments?.length).length > 1 ? 'pagamentos · todos os projetos' : 'pagamentos'}</small>
              <b>
                {money(payPaid)} <span>de {money(payTotal)}</span>
              </b>
              {payTotal > 0 && (
                <div className="cp-bar" aria-hidden>
                  <i style={{ width: `${Math.min(100, Math.round((payPaid / payTotal) * 100))}%` }} />
                </div>
              )}
              <em>{nextPay ? `próximo: ${money(nextPay.amount)}${nextPay.due ? ` em ${fmt(nextPay.due)}` : ` ${nextPay.when}`}` : conferindo ? 'pagamento em conferência' : payPaid < payTotal - 0.5 ? 'o restante ao aprovar, antes dos arquivos finais' : 'tudo pago'}</em>
            </div>
          )}
          <div className="cp-tile">
            <span className="cp-tile-ico">
              <Icon name="file" size={18} />
            </span>
            <small>documentos</small>
            <b>{docsCount + d.contracts.length + d.briefings.length}</b>
            <em>{toSign.length ? `${toSign.length} para assinar` : 'tudo em dia'}</em>
          </div>
        </div>
      )}
    </>
  )
  if (celular) {
    const ir = (t: Tab) => {
      setTab(t)
      window.scrollTo({ top: 0 })
    }
    // o que a cliente precisa fazer primeiro
    const pend = d.projects.filter((p) => !p.deliveredDate).flatMap((p) => {
      const all = p.review ?? []
      const temRender = all.some((x) => (x.stage ?? 'renders') === 'renders' && x.versions.length)
      return all.filter((x) => x.status === 'enviada' && x.versions.length && !(temRender && x.stage === 'cenas')).map((x) => ({ s: x, p }))
    })
    const prazoResp = pend.map((x) => x.s.due).filter(Boolean).sort()[0]
    const vivas = d.projects.flatMap((p) => (p.review ?? []).filter((x) => x.versions.length && x.status !== 'descartada' && x.stage !== 'cenas').map((x) => ({ s: x, p })))
    const ultima = [...vivas, ...[...arquivados, ...partes].flatMap((p) => (p.review ?? []).filter((x) => x.versions.length && x.stage !== 'cenas').map((x) => ({ s: x, p })))].sort((a, b) => (b.s.versions[b.s.versions.length - 1].at || '').localeCompare(a.s.versions[a.s.versions.length - 1].at || ''))[0]
    const foto = (x: { s: NonNullable<PanelProject['review']>[number]; p: PanelProject }) => {
      const v = x.s.versions[x.s.versions.length - 1]
      return (
        <span className="cm-foto" style={v.w && v.h ? { aspectRatio: `${v.w} / ${v.h}` } : undefined}>
          <img src={v.url} alt={x.s.name} draggable={false} />
          {!x.p.noMark && !temMarca(v) && <Marca w={v.w} h={v.h} text={markText(d.instagram, d.studio || d.owner)} />}
        </span>
      )
    }
    const combo = main && !main.deliveredDate && (main.parts?.length ?? 0) > 1 ? main.parts! : null
    const selo = pasta
      ? ''
      : main?.deliveredDate && !combo
          ? `entregue ${dm(main.deliveredDate)}`
          : days === null
            ? ''
            : days === 0
              ? 'entrega hoje'
              : days === 1
                ? 'entrega amanhã'
                : `entrega ${dm(prazo)}`
    const vivasImg = d.projects.some((p) => !p.deliveredDate && (p.review ?? []).some((x) => x.versions.length && x.status !== 'descartada'))
    const falta = Math.max(0, payTotal - payPaid)
    const temImagens = nav[0].show
    const temPag = showPay && !hide.has('pagamentos')
    const temFalar = !hide.has('recado') || !!d.phone
    const barra = (p: PanelProject) => {
      const agora = p.phases.find((x) => !x.done)
      return p.phases.length > 0 ? (
        <span className="cm-etapas" aria-label={`${p.phases.filter((x) => x.done).length} de ${p.phases.length} etapas`}>
          {p.phases.map((x, i) => (
            <i key={i} className={p.deliveredDate || x.done ? 'is-done' : x === agora ? 'is-now' : ''} />
          ))}
        </span>
      ) : null
    }
    const chipDe = (p: PanelProject): [string, string] => {
      if (p.deliveredDate) return [`entregue ${dm(p.deliveredDate)}`, 'is-ok']
      if ((p.review ?? []).some((x) => x.status === 'enviada' && x.versions.length)) return ['para aprovar', 'is-now']
      const agora = p.phases.find((x) => !x.done)
      return [emEtapa(agora?.name, p), 'is-now']
    }
    const docsN = docsCount + d.contracts.length + d.briefings.length + d.quotes.length
    const tabsCel: { id: Tab; label: string; icon: IconName; n?: number; show: boolean }[] = [
      { id: 'inicio', label: 'início', icon: 'home', show: true },
      { id: 'imagens', label: 'imagens', icon: 'image', n: toReview || undefined, show: temImagens },
      { id: 'pagamentos', label: 'pagamentos', icon: 'wallet', n: unpaid.length || undefined, show: temPag },
      { id: 'falar', label: 'falar', icon: 'chat', show: temFalar },
    ]
    return (
      <div
        className={`cp cm is-${look}${preview && !aba ? ' is-embed' : ''}`}
        style={vars}
        onContextMenu={(e) => (e.target as HTMLElement).closest('img, .cpr-shot, picture, canvas') && e.preventDefault()}
        onDragStart={(e) => (e.target as HTMLElement).tagName === 'IMG' && e.preventDefault()}
      >
        {olhar && !naMoldura() && (
          <p className="cp-owner-note">
            <Icon name="eye" size={14} /> modo dona · não conta como visita
          </p>
        )}
        {tab === 'inicio' && (
          <div className="cm-tela">
            {selo && !layoutNovo && <span className="cm-selo">{selo}</span>}
            {layoutNovo ? (
              <div className="cp-nv is-cel">
                {topoFino()}
                {pagarCard()}
                {avisos()}
                {!hide.has('resumo') && agoraCard()}
                {listaProjetos()}
                {docsSection}
                {linksSection}
                {rate && (
                  <button type="button" className="cm-linha" onClick={() => setFinalizado(true)}>
                    <Icon name="star" size={18} />
                    <span>
                      <b>como foi para você?</b>
                      <small>deixe a sua avaliação</small>
                    </span>
                    <Icon name="chevronR" size={16} />
                  </button>
                )}
              </div>
            ) : (
              <>
            {topoHero()}
            {resumoTiles()}
            {pagarCard()}
            {pasta && d.projects[0] ? (
              <>
                <button type="button" className="cm-linha is-voltar" onClick={() => abrirPasta(null)}>
                  <Icon name="chevronL" size={16} />
                  <span>
                    <b>{d.projects[0].title}</b>
                    <small>{d.projects[0].deliveredDate ? `entregue ${fmt(d.projects[0].deliveredDate)}` : 'concluído'}</small>
                  </span>
                </button>
                {pastaArquivos}
                <ReviewPublic dona={souDona} d={d} owner={owner} token={tkImagens} preview={quiet} swipe />
              </>
            ) : (
              <>
                {pend.length > 0 ? (
                  <section className="cm-acao">
                    {foto(pend[0])}
                    <b>{pend.length === 1 ? '1 imagem esperando você' : `${pend.length} imagens esperando você`}</b>
                    {prazoResp && <small>responda até {dm(prazoResp)}</small>}
                    <button type="button" className="btn primary cm-go" onClick={() => ir('imagens')}>
                      ver e aprovar
                    </button>
                  </section>
                ) : toSign.length > 0 ? (
                  <section className="cm-acao">
                    <b>contrato para assinar</b>
                    <small>assina pelo celular em 2 minutos</small>
                    <a className="btn primary cm-go" href={toSign[0].signLink}>
                      ler e assinar
                    </a>
                  </section>
                ) : toAnswer.length > 0 ? (
                  <section className="cm-acao">
                    <b>briefing para responder</b>
                    <small>perguntas rápidas, pode pular o que não souber</small>
                    <a className="btn primary cm-go" href={toAnswer[0].link}>
                      responder
                    </a>
                  </section>
                ) : nextPay && !alvoPagar && !hide.has('pagamentos') ? (
                  <section className="cm-acao">
                    <b>
                      {nextPay.description} · {money(nextPay.amount)}
                    </b>
                    <small>{nextPay.due ? `vence ${dm(nextPay.due)}` : `pagamento ${nextPay.when}`}</small>
                    {d.pix ? (
                      <button type="button" className="btn primary cm-go" onClick={() => setPayPix(nextPay)}>
                        pagar com Pix
                      </button>
                    ) : (
                      <button type="button" className="btn primary cm-go" onClick={() => ir('pagamentos')}>
                        ver pagamento
                      </button>
                    )}
                  </section>
                ) : ultima ? (
                  <button type="button" className="cm-acao is-ultima" onClick={() => (arquivados.includes(ultima.p) || partes.includes(ultima.p) ? abrirParte(ultima.p.id) : ir('imagens'))}>
                    {foto(ultima)}
                    <b>última imagem entregue</b>
                    <small>{ultima.s.name}</small>
                  </button>
                ) : null}


                {temPastas ? (
                  <>
                    {pastasGrid()}
                  </>
                ) : (
                  !hide.has('etapas') &&
                  d.projects.map((p) => {                    const [chip, tom] = chipDe(p)
                    const agora = p.phases.find((x) => !x.done)
                    const depois = agora ? p.phases[p.phases.indexOf(agora) + 1] : undefined
                    const nParts = p.parts?.length ?? 0
                    const sub = nParts > 1 ? `${p.parts!.filter((x) => x.deliveredDate).length} de ${nParts} entregues` : depois ? `próximo: ${depois.name.toLowerCase()}` : agora ? `agora: ${agora.name.toLowerCase()}` : ''
                    const aberto = abertoCel === p.id
                    return (
                      <article key={p.id} className={`cm-proj ${aberto ? 'is-open' : ''}`}>
                        <button type="button" className="cm-proj-head" onClick={() => setAbertoCel(aberto ? null : p.id)} aria-expanded={aberto}>
                          <span className="cm-proj-row">
                            <b>{p.title}</b>
                            <span className={`cm-chip ${tom}`}>{chip}</span>
                          </span>
                          {barra(p)}
                          {sub && <small>{sub}</small>}
                        </button>
                        {aberto && (
                          <div className="cm-proj-det">
                            <Journey p={p} aberto />
                            <div className="cp-arqs">
                              <QuoteCard p={p} onOpen={setOrc} />
                            </div>
                          </div>
                        )}
                      </article>
                    )
                  })
                )}

                {temPag && payTotal > 0 && (
                  <button type="button" className="cm-linha" onClick={() => ir('pagamentos')}>
                    <Icon name="wallet" size={18} />
                    <span>
                      <b>{falta > 0.5 ? `falta ${money(falta)}` : 'tudo pago'}</b>
                      <small>
                        pago {money(payPaid)} de {money(payTotal)}
                      </small>
                    </span>
                    <Icon name="chevronR" size={16} />
                  </button>
                )}

                {/* com pastas, o orçamento fica dentro do bloco aberto */}
                {d.projects
                  .filter((p) => !temPastas && p.quote && !p.deliveredDate)
                  .slice(0, 2)
                  .map((p) => (
                    <button key={`orc-${p.id}`} type="button" className="cm-linha" onClick={() => setOrc(p)}>
                      <Icon name="file" size={18} />
                      <span>
                        <b>orçamento aprovado{p.quote?.number ? ` nº ${p.quote.number}` : ''}</b>
                        <small>{d.projects.length > 1 ? p.title : p.closed ? `aprovado em ${fmt(p.closed)}` : 'valores e total'}</small>
                      </span>
                      <Icon name="chevronR" size={16} />
                    </button>
                  ))}

                {docsN > 0 && !hide.has('documentos') && (
                  <details className="cm-mais">
                    <summary className="cm-linha">
                      <Icon name="file" size={18} />
                      <span>
                        <b>documentos</b>
                        <small>{toSign.length ? `${toSign.length} para assinar` : `${docsN} ${docsN === 1 ? 'arquivo' : 'arquivos'}`}</small>
                      </span>
                      <Icon name="chevronR" size={16} />
                    </summary>
                    {docsSection}
                  </details>
                )}
                {(d.links ?? []).length > 0 && !hide.has('links') && (
                  <details className="cm-mais">
                    <summary className="cm-linha">
                      <Icon name="link" size={18} />
                      <span>
                        <b>links do projeto</b>
                        <small>{(d.links ?? []).length === 1 ? '1 link' : `${(d.links ?? []).length} links`}</small>
                      </span>
                      <Icon name="chevronR" size={16} />
                    </summary>
                    {linksSection}
                  </details>
                )}

                {rate && (
                  <button type="button" className="cm-linha" onClick={() => setFinalizado(true)}>
                    <Icon name="star" size={18} />
                    <span>
                      <b>como foi para você?</b>
                      <small>deixe a sua avaliação</small>
                    </span>
                    <Icon name="chevronR" size={16} />
                  </button>
                )}
              </>
            )}
              </>
            )}
          </div>
        )}
        {tab === 'imagens' && (
          <div className="cm-tela">
            {temPastas ? (
              vivasImg ? (
                <>
                  <ReviewPublic dona={souDona} d={{ ...d, projects: d.projects.filter((p) => !p.deliveredDate) }} owner={owner} token={tkImagens} preview={quiet} swipe />
                  {galeria(true)}
                </>
              ) : (
                (galeria() ?? <p className="cm-vazio">As imagens chegam aqui para você aprovar.</p>)
              )
            ) : (
              <>
                <ReviewPublic dona={souDona} d={d} owner={owner} token={tkImagens} preview={quiet} swipe />
                {!temImagens && <p className="cm-vazio">As imagens chegam aqui para você aprovar.</p>}
              </>
            )}
          </div>
        )}
        {tab === 'pagamentos' && <div className="cm-tela">{paySection}</div>}
        {tab === 'falar' && (
          <div className="cm-tela is-falar">
            {!hide.has('recado') ? (
              <Talk d={d} owner={owner} preview={quiet} token={token} onClose={() => ir('inicio')} inline />
            ) : (
              d.phone && (
                <a className="btn primary cm-go" href={whatsappLink(d.phone, 'Oi! Estou vendo o meu painel do projeto.')} target="_blank" rel="noreferrer">
                  <Icon name="whatsapp" size={16} /> falar pelo WhatsApp
                </a>
              )
            )}
          </div>
        )}
        {layer(
          <nav className="cp-tabbar cm-tabbar" aria-label="Telas do painel">
            {tabsCel
              .filter((x) => x.show)
              .map((x) => (
                <button key={x.id} type="button" className={tab === x.id ? 'is-on' : ''} onClick={() => ir(x.id)} aria-current={tab === x.id ? 'page' : undefined}>
                  <Icon name={x.icon} size={19} />
                  <span>{x.label}</span>
                  {x.n ? <b>{x.n}</b> : null}
                </button>
              ))}
          </nav>,
        )}
        {gate &&
          layer(
            <MailGate
              d={d}
              owner={owner}
              token={token}
              preview={quiet}
              olhar={olhar || !!aba}
              onDone={() => {
                if (olhar) {
                  try {
                    sessionStorage.setItem(olharKey, '1')
                  } catch {
                    /* sem sessionStorage: só fecha */
                  }
                }
                setGate(false)
              }}
            />,
          )}
        {telaFinal()}
        {telaOrc()}
        {payPix && d.pix && <PixModal d={d} pay={payPix} avisado={emConferencia(payPix)} onPago={() => avisarPago(payPix)} onClose={() => setPayPix(null)} />}
        {view && (
          <Modal wide title={view.title} onClose={() => setView(null)}>
            <div className="pn-viewer">
              <DocScale width={view.w}><Suspense fallback={<p className="muted">abrindo…</p>}>{view.node}</Suspense></DocScale>
            </div>
            <div className="row gap-s wrap pn-viewer-bar">
              <button className="btn primary" disabled={pdf.busy} onClick={() => (view.flow ? pdf.download(view.node, view.file) : pdf.downloadPages(view.node, view.file, view.w, view.h))}>
                <Icon name="download" size={15} /> {pdf.busy ? 'gerando…' : 'baixar PDF'}
              </button>
            </div>
          </Modal>
        )}
        {pdf.portal}
      </div>
    )
  }

  return (
    <div
      className={`cp is-${look}`}
      style={vars}
      // nada de salvar imagem: sem o menu do botão direito nem arrastar foto
      onContextMenu={(e) => (e.target as HTMLElement).closest('img, .cpr-shot, picture, canvas') && e.preventDefault()}
      onDragStart={(e) => (e.target as HTMLElement).tagName === 'IMG' && e.preventDefault()}
    >
      {olhar && !naMoldura() && (
        <p className="cp-owner-note">
          <Icon name="eye" size={14} /> <span>modo dona · seu cliente entra com o e-mail · não conta como visita</span>
          {!TREINO() && d.projects.some((p) => !p.deliveredDate && p.review?.length) && <TestarPassos />}
          <VerNoCelular />
        </p>
      )}
      {layoutNovo ? (
        <div className="cp-nv">
          {topoFino()}
          <div className={`cp-nv-grid${hide.has('contato') && !paySection && !docsSection ? ' no-side' : ''}`}>
            <div className="cp-nv-main">
              {rate && (
                <button type="button" className="cp-card cpr-final is-rate" onClick={() => setFinalizado(true)}>
                  <span className="cpr-final-ico">
                    <Icon name="star" size={18} />
                  </span>
                  <span className="cpr-final-txt">
                    <b>como foi para você?</b>
                    <small>deixe a sua avaliação, leva menos de um minuto</small>
                  </span>
                  <Icon name="chevronR" size={16} />
                </button>
              )}
              {pagarCard()}
                {avisos()}
              {!hide.has('resumo') && agoraCard()}
              {listaProjetos()}
              {galeria()}
              {linksSection}
            </div>
            <aside className="cp-nv-side">
              {paySection}
              {docsSection}
              {!hide.has('contato') && (
                <div className="cp-nv-contato">
                  <p className="cp-nv-lbl">contato</p>
                  <Contact d={d} />
                </div>
              )}
            </aside>
          </div>
        </div>
      ) : (
        <>
      <div className="cp-top">
        <span className="cp-brand">
          <Avatar d={d} />
          <b>{d.studio}</b>
        </span>
        {!hide.has('recado') && (
          <button type="button" className="cp-burger" onClick={() => setChat(true)} aria-label="Conversar">
            <Icon name="chat" size={19} />
          </button>
        )}
      </div>
      {(
        <>
      {topoHero()}

      {resumoTiles()}

      {pagarCard()}

      {todos > 0 && (
        <section className="cp-todo" aria-label="Para você fazer">
          <h2>
            <Icon name="flag" size={16} /> para você fazer
          </h2>
          <div className="cp-todo-list">
            {toReview > 0 && (
              <div className="cp-action">
                <span className="cp-action-ico">
                  <Icon name="image" size={20} />
                </span>
                <span className="cp-action-text">
                  <b>{toReview === 1 ? 'ver e aprovar 1 imagem' : `ver e aprovar ${toReview} imagens`}</b>
                  <small>Toque para ajustar ou aprovar.</small>
                </span>
                <a className="btn primary" href="#pn-imagens" onClick={(e) => irAprovar(e)}>
                  ver imagens
                </a>
              </div>
            )}
            {toSign.map((k) => (
              <div key={k.id} className="cp-action">
                <span className="cp-action-ico">
                  <Icon name="pen" size={20} />
                </span>
                <span className="cp-action-text">
                  <b>assinar o contrato</b>
                  <small>Assina pelo celular em 2 minutos.</small>
                </span>
                <a className="btn primary" href={k.signLink}>
                  ler e assinar
                </a>
              </div>
            ))}
            {toAnswer.map((b) => (
              <div key={b.id} className="cp-action">
                <span className="cp-action-ico">
                  <Icon name="clip" size={20} />
                </span>
                <span className="cp-action-text">
                  <b>responder o briefing</b>
                  <small>Perguntas rápidas. Pode pular o que não souber.</small>
                </span>
                <a className="btn primary" href={b.link}>
                  responder
                </a>
              </div>
            ))}
            {nextPay && !alvoPagar && (
              <div className="cp-action">
                <span className="cp-action-ico">
                  <Icon name="wallet" size={20} />
                </span>
                <span className="cp-action-text">
                  <b>
                    {nextPay.description} · {money(nextPay.amount)}
                  </b>
                  <small>{nextPay.due ? (daysTo(nextPay.due)! < 0 ? `venceu em ${fmt(nextPay.due)}` : `vence em ${fmt(nextPay.due)}`) : `pagamento ${nextPay.when}`}{d.pix ? ' · QR Code com o valor certo' : ''}</small>
                </span>
                {d.pix ? (
                  <button type="button" className="btn primary" onClick={() => setPayPix(nextPay)}>
                    <Icon name="wallet" size={15} /> pagar com Pix
                  </button>
                ) : (
                  <a className="btn" href="#pn-pagamentos" onClick={(e) => to(e, 'pagamentos')}>
                    ver
                  </a>
                )}
              </div>
            )}
          </div>
        </section>
      )}

        </>
      )}

      <div className={`cp-grid ${hide.has('contato') ? 'no-side' : ''}`}>
        {/* menu e contato juntos, do mesmo lado */}
        <div className="cp-rail">
          <nav className="cp-nav" aria-label="Seções do painel">{tabBar}</nav>
          {!hide.has('contato') && (
            <aside className="cp-side">
              <Contact d={d} />
            </aside>
          )}
        </div>
        <div className="cp-main">
          {pasta && d.projects[0] && (
            <div className="cp-pasta-bar">
              <button type="button" className="btn small ghost" onClick={() => abrirPasta(null)}>
                <Icon name="chevronL" size={14} /> voltar
              </button>
              <span>
                <Icon name="check" size={15} /> {d.projects[0].title} · concluído
              </span>
            </div>
          )}
          {!pasta && rate && (
            <button type="button" className="cp-card cpr-final is-rate" onClick={() => setFinalizado(true)}>
              <span className="cpr-final-ico">
                <Icon name="star" size={18} />
              </span>
              <span className="cpr-final-txt">
                <b>como foi para você?</b>
                <small>deixe a sua avaliação, leva menos de um minuto</small>
              </span>
              <Icon name="chevronR" size={16} />
            </button>
          )}
          {!pasta && temPastas && (
            <section id="pn-arquivados" className="cp-section">
              <h2 className="cp-h">
                <Icon name="layers" size={17} /> seus projetos
              </h2>
              {pastasGrid()}
            </section>
          )}

          {(() => {
            // combo: as etapas ficam dentro do combo aberto (sem um segundo bloco repetido)
            // com pastas, etapas e orçamento ficam só dentro do bloco aberto
            const lista = pasta ? d.projects : temPastas ? [] : d.projects.filter((p) => !ehCombo(p) && (!foco || p.id === foco))
            return lista.length > 0 && !hide.has('etapas') ? (
              <section id="pn-projetos" className="cp-section">
                {lista.map((p) => (
                  <Journey key={p.id} p={p} aberto={!!pasta} />
                ))}
              </section>
            ) : null
          })()}

          {!pasta && temPastas && galeria()}

          {!pasta && !temPastas && d.projects.length > 0 && d.projects.some((p) => p.quote || p.total) && (
            <section className="cp-section">
              <h2 className="cp-h">
                <Icon name="file" size={17} /> orçamento
              </h2>
              <div className="cp-arqs">
                {d.projects.map((p) => (
                  <QuoteCard key={p.id} p={p} onOpen={setOrc} />
                ))}
              </div>
            </section>
          )}

          {pastaArquivos}

          {(pasta || !temPastas) && <ReviewPublic dona={souDona} d={d} owner={owner} token={tkImagens} preview={quiet} />}

          {paySection}

          {docsSection}

          {linksSection}

        </div>
      </div>
        </>
      )}
      {main && stuck && !celular && layer(faixa())}
      {layer(<nav className="cp-tabbar" aria-label="Seções do painel">{tabBar}</nav>)}
      {gate && layer(<MailGate d={d} owner={owner} token={token} preview={quiet} olhar={olhar || !!aba} onDone={() => {
              if (olhar) {
                try {
                  sessionStorage.setItem(olharKey, '1')
                } catch {
                  /* sem sessionStorage: só fecha */
                }
              }
              setGate(false)
            }} />)}
      {!hide.has('recado') && !chat && (!layoutNovo || stuck) && layer(
        <button type="button" className="pn-fab" onClick={() => setChat(true)} aria-label={`Conversar com ${d.owner || d.studio}`}>
          <Icon name="chat" size={22} />
        </button>,
      )}
      {hide.has('recado') && d.phone && (
        <a className="pn-fab" href={whatsappLink(d.phone, 'Oi! Estou vendo o meu painel do projeto.')} target="_blank" rel="noreferrer" aria-label={`Falar com ${d.owner || d.studio} no WhatsApp`}>
          <Icon name="whatsapp" size={22} />
        </a>
      )}
      {chat && layer(<Talk d={d} owner={owner} preview={quiet} token={token} onClose={() => setChat(false)} />)}

      {telaFinal()}
      {telaOrc()}
      {payPix && d.pix && <PixModal d={d} pay={payPix} avisado={emConferencia(payPix)} onPago={() => avisarPago(payPix)} onClose={() => setPayPix(null)} />}
      {view && (
        <Modal wide title={view.title} onClose={() => setView(null)}>
          <div className="pn-viewer">
            <DocScale width={view.w}><Suspense fallback={<p className="muted">abrindo…</p>}>{view.node}</Suspense></DocScale>
          </div>
          <div className="row gap-s wrap pn-viewer-bar">
            <button className="btn primary" disabled={pdf.busy} onClick={() => (view.flow ? pdf.download(view.node, view.file) : pdf.downloadPages(view.node, view.file, view.w, view.h))}>
              <Icon name="download" size={15} /> {pdf.busy ? 'gerando…' : 'baixar PDF'}
            </button>
          </div>
        </Modal>
      )}
      {pdf.portal}
    </div>
  )
}


/** Caminho do projeto: cada etapa com o seu símbolo (pronta, agora, próxima), prazos e recados. */
function Journey({ p: raw, aberto }: { p: PanelProject; aberto?: boolean }) {
  // entregue: todas as etapas aparecem como prontas
  const p = raw.deliveredDate ? { ...raw, phases: raw.phases.map((x) => ({ ...x, done: true })) } : raw
  const done = p.phases.filter((x) => x.done).length
  const now = p.phases.find((x) => !x.done)
  const pct = p.phases.length ? Math.round((done / p.phases.length) * 100) : p.deliveredDate ? 100 : 0
  return (
    <article className="cp-card cp-journey">
      <header className="cp-journey-head">
        <span>
          <b>{p.title}</b>
          <small>{p.deliveredDate ? `entregue em ${fmt(p.deliveredDate)}` : now ? `agora: ${now.name}` : p.status}</small>
        </span>
        <span className={`cp-chip ${p.deliveredDate ? 'is-ok' : ''}`}>{p.deliveredDate ? 'entregue' : `${pct}%`}</span>
      </header>
      {p.phases.length > 0 && raw.deliveredDate ? (
        <details className="cp-done-steps" open={aberto}>
          <summary>{p.phases.length === 1 ? "ver a etapa" : `ver as ${p.phases.length} etapas`}</summary>
          <ol className="cp-steps">
            {p.phases.map((x, i) => (
              <li key={i} className="is-done">
                <span className="cp-dot" aria-label="pronta" />
                <span className="cp-step-text">
                  <b>{x.name}</b>
                </span>
              </li>
            ))}
          </ol>
        </details>
      ) : p.phases.length > 0 && (
        <ol className="cp-steps">
          {p.phases.map((x, i) => (
            <li key={i} className={x.done ? 'is-done' : x === now ? 'is-now' : ''}>
              <span className="cp-dot" aria-label={x.done ? 'pronta' : x === now ? 'acontecendo agora' : 'próxima'} />
              <span className="cp-step-text">
                <b>{x.name}</b>
                {x === now ? <small>acontecendo agora{x.due ? ` · até ${fmt(x.due)}` : ''}</small> : !x.done && x.due ? <small>até {fmt(x.due)}</small> : null}
                {x.note && <small className="cp-note">{x.note}</small>}
                {x === now && x.items && x.items.length > 0 && (
                  <ul className="cp-step-items">
                    {x.items.map((t, k) => (
                      <li key={k} className={t.done ? 'is-done' : ''}>
                        <Icon name={t.done ? 'check' : 'clock'} size={12} /> {t.text}
                      </li>
                    ))}
                  </ul>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
      {p.visits && p.visits.length > 0 && (
        <div className="cp-visits">
          <p className="cp-card-title">
            <Icon name="hardhat" size={14} /> visitas de obra
          </p>
          {p.visits.map((v, i) => (
            <div key={i} className="pt-visit">
              <b>
                {fmt(v.date)} · {v.title}
              </b>
              {v.notes && <p>{v.notes}</p>}
              {v.next && (
                <p className="muted small">
                  <b>próximos passos:</b> {v.next}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
      {p.filesLink && (
        <a className="btn pn-files" href={p.filesLink} target="_blank" rel="noreferrer">
          <Icon name="folder" size={15} /> abrir a pasta de arquivos
        </a>
      )}
    </article>
  )
}

type Msg = { id: string; text: string; at: string; ok: boolean }
const store = {
  get<T>(k: string, fb: T): T {
    try {
      return (JSON.parse(localStorage.getItem(k) || 'null') as T) ?? fb
    } catch {
      return fb
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem(k, JSON.stringify(v))
    } catch {
      /* navegador sem armazenamento: segue sem guardar */
    }
  },
}
const hhmm = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

const panelId = (token: string) => (token.includes('.') ? readShortCode(token)?.id ?? token : token)
const mailKey = (token: string) => `pn-mail:${panelId(token)}`
const okMail = (m: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.trim())

/** Iniciais do cliente: nome e sobrenome ("Ana de Souza" → AS); sem sobrenome, só a do nome. */
function iniciais(nome?: string) {
  const p = (nome ?? '').trim().split(/\s+/).filter((x) => /^\p{L}/u.test(x) && !/^(d[aeo]s?|e)$/i.test(x))
  if (!p.length) return '?'
  return ((p[0][0] ?? '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase()
}

/** Boas-vindas: o cliente deixa o e-mail para receber as novidades do projeto (sinal, prévias, pagamento final, arquivos). */
/** Abre o passo a passo de teste neste mesmo painel. */
function TestarPassos() {
  return (
    <button type="button" className="link" onClick={() => { window.location.hash = `${window.location.hash.split('?')[0]}?olhar=1&treino=1&ver=imagens`; window.location.reload() }}>
      testar o passo a passo
    </button>
  )
}

/** A dona do painel está logada neste navegador? (sessão da planê salva aqui) Então ela entra sem e-mail e nada conta como do cliente. */
function isOwnerHere(owner: string) {
  if (!owner) return false
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i) ?? ''
      if (!/^sb-.+-auth-token$/.test(k)) continue
      const v = JSON.parse(localStorage.getItem(k) ?? 'null') as { user?: { id?: string } } | null
      if (v?.user?.id === owner) return true
    }
  } catch {
    /* sem acesso ao armazenamento: trata como cliente */
  }
  return false
}

/** Foto do Drive em tamanho de miniatura, já recortada (a original tem 640 px e pesa à toa num quadradinho). */
const miniPequena = (u: string) => u.replace(/^https:\/\/drive\.google\.com\/thumbnail\?id=([\w-]+).*$/, 'https://lh3.googleusercontent.com/d/$1=w200-h200-c')
/** Não abriu a pequena: tenta a original; se também não abrir, some (sem quadrado cinza vazio). */
function trocaMini(img: HTMLImageElement, original: string) {
  const n = Number(img.dataset.tentou ?? 0)
  img.dataset.tentou = String(n + 1)
  if (n === 0) img.src = original
  else if (n === 1) window.setTimeout(() => (img.src = `${original}${original.includes('?') ? '&' : '?'}r=1`), 1800)
  else img.style.display = 'none'
}

/** Primeiro acesso: o e-mail recebe um código de 6 números; confirmado, o aparelho fica lembrado. */
function CodeGate({ meta, owner, token, onData }: { meta: PainelMeta; owner: string; token: string; onData: (d: PanelPayload, mail: string) => void }) {
  const [mail, setMail] = useState('')
  const [cod, setCod] = useState('')
  const [desafio, setDesafio] = useState('')
  const [busy, setBusy] = useState(false)
  const [erro, setErro] = useState('')
  const d = meta as PanelPayload
  const id = panelId(token)
  const pedir = async () => {
    if (!okMail(mail) || busy) return
    setBusy(true)
    setErro('')
    const r = await pedirPainel(owner, id, { mail: mail.trim().toLowerCase() })
    setBusy(false)
    if (r?.enviado && r.desafio) {
      setDesafio(r.desafio)
      setCod('')
    } else setErro(r?.erro || 'não deu para enviar agora, tente de novo')
  }
  const entrar = async () => {
    if (cod.replace(/\D/g, '').length !== 6 || busy) return
    setBusy(true)
    setErro('')
    const m = mail.trim().toLowerCase()
    const r = await pedirPainel(owner, id, { mail: m, codigo: cod, desafio })
    setBusy(false)
    if (r?.ok && r.data) onData(r.data, m)
    else setErro(r?.erro || 'código errado ou vencido')
  }
  return (
    <div className="cp-gate-bg is-solo" style={{ ['--cp-accent' as string]: meta.accent || '#a88a80', ['--cp-text' as string]: '#3e4b57', ['--cp-ink' as string]: '#3e4b57', ['--cp-soft' as string]: '#d6b3ab' }}>
      <form className="cp-gate" onSubmit={(e) => (e.preventDefault(), void (desafio ? entrar() : pedir()))}>
        <span className="cp-gate-av">
          <Avatar d={d} />
        </span>
        <p className="cp-gate-eyebrow">{d.studio}</p>
        <h2>{d.client ? <span className="cp-oi">Oi, <span className="cp-who">{d.client}!</span></span> : 'Oi!'}</h2>
        {!desafio ? (
          <>
            <p className="cp-gate-lead">Este é o painel do seu projeto. Para entrar, confirme seu <span className="cp-nowrap">e-mail</span>:</p>
            <input value={mail} onChange={(e) => setMail(e.target.value)} type="email" autoComplete="email" inputMode="email" placeholder="seu e-mail" aria-label="Seu e-mail" autoFocus required />
            <button type="submit" className="cp-gate-go" disabled={!okMail(mail) || busy}>
              {busy ? 'enviando…' : 'receber o código'} <Icon name="arrowRight" size={16} />
            </button>
          </>
        ) : (
          <>
            <p className="cp-gate-lead">
              Mandamos um código de 6 números para <b className="cp-nowrap">{mail.trim().toLowerCase()}</b>.
            </p>
            <input className="cp-gate-cod" value={cod} onChange={(e) => setCod(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" placeholder="000000" aria-label="Código de 6 números" autoFocus required />
            <button type="submit" className="cp-gate-go" disabled={cod.length !== 6 || busy}>
              {busy ? 'conferindo…' : 'entrar no painel'} <Icon name="arrowRight" size={16} />
            </button>
            <button type="button" className="cp-gate-skip" onClick={() => (setDesafio(''), setErro(''))}>
              trocar o e-mail ou pedir outro código
            </button>
          </>
        )}
        {erro && (
          <small className="cp-gate-erro" role="alert">
            <Icon name="alert" size={12} /> {erro}
          </small>
        )}
        <small className="cp-gate-priv">
          <Icon name="lock" size={12} /> aparelho lembrado · visitas registradas, sem localização
        </small>
      </form>
    </div>
  )
}

function MailGate({ d, owner, token, preview, olhar, onDone }: { d: PanelPayload; owner: string; token: string; preview?: boolean; olhar?: boolean; onDone: () => void }) {
  const [mail, setMail] = useState('')
  const [busy, setBusy] = useState(false)
  const who = d.owner || d.studio
  const go = async () => {
    if (!okMail(mail) || busy) return
    setBusy(true)
    const m = mail.trim().toLowerCase()
    if (!preview) {
      store.set(mailKey(token), m)
      await avisar({ user: owner, kind: 'email', ref: `email|${panelId(token)}|${m}`, cliente: d.clientFull, titulo: 'e-mail para as atualizações', aparelho: aparelhoDe(panelId(token)), clienteEmail: m, painel: panelId(token), studio: d.studio }).catch(() => false)
    }
    setBusy(false)
    onDone()
  }
  const items: [IconName, string][] = [
    ['check', 'sinal recebido e início do projeto'],
    ['image', 'prévias prontas para você aprovar'],
    ['wallet', 'hora do pagamento final'],
    ['download', 'arquivos finais liberados'],
  ]
  return (
    <div className="cp-gate-bg">
      <form className="cp-gate" onSubmit={(e) => (e.preventDefault(), void go())}>
        <span className="cp-gate-av">
          <Avatar d={d} />
        </span>
        <p className="cp-gate-eyebrow">{d.studio}</p>
        <h2>{d.client ? <span className="cp-oi">Oi, <span className="cp-who">{d.client}!</span></span> : 'Oi!'}</h2>
        <p className="cp-gate-lead">Este é o painel do seu projeto. Deixe seu <span className="cp-nowrap">e-mail</span> para receber cada novidade:</p>
        <ul>
          {items.map(([ic, t]) => (
            <li key={t}>
              <span>
                <Icon name={ic} size={15} />
              </span>
              {t}
            </li>
          ))}
        </ul>
        <input value={mail} onChange={(e) => setMail(e.target.value)} type="email" autoComplete="email" inputMode="email" placeholder="seu e-mail" aria-label="Seu e-mail" autoFocus required />
        <button type="submit" className="cp-gate-go" disabled={!okMail(mail) || busy}>
          {busy ? 'entrando…' : 'entrar no painel'} <Icon name="arrowRight" size={16} />
        </button>
        <small>Por e-mail chegam as atualizações do seu projeto com {who}.</small>
        <small className="cp-gate-priv">
          <Icon name="eye" size={12} /> As visitas ao painel ficam registradas, sem localização.
        </small>
        {olhar && (
          <button type="button" className="cp-gate-skip" onClick={onDone}>
            <Icon name="eye" size={13} /> você está vendo como o cliente · entrar sem e-mail
          </button>
        )}
      </form>
    </div>
  )
}

/** Orçamento do projeto: abre a proposta aprovada (só leitura). Em combo, o valor do projeto e o total com desconto.
    Sem orçamento: "combinado pelo WhatsApp", com valor e data (nada de orçamento inventado). */
function QuoteCard({ p, onOpen }: { p: PanelProject; onOpen: (p: PanelProject) => void }) {
  const q = p.quote
  if (!q) {
    if (!p.total) return null
    return (
      <div className="cp-arq is-vazio">
        <Icon name="whatsapp" size={16} />
        <span>
          <b>combinado pelo WhatsApp</b>
          <small>
            {money(p.total)}
            {p.closed ? ` · em ${fmt(p.closed)}` : ''}
          </small>
        </span>
      </div>
    )
  }
  const titulo = (
    <>
      orçamento aprovado{q.number ? ` nº ${q.number}` : ''}
    </>
  )
  const valor = (
    <small>
      {typeof q.parte === 'number' ? (
        <>
          este projeto {money(q.parte)}
          <br />
          combo {q.total ? money(q.total) : ''}
          {p.discount ? ` com ${money(p.discount)} de desconto` : ''}
        </>
      ) : q.total ? (
        money(q.total)
      ) : (
        q.title
      )}
    </small>
  )
  // abre numa janela flutuante (resumo e PDF), sem sair do painel
  return (
    <button type="button" className="cp-arq" onClick={() => onOpen(p)}>
      <Icon name="file" size={16} />
      <span>
        <b>{titulo}</b>
        {valor}
      </span>
      <Icon name="chevronR" size={15} />
    </button>
  )
}

type LinhaDaConta = { nome: string; sub?: string; valor: number; sinal?: '+' | '−' }
/** Do orçamento até o total: o que saiu do pacote, os adicionais e, se não der para explicar, a diferença. */
function ajustesDoOrcamento(p: PanelProject, base: number, total: number): LinhaDaConta[] {
  const dif = Math.round((total - base) * 100) / 100
  const extras = p.extras ?? []
  const saiu = p.retirado ?? 0
  const soma = extras.reduce((a, x) => a + x.value, 0)
  if ((extras.length || saiu) && Math.abs(soma - saiu - dif) < 0.5)
    return [
      ...(saiu ? [{ nome: 'projeto retirado', sub: p.discount ? `desconto proporcional: ${money(p.discount)}` : undefined, valor: saiu, sinal: '−' as const }] : []),
      ...extras.map((x) => ({ nome: 'adicional', sub: x.title.split('|').map((t) => t.trim()).join(' · '), valor: x.value, sinal: '+' as const })),
    ]
  if (dif > 0) return [{ nome: extras.length === 1 ? 'adicional' : 'adicionais', sub: extras.map((x) => x.title.split('|')[0].trim()).join(' · ') || undefined, valor: dif, sinal: '+' }]
  if (dif < 0) return [{ nome: p.discount ? 'desconto' : 'ajuste', valor: -dif, sinal: '−' }]
  return []
}

/** A conta do orçamento: o valor é o mesmo do PDF; o que passou dele aparece como adicional, igual em "pagamentos". */
function contaDoOrcamento(p: PanelProject, doPdf?: PartesDoOrcamento | null) {
  const cent = (n: number) => Math.round(n * 100) / 100
  const q = p.quote
  const nome = (t: string) => t.split('|').pop()!.trim()
  const tipo = (t: string) => (t.includes('|') ? t.split('|')[0].trim() : '')
  type Linha = LinhaDaConta
  if (typeof q?.parte === 'number') return { linhas: [{ nome: 'este projeto', valor: q.parte }] as Linha[], total: q.total ?? q.parte, rotulo: 'total do combo' }
  const total = p.total && p.total > 0 ? p.total : q?.total ?? 0
  const base = q?.total ?? total
  // sem os projetos separados na demanda, usa as propostas do PDF (só quando a soma é a mesma do orçamento)
  const daDemanda = (p.parts ?? []).filter((x) => typeof x.price === 'number')
  const noPdf = daDemanda.length < 2 && doPdf && doPdf.partes.every((x) => x.nome) && Math.abs(doPdf.total - base) < 0.01 ? doPdf.partes.map((x) => ({ title: x.nome, price: x.valor })) : []
  const partes: { title: string; price?: number }[] = noPdf.length > 1 ? noPdf : daDemanda
  const desconto = cent(partes.reduce((a, x) => a + (x.price ?? 0), 0) - base)
  const linhas: Linha[] =
    partes.length > 1 && desconto >= 0 ? partes.map((x) => ({ nome: nome(x.title), sub: tipo(x.title) || undefined, valor: x.price! })) : [{ nome: q?.title || p.title, valor: base }]
  if (partes.length > 1 && desconto > 0) linhas.push({ nome: 'desconto', sub: noPdf.length > 1 ? 'por fechar tudo junto' : `por fechar os ${partes.length} projetos juntos`, valor: desconto, sinal: '−' })
  // o desconto proporcional só é explicado aqui quando o desconto do pacote inteiro também aparece na conta
  const comDesconto = linhas.some((x) => x.nome === 'desconto')
  linhas.push(...ajustesDoOrcamento(p, base, total).map((x) => (x.nome === 'projeto retirado' && !comDesconto ? { ...x, sub: undefined } : x)))
  return { linhas, total, rotulo: 'total' }
}

/** Orçamento numa janela flutuante: o topo (nome e fechar) fica preso; dentro rola o resumo e o PDF. */
function OrcamentoFlutuante({ p, owner, onClose, onDuvida }: { p: PanelProject; owner: string; onClose: () => void; onDuvida: () => void }) {
  const caixa = useRef<HTMLDivElement>(null)
  useFlutuante(caixa, onClose)
  const n = p.quote?.number
  return (
    <div className="orc-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`orc-janela${p.quote?.share ? '' : ' sem-pdf'}`} role="dialog" aria-modal="true" aria-labelledby="orc-t" tabIndex={-1} ref={caixa}>
        <header>
          <span>
            <Icon name="file" size={18} />
            <h2 id="orc-t">orçamento{n ? ` nº ${n}` : ''}</h2>
            <small>
              {p.title}
              {p.closed ? ` · aprovado em ${fmt(p.closed)}` : ''}
            </small>
          </span>
          <button type="button" className="orc-x" onClick={onClose} aria-label="Fechar">
            <Icon name="x" size={16} />
          </button>
        </header>
        <div className="orc-corpo">
          <OrcamentoAberto p={p} owner={owner} />
          <button type="button" className="orc-duvida" onClick={onDuvida}>
            <Icon name="chat" size={15} /> tirar dúvida
          </button>
        </div>
      </div>
    </div>
  )
}

/** Orçamento aberto: o resumo (com adicionais) em cima e o PDF embaixo, que abre, fecha e baixa ali mesmo. */
function OrcamentoAberto({ p, owner }: { p: PanelProject; owner: string }) {
  const [doPdf, setDoPdf] = useState<PartesDoOrcamento | null>(null)
  const { linhas, total, rotulo } = contaDoOrcamento(p, doPdf)
  const share = p.quote?.share
  return (
    <div className="orc">
      <ul className="orc-lista">
        {linhas.map((x, i) => (
          <li key={i} className={x.sinal ? `is-ajuste${linhas[i - 1]?.sinal ? '' : ' is-primeiro'}${x.nome === 'desconto' ? ' is-desconto' : ''}` : undefined}>
            {x.nome === 'desconto' && x.sinal && <Icon name="gift" size={17} />}
            {!x.sinal && <i className="orc-ponto" aria-hidden="true" />}
            <span>
              <b>{x.nome}</b>
              {x.sub && <small>{x.sub}</small>}
            </span>
            <em>
              {x.sinal ? `${x.sinal} ` : ''}
              {money(x.valor)}
            </em>
          </li>
        ))}
        <li className="is-total">
          <b>{rotulo}</b>
          <em>{money(total)}</em>
        </li>
        {/* desconto que já veio embutido no valor: aparece como em "pagamentos" */}
        {!!p.discount && p.discount > 0 && !linhas.some((x) => x.nome === 'desconto') && (
          <li className="is-desconto">
            <Icon name="gift" size={17} />
            <b>você economizou</b>
            <em>{money(p.discount)}</em>
          </li>
        )}
      </ul>
      {share && (
        <Suspense fallback={<p className="orc-aviso">abrindo o PDF…</p>}>
          <OrcamentoPdf codigo={(owner && shortCode(owner, share)) || share} onPartes={setDoPdf} />
        </Suspense>
      )}
    </div>
  )
}

/** Foto ou logo do profissional: sempre redonda. */
function Avatar({ d }: { d: PanelPayload }) {
  return d.logo ? <img src={d.logo} alt="" className="cp-logo" /> : <span className="cp-mark">{(d.studio || d.owner || '?')[0]}</span>
}

/** Conversa com o profissional: janela flutuante, mensagens em balão, e-mail para receber a cópia. */
function Talk({ d, owner, preview, token, onClose, inline }: { d: PanelPayload; owner: string; preview?: boolean; token: string; onClose: () => void; inline?: boolean }) {
  const who = d.owner || d.studio
  const kMsgs = `chat:${token}`
  const [msgs, setMsgs] = useState<Msg[]>(() => store.get<Msg[]>(kMsgs, []))
  const mail = store.get<string>(mailKey(token), '')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [erro, setErro] = useState(false)
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [msgs.length])
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const send = async () => {
    const t = text.trim()
    if (t.length < 2 || busy) return
    setBusy(true)
    setErro(false)
    const panel = token.includes('.') ? readShortCode(token)?.id ?? token : token
    const ok = preview ? true : await avisar({ user: owner, kind: 'recado', ref: uid(), cliente: d.clientFull, titulo: 'recado pelo painel', texto: t, clienteEmail: mail || undefined, painel: panel, studio: d.studio })
    setBusy(false)
    if (!ok) return setErro(true)
    const next = [...msgs, { id: uid(), text: t, at: new Date().toISOString(), ok }].slice(-30)
    setMsgs(next)
    if (!preview) store.set(kMsgs, next)
    setText('')
  }
  const quick = ['Tenho uma dúvida', 'Quero ajustar uma coisa', 'Está aprovado!', 'Já mandei as informações']
  return (
    <div className={inline ? 'cp-chat-inline' : 'cp-chat-bg'} onClick={inline ? undefined : onClose}>
      <section id="pn-recado" className={`cp-chat ${inline ? 'is-inline' : ''}`} role={inline ? undefined : 'dialog'} aria-label={`Conversa com ${who}`} onClick={(e) => e.stopPropagation()}>
        <header className="cp-chat-head">
          <Avatar d={d} />
          <span className="grow">
            <b>{who}</b>
            <small>{d.studio && d.owner && d.studio.toLowerCase() !== d.owner.toLowerCase() ? `${d.studio} · ` : ''}responde assim que puder</small>
          </span>
          {d.phone && (
            <a className="cp-x" href={whatsappLink(d.phone, 'Oi! Estou vendo o meu painel do projeto.')} target="_blank" rel="noreferrer" aria-label="Conversar pelo WhatsApp" title="WhatsApp">
              <Icon name="whatsapp" size={17} />
            </a>
          )}
          {!inline && (
            <button type="button" className="cp-x" onClick={onClose} aria-label="Fechar a conversa">
              <Icon name="x" size={18} />
            </button>
          )}
        </header>
        <div className="cp-chat-body">
          <p className="cp-bubble is-them">
            Oi{d.client ? `, ${d.client}` : ''}! Escreva aqui que {d.owner ? 'eu respondo' : 'a equipe responde'} assim que puder.
          </p>
          {msgs.map((m) => (
            <div key={m.id} className="cp-bubble-wrap">
              <p className="cp-bubble is-me">{m.text}</p>
              <small>
                <Icon name="check" size={12} /> enviado · {hhmm(m.at)}
              </small>
            </div>
          ))}
          {mail && (
            <p className="cp-chat-note">
              <Icon name="mail" size={13} /> cópias e respostas em <b>{mail}</b>
            </p>
          )}
          <div ref={end} />
        </div>
        {erro && <p className="bf-error cp-chat-err">Não foi agora. Tente de novo ou fale pelo WhatsApp.</p>}
        {!text && (
          <div className="cp-chat-quick">
            {quick.map((q) => (
              <button key={q} type="button" onClick={() => setText(q)}>
                {q}
              </button>
            ))}
          </div>
        )}
        <footer className="cp-chat-foot">
          <textarea
            rows={1}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && window.matchMedia('(pointer: fine)').matches) {
                e.preventDefault()
                void send()
              }
            }}
            placeholder="Escreva sua mensagem…"
            spellCheck
            lang="pt-BR"
            aria-label="Mensagem"
          />
          <button type="button" className="cp-send" disabled={busy || text.trim().length < 2} onClick={() => void send()} aria-label="Enviar">
            <Icon name={busy ? 'clock' : 'arrowRight'} size={18} />
          </button>
        </footer>
      </section>
    </div>
  )
}

/** Contato do escritório: sempre à mão (ao lado no computador, no fim no celular). */
function Contact({ d }: { d: PanelPayload }) {
  const ig = d.instagram?.replace(/^@/, '')
  const site = d.website ? (/^https?:/.test(d.website) ? d.website : `https://${d.website}`) : ''
  const siteName = site.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')
  const rows: { ico: IconName; label: string; value: string; href: string; ext?: boolean }[] = [
    ...(d.phone ? [{ ico: 'whatsapp' as IconName, label: 'WhatsApp', value: 'mandar mensagem', href: whatsappLink(d.phone, 'Oi! Estou vendo o meu painel do projeto.'), ext: true }] : []),
    ...(d.email ? [{ ico: 'mail' as IconName, label: 'e-mail', value: d.email, href: `mailto:${d.email}` }] : []),
    ...(ig ? [{ ico: 'instagram' as IconName, label: 'Instagram', value: `@${ig}`, href: `https://instagram.com/${ig}`, ext: true }] : []),
    ...(site ? [{ ico: 'link' as IconName, label: 'site', value: siteName, href: site, ext: true }] : []),
  ]
  return (
    <div className="pn-contact">
      <p className="pn-contact-title">fale comigo</p>
      <div className="pn-contact-who">
        <Avatar d={d} />
        <span>
          <b>{d.owner || d.studio}</b>
          {d.owner && d.studio && d.owner.toLowerCase() !== d.studio.toLowerCase() && <small>{d.studio}</small>}
        </span>
      </div>
      <div className="pn-contact-links">
        {rows.map((r) => (
          <a key={r.label} href={r.href} {...(r.ext ? { target: '_blank', rel: 'noreferrer' } : {})} title={r.value}>
            <Icon name={r.ico} size={16} />
            <span>
              <b>{r.label}</b>
              <small>{r.value}</small>
            </span>
          </a>
        ))}
      </div>
    </div>
  )
}

const linkIcon = (url: string): IconName => {
  const u = url.toLowerCase()
  if (/drive\.google|docs\.google|dropbox|onedrive|sharepoint|1drv/.test(u)) return 'folder'
  if (/pinterest|pin\.it/.test(u)) return 'heart'
  if (/wetransfer|we\.tl/.test(u)) return 'download'
  if (/youtube|youtu\.be|vimeo/.test(u)) return 'monitor'
  if (/canva|figma/.test(u)) return 'layers'
  if (/matterport|kuula|panoee|360/.test(u)) return 'cube'
  return 'link'
}

/** Enquadramento da capa escolhido pela profissional (ponto central + aproximação, ou a foto inteira). */
function coverStyle(p?: PanelPayload['coverPos']) {
  if (!p) return undefined
  if (p.fit) return { objectFit: 'contain' as const }
  return { objectPosition: `${p.x}% ${p.y}%`, transform: p.zoom > 1 ? `scale(${p.zoom})` : undefined, transformOrigin: `${p.x}% ${p.y}%` }
}

/** Pix com o valor da parcela: QR Code e "copia e cola" que já preenchem chave, nome e valor no app do banco. */
type PixPay = NonNullable<PanelProject['payments']>[number] & { project?: string }
function PixModal({ d, pay, avisado, onPago, onClose }: { d: PanelPayload; pay: PixPay; avisado: boolean; onPago: () => Promise<boolean>; onClose: () => void }) {
  const [envio, setEnvio] = useState<'' | 'busy' | 'erro'>('')
  const [verPix, setVerPix] = useState(false)
  const quem = (d.owner || d.studio || '').split(' ')[0]
  const comprovante = d.phone ? (
    <a
      className={`btn block${avisado ? ' primary' : ''}`}
      href={whatsappLink(d.phone, `Oi! Já paguei pelo Pix: ${pay.description}${pay.project ? ` de ${pay.project}` : ''} (${money(pay.amount)}). Segue o comprovante.`)}
      target="_blank"
      rel="noreferrer"
    >
      <Icon name="whatsapp" size={15} /> mandar o comprovante
    </a>
  ) : null
  const [copied, setCopied] = useState('')
  const code = useMemo(() => pixPayload({ key: d.pix!, name: d.pixName || d.studio || 'RECEBEDOR', city: d.pixCity || 'BRASIL', amount: pay.amount, message: pay.description.normalize('NFD').replace(/[^A-Za-z0-9 ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30) }), [d, pay])
  const qr = useMemo(() => {
    const q = qrcode(0, 'M')
    q.addData(code)
    q.make()
    return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true })
  }, [code])
  const copy = (text: string, what: string) =>
    navigator.clipboard
      ?.writeText(text)
      .then(() => setCopied(what))
      .catch(() => setCopied(''))
  if (avisado && !verPix)
    return (
      <Modal title="pagamento em conferência" onClose={onClose}>
        <div className="pn-pix">
          <span className="pn-pix-ok">
            <Icon name="check" size={22} />
          </span>
          <b>aviso enviado{quem ? ` para ${quem}` : ''}</b>
          <p className="muted small">
            {money(pay.amount)}
            {pay.project ? ` · ${pay.project}` : ''}. Assim que {quem || 'a profissional'} confirmar, a parcela aparece como paga. Com tudo pago, o link dos arquivos finais aparece aqui automaticamente.
          </p>
          {comprovante}
          <button type="button" className="link small" onClick={() => setVerPix(true)}>
            ver o Pix de novo
          </button>
        </div>
      </Modal>
    )
  return (
    <Modal title={`pagar com Pix · ${money(pay.amount)}`} onClose={onClose}>
      <div className="pn-pix">
        <p className="muted small">
          {pay.description}
          {pay.project ? ` · ${pay.project}` : ''}
        </p>
        <span className="pn-pix-qr" dangerouslySetInnerHTML={{ __html: qr }} />
        <button type="button" className="btn primary block" onClick={() => copy(code, 'codigo')}>
          <Icon name={copied === 'codigo' ? 'check' : 'copy'} size={15} /> {copied === 'codigo' ? 'código copiado' : 'copiar código Pix'}
        </button>
        <small className="muted">No app do banco: Pix → copia e cola (ou leia o QR Code). O valor já vem preenchido.</small>
        <p className="pn-pix-key">
          ou pela chave: <b>{d.pix}</b>{' '}
          <button type="button" className="link small" onClick={() => copy(d.pix!, 'chave')}>
            {copied === 'chave' ? 'copiada' : 'copiar chave'}
          </button>
        </p>
        {pay.id && !avisado ? (
          <button
            type="button"
            className="btn block"
            disabled={envio === 'busy'}
            onClick={async () => {
              setEnvio('busy')
              setEnvio((await onPago()) ? '' : 'erro')
            }}
          >
            <Icon name="check" size={15} /> {envio === 'busy' ? 'enviando…' : 'já paguei'}
          </button>
        ) : (
          comprovante
        )}
        {envio === 'erro' && (
          <>
            <p className="bf-error">Não foi agora. Tente de novo ou avise pelo WhatsApp.</p>
            {comprovante}
          </>
        )}
        <small className="muted">Depois de pagar, toque em “já paguei”. {d.owner || d.studio} confere e confirma; com tudo pago, o link dos arquivos finais aparece neste painel automaticamente.</small>
      </div>
    </Modal>
  )
}
