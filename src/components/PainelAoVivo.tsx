import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useStore } from '../store'
import { useAccess } from '../access'
import { Icon } from './Icon'
import { DateInput } from './DateInput'
import { askDelete } from './dialog'
import { ClientPanelPublic } from './ClientPanelPublic'
import { PanelControls, PanelLookControls, type LookDraft } from './ClientPanel'
import { lookLink, panelPayload, type PanelPayload } from '../clientPanel'
import { CLOUD } from '../cloud'
import { useKeep } from '../keep'
import { today } from '../utils'
import type { Client, Project, ProjectPhase } from '../types'

/* Peças da edição ao vivo do painel do cliente: a prévia e as caixas de ajuste.
   Servem à tela do painel e à demanda, para o painel ser editado sem sair do trabalho. */

/** Bloco do editor que abre e fecha; lembra como você deixou (só neste aparelho). */
export function Caixa({ id, icon, title, open, children }: { id: string; icon: string; title: string; open?: boolean; children: ReactNode }) {
  const k = `pe-caixa:${id}`
  const [on, setOn] = useState(() => {
    try {
      const v = sessionStorage.getItem(k)
      return v === null ? !!open : v === '1'
    } catch {
      return !!open
    }
  })
  return (
    <section className={`card pe-box ${on ? 'is-open' : ''}`}>
      <button
        type="button"
        className="pe-box-title"
        aria-expanded={on}
        onClick={() => {
          setOn(!on)
          try {
            sessionStorage.setItem(k, on ? '0' : '1')
          } catch {
            /* só não lembra */
          }
        }}
      >
        <Icon name={icon} size={14} /> <span className="grow">{title}</span> <Icon name={on ? 'chevronD' : 'chevronR'} size={15} />
      </button>
      {on && children}
    </section>
  )
}

