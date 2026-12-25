import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import { useAccess } from '../access'
import { go } from '../router'
import { fmtDate, matches, quoteNumber } from '../utils'
import { Icon } from './Icon'

type Achado = { kind: string; id: string; label: string; sub: string; page: string; to?: string; date: string }

/** Busca do topo: acha pelo nome do cliente tudo o que é dele, e também contratos, documentos, briefings e agenda. */
export function BuscaGeral() {
  const { data } = useStore()
  const { has: tem } = useAccess()
  const [q, setQ] = useState('')
  const [open, setOpen] = useState(false)
  const [at, setAt] = useState(0)
  const ref = useRef<HTMLInputElement>(null)
  const lista = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        ref.current?.focus()
        ref.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const term = q.trim()
  const results = useMemo<Achado[]>(() => {
    if (term.length < 2) return []
    const nome = new Map(data.clients.map((c) => [c.id, c.name]))
    const dono = (id?: string) => nome.get(id ?? '') ?? ''
    const has = (...s: (string | undefined)[]) => matches(term, ...s)
    const recentes = (l: Achado[], n: number) => l.sort((a, b) => b.date.localeCompare(a.date)).slice(0, n)
    return [
      ...data.clients.filter((c) => has(c.name, c.company, c.email, c.instagram, c.city, c.phone)).slice(0, 4).map((c) => ({ kind: 'Cliente', id: c.id, label: c.name, sub: c.company, page: 'clientes', to: c.id, date: '' })),
      ...recentes(data.projects.filter((p) => has(p.title, p.description, p.notes, dono(p.clientId))).map((p) => ({ kind: 'Demanda', id: p.id, label: p.title, sub: dono(p.clientId), page: 'projetos', to: p.id, date: p.startDate || p.createdAt || '' })), 5),
      ...recentes(data.quotes.filter((x) => has(x.title, String(x.number), `#${x.number}`, dono(x.clientId))).map((x) => ({ kind: 'Orçamento', id: x.id, label: `${quoteNumber(x)} ${x.title}`, sub: dono(x.clientId), page: 'orcamentos', to: x.id, date: x.createdAt || '' })), 5),
      ...recentes((data.contracts ?? []).filter((x) => has(x.title, dono(x.clientId), 'contrato')).map((x) => ({ kind: 'Contrato', id: x.id, label: x.title, sub: x.sign ? 'assinado' : dono(x.clientId), page: 'contratos', to: x.id, date: x.createdAt || '' })), 4),
      ...recentes((data.docs ?? []).filter((x) => has(x.title, dono(x.clientId))).map((x) => ({ kind: 'Documento', id: x.id, label: x.title, sub: dono(x.clientId), page: 'documentos', to: x.id, date: x.updatedAt || '' })), 4),
      // o briefing respondido mora na ficha do cliente
      ...(tem('briefing') ? recentes((data.briefings ?? []).filter((x) => nome.has(x.clientId) && has(x.title, dono(x.clientId), 'briefing')).map((x) => ({ kind: 'Briefing', id: x.id, label: x.title, sub: x.status === 'respondido' ? 'respondido' : 'aguardando', page: 'clientes', to: x.clientId, date: x.createdAt || '' })), 3) : []),
      ...recentes(data.events.filter((e) => has(e.title, e.notes)).map((e) => ({ kind: 'Agenda', id: e.id, label: e.title, sub: fmtDate(e.date), page: 'agenda', date: e.date })), 3),
    ].slice(0, 14)
  }, [term, data, tem])
  useEffect(() => setAt(0), [term])

  const abre = (r?: Achado) => {
    if (!r) return
    go(r.page, r.to)
    setQ('')
    setOpen(false)
    ref.current?.blur()
  }
  const anda = (n: number) => {
    const i = (at + n + results.length) % results.length
    setAt(i)
    lista.current?.children[i]?.scrollIntoView({ block: 'nearest' })
  }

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
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            setQ('')
            ref.current?.blur()
          } else if (results.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault()
            anda(e.key === 'ArrowDown' ? 1 : -1)
          } else if (e.key === 'Enter') abre(results[at])
        }}
        placeholder="Buscar cliente, projeto, contrato, documento…"
        aria-label="Buscar em tudo"
        type="search"
        name="busca-sistema"
        autoComplete="off"
        data-lpignore="true"
        data-1p-ignore
      />
      <kbd className="hide-mobile">Ctrl K</kbd>
      {open && term.length >= 2 && (
        <div className="dropdown search-results" ref={lista}>
          {results.length === 0 && <p className="muted small search-none">Nada encontrado para “{term}”. Tente o nome do cliente ou o nº do orçamento.</p>}
          {results.map((r, i) => (
            <button key={r.kind + r.id} type="button" tabIndex={-1} className={i === at ? 'is-at' : ''} onMouseDown={(e) => (e.preventDefault(), abre(r))}>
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
