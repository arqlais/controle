import { hojeLocal } from '../hoje'
import { useEffect, useMemo, useState } from 'react'
import qrcode from 'qrcode-generator'
import { pixPayload } from '../pix'
import { serviceTerms, signalOf, TERMOS_VERSAO } from '../serviceTerms'
import { isRdlBrand } from '../rdl'
import { BASE_SETTINGS } from '../baseSettings'
import { applyCustomFont } from '../theme'
import { money, whatsappLink, PRAZO_NOTA, today } from '../utils'
import { avisar } from '../avisarEnvio'
import { readShortCode } from '../linkPack'
import type { ProposalPayload } from '../proposalLink'
import type { Client, Settings } from '../types'
import { Icon } from './Icon'
import { DocScale, usePdf } from './Print'
import { QuoteDoc } from './Docs'
import { PAGE } from './docs/DocPage'

/* Proposta pelo link: a cliente vê a proposta, escolhe a opção e aprova. Sem conta.
   Fechamento "termos" (padrão): aprova aceitando os termos do serviço e já paga o sinal por Pix;
   quem mandou confere o Pix e confirma, e o projeto começa. "contrato": o contrato vem depois, para assinar. */

const fmt = (iso?: string) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '')
const DONE = 'propostas-aprovadas'
type Done = { at: string; label?: string; total?: number; pago?: string }
const doneHere = (token: string): Done | null => {
  try {
    return (JSON.parse(localStorage.getItem(DONE) || '{}') as Record<string, Done>)[token] ?? null
  } catch {
    return null
  }
}
const markDone = (token: string, patch: Partial<Done>) => {
  try {
    const all = JSON.parse(localStorage.getItem(DONE) || '{}') as Record<string, Done>
    all[token] = { ...all[token], at: all[token]?.at ?? new Date().toISOString(), ...patch }
    localStorage.setItem(DONE, JSON.stringify(all))
  } catch {
    /* navegador sem espaço: a aprovação já foi enviada */
  }
}

export function ProposalPublic({ id, data, preview }: { id: string; data?: ProposalPayload; preview?: boolean }) {
  const [d, setD] = useState<ProposalPayload | null | undefined>(data)
  const [owner, setOwner] = useState('')
  useEffect(() => {
    if (data) return setD(data)
    import('../proposalLink').then(({ loadProposal }) => loadProposal(id)).then(
      (r) => {
        setD(r?.data ?? null)
        setOwner(r?.userId ?? '')
      },
      () => setD(null),
    )
  }, [id, data])
  // a aba do navegador mostra o nome do estúdio (não "planê")
  useEffect(() => {
    if (preview || !d?.studio) return
    document.title = `${d.studio.replace(/(^|\s)(\p{L})/gu, (_m, sp: string, l: string) => sp + l.toUpperCase())} · proposta`
  }, [d?.studio, preview])
  // as fontes da página são as de quem mandou (links antigos não traziam: vale a do título da folha)
  const titulo = d?.s.displayFont || d?.s.proposal?.serif || BASE_SETTINGS.displayFont
  const texto = d?.s.bodyFont || 'Poppins'
  useEffect(() => {
    if (preview || !d) return
    applyCustomFont({ customFont: d.s.customFont ?? '', customBodyFont: d.s.customBodyFont ?? '', displayFont: titulo })
  }, [d, preview, titulo])
  const wrap = (children: React.ReactNode) => (
    <div className={`bf-public pn-public pp-public ${preview ? 'is-preview' : ''}`} style={{ ['--bf-accent' as string]: d?.accent || '#a88a80', ['--font-display' as string]: `'${titulo}', 'Cormorant Garamond', Georgia, serif`, ['--font-body' as string]: `'${texto}', 'Poppins', system-ui, sans-serif` }}>
      <div className="bf-card">{children}</div>
      {!isRdlBrand(d?.studio, owner) && (
        <p className="bf-foot">
          <a href="https://useplane.com.br" target="_blank" rel="noreferrer">
            feito com planê · useplane.com.br
          </a>
        </p>
      )}
    </div>
  )
  if (d === undefined) return wrap(<p className="muted">carregando…</p>)
  if (d === null) return wrap(<p>Esta proposta não está mais no ar. Fale com quem te enviou o link.</p>)
  return wrap(<Proposal d={d} owner={owner} preview={preview} token={id} onNovo={setD} />)
}

