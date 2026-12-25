// Visitas ao painel (só a dona vê): selo "online agora / visto há…" e o histórico simples.
import { dayOf } from '../utils'
import { useState } from 'react'
import type { Client } from '../types'
import { Icon } from './Icon'
import { durTexto, useOnline, vistoTexto } from '../visitas'

export function VistoChip({ c, online }: { c: Client; online?: string }) {
  const v = vistoTexto(online, c.panel?.lastViewedAt)
  return (
    <span className={`visto-chip ${v.on ? 'is-on' : ''}`} title={c.panel?.viewedAt ? `abriu pela primeira vez em ${dayOf(c.panel.viewedAt).split('-').reverse().join('/')}` : undefined}>
      <i aria-hidden /> {v.text}
    </span>
  )
}

/** Selo ao vivo de um cliente (abre a própria conexão). */
export function VistoAoVivo({ c }: { c: Client }) {
  const on = useOnline(c.panel?.publishedAt ? [c.panel.token] : [])
  return <VistoChip c={c} online={c.panel ? on[c.panel.token] : undefined} />
}

const quando = (iso: string) => {
  const d = new Date(iso)
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} · ${String(d.getHours()).padStart(2, '0')}h${String(d.getMinutes()).padStart(2, '0')}`
}

export function VisitasLista({ c }: { c: Client }) {
  const all = [...(c.panel?.visitas ?? [])].reverse()
  const [mais, setMais] = useState(false)
  if (!all.length) return null
  const shown = mais ? all : all.slice(0, 4)
  return (
    <div className="visitas">
      <ul>
        {shown.map((v) => (
          <li key={v.id}>
            <span>{quando(v.at)}</span>
            <span>
              <Icon name="clock" size={12} /> {durTexto(v.dur)}
            </span>
            <span>
              <Icon name="image" size={12} /> {v.imgs === 1 ? '1 imagem' : `${v.imgs} imagens`}
            </span>
          </li>
        ))}
      </ul>
      {all.length > 4 && (
        <button type="button" className="link-btn small" onClick={() => setMais((x) => !x)}>
          {mais ? 'ver menos' : `ver as ${all.length} visitas`}
        </button>
      )}
    </div>
  )
}

/** Início: quem está com o painel aberto agora e quando cada um viu por último (só os em andamento). */
export function VisitasInicio({ clients, ativos }: { clients: Client[]; ativos: Set<string> }) {
  const list = clients.filter((c) => !c.archived && c.panel?.enabled && c.panel.publishedAt && ativos.has(c.id))
  const on = useOnline(list.map((c) => c.panel!.token))
  if (!list.length) return null
  const ord = [...list].sort((a, b) => Number(!!on[b.panel!.token]) - Number(!!on[a.panel!.token]) || (b.panel!.lastViewedAt ?? '').localeCompare(a.panel!.lastViewedAt ?? '')).slice(0, 5)
  return (
    <section className="card visitas-inicio" aria-label="Visitas aos painéis">
      <b className="visitas-inicio-t">
        <Icon name="eye" size={15} /> painéis
      </b>
      <ul>
        {ord.map((c) => (
          <li key={c.id}>
            <a href={`#/clientes/${c.id}`}>
              <span className="grow">{nomeCurto(c.name)}</span>
              <VistoChip c={c} online={on[c.panel!.token]} />
            </a>
          </li>
        ))}
      </ul>
    </section>
  )
}

const nomeCurto = (n: string) => {
  const p = n.trim().split(/\s+/)
  return p.length > 1 ? `${p[0]} ${p[p.length - 1][0].toUpperCase()}.` : p[0]
}
