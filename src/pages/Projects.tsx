import { useEffect, useMemo, useRef, useState } from 'react'
import { useKeep } from '../keep'
import { useStore } from '../store'
import { corRdl } from '../palette'
import { rdlMode } from '../rdl'
import { go, href } from '../router'
import { askDelete } from '../components/dialog'
import { waitingDays } from './Quotes'
import { PayNext, QuoteStatusSelect, useQuoteStatusChange, StatusSelect, requestStatus, TaskQuick } from '../components/quick'
import { Icon } from '../components/Icon'
import { ProjectForm } from '../components/forms'
import { Badge, Empty, Segmented, usePaged } from '../components/ui'
import type { Priority, Project, ProjectStatus } from '../types'
import {
  boardColumns,
  PRIORITY,
  statusInfo,
  COLUMN_COLORS,
  uid,
  daysUntil,
  deadlineInfo,
  quoteNumber,
  fmtDate,
  isLate,
  isOpen,
  money,
  projectOpen,
  projectTotal,
  relativeDays,
  sum,
  urgency,
  urgencyScore,
 matches, quoteTotal, fmtDateLong } from '../utils'

type View = 'quadro' | 'lista'
type Scope = 'ativos' | 'todos' | 'atrasados' | 'arquivo'

/** Legenda de cada coluna (todas têm uma, assim os cartões ficam alinhados). */
const COLUMN_HINT: Record<string, string> = {
  briefing: 'cliente fechou · demanda',
  producao: 'demanda · produzindo',
  revisao: 'demanda · cliente pediu mudanças',
  aguardando: 'demanda · esperando o cliente aprovar',
  entregue: 'demanda · concluída',
  pausado: 'demanda · parada por enquanto',
  cancelado: 'demanda · não segue',
}
// RDL: legenda de cada etapa da vistoria / ART
if (rdlMode())
  Object.assign(COLUMN_HINT, {
    briefing: 'reservou · falta o Pix do sinal',
    producao: 'vaga garantida · esperando a MRV',
    revisao: 'data e horário marcados',
    aguardando: 'vistoria feita ou ART a emitir',
    entregue: 'laudo / ART entregues',
  })

