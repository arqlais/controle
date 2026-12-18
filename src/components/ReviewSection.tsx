import { useRef, useState } from 'react'
import { useStore } from '../store'
import { useAccess } from '../access'
import { go } from '../router'
import { panelLink } from '../clientPanel'
import { lastVersion, removeReviewVersion, REVIEW_DAYS, REVIEW_STATUS, reviewDue, reviewLate, uploadReviewVersion } from '../review'
import { PAL } from '../palette'
import { Icon } from './Icon'
import { Badge, Section } from './ui'
import { askDelete, toast } from './dialog'
import type { Client, Project, ReviewScene } from '../types'
import { fmtDate, today, uid, whatsappLink } from '../utils'

/* Imagens para aprovação, dentro da demanda: cada cena com as versões enviadas.
   O cliente vê na página dele, marca pontos com comentário e aprova; a resposta volta sozinha para cá. */

const COLOR: Record<ReviewScene['status'], string> = { enviada: PAL.warn, ajustes: PAL.bad, aprovada: PAL.good }

export function ReviewSection({ p, client, save }: { p: Project; client?: Client; save: (patch: Partial<Project>) => void }) {
  const { userId } = useStore()
  const { has } = useAccess()
  const scenes = p.review ?? []
  const [name, setName] = useState('')
  const [adding, setAdding] = useState(false)
  const panelOn = !!client?.panel?.enabled
  // link que já abre a página do cliente nas imagens
  const link = panelOn ? `${panelLink(userId, client!.panel!.token)}?ver=imagens` : ''
  const approved = scenes.filter((s) => s.status === 'aprovada').length

  const setScenes = (next: ReviewScene[], extraRevision = false) => save({ review: next, ...(extraRevision ? { revisionsUsed: (p.revisionsUsed ?? 0) + 1 } : {}) })
  const first = () => (client ? `, ${client.name.split(' ')[0]}` : '')
  const pendentes = scenes.filter((s) => s.status === 'enviada' && s.versions.length)
  const prazo = pendentes.map((s) => s.due).filter(Boolean).sort()[0]
  const lembrete = (s: ReviewScene) =>
    `Oi${first()}! Passando para lembrar da imagem “${s.name}” de “${p.title}”, que está esperando a sua resposta${s.due ? ` (o prazo era ${fmtDate(s.due)})` : ''}. É rapidinho: toque na imagem para marcar o que quer ajustar, ou aprove por lá. Assim a gente segue com o projeto no prazo: ${link}`
  const addScene = () => {
    const n = name.trim() || `Cena ${scenes.length + 1}`
    setScenes([...scenes, { id: uid(), name: n, versions: [], status: 'enviada' }])
    setName('')
    setAdding(false)
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      toast('Link copiado')
    } catch {
      toast('Não deu para copiar agora')
    }
  }
  const msg = `Oi${first()}! As imagens de “${p.title}” estão prontas para você ver. Toque na imagem para marcar o que quer ajustar, ou aprove por lá${prazo ? `, até ${fmtDate(prazo)}` : ''}. Os ajustes ficam registrados certinho e o projeto segue no prazo: ${link}`

  if (!has('portal')) return null
  return (
    <Section
      title={`Imagens para aprovação${scenes.length ? ` · ${approved}/${scenes.length}` : ''}`}
      hint={`Envie as versões de cada cena. O cliente abre a página dele, toca na imagem para marcar o que quer ajustar e aprova. Cada versão enviada tem ${REVIEW_DAYS} dias úteis para resposta (dá para mudar a data). Pedir ajustes conta uma revisão, uma vez por versão.`}
      action={
        <button className="btn small ghost" onClick={() => setAdding(true)}>
          <Icon name="plus" size={14} /> Cena
        </button>
      }
    >
      {!panelOn ? (
        <p className="small muted rv-note">
          <Icon name="link" size={14} /> As imagens aparecem na página do cliente.{' '}
          {client && (
            <button className="link" onClick={() => go(`clientes/${client.id}`)}>
              ativar a página de {client.name.split(' ')[0]}
            </button>
          )}
        </p>
      ) : (
        scenes.some((s) => s.versions.length) && (
          <div className="row gap-s wrap rv-share">
            <button className="btn small ghost" onClick={() => void copy()}>
              <Icon name="copy" size={14} /> Copiar link
            </button>
            {client?.phone && (
              <a className="btn small ghost" href={whatsappLink(client.phone, msg)} target="_blank" rel="noreferrer">
                <Icon name="whatsapp" size={14} /> Mandar no WhatsApp
              </a>
            )}
          </div>
        )
      )}

      {adding && (
        <div className="row gap-s rv-add">
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addScene()} placeholder={`Nome da cena (ex.: sala · vista 1)`} />
          <button className="btn small primary" onClick={addScene}>
            Criar
          </button>
          <button className="btn small ghost" onClick={() => setAdding(false)}>
            Cancelar
          </button>
        </div>
      )}

      {scenes.length === 0 && !adding ? (
        <p className="muted small">Nenhuma cena ainda. Crie uma cena (ex.: “sala · vista 1”) e envie a primeira versão do render.</p>
      ) : (
        <div className="rv-list">
          {scenes.map((s) => (
            <SceneCard
              key={s.id}
              s={s}
              userId={userId}
              onChange={(next, rev) => setScenes(scenes.map((x) => (x.id === s.id ? next : x)), rev)}
              remind={panelOn && client?.phone ? whatsappLink(client.phone, lembrete(s)) : undefined}
              onDelete={async () => {
                if (!(await askDelete(`a cena “${s.name}”${s.versions.length ? ` e as ${s.versions.length} versões` : ''}`))) return
                for (const v of s.versions) await removeReviewVersion(userId, v)
                setScenes(scenes.filter((x) => x.id !== s.id))
              }}
            />
          ))}
        </div>
      )}
    </Section>
  )
}

