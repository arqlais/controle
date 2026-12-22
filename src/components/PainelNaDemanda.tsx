import { useState } from 'react'
import { Icon } from './Icon'
import { toast } from './dialog'
import { VistoChip } from './Visitas'
import { EmailsCliente } from './EmailsCliente'
import { createPanel, panelMessage } from './ClientPanel'
import { useStore } from '../store'
import { useAccess } from '../access'
import { useOnline } from '../visitas'
import { finaisLiberados, lookLink, panelLink } from '../clientPanel'
import { currentEvent, eventMessage, panelEvents } from '../panelUpdates'
import { go } from '../router'
import { fmtDate, money, projectPaid, projectTotal, today, whatsappLink } from '../utils'
import { rdlMode } from '../rdl'
import type { Client, Payment, Project } from '../types'

/* O painel do cliente dentro da demanda: o que fazer agora com a cliente (mandar, cobrar, confirmar, liberar)
   e os atalhos do painel, sem precisar ir a outra tela. */
export function PainelNaDemanda({ p, client, save }: { p: Project; client?: Client; save: (patch: Partial<Project>) => void }) {
  const { data, upsert, userId } = useStore()
  const { has } = useAccess()
  const [emails, setEmails] = useState(false)
  const [busy, setBusy] = useState(false)
  const pn = client?.panel
  const online = useOnline(pn?.enabled ? [pn.token] : [])
  if (!client || rdlMode() || !has('portal') || p.status === 'cancelado') return null
  const nome = client.name.split(' ')[0]
  if (!pn?.enabled)
    return (
      <section className="pd-cli is-off" aria-label="Painel do cliente">
        <Icon name="link" size={18} />
        <span className="grow">
          <b>{nome} ainda não tem painel</b>
          <small>Prévias, pagamento e arquivos num link só.</small>
        </span>
        <button type="button" className="btn small primary" disabled={busy} onClick={() => (setBusy(true), void createPanel(data, client, has, userId, upsert).finally(() => setBusy(false)))}>
          {busy ? 'criando…' : 'criar o painel'}
        </button>
      </section>
    )
  const link = panelLink(userId, pn.token, pn.short)
  const oculto = (pn.hideProjects ?? []).includes(p.id)
  const ev = currentEvent(panelEvents(data, client).filter((e) => e.project.id === p.id))
  const falta = Math.max(0, projectTotal(p) - projectPaid(p))
  const cenas = (p.review ?? []).filter((x) => x.versions.length && x.status !== 'descartada' && (x.stage ?? 'renders') !== 'cenas')
  const aprovou = cenas.length > 0 && cenas.every((x) => x.status === 'aprovada')
  const ajustes = (p.review ?? []).filter((x) => x.status === 'ajustes').length
  const combo = (p.items ?? []).filter((x) => !x.removed).length > 1
  const abertas = p.payments.filter((x) => !x.paidDate && x.amount > 0)
  const avisou = abertas.find((x) => x.claimedAt)
  const mudaParcela = (id: string, patch: Partial<Payment>) => save({ payments: p.payments.map((x) => (x.id === id ? { ...x, ...patch } : x)) })
  const confirmar = (x: Payment) => {
    mudaParcela(x.id, { paidDate: today(), claimedAt: undefined, claimBack: undefined })
    const resta = falta - x.amount
    toast(resta > 0.5 ? `Pagamento confirmado. Faltam ${money(resta)}.` : p.finalLink || combo ? 'Pagamento confirmado. Os arquivos são liberados no painel.' : 'Pagamento confirmado. Falta colar o link do Drive.')
  }
  const irEnvio = () => document.querySelector('.rv-stages, .rv-final, .rv-multi')?.closest('section, .card')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const mandar = ev && (
    <>
      {client.phone && (
        <a className="btn small primary" href={whatsappLink(client.phone, eventMessage(ev, client.name, link))} target="_blank" rel="noreferrer">
          <Icon name="whatsapp" size={14} /> WhatsApp
        </a>
      )}
      <button type="button" className={`btn small${client.phone ? '' : ' primary'}`} onClick={() => setEmails(true)}>
        <Icon name="mail" size={14} /> e-mail
      </button>
    </>
  )
  const fim = aprovou || !!p.deliveredDate
  const titulo = avisou
    ? `${nome} avisou que pagou`
    : ajustes
      ? `${nome} pediu ajustes`
      : fim && falta > 0.5
        ? `${nome} aprovou, falta receber`
        : ev?.kind === 'previa'
          ? `esperando ${nome} aprovar`
          : fim && !p.finalLink && !p.deliveredDate && !combo
            ? 'tudo pago, falta o link'
            : ev?.kind === 'entrega'
              ? 'arquivos liberados'
              : ev?.kind === 'sinal'
                ? 'sinal recebido'
                : `painel de ${nome}`
  const temLink = !!p.finalLink?.trim() || !!p.finalFile
  return (
    <section className="pd-cli" aria-label="Painel do cliente">
      <header>
        <span className="grow">
          <small>painel do cliente</small>
          <h2>{titulo}</h2>
        </span>
        <VistoChip c={client} online={online[pn.token]} />
      </header>
      {oculto && <p className="pd-nota">Esta demanda está escondida no painel.</p>}
      {fim && !ajustes && (falta > 0.5 || (!temLink && !p.deliveredDate && !combo)) ? (
        <ol className="pd-passos">
          {!combo && (
            <li className={temLink ? 'is-feito' : 'is-agora'}>
              <i>{temLink ? <Icon name="check" size={13} /> : 1}</i>
              <span>
                <b>link do Drive</b>
                <small>{temLink ? (finaisLiberados(p) ? 'liberado no painel' : 'guardado, trancado até o pagamento') : falta > 0.5 ? 'fica trancado até o pagamento' : 'aparece no painel na hora'}</small>
              </span>
              {!temLink && <LinkDrive onSave={(v) => save({ finalLink: v })} />}
            </li>
          )}
          {falta > 0.5 && (
            <li className={avisou ? 'is-feito' : 'is-agora'}>
              <i>{avisou ? <Icon name="check" size={13} /> : combo ? 1 : 2}</i>
              <span>
                <b>cobrar {money(falta)}</b>
                <small>{avisou ? `avisou em ${fmtDate(avisou.claimedAt!.slice(0, 10))}` : 'mensagem pronta, com o Pix no painel'}</small>
              </span>
              {!avisou && <div className="pd-acoes">{mandar}</div>}
            </li>
          )}
          {(avisou ? [avisou] : abertas).map((x) => (
            <li key={x.id} className={avisou ? 'is-agora' : ''}>
              <i>{combo ? 2 : 3}</i>
              <span>
                <b>confirmar {money(x.amount)}</b>
                <small>{avisou ? 'confira no banco antes' : 'quando o Pix cair; o link libera sozinho'}</small>
              </span>
              <div className="pd-acoes">
                <button type="button" className={`btn small${avisou ? ' primary' : ''}`} onClick={() => confirmar(x)}>
                  <Icon name="check" size={14} /> recebi
                </button>
                {avisou && (
                  <button type="button" className="btn small" title="A cobrança volta para o painel" onClick={() => mudaParcela(x.id, { claimedAt: undefined, claimBack: new Date().toISOString() })}>
                    não caiu
                  </button>
                )}
              </div>
            </li>
          ))}
        </ol>
      ) : avisou ? (
        <div className="pd-linha">
          <span className="grow">
            <b>{money(avisou.amount)}</b>
            <small>confira no banco antes de confirmar</small>
          </span>
          <div className="pd-acoes">
            <button type="button" className="btn small primary" onClick={() => confirmar(avisou)}>
              <Icon name="check" size={14} /> recebi
            </button>
            <button type="button" className="btn small" onClick={() => mudaParcela(avisou.id, { claimedAt: undefined, claimBack: new Date().toISOString() })}>
              não caiu
            </button>
          </div>
        </div>
      ) : ajustes ? (
        <div className="pd-linha">
          <span className="grow">
            <small>{ajustes === 1 ? '1 imagem para ajustar' : `${ajustes} imagens para ajustar`}. Envie a nova versão por aqui.</small>
          </span>
          <button type="button" className="btn small primary" onClick={irEnvio}>
            <Icon name="upload" size={14} /> ver os ajustes
          </button>
        </div>
      ) : ev ? (
        <div className="pd-linha">
          <span className="grow">
            <small>{ev.kind === 'previa' ? 'lembrar que a prévia está no painel' : ev.kind === 'entrega' ? 'avisar que os arquivos estão no painel' : 'pedir as informações para começar'}</small>
          </span>
          <div className="pd-acoes">{mandar}</div>
        </div>
      ) : null}
      <footer>
        <a className="pnl-btn" href={lookLink(userId, pn.token)} target="_blank" rel="noreferrer">
          <Icon name="eye" size={14} /> ver o painel
        </a>
        {client.phone && (
          <a className="pnl-btn" href={whatsappLink(client.phone, panelMessage(client, link))} target="_blank" rel="noreferrer">
            <Icon name="whatsapp" size={14} /> mandar o link
          </a>
        )}
        <button type="button" className="pnl-btn" onClick={() => navigator.clipboard?.writeText(link).then(() => toast('Link copiado.'), () => toast(link))}>
          <Icon name="copy" size={14} /> copiar o link
        </button>
        <button type="button" className="pnl-btn" onClick={() => setEmails(true)}>
          <Icon name="mail" size={14} /> e-mails
        </button>
        <button type="button" className="pnl-btn" onClick={() => (document.getElementById('painel-ao-vivo') ? document.getElementById('painel-ao-vivo')!.scrollIntoView({ behavior: 'smooth', block: 'start' }) : go('paineis', client.id))}>
          <Icon name="edit" size={14} /> editar
        </button>
      </footer>
      {emails && <EmailsCliente c={client} projeto={p.id} onClose={() => setEmails(false)} />}
    </section>
  )
}

function LinkDrive({ onSave }: { onSave: (v: string) => void }) {
  const [v, setV] = useState('')
  const guardar = (t: string) => {
    const u = t.trim()
    if (!/^https?:\/\/\S+\.\S+/i.test(u)) return u ? toast('Cole o link completo, começando com https.') : undefined
    onSave(u)
    toast('Link guardado.')
  }
  return (
    <form className="pd-link" onSubmit={(e) => (e.preventDefault(), guardar(v))}>
      <input type="url" inputMode="url" value={v} placeholder="cole o link da pasta" aria-label="Link do Drive" onChange={(e) => setV(e.target.value)} />
      <button type="submit" className="btn small primary">
        guardar
      </button>
    </form>
  )
}
