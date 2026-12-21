import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { avisar } from '../avisar'
import { readShortCode } from '../linkPack'
import type { PanelPayload, PanelProject } from '../clientPanel'
import { STAGE_INFO, STAGES, type ReviewFeedback, type ReviewStage } from '../review'
import { fmtDate, today, uid } from '../utils'
import { Icon } from './Icon'

/* Página do cliente: imagens para aprovar. Ele toca na imagem para marcar o que quer ajustar
   (cada ponto com um comentário), compara com a versão anterior e aprova ou pede ajustes. */

type Scene = NonNullable<PanelProject['review']>[number]
type Base = { url: string; label: string }
type Draft = { id: string; x: number; y: number; text: string }
type Sent = { ok: boolean; at: string; drop?: boolean }

const sentKey = (token: string, scene: string, n: number) => `imagens:${token}:${scene}:${n}`
const readSent = (k: string): Sent | null => {
  try {
    return JSON.parse(localStorage.getItem(k) || 'null') as Sent | null
  } catch {
    return null
  }
}

/** Quantas cenas esperam a resposta do cliente (para o número no menu). */
// o que falta o cliente responder; quando os renders já chegaram, as cenas (prints) ficaram para trás e não contam
export const scenesToReview = (d: PanelPayload) =>
  d.projects
    .flatMap((p) => {
      const all = p.review ?? []
      const renders = all.some((s) => ((s.stage as ReviewStage) ?? 'renders') === 'renders' && s.versions.length)
      return all.filter((s) => !(renders && s.stage === 'cenas'))
    })
    .filter((s) => s.status === 'enviada' && s.versions.length).length
const SOON: Record<ReviewStage, string> = {
  cenas: 'As cenas chegam aqui para você escolher.',
  modelagem: 'O modelo 3D chega aqui para você conferir.',
  renders: 'As imagens finais chegam aqui.',
  executivo: 'As pranchas chegam aqui.',
}
const stageOf = (s: Scene): ReviewStage => (s.stage as ReviewStage) ?? 'renders'

