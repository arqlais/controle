import { useEffect, useState } from 'react'
import { useStore } from '../store'
import { CLOUD, publishPublicFile } from '../cloud'
import { isUuid } from '../linkPack'
import { Icon } from './Icon'
import { Section } from './ui'
import { toast } from './dialog'
import type { Client, Project } from '../types'
import { fmtDate, today, whatsappLink } from '../utils'
import { RATING_FILE, RATING_FILE_V2, clientGroup, needsRating, ratingLink, ratingMessage, ratingTarget, serviceLabel, studioLabel } from '../rating'
import type { Settings } from '../types'
import { href } from '../router'

/* Avaliação do cliente, dentro da demanda entregue: manda o link com a mensagem pronta,
   recebe as estrelas e escolhe se aparece no portfólio. */

const Stars = ({ n }: { n: number }) => (
  <span className="rate-stars" aria-label={`${n} de 5 estrelas`}>
    {[1, 2, 3, 4, 5].map((i) => (
      <Icon key={i} name="star" size={15} className={i <= n ? 'on' : ''} />
    ))}
  </span>
)

/** O link de avaliação leva só a conta: o nome do estúdio fica num arquivo público (avaliacao.json). */
export function usePublishStudioName(userId: string, st: Settings, projects: Project[] = []) {
  const nome = studioLabel(st)
  // serviço de cada demanda entregue: a página de avaliação já mostra preenchido (o cliente pode editar)
  const sv: Record<string, string> = {}
  projects
    .filter((p) => p.status === 'entregue' || p.deliveredDate || p.avaliacao?.pedidaEm || p.avaliacao?.at)
    .slice(-200)
    .forEach((p) => {
      // já avaliada: fica o serviço que o cliente confirmou (não muda mais); senão, acompanha a demanda
      sv[p.id] = serviceLabel(p, st, projects)
    })
  // contatos públicos do rodapé da página de avaliação
  const info = JSON.stringify({ e: nome, whats: (st.phone || '').replace(/\D/g, ''), insta: (st.instagram || '').replace(/^@/, '').trim(), site: (st.website || '').trim(), email: (st.email || '').trim(), sv })
  useEffect(() => {
    if (!CLOUD || !isUuid(userId) || !nome) return
    // grava nos dois: o novo vale para a página atual; o antigo, para quem ainda tem a página velha guardada
    publishPublicFile(userId, RATING_FILE_V2, JSON.parse(info)).catch(() => undefined)
    publishPublicFile(userId, RATING_FILE, JSON.parse(info)).catch(() => undefined)
  }, [userId, nome, info])
}

export function useRatingMessage(p: Project, client?: Client) {
  const { data, userId } = useStore()
  const link = ratingLink(userId, p, client?.name ?? '', data.settings, data.projects)
  const msg = ratingMessage(client?.name ?? '', serviceLabel(p, data.settings, data.projects), link)
  return { link, msg }
}

function ServiceField({ p, save }: { p: Project; save: (patch: Partial<Project>) => void }) {
  const { data } = useStore()
  const atual = serviceLabel(p, data.settings, data.projects)
  const [v, setV] = useState(atual)
  const [editando, setEditando] = useState(false)
  useEffect(() => {
    if (!editando) setV(atual)
  }, [atual, editando])
  // salva enquanto digita: a mensagem e o link já saem com o serviço novo
  const mudar = (t: string) => {
    setV(t)
    const x = t.trim().slice(0, 80)
    if (x && x !== atual) save({ avaliacao: { ...(p.avaliacao ?? {}), service: x } })
  }
  const salvar = () => {
    setEditando(false)
    if (!v.trim()) setV(atual)
  }
  return (
    <label className="rate-serv">
      <span className="field-label">serviço que aparece na avaliação</span>
      <input value={v} maxLength={80} onFocus={() => setEditando(true)} onChange={(e) => mudar(e.target.value)} onBlur={salvar} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} placeholder="ex.: diagramas e portfólio personalizado" />
    </label>
  )
}

