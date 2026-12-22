import { useCallback, useEffect, useRef, useState } from 'react'
import { Modal } from './ui'
import { Icon } from './Icon'
import { toast } from './dialog'
import { useStore } from '../store'
import { panelLink } from '../clientPanel'
import { currentEvent, EVENT_LABEL, emailsDoPainel, panelEvents, sendPanelMail, type EmailEnviado } from '../panelUpdates'
import { money } from '../utils'
import type { Client } from '../types'

/* E-mails do painel: para qual endereço vão, o que já foi enviado (com dia e hora) e mandar ou reenviar o do momento. */
export function EmailsCliente({ c, projeto, onClose }: { c: Client; projeto?: string; onClose: () => void }) {
  const { data, upsert, userId } = useStore()
  const pn = c.panel!
  const atual = useRef(c)
  atual.current = c
  const to = pn.notifyEmail
  const [lista, setLista] = useState<EmailEnviado[] | null | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const ler = useCallback(() => emailsDoPainel(pn.token).then(setLista), [pn.token])
  useEffect(() => void ler(), [ler])
  const nomeDe = (key: string) => data.projects.find((p) => p.id === key.split(':')[1])?.title
  const ev = currentEvent(panelEvents(data, c).filter((x) => !projeto || x.project.id === projeto))
  const conferindo = ev?.kind === 'saldo' && ev.project.payments.some((x) => x.claimedAt && !x.paidDate)
  const ja = !!ev && !!lista?.some((x) => x.key === ev.key)
  const mandar = async () => {
    if (!ev || !to) return
    setBusy(true)
    const ok = await sendPanelMail({
      to,
      painel: pn.token,
      evento: ev.kind,
      ref: `${ev.key}|${to}|${Date.now().toString(36)}`,
      nome: c.name,
      studio: data.settings.brandName || data.settings.ownerName || '',
      titulo: ev.project.title,
      valor: ev.amount,
      link: panelLink(userId, pn.token, pn.short),
      avaliar: ev.avaliar,
    }).catch(() => false)
    setBusy(false)
    if (!ok) return toast('O e-mail não saiu agora. Tente de novo ou mande pelo WhatsApp.')
    const ja = atual.current
    if (ja.panel && !(ja.panel.mailed ?? []).includes(ev.key)) upsert('clients', { ...ja, panel: { ...ja.panel, mailed: [...(ja.panel.mailed ?? []), ev.key] } })
    toast(`E-mail enviado para ${to}`)
    void ler()
  }
  return (
    <Modal title={`e-mails de ${c.name.split(' ')[0]}`} onClose={onClose}>
      <div className="pnl-mails">
        <div className="pnl-mail-para">
          <Icon name="mail" size={16} />
          <span>
            <small>vão para</small>
            <b>{to || 'nenhum e-mail cadastrado no painel'}</b>
          </span>
        </div>
        {!to && <p className="muted small">O e-mail é cadastrado quando a pessoa entra no painel. Enquanto isso, mande pelo WhatsApp.</p>}
        {to && ev && (
          <div className="pnl-mail-agora">
            <span>
              <small>{EVENT_LABEL[ev.kind]}</small>
              <b>
                {ev.project.title}
                {ev.amount ? ` · ${money(ev.amount)}` : ''}
              </b>
            </span>
            {conferindo ? (
              <small className="muted">Já avisou que pagou: confira e confirme antes de cobrar de novo.</small>
            ) : (
              <button type="button" className="btn primary" disabled={busy || lista === undefined} onClick={() => void mandar()}>
                <Icon name="mail" size={15} /> {busy ? 'enviando…' : ja ? 'mandar de novo' : 'mandar por e-mail'}
              </button>
            )}
          </div>
        )}
        <h3>já enviados</h3>
        {lista === undefined ? (
          <p className="muted small">carregando…</p>
        ) : lista === null ? (
          <p className="muted small">Não deu para abrir a lista agora.</p>
        ) : !lista.length ? (
          <p className="muted small">Nenhum e-mail enviado ainda.</p>
        ) : (
          <ul>
            {lista.map((x) => (
              <li key={`${x.key}${x.at}`}>
                <Icon name="check" size={14} />
                <span>
                  <b>{EVENT_LABEL[x.evento]}</b>
                  <small>{[nomeDe(x.key), x.para].filter(Boolean).join(' · ')}</small>
                </span>
                <time>{new Date(x.at).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</time>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  )
}