export function ReviewPublic({ d, owner, token, preview }: { d: PanelPayload; owner: string; token: string; preview?: boolean }) {
  const list = d.projects.filter((p) => p.review?.length || p.finalLink || p.waitPay || p.rate || p.stages?.length)
  if (!list.length) return null
  const who = d.owner || d.studio
  return (
    <section id="pn-imagens" className="cp-section cpr">
      <h2 className="cp-h">
        <Icon name="image" size={18} /> para você aprovar
      </h2>
      <p className="cpr-help">
        {list.some((p) => p.review?.length) ? (
          <>
            Toque no ponto que quer mudar ou em <b>aprovar</b>. {who} vê e responde assim que puder.
          </>
        ) : (
          <>Cada etapa chega aqui para você aprovar.</>
        )}
      </p>
      {list.map((p) => {
        const all = p.review ?? []
        // as etapas do serviço aparecem desde o começo; as que ainda não chegaram ficam como "em breve"
        const want = new Set<ReviewStage>(p.stages ?? [])
        const every = STAGES.map((k) => ({ k, scenes: all.filter((s) => stageOf(s) === k) }))
        // etapa vazia que ficou para trás (já chegou coisa depois dela) não aparece como "em breve"
        const lastFull = every.reduce((m, g, i) => (g.scenes.length ? i : m), -1)
        const groups = every.filter((g, i) => g.scenes.length || (want.has(g.k) && i > lastFull))
        // render ligado a uma cena: o cliente compara o print com o render arrastando
        const cenas = all.filter((x) => stageOf(x) === 'cenas' && x.versions.length)
        const renders = all.filter((x) => stageOf(x) === 'renders')
        const baseOf = (s: Scene): Base[] => {
          const c = (s.from && cenas.find((x) => x.id === s.from)) || cenas.find((x) => x.name.trim().toLowerCase() === s.name.trim().toLowerCase()) || (cenas.length === renders.length ? cenas[renders.indexOf(s)] : undefined)
          const v = c && (c.versions.find((x) => x.n === c.approvedVersion) ?? c.versions[c.versions.length - 1])
          return [...(v ? [{ url: v.url, label: 'cena' }] : []), ...(s.base ? [{ url: s.base.url, label: 'print' }] : [])]
        }
        const titled = groups.length > 1 || groups[0]?.k !== 'renders'
        const hasRenders = groups.some((g) => g.k === 'renders' && g.scenes.length)
        // com os renders, as cenas não aparecem separadas: ficam no botão comparar de cada render
        const ordered = hasRenders ? groups.filter((g) => g.k !== 'cenas') : groups
        return (
          <div key={p.id} className="cpr-project">
            {d.projects.length > 1 && <p className="cp-card-title">{p.title}</p>}
            {p.revisions && p.revisions.included > 0 && (
              <p className="cpr-rev">
                <Icon name="pen" size={13} /> Rodadas de ajuste: <b>{Math.min(p.revisions.used, p.revisions.included)} de {p.revisions.included}</b> usadas
                {p.revisions.used >= p.revisions.included ? '. Ajustes além disso são orçados à parte, como no contrato.' : '. Junte tudo o que quer mudar numa resposta só: assim nenhuma rodada se perde.'}
              </p>
            )}
            {p.finalLink && (
              <a className="cp-card cpr-final" href={p.finalLink} target="_blank" rel="noreferrer">
                <span className="cpr-final-ico">
                  <Icon name="download" size={18} />
                </span>
                <span className="cpr-final-txt">
                  <b>arquivos finais</b>
                  <small>{/drive\.google|docs\.google/.test(p.finalLink) ? 'pasta no Google Drive' : 'abrir a pasta para baixar'}</small>
                </span>
                <Icon name="chevronR" size={16} />
              </a>
            )}
            {p.waitPay && (
              <div className="cp-card cpr-final is-wait">
                <span className="cpr-final-ico">
                  <Icon name="lock" size={18} />
                </span>
                <span className="cpr-final-txt">
                  <b>arquivos finais prontos</b>
                  <small>liberados aqui assim que o pagamento for confirmado</small>
                </span>
              </div>
            )}
            {p.rate && (
              <a className="cp-card cpr-final is-rate" href={p.rate} target="_blank" rel="noreferrer">
                <span className="cpr-final-ico">
                  <Icon name="star" size={18} />
                </span>
                <span className="cpr-final-txt">
                  <b>como foi para você?</b>
                  <small>deixe a sua avaliação, leva menos de um minuto</small>
                </span>
                <Icon name="chevronR" size={16} />
              </a>
            )}
            {ordered.map((g) =>
              (
              <div key={g.k} className="cpr-stage">
                {titled && (
                  <header className="cpr-stage-head">
                    <h3>{STAGE_INFO[g.k].label}</h3>
                    <p>{STAGE_INFO[g.k].client}</p>
                  </header>
                )}
                {g.k === 'renders' && g.scenes.length > 0 && (
                  <p className="cpr-aviso">
                    <Icon name={p.ia ? "sparkle" : "alert"} size={15} />
                    <span>
                      {p.ia ? (
                        <>
                          <b>Imagens finalizadas com inteligência artificial.</b> A IA dá o acabamento a partir do modelo 3D, por isso detalhes pequenos, fachadas, janelas e o entorno (vizinhança, vegetação e céu) podem não ficar 100% iguais ao modelado.
                        </>
                      ) : (
                        <>
                          <b>Sobre as imagens:</b> o entorno (vizinhança, vegetação, céu e pessoas) é ilustrativo e pode não ser igual ao local real.
                        </>
                      )}
                    </span>
                  </p>
                )}
                {!g.scenes.length && (
                  <div className="cpr-soon">
                    <Icon name="clock" size={16} />
                    <span>
                      <b>{titled ? 'em breve' : STAGE_INFO[g.k].label}</b>
                      <small>{SOON[g.k]}</small>
                    </span>
                  </div>
                )}
                {g.scenes.map((s) => (
                  <SceneBox key={s.id} s={s} stage={g.k} bases={g.k === 'renders' ? baseOf(s) : []} projectId={p.id} d={d} owner={owner} token={token} preview={preview} mark={!p.noMark} />
                ))}
              </div>
              ),
            )}
          </div>
        )
      })}
    </section>
  )
}