export default function Projects() {
  const { data, upsert, setSettings, replaceAll } = useStore()
  const custom = data.settings.customColumns
  const panHandlers = useDragScroll()
  const board = useBoardFit()
  const [newCol, setNewCol] = useState('')
  const removeColumn = async (col: string) => {
    const count = data.projects.filter((p) => p.status === col).length
    if (!(await askDelete(`a coluna "${statusInfo(col).label}"${count ? ` (as ${count} ${Math.abs(Number(count)) === 1 ? 'demanda' : 'demandas'} dela voltam para "em alinhamento")` : ''}`))) return
    replaceAll({
      ...data,
      projects: data.projects.map((p) => (p.status === col ? { ...p, status: 'briefing' } : p)),
      settings: { ...data.settings, customColumns: custom.filter((c) => c.id !== col) },
    })
  }
  const [view, setView] = useState<View>(() => {
    try {
      return (localStorage.getItem('proj-view') as View) || 'quadro'
    } catch {
      return 'quadro'
    }
  })
  const [q, setQ] = useKeep('dem-busca', '')
  const [clientId, setClientId] = useKeep('dem-cliente', '')
  const [prio, setPrio] = useKeep<Priority | ''>('dem-prio', '')
  const [scope, setScope] = useKeep<Scope>('dem-escopo', 'ativos')
  const [form, setForm] = useState(false)
  // arrastar cartões entre colunas: mouse (arrasta direto) e celular (segura um instante e arrasta)
  const quoteStatus = useQuoteStatusChange()
  const drag = useCardDrag((id, col) => {
    // orçamento (rascunho/enviado): entre as duas colunas muda o status; numa coluna de demanda, aprova
    const qt = data.quotes.find((x) => x.id === id)
    if (qt) return quoteStatus.change(qt, col === 'rascunho' || col === 'enviado' ? col : 'aprovado')
    const p = data.projects.find((x) => x.id === id)
    if (p && p.status !== col && col !== 'rascunho' && col !== 'enviado') move(p, col)
  })

  const changeView = (v: View) => {
    setView(v)
    try {
      localStorage.setItem('proj-view', v)
    } catch {
      /* sem armazenamento: só não lembra a escolha */
    }
  }

  const clientName = (id: string) => data.clients.find((c) => c.id === id)?.name ?? '—'

  const filtered = useMemo(() => {
    const term = q.toLowerCase()
    return data.projects
      .filter((p) => !clientId || p.clientId === clientId)
      .filter((p) => !prio || urgency(p).level === prio)
      .filter((p) => matches(term, p.title, clientName(p.clientId), ...data.quotes.filter((x) => x.projectId === p.id).map((x) => `#${x.number}`)))
  }, [data, q, clientId, prio])

  // orçamentos antes de virar demanda: rascunhos e enviados (esperando a resposta do cliente)
  const quotesIn = useMemo(() => {
    const term = q.toLowerCase()
    const of = (status: 'rascunho' | 'enviado') =>
      data.quotes
        .filter((x) => x.status === status && !x.projectId)
        .filter((x) => !clientId || x.clientId === clientId)
        .filter((x) => matches(term, x.title, clientName(x.clientId), `#${x.number}`))
        .sort((a, b) => ((status === 'enviado' ? b.sentAt : b.createdAt) ?? '').localeCompare((status === 'enviado' ? a.sentAt : a.createdAt) ?? ''))
    return { rascunho: of('rascunho'), enviado: of('enviado') }
  }, [data, q, clientId])

  const move = (p: Project, status: ProjectStatus) => requestStatus(p, status, (next) => upsert('projects', next))
  // resumo dos orçamentos: o que ainda está em negociação e o que virou demanda neste mês
  const month = new Date().toISOString().slice(0, 7)
  const approvedMonth = data.quotes.filter((x) => x.status === 'aprovado' && (x.closedAt ?? x.createdAt).startsWith(month))
  const sentOpen = data.quotes.filter((x) => x.status === 'enviado' && !x.projectId)

  return (
    <div className={`page ${view === 'quadro' ? 'page-board' : ''}`}>
      <div className="page-head">
        <div>
          <p className="eyebrow">
            {data.projects.filter(isOpen).length} ativas · <span className="money">{money(sum(data.projects.filter(isOpen), projectTotal))}</span> em produção
          </p>
          <h1>
            minhas <em>demandas</em>
          </h1>
        </div>
        <button className="btn primary" onClick={() => setForm(true)}>
          <Icon name="plus" size={16} /> Nova demanda
        </button>
      </div>

      <div className="toolbar">
        <Segmented<View>
          value={view}
          onChange={changeView}
          options={[
            { value: 'quadro', label: <><Icon name="grid" size={14} /> Quadro</> },
            { value: 'lista', label: <><Icon name="list" size={14} /> Lista</> },
          ]}
        />
        <div className="search inline">
          <Icon name="search" size={16} />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filtrar…" />
        </div>
        <select value={clientId} onChange={(e) => setClientId(e.target.value)}>
          <option value="">Todos os clientes</option>
          {[...data.clients].sort((a, b) => a.name.localeCompare(b.name)).map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select value={prio} onChange={(e) => setPrio(e.target.value as Priority | '')}>
          <option value="">Qualquer urgência</option>
          {(Object.keys(PRIORITY) as Priority[]).map((k) => (
            <option key={k} value={k}>
              {PRIORITY[k].label}
            </option>
          ))}
        </select>
        {view === 'lista' && (
          <select value={scope} onChange={(e) => setScope(e.target.value as Scope)}>
            <option value="ativos">Em andamento</option>
            <option value="atrasados">Atrasados</option>
            <option value="arquivo">Entregues / cancelados</option>
            <option value="todos">Todos</option>
          </select>
        )}
        {view === 'quadro' && (board.edges.left || board.edges.right) && (
          <div className="board-nav">
            <button className="icon-btn" disabled={!board.edges.left} onClick={() => board.step(-1)} aria-label="Colunas anteriores">
              <Icon name="chevronL" size={16} />
            </button>
            <button className="icon-btn" disabled={!board.edges.right} onClick={() => board.step(1)} aria-label="Mais colunas">
              <Icon name="chevronR" size={16} />
            </button>
          </div>
        )}
      </div>

      {/* no quadro, rascunhos e enviados já são as duas primeiras colunas: a faixa só aparece na lista */}
      {view !== 'quadro' && (
      <div className="quote-strip">
        <a href={href('orcamentos')} className="qs-item">
          <b>{data.quotes.filter((x) => x.status === 'rascunho').length}</b>
          <span>rascunhos</span>
        </a>
        <a href={href('orcamentos')} className="qs-item">
          <b>{sentOpen.length}</b>
          <span>enviados<i> · {money(sum(sentOpen, (x) => quoteTotal(x, data.settings.urgencyFee)))} em negociação</i></span>
        </a>
        <Icon name="arrowRight" size={16} className="qs-arrow" />
        <a href={href('orcamentos')} className="qs-item is-good">
          <b>{approvedMonth.length}</b>
          <span>fechados<i> neste mês · viraram demanda</i></span>
        </a>
      </div>
      )}

      {data.projects.length === 0 ? (
        <Empty icon="folder" title="Nenhuma demanda ainda" text="Cadastre seu primeiro projeto para acompanhar prazos e pagamentos." action={<button className="btn primary" onClick={() => setForm(true)}>Nova demanda</button>} />
      ) : view === 'quadro' ? (
        <div className="board" ref={board.ref} {...panHandlers}>
          {!prio &&
            (
              [
                ['rascunho', 'rascunhos', corRdl('#b8aca6'), 'Nenhum rascunho de orçamento.'],
                ['enviado', 'enviados', corRdl('#b08a7e'), 'Nenhum orçamento esperando resposta.'],
              ] as const
            ).map(([st, label, color, empty]) => {
              const list = quotesIn[st]
              return (
                <div key={st} data-col={st} className={`column column-drafts ${drag.over === st ? 'drop' : ''}`}>
                  <header>
                    <span className="dot" style={{ background: color }} />
                    <h4>{label}</h4>
                    <span className="count">{list.length}</span>
                  </header>
                  <p className="column-kind">orçamento · {st === 'rascunho' ? 'ainda não enviado' : 'esperando o cliente'}</p>
                  <div className="column-body">
                    {list.slice(0, 8).map((x) => (
                      <div key={x.id} className="kcard kcard-draft is-draggable" role="link" tabIndex={0} onPointerDown={(e) => drag.start(e, x.id)} onContextMenu={(e) => matchMedia('(pointer: coarse)').matches && e.preventDefault()} onClick={() => !drag.wasDragged() && go('orcamentos', x.id)} onKeyDown={(e) => e.key === 'Enter' && go('orcamentos', x.id)}>
                        <div className="kcard-top">
                          <span className="kcard-client">{x.clientId ? clientName(x.clientId) : 'sem cliente'}</span>
                          {x.number ? <span className="kcard-num">{quoteNumber(x)}</span> : null}
                        </div>
                        <div className="kcard-title">{x.title || 'orçamento sem título'}</div>
                        <div className="kcard-foot">
                          <span className="small">{money(quoteTotal(x, data.settings.urgencyFee))}</span>
                          <span className="muted small">
                            {st === 'enviado' && x.sentAt ? (waitingDays(x) > 0 ? `aguardando há ${waitingDays(x)} ${Math.abs(Number(waitingDays(x))) === 1 ? 'dia' : 'dias'}` : 'enviado hoje') : fmtDateLong(x.createdAt)}
                          </span>
                        </div>
                        <div className="kcard-status" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
                          <QuoteStatusSelect q={x} />
                        </div>
                      </div>
                    ))}
                    {!list.length && <p className="muted small center">{empty}</p>}
                    {list.length > 8 && (
                      <a className="muted small center" href={href('orcamentos')}>
                        +{list.length - 8} {label} · ver todos em orçamentos
                      </a>
                    )}
                  </div>
                </div>
              )
            })}
          {boardColumns().map((col, ci) => {
            let items = filtered.filter((p) => p.status === col)
            if (col === 'entregue') items = items.sort((a, b) => (b.deliveredDate ?? '').localeCompare(a.deliveredDate ?? '')).slice(0, 8)
            else items = items.sort((a, b) => urgencyScore(b) - urgencyScore(a))
            return (
              <div key={col} data-col={col} className={`column ${drag.over === col ? 'drop' : ''}`}>
                <header>
                  <span className="dot" style={{ background: statusInfo(col).color }} />
                  {custom.some((c) => c.id === col) ? (
                    <input
                      className="column-title-input"
                      value={statusInfo(col).label}
                      onChange={(e) => setSettings({ customColumns: custom.map((c) => (c.id === col ? { ...c, label: e.target.value } : c)) })}
                      aria-label="Nome da coluna"
                    />
                  ) : (
                    <h4>{statusInfo(col).label}</h4>
                  )}
                  <span className="count">{items.length}</span>
                  {custom.some((c) => c.id === col) && (
                    <button className="icon-btn subtle" title="Excluir coluna" onClick={() => removeColumn(col)}>
                      <Icon name="trash" size={14} />
                    </button>
                  )}
                </header>
                {!prio && <p className={`column-kind ${ci === 0 ? 'is-closed' : ''}`}>{COLUMN_HINT[col] ?? 'demanda'}</p>}
                <div className="column-body">
                  {items.map((p) => (
                    <ProjectCard key={p.id} p={p} client={clientName(p.clientId)} onPointerDown={(e) => drag.start(e, p.id)} wasDragged={drag.wasDragged} />
                  ))}
                  {col === 'entregue' && <p className="muted small center">Últimas entregas · veja todas na lista</p>}
                </div>
              </div>
            )
          })}
          <div className="column add-column">
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const label = newCol.trim()
                if (!label) return
                setSettings({ customColumns: [...custom, { id: `col-${uid()}`, label, color: COLUMN_COLORS[custom.length % COLUMN_COLORS.length] }] })
                setNewCol('')
              }}
            >
              <input value={newCol} onChange={(e) => setNewCol(e.target.value)} placeholder="nova coluna…" aria-label="Nome da nova coluna" />
              <button className="btn small" disabled={!newCol.trim()}>
                <Icon name="plus" size={14} /> adicionar
              </button>
            </form>
            <p className="muted small">Ex.: “aguardando arquivos”, “pós-produção”. Aparece antes de “entregue”.</p>
          </div>
        </div>
      ) : (
        <ProjectTable
          projects={filtered.filter((p) =>
            scope === 'ativos' ? isOpen(p) : scope === 'atrasados' ? isLate(p) : scope === 'arquivo' ? !isOpen(p) : true,
          )}
          clientName={clientName}
        />
      )}

      {form && <ProjectForm onClose={() => setForm(false)} onSaved={(p) => go('projetos', p.id)} />}
      {quoteStatus.modal}
    </div>
  )
}