/** Prazos, pasta e etapas que o cliente vê. */
export function CronogramaNoPainel({ p, save, soPrazo }: { p: Project; soPrazo?: boolean; save: (patch: Partial<Project>) => void }) {
  const setPhase = (i: number, patch: Partial<ProjectPhase>) => save({ phases: (p.phases ?? []).map((x, j) => (j === i ? { ...x, ...patch, ...('done' in patch ? { doneAt: patch.done ? today() : undefined } : {}) } : x)) })
  return (
    <>
          <div className={`pe-row${p.deliveredDate ? ' is-3' : ''}`}>
            <label className="field">
              <span className="field-label">entrega prevista</span>
              <DateInput value={p.dueDate ?? ''} onChange={(e) => save({ dueDate: e.target.value })} />
            </label>
            {p.deliveredDate && (
              <label className="field">
                <span className="field-label">entregue em</span>
                <DateInput value={p.deliveredDate} onChange={(e) => e.target.value && save({ deliveredDate: e.target.value })} />
              </label>
            )}
            <label className="field">
              <span className="field-label">pasta do projeto</span>
              <input value={p.filesLink ?? ''} onChange={(e) => save({ filesLink: e.target.value })} placeholder="cole o link" />
            </label>
          </div>
          {!soPrazo && (
            <>
              <span className="field-label">etapas</span>
          {(p.phases ?? []).length ? (
            <ol className="pe-phases">
              {(p.phases ?? []).map((x, i) => (
                <li key={x.id} className={x.done ? 'is-done' : ''}>
                  <label className="pe-phase-check" title={x.done ? 'concluída' : 'marcar como concluída'}>
                    <input type="checkbox" checked={!!x.done} onChange={(e) => setPhase(i, { done: e.target.checked })} />
                  </label>
                  <input className="pe-phase-name" value={x.name} onChange={(e) => setPhase(i, { name: e.target.value })} aria-label="Nome da etapa" />
                  <DateInput value={x.due ?? ''} onChange={(e) => setPhase(i, { due: e.target.value || undefined })} aria-label="Prazo da etapa" />
                  <button type="button" className="icon-btn pe-phase-del" title="excluir esta etapa" aria-label="Excluir etapa" onClick={async () => (await askDelete(`a etapa "${x.name || 'sem nome'}"`)) && save({ phases: (p.phases ?? []).filter((_, j) => j !== i) })}>
                    <Icon name="trash" size={15} />
                  </button>
                  <input className="pe-phase-note" value={x.note ?? ''} onChange={(e) => setPhase(i, { note: e.target.value })} placeholder="recado para o cliente" aria-label="Recado da etapa" />
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted small">Sem cronograma ainda: o cliente vê as tarefas da demanda.</p>
          )}
          <button className="link small" onClick={() => save({ phases: [...(p.phases ?? []), { id: crypto.randomUUID(), name: 'nova etapa' }] })}>
            + etapa
          </button>
            </>
          )}
    </>
  )
}

/** O painel como o cliente vê, mudando na hora. */
export function PreviaAoVivo({ c, draft, inicio = 'pc' }: { c: Client; draft?: LookDraft; inicio?: 'pc' | 'cel' }) {
  const { data, userId } = useStore()
  const { has } = useAccess()
  const [width, setWidth] = useState<'pc' | 'cel'>(inicio)
  const on = !!c.panel?.enabled
  return (
    <>
      <div className="pe-preview-bar">
        <span className="muted small">prévia ao vivo</span>
        <div className="segmented">
          <button className={width === 'pc' ? 'active' : ''} onClick={() => setWidth('pc')} type="button">
            <Icon name="monitor" size={13} /> computador
          </button>
          <button className={width === 'cel' ? 'active' : ''} onClick={() => setWidth('cel')} type="button">
            <Icon name="smartphone" size={13} /> celular
          </button>
        </div>
      </div>
      {on && c.panel && CLOUD ? (
        <LiveFrame src={lookLink(userId, c.panel.token, false)} width={width} dona={userId} payload={panelPayload(data, c, withDraft(c.panel, draft), has, userId)} />
      ) : (
        <div className={`pe-frame is-${width}`}>
          <ClientPanelPublic id={c.panel?.token ?? 'previa'} data={panelPayload(data, c, withDraft(c.panel ?? { token: 'previa', enabled: false, showPayments: true, showVisits: true, showBriefings: true }, draft), has, userId)} preview />
        </div>
      )}
    </>
  )
}

/** Editar ao vivo dentro da demanda: a prévia e, embaixo, o que o cliente vê. No celular a prévia abre ao tocar. */
export function PainelAoVivo({ p, c, save }: { p: Project; c: Client; save: (patch: Partial<Project>) => void }) {
  const [draft, setDraft] = useState<LookDraft | undefined>()
  const [ver, setVer] = useKeep<'sim' | 'nao'>('demanda-previa', window.innerWidth > 1000 ? 'sim' : 'nao')
  return (
    <section className="card pd-vivo" id="painel-ao-vivo">
      <header className="card-head">
        <h3>painel ao vivo</h3>
        <button type="button" className="btn small ghost" aria-expanded={ver === 'sim'} onClick={() => setVer(ver === 'sim' ? 'nao' : 'sim')}>
          <Icon name="eye" size={14} /> {ver === 'sim' ? 'esconder' : 'mostrar'}
        </button>
      </header>
      {ver === 'sim' && (
        <div className="pd-vivo-previa">
          <PreviaAoVivo c={c} draft={draft} inicio="cel" />
        </div>
      )}
      <Caixa id={`demanda-${p.id}`} icon="calendar" title="prazo e pasta">
        <CronogramaNoPainel p={p} save={save} soPrazo />
      </Caixa>
      <Caixa id="aparencia" icon="star" title="aparência e textos do topo">
        <PanelLookControls client={c} draft={draft} onDraft={setDraft} />
      </Caixa>
      <Caixa id="conteudo" icon="settings" title="conteúdo, acesso e arquivos">
        <PanelControls client={c} open />
      </Caixa>
    </section>
  )
}

/** Prévia com o topo e a cor ainda não salvos. */
function withDraft(p: NonNullable<Client["panel"]>, d?: LookDraft): NonNullable<Client["panel"]> {
  if (!d) return p
  return { ...p, ...('top' in d ? { top: d.top ?? undefined } : {}), ...('color' in d ? { color: d.color ?? undefined } : {}) }
}

/** A página real do cliente (a mesma do link), dentro de uma moldura de celular ou de computador.
   Cada ajuste chega nela na hora (sem recarregar nem perder a rolagem); a publicação para o cliente segue sozinha. */
function LiveFrame({ src, width, payload, dona }: { src: string; width: 'pc' | 'cel'; payload: PanelPayload; dona: string }) {
  const box = useRef<HTMLDivElement>(null)
  const quadro = useRef<HTMLIFrameElement>(null)
  const [w, setW] = useState(0)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(() => setW(el.clientWidth))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const atual = useRef(payload)
  atual.current = payload
  const mandar = useRef(() => undefined as void)
  mandar.current = () => quadro.current?.contentWindow?.postMessage({ tipo: 'painel-previa', painel: atual.current, dona }, window.location.origin)
  useEffect(() => {
    const f = (e: MessageEvent) => e.origin === window.location.origin && e.source === quadro.current?.contentWindow && (e.data as { tipo?: string } | null)?.tipo === 'painel-pronto' && mandar.current()
    window.addEventListener('message', f)
    return () => window.removeEventListener('message', f)
  }, [])
  const stamp = JSON.stringify({ ...payload, updatedAt: '' })
  useEffect(() => {
    const t = window.setTimeout(() => mandar.current(), 150)
    return () => window.clearTimeout(t)
  }, [stamp])
  const vw = width === 'pc' ? 1366 : 390
  const vh = width === 'pc' ? 1080 : 800
  const scale = w ? Math.min(1, w / vw) : 1
  return (
    <div ref={box} className={`pe-live is-${width}`}>
      <div className="pe-live-screen" style={{ width: vw * scale, height: vh * scale }}>
        <iframe ref={quadro} src={src} title="como o cliente vê" style={{ width: vw, height: vh, transform: `scale(${scale})` }} />
      </div>
    </div>
  )
}
