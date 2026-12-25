import { hojeLocal } from '../hoje'
import { useEffect, useState, type FormEvent } from 'react'
import { CLOUD, readPublicFile } from '../cloud'
import { avisar } from '../avisarEnvio'
import { GERAL, RATING_FILE, RATING_FILE_V2, readRatingLink, type RatingFeedback } from '../rating'
import { uid } from '../utils'
import { Icon } from './Icon'

/* Página pública de avaliação (#/avalie/…): o cliente dá as estrelas, escreve e escolhe se pode aparecer
   no portfólio. Chega como aviso na planê e entra sozinha na demanda. */

type Contato = { whats?: string; insta?: string; site?: string; email?: string }
function Contatos({ c }: { c: Contato }) {
  const site = (c.site || '').replace(/^https?:\/\//, '').replace(/\/$/, '')
  const itens = [
    c.whats && { icon: 'whatsapp', label: '', title: 'WhatsApp', href: `https://wa.me/${c.whats.length <= 11 ? '55' : ''}${c.whats}` },
    c.insta && { icon: 'instagram', label: '', title: `@${c.insta}`, href: `https://instagram.com/${c.insta}` },
    site && { icon: 'link', label: site, title: site, href: `https://${site}` },
    c.email && { icon: 'mail', label: '', title: 'e-mail', href: `mailto:${c.email}` },
  ].filter(Boolean) as { icon: string; label: string; title: string; href: string }[]
  if (!itens.length) return null
  return (
    <nav className="rt-contatos" aria-label="contatos">
      {itens.map((i) => (
        <a key={i.icon} href={i.href} target="_blank" rel="noreferrer" aria-label={i.title} title={i.title} className={i.label ? '' : 'so-icone'}>
          <Icon name={i.icon} size={17} />
          {i.label && <span>{i.label}</span>}
        </a>
      ))}
    </nav>
  )
}
const NOTA = ['', 'poderia ser melhor', 'foi ok', 'foi bom', 'muito bom', 'amei!']
const GOSTOU = ['atendimento', 'qualidade', 'prazo', 'comunicação', 'criatividade', 'detalhes']
const sentKey = (p: string) => `avaliacao-enviada:${p}`

export function RatingPublic({ code }: { code: string }) {
  const d = readRatingLink(code)
  const wrap = (children: React.ReactNode) => (
    <div className="bf-public sp-public rt-public" style={{ ['--bf-accent' as string]: '#ab8e86' }}>
      <div className="rt-card">{children}</div>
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
  const [stars, setStars] = useState(0) // a nota é da pessoa: nada vem marcado
  const [text, setText] = useState('')
  const [name, setName] = useState(d.n || '')
  const [role, setRole] = useState('')
  const geral = d.p === GERAL
  const [servico, setServico] = useState(d.s || '')
  const [sug, setSug] = useState('')
  const [gostou, setGostou] = useState<string[]>([])
  const [pode, setPode] = useState(true)
  const [trap, setTrap] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'ok' | 'erro'>(already ? 'ok' : 'idle')
  const [error, setError] = useState('')
  const [estudio, setEstudio] = useState(d.e || '')
  const [contato, setContato] = useState<Contato>({})
  useEffect(() => {
    if (!d.userId || already || d.p === GERAL) return
    const day = hojeLocal()
    const k = `abriu:${d.p}:${day}`
    try {
      if (localStorage.getItem(k)) return
      localStorage.setItem(k, '1')
    } catch {
      /* segue */
    }
    void avisar({ user: d.userId, kind: 'abriu', ref: `av|${d.p}|${day}`, cliente: d.n || '', titulo: 'avaliacao', painel: d.p })
  }, [d.p, d.userId, d.n, already])
  useEffect(() => {
    if (!d.userId || !CLOUD) return
    type Info = Contato & { e?: string; sv?: Record<string, string> }
    // arquivo novo primeiro (só a versão atual grava nele); o antigo só se o novo ainda não existir
    readPublicFile<Info>(d.userId, RATING_FILE_V2).then((f2) => (f2 ? f2 : readPublicFile<Info>(d.userId, RATING_FILE).then((f1) => (f1 ? { ...f1, sv: undefined } : null)))).then((f) => {
      if (!f) return
      if (f.e && !d.e) setEstudio(f.e)
      const s = f.sv?.[d.p]
      if (s) setServico((v) => v || s)
      setContato(f)
    })
  }, [d.e, d.userId])
  const contatos = (
    <Contatos c={contato} />
  )
  const who = estudio || 'a profissional'

  const send = async (e: FormEvent) => {
    e.preventDefault()
    setError('')
    if (trap) return setState('ok')
    if (!stars) return setError('Toque nas estrelas para dar a sua nota.')
    if (!name.trim()) return setError('Coloque seu nome.')
    if (text.trim().length < 8) return setError('Escreve um pouquinho sobre como foi o trabalho.')
    setState('busy')
    const fb: RatingFeedback = { p: d.p, stars, role: role.trim(), pode, ...(servico.trim() ? { s: servico.trim().slice(0, 80) } : {}), ...(sug.trim() ? { m: sug.trim().slice(0, 1200) } : {}) }
    const ok = await avisar({ user: d.userId, kind: 'avaliacao', ref: `${d.p}-${uid()}`, cliente: name.trim(), titulo: servico.trim() || d.s, texto: gostou.length ? `${text.trim()}\n\ndestaques: ${gostou.join(', ')}` : text.trim(), code: JSON.stringify(fb), studio: estudio })
    if (ok) {
      try {
        localStorage.setItem(sentKey(d.p), '1')
      } catch {
        /* ok */
      }
    }
    setState(ok ? 'ok' : 'erro')
  }

  const hero = (titulo: React.ReactNode, sub: string) => (
    <header className="rt-hero">
      <span className="rt-avatar" aria-hidden="true">
        <Icon name="heart" size={22} />
      </span>
      <p className="rt-eyebrow">avaliação{estudio ? ` · ${estudio}` : ''}</p>
      <h1>{titulo}</h1>
      <p className="rt-sub">{sub}</p>
    </header>
  )

  if (state === 'ok')
    return (
      <div className="rt-wrap">
        {hero(
          <>
            obrigada, <em>de coração</em>
          </>,
          `${who} já recebeu a sua avaliação. faz toda a diferença.`,
        )}
        <div className="rt-done">
          <Icon name="heart" size={22} />
          <span>pode fechar esta página</span>
        </div>
        {contatos}
      </div>
    )

  return (
    <div className="rt-wrap">
      {hero(
        <>
          como foi trabalhar com <em>{estudio || 'a gente'}</em>?
        </>,
        d.s ? `sobre: ${d.s} · leva 1 minutinho` : 'leva 1 minutinho',
      )}
    <form className="rt-form" onSubmit={send}>
      <div className="rt-nota">
      <div className="rt-stars" role="radiogroup" aria-label="Nota">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={stars === n} aria-label={`${n} estrela${n > 1 ? 's' : ''}`} className={n <= stars ? 'is-on' : ''} onClick={() => setStars(n)}>
            ★
          </button>
        ))}
      </div>
      <p className="rt-nota-txt">{NOTA[stars] || 'toque para dar a nota'}</p>
      </div>
      <div className="rt-chips" aria-label="o que mais gostou">
        <span>o que mais gostou?</span>
        {GOSTOU.map((g) => (
          <button key={g} type="button" className={gostou.includes(g) ? 'is-on' : ''} onClick={() => setGostou((x) => (x.includes(g) ? x.filter((y) => y !== g) : [...x, g]))}>
            {g}
          </button>
        ))}
      </div>
      <label className="sp-field">
        <span>conta como foi</span>
        <textarea rows={4} value={text} onChange={(e) => setText(e.target.value)} placeholder="como foi o trabalho, o atendimento, o resultado…" maxLength={1200} />
      </label>
      <label className="sp-field">
        <span>uma sugestão de melhoria <i>(opcional)</i></span>
        <textarea rows={3} value={sug} onChange={(e) => setSug(e.target.value)} placeholder="o que poderia ter sido ainda melhor?" maxLength={1200} />
        <small className="rt-private">
          <Icon name="lock" size={12} /> privado
        </small>
      </label>
      {(
        <label className="sp-field">
          <span>{geral ? <>qual foi o serviço? <i>(opcional)</i></> : <>serviço <i>(pode mudar, se quiser)</i></>}</span>
          <textarea className="rt-servico" rows={servico.length > 30 ? 2 : 1} value={servico} onChange={(e) => setServico(e.target.value.replace(/\n/g, ' '))} placeholder="render, detalhamento, modelagem…" maxLength={80} />
        </label>
      )}
      <div className="sp-2">
        <label className="sp-field">
          <span>seu nome</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </label>
        <label className="sp-field">
          <span>você é <i>(opcional)</i></span>
          <input value={role} onChange={(e) => setRole(e.target.value)} placeholder="arquiteta, estudante…" />
        </label>
      </div>
      <label className="rt-check">
        <input type="checkbox" checked={pode} onChange={(e) => setPode(e.target.checked)} />
        <span>pode mostrar a avaliação e as estrelas no portfólio (com o sobrenome abreviado)</span>
      </label>
      <input className="sp-trap" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} aria-hidden="true" />
      {error && <p className="sp-error">{error}</p>}
      {state === 'erro' && <p className="sp-error">Não foi agora. Confira a internet e tente de novo.</p>}
      <button className="btn primary" disabled={state === 'busy'}>
        <Icon name="heart" size={16} /> {state === 'busy' ? 'enviando…' : 'enviar avaliação'}
      </button>
    </form>
    {contatos}
    </div>
  )
}