function ProjectCard({ p, client, onPointerDown, wasDragged }: { p: Project; client: string; onPointerDown: (e: React.PointerEvent<HTMLElement>) => void; wasDragged: () => boolean }) {
  const { data } = useStore()
  const quote = data.quotes.find((q) => q.projectId === p.id)
  const dl = deadlineInfo(p)
  return (
    <div className="kcard is-draggable" onPointerDown={onPointerDown} onContextMenu={(e) => matchMedia('(pointer: coarse)').matches && e.preventDefault()} onClick={() => !wasDragged() && go('projetos', p.id)}>
      <div className="kcard-top">
        <span className="kcard-client">{client || 'sem cliente'}</span>
        {quote && <span className="kcard-num">{quoteNumber(quote)}</span>}
      </div>
      <div className="kcard-title">{p.title}</div>
      <div className="kcard-deadline">
        {p.priority === 'urgente' && isOpen(p) && <span className="dl-chip tone-bad solid">urgente</span>}
        <span className={`dl-chip tone-${dl.tone}`} title={p.dueDate ? `prazo: ${fmtDate(p.dueDate)}` : undefined}>
          {dl.text}
        </span>
      </div>
      <TaskQuick p={p} compact />
      <div className="kcard-foot">
        <span className="small">{money(projectTotal(p))}</span>
        <PayNext p={p} compact />
      </div>
      <div className="kcard-status" onClick={(e) => e.stopPropagation()}>
        <StatusSelect p={p} />
      </div>
    </div>
  )
}