function Proposal({ d, owner, preview, token, onNovo }: { d: ProposalPayload; owner: string; preview?: boolean; token: string; onNovo?: (d: ProposalPayload) => void }) {
  const s = { ...BASE_SETTINGS, ...d.s } as Settings
  const client = { id: '', name: d.clientFull } as Client
  const pdf = usePdf()
  const key = token.includes('.') ? readShortCode(token)?.id ?? token : token
  const [choice, setChoice] = useState(d.quote.chosenOption && d.choices.some((c) => c.id === d.quote.chosenOption) ? d.quote.chosenOption : d.choices.length === 1 ? d.choices[0].id : '')
  const [name, setName] = useState(d.clientFull)
  const [note, setNote] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'erro' | 'mudou'>('idle')
  // avisa quem mandou que a cliente abriu (uma vez por dia neste navegador; nunca no aparelho de quem mandou)
  useEffect(() => {
    if (preview || !owner) return
    const day = hojeLocal()
    const seenKey = `proposta-vista:${key}:${day}`
    try {
      if (localStorage.getItem(`lais3d-controle-v1:${owner}`) || localStorage.getItem(seenKey)) return
      localStorage.setItem(seenKey, '1')
    } catch {
      /* navegador sem espaço: avisa mesmo assim */
    }
    void avisar({ user: owner, kind: 'visualizou', ref: `${key}|${day}`, cliente: d.clientFull, titulo: `proposta ${d.number}${d.title ? ` · ${d.title}` : ''}`, painel: key, studio: d.studio })
  }, [owner, key, preview, d.clientFull, d.number, d.title, d.studio])
  const [done, setDone] = useState<Done | null>(() => (d.approval ? { ...doneHere(key), at: d.approval.at, label: d.approval.label } : doneHere(key)))
  const closing = d.closing ?? 'aprovar'
  const termos = closing === 'termos'
  const [aceite, setAceite] = useState(false)
  const [email, setEmail] = useState('')
  const [verTermos, setVerTermos] = useState(false)
  const who = d.owner || d.studio
  const expired = !!d.validUntil && d.validUntil < today()
  const picked = d.choices.find((c) => c.id === choice)
  const total = picked ? picked.total : d.total
  const sinal = signalOf(d.signal ?? { pct: 50 }, total)
  const servico = [d.title || 'Projeto', picked?.label].filter(Boolean).join(' · ')
  const textoTermos = serviceTerms({ studio: d.s.legalName || d.studio, number: d.number, service: servico, total, signal: sinal, rest: d.quote.paymentTerms || '', deadlineDays: d.quote.deadlineDays || 0, revisions: d.quote.revisions || 0 })
  const doc = <QuoteDoc s={s} client={client} quote={d.quote} />
  const file = `Proposta ${d.number} - ${d.clientFull || d.studio}.pdf`

  const approve = async () => {
    if (d.choices.length && !picked) return
    if (name.trim().length < 2) return
    if (termos && !aceite) return
    const feito: Done = { at: new Date().toISOString(), label: picked?.label, total }
    if (preview) {
      setDone(feito)
      return
    }
    setState('busy')
    // a página podia estar aberta desde antes de uma mudança: confere o valor antes de aprovar
    const { loadProposal } = await import('../proposalLink')
    const novo = (await loadProposal(token).catch(() => null))?.data
    if (novo && (novo.total !== d.total || JSON.stringify(novo.choices) !== JSON.stringify(d.choices) || (!novo.open && !novo.approval))) {
      onNovo?.(novo)
      return setState('mudou')
    }
    const mail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? email.trim() : ''
    const ok = await avisar({
      user: owner,
      kind: 'aprovacao',
      ref: key,
      cliente: name.trim(),
      titulo: `proposta ${d.number}${d.title ? ` · ${d.title}` : ''}`,
      texto: [picked?.label, note.trim()].filter(Boolean).join(' · '),
      opcao: choice,
      painel: key,
      studio: d.studio,
      code: JSON.stringify({ total, ...(termos ? { termos: textoTermos, v: TERMOS_VERSAO } : {}) }),
      ...(termos && mail ? { clienteEmail: mail } : {}),
    })
    if (!ok) return setState('erro')
    markDone(key, feito)
    setDone(feito)
    setState('idle')
  }

  return (
    <div className="pp">
      <header className="pp-head">
        {d.logo ? <img className="pp-logo" src={d.logo} alt={d.studio} /> : <b className="pp-studio">{d.studio}</b>}
        <span className="pp-kick">proposta {d.number}</span>
        <h1>
          {d.client ? `${d.client}, ` : ''}
          <em>sua proposta</em>
        </h1>
        <p className="muted">
          {d.title ? `${d.title} · ` : ''}
          {d.choices.length ? `${d.choices.length} ${d.quote.combo ? 'propostas' : 'opções'} para você escolher` : money(d.total)}
          {d.validUntil ? ` · válida até ${fmt(d.validUntil)}` : ''}
        </p>
      </header>

      <div className="pp-doc">
        <DocScale width={d.slides ? PAGE.slide[0] : PAGE.a4[0]}>{doc}</DocScale>
      </div>
      <div className="row gap-s wrap pp-tools">
        <button className="btn" disabled={pdf.busy} onClick={() => (d.slides ? pdf.downloadSlides(doc, file) : pdf.download(doc, file))}>
          <Icon name="download" size={15} /> {pdf.busy ? 'gerando…' : 'baixar PDF'}
        </button>
        {d.phone && (
          <a className="btn" href={whatsappLink(d.phone, `Oi! Estou vendo a proposta ${d.number} e tenho uma dúvida.`)} target="_blank" rel="noreferrer">
            <Icon name="whatsapp" size={15} /> tirar uma dúvida
          </a>
        )}
      </div>

      <section className="bf-block pp-approve" id="aprovar">
        {done ? (
          <>
          <div className="pp-done">
            <span className="pp-done-ico">
              <Icon name="check" size={22} />
            </span>
            <div>
              <h2>{d.signalPaid ? 'tudo certo, projeto começando' : 'proposta aprovada'}</h2>
              <p>
                {done.label ? `${done.label} · ` : ''}em {fmt(done.at)}.{' '}
                {d.signalPaid
                  ? `${who} confirmou o pagamento e o trabalho já está na agenda.`
                  : closing === 'contrato'
                    ? `${who} vai te mandar o contrato para assinar pelo link. Depois da assinatura, vem o pagamento do sinal.`
                    : termos && d.pix
                      ? done.pago
                        ? 'Os termos do serviço foram aceitos e o aviso do Pix do sinal foi enviado.'
                        : 'Os termos do serviço foram aceitos. Falta só o sinal para começar:'
                      : `${who} já recebeu o aviso e vai te chamar para combinar os próximos passos.`}
              </p>
            </div>
          </div>
          {termos && d.pix && !d.signalPaid && <PagarSinal d={d} owner={owner} token={key} preview={preview} sinal={signalOf(d.signal ?? { pct: 50 }, done.total ?? (d.choices.find((c) => c.id === d.approval?.option)?.total ?? d.total))} pago={done.pago} onPago={(at) => setDone({ ...done, pago: at })} who={who} />}
          </>
        ) : !d.open && !d.approval ? (
          <p className="muted">Esta proposta não está mais aberta para aprovação. Qualquer dúvida, fale com {who}.</p>
        ) : (
          <>
            <h2>aprovar a proposta</h2>
            {expired && <p className="pf-note is-warn">A validade desta proposta passou ({fmt(d.validUntil)}). Você ainda pode aprovar; {who} confirma os valores com você.</p>}
            {d.choices.length > 0 && (
              <div className="pp-choices" role="radiogroup" aria-label="Escolha a opção">
                {d.choices.map((c) => (
                  <label key={c.id} className={`pp-choice ${choice === c.id ? 'is-on' : ''}`}>
                    <input type="radio" name="opcao" checked={choice === c.id} onChange={() => setChoice(c.id)} />
                    <span className="grow">{c.label}</span>
                    <b>{money(c.total)}</b>
                  </label>
                ))}
              </div>
            )}
            <label className="pp-field">
              <span>seu nome</span>
              <input value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" placeholder="nome completo" />
            </label>
            <label className="pp-field">
              <span>quer dizer algo? (opcional)</span>
              <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Ex.: podemos começar na semana que vem?" spellCheck lang="pt-BR" />
            </label>
            {termos && (
              <div className="pp-terms">
                <div className="pp-terms-head">
                  <b>termos do serviço</b>
                  <button type="button" className="link small" onClick={() => setVerTermos((v) => !v)}>
                    {verTermos ? 'recolher' : 'ler os termos'}
                  </button>
                </div>
                <p className="muted small">
                  {sinal.label === 'pagamento integral' ? 'Pagamento' : 'Sinal'} de <b>{money(sinal.amount)}</b> por Pix para começar · {d.quote.revisions > 0 ? `${d.quote.revisions} rodada${d.quote.revisions > 1 ? 's' : ''} de ajustes` : 'sem rodadas de ajuste incluídas'}
                  {d.quote.deadlineDays > 0 ? ` · prazo de ${d.quote.deadlineDays} dias úteis` : ''}
                </p>
                <p className="muted small">{PRAZO_NOTA}</p>
                {verTermos && <div className="pp-terms-text">{textoTermos.split('\n').map((l) => <p key={l.slice(0, 12)}>{l}</p>)}</div>}
                <label className="pp-check">
                  <input type="checkbox" checked={aceite} onChange={(e) => setAceite(e.target.checked)} />
                  <span>Li e aceito os termos do serviço</span>
                </label>
                <label className="pp-field">
                  <span>seu e-mail, para receber a cópia dos termos (opcional)</span>
                  <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" inputMode="email" placeholder="voce@email.com" />
                </label>
              </div>
            )}
            {state === 'mudou' && <p className="bf-error">Esta proposta foi atualizada agora há pouco. Confira o valor novo e aprove de novo.</p>}
            {state === 'erro' && <p className="bf-error">Não foi agora. Tente de novo ou fale pelo WhatsApp.</p>}
            <button className="btn primary block pp-go" disabled={state === 'busy' || (d.choices.length > 0 && !picked) || name.trim().length < 2 || (termos && !aceite)} onClick={() => void approve()}>
              <Icon name="check" size={16} /> {state === 'busy' ? 'enviando…' : termos ? 'aceitar e aprovar' : 'aprovar'}
              {state !== 'busy' && (picked || !d.choices.length) && <span className="pp-go-val"> · {money(picked ? picked.total : d.total)}</span>}
            </button>
            <p className="muted small">
              {termos
                ? `Aprovar avisa ${who} na hora.${d.pix ? ' Em seguida aparece o Pix do sinal para começar.' : ''}`
                : closing === 'contrato'
                  ? `Aprovar avisa ${who} na hora. O contrato chega em seguida, para assinar pelo link.`
                  : `Aprovar avisa ${who} na hora. Pagamento, prazo e contrato são combinados em seguida.`}
            </p>
            {!termos && <p className="muted small">{PRAZO_NOTA}</p>}
          </>
        )}
      </section>
      {pdf.portal}
    </div>
  )
}