function SceneBox({ s, stage, bases, projectId, d, owner, token, preview, mark }: { s: Scene; stage: ReviewStage; bases: Base[]; projectId: string; d: PanelPayload; owner: string; token: string; preview?: boolean; mark?: boolean }) {
  const one = STAGE_INFO[stage].one
  const last = s.versions[s.versions.length - 1]
  const [n, setN] = useState(last.n)
  const v = s.versions.find((x) => x.n === n) ?? last
  const prev = s.versions.find((x) => x.n === v.n - 1)
  const isLast = v.n === last.n
  const key = sentKey(token, s.id, v.n)
  const [sent, setSent] = useState<Sent | null>(() => readSent(key))
  const approved = s.status === 'aprovada' && s.approvedVersion === v.n
  const dropped = s.status === 'descartada' && isLast
  const canMark = isLast && !approved && !sent && !dropped
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [editing, setEditing] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [vs, setVs] = useState<string | null>(null)
  const compare = !!vs
  const pick = bases.find((b) => b.label === vs)
  const other = pick ? { url: pick.url, l: pick.label, r: 'render' } : vs === 'prev' && prev ? { url: prev.url, l: `v${prev.n}`, r: `v${v.n}` } : null
  // arrastar na imagem para comparar (como no site): mexe a linha
  const drag = useRef(false)
  const moveCut = (e: React.PointerEvent) => {
    if (!compare || !box.current) return
    const r = box.current.getBoundingClientRect()
    setCut(Math.round(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100))))
  }
  const [cut, setCut] = useState(50)
  const [state, setState] = useState<'idle' | 'busy' | 'erro'>('idle')
  const box = useRef<HTMLDivElement>(null)
  const [big, setBig] = useState(false)
  useEffect(() => {
    if (!big) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setBig(false)
    window.addEventListener('keydown', k)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', k)
      document.body.style.overflow = ''
    }
  }, [big])

  const place = (e: React.MouseEvent) => {
    if (!canMark || compare) return
    const r = box.current!.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    const id = uid()
    setDrafts((ds) => [...ds, { id, x, y, text: '' }])
    setEditing(id)
  }
  const send = async (ok: boolean, drop = false) => {
    const pins = drop ? [] : drafts.filter((x) => x.text.trim()).map(({ x, y, text }) => ({ x, y, text: text.trim() }))
    if (!ok && !drop && !pins.length && !note.trim()) return
    const done: Sent = { ok, at: new Date().toISOString(), ...(drop ? { drop } : {}) }
    if (preview) {
      setSent(done)
      return
    }
    setState('busy')
    const fb: ReviewFeedback = { p: projectId, s: s.id, v: v.n, ok, pins, ...(drop ? { drop } : {}), ...(note.trim() ? { note: note.trim() } : {}) }
    const panel = token.includes('.') ? readShortCode(token)?.id ?? token : token
    const sum = drop ? `não quer esta ${one}` : ok ? `aprovou a versão ${v.n}` : [pins.length ? `${pins.length} ponto(s) para ajustar: ${pins.map((x, i) => `${i + 1}. ${x.text}`).join(' · ')}` : '', note.trim()].filter(Boolean).join(' · ')
    const res = await avisar({ user: owner, kind: 'imagens', ref: uid(), cliente: d.clientFull, titulo: s.name, texto: sum, code: JSON.stringify(fb), painel: panel, studio: d.studio })
    if (!res) return setState('erro')
    try {
      localStorage.setItem(key, JSON.stringify(done))
    } catch {
      /* sem espaço: só não lembra depois */
    }
    setSent(done)
    setDrafts([])
    setNote('')
    setState('idle')
  }

  const old = v.pins ?? []
  const due = s.status === 'enviada' && isLast && !sent && s.due ? s.due : ''
  const atrasou = !!due && due < today()
  const status = approved ? (s.via === 'whatsapp' ? 'aprovada pelo WhatsApp' : 'aprovada') : dropped || sent?.drop ? 'você não quis' : sent ? (sent.ok ? 'aprovada' : 'ajustes enviados') : s.status === 'ajustes' && isLast ? 'ajustes em andamento' : isLast ? 'esperando você' : `versão anterior`
  return (
    <article className={`cp-card cpr-scene ${dropped || sent?.drop ? 'is-off' : ''}`}>
      <header className="cpr-head">
        <b>{s.name}</b>
        <span className={`cpr-status ${approved || sent?.ok ? 'is-ok' : sent || s.status === 'ajustes' ? 'is-adj' : ''}`}>
          {approved || sent?.ok ? <Icon name="check" size={12} /> : null} {status}
        </span>
      </header>

      {due && (
        <p className={`cpr-due ${atrasou ? 'is-late' : ''}`}>
          <Icon name="clock" size={13} /> {atrasou ? `O prazo para responder era ${fmtDate(due)}. Responda assim que puder para o projeto seguir.` : `Responda até ${fmtDate(due)} para o projeto seguir no prazo.`}
        </p>
      )}
      {(() => {
        const el = (
        <div ref={box} className={`cpr-shot ${canMark && !compare ? 'can-mark' : ''} ${compare ? 'is-compare' : ''}`} onClick={place} onContextMenu={(e) => e.preventDefault()} onPointerDown={(e) => { if (!compare) return; drag.current = true; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); moveCut(e) }} onPointerMove={(e) => drag.current && moveCut(e)} onPointerUp={() => (drag.current = false)} onPointerCancel={() => (drag.current = false)} style={v.w && v.h ? { aspectRatio: `${v.w} / ${v.h}` } : undefined}>
          <img src={v.url} alt={`${s.name}, versão ${v.n}`} draggable={false} />
          {other && (
            <>
              <img className="cpr-before" src={other.url} alt={other.l} draggable={false} style={{ clipPath: `inset(0 ${100 - cut}% 0 0)` }} />
              <span className="cpr-cut" style={{ left: `${cut}%` }}>
                <i>
                  <Icon name="chevronL" size={11} />
                  <Icon name="chevronR" size={11} />
                </i>
              </span>
              <span className="cpr-tag is-l">{other.l}</span>
              <span className="cpr-tag is-r">{other.r}</span>
            </>
          )}
          {bases.length > 0 && (
            <span className="cpr-cmp" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
              {compare && pick ? (
                <>
                  {bases.length > 1 &&
                    bases.map((b) => (
                      <button key={b.label} type="button" className={b.label === vs ? 'is-on' : ''} onClick={() => (setVs(b.label), setCut(50))}>
                        {b.label}
                      </button>
                    ))}
                  <button type="button" aria-label="Parar de comparar" onClick={() => setVs(null)}>
                    <Icon name="x" size={12} />
                  </button>
                </>
              ) : (
                bases.map((b) => (
                    <button key={b.label} type="button" onClick={() => (setVs(b.label), setCut(50))}>
                      <Icon name="layers" size={12} /> comparar com {b.label === 'print' ? 'o print' : 'a cena'}
                    </button>
                  ))
              )}
            </span>
          )}
          <button type="button" className="cpr-zoom" aria-label={big ? 'Fechar a imagem grande' : 'Ver a imagem grande'} onClick={(e) => (e.stopPropagation(), setBig((b) => !b))} onPointerDown={(e) => e.stopPropagation()}>
            <Icon name={big ? 'x' : 'search'} size={15} />
          </button>
          {mark && <span className="cpr-for">prévia para {d.clientFull || 'você'}</span>}
          {!compare &&
            old.map((x, i) => (
              <span key={`o${i}`} className={`cpr-pin is-old ${x.done ? 'is-done' : ''}`} style={{ left: `${x.x * 100}%`, top: `${x.y * 100}%` }} title={x.text}>
                {x.done ? <Icon name="check" size={10} /> : i + 1}
              </span>
            ))}
          {!compare &&
            drafts.map((x, i) => (
              <span key={x.id} className="cpr-pin" style={{ left: `${x.x * 100}%`, top: `${x.y * 100}%` }} onClick={(e) => (e.stopPropagation(), setEditing(x.id))}>
                {old.length + i + 1}
              </span>
            ))}
        </div>
        )
        if (!big) return el
        // imagem grande: quase a tela toda, por cima do painel (comparar, marcar e marca d'água continuam)
        return (
          <>
            <div className="cpr-shot-ph" style={v.w && v.h ? { aspectRatio: `${v.w} / ${v.h}` } : undefined} />
            {createPortal(
              <div className="cpr-big" onClick={() => setBig(false)} style={{ ['--cp-accent' as string]: d.colors?.accent || d.accent || '#a88a80' }}>
                <div className="cpr-big-in" onClick={(e) => e.stopPropagation()} style={{ ['--ar' as string]: v.w && v.h ? v.w / v.h : 1.5 }}>
                  {el}
                </div>
              </div>,
              document.body,
            )}
          </>
        )
      })()}
      {compare && (
        <p className="cpr-tip">
          Arraste na imagem para comparar.
          {canMark && (
            <button type="button" className="link" onClick={() => setVs(null)}>
              marcar ajustes
            </button>
          )}
        </p>
      )}

      <div className="cpr-bar">
        {s.versions.length > 1 &&
          s.versions.map((x) => (
            <button key={x.n} className={`cpr-v ${x.n === v.n ? 'is-on' : ''}`} onClick={() => (setN(x.n), setVs(null), setSent(readSent(sentKey(token, s.id, x.n))))}>
              v{x.n}
            </button>
          ))}
        <span className="cpr-grow" />
        {prev && (
          <button className={`cpr-v ${vs === 'prev' ? 'is-on' : ''}`} onClick={() => (setVs((c) => (c === 'prev' ? null : 'prev')), setCut(50))}>
            <Icon name="layers" size={12} /> comparar com v{prev.n}
          </button>
        )}
      </div>

      {old.length > 0 && !compare && (
        <ol className="cpr-list is-old">
          {old.map((x, i) => (
            <li key={i} className={x.done ? 'is-done' : ''}>
              <b>{x.done ? <Icon name="check" size={11} /> : i + 1}</b> {x.text} {x.done && <em>resolvido</em>}
            </li>
          ))}
        </ol>
      )}

      {canMark && (
        <>
          {drafts.length > 0 && (
            <ol className="cpr-list" start={old.length + 1}>
              {drafts.map((x, i) => (
                <li key={x.id}>
                  <b>{old.length + i + 1}</b>
                  <input
                    autoFocus={editing === x.id}
                    value={x.text}
                    onChange={(e) => setDrafts((ds) => ds.map((y) => (y.id === x.id ? { ...y, text: e.target.value } : y)))}
                    placeholder="O que ajustar aqui? (ex.: madeira mais clara)"
                  />
                  <button className="cpr-x" onClick={() => setDrafts((ds) => ds.filter((y) => y.id !== x.id))} aria-label="Tirar ponto">
                    <Icon name="x" size={13} />
                  </button>
                </li>
              ))}
            </ol>
          )}
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Comentário geral (opcional)" spellCheck lang="pt-BR" />
          {state === 'erro' && <p className="bf-error">Não foi agora. Tente de novo em instantes.</p>}
          <div className="cpr-actions">
            <button className="btn primary" disabled={state === 'busy'} onClick={() => void send(true)}>
              <Icon name="check" size={15} /> aprovar esta {one}
            </button>
            <button className="btn" disabled={state === 'busy' || (!drafts.some((x) => x.text.trim()) && !note.trim())} onClick={() => void send(false)}>
              <Icon name="pen" size={15} /> pedir ajustes{drafts.filter((x) => x.text.trim()).length ? ` (${drafts.filter((x) => x.text.trim()).length})` : ''}
            </button>
          </div>
          {stage === 'cenas' && (
            <button className="link cpr-drop" disabled={state === 'busy'} onClick={() => void send(false, true)}>
              não quero esta cena
            </button>
          )}
          {drafts.length === 0 && <p className="cpr-tip">Dica: toque no ponto da {one} que quer mudar.</p>}
        </>
      )}
      {sent && isLast && !approved && (
        <p className="pn-sent">
          <Icon name="check" size={16} /> {sent.drop ? `Combinado: esta ${one} fica de fora.` : sent.ok ? 'Aprovada. Obrigada!' : `Ajustes enviados. ${d.owner || d.studio} vai preparar a próxima versão.`}
        </p>
      )}
    </article>
  )
}