type SortKey = 'prazo' | 'valor' | 'urgencia' | 'cliente' | 'nome' | 'data'
const SORT_LABEL: Record<SortKey, string> = { urgencia: 'urgência', prazo: 'prazo (mais perto)', data: 'início (mais recente)', nome: 'nome (A–Z)', cliente: 'cliente (A–Z)', valor: 'valor (maior)' }

function ProjectTable({ projects, clientName }: { projects: Project[]; clientName: (id: string) => string }) {
  const [sort, setSort] = useKeep<SortKey>('dem-ordem', 'urgencia')
  const rows = [...projects].sort((a, b) => {
    if (sort === 'prazo') return (a.dueDate || '9').localeCompare(b.dueDate || '9')
    if (sort === 'valor') return projectTotal(b) - projectTotal(a)
    if (sort === 'cliente') return clientName(a.clientId).localeCompare(clientName(b.clientId), 'pt-BR', { sensitivity: 'base' })
    if (sort === 'nome') return a.title.localeCompare(b.title, 'pt-BR', { sensitivity: 'base' })
    if (sort === 'data') return (b.startDate || '').localeCompare(a.startDate || '')
    return urgencyScore(b) - urgencyScore(a)
  })
  const th = (k: SortKey, label: string, cls = '') => (
    <th className={`sortable ${cls} ${sort === k ? 'sorted' : ''}`} onClick={() => setSort(k)}>
      {label}
    </th>
  )
  const { visible, more } = usePaged(rows, 30, 'demandas')
  if (!rows.length) return <Empty title="Nada por aqui" text="Nenhuma demanda com esses filtros." />
  return (
    <>
    <div className="table-head">
      <span className="muted small">
        {rows.length} {rows.length === 1 ? 'demanda' : 'demandas'} · {money(sum(rows, projectTotal))}
      </span>
      <select className="sort-select" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Ordenar por">
        {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => (
          <option key={k} value={k}>
            ordenar: {SORT_LABEL[k]}
          </option>
        ))}
      </select>
    </div>
    <div className="table-wrap card">
      <table className="table cards-mobile proj-table">
        <thead>
          <tr>
            <th>Projeto</th>
            {th('cliente', 'Cliente', 'hide-mobile')}
            <th>Status</th>
            {th('urgencia', 'Urgência')}
            {th('prazo', 'Prazo')}
            {th('valor', 'Valor', 'num')}
            <th className="num">Em aberto</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((p) => {
            const u = urgency(p)
            return (
              <tr key={p.id} className="clickable" onClick={() => go('projetos', p.id)}>
                <td>
                  <a href={href('projetos', p.id)} className="list-title">
                    {p.title}
                  </a>
                  <div className="list-sub mobile-only">{clientName(p.clientId)}</div>
                </td>
                <td className="hide-mobile">{clientName(p.clientId)}</td>
                <td className="pt-status" onClick={(e) => e.stopPropagation()}>
                  <StatusSelect p={p} />
                </td>
                <td className="pt-prio">
                  <Badge color={PRIORITY[u.level].color}>{PRIORITY[u.level].label}</Badge>
                </td>
                <td className={`nowrap ${isLate(p) ? 'text-bad' : ''}`} data-label="prazo">
                  {fmtDate(p.dueDate)}
                  {isOpen(p) && p.dueDate && <div className="small muted">{daysUntil(p.dueDate) === 0 ? 'hoje' : relativeDays(p.dueDate)}</div>}
                </td>
                <td className="num" data-label="valor">{money(projectTotal(p))}</td>
                <td className={`num ${projectOpen(p) > 0 ? 'text-warn' : 'muted'}`} data-label="em aberto">{money(projectOpen(p))}</td>
              </tr>
            )
          })}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={5} className="muted">
              {rows.length} {Math.abs(Number(rows.length)) === 1 ? 'projeto' : 'projetos'}
            </td>
            <td className="num">
              <b>{money(sum(rows, projectTotal))}</b>
            </td>
            <td className="num">
              <b>{money(sum(rows, projectOpen))}</b>
            </td>
          </tr>
        </tfoot>
      </table>
      {more && <div className="table-more">{more}</div>}
    </div>
    </>
  )
}

