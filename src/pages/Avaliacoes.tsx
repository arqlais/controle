import { useMemo, useState } from 'react'
import { Icon } from '../components/Icon'
import { usePublishStudioName } from '../components/RatingSection'
import { Empty, Field, Modal, Section, Segmented } from '../components/ui'
import { ask, toast } from '../components/dialog'
import { useStore } from '../store'
import { href } from '../router'
import { fmtDate, today, uid, whatsappLink } from '../utils'
import { generalRatingLink, generalRatingMessage, needsRating, publicName, ratingLink, ratingMessage, serviceLabel } from '../rating'
import type { Project, ProjectRating, Review } from '../types'

/* Central de avaliações: o link geral (para quem já trabalhou com você), o que chegou, o que vai para o
   portfólio (só a avaliação geral e as estrelas) e as sugestões de melhoria (só você vê). */

type Item = { key: string; r: ProjectRating; origem: 'demanda' | 'link' | 'manual'; project?: Project; review?: Review; who: string; service: string }
type Filtro = 'todas' | 'site' | 'aprovar' | 'privadas'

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

export default function Avaliacoes() {
  const { data, upsert, remove, userId } = useStore()
  const st = data.settings
  const [filtro, setFiltro] = useState<Filtro>('todas')
  const [edit, setEdit] = useState<Item | 'novo' | null>(null)

  const link = generalRatingLink(userId, st)
  usePublishStudioName(userId, st)
  const msg = generalRatingMessage(link)

  const items = useMemo<Item[]>(() => {
    const fromProjects: Item[] = data.projects
      .filter((p) => p.avaliacao?.at)
      .map((p) => {
        const c = data.clients.find((x) => x.id === p.clientId)
        return { key: `p:${p.id}`, r: p.avaliacao!, origem: 'demanda', project: p, who: p.avaliacao!.name || c?.name || 'Cliente', service: p.avaliacao!.service || serviceLabel(p, st) }
      })
    const loose: Item[] = (data.avaliacoes ?? []).map((v) => ({ key: `r:${v.id}`, r: v, origem: v.origem, review: v, who: v.name || 'Cliente', service: v.service || '' }))
    return [...fromProjects, ...loose].sort((a, b) => Number(!!b.r.destaque) - Number(!!a.r.destaque) || (b.r.at ?? '').localeCompare(a.r.at ?? ''))
  }, [data.projects, data.clients, data.avaliacoes, st])

  const save = (it: Item, patch: Partial<ProjectRating>) => {
    if (it.project) upsert('projects', { ...it.project, avaliacao: { ...it.project.avaliacao, ...patch, service: patch.service ?? it.project.avaliacao?.service ?? serviceLabel(it.project, st) } })
    else if (it.review) upsert('avaliacoes', { ...it.review, ...patch })
  }

  const naoSite = (it: Item) => !it.r.pode || !(it.r.text ?? '').trim()
  const counts = {
    todas: items.length,
    site: items.filter((i) => i.r.site && !naoSite(i)).length,
    aprovar: items.filter((i) => !i.r.site && !naoSite(i)).length,
    privadas: items.filter(naoSite).length,
  }
  const shown = items.filter((i) => (filtro === 'site' ? i.r.site && !naoSite(i) : filtro === 'aprovar' ? !i.r.site && !naoSite(i) : filtro === 'privadas' ? naoSite(i) : true))
  const media = items.length ? items.reduce((s, i) => s + (i.r.stars ?? 5), 0) / items.length : 0
  const sugestoes = items.filter((i) => (i.r.sugestao ?? '').trim())

  const pedir = data.projects.filter(needsRating)
  const aguardando = data.projects.filter((p) => p.avaliacao?.pedidaEm && !p.avaliacao?.at)

  const apagar = async (it: Item) => {
    if (!(await ask('Apagar esta avaliação? Ela sai da central e do portfólio.', { confirmLabel: 'Apagar', danger: true }))) return
    if (it.review) remove('avaliacoes', it.review.id)
    else if (it.project) upsert('projects', { ...it.project, avaliacao: { pedidaEm: it.project.avaliacao?.pedidaEm } })
    toast('Avaliação apagada')
  }

  return (
    <div className="page av-page">
      <div className="page-head">
        <div>
          <p className="eyebrow">seu portfólio</p>
          <h1>
            central de <em>avaliações</em>
          </h1>
        </div>
        <button type="button" className="btn" onClick={() => setEdit('novo')}>
          <Icon name="plus" size={16} /> colar depoimento
        </button>
      </div>

      <div className="av-stats">
        <div>
          <b>{media ? media.toFixed(1).replace('.', ',') : '–'}</b>
          <Stars n={Math.round(media)} size={13} />
        </div>
        <div>
          <b>{counts.todas}</b>
          <span>recebidas</span>
        </div>
        <div>
          <b>{counts.site}</b>
          <span>no portfólio</span>
        </div>
        <div>
          <b>{counts.aprovar}</b>
          <span>para aprovar</span>
        </div>
      </div>

      <Section title="link de avaliação" hint="Serve para qualquer cliente, inclusive quem já terminou o projeto com você. A pessoa dá as estrelas, escreve a avaliação geral e, se quiser, uma sugestão de melhoria que só você vê.">
        <pre className="rate-msg">{msg}</pre>
        <div className="av-link-btns">
          <a className="btn primary" href={`https://wa.me/?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer">
            <Icon name="whatsapp" size={16} /> Enviar pelo WhatsApp
          </a>
          <button type="button" className="btn" onClick={() => copy(msg, 'Mensagem copiada')}>
            <Icon name="copy" size={16} /> Copiar mensagem
          </button>
          <button type="button" className="btn ghost" onClick={() => copy(link, 'Link copiado')}>
            <Icon name="link" size={16} /> Copiar só o link
          </button>
          <a className="btn ghost" href={link} target="_blank" rel="noreferrer">
            <Icon name="eye" size={16} /> Ver como o cliente vê
          </a>
        </div>
      </Section>

      {pedir.length > 0 && (
        <Section title={`pedir avaliação · ${pedir.length}`} hint="Demandas entregues que ainda não receberam o link. A mensagem já vai com o nome do cliente e o serviço.">
          <ul className="av-ask">
            {pedir.map((p) => {
              const c = data.clients.find((x) => x.id === p.clientId)
              const m = ratingMessage(c?.name ?? '', serviceLabel(p, st), ratingLink(userId, p, c?.name ?? '', st))
              const marcar = () => upsert('projects', { ...p, avaliacao: { ...p.avaliacao, pedidaEm: today() } })
              return (
                <li key={p.id}>
                  <a href={href('projetos', p.id)} className="av-ask-who">
                    <b>{c?.name || 'Cliente'}</b>
                    <span className="muted small">{serviceLabel(p, st)}</span>
                  </a>
                  <div className="row gap">
                    {c?.phone ? (
                      <a className="btn sm primary" href={whatsappLink(c.phone, m)} target="_blank" rel="noreferrer" onClick={marcar} aria-label="Enviar pelo WhatsApp">
                        <Icon name="whatsapp" size={15} />
                      </a>
                    ) : null}
                    <button type="button" className="btn sm" onClick={() => copy(m, 'Mensagem copiada').then(marcar)} aria-label="Copiar mensagem">
                      <Icon name="copy" size={15} />
                    </button>
                    <button type="button" className="btn sm ghost" onClick={() => upsert('projects', { ...p, avaliacao: { ...p.avaliacao, dispensada: true } })}>
                      não pedir
                    </button>
                  </div>
                </li>
              )
            })}
          </ul>
        </Section>
      )}

      <Section title="recebidas">
        <Segmented<Filtro>
          value={filtro}
          onChange={setFiltro}
          options={[
            { value: 'todas', label: `todas ${counts.todas}` },
            { value: 'aprovar', label: `aprovar ${counts.aprovar}` },
            { value: 'site', label: `no site ${counts.site}` },
            { value: 'privadas', label: `privadas ${counts.privadas}` },
          ]}
        />
        {!shown.length ? (
          <Empty icon="heart" title={items.length ? 'Nada neste filtro' : 'Nenhuma avaliação ainda'} text={items.length ? undefined : 'Mande o link acima para quem já trabalhou com você. As respostas chegam aqui sozinhas.'} />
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
                  {!it.r.vista && !it.r.site && !naoSite(it) && <span className="av-tag av-nova">nova · decida se vai pro portfólio</span>}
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
                      <label className="rate-toggle">
                        <input type="checkbox" checked={!!it.r.site} onChange={(e) => save(it, { site: e.target.checked, vista: true, ...(e.target.checked ? {} : { destaque: false }) })} />
                        <span>mostrar no portfólio</span>
                      </label>
                      {!it.r.site && !it.r.vista && (
                        <button type="button" className="btn sm ghost" onClick={() => save(it, { vista: true })}>
                          deixar só pra mim
                        </button>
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
                    <button type="button" className="btn sm ghost" onClick={() => setEdit(it)} aria-label="Editar">
                      <Icon name="edit" size={15} />
                    </button>
                    <button type="button" className="btn sm ghost" onClick={() => apagar(it)} aria-label="Apagar">
                      <Icon name="trash" size={15} />
                    </button>
                  </div>
                </div>
                {it.r.site && !naoSite(it) && <p className="av-as muted small">no site aparece como <b>{publicName(it.who)}</b> · só a avaliação geral e as estrelas</p>}
              </li>
            ))}
          </ul>
        )}
      </Section>

      {sugestoes.length > 0 && (
        <Section title={`sugestões de melhoria · ${sugestoes.length}`} hint="Só você vê. Nunca vão para o portfólio.">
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
        </Section>
      )}

      {aguardando.length > 0 && (
        <Section title={`aguardando resposta · ${aguardando.length}`} hint="O link já foi enviado. Se passou uns dias, vale mandar de novo.">
          <ul className="av-ask">
            {aguardando.map((p) => {
              const c = data.clients.find((x) => x.id === p.clientId)
              const m = ratingMessage(c?.name ?? '', serviceLabel(p, st), ratingLink(userId, p, c?.name ?? '', st))
              return (
                <li key={p.id}>
                  <a href={href('projetos', p.id)} className="av-ask-who">
                    <b>{c?.name || 'Cliente'}</b>
                    <span className="muted small">enviado em {fmtDate(p.avaliacao!.pedidaEm!)}</span>
                  </a>
                  <div className="row gap">
                    {c?.phone ? (
                      <a className="btn sm" href={whatsappLink(c.phone, m)} target="_blank" rel="noreferrer">
                        <Icon name="whatsapp" size={15} /> mandar de novo
                      </a>
                    ) : (
                      <button type="button" className="btn sm" onClick={() => copy(m, 'Mensagem copiada')}>
                        <Icon name="copy" size={15} /> copiar de novo
                      </button>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </Section>
      )}

      {edit && (
        <EditReview
          item={edit === 'novo' ? null : edit}
          onClose={() => setEdit(null)}
          onSave={(patch) => {
            if (edit === 'novo') {
              upsert('avaliacoes', { id: uid(), origem: 'manual', at: new Date().toISOString(), site: false, ...patch } as Review)
              toast('Depoimento adicionado')
            } else save(edit, patch)
            setEdit(null)
          }}
        />
      )}
    </div>
  )
}

function EditReview({ item, onClose, onSave }: { item: Item | null; onClose: () => void; onSave: (p: Partial<ProjectRating>) => void }) {
  const r = item?.r ?? {}
  const [stars, setStars] = useState(r.stars ?? 5)
  const [text, setText] = useState(r.text ?? '')
  const [name, setName] = useState(item?.who ?? '')
  const [role, setRole] = useState(r.role ?? '')
  const [service, setService] = useState(item?.service ?? '')
  const [pode, setPode] = useState(item ? !!r.pode : true)
  const novo = !item
  const ok = name.trim() && text.trim()
  return (
    <Modal
      title={novo ? 'colar depoimento' : 'editar avaliação'}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn ghost" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn primary" disabled={!ok} onClick={() => onSave({ stars, text: text.trim(), name: name.trim(), role: role.trim(), service: service.trim(), ...(novo ? { pode } : {}) })}>
            Salvar
          </button>
        </>
      }
    >
      {novo && <p className="muted small">Para elogios que chegaram pelo WhatsApp, e-mail ou Instagram. Só marque que pode mostrar se o cliente autorizou.</p>}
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
