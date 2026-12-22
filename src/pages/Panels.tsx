import { useOnline } from '../visitas'
import { VistoChip } from '../components/Visitas'
import { EmailsCliente } from '../components/EmailsCliente'
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../store'
import { useAccess } from '../access'
import { Icon } from '../components/Icon'
import { Empty, FitValue, Modal } from '../components/ui'
import { DateInput } from '../components/DateInput'
import { askDelete, toast } from '../components/dialog'
import { ClientPanelPublic, TESTE_ABA } from '../components/ClientPanelPublic'
import { PanelControls, PanelLookControls, createPanel, panelMessage, type LookDraft } from '../components/ClientPanel'
import { entregaDe, lookLink, panelLink, panelPayload, type PanelPayload } from '../clientPanel'
import { CLOUD } from '../cloud'
import { go } from '../router'
import { fmtDate, money, projectPaid, projectTotal, statusInfo, today, whatsappLink } from '../utils'
import type { Client, Payment, Project, ProjectPhase } from '../types'
import { rdlMode } from '../rdl'
import { currentEvent, eventMessage, panelEvents } from '../panelUpdates'
import { linkPainel, listarReservas, servicosDe, unidade, type Reserva } from '../rdlReserva'

/* Painel do cliente: todos os clientes num lugar só. Ver quem já tem painel no ar, copiar ou mandar o link,
   ver como o cliente vê e criar o painel de quem ainda não tem, sem precisar abrir a ficha. */

export default function Panels({ id }: { id?: string }) {
  if (id) return <PanelEditor id={id} />
  return <PanelList />
}

/** Abre a demanda já no envio para aprovação. */
const sendTo = (projectId: string) => {
  go('projetos', projectId)
  try {
    sessionStorage.setItem('abrir-envio', projectId)
  } catch {
    /* sem sessionStorage: só abre a demanda */
  }
}

/* Novo envio: escolhe a demanda (de orçamento aprovado), o painel do cliente nasce se ainda não existe
   e abre direto o envio das imagens/arquivos. Orçamento aprovado sem demanda: leva para fechar. */