/** Arrastar o quadro para os lados com o mouse (no celular o dedo já desliza). */
/** Quadro na largura da página: mostra só colunas inteiras; as demais ficam ao lado para arrastar. */
function useBoardFit() {
  const ref = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ left: false, right: false })
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      const gap = 14
      const fit = Math.max(1, Math.floor((el.clientWidth + gap) / (230 + gap)))
      el.style.setProperty('--cols', String(fit))
      const left = el.scrollLeft > 4
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
      setEdges((e) => (e.left === left && e.right === right ? e : { left, right }))
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    // rodinha do mouse anda pelas colunas (sem precisar da seta); dentro de uma coluna comprida, rola a coluna primeiro
    const wheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
      const body = (e.target as HTMLElement).closest<HTMLElement>('.column-body')
      if (body && body.scrollHeight > body.clientHeight + 2) {
        const canDown = body.scrollTop + body.clientHeight < body.scrollHeight - 1
        const canUp = body.scrollTop > 0
        if ((e.deltaY > 0 && canDown) || (e.deltaY < 0 && canUp)) return
      }
      const max = el.scrollWidth - el.clientWidth
      if (max <= 2) return
      if ((e.deltaY > 0 && el.scrollLeft >= max - 1) || (e.deltaY < 0 && el.scrollLeft <= 0)) return
      e.preventDefault()
      el.scrollLeft += e.deltaY
    }
    el.addEventListener('wheel', wheel, { passive: false })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => {
      el.removeEventListener('scroll', update)
      el.removeEventListener('wheel', wheel)
      ro.disconnect()
    }
  })
  const step = (dir: 1 | -1) => {
    const el = ref.current
    const col = el?.querySelector<HTMLElement>('.column')
    if (el && col) el.scrollBy({ left: dir * (col.offsetWidth + 14), behavior: 'smooth' })
  }
  return { ref, edges, step }
}