export function RatingSection({ p: aqui, client, save: saveAqui }: { p: Project; client?: Client; save: (patch: Partial<Project>) => void }) {
  const { data, upsert } = useStore()
  // o cliente avalia uma vez só: a avaliação fica numa demanda dele e junta os serviços de todas
  const p = ratingTarget(aqui, data.projects)
  const outras = clientGroup(p, data.projects).length - 1
  const save = (patch: Partial<Project>) => (p.id === aqui.id ? saveAqui(patch) : upsert('projects', { ...p, ...patch }))
  const { msg } = useRatingMessage(p, client)
  if (aqui.status !== 'entregue' && !p.avaliacao?.at) return null
  const r = p.avaliacao ?? {}
  const marcarPedida = () => save({ avaliacao: { ...r, pedidaEm: today() } })
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(msg)
      toast('Mensagem copiada')
      if (!r.pedidaEm) marcarPedida()
    } catch {
      toast('Não deu para copiar')
    }
  }
  return (
    <Section title="Avaliação do cliente" action={<a className="btn small ghost" href={href('avaliacoes')}>central</a>} hint="Mande o link quando entregar. A avaliação chega aqui sozinha e você escolhe se aparece no portfólio.">
      {outras > 0 && (
        <p className="muted small rate-grupo">
          uma avaliação só para {client?.name?.split(' ')[0] || 'este cliente'}: junta os serviços das {outras + 1} demandas dele{p.id !== aqui.id ? <> · fica em <a href={href('projetos', p.id)}>{p.title || 'outra demanda'}</a></> : ''}
        </p>
      )}
      {r.at ? (
        <div className="rate-got">
          <Stars n={r.stars ?? 5} />
          {r.text && <p className="rate-text">“{r.text}”</p>}
          <p className="muted small">
            {r.name}
            {r.role ? ` · ${r.role}` : ''} · {fmtDate(r.at.slice(0, 10))}
          </p>
          {r.sugestao && (
            <div className="av-sug">
              <Icon name="lock" size={13} />
              <div>
                <span>sugestão de melhoria · só você vê</span>
                <p>{r.sugestao}</p>
              </div>
            </div>
          )}
          <ServiceField p={p} save={save} />
          {r.pode ? (
            <label className="rate-toggle">
              <input type="checkbox" checked={!!r.site} onChange={(e) => save({ avaliacao: { ...r, site: e.target.checked, service: serviceLabel(p, data.settings, data.projects) } })} />
              <span>mostrar no portfólio</span>
            </label>
          ) : (
            <p className="muted small">o cliente preferiu não mostrar publicamente</p>
          )}
        </div>
      ) : (
        <div className="rate-ask">
          <ServiceField p={p} save={save} />
          <pre className="rate-msg">{msg}</pre>
          <div className="row gap wrap">
            {/* um clique: abre o WhatsApp com a mensagem e o link prontos (sem número cadastrado, você escolhe o contato) */}
            <a className="btn primary" href={client?.phone ? whatsappLink(client.phone, msg) : `https://api.whatsapp.com/send?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer" onClick={() => !r.pedidaEm && marcarPedida()}>
              <Icon name="whatsapp" size={16} /> Enviar pelo WhatsApp
            </a>
            <button type="button" className="btn" onClick={copiar}>
              <Icon name="copy" size={16} /> Copiar mensagem
            </button>
            {!r.pedidaEm && (
              <button type="button" className="btn ghost" onClick={() => save({ avaliacao: { ...r, dispensada: true } })}>
                Não pedir
              </button>
            )}
          </div>
          {r.pedidaEm && <p className="muted small">link enviado em {fmtDate(r.pedidaEm)} · aguardando a resposta</p>}
        </div>
      )}
    </Section>
  )
}

/** Lembrete no início: demandas entregues que ainda não pediram avaliação. */
export function RatingReminders() {
  const { data } = useStore()
  const list = data.projects.filter((p) => needsRating(p, data.projects)).slice(0, 4)
  if (!list.length) return null
  return (
    <Section title={`pedir avaliação · ${list.length}`} hint="Demandas entregues: mande o link para o cliente avaliar seu trabalho.">
      <ul className="rate-remind">
        {list.map((p) => {
          const c = data.clients.find((x) => x.id === p.clientId)
          return (
            <li key={p.id}>
              <Icon name="heart" size={16} />
              <a href={href('projetos', p.id)}>
                <b>{c?.name || 'Cliente'}</b>
                <span className="muted"> · {serviceLabel(p, data.settings, data.projects)}</span>
              </a>
            </li>
          )
        })}
      </ul>
    </Section>
  )
}