/** Pix do sinal, depois de aprovar: QR Code, copia e cola e o aviso "já paguei" (quem mandou confere e confirma). */
function PagarSinal({ d, owner, token, preview, sinal, pago, onPago, who }: { d: ProposalPayload; owner: string; token: string; preview?: boolean; sinal: { amount: number; label: string }; pago?: string; onPago: (at: string) => void; who: string }) {
  const [copied, setCopied] = useState('')
  const [state, setState] = useState<'idle' | 'busy' | 'erro'>('idle')
  const pix = d.pix!
  const code = useMemo(() => pixPayload({ key: pix.key, name: pix.name || d.studio || 'RECEBEDOR', city: pix.city || 'BRASIL', amount: sinal.amount, message: `Proposta ${d.number}`.replace(/[^A-Za-z0-9 ]/g, '') }), [pix, d.studio, d.number, sinal.amount])
  const qr = useMemo(() => {
    const q = qrcode(0, 'M')
    q.addData(code)
    q.make()
    return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true })
  }, [code])
  const copy = (text: string, what: string) =>
    navigator.clipboard
      ?.writeText(text)
      .then(() => setCopied(what))
      .catch(() => setCopied(''))
  const avisarPago = async () => {
    const at = new Date().toISOString()
    if (preview) return onPago(at)
    setState('busy')
    const ok = await avisar({ user: owner, kind: 'pagamento', ref: token, cliente: d.clientFull, titulo: `sinal da proposta ${d.number}${d.title ? ` · ${d.title}` : ''}`, texto: `${sinal.label}: ${money(sinal.amount)} por Pix`, painel: token, studio: d.studio })
    if (!ok) return setState('erro')
    markDone(token, { pago: at })
    onPago(at)
    setState('idle')
  }
  if (pago)
    return (
      <p className="pp-paid">
        {who} confere o Pix no banco e confirma o início do projeto. A confirmação aparece aqui, neste mesmo link.
      </p>
    )
  return (
    <div className="pn-pix pp-pix">
      <p>
        <b>{sinal.label === 'pagamento integral' ? 'pagamento' : sinal.label}: {money(sinal.amount)}</b>
      </p>
      <span className="pn-pix-qr" dangerouslySetInnerHTML={{ __html: qr }} />
      <button type="button" className="btn primary block" onClick={() => copy(code, 'codigo')}>
        <Icon name={copied === 'codigo' ? 'check' : 'copy'} size={15} /> {copied === 'codigo' ? 'código copiado' : 'copiar código Pix'}
      </button>
      <small className="muted">No app do banco: Pix → copia e cola (ou leia o QR Code). O valor já vem preenchido.</small>
      <p className="pn-pix-key">
        ou pela chave: <b>{pix.key}</b>{' '}
        <button type="button" className="link small" onClick={() => copy(pix.key, 'chave')}>
          {copied === 'chave' ? 'copiada' : 'copiar chave'}
        </button>
      </p>
      {state === 'erro' && <p className="bf-error">Não foi agora. Tente de novo ou avise pelo WhatsApp.</p>}
      <button type="button" className="btn block" disabled={state === 'busy'} onClick={() => void avisarPago()}>
        <Icon name="check" size={15} /> {state === 'busy' ? 'enviando…' : 'já fiz o Pix'}
      </button>
    </div>
  )
}