/** Depois de arrastar, encaixa na coluna mais próxima (nunca fica coluna cortada). */
function snapToColumn(el: HTMLElement) {
  const col = el.querySelector<HTMLElement>('.column')
  if (!col) return
  const w = col.offsetWidth + 14
  el.scrollTo({ left: Math.round(el.scrollLeft / w) * w, behavior: 'smooth' })
}

function useDragScroll() {
  const state = useRef<{ x: number; left: number; el: HTMLElement } | null>(null)
  return {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return
      // cards, campos e botões mantêm o comportamento normal
      if ((e.target as HTMLElement).closest('.kcard, input, select, button, form, a')) return
      state.current = { x: e.clientX, left: e.currentTarget.scrollLeft, el: e.currentTarget }
      e.currentTarget.classList.add('is-panning')
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const s = state.current
      if (!s) return
      s.el.scrollLeft = s.left - (e.clientX - s.x)
    },
    onPointerUp: () => {
      const s = state.current
      if (!s) return
      s.el.classList.remove('is-panning')
      snapToColumn(s.el)
      state.current = null
    },
    onPointerLeave: () => {
      const s = state.current
      if (!s) return
      s.el.classList.remove('is-panning')
      snapToColumn(s.el)
      state.current = null
    },
  }
}

/** Arrastar um cartão para outra coluna, com mouse ou com o dedo.
 *  Mouse: começa a arrastar depois de mover alguns pixels. Toque: segura ~0,35 s (assim a rolagem continua normal). */
