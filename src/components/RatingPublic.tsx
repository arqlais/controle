import { useEffect, useState, type FormEvent } from 'react'
import { CLOUD, readPublicFile } from '../cloud'
import { avisar } from '../avisar'
import { GERAL, RATING_FILE, readRatingLink, type RatingFeedback } from '../rating'
import { uid } from '../utils'
import { Icon } from './Icon'

/* Página pública de avaliação (#/avalie/…): o cliente dá as estrelas, escreve e escolhe se pode aparecer
   no portfólio. Chega como aviso na planê e entra sozinha na demanda. */

const sentKey = (p: string) => `avaliacao-enviada:${p}`

export function RatingPublic({ code }: { code: string }) {
  const d = readRatingLink(code)
  const wrap = (children: React.ReactNode) => (
    <div className="bf-public sp-public rt-public" style={{ ['--bf-accent' as string]: '#ab8e86' }}>
      <div className="bf-card">{children}</div>
      <p className="bf-foot">
        <a href="https://useplane.com.br" target="_blank" rel="noreferrer">
          feito com planê · useplane.com.br
        </a>
      </p>
    </div>
  )
  if (!d) return wrap(<p>Este link de avaliação não está completo. Peça um novo para quem te mandou.</p>)
  return wrap(<Form d={d} />)
}

function Form({ d }: { d: NonNullable<ReturnType<typeof readRatingLink>> }) {
  const already = (() => {
    try {
      return !!localStorage.getItem(sentKey(d.p))
    } catch {
      return false
    }
  })()
  const [stars, setStars] = useState(5)
  const [text, setText] = useState('')
  const [name, setName] = useState(d.n || '')
  const [role, setRole] = useState('')
  const geral = d.p === GERAL
  const [servico, setServico] = useState('')
  const [sug, setSug] = useState('')
  const [pode, setPode] = useState(true)
  const [trap, setTrap] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'ok' | 'erro'>(already ? 'ok' : 'idle')
  const [error, setError] = useState('')
  const [estudio, setEstudio] = useState(d.e || '')
  useEffect(() => {
    if (d.e || !d.userId || !CLOUD) return
    readPublicFile<{ e?: string }>(d.userId, RATING_FILE).then((f) => f?.e && setEstudio(f.e))
  }, [d.e, d.userId])
  const who = estudio || 'a profissional'

  const send = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (trap) return setState('ok')
    if (!name.trim()) return setError('Coloque seu nome.')
    if (text.trim().length < 8) return setError('Escreve um pouquinho sobre como foi o trabalho.')
    setState('busy')
    const fb: RatingFeedback = { p: d.p, stars, role: role.trim(), pode, ...(geral && servico.trim() ? { s: servico.trim() } : {}), ...(sug.trim() ? { m: sug.trim().slice(0, 1200) } : {}) }
    const ok = await avisar({ user: d.userId, kind: 'avaliacao', ref: `${d.p}-${uid()}`, cliente: name.trim(), titulo: d.s || servico.trim(), texto: text.trim(), code: JSON.stringify(fb), studio: estudio })
    if (ok) {
      try {
        localStorage.setItem(sentKey(d.p), '1')
      } catch {
        /* ok */
      }
    }
    setState(ok ? 'ok' : 'erro')
  }

  if (state === 'ok')
    return (
      <div className="sp-done">
        <Icon name="heart" size={20} />
        <div>
          <b>Obrigada pela avaliação!</b>
          <p className="muted small">{who} já recebeu. Faz toda a diferença.</p>
        </div>
      </div>
    )

  return (
    <form className="sp-form rt-form" onSubmit={send}>
      <p className="rt-eyebrow">avaliação</p>
      <h1 className="rt-title">Como foi trabalhar com {who}?</h1>
      {d.s && (
        <p className="muted small">
          serviço: <b>{d.s}</b>
        </p>
      )}
      <div className="rt-stars" role="radiogroup" aria-label="Nota">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} estrela${n > 1 ? 's' : ''}`} className={n <= stars ? 'is-on' : ''} onClick={() => setStars(n)}>
            ★
          </button>
        ))}
      </div>
      <label className="sp-field">
        <span>Avaliação geral</span>
        <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="Como foi o trabalho? Qualidade, prazo, atendimento…" maxLength={1200} />
      </label>
      <label className="sp-field">
        <span>Sugestão de melhoria (opcional)</span>
        <textarea rows={3} value={sug} onChange={(e) => setSug(e.target.value)} placeholder="O que poderia ter sido ainda melhor?" maxLength={1200} />
        <small className="rt-private">
          <Icon name="lock" size={12} /> só {who} vê esta parte. Ela não aparece no portfólio.
        </small>
      </label>
      {geral && (
        <label className="sp-field">
          <span>Qual foi o serviço? (opcional)</span>
          <input value={servico} onChange={(e) => setServico(e.target.value)} placeholder="render, detalhamento, modelagem…" maxLength={80} />
        </label>
      )}
      <div className="sp-2">
        <label className="sp-field">
          <span>Seu nome</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </label>
        <label className="sp-field">
          <span>Você é (opcional)</span>
          <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="arquiteta, estudante…" />
        </label>
      </div>
      <label className="rt-check">
        <input type="checkbox" checked={pode} onChange={(e) => setPode(e.target.checked)} />
        <span>Pode mostrar a avaliação geral e as estrelas no portfólio (com o sobrenome abreviado)</span>
      </label>
      <input className="sp-trap" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} aria-hidden="true" />
      {error && <p className="sp-error">{error}</p>}
      {state === 'erro' && <p className="sp-error">Não foi agora. Confira a internet e tente de novo.</p>}
      <button className="btn primary" disabled={state === 'busy'}>
        {state === 'busy' ? 'enviando…' : 'enviar avaliação'}
      </button>
    </form>
  )
}