function NewSend({ onClose }: { onClose: () => void }) {
  const { data, upsert, userId } = useStore()
  const { has } = useAccess()
  const [busy, setBusy] = useState('')
  const [q, setQ] = useState('')
  const t = q.trim().toLowerCase()
  const nameOf = (id: string) => data.clients.find((c) => c.id === id)?.name ?? ''
  const projs = data.projects
    .filter((p) => p.status !== 'cancelado' && !p.deliveredDate && p.clientId)
    .filter((p) => !t || `${p.title} ${nameOf(p.clientId)}`.toLowerCase().includes(t))
    .sort((a, b) => (b.startDate || '').localeCompare(a.startDate || ''))
  const quotes = data.quotes.filter((x) => x.status === 'aprovado' && !x.projectId && x.clientId && (!t || `${x.title} ${nameOf(x.clientId)}`.toLowerCase().includes(t)))
  const pick = async (p: Project) => {
    const c = data.clients.find((x) => x.id === p.clientId)
    if (!c) return
    setBusy(p.id)
    if (!c.panel?.enabled) await createPanel(data, c, has, userId, upsert)
    setBusy('')
    onClose()
    sendTo(p.id)
  }
  return (
    <Modal title="novo envio" onClose={onClose}>
      <p className="muted small">Escolha a demanda. O painel do cliente é criado sozinho (se ainda não existir) e você já cai no envio dos arquivos.</p>
      {projs.length + quotes.length > 6 && <input className="pnl-find" value={q} onChange={(e) => setQ(e.target.value)} placeholder="buscar cliente ou projeto" aria-label="Buscar" />}
      {projs.length === 0 && quotes.length === 0 ? (
        <p className="muted">Nenhuma demanda em andamento. Quando um orçamento for aprovado, ele aparece aqui.</p>
      ) : (
        <ul className="pnl-pick">
          {projs.map((p) => (
            <li key={p.id}>
              <button disabled={!!busy} onClick={() => void pick(p)}>
                <span className="grow">
                  <b>{p.title}</b>
                  <small>{nameOf(p.clientId)}{data.clients.find((c) => c.id === p.clientId)?.panel?.enabled ? ' · painel no ar' : ''}</small>
                </span>
                <Icon name={busy === p.id ? 'clock' : 'chevronR'} size={16} />
              </button>
            </li>
          ))}
          {quotes.map((x) => (
            <li key={x.id}>
              <button onClick={() => (onClose(), go('orcamentos', x.id))}>
                <span className="grow">
                  <b>{x.title || 'orçamento aprovado'}</b>
                  <small>{nameOf(x.clientId)} · aprovado, falta criar a demanda</small>
                </span>
                <Icon name="chevronR" size={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  )
}

function PanelList() {
  const { data, upsert, userId } = useStore()
  const { has } = useAccess()
  const [q, setQ] = useState('')
  const [past, setPast] = useState(false)
  const [folds, setFolds] = useState<Record<string, boolean>>({})
  const [one, setOne] = useState('')
  const [peek, setPeek] = useState<Client | null>(null)
  const [emails, setEmails] = useState('') // cliente com a lista de e-mails aberta
  const emailsDe = data.clients.find((x) => x.id === emails && x.panel)
  const [busy, setBusy] = useState('')
  const [novo, setNovo] = useState(false)
  const [teste, setTeste] = useState(false)
  // RDL: o painel da vistoria nasce sozinho quando o morador assina (e o link vai por e-mail)
  const RDL = rdlMode()
  const [reservas, setReservas] = useState<Reserva[]>([])
  useEffect(() => {
    if (RDL) void listarReservas().then((l) => setReservas(l.filter((r) => !r.cancelada)), () => undefined)
  }, [RDL])
  const comReserva = new Set(reservas.map((r) => r.status.cliente).filter(Boolean) as string[])
  const rows = useMemo(() => {
    const t = q.trim().toLowerCase()
    return data.clients
      .filter((c) => !c.archived && !comReserva.has(c.id) && (!t || c.name.toLowerCase().includes(t)))
      .map((c) => {
        const projects = data.projects.filter((p) => p.clientId === c.id)
        const main = projects.find((p) => !p.deliveredDate) ?? projects[0]
        const phase = main?.phases?.find((x) => !x.done)?.name
        const approved = data.quotes.some((x) => x.clientId === c.id && x.status === 'aprovado') || projects.length > 0
        // ativo: tem demanda em andamento, algo a receber ou contrato esperando assinatura
        const vivos = projects.filter((p) => p.status !== 'cancelado')
        const aberto = vivos.some((p) => !p.deliveredDate)
        const devendo = vivos.some((p) => projectTotal(p) - projectPaid(p) > 0.5)
        const assinar = (data.contracts ?? []).some((k) => k.clientId === c.id && k.status === 'enviado')
        const ativo = aberto || devendo || assinar || !vivos.length
        const entregue = vivos.map((p) => p.deliveredDate ?? '').sort().pop() ?? ''
        const prazo = vivos.filter((p) => !p.deliveredDate).map((p) => p.dueDate ?? '9999').sort()[0] ?? '9999'
        return { c, on: !!c.panel?.enabled, approved, main, phase, ativo, entregue, prazo }
      })
      .sort((a, b) => a.prazo.localeCompare(b.prazo) || a.c.name.localeCompare(b.c.name))
  }, [data, q, reservas]) // eslint-disable-line react-hooks/exhaustive-deps
  const live = rows.filter((r) => r.on && r.ativo)
  const online = useOnline(live.map((r) => r.c.panel?.token ?? ''))
  // já entregues e pagos: ficam guardados num grupo à parte, do mais recente pro mais antigo
  const done = rows.filter((r) => r.on && !r.ativo).sort((a, b) => b.entregue.localeCompare(a.entregue))
  const liveIds = new Set(live.map((r) => r.c.id))
  const signs = (data.contracts ?? []).filter((k) => liveIds.has(k.clientId) && k.status === 'enviado').length
  const toReceive = data.projects.filter((p) => liveIds.has(p.clientId) && p.status !== 'cancelado').reduce((n, p) => n + Math.max(0, projectTotal(p) - projectPaid(p)), 0)
  const ready = rows.filter((r) => !r.on && r.approved && r.ativo)
  const rest = rows.filter((r) => !r.on && (!r.approved || !r.ativo)).sort((a, b) => a.c.name.localeCompare(b.c.name))

  const create = async (c: Client) => {
    setBusy(c.id)
    await createPanel(data, c, has, userId, upsert)
    setBusy('')
    toast(`Painel de ${c.name.split(' ')[0]} no ar. Agora é só mandar o link.`)
  }

  const Row = ({ r }: { r: (typeof rows)[number] }) => {
    const { c, on, main } = r
    const link = on && c.panel ? panelLink(userId, c.panel.token, c.panel.short) : ''
    const phases = main?.phases ?? []
    const done = phases.filter((x) => x.done).length
    const now = phases.find((x) => !x.done)
    const pct = main ? (phases.length ? Math.round((done / phases.length) * 100) : main.deliveredDate ? 100 : 0) : 0
    // pagamentos de todos os projetos que aparecem no painel (igual ao que o cliente vê)
    const shown = data.projects.filter((p) => p.clientId === c.id && !(c.panel?.hideProjects ?? []).includes(p.id))
    const total = shown.reduce((n, p) => n + projectTotal(p), 0)
    const paid = shown.reduce((n, p) => n + projectPaid(p), 0)
    const payPct = total > 0 ? Math.min(100, Math.round((paid / total) * 100)) : 0
    const toSign = (data.contracts ?? []).filter((k) => k.clientId === c.id && k.status === 'enviado').length
    const docs = (data.docs ?? []).filter((x) => x.clientId === c.id).length
    // o momento atual (sinal, prévia, saldo, entrega) com a mensagem de WhatsApp pronta
    const ev = on ? currentEvent(panelEvents(data, c)) : undefined
    // a cliente tocou em "já paguei" no painel: um toque confirma (e libera os arquivos, se estiver tudo pago)
    const avisos = shown.filter((p) => p.status !== 'cancelado').flatMap((p) => p.payments.filter((x) => x.claimedAt && !x.paidDate).map((x) => ({ p, x })))
    const mudaParcela = (p: Project, id: string, patch: Partial<Payment>) => upsert('projects', { ...p, payments: p.payments.map((x) => (x.id === id ? { ...x, ...patch } : x)) })
    return (
      <article className={`card pnl-card ${on ? 'is-on' : ''}`}>
        <header className="pnl-head">
          <button type="button" className="pnl-open" onClick={() => (main ? go('projetos', main.id) : go('clientes', c.id))} title={main ? 'abrir a demanda' : 'abrir o perfil'}>
            <span className="pnl-avatar">{(c.name || '?')[0].toUpperCase()}</span>
            <span className="grow">
              <b>{c.name}</b>
              <small className="muted">{main ? main.title : 'sem demanda ainda'}</small>
            </span>
            <Icon name="chevronR" size={14} />
          </button>
          {on && c.panel?.publishedAt ? (
            <VistoChip c={c} online={online[c.panel.token]} />
          ) : (
            <span className={`pnl-state ${on ? 'is-on' : ''}`}>
              <i /> {on ? 'no ar' : 'sem painel'}
            </span>
          )}
        </header>
        {main && (
          <div className="pnl-facts">
            <div className="pnl-fact is-wide">
              <span>{main.deliveredDate ? 'situação' : 'etapa atual'}</span>
              <b>{main.deliveredDate ? 'entregue' : now?.name ?? statusInfo(main.status).label}</b>
              {phases.length > 0 && (
                <div className="pnl-bar" aria-label={`${pct}% concluído`}>
                  <i style={{ width: `${pct}%` }} />
                </div>
              )}
            </div>
            <div className="pnl-fact">
              <span>{main.deliveredDate ? 'entregue em' : 'entrega'}</span>
              {/* dá para mudar a data aqui mesmo: prevista, ou a da entrega quando já foi entregue */}
              <DateInput
                className={`pnl-date ${main.deliveredDate || main.dueDate ? '' : 'is-empty'}`}
                value={main.deliveredDate ?? main.dueDate ?? ''}
                onChange={(e) => e.target.value && upsert('projects', { ...main, ...(main.deliveredDate ? { deliveredDate: e.target.value } : { dueDate: e.target.value }) })}
                aria-label={main.deliveredDate ? 'Data em que foi entregue' : 'Entrega prevista'}
                title="Toque para mudar a data"
              />
            </div>
            <div className="pnl-fact">
              <span>{shown.length > 1 ? `pago · ${shown.length} projetos` : 'pago'}</span>
              {total > 0 ? (
                <>
                  <b className="pnl-big">{payPct}%</b>
                  <small className="pnl-small">
                    {money(paid)} de {money(total)}
                  </small>
                </>
              ) : (
                <b>—</b>
              )}
            </div>
            {(toSign > 0 || docs > 0) && (
              <div className="pnl-fact">
                <span>documentos</span>
                <b>{toSign ? `${toSign} para assinar` : `${docs} na ficha`}</b>
              </div>
            )}
          </div>
        )}
        {on && c.panel?.next && (c.panel.next.date || c.panel.next.text) && (
          <p className="pnl-next">
            <Icon name="calendar" size={14} /> próximo encontro: <b>{[c.panel.next.date ? fmtDate(c.panel.next.date) : '', c.panel.next.text].filter(Boolean).join(' · ')}</b>
          </p>
        )}
        {on && c.panel?.publishedAt && (
          <p className="muted small pnl-when">
            no ar desde {fmtDate(c.panel.publishedAt.slice(0, 10))} ·{' '}
            {c.panel.visitas?.length ? `${c.panel.visitas.length === 1 ? '1 visita' : `${c.panel.visitas.length} visitas`}` : c.panel.lastViewedAt ? <b className="pnl-seen">abriu em {fmtDate(c.panel.lastViewedAt.slice(0, 10))}</b> : 'ainda não abriu'} ·{' '}
            <button type="button" className="link small" onClick={() => setEmails(c.id)}>
              {c.panel.notifyEmail ? `e-mails enviados${c.panel.mailOff ? ' (automáticos desligados)' : ''}` : 'sem e-mail cadastrado'}
            </button>
          </p>
        )}
        {on &&
          avisos.map(({ p, x }) => (
            <div className="pnl-msg is-pago" key={x.id}>
              <span className="pnl-msg-ico">
                <Icon name="wallet" size={15} />
              </span>
              <span className="grow">
                <small>avisou que pagou · confira no banco</small>
                <b>
                  {money(x.amount)} · {p.title}
                </b>
              </span>
              <button type="button" className="pnl-btn is-main" onClick={() => mudaParcela(p, x.id, { paidDate: today(), claimedAt: undefined, claimBack: undefined })}>
                <Icon name="check" size={14} /> confirmar
              </button>
              <button type="button" className="pnl-btn" title="A cobrança volta para o painel do cliente" onClick={() => mudaParcela(p, x.id, { claimedAt: undefined, claimBack: new Date().toISOString() })}>
                não caiu
              </button>
            </div>
          ))}
        {on && ev && !(ev.kind === 'saldo' && avisos.some((a) => a.p.id === ev.project.id)) && (
          <div className="pnl-msg">
            <span className="pnl-msg-ico">
              <Icon name="chat" size={15} />
            </span>
            <span className="grow">
              <small>mensagem pronta · {ev.label}</small>
              <b>{ev.project.title}</b>
            </span>
            {c.phone && (
              <a className="pnl-btn is-main" href={whatsappLink(c.phone, eventMessage(ev, c.name, link))} target="_blank" rel="noreferrer" title="mandar no WhatsApp">
                <Icon name="whatsapp" size={14} /> mandar
              </a>
            )}
            <button className="pnl-btn" onClick={() => setEmails(c.id)} title="mandar por e-mail" aria-label="Mandar por e-mail">
              <Icon name="mail" size={14} />
            </button>
            <button className="pnl-btn" onClick={() => navigator.clipboard?.writeText(eventMessage(ev, c.name, link)).then(() => toast('Mensagem copiada.'), () => toast('Não deu para copiar.'))} title="copiar a mensagem">
              <Icon name="copy" size={14} />
            </button>
          </div>
        )}
        <div className="pnl-actions">
          {on ? (
            <>
              {main && !RDL && (
                <button className="pnl-btn is-main" onClick={() => sendTo(main.id)}>
                  <Icon name="upload" size={14} /> enviar para aprovar
                </button>
              )}
              <button className={`pnl-btn ${main && !RDL ? '' : 'is-main'}`} onClick={() => go('paineis', c.id)}>
                <Icon name="edit" size={14} /> editar ao vivo
              </button>
              {link ? (
                <a className="pnl-btn is-ico" href={lookLink(userId, c.panel!.token)} target="_blank" rel="noreferrer" aria-label="Ver como o cliente vê" title="ver como o cliente vê">
                  <Icon name="eye" size={15} />
                </a>
              ) : (
                <button className="pnl-btn" onClick={() => setPeek(c)}>
                  <Icon name="eye" size={14} /> ver como o cliente vê
                </button>
              )}
              {c.phone && (
                <a className="pnl-btn is-ico" href={whatsappLink(c.phone, panelMessage(c, link))} target="_blank" rel="noreferrer" aria-label="Mandar o link no WhatsApp" title="mandar o link no WhatsApp">
                  <Icon name="whatsapp" size={15} />
                </a>
              )}
              <button className="pnl-btn is-ico" onClick={() => navigator.clipboard?.writeText(link).then(() => toast('Link copiado.'), () => toast(link))} aria-label="Copiar o link" title="copiar o link">
                <Icon name="copy" size={15} />
              </button>
            </>
          ) : (
            <button className="pnl-btn is-main" disabled={busy === c.id} onClick={() => void create(c)}>
              <Icon name="link" size={14} /> {busy === c.id ? 'criando…' : 'criar o painel'}
            </button>
          )}

        </div>
      </article>
    )
  }

  // por que o cliente está aqui (para lembrar de quem se trata sem abrir)
  const why = (r: (typeof rows)[number]) => {
    const vivos = data.projects.filter((p) => p.clientId === r.c.id && p.status !== 'cancelado')
    const due = vivos.reduce((n, p) => n + Math.max(0, projectTotal(p) - projectPaid(p)), 0)
    if (!vivos.length) return r.approved ? 'orçamento aprovado, sem demanda ainda' : 'sem orçamento aprovado'
    if (vivos.some((p) => !entregaDe(p))) return r.phase ? `em andamento · ${r.phase}` : 'em andamento'
    if (due > 0.5) return `entregue${r.entregue ? ` em ${fmtDate(r.entregue)}` : ''} · falta receber ${money(due)}`
    return `entregue${r.entregue ? ` em ${fmtDate(r.entregue)}` : ''}`
  }
  const fold = (title: string, hint: string, list: typeof rows, start?: boolean) => {
    const open = folds[title] ?? !!start
    const setOpen = (f: (v: boolean) => boolean) => setFolds((m) => ({ ...m, [title]: f(open) }))
    return (
      <section className="pnl-group pnl-past">
        <button className="pnl-past-head" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
          <Icon name="users" size={14} />
          <span className="grow">
            <b>{title}</b>
            <small className="muted">{hint}</small>
          </span>
          <small className="pnl-past-n">{list.length}</small>
          <Icon name={open ? 'chevronD' : 'chevronR'} size={15} />
        </button>
        {open && (
          <ul className="pnl-past-list">
            {list.map((r) => (
              <li key={r.c.id} className={`pnl-fold-li ${one === r.c.id ? 'is-open' : ''}`}>
                <button className="pnl-fold-row" onClick={() => (r.main ? go('projetos', r.main.id) : go('clientes', r.c.id))} title={r.main ? 'abrir a demanda' : 'abrir o perfil'}>
                  <span className="pnl-avatar">{(r.c.name || '?')[0].toUpperCase()}</span>
                  <span className="grow">
                    <b>{r.c.name}</b>
                    <small className="muted">{[r.main?.title, why(r)].filter(Boolean).join(' · ')}</small>
                  </span>
                </button>
                <button type="button" className="pnl-fold-more" onClick={() => setOne((v) => (v === r.c.id ? '' : r.c.id))} aria-expanded={one === r.c.id} aria-label="ver o painel deste cliente">
                  <Icon name={one === r.c.id ? 'chevronD' : 'chevronR'} size={15} />
                </button>
                {one === r.c.id && (
                  <div className="pnl-fold-body">
                    <Row r={r} />
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    )
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">clientes</p>
          <h1>
            painel <em>do cliente</em>
          </h1>
          <p className="muted">Um link por cliente: imagens, prazos, pagamentos e contratos. Atualiza sozinho.</p>
        </div>
        {!RDL && (
          <div className="row gap-s wrap">
            <button className="btn" onClick={() => setTeste(true)}>
              <Icon name="eye" size={15} /> painel de teste
            </button>
            <button className="btn primary" onClick={() => setNovo(true)}>
              <Icon name="plus" size={15} /> novo envio
            </button>
          </div>
        )}
      </div>
      {novo && <NewSend onClose={() => setNovo(false)} />}
      {teste && <DemoPanel onClose={() => setTeste(false)} />}

      <div className="pnl-stats">
        <div className="pnl-stat">
          <span className="pnl-stat-ico">
            <Icon name="link" size={16} />
          </span>
          <b>{live.length}</b>
          <small>{live.length === 1 ? 'cliente ativo' : 'clientes ativos'}</small>
        </div>
        <div className="pnl-stat is-b">
          <span className="pnl-stat-ico">
            <Icon name="users" size={16} />
          </span>
          <b>{ready.length}</b>
          <small>aprovaram, sem painel</small>
        </div>
        <div className="pnl-stat">
          <span className="pnl-stat-ico">
            <Icon name="pen" size={16} />
          </span>
          <b>{signs}</b>
          <small>{signs === 1 ? 'contrato para assinar' : 'contratos para assinar'}</small>
        </div>
        <div className="pnl-stat is-b">
          <span className="pnl-stat-ico">
            <Icon name="wallet" size={16} />
          </span>
          <FitValue className="pnl-num">{money(toReceive)}</FitValue>
          <small>a receber dos clientes ativos</small>
        </div>
      </div>

      <div className="pnl-top">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="buscar cliente…" aria-label="Buscar cliente" />
      </div>

      {RDL && <PaineisVistoria reservas={reservas} q={q} />}

      {RDL && reservas.length > 0 && !live.length && !ready.length ? null : !live.length && !ready.length && !done.length ? (
        <Empty icon="link" title="nenhum cliente com orçamento aprovado" text="Quando um cliente aprovar um orçamento (ou tiver uma demanda), ele aparece aqui para você criar o painel." />
      ) : (
        <>
          {live.length > 0 && (
            <section className="pnl-group">
              <p className="pnl-group-title">
                <i className="is-on" /> ativos <small>{live.length}</small>
              </p>
              <div className="pnl-list">
                {live.map((r) => (
                  <Row key={r.c.id} r={r} />
                ))}
              </div>
            </section>
          )}
          {ready.length > 0 && fold('aprovaram, ainda sem painel', 'toque no cliente para ver de qual projeto se trata', ready, true)}
        </>
      )}
      {done.length > 0 && (
        <section className="pnl-group pnl-past">
          <button className="pnl-past-head" onClick={() => setPast((v) => !v)} aria-expanded={past}>
            <Icon name="check" size={14} />
            <span className="grow">
              <b>já entregues</b>
              <small className="muted">entregues e pagos · o painel continua no ar</small>
            </span>
            <small className="pnl-past-n">{done.length}</small>
            <Icon name={past ? 'chevronD' : 'chevronR'} size={15} />
          </button>
          {past && (
            <ul className="pnl-past-list">
              {done.map(({ c, main, entregue }) => {
                const link = c.panel ? panelLink(userId, c.panel.token, c.panel.short) : ''
                return (
                  <li key={c.id}>
                    <span className="pnl-avatar">{(c.name || '?')[0].toUpperCase()}</span>
                    <span className="grow">
                      <b>{c.name}</b>
                      <small className="muted">{[main?.title, entregue ? `entregue em ${fmtDate(entregue)}` : ''].filter(Boolean).join(' · ')}</small>
                    </span>
                    <a className="pnl-btn" href={link ? lookLink(userId, c.panel!.token) : undefined} onClick={(e) => { if (!link) { e.preventDefault(); setPeek(c) } }} target="_blank" rel="noreferrer" aria-label={`Ver o painel de ${c.name}`} title="ver como o cliente vê">
                      <Icon name="eye" size={14} />
                    </a>
                    <button className="pnl-btn" onClick={() => go('paineis', c.id)} aria-label={`Editar o painel de ${c.name}`} title="editar">
                      <Icon name="edit" size={14} />
                    </button>
                    <button className="pnl-btn" onClick={() => navigator.clipboard?.writeText(link).then(() => toast('Link copiado.'), () => toast(link))} aria-label="Copiar link" title="copiar link">
                      <Icon name="copy" size={14} />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      )}
      {rest.length > 0 && fold('outros clientes, sem painel', 'orçamentos não fechados ou já entregues e pagos', rest)}

      {emailsDe && <EmailsCliente c={emailsDe} onClose={() => setEmails('')} />}
      {peek?.panel && (
        <Modal wide title={`painel de ${peek.name.split(' ')[0]}`} onClose={() => setPeek(null)}>
          <div className="pn-peek">
            <ClientPanelPublic id={peek.panel.token} data={panelPayload(data, peek, peek.panel, has)} preview />
          </div>
        </Modal>
      )}
    </div>
  )
}

/* ---------------- RDL: painéis da vistoria (automáticos) ---------------- */

function PaineisVistoria({ reservas, q }: { reservas: Reserva[]; q: string }) {
  const t = q.trim().toLowerCase()
  const lista = reservas.filter((r) => !t || r.dados.nome.toLowerCase().includes(t))
  const situacao = (r: Reserva) => {
    const s = r.status
    if (s.laudo) return 'laudo entregue'
    if (s.data) return `vistoria em ${fmtDate(s.data)}${s.hora ? ` às ${s.hora}` : ''}`
    if (s.sinal) return 'pago · aguardando a data da MRV'
    return 'assinou · falta o sinal'
  }
  const msg = (r: Reserva) =>
    `Oi, ${r.dados.nome.split(' ')[0]}! Este é o seu painel da RDL Engenharia: contrato, pagamento, data da vistoria, laudo e ART, tudo num lugar só. Guarde este link:\n${linkPainel(r)}`
  return (
    <section className="pnl-group">
      <p className="pnl-group-title">
        <i className="is-on" /> painéis da vistoria · automáticos <small>{lista.length}</small>
      </p>
      <p className="muted small pnl-auto-note">
        <Icon name="check" size={13} /> O painel nasce sozinho quando o morador assina e o link vai por e-mail. Quando você confirma o pagamento, ele recebe outro e-mail apresentando o painel para acompanhar tudo.
      </p>
      {!lista.length ? (
        <p className="muted small">Nenhuma reserva ainda.</p>
      ) : (
        <div className="pnl-list">
          {lista.map((r) => {
            const sv = servicosDe(r.dados)
            const pago = !!r.status.sinal
            return (
              <article key={r.id} className="card pnl-card is-on">
                <header className="pnl-head">
                  <span className="pnl-avatar">{(r.dados.nome || '?')[0].toUpperCase()}</span>
                  <span className="grow">
                    <b>{r.dados.nome}</b>
                    <small className="muted">
                      {unidade(r.dados)} · {[sv.vistoria && 'vistoria', sv.reforma && 'ART de reforma'].filter(Boolean).join(' + ')}
                    </small>
                  </span>
                  <span className={`pnl-state ${pago ? 'is-on' : ''}`}>
                    <i /> {pago ? 'pago' : 'no ar'}
                  </span>
                </header>
                <p className="pnl-next">
                  <Icon name="calendar" size={14} /> <b>{situacao(r)}</b>
                </p>
                <div className="pnl-actions">
                  <a className="pnl-btn is-main" href={linkPainel(r)} target="_blank" rel="noreferrer">
                    <Icon name="eye" size={14} /> abrir o painel
                  </a>
                  {r.dados.tel && (
                    <a className="pnl-btn" href={whatsappLink(r.dados.tel, msg(r))} target="_blank" rel="noreferrer">
                      <Icon name="whatsapp" size={14} /> mandar
                    </a>
                  )}
                  <button className="pnl-btn" onClick={() => navigator.clipboard?.writeText(linkPainel(r)).then(() => toast('Link copiado.'), () => toast(linkPainel(r)))}>
                    <Icon name="copy" size={14} /> copiar link
                  </button>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )
}

/* ---------------- editor do painel em tempo real ---------------- */

/** Editar o painel de um cliente vendo, ao lado, exatamente o que ele vê (computador ou celular). */
/* ---------------- painel de teste: tudo de mentirinha, só na tela (não cria cliente nem mexe no financeiro) ---------------- */

const DEMO: Record<string, { title: string; phases: string[] }> = {
  renders: { title: 'Renders da sala e cozinha', phases: ['briefing e referências', 'cenas para aprovar', 'renders', 'ajustes', 'entrega dos arquivos'] },
  modelagem: { title: 'Modelagem 3D do apartamento', phases: ['briefing e medidas', 'modelagem', 'conferência do modelo', 'entrega'] },
  completo: { title: 'Modelagem 3D e renders', phases: ['briefing e medidas', 'modelagem', 'cenas para aprovar', 'renders', 'ajustes', 'entrega'] },
  executivo: { title: 'Detalhamento executivo da marcenaria', phases: ['levantamento', 'pranchas', 'conferência', 'entrega'] },
}
const DEMO_LABEL: Record<string, string> = { renders: 'renders', modelagem: 'modelagem 3D', completo: 'modelagem + renders', executivo: 'executivo' }

function DemoPanel({ onClose }: { onClose: () => void }) {
  const { data } = useStore()
  const { has } = useAccess()
  const [kind, setKind] = useState('renders')
  const [done, setDone] = useState<number>(1)
  const [sinal, setSinal] = useState(true)
  const [saldo, setSaldo] = useState(false)
  const cfg = DEMO[kind]
  const payload = useMemo(() => {
    const now = new Date()
    const day = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString().slice(0, 10)
    // imagens de verdade dos seus envios (só você vê, é só para testar)
    const real = data.projects.flatMap((p) => p.review ?? []).filter((x) => x.versions.length).slice(-2)
    const stage = kind === 'executivo' ? 'executivo' : kind === 'modelagem' ? 'modelagem' : 'renders'
    const project = {
      id: 'teste-demanda',
      clientId: 'teste',
      title: cfg.title,
      service: '',
      quantity: 1,
      description: '',
      status: done >= cfg.phases.length ? 'entregue' : 'producao',
      priority: 'media',
      startDate: day(-10),
      dueDate: day(12),
      deliveredDate: done >= cfg.phases.length ? day(0) : null,
      value: 1800,
      discount: 0,
      payments: [
        { id: 'p1', description: 'sinal (50%)', amount: 900, dueDate: day(-10), paidDate: sinal ? day(-10) : null, method: 'pix', on: 'fechamento' },
        { id: 'p2', description: 'saldo na entrega', amount: 900, dueDate: day(12), paidDate: saldo ? day(0) : null, method: 'pix', on: 'conclusao' },
      ],
      revisionsIncluded: 2,
      revisionsUsed: 0,
      estimatedHours: 0,
      timeLogs: [],
      tasks: [],
      filesLink: '',
      timerStart: null,
      notes: '',
      createdAt: now.toISOString(),
      phases: cfg.phases.map((name, i) => ({ id: `f${i}`, name, done: i < done, start: day(-10 + i * 5), due: day(-6 + i * 5) })),
      review: done >= 2 ? real.map((x, i) => ({ ...x, id: `teste-${i}`, stage, status: 'enviada' as const, approvedVersion: undefined, due: undefined })) : [],
    } as unknown as Project
    const client = { id: 'teste', name: 'Cliente Teste', company: '', type: 'final', email: '', phone: '', instagram: '', city: '', document: '', origin: '', notes: '', favorite: false, history: [] } as unknown as Client
    const panel = { token: 'teste', enabled: true, showPayments: true, publishedAt: now.toISOString(), next: { date: day(3), text: 'apresentação das cenas' } }
    return panelPayload({ ...data, clients: [client], projects: [project] }, client, panel, has)
  }, [data, has, kind, done, sinal, saldo, cfg])
  // aba nova: o mesmo painel de teste em tela cheia, como o cliente abre (no computador ou, pelo link, no celular)
  useEffect(() => {
    try {
      localStorage.setItem(TESTE_ABA, JSON.stringify(payload))
    } catch {
      /* sem espaço: a aba nova mostra o aviso */
    }
  }, [payload])
  return (
    <Modal wide title="painel de teste" onClose={onClose}>
      <div className="pnl-demo">
        <div className="pnl-demo-bar">
          <div className="row gap-s wrap pnl-demo-top">
            <p className="muted small grow">Um cliente de mentirinha, só na sua tela: não cria cliente, não manda nada e não entra no financeiro. Mude o serviço e marque as etapas para ver como o cliente vê.</p>
            <a className="btn primary" href="#/cliente/teste-aba" target="_blank" rel="noreferrer">
              <Icon name="monitor" size={15} /> abrir em nova aba
            </a>
          </div>
          <div className="pnl-demo-row">
            <span className="pnl-demo-k">serviço</span>
            <div className="segmented">
              {Object.keys(DEMO).map((k) => (
                <button key={k} className={kind === k ? 'active' : ''} onClick={() => (setKind(k), setDone(Math.min(done, DEMO[k].phases.length)))}>
                  {DEMO_LABEL[k]}
                </button>
              ))}
            </div>
          </div>
          <div className="pnl-demo-row">
            <span className="pnl-demo-k">etapas</span>
            <div className="pnl-demo-steps">
              {cfg.phases.map((name, i) => (
                <label key={name} className={i < done ? 'is-done' : ''}>
                  <input type="checkbox" checked={i < done} onChange={() => setDone(i < done ? i : i + 1)} />
                  {name}
                </label>
              ))}
            </div>
          </div>
          <div className="pnl-demo-row">
            <span className="pnl-demo-k">pagamentos</span>
            <div className="pnl-demo-steps">
              <label className={sinal ? 'is-done' : ''}>
                <input type="checkbox" checked={sinal} onChange={() => setSinal((v) => !v)} /> sinal pago
              </label>
              <label className={saldo ? 'is-done' : ''}>
                <input type="checkbox" checked={saldo} onChange={() => setSaldo((v) => !v)} /> saldo pago
              </label>
            </div>
          </div>
        </div>
        <div className="pn-peek">
          <ClientPanelPublic id="teste" data={payload} preview demo />
        </div>
      </div>
    </Modal>
  )
}

/** Bloco do editor que abre e fecha; lembra como você deixou (só neste aparelho). */
function Caixa({ id, icon, title, open, children }: { id: string; icon: string; title: string; open?: boolean; children: ReactNode }) {
  const k = `pe-caixa:${id}`
  const [on, setOn] = useState(() => {
    try {
      const v = sessionStorage.getItem(k)
      return v === null ? !!open : v === '1'
    } catch {
      return !!open
    }
  })
  return (
    <section className={`card pe-box ${on ? 'is-open' : ''}`}>
      <button
        type="button"
        className="pe-box-title"
        aria-expanded={on}
        onClick={() => {
          setOn(!on)
          try {
            sessionStorage.setItem(k, on ? '0' : '1')
          } catch {
            /* só não lembra */
          }
        }}
      >
        <Icon name={icon} size={14} /> <span className="grow">{title}</span> <Icon name={on ? 'chevronD' : 'chevronR'} size={15} />
      </button>
      {on && children}
    </section>
  )
}

export function PanelEditor({ id }: { id: string }) {
  const { data, upsert, userId } = useStore()
  const { has } = useAccess()
  const [width, setWidth] = useState<'pc' | 'cel'>('pc')
  const [tab, setTab] = useState<'editar' | 'ver'>('editar')
  const [busy, setBusy] = useState(false)
  const [draft, setDraft] = useState<LookDraft | undefined>()
  const c = data.clients.find((x) => x.id === id)
  if (!c) return <Empty icon="users" title="cliente não encontrado" />
  const on = !!c.panel?.enabled
  const link = on && c.panel ? panelLink(userId, c.panel.token, c.panel.short) : ''
  const projects = data.projects.filter((p) => p.clientId === c.id && !(c.panel?.hideProjects ?? []).includes(p.id))
  // em andamento primeiro; entregues recolhidos, do mais recente para o mais antigo
  const lista = [...projects].sort((a, b) => Number(!!a.deliveredDate) - Number(!!b.deliveredDate) || (b.deliveredDate ?? '').localeCompare(a.deliveredDate ?? ''))
  const saveProject = (p: Project, patch: Partial<Project>) => upsert('projects', { ...p, ...patch })
  const setPhase = (p: Project, i: number, patch: Partial<ProjectPhase>) => saveProject(p, { phases: (p.phases ?? []).map((x, j) => (j === i ? { ...x, ...patch, ...('done' in patch ? { doneAt: patch.done ? today() : undefined } : {}) } : x)) })

  return (
    <div className="page pe-page">
      <div className="pe-top">
        <button className="btn small ghost" onClick={() => go('paineis')}>
          <Icon name="chevronL" size={14} /> painéis
        </button>
        <span className="grow pe-title">
          <b>painel de {c.name}</b>
          <small className={`pnl-state ${on ? 'is-on' : ''}`}>
            <i /> {on ? 'no ar · salva sozinho' : 'ainda não está no ar'}
          </small>
        </span>
        {on ? (
          <span className="pnl-actions">
            {c.phone && (
              <a className="pnl-btn is-main" href={whatsappLink(c.phone, panelMessage(c, link))} target="_blank" rel="noreferrer">
                <Icon name="whatsapp" size={14} /> mandar link
              </a>
            )}
            <button className="pnl-btn" onClick={() => navigator.clipboard?.writeText(link).then(() => toast('Link copiado.'), () => toast(link))}>
              <Icon name="copy" size={14} /> copiar link
            </button>
          </span>
        ) : (
          <button
            className="pnl-btn is-main"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              await createPanel(data, c, has, userId, upsert)
              setBusy(false)
              toast('Painel no ar.')
            }}
          >
            <Icon name="link" size={14} /> {busy ? 'criando…' : 'colocar no ar'}
          </button>
        )}
      </div>

      <div className="pe-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'editar'} className={tab === 'editar' ? 'is-on' : ''} onClick={() => setTab('editar')}>
          <Icon name="edit" size={14} /> editar
        </button>
        <button role="tab" aria-selected={tab === 'ver'} className={tab === 'ver' ? 'is-on' : ''} onClick={() => setTab('ver')}>
          <Icon name="eye" size={14} /> ver como o cliente
        </button>
      </div>

      <div className={`pe-grid is-${tab}`}>
        <div className="pe-edit">
          {!on ? (
            <div className="card pe-box">
              <p className="muted">Coloque o painel no ar para escolher o que {c.name.split(' ')[0]} vê. A prévia já mostra como vai ficar.</p>
            </div>
          ) : (
            <>
              {lista.map((p) => (
                <Caixa key={p.id} id={p.id} icon={p.deliveredDate ? 'check' : 'clock'} title={p.deliveredDate ? `${p.title} · entregue ${fmtDate(p.deliveredDate)}` : p.title} open={!p.deliveredDate}>
                  <div className={`pe-row${p.deliveredDate ? ' is-3' : ''}`}>
                    <label className="field">
                      <span className="field-label">entrega prevista</span>
                      <DateInput value={p.dueDate ?? ''} onChange={(e) => saveProject(p, { dueDate: e.target.value })} />
                    </label>
                    {p.deliveredDate && (
                      <label className="field">
                        <span className="field-label">entregue em</span>
                        <DateInput value={p.deliveredDate} onChange={(e) => e.target.value && saveProject(p, { deliveredDate: e.target.value })} />
                      </label>
                    )}
                    <label className="field">
                      <span className="field-label">pasta do projeto</span>
                      <input value={p.filesLink ?? ''} onChange={(e) => saveProject(p, { filesLink: e.target.value })} placeholder="cole o link" />
                    </label>
                  </div>
                  <span className="field-label">etapas</span>
                  {(p.phases ?? []).length ? (
                    <ol className="pe-phases">
                      {(p.phases ?? []).map((x, i) => (
                        <li key={x.id} className={x.done ? 'is-done' : ''}>
                          <label className="pe-phase-check" title={x.done ? 'concluída' : 'marcar como concluída'}>
                            <input type="checkbox" checked={!!x.done} onChange={(e) => setPhase(p, i, { done: e.target.checked })} />
                          </label>
                          <input className="pe-phase-name" value={x.name} onChange={(e) => setPhase(p, i, { name: e.target.value })} aria-label="Nome da etapa" />
                          <DateInput value={x.due ?? ''} onChange={(e) => setPhase(p, i, { due: e.target.value || undefined })} aria-label="Prazo da etapa" />
                          <button type="button" className="icon-btn pe-phase-del" title="excluir esta etapa" aria-label="Excluir etapa" onClick={async () => (await askDelete(`a etapa "${x.name || 'sem nome'}"`)) && saveProject(p, { phases: (p.phases ?? []).filter((_, j) => j !== i) })}>
                            <Icon name="trash" size={15} />
                          </button>
                          <input className="pe-phase-note" value={x.note ?? ''} onChange={(e) => setPhase(p, i, { note: e.target.value })} placeholder="recado para o cliente" aria-label="Recado da etapa" />
                        </li>
                      ))}
                    </ol>
                  ) : (
                    <p className="muted small">Sem cronograma ainda: o cliente vê as tarefas da demanda.</p>
                  )}
                  <button className="link small" onClick={() => saveProject(p, { phases: [...(p.phases ?? []), { id: crypto.randomUUID(), name: 'nova etapa' }] })}>
                    + etapa
                  </button>
                </Caixa>
              ))}
              <Caixa id="aparencia" icon="star" title="aparência e textos do topo">
                <PanelLookControls client={c} draft={draft} onDraft={setDraft} />
              </Caixa>
              <Caixa id="conteudo" icon="settings" title="conteúdo, acesso e arquivos">
                <PanelControls client={c} open />
              </Caixa>
            </>
          )}
        </div>
        <div className="pe-preview">
          <div className="pe-preview-bar">
            <span className="muted small">prévia ao vivo</span>
            <div className="segmented">
              <button className={width === 'pc' ? 'active' : ''} onClick={() => setWidth('pc')} type="button">
                <Icon name="monitor" size={13} /> computador
              </button>
              <button className={width === 'cel' ? 'active' : ''} onClick={() => setWidth('cel')} type="button">
                <Icon name="smartphone" size={13} /> celular
              </button>
            </div>
          </div>
          {on && c.panel && CLOUD ? (
            <LiveFrame src={lookLink(userId, c.panel.token, false)} width={width} dona={userId} payload={panelPayload(data, c, withDraft(c.panel, draft), has, userId)} />
          ) : (
            <div className={`pe-frame is-${width}`}>
              <ClientPanelPublic id={c.panel?.token ?? 'previa'} data={panelPayload(data, c, withDraft(c.panel ?? { token: 'previa', enabled: false, showPayments: true, showVisits: true, showBriefings: true }, draft), has, userId)} preview />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/** Prévia com o topo e a cor ainda não salvos. */
function withDraft(p: NonNullable<Client["panel"]>, d?: LookDraft): NonNullable<Client["panel"]> {
  if (!d) return p
  return { ...p, ...('top' in d ? { top: d.top ?? undefined } : {}), ...('color' in d ? { color: d.color ?? undefined } : {}) }
}

/** A página real do cliente (a mesma do link), dentro de uma moldura de celular ou de computador.
   Cada ajuste chega nela na hora (sem recarregar nem perder a rolagem); a publicação para o cliente segue sozinha. */
function LiveFrame({ src, width, payload, dona }: { src: string; width: 'pc' | 'cel'; payload: PanelPayload; dona: string }) {
  const box = useRef<HTMLDivElement>(null)
  const quadro = useRef<HTMLIFrameElement>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const atual = useRef(payload)
  atual.current = payload
  const mandar = useRef(() => undefined as void)
  mandar.current = () => quadro.current?.contentWindow?.postMessage({ tipo: 'painel-previa', painel: atual.current, dona }, window.location.origin)
  useEffect(() => {
    const f = (e: MessageEvent) => e.origin === window.location.origin && e.source === quadro.current?.contentWindow && (e.data as { tipo?: string } | null)?.tipo === 'painel-pronto' && mandar.current()
    window.addEventListener('message', f)
    return () => window.removeEventListener('message', f)
  }, [])
  const stamp = JSON.stringify({ ...payload, updatedAt: '' })
  useEffect(() => {
    const t = window.setTimeout(() => mandar.current(), 150)
    return () => window.clearTimeout(t)
  }, [stamp])
  const vw = width === 'pc' ? 1366 : 390
  const vh = width === 'pc' ? 1080 : 800
  const scale = w ? Math.min(1, w / vw) : 1
  return (
    <div ref={box} className={`pe-live is-${width}`}>
      <div className="pe-live-screen" style={{ width: vw * scale, height: vh * scale }}>
        <iframe ref={quadro} src={src} title="como o cliente vê" style={{ width: vw, height: vh, transform: `scale(${scale})` }} />
      </div>
    </div>
  )
}