function useCardDrag(onDrop: (id: string, col: string) => void) {
  const [over, setOver] = useState<string | null>(null)
  const dragged = useRef(0)
  const start = (e: React.PointerEvent<HTMLElement>, id: string) => {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('input, select, button, a, textarea, .kcard-status, .task-quick')) return
    const card = e.currentTarget
    const board = card.closest<HTMLElement>('.board')
    const touch = e.pointerType !== 'mouse'
    const sx = e.clientX
    const sy = e.clientY
    let x = sx
    let y = sy
    let ghost: HTMLElement | null = null
    let col: string | null = null
    let timer = 0
    let scroll = 0
    const block = (ev: TouchEvent) => ev.preventDefault()
    const place = () => {
      if (!ghost) return
      ghost.style.transform = `translate(${x - sx}px, ${y - sy}px) rotate(1.5deg)`
      const target = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-col]')
      const next = target?.dataset.col ?? null
      if (next !== col) setOver((col = next))
    }
    // perto das bordas do quadro, ele rola sozinho para mostrar as outras colunas
    const edgeScroll = () => {
      if (!ghost || !board) return
      const r = board.getBoundingClientRect()
      const edge = Math.min(80, r.width * 0.15)
      // mais perto da borda, mais rápido (devagar o bastante para soltar na coluna certa)
      const depth = x > r.right - edge ? (x - (r.right - edge)) / edge : x < r.left + edge ? -((r.left + edge - x) / edge) : 0
      const dx = Math.round(depth * 9)
      if (dx) {
        board.scrollLeft += dx
        place()
      }
      scroll = requestAnimationFrame(edgeScroll)
    }
    const begin = () => {
      const r = card.getBoundingClientRect()
      ghost = card.cloneNode(true) as HTMLElement
      ghost.classList.add('kcard-ghost')
      Object.assign(ghost.style, { width: `${r.width}px`, left: `${r.left}px`, top: `${r.top}px` })
      document.body.appendChild(ghost)
      card.classList.add('is-dragging')
      document.body.classList.add('is-card-dragging')
      if (touch) navigator.vibrate?.(12)
      document.addEventListener('touchmove', block, { passive: false })
      place()
      scroll = requestAnimationFrame(edgeScroll)
    }
    const stop = () => {
      clearTimeout(timer)
      cancelAnimationFrame(scroll)
      ghost?.remove()
      ghost = null
      card.classList.remove('is-dragging')
      document.body.classList.remove('is-card-dragging')
      setOver(null)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', stop)
      document.removeEventListener('touchmove', block)
    }
    const onMove = (ev: PointerEvent) => {
      x = ev.clientX
      y = ev.clientY
      if (!ghost) {
        const dist = Math.hypot(x - sx, y - sy)
        if (touch) return void (dist > 10 && stop()) // mexeu antes de segurar: é rolagem
        if (dist < 6) return
        begin()
      }
      place()
    }
    const onUp = () => {
      if (ghost) {
        dragged.current = Date.now()
        if (col) onDrop(id, col)
      }
      stop()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', stop)
    if (touch) timer = window.setTimeout(begin, 350)
  }
  return { start, over, wasDragged: () => Date.now() - dragged.current < 300 }
}