function SceneCard({ s, userId, onChange, onDelete, remind }: { s: ReviewScene; userId: string; onChange: (s: ReviewScene, extraRevision?: boolean) => void; onDelete: () => void; remind?: string }) {
  const last = s.versions.length ? lastVersion(s) : undefined
  const [shown, setShown] = useState<number | null>(null)
  const v = s.versions.find((x) => x.n === shown) ?? last
  const [busy, setBusy] = useState(false)
  const [rename, setRename] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const open = (v?.pins ?? []).filter((x) => !x.done).length
  const late = reviewLate(s)
  // resposta que chegou pelo WhatsApp: registrada aqui, vale como a do site
  const [zap, setZap] = useState<{ ok: boolean; text: string } | null>(null)
  const registrar = () => {
    if (!zap || !last) return
    const text = zap.text.trim()
    if (!zap.ok && !text) return toast('Escreva o que o cliente pediu para ajustar.')
    const at = new Date().toISOString()
    const conta = !zap.ok && !last.counted
    const nota = [last.note, text ? `Pelo WhatsApp: ${text}` : ''].filter(Boolean).join(' · ')
    const versions = s.versions.map((x) => (x.id === last.id ? { ...x, ...(nota ? { note: nota.slice(0, 1000) } : {}), ...(conta ? { counted: true } : {}) } : x))
    onChange(zap.ok ? { ...s, versions, status: 'aprovada', approvedAt: at, approvedVersion: last.n, by: 'pelo WhatsApp', via: 'whatsapp' } : { ...s, versions, status: 'ajustes', via: 'whatsapp' }, conta)
    setZap(null)
    setShown(null)
    toast(zap.ok ? `Aprovação da v${last.n} registrada.` : 'Ajustes registrados.')
  }

  const upload = async (f?: File) => {
    if (!f) return
    setBusy(true)
    try {
      const n = (last?.n ?? 0) + 1
      const nv = await uploadReviewVersion(userId, f, n)
      onChange({ ...s, versions: [...s.versions, nv], status: 'enviada', approvedAt: undefined, approvedVersion: undefined, by: undefined, via: undefined, due: reviewDue(), remindedAt: undefined })
      setShown(null)
      toast(`Versão ${n} enviada · já aparece para o cliente`)
    } catch {
      toast('Não deu para enviar a imagem. Tente de novo.')
    } finally {
      setBusy(false)
      if (file.current) file.current.value = ''
    }
  }
  const togglePin = (pid: string) => v && onChange({ ...s, versions: s.versions.map((x) => (x.id === v.id ? { ...x, pins: (x.pins ?? []).map((y) => (y.id === pid ? { ...y, done: !y.done } : y)) } : x)) })
  const dropVersion = async () => {
    if (!v || !(await askDelete(`a versão ${v.n} de “${s.name}”`))) return
    await removeReviewVersion(userId, v)
    const versions = s.versions.filter((x) => x.id !== v.id)
    onChange({ ...s, versions, ...(s.approvedVersion === v.n ? { status: 'enviada' as const, approvedAt: undefined, approvedVersion: undefined } : {}) })
    setShown(null)
  }

  return (
    <article className="rv-card">
      <header className="rv-head">
        {rename ? (
          <input autoFocus defaultValue={s.name} onBlur={(e) => (onChange({ ...s, name: e.target.value.trim() || s.name }), setRename(false))} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
        ) : (
          <button className="rv-name" onClick={() => setRename(true)} title="Renomear">
            {s.name}
          </button>
        )}
        {s.versions.length > 0 && <Badge color={COLOR[s.status]}>{s.status === 'aprovada' && s.approvedVersion ? `aprovada · v${s.approvedVersion}` : REVIEW_STATUS[s.status]}</Badge>}
        <button className="icon-btn" onClick={onDelete} aria-label="Apagar cena" title="Apagar cena">
          <Icon name="trash" size={14} />
        </button>
      </header>

      {v ? (
        <>
          <figure className="rv-shot">
            <img src={v.url} alt={`${s.name} · versão ${v.n}`} loading="lazy" />
            {(v.pins ?? []).map((x, i) => (
              <span key={x.id} className={`rv-pin ${x.done ? 'is-done' : ''}`} style={{ left: `${x.x * 100}%`, top: `${x.y * 100}%` }} title={x.text}>
                {i + 1}
              </span>
            ))}
          </figure>
          <div className="rv-versions" role="tablist" aria-label="Versões">
            {s.versions.map((x) => (
              <button key={x.id} role="tab" aria-selected={x.id === v.id} className={`rv-v ${x.id === v.id ? 'is-on' : ''}`} onClick={() => setShown(x.n)} title={fmtDate(x.at.slice(0, 10))}>
                v{x.n}
                {(x.pins ?? []).some((y) => !y.done) && <i />}
              </button>
            ))}
            <span className="grow" />
            <button className="link small muted-link" onClick={() => void dropVersion()}>
              apagar v{v.n}
            </button>
          </div>
          {(v.note || (v.pins ?? []).length > 0) && (
            <ol className="rv-pins">
              {v.note && <li className="rv-general">“{v.note}”</li>}
              {(v.pins ?? []).map((x, i) => (
                <li key={x.id} className={x.done ? 'is-done' : ''}>
                  <label>
                    <input type="checkbox" checked={!!x.done} onChange={() => togglePin(x.id)} />
                    <b>{i + 1}</b> {x.text}
                  </label>
                </li>
              ))}
            </ol>
          )}
          {open > 0 && <p className="small muted">{open} ajuste{open > 1 ? 's' : ''} para fazer. Marque conforme resolver e envie a próxima versão.</p>}
          {s.status === 'enviada' && last && (
            <div className="rv-due">
              <label className="small">
                cliente responde até{' '}
                <input type="date" value={s.due ?? ''} min={today()} onChange={(e) => onChange({ ...s, due: e.target.value || undefined })} aria-label="Prazo para o cliente responder" />
              </label>
              {late > 0 && <Badge color={PAL.bad}>{late === 1 ? '1 dia de atraso' : `${late} dias de atraso`}</Badge>}
              {remind && (
                <a className="btn small ghost" href={remind} target="_blank" rel="noreferrer" onClick={() => onChange({ ...s, remindedAt: today() })}>
                  <Icon name="whatsapp" size={14} /> lembrar
                </a>
              )}
              {s.remindedAt && <span className="small muted">lembrado em {fmtDate(s.remindedAt)}</span>}
            </div>
          )}
          {s.via === 'whatsapp' && <p className="small muted">Resposta registrada a partir do WhatsApp.</p>}
          {last && s.status !== 'aprovada' && (
            zap ? (
              <div className="rv-zap">
                <div className="row gap-s wrap">
                  <button className={`btn small ${zap.ok ? 'primary' : 'ghost'}`} onClick={() => setZap({ ...zap, ok: true })}>aprovou a v{last.n}</button>
                  <button className={`btn small ${!zap.ok ? 'primary' : 'ghost'}`} onClick={() => setZap({ ...zap, ok: false })}>pediu ajustes</button>
                </div>
                <textarea rows={3} value={zap.text} onChange={(e) => setZap({ ...zap, text: e.target.value })} placeholder={zap.ok ? 'O que o cliente escreveu (opcional, fica guardado)' : 'O que o cliente pediu para ajustar'} spellCheck lang="pt-BR" />
                <div className="row gap-s">
                  <button className="btn small primary" onClick={registrar}>registrar</button>
                  <button className="btn small ghost" onClick={() => setZap(null)}>cancelar</button>
                </div>
              </div>
            ) : (
              <button className="btn small ghost rv-zap-open" onClick={() => setZap({ ok: true, text: '' })}>
                <Icon name="whatsapp" size={14} /> respondeu pelo WhatsApp
              </button>
            )
          )}
        </>
      ) : (
        <p className="muted small">Envie a primeira versão desta cena.</p>
      )}

      <input ref={file} type="file" accept="image/*" hidden onChange={(e) => void upload(e.target.files?.[0])} />
      <button className="btn small rv-up" disabled={busy} onClick={() => file.current?.click()}>
        <Icon name="upload" size={14} /> {busy ? 'enviando…' : last ? `Enviar versão ${last.n + 1}` : 'Enviar versão 1'}
      </button>
    </article>
  )
}
