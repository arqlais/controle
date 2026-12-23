import { useEffect, useRef, useState } from 'react'
import { avisar } from '../avisarEnvio'
import { readRatingLink, type RatingFeedback } from '../rating'
import { uid, whatsappLink } from '../utils'
import { Icon } from './Icon'
import { Marca } from './Marca'

/* Tela flutuante do painel do cliente quando tudo foi entregue e pago: celebra, recebe as estrelas ali mesmo
   e convida para o próximo projeto. Usa o mesmo envio da página de avaliação (#/avalie/…). */

export type FotoFinal = { url: string; reserva?: string; marca?: { w?: number; h?: number; texto: string } }

const NOTA = ['toque para dar a sua nota', 'poderia ser melhor', 'foi ok', 'foi bom', 'muito bom', 'amei!']
const GOSTOU = ['atendimento', 'qualidade', 'prazo', 'comunicação', 'criatividade', 'detalhes']
const lido = (rate: string) => readRatingLink((rate.split('#').pop() ?? '').replace(/^\/?(avalie|a)\//, ''))
const chave = (p: string) => `avaliacao-enviada:${p}`

/** Este aparelho já mandou a avaliação? (o painel publicado só muda depois que a profissional abre a planê) */
export function jaAvaliouAqui(rate?: string) {
  const r = rate ? lido(rate) : null
  try {
    return !!r && !!localStorage.getItem(chave(r.p))
  } catch {
    return false
  }
}

export function ProjetoFinalizado({
  rate,
  cliente,
  nome,
  studio,
  titulo,
  data,
  fotos,
  phone,
  site,
  soVer,
  onClose,
}: {
  rate: string
  cliente?: string
  nome?: string // nome completo, para assinar a avaliação
  studio?: string
  titulo: string
  data?: string
  fotos: FotoFinal[]
  phone?: string
  site?: string
  soVer?: boolean // dona, prévia e link de teste: mostra tudo, mas não manda nada
  onClose: () => void
}) {
  const [stars, setStars] = useState(0)
  const [gostou, setGostou] = useState<string[]>([])
  const [text, setText] = useState('')
  const [pode, setPode] = useState(true)
  const [envio, setEnvio] = useState<'' | 'busy' | 'ok' | 'erro'>('')
  const caixa = useRef<HTMLDivElement>(null)
  const fechar = useRef(onClose)
  fechar.current = onClose
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    const rolagem = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    caixa.current?.focus({ preventScroll: true })
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return fechar.current()
      if (e.key !== 'Tab' || !caixa.current) return
      const f = [...caixa.current.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], textarea, input')]
      const i = f.indexOf(document.activeElement as HTMLElement)
      if (e.shiftKey ? i <= 0 : i === f.length - 1) {
        e.preventDefault()
        f[e.shiftKey ? f.length - 1 : 0]?.focus()
      }
    }
    window.addEventListener('keydown', k)
    return () => {
      window.removeEventListener('keydown', k)
      document.body.style.overflow = rolagem
      antes?.focus?.({ preventScroll: true })
    }
  }, [])

  const mandar = async () => {
    const r = lido(rate)
    if (!r || !stars || envio === 'busy') return
    if (soVer) return setEnvio('ok')
    setEnvio('busy')
    const fb: RatingFeedback = { p: r.p, stars, pode }
    const texto = [text.trim(), gostou.length ? `destaques: ${gostou.join(', ')}` : ''].filter(Boolean).join('\n\n')
    const ok = await avisar({ user: r.userId, kind: 'avaliacao', ref: `${r.p}-${uid()}`, cliente: nome || cliente || 'Cliente', titulo, texto, code: JSON.stringify(fb), studio })
    if (ok) {
      try {
        localStorage.setItem(chave(r.p), '1')
      } catch {
        /* sem armazenamento: segue */
      }
    }
    setEnvio(ok ? 'ok' : 'erro')
  }
  const portfolio = site ? (/^https?:/.test(site) ? site : `https://${site}`) : ''
  const ok = envio === 'ok'

  return (
    <div className="pf-bg" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className="pf" role="dialog" aria-modal="true" aria-labelledby="pf-t" tabIndex={-1} ref={caixa}>
        <button type="button" className="pf-x" onClick={onClose} aria-label="Fechar">
          <Icon name="x" size={16} />
        </button>
        {fotos.length > 0 && (
          <div className="pf-fotos" aria-hidden="true">
            {fotos.map((f) => (
              <span key={f.url}>
                <img
                  src={f.url}
                  alt=""
                  draggable={false}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const i = e.currentTarget
                    if (f.reserva && i.src !== f.reserva) i.src = f.reserva
                    else if (i.parentElement) i.parentElement.style.display = 'none'
                  }}
                />
                {f.marca && <Marca w={f.marca.w} h={f.marca.h} text={f.marca.texto} />}
              </span>
            ))}
          </div>
        )}
        <div className="pf-corpo">
          <p className="pf-selo">
            <Icon name="check" size={13} /> {ok ? 'avaliação enviada' : 'projeto finalizado'}
          </p>
          <h2 id="pf-t">
            {ok ? 'Obrigada' : 'Ficou pronto'}
            {cliente ? (
              <>
                , <em>{cliente}!</em>
              </>
            ) : (
              '!'
            )}
          </h2>
          <p className="pf-sub">{ok ? 'A sua opinião faz toda a diferença.' : <><span>{titulo}</span>{data && <span>entregue em {data}</span>}</>}</p>

          {!ok && (
            <div className="pf-nota">
              <b>como foi para você?</b>
              <div className="pf-stars" role="group" aria-label="Sua nota">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button key={n} type="button" aria-pressed={stars === n} aria-label={`${n} estrela${n > 1 ? 's' : ''}`} className={n <= stars ? 'is-on' : ''} onClick={() => setStars(n)}>
                    <Icon name="star" size={34} />
                  </button>
                ))}
              </div>
              <small aria-live="polite">{NOTA[stars]}</small>
            </div>
          )}
          {!ok && stars > 0 && (
            <div className="pf-mais">
              <div className="pf-chips" role="group" aria-label="O que mais gostou">
                {GOSTOU.map((g) => (
                  <button key={g} type="button" aria-pressed={gostou.includes(g)} className={gostou.includes(g) ? 'is-on' : ''} onClick={() => setGostou((x) => (x.includes(g) ? x.filter((y) => y !== g) : [...x, g]))}>
                    {g}
                  </button>
                ))}
              </div>
              <textarea rows={3} maxLength={1200} value={text} onChange={(e) => setText(e.target.value)} placeholder="conta como foi (opcional)" aria-label="Conta como foi" />
              <label className="pf-pode">
                <input type="checkbox" checked={pode} onChange={(e) => setPode(e.target.checked)} />
                <span>pode aparecer no portfólio</span>
              </label>
              {envio === 'erro' && <p className="pf-erro">Não foi agora. Confira a internet e tente de novo.</p>}
              <button type="button" className="pf-go" disabled={envio === 'busy'} onClick={() => void mandar()}>
                {envio === 'busy' ? 'enviando…' : 'enviar avaliação'}
              </button>
            </div>
          )}
          {ok && soVer && <p className="pf-teste">modo de teste: nada foi enviado</p>}

          {(ok || !stars) && (phone || portfolio) && (
            <div className="pf-prox">
              <b>vamos para o próximo projeto?</b>
              <div>
                {phone && (
                  <a className={ok ? 'is-cheio' : ''} href={whatsappLink(phone, 'Oi! Meu projeto ficou pronto e quero conversar sobre o próximo.')} target="_blank" rel="noreferrer">
                    <Icon name="whatsapp" size={15} /> novo projeto
                  </a>
                )}
                {portfolio && (
                  <a href={portfolio} target="_blank" rel="noreferrer">
                    <Icon name="image" size={15} /> ver portfólio
                  </a>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
