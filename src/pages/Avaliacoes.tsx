import { useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import { Empty, Field, Modal, Section, Segmented } from '../components/ui'
import { ask, toast } from '../components/dialog'
import { useStore } from '../store'
import { href } from '../router'
import { fmtDate, today, uid, whatsappLink } from '../utils'
import { clientGroup, ratingTarget, generalRatingLink, generalRatingMessage, needsRating, publicName, ratingLink, ratingMessage, ratingReminder, serviceLabel } from '../rating'
import type { Project, ProjectRating, Review } from '../types'

/* Central de avaliações: o link geral (para quem já trabalhou com você), o que chegou, o que vai para o
   portfólio (só a avaliação geral e as estrelas) e as sugestões de melhoria (só você vê). */

/** O serviço que vai na avaliação: toca e escreve do seu jeito, ali mesmo (fica salvo na demanda). */
function ServiceEdit({ p }: { p: Project }) {
  const { data, upsert } = useStore()
  const st = data.settings
  const atual = serviceLabel(p, st, data.projects)
  const [edit, setEdit] = useState(false)
  const [v, setV] = useState(atual)
  const salvar = () => {
    setEdit(false)
    const t = ratingTarget(p, data.projects)
    const novo = v.trim().slice(0, 80)
    if (novo === atual) return
    upsert('projects', { ...t, avaliacao: { ...t.avaliacao, service: novo || undefined } })
  }
  if (!edit)
    return (
      <button type="button" className="av-sv" onClick={() => (setV(atual), setEdit(true))} title="tocar para editar o que o cliente vê">
        <span>{atual || 'escrever o serviço'}</span>
        <Icon name="edit" size={12} />
      </button>
    )
  return (
    <input
      className="av-sv-in"
      autoFocus
      value={v}
      maxLength={80}
      onChange={(e) => setV(e.target.value)}
      onBlur={salvar}
      onKeyDown={(e) => {
        if (e.key === 'Enter') salvar()
        if (e.key === 'Escape') setEdit(false)
      }}
      aria-label="Serviço que aparece na avaliação"
      placeholder="ex.: render com IA da sala e cozinha"
    />
  )
}

type Item = {
  key: string
  r: ProjectRating
  origem: 'demanda' | 'link' | 'manual'
  project?: Project
  review?: Review
  who: string
  service: string
}
type Filtro = 'aprovar' | 'todas' | 'site' | 'sugestoes' | 'pedidos'
type Pedido = 'nao' | 'sem' | 'ok'

const Stars = ({ n, size = 15 }: { n: number; size?: number }) => (
  <span className="rate-stars" aria-label={`${n} de 5 estrelas`}>
    {[1, 2, 3, 4, 5].map((i) => (
      <Icon key={i} name="star" size={size} className={i <= n ? 'on' : ''} />
    ))}
  </span>
)

const copy = async (text: string, ok: string) => {
  try {
    await navigator.clipboard.writeText(text)
    toast(ok)
  } catch {
    toast('Não deu para copiar')
  }
}

const lembrar = <T,>(k: string, fb: T): T => {
  try {
    const v = sessionStorage.getItem(k)
    return v ? (JSON.parse(v) as T) : fb
  } catch {
    return fb
  }
}
const guardar = (k: string, v: unknown) => {
  try {
    sessionStorage.setItem(k, JSON.stringify(v))
  } catch {
    /* sem armazenamento: só não lembra */
  }
}

export default function Avaliacoes() {
  const { data, upsert, remove, userId } = useStore()
  const st = data.settings
  // aba e filtro ficam guardados: ao atualizar a página, volta para onde estava
  const [filtro, setFiltroRaw] = useState<Filtro | null>(() => lembrar<Filtro | null>('av-filtro', null))
  const [pedido, setPedidoRaw] = useState<Pedido>(() => lembrar<Pedido>('av-pedido', 'nao'))
  const setFiltro = (v: Filtro | null) => (guardar('av-filtro', v), setFiltroRaw(v))
  const setPedido = (v: Pedido) => (guardar('av-pedido', v), setPedidoRaw(v))
  const [edit, setEdit] = useState<Item | 'novo' | null>(null)
  // cliente respondeu por escrito (WhatsApp, e-mail) em vez do link: cola aqui e vale como resposta
  const [escrito, setEscrito] = useState<Project | null>(null)
  // link geral: abre numa janela (não ocupa a tela em todas as abas)
  const [pedindo, setPedindo] = useState(false)

  const link = generalRatingLink(userId, st)
  const msg = generalRatingMessage(link)

  const items = useMemo<Item[]>(() => {
    const fromProjects: Item[] = data.projects
      .filter((p) => p.avaliacao?.at)
      .map((p) => {
        const c = data.clients.find((x) => x.id === p.clientId)
        return {
          key: `p:${p.id}`,
          r: p.avaliacao!,
          origem: 'demanda',
          project: p,
          who: p.avaliacao!.name || c?.name || 'Cliente',
          service: p.avaliacao!.service || serviceLabel(p, st, data.projects),
        }
      })
    const loose: Item[] = (data.avaliacoes ?? []).map((v) => ({
      key: `r:${v.id}`,
      r: v,
      origem: v.origem,
      review: v,
      who: v.name || 'Cliente',
      service: v.service || '',
    }))
    return [...fromProjects, ...loose].sort((a, b) => Number(!!b.r.destaque) - Number(!!a.r.destaque) || (b.r.at ?? '').localeCompare(a.r.at ?? ''))
  }, [data.projects, data.clients, data.avaliacoes, st])

  const save = (it: Item, patch: Partial<ProjectRating>) => {
    if (it.project)
      upsert('projects', {
        ...it.project,
        avaliacao: {
          ...it.project.avaliacao,
          ...patch,
          service: patch.service ?? it.project.avaliacao?.service ?? serviceLabel(it.project, st, data.projects),
        },
      })
    else if (it.review) upsert('avaliacoes', { ...it.review, ...patch })
  }

  const naoSite = (it: Item) => !it.r.pode || !(it.r.text ?? '').trim()
  const counts = {
    todas: items.length,
    site: items.filter((i) => i.r.site && !naoSite(i)).length,
    aprovar: items.filter((i) => !i.r.site && !naoSite(i)).length,
    privadas: items.filter(naoSite).length,
  }
  // aba aberta: as que esperam decisão primeiro; sem nenhuma, todas as recebidas
  const novas = items.filter((i) => !i.r.site && !i.r.vista && !naoSite(i))
  const tab: Filtro = filtro ?? (novas.length ? 'aprovar' : 'todas')
  const shown = tab === 'aprovar' ? novas : tab === 'site' ? items.filter((i) => i.r.site && !naoSite(i)) : items
  const media = items.length ? items.reduce((s, i) => s + (i.r.stars ?? 5), 0) / items.length : 0
  const sugestoes = items.filter((i) => (i.r.sugestao ?? '').trim())

  // pedidos: por ordem de finalização (a entrega mais recente primeiro)
  const fim = (p: Project) => p.deliveredDate ?? p.dueDate ?? ''
  const byEnd = (a: Project, b: Project) => fim(b).localeCompare(fim(a))
  const pedir = data.projects.filter((p) => needsRating(p, data.projects)).sort(byEnd)
  // um por cliente: quem tem várias demandas aparece uma vez só (a avaliação junta todas)
  const aguardando = data.projects.filter((p) => p.avaliacao?.pedidaEm && !p.avaliacao?.at && !clientGroup(p, data.projects).some((x) => x.avaliacao?.at) && ratingTarget(p, data.projects).id === p.id).sort(byEnd)
  // um por cliente também nas respostas (quem tem várias demandas conta uma vez)
  const respondidos = data.projects
    .filter((p) => p.avaliacao?.at)
    .sort(byEnd)
    .filter((p, i, l) => !p.clientId || l.findIndex((x) => x.clientId === p.clientId) === i)

  const apagar = async (it: Item) => {
    if (
      !(await ask('Apagar esta avaliação? Ela sai da central e do portfólio.', {
        confirmLabel: 'Apagar',
        danger: true,
      }))
    )
      return
    if (it.review) remove('avaliacoes', it.review.id)
    else if (it.project)
      upsert('projects', {
        ...it.project,
        avaliacao: { pedidaEm: it.project.avaliacao?.pedidaEm },
      })
    toast('Avaliação apagada')
  }

  // o número só aparece quando existe
  const n = (t: string, q: number) => (q ? `${t} ${q}` : t)
  return (
    <div className="page av-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">seu portfólio</p>
          <h1>
            central de <em>avaliações</em>
          </h1>
          {media > 0 && (
            <p className="av-media">
              <b>{media.toFixed(1).replace('.', ',')}</b> <Stars n={Math.round(media)} size={14} /> <span className="muted small">média de {counts.todas === 1 ? '1 avaliação' : `${counts.todas} avaliações`}</span>
            </p>
          )}
        </div>
        <div className="row gap-s wrap">
          <button type="button" className="btn" onClick={() => setEdit('novo')}>
            <Icon name="plus" size={16} /> colar depoimento
          </button>
          <button type="button" className="btn primary" onClick={() => setPedindo(true)}>
            <Icon name="link" size={16} /> pedir avaliação
          </button>
        </div>
      </div>

      <div className="av-tabs">
        <Segmented<Filtro>
          value={tab}
          onChange={setFiltro}
          options={[
            { value: 'aprovar', label: n('para aprovar', novas.length) },
            { value: 'todas', label: n('recebidas', counts.todas) },
            { value: 'site', label: n('no portfólio', counts.site) },
            { value: 'sugestoes', label: n('sugestões', sugestoes.length) },
            {
              value: 'pedidos',
              label: n('pedidos', pedir.length + aguardando.length),
            },
          ]}
        />
      </div>

      {(tab === 'aprovar' || tab === 'todas' || tab === 'site') && (
        <Section
          title={tab === 'aprovar' ? 'para aprovar' : tab === 'site' ? 'no portfólio' : 'recebidas'}
          hint={tab === 'aprovar' ? 'Avaliações novas: aprove para aparecer no portfólio ou deixe só pra você.' : undefined}
        >
          {!shown.length ? (
            <Empty
              icon="heart"
              title={items.length ? (tab === 'aprovar' ? 'Tudo decidido por aqui' : 'Nada nesta aba') : 'Nenhuma avaliação ainda'}
              text={items.length ? undefined : 'Toque em "pedir avaliação" e mande o link para quem já trabalhou com você. As respostas chegam aqui sozinhas.'}
            />
          ) : (
            <ul className="av-list">
              {shown.map((it) => (
                <li key={it.key} className={`av-card ${it.r.site && !naoSite(it) ? 'is-site' : ''}`}>
                  <div className="av-top">
                    <Stars n={it.r.stars ?? 5} />
                    {it.r.destaque && it.r.site && (
                      <span className="av-tag">
                        <Icon name="star" size={11} /> no topo
                      </span>
                    )}
                    {!it.r.vista && !it.r.site && !naoSite(it) && <span className="av-tag av-nova">nova</span>}
                    <span className="muted small av-date">{it.r.at ? fmtDate(it.r.at.slice(0, 10)) : ''}</span>
                  </div>
                  {it.r.text ? <p className="av-text">“{it.r.text}”</p> : <p className="muted small">sem texto</p>}
                  <p className="muted small">
                    <b className="av-who">{it.who}</b>
                    {it.r.role ? ` · ${it.r.role}` : ''}
                    {it.service ? ` · ${it.service}` : ''}
                    {' · '}
                    {it.origem === 'demanda' && it.project ? <a href={href('projetos', it.project.id)}>da demanda</a> : it.origem === 'link' ? 'link geral' : 'colado à mão'}
                  </p>
                  {(it.r.sugestao ?? '').trim() && (
                    <div className="av-sug">
                      <Icon name="lock" size={13} />
                      <div>
                        <span>sugestão de melhoria · só você vê</span>
                        <p>{it.r.sugestao}</p>
                      </div>
                    </div>
                  )}
                  <div className="av-actions">
                    {naoSite(it) ? (
                      <p className="muted small">{!it.r.pode ? 'o cliente preferiu não mostrar publicamente' : 'sem texto para mostrar no portfólio'}</p>
                    ) : (
                      <>
                        {!it.r.site && !it.r.vista ? (
                          <>
                            <button type="button" className="btn small primary" onClick={() => (save(it, { site: true, vista: true }), toast('Vai aparecer no portfólio'))}>
                              <Icon name="check" size={14} /> aprovar para o portfólio
                            </button>
                            <button type="button" className="btn small ghost" onClick={() => (save(it, { vista: true }), toast('Fica só pra você'))}>
                              <Icon name="lock" size={14} /> deixar só pra mim
                            </button>
                          </>
                        ) : (
                          <label className="rate-toggle">
                            <input
                              type="checkbox"
                              checked={!!it.r.site}
                              onChange={(e) =>
                                save(it, {
                                  site: e.target.checked,
                                  vista: true,
                                  ...(e.target.checked ? {} : { destaque: false }),
                                })
                              }
                            />
                            <span>mostrar no portfólio</span>
                          </label>
                        )}
                        {it.r.site && (
                          <label className="rate-toggle">
                            <input type="checkbox" checked={!!it.r.destaque} onChange={(e) => save(it, { destaque: e.target.checked })} />
                            <span>fixar no topo</span>
                          </label>
                        )}
                      </>
                    )}
                    <div className="av-btns">
                      <button type="button" className="btn small ghost" onClick={() => setEdit(it)} aria-label="Editar">
                        <Icon name="edit" size={15} />
                      </button>
                      <button type="button" className="btn small ghost" onClick={() => apagar(it)} aria-label="Apagar">
                        <Icon name="trash" size={15} />
                      </button>
                    </div>
                  </div>
                  {it.r.site && !naoSite(it) && (
                    <p className="av-as muted small">
                      no site aparece como <b>{publicName(it.who)}</b> · só a avaliação geral e as estrelas
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {tab === 'sugestoes' && (
        <Section title="sugestões de melhoria" hint="Só você vê. Nunca vão para o portfólio.">
          {sugestoes.length ? (
            <ul className="av-sugs">
              {sugestoes.map((it) => (
                <li key={it.key}>
                  <p>{it.r.sugestao}</p>
                  <span className="muted small">
                    {it.who}
                    {it.service ? ` · ${it.service}` : ''}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <Empty icon="lock" title="Nenhuma sugestão ainda" />
          )}
        </Section>
      )}

      {tab === 'pedidos' && (
        <Section title="pedidos de avaliação" hint="Por ordem de entrega, a mais recente primeiro.">
          <div className="av-tabs av-sub">
            <Segmented<Pedido>
              value={pedido}
              onChange={setPedido}
              options={[
                { value: 'nao', label: n('não enviados', pedir.length) },
                { value: 'sem', label: n('sem resposta', aguardando.length) },
                { value: 'ok', label: n('responderam', respondidos.length) },
              ]}
            />
          </div>
          {pedido === 'nao' &&
            (pedir.length ? (
              <ul className="av-ask">
                {pedir.map((p) => {
                  const c = data.clients.find((x) => x.id === p.clientId)
                  const m = ratingMessage(c?.name ?? '', serviceLabel(p, st, data.projects), ratingLink(userId, p, c?.name ?? '', st, data.projects))
                  const marcar = () =>
                    upsert('projects', {
                      ...p,
                      avaliacao: { ...p.avaliacao, pedidaEm: today() },
                    })
                  return (
                    <li key={p.id}>
                      <div className="av-ask-who">
                        <a href={href('projetos', p.id)}>
                          <b>{c?.name || 'Cliente'}</b>
                        </a>
                        <ServiceEdit p={p} />
                      </div>
                      <div className="row gap">
                        <a className="btn small primary" href={c?.phone ? whatsappLink(c.phone, m) : `https://api.whatsapp.com/send?text=${encodeURIComponent(m)}`} target="_blank" rel="noreferrer" onClick={marcar} aria-label="Enviar pelo WhatsApp">
                          <Icon name="whatsapp" size={15} />
                        </a>
                        <button type="button" className="btn small" onClick={() => copy(m, 'Mensagem copiada').then(marcar)} aria-label="Copiar mensagem">
                          <Icon name="copy" size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn small ghost"
                          onClick={() =>
                            upsert('projects', {
                              ...p,
                              avaliacao: { ...p.avaliacao, dispensada: true },
                            })
                          }
                        >
                          não pedir
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <Empty icon="check" title="Todo mundo já recebeu o link" />
            ))}
          {pedido === 'sem' &&
            (aguardando.length ? (
              <ul className="av-ask">
                {aguardando.map((p) => {
                  const c = data.clients.find((x) => x.id === p.clientId)
                  // lembrete: mensagem curta, com o mesmo link
                  const m = ratingReminder(c?.name ?? '', ratingLink(userId, p, c?.name ?? '', st, data.projects))
                  return (
                    <li key={p.id}>
                      <a href={href('projetos', p.id)} className="av-ask-who">
                        <b>{c?.name || 'Cliente'}</b>
                        <span className="muted small">
                          enviado em {fmtDate(p.avaliacao!.pedidaEm!)} ·{' '}
                          {p.avaliacao?.abertaEm ? <b className="av-open">abriu em {fmtDate(p.avaliacao.abertaUltima?.slice(0, 10) || p.avaliacao.abertaEm.slice(0, 10))} e não respondeu</b> : 'ainda não abriu'}
                        </span>
                      </a>
                      <div className="row gap">
                        <a className="btn small primary" href={c?.phone ? whatsappLink(c.phone, m) : `https://api.whatsapp.com/send?text=${encodeURIComponent(m)}`} target="_blank" rel="noreferrer" aria-label="Lembrar pelo WhatsApp" title="lembrar pelo WhatsApp">
                          <Icon name="whatsapp" size={15} />
                        </a>
                        <button type="button" className="btn small" onClick={() => copy(m, 'Lembrete copiado')} aria-label="Copiar lembrete" title="copiar lembrete">
                          <Icon name="copy" size={15} />
                        </button>
                        <button type="button" className="btn small" onClick={() => setEscrito(p)} aria-label="Respondeu por escrito" title="respondeu por escrito: colar a resposta">
                          <Icon name="pen" size={15} />
                        </button>
                        <button
                          type="button"
                          className="btn small ghost"
                          onClick={() => {
                            // mandou sem querer ou não tem mais o contato: sai da lista e não pede mais
                            const { pedidaEm: _x, abertaEm: _a, abertaUltima: _u, aberturas: _n, ...rest } = p.avaliacao ?? {}
                            upsert('projects', { ...p, avaliacao: { ...rest, dispensada: true } })
                            toast('Pronto, não vai mais pedir para essa pessoa.')
                          }}
                          aria-label="Não pedir mais"
                          title="não pedir mais (mandei sem querer ou não tenho o contato)"
                        >
                          <Icon name="x" size={15} />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <Empty icon="check" title="Ninguém esperando resposta" />
            ))}
          {pedido === 'ok' &&
            (respondidos.length ? (
              <ul className="av-ask">
                {respondidos.map((p) => {
                  const c = data.clients.find((x) => x.id === p.clientId)
                  return (
                    <li key={p.id}>
                      <a href={href('projetos', p.id)} className="av-ask-who">
                        <b>{c?.name || 'Cliente'}</b>
                        <span className="muted small">
                          {serviceLabel(p, st, data.projects)} · respondeu em {fmtDate(p.avaliacao!.at!.slice(0, 10))}
                        </span>
                      </a>
                      <Stars n={p.avaliacao!.stars ?? 5} size={13} />
                    </li>
                  )
                })}
              </ul>
            ) : (
              <Empty icon="heart" title="Nenhuma resposta ainda" />
            ))}
        </Section>
      )}

      {pedindo && (
        <Modal title="pedir avaliação" onClose={() => setPedindo(false)}>
          <p className="muted small">Serve para qualquer cliente, inclusive quem já terminou com você.</p>
        <pre className="rate-msg">{msg}</pre>
        <div className="av-link-btns">
          <a className="btn primary" href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer">
            <Icon name="whatsapp" size={16} /> Enviar pelo WhatsApp
          </a>
          <button type="button" className="btn" onClick={() => copy(msg, 'Mensagem copiada')}>
            <Icon name="copy" size={16} /> Copiar mensagem
          </button>
          <button type="button" className="btn ghost" onClick={() => copy(link, 'Link copiado')}>
            <Icon name="link" size={16} /> Copiar link
          </button>
          <a className="btn ghost" href={link} target="_blank" rel="noreferrer">
            <Icon name="eye" size={16} /> Ver como cliente
          </a>
        </div>
        </Modal>
      )}

      {escrito && (
        <EditReview
          item={null}
          pre={{ name: data.clients.find((x) => x.id === escrito.clientId)?.name ?? '', service: escrito.avaliacao?.service ?? '' }}
          title="resposta por escrito"
          hint="Cole o que ela escreveu. Vale como resposta."
          onClose={() => setEscrito(null)}
          onSave={(patch) => {
            upsert('projects', { ...escrito, avaliacao: { ...(escrito.avaliacao ?? {}), ...patch, at: new Date().toISOString(), site: false } })
            toast('Resposta registrada')
            setEscrito(null)
          }}
        />
      )}
      {edit && (
        <EditReview
          item={edit === 'novo' ? null : edit}
          onClose={() => setEdit(null)}
          onSave={(patch) => {
            if (edit === 'novo') {
              upsert('avaliacoes', {
                id: uid(),
                origem: 'manual',
                at: new Date().toISOString(),
                site: false,
                ...patch,
              } as Review)
              toast('Depoimento adicionado')
            } else save(edit, patch)
            setEdit(null)
          }}
        />
      )}
    </div>
  )
}

function EditReview({ item, pre, title, hint, onClose, onSave }: { item: Item | null; pre?: { name: string; service: string }; title?: string; hint?: string; onClose: () => void; onSave: (p: Partial<ProjectRating>) => void }) {
  const r = item?.r ?? {}
  const [stars, setStars] = useState(r.stars ?? 5)
  const [text, setText] = useState(r.text ?? '')
  const [name, setName] = useState(item?.who ?? pre?.name ?? '')
  const [role, setRole] = useState(r.role ?? '')
  const [service, setService] = useState(item?.service ?? pre?.service ?? '')
  const [pode, setPode] = useState(item ? !!r.pode : true)
  const novo = !item
  const ok = name.trim() && text.trim()
  return (
    <Modal
      title={title ?? (novo ? 'colar depoimento' : 'editar avaliação')}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn primary"
            disabled={!ok}
            onClick={() =>
              onSave({
                stars,
                text: text.trim(),
                name: name.trim(),
                role: role.trim(),
                service: service.trim(),
                ...(novo ? { pode } : {}),
              })
            }
          >
            Salvar
          </button>
        </>
      }
    >
      {novo && <p className="muted small">{hint ?? 'Para elogios que chegaram pelo WhatsApp, e-mail ou Instagram.'} Só marque que pode mostrar se o cliente autorizou.</p>}
      <div className="rt-stars av-edit-stars" role="radiogroup" aria-label="Nota">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} estrela${n > 1 ? 's' : ''}`} className={n <= stars ? 'is-on' : ''} onClick={() => setStars(n)}>
            ★
          </button>
        ))}
      </div>
      <Field label="avaliação geral">
        <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} maxLength={1200} />
      </Field>
      <div className="grid-2">
        <Field label="nome">
          <input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="é (opcional)">
          <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="arquiteta, estudante…" />
        </Field>
      </div>
      <Field label="serviço (opcional)">
        <input value={service} onChange={(e) => setService(e.target.value)} placeholder="render, detalhamento…" />
      </Field>
      {novo && (
        <label className="rate-toggle">
          <input type="checkbox" checked={pode} onChange={(e) => setPode(e.target.checked)} />
          <span>o cliente autorizou mostrar no portfólio</span>
        </label>
      )}
    </Modal>
  )
}
