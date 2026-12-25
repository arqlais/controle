import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store'
import { useAccess } from '../access'
import { Icon } from './Icon'
import { lockPlan } from './LockedPreview'
import { go } from '../router'
import { Field, Modal, Section } from './ui'
import { askDelete, toast } from './dialog'
import { ClientPanelPublic } from './ClientPanelPublic'
import { compressImage } from '../studioApi'
import { gerarTestePainel, lookLink, painelPrivado, panelLink, panelPayload, publishPanel, removePanelFile, unpublishPanel, uploadPanelFile } from '../clientPanel'
import { cadastrosDoPainel, panelEvents, sendPanelMail } from '../panelUpdates'
import { proposalPayload, publishProposal } from '../proposalLink'
import type { Client, ClientPanel, PanelLink, PanelSection } from '../types'
import { DateInput } from './DateInput'
import { FitBackdrop, PhotoCrop, photoStyle } from './DocKit'
import { fmtDate, lowerKeepRS, whatsappLink } from '../utils'

/* Painel do cliente (na ficha do cliente): o profissional escolhe o que o cliente vê e manda o link.
   Tudo o que muda aqui (etapas, pagamentos, contratos…) aparece sozinho para o cliente. */

/** Cria (ou liga de novo) o painel de um cliente e publica. Usado na ficha e na lista de painéis. */
export async function createPanel(data: ReturnType<typeof useStore>['data'], client: Client, has: (f: Parameters<ReturnType<typeof useAccess>['has']>[0]) => boolean, userId: string, upsert: ReturnType<typeof useStore>['upsert']) {
  const panel = client.panel
  const contracts = (data.contracts ?? []).filter((k) => k.clientId === client.id)
  const next: ClientPanel = {
    ...panel,
    token: panel?.token ?? crypto.randomUUID(),
    enabled: true,
    showPayments: panel?.showPayments ?? true,
    showVisits: panel?.showVisits ?? true,
    showQuotes: panel?.showQuotes ?? false,
    showBriefings: panel?.showBriefings ?? true,
    contracts: panel?.contracts ?? contracts.filter((k) => k.status !== 'rascunho').map((k) => k.id),
    docs: panel?.docs ?? [],
    files: panel?.files ?? [],
    message: panel?.message,
    hideProjects: panel?.hideProjects,
  }
  let file = false
  try {
    file = await publishPanel(userId, next.token, panelPayload(data, client, next, has, userId))
  } catch {
    /* publica de novo na próxima mudança */
  }
  upsert('clients', { ...client, panel: { ...next, file: file || undefined, publishedAt: new Date().toISOString() } })
  return next
}

/** Mensagem pronta para mandar o link do painel. */
export const panelMessage = (client: Client, link: string) =>
  lowerKeepRS(`oii, ${client.name.split(' ')[0]}, tudo bem? ✨\n\nesse é o seu painel: lá ficam as etapas, as imagens, os pagamentos e os arquivos, sempre atualizados 💗\n\n${link}`)

/** Foto de capa: vai menor para a nuvem (lado maior até 1600 px), para o painel abrir rápido no celular do cliente. */
const capaLeve = async (f: File): Promise<File> => {
  if (f.size < 400_000 || f.type === 'image/svg+xml') return f
  const b = await compressImage(f, 1600, 0.86).catch(() => null)
  return b && b.size < f.size ? new File([b], f.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : f
}

export function ClientPanelSection({ client }: { client: Client }) {
  const { data, upsert, userId } = useStore()
  const { has } = useAccess()
  const panel = client.panel
  const [peek, setPeek] = useState(false)
  const [busy, setBusy] = useState(false)
  if (!has('portal'))
    return (
      <Section title="painel do cliente">
        <div className="pn-empty">
          <Icon name="lock" size={20} />
          <p className="muted small">Um link só de {client.name.split(' ')[0]}, que abre com o e-mail dela confirmado por código: etapas, pagamentos, contratos para assinar, briefings e documentos, sempre atualizado. Faz parte do plano {lockPlan('portal')}.</p>
          <button className="btn small" onClick={() => go('assinatura')}>
            <Icon name="star" size={14} /> conhecer o {lockPlan('portal')}
          </button>
        </div>
      </Section>
    )

  const enable = async () => {
    setBusy(true)
    await createPanel(data, client, has, userId, upsert)
    setBusy(false)
    toast('Painel no ar. Agora é só mandar o link.')
  }
  if (!panel?.enabled)
    return (
      <Section title="painel do cliente">
        <div className="pn-empty">
          <p className="muted small">Etapas, pagamentos, contratos e documentos num link só, que abre com o e-mail de {client.name.split(' ')[0]}. Atualiza sozinho.</p>
          <button className="btn primary small" disabled={busy} onClick={() => void enable()}>
            <Icon name="link" size={14} /> {busy ? 'criando…' : 'criar o painel'}
          </button>
        </div>
      </Section>
    )

  const link = panelLink(userId, panel.token, panel.short)
  const first = client.name.split(' ')[0]
  const msg = panelMessage(client, link)
  return (
    <Section title="painel do cliente">
      <div className="stack-s pn-owner">
        <div className="pn-link-row">
          <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Link do painel" />
          <button className="icon-btn has-tip" data-tip="copiar" aria-label="Copiar link" onClick={() => navigator.clipboard?.writeText(link).then(() => toast('Link copiado.'), () => toast(link))}>
            <Icon name="copy" size={15} />
          </button>
        </div>
        <div className="row gap-s wrap">
          {client.phone && (
            <a className="btn primary small" href={whatsappLink(client.phone, msg)} target="_blank" rel="noreferrer">
              <Icon name="whatsapp" size={14} /> mandar no WhatsApp
            </a>
          )}
          <a className="btn small ghost" href={lookLink(userId, panel.token)} target="_blank" rel="noreferrer">
            <Icon name="eye" size={14} /> ver como o cliente vê
          </a>
        </div>

        <PanelControls client={client} />
        <button className="btn small ghost pn-live-btn" onClick={() => go('paineis', client.id)}>
          <Icon name="edit" size={14} /> editar em tempo real
        </button>
      </div>
      {peek && (
        <Modal wide title="como o cliente vê" onClose={() => setPeek(false)}>
          <p className="muted small">É exatamente esta página que abre no celular de {first}.</p>
          <div className="bf-preview-frame">
            <ClientPanelPublic id={panel.token} data={panelPayload(data, client, panel, has)} preview />
          </div>
        </Modal>
      )}
    </Section>
  )
}


/** Tudo o que dá para mudar no painel (o que aparece, links, arquivos, recado). Usado na ficha e no editor em tempo real. */
export function PanelControls({ client, open }: { client: Client; open?: boolean }) {
  const { data, upsert, userId } = useStore()
  const [busy, setBusy] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)
  const panel = client.panel
  if (!panel) return null
  const save = (patch: Partial<ClientPanel>) => upsert('clients', { ...client, panel: { ...panel, ...patch } })
  const first = client.name.split(' ')[0]
  const projects = data.projects.filter((p) => p.clientId === client.id)
  const contracts = (data.contracts ?? []).filter((k) => k.clientId === client.id)
  const docs = (data.docs ?? []).filter((x) => x.clientId === client.id)
  const briefings = (data.briefings ?? []).filter((b) => b.clientId === client.id)
  const quotes = data.quotes.filter((q) => q.clientId === client.id && q.status !== 'rascunho')
  const toggle = (key: 'contracts' | 'docs', id: string, on: boolean) => save({ [key]: on ? [...(panel[key] ?? []), id] : (panel[key] ?? []).filter((x) => x !== id) })
  const addFiles = async (list: FileList | null) => {
    if (!list?.length) return
    setBusy(true)
    const added = []
    for (const f of [...list]) {
      if (f.size > 15_000_000) {
        toast(`“${f.name}” passa de 15 MB. Use um link de pasta (Drive, WeTransfer) em "links do projeto".`)
        continue
      }
      try {
        added.push(await uploadPanelFile(userId, f))
      } catch {
        toast(`Não consegui enviar “${f.name}”.`)
      }
    }
    setBusy(false)
    if (added.length) {
      save({ files: [...(panel.files ?? []), ...added] })
      toast(added.length === 1 ? 'Arquivo no painel.' : `${added.length} arquivos no painel.`)
    }
  }
  const disable = async () => {
    if (!(await askDelete('o painel do cliente (o link para de abrir)'))) return
    await unpublishPanel(userId, panel.token).catch(() => undefined) // sem internet: LinksNoAr tenta de novo
    save({ enabled: false })
    toast('Painel tirado do ar.')
  }
  return (
    <div className="stack-s pn-controls">
        <details className="pn-share" open={open}>
          <summary>informações que {first} vê</summary>
          <div className="stack-s">
            <label className="check">
              <input type="checkbox" checked disabled /> <span>demandas com etapas e prazos</span>
            </label>
            {projects.length > 1 &&
              projects.map((p) => (
                <label key={p.id} className="check pn-indent">
                  <input type="checkbox" checked={!(panel.hideProjects ?? []).includes(p.id)} onChange={(e) => save({ hideProjects: e.target.checked ? (panel.hideProjects ?? []).filter((x) => x !== p.id) : [...(panel.hideProjects ?? []), p.id] })} /> <span>{p.title}</span>
                </label>
              ))}
            <label className="check">
              <input type="checkbox" checked={panel.showPayments} onChange={(e) => save({ showPayments: e.target.checked })} /> <span>pagamentos (pago e em aberto)</span>
            </label>
            <label className="check">
              <input type="checkbox" checked={!!panel.showVisits} onChange={(e) => save({ showVisits: e.target.checked })} /> <span>visitas de obra</span>
            </label>
            {briefings.length > 0 && (
              <label className="check">
                <input type="checkbox" checked={!!panel.showBriefings} onChange={(e) => save({ showBriefings: e.target.checked })} /> <span>briefings (responder e ver respostas)</span>
              </label>
            )}
            {panel.showBriefings &&
              briefings.map((b) => (
                <p key={b.id} className="pn-indent pn-sub-item">
                  <span>
                    {b.title} <small className="muted">· {b.status === 'respondido' ? 'respondido' : 'esperando resposta'}</small>
                  </span>
                  <button type="button" className="link small pn-edit-link" onClick={() => go('briefings')}>
                    editar
                  </button>
                </p>
              ))}
            {quotes.length > 0 && (
              <label className="check">
                <input type="checkbox" checked={!!panel.showQuotes} onChange={(e) => save({ showQuotes: e.target.checked })} /> <span>propostas enviadas</span>
              </label>
            )}
            {contracts.length > 0 && <p className="pn-group">contratos</p>}
            {contracts.map((k) => (
              <label key={k.id} className="check">
                <input type="checkbox" checked={(panel.contracts ?? []).includes(k.id)} onChange={(e) => toggle('contracts', k.id, e.target.checked)} />{' '}
                <span>
                  {k.title} <small className="muted">· {k.sign ? 'assinado' : k.signLink ? 'com link para assinar' : 'sem link de assinatura ainda'}</small>
                </span>
                <button type="button" className="link small pn-edit-link" onClick={(e) => (e.preventDefault(), go('contratos', k.id))}>
                  editar
                </button>
              </label>
            ))}
            {docs.length > 0 && <p className="pn-group">documentos salvos <small className="muted">· os novos já entram marcados</small></p>}
            {docs.map((x) => (
              <label key={x.id} className="check">
                <input type="checkbox" checked={(panel.docs ?? []).includes(x.id)} onChange={(e) => toggle('docs', x.id, e.target.checked)} /> <span>{x.title}</span>
                <button type="button" className="link small pn-edit-link" onClick={(e) => (e.preventDefault(), go('documentos', x.id))}>
                  editar
                </button>
              </label>
            ))}
          </div>
        </details>

        <PanelAccess client={client} save={save} userId={userId} />

        <PanelLinks links={panel.links ?? []} onChange={(links) => save({ links })} />

        <div className="pn-files-owner">
          <div className="row between">
            <span className="field-label">arquivos para o cliente</span>
            <button className="btn small" disabled={busy} onClick={() => fileInput.current?.click()}>
              <Icon name="upload" size={14} /> {busy ? 'enviando…' : 'enviar arquivo'}
            </button>
            <input ref={fileInput} type="file" multiple hidden accept=".pdf,image/*,.dwg,.zip,.doc,.docx,.xls,.xlsx,.skp" onChange={(e) => (void addFiles(e.target.files), (e.target.value = ''))} />
          </div>
          {(panel.files ?? []).length > 0 ? (
            <ul className="list pn-file-list">
              {(panel.files ?? []).map((f) => (
                <li key={f.id} className="list-item">
                  <Icon name="file" size={15} />
                  <a className="grow" href={f.url} target="_blank" rel="noreferrer">
                    <div className="list-title">{f.name}</div>
                    <div className="list-sub">{fmtDate(f.at.slice(0, 10))}</div>
                  </a>
                  {projects.length > 1 && (
                    <select value={f.projectId ?? ''} onChange={(e) => save({ files: (panel.files ?? []).map((y) => (y.id === f.id ? { ...y, projectId: e.target.value || undefined } : y)) })} aria-label="Demanda do arquivo">
                      <option value="">geral</option>
                      {projects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    className="icon-btn subtle"
                    aria-label="Tirar arquivo"
                    onClick={async () => {
                      if (!(await askDelete(`o arquivo "${f.name}" do painel`))) return
                      await removePanelFile(userId, f)
                      save({ files: (panel.files ?? []).filter((y) => y.id !== f.id) })
                    }}
                  >
                    <Icon name="trash" size={14} />
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="muted small">Plantas, memorial, imagens, orçamentos de fornecedor… PDF ou imagem até 15 MB.</p>
          )}
        </div>

        <Field label="Recado no topo do painel (opcional)">
          <textarea rows={2} value={panel.message ?? ''} onChange={(e) => save({ message: e.target.value })} placeholder="Ex.: estamos no executivo; semana que vem mando as plantas para aprovar." spellCheck lang="pt-BR" />
        </Field>
        <button className="link small danger-link" onClick={() => void disable()}>
          tirar o painel do ar
        </button>
          </div>
  )
}

/** Reconhece o serviço do link para dar nome e ícone sozinho. */
export function linkKind(url: string): { name: string; icon: string } {
  const u = url.toLowerCase()
  if (/drive\.google|docs\.google/.test(u)) return { name: 'pasta no Drive', icon: 'folder' }
  if (/pinterest|pin\.it/.test(u)) return { name: 'referências no Pinterest', icon: 'heart' }
  if (/dropbox/.test(u)) return { name: 'pasta no Dropbox', icon: 'folder' }
  if (/wetransfer|we\.tl/.test(u)) return { name: 'arquivos no WeTransfer', icon: 'download' }
  if (/youtube|youtu\.be|vimeo/.test(u)) return { name: 'vídeo do projeto', icon: 'monitor' }
  if (/canva/.test(u)) return { name: 'apresentação no Canva', icon: 'layers' }
  if (/figma/.test(u)) return { name: 'projeto no Figma', icon: 'layers' }
  if (/onedrive|sharepoint|1drv/.test(u)) return { name: 'pasta no OneDrive', icon: 'folder' }
  if (/matterport|kuula|panoee|360/.test(u)) return { name: 'tour 360°', icon: 'cube' }
  return { name: 'link do projeto', icon: 'link' }
}

/** Links do projeto (Drive, Pinterest, renders, tour 360…): nome + endereço. */
function PanelLinks({ links, onChange }: { links: PanelLink[]; onChange: (l: PanelLink[]) => void }) {
  const [url, setUrl] = useState('')
  const add = () => {
    const raw = url.trim()
    if (!raw) return
    const full = /^https?:\/\//.test(raw) ? raw : `https://${raw}`
    onChange([...links, { id: crypto.randomUUID(), label: linkKind(full).name, url: full }])
    setUrl('')
  }
  return (
    <div className="pn-links-owner">
      <span className="field-label">links do projeto</span>
      {links.map((l, i) => (
        <div key={l.id} className="pn-link-edit">
          <Icon name={linkKind(l.url).icon} size={15} />
          <input value={l.label} onChange={(e) => onChange(links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} aria-label="Nome do link" />
          <input value={l.url} onChange={(e) => onChange(links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} aria-label="Endereço" className="pn-link-url" />
          <button className="icon-btn subtle" aria-label="Tirar link" onClick={() => onChange(links.filter((_, j) => j !== i))}>
            <Icon name="trash" size={14} />
          </button>
        </div>
      ))}
      <div className="pn-link-row pn-newlink">
        <input value={url} onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="cole o link do Drive, Pinterest…" aria-label="Novo link" />
        <button className="btn small" onClick={add} disabled={!url.trim()}>
          <Icon name="plus" size={14} /> adicionar
        </button>
      </div>
    </div>
  )
}

/** Mantém os painéis dos clientes em dia: publica de novo quando algo que o cliente vê muda. */
// resumo curto do conteúdo do painel (para saber se mudou desde a última publicação)
const hashSig = (t: string) => {
  let a = 5381
  let b = 52711
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i)
    a = (a * 33) ^ c
    b = (b * 33) ^ c
  }
  return `${t.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`
}

export function ClientPanelSync() {
  const { data, userId, isSample, upsert, sync } = useStore()
  const { has } = useAccess()
  // enquanto a nuvem carrega, os dados deste aparelho podem ser antigos: não publica nem manda nada
  const on = has('portal') && !isSample && sync !== 'loading' && sync !== 'offline'
  const atual = useRef(data)
  atual.current = data
  // e-mail que o cliente cadastrou e não está na ficha: volta pelo registro do servidor (uma vez por abertura)
  const refez = useRef(false)
  useEffect(() => {
    if (!on || refez.current || !data.clients.some((c) => c.panel?.enabled && !c.panel.notifyEmail)) return
    refez.current = true
    void cadastrosDoPainel().then((l) => {
      for (const { painel, mail } of l) {
        const c = atual.current.clients.find((x) => x.panel?.token === painel)
        if (!c?.panel || c.panel.notifyEmail || (c.panel.semAcesso ?? []).some((x) => x.trim().toLowerCase() === mail)) continue
        // o que já aconteceu não gera e-mail atrasado
        const mailed = [...new Set([...(c.panel.mailed ?? []), ...panelEvents(atual.current, c).map((e) => e.key)])]
        upsert('clients', { ...c, email: c.email || mail, panel: { ...c.panel, notifyEmail: mail, mailed } })
      }
    })
  }, [on, data.clients, upsert])
  const list = useMemo(
    () =>
      on
        ? data.clients
            .filter((c) => c.panel?.enabled)
            .map((c) => {
              const p = panelPayload(data, c, c.panel!, has, userId)
              return { token: c.panel!.token, sig: hashSig(JSON.stringify({ ...p, updatedAt: '' })), p }
            })
        : [],
    [data, has, on],
  )
  // orçamento ligado a uma demanda de cliente com painel: publica a proposta (só leitura) para o cartão do painel abrir
  const publicando = useRef(new Set<string>())
  useEffect(() => {
    if (!on) return
    for (const c of data.clients.filter((x) => x.panel?.enabled)) {
      const meus = new Set(data.projects.filter((p) => p.clientId === c.id).map((p) => p.id))
      for (const q of data.quotes.filter((x) => x.projectId && meus.has(x.projectId) && !x.shareToken && x.status !== 'rascunho' && x.status !== 'recusado')) {
        if (publicando.current.has(q.id)) continue
        publicando.current.add(q.id)
        const next = { ...q, shareToken: crypto.randomUUID() }
        void publishProposal(userId, proposalPayload(data.settings, c, next, has)).then(
          () => {
            const agora = atual.current.quotes.find((x) => x.id === q.id)
            if (agora && !agora.shareToken) upsert('quotes', { ...agora, shareToken: next.shareToken })
          },
          () => publicando.current.delete(q.id),
        )
      }
    }
  }, [data, has, on, upsert, userId])
  // o que já está no ar fica guardado neste aparelho; ao abrir, republica o que ficou diferente
  // (mudança feita antes de fechar a aba ou em outro aparelho também chega ao cliente)
  // (versão nova da chave: cada painel é publicado uma vez na pasta privada)
  const sigKey = (token: string) => `painel-privado:${token}`
  const readSig = (token: string) => {
    try {
      return localStorage.getItem(sigKey(token)) ?? ''
    } catch {
      return ''
    }
  }
  const last = useRef<Record<string, string>>({})
  useEffect(() => {
    for (const x of list) if (last.current[x.token] === undefined) last.current[x.token] = readSig(x.token)
    const changed = list.filter((x) => last.current[x.token] !== x.sig)
    if (!changed.length) return
    const t = setTimeout(() => {
      for (const x of changed) {
        last.current[x.token] = x.sig
        void publishPanel(userId, x.token, { ...x.p, updatedAt: new Date().toISOString() }).then(
          async () => {
            // só marca como publicado quando já foi para a pasta privada (senão tenta de novo depois)
            if (!(await painelPrivado())) return void (last.current[x.token] = '')
            try {
              localStorage.setItem(sigKey(x.token), x.sig)
            } catch {
              /* sem espaço: republica na próxima vez */
            }
          },
          () => (last.current[x.token] = ''),
        )
      }
    }, 2000)
    return () => clearTimeout(t)
  }, [list, userId])
  // atualizações importantes (sinal, prévia, saldo, entrega): e-mail para quem cadastrou o e-mail no painel
  const busy = useRef(false)
  useEffect(() => {
    if (!on || busy.current) return
    const jobs = data.clients
      .filter((c) => c.panel?.enabled && c.panel.notifyEmail && !c.panel.mailOff)
      .map((c) => ({ c, news: panelEvents(data, c).filter((e) => !(c.panel!.mailed ?? []).includes(e.key)) }))
      .filter((x) => x.news.length)
    if (!jobs.length) return
    const t = setTimeout(async () => {
      busy.current = true
      for (const { c, news } of jobs) {
        const pn = c.panel!
        const link = panelLink(userId, pn.token, pn.short)
        const done: string[] = []
        for (const e of news) {
          const ok = await sendPanelMail({ to: pn.notifyEmail!, painel: pn.token, evento: e.kind, ref: e.key, nome: c.name, studio: data.settings.brandName || data.settings.ownerName || '', titulo: e.project.title, valor: e.amount, link, avaliar: e.avaliar }).catch(() => false)
          if (ok) done.push(e.key)
        }
        const ja = atual.current.clients.find((x) => x.id === c.id) // a ficha de agora: o envio demora
        if (done.length && ja?.panel) upsert('clients', { ...ja, panel: { ...ja.panel, mailed: [...new Set([...(ja.panel.mailed ?? []), ...done])] } })
      }
      busy.current = false
    }, 4000)
    return () => clearTimeout(t)
  }, [data, on, userId, upsert])
  return null
}

const SECTIONS: { value: PanelSection; label: string; icon: string }[] = [
  { value: 'resumo', label: 'resumo (etapa, prazo, pagamentos)', icon: 'grid' },
  { value: 'fazer', label: 'para você fazer (assinar, responder, pagar)', icon: 'flag' },
  { value: 'etapas', label: 'etapas do projeto', icon: 'layers' },
  { value: 'pagamentos', label: 'pagamentos', icon: 'wallet' },
  { value: 'documentos', label: 'documentos', icon: 'file' },
  { value: 'links', label: 'links do projeto', icon: 'link' },
  { value: 'recado', label: 'mandar recado', icon: 'chat' },
  { value: 'contato', label: 'seu contato', icon: 'phone' },
]

/** Aparência e topo do painel: estilo com as cores da identidade, capa, boas-vindas, próximo encontro e seções. */
export type LookDraft = { top?: ClientPanel['top'] | null; color?: string | null }
export function PanelLookControls({ client, draft, onDraft }: { client: Client; draft?: LookDraft; onDraft?: (d: LookDraft | undefined) => void }) {
  const { upsert, userId, data } = useStore()
  const [busy, setBusy] = useState(false)
  const coverInput = useRef<HTMLInputElement>(null)
  const capaInput = useRef<HTMLInputElement>(null)
  const capaAlvo = useRef<string>('')
  const panel = client.panel
  if (!panel) return null
  const save = (patch: Partial<ClientPanel>) => upsert('clients', { ...client, panel: { ...panel, ...patch } })
  const hide = panel.hide ?? []
  // capa de cada pastinha: automática, só o desenho ou uma foto escolhida
  const capas = panel.capas ?? {}
  const ocultos = new Set(panel.hideProjects ?? [])
  const visiveis = data.projects.filter((p) => p.clientId === client.id && !ocultos.has(p.id) && p.status !== 'cancelado')
  // a foto só aparece no cartão "agora": entregues não precisam de escolha
  const projetosCapa = visiveis.filter((p) => !p.deliveredDate)
  // com algum projeto entregue, o painel usa o topo fino: escuro, suave e claro não mudam nada
  const topoFixo = visiveis.some((p) => p.deliveredDate)
  const setCapa = (id: string, v?: string) => {
    const n = { ...capas }
    if (v) n[id] = v
    else delete n[id]
    save({ capas: Object.keys(n).length ? n : undefined })
  }
  const onCapa = async (f?: File) => {
    const id = capaAlvo.current
    if (!f || !id) return
    if (!f.type.startsWith('image/')) return toast('Escolha uma imagem (JPG ou PNG).')
    if (f.size > 25_000_000) return toast('Imagem muito grande (máx. 25 MB).')
    setBusy(true)
    try {
      const up = await uploadPanelFile(userId, await capaLeve(f))
      setCapa(id, up.url)
    } catch {
      toast('Não consegui enviar a imagem. Tente uma menor.')
    }
    setBusy(false)
  }
  const onCover = async (f?: File) => {
    if (!f) return
    if (!f.type.startsWith('image/')) return toast('Escolha uma imagem (JPG ou PNG).')
    if (f.size > 25_000_000) return toast('Imagem muito grande (máx. 25 MB).')
    setBusy(true)
    try {
      const up = await uploadPanelFile(userId, await capaLeve(f))
      save({ cover: up.url, coverPos: undefined })
    } catch {
      toast('Não consegui enviar a imagem. Tente uma menor.')
    }
    setBusy(false)
  }
  // topo e cor: mudam na prévia na hora; para o cliente, só ao tocar em "salvar"
  const curTop = (draft && 'top' in draft ? draft.top : panel.top) ?? 'escuro'
  const curColor = undefined as string | undefined // um modelo só: sempre a cor padrão
  const setLook = (patch: LookDraft) => (onDraft ? onDraft({ ...draft, ...patch }) : save({ ...('top' in patch ? { top: patch.top ?? undefined } : {}), ...('color' in patch ? { color: patch.color ?? undefined } : {}) }))
  const dirty = !!draft && (('top' in draft && (draft.top ?? 'escuro') !== (panel.top ?? 'escuro')) || false)
  const TOPS: { v: 'escuro' | 'suave' | 'claro'; label: string }[] = [
    { v: 'escuro', label: 'escuro' },
    { v: 'suave', label: 'suave' },
    { v: 'claro', label: 'claro' },
  ]
  const brand = data.settings.accent || '#3e4d59'
  return (
    <div className="stack pn-look">
      {!topoFixo && (
      <div>
        <span className="field-label">topo do painel</span>
        <div className="pn-tops">
          {TOPS.map((t) => (
            <button key={t.v} type="button" className={`pn-top-opt is-${t.v} ${curTop === t.v ? 'is-on' : ''}`} onClick={() => setLook({ top: t.v === 'escuro' ? null : t.v })} aria-pressed={curTop === t.v} style={{ ['--c' as string]: curColor || brand }}>
              <i>
                <b />
                <s />
              </i>
              {t.label}
            </button>
          ))}
        </div>
      </div>
      )}
      {onDraft && dirty && (
        <div className="pn-look-save">
          <span className="muted small">Só na prévia. O cliente vê depois de salvar.</span>
          <button type="button" className="btn small ghost" onClick={() => onDraft(undefined)}>
            desfazer
          </button>
          <button
            type="button"
            className="btn small primary"
            onClick={() => {
              save({ ...('top' in draft! ? { top: draft!.top ?? undefined } : {}), ...('color' in draft! ? { color: draft!.color ?? undefined } : {}) })
              onDraft(undefined)
              toast('Aparência salva: o cliente já vê assim.')
            }}
          >
            <Icon name="check" size={14} /> salvar
          </button>
        </div>
      )}
      <div className="pn-cover-row">
        <span className="field-label">foto de capa</span>
        {panel.cover ? (
          <>
            {/* o corte muda com a largura da tela: mostra os dois, mexendo juntos */}
            <small className="pn-cover-onde">
              <Icon name="smartphone" size={13} /> no celular
            </small>
            <PhotoCrop src={panel.cover} pos={panel.coverPos} aspect={2.2} onChange={(coverPos) => save({ coverPos })} />
            <small className="pn-cover-onde">
              <Icon name="monitor" size={13} /> no computador
            </small>
            <div className="pn-cover-pc ph-fit">
              <FitBackdrop src={panel.cover} pos={panel.coverPos} />
              <img src={panel.cover} alt="" draggable={false} style={photoStyle(panel.coverPos) ?? { objectFit: 'cover' }} />
            </div>
          </>
        ) : (
          <button type="button" className="pn-cover-empty" onClick={() => coverInput.current?.click()} disabled={busy}>
            <Icon name="image" size={22} />
            <span>{busy ? 'enviando…' : 'adicione uma foto do projeto ou do imóvel'}</span>
          </button>
        )}
        <div className="row gap-s">
          {panel.cover && (
            <>
              <button type="button" className="btn small ghost" disabled={busy} onClick={() => coverInput.current?.click()}>
                <Icon name="upload" size={14} /> {busy ? 'enviando…' : 'trocar'}
              </button>
              <button type="button" className="btn small ghost" onClick={() => save({ cover: undefined, coverPos: undefined })}>
                <Icon name="trash" size={14} /> tirar
              </button>
            </>
          )}
        </div>
        <input ref={coverInput} type="file" accept="image/*" hidden onChange={(e) => (void onCover(e.target.files?.[0]), (e.target.value = ''))} />
      </div>

      {projetosCapa.length > 0 && (
        <div className="pn-capas">
          <span className="field-label">foto do projeto em andamento</span>
          {projetosCapa.map((p) => {
            const v = capas[p.id] ?? ''
            return (
              <div key={p.id} className="pn-capa-row">
                <span className="pn-capa-nome">{p.title}</span>
                <span className="pn-capa-opts" role="group" aria-label={`Capa de ${p.title}`}>
                  <button type="button" className={`btn small ${v === '' ? 'primary' : 'ghost'}`} onClick={() => setCapa(p.id, undefined)}>
                    automática
                  </button>
                  <button type="button" className={`btn small ${v === 'pasta' ? 'primary' : 'ghost'}`} onClick={() => setCapa(p.id, 'pasta')}>
                    só a pastinha
                  </button>
                  <button type="button" className={`btn small ${v && v !== 'pasta' ? 'primary' : 'ghost'}`} disabled={busy} onClick={() => (capaAlvo.current = p.id, capaInput.current?.click())}>
                    <Icon name="upload" size={13} /> {v && v !== 'pasta' ? 'trocar foto' : 'escolher foto'}
                  </button>
                </span>
                {v && v !== 'pasta' && <img className="pn-capa-img" src={v} alt="" />}
              </div>
            )
          })}
          <input ref={capaInput} type="file" accept="image/*" hidden onChange={(e) => (void onCapa(e.target.files?.[0]), (e.target.value = ''))} />
        </div>
      )}

      <Field label="Texto de boas-vindas" hint="Em branco, aparece o texto padrão.">
        <textarea rows={2} value={panel.greeting ?? ''} onChange={(e) => save({ greeting: e.target.value })} placeholder="Aqui você acompanha o seu projeto: em que etapa está, quando fica pronto, os pagamentos e os documentos." spellCheck lang="pt-BR" />
      </Field>

      <div className="pn-next-row">
        <span className="field-label">próximo encontro (reunião, visita, apresentação)</span>
        <div className="pn-next-fields">
          <DateInput value={panel.next?.date ?? ''} onChange={(e) => save({ next: { date: e.target.value, text: panel.next?.text ?? '' } })} aria-label="Data do próximo encontro" />
          <input value={panel.next?.text ?? ''} onChange={(e) => save({ next: { date: panel.next?.date ?? '', text: e.target.value } })} placeholder="Ex.: apresentação do layout, às 15h" aria-label="O que vai ser" />
          {(panel.next?.date || panel.next?.text) && (
            <button type="button" className="icon-btn subtle" onClick={() => save({ next: undefined })} aria-label="Tirar o próximo encontro">
              <Icon name="x" size={14} />
            </button>
          )}
        </div>
      </div>

      <div>
        <span className="field-label">blocos do painel (toque para tirar ou colocar)</span>
        <div className="pn-sections">
          {SECTIONS.map((x) => {
            const on = !hide.includes(x.value)
            return (
              <button key={x.value} type="button" className={`pt-chip ${on ? 'is-on' : ''}`} aria-pressed={on} onClick={() => save({ hide: on ? [...hide, x.value] : hide.filter((y) => y !== x.value) })}>
                <Icon name={on ? 'check' : 'plus'} size={13} /> {x.label}
              </button>
            )
          })}
        </div>
      </div>
    </div>
  )
}

/** Quem pode entrar no painel: o e-mail da ficha, os liberados e os pedidos de quem tentou entrar. */
function PanelAccess({ client, save, userId }: { client: Client; save: (patch: Partial<ClientPanel>) => void; userId: string }) {
  const panel = client.panel!
  const [novo, setNovo] = useState('')
  const [gerando, setGerando] = useState(false)
  // link de teste: vale 24 horas, só para ver (não conta visita, não aprova nem manda nada)
  const teste = async () => {
    setGerando(true)
    const t = await gerarTestePainel(userId, panel.token).catch(() => '')
    setGerando(false)
    if (!t) return toast('Não deu para gerar agora. Confira a internet e tente de novo.')
    const base = panelLink(userId, panel.token, panel.short)
    const link = `${base}${base.includes('?') ? '&' : '?'}teste=${t}`
    try {
      await navigator.clipboard.writeText(link)
      toast('Link de teste copiado. Vale 24 horas, só para ver.')
    } catch {
      window.prompt('Link de teste (vale 24 horas, só para ver):', link)
    }
  }
  const low = (x?: string) => (x ?? '').trim().toLowerCase()
  const ficha = low(client.email)
  const fora = (panel.semAcesso ?? []).map(low)
  const lista = [...new Set([...(ficha ? [ficha] : []), ...(panel.acessos ?? []).map(low)])]
  const pedidos = (panel.pedidos ?? []).filter((x) => !lista.includes(x.mail) || fora.includes(x.mail))
  const liberar = (m: string) => {
    m = low(m)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m)) return toast('Confira o e-mail.')
    save({ acessos: m === ficha ? panel.acessos : [...new Set([...(panel.acessos ?? []), m])], semAcesso: (panel.semAcesso ?? []).filter((x) => low(x) !== m), pedidos: (panel.pedidos ?? []).filter((x) => x.mail !== m) })
    toast(`${m} pode entrar no painel.`)
  }
  const tirar = async (m: string) => {
    if (!(await askDelete(`o acesso de ${m} ao painel (sai também dos aparelhos lembrados)`))) return
    save({ acessos: (panel.acessos ?? []).filter((x) => low(x) !== m), semAcesso: [...new Set([...(panel.semAcesso ?? []), m])] })
    toast('Acesso removido.')
  }
  return (
    <div className="pn-acessos">
      <span className="field-label">quem pode entrar</span>
      {!lista.length && <p className="muted small">Sem e-mail na ficha: o primeiro e-mail confirmado no painel fica como o da cliente, e você é avisada.</p>}
      <ul className="pn-acessos-list">
        {lista.map((m) => (
          <li key={m} className={fora.includes(m) ? 'is-fora' : ''}>
            <Icon name={fora.includes(m) ? 'lock' : 'check'} size={14} />
            <span className="grow">
              {m} {m === ficha && <small className="muted">· da ficha</small>}
              {fora.includes(m) && <small className="muted"> · sem acesso</small>}
            </span>
            {fora.includes(m) ? (
              <button type="button" className="link small" onClick={() => liberar(m)}>
                devolver
              </button>
            ) : (
              <button type="button" className="icon-btn subtle" aria-label={`Tirar o acesso de ${m}`} title="tirar o acesso" onClick={() => void tirar(m)}>
                <Icon name="trash" size={14} />
              </button>
            )}
          </li>
        ))}
        {pedidos.map((x) => (
          <li key={x.mail} className="is-pedido">
            <Icon name="alert" size={14} />
            <span className="grow">
              {x.mail} <small className="muted">· pediu para entrar</small>
            </span>
            <button type="button" className="btn small" onClick={() => liberar(x.mail)}>
              liberar
            </button>
            <button type="button" className="link small" onClick={() => save({ pedidos: (panel.pedidos ?? []).filter((y) => y.mail !== x.mail) })}>
              ignorar
            </button>
          </li>
        ))}
      </ul>
      <div className="pn-acessos-add">
        <input type="email" inputMode="email" value={novo} placeholder="liberar outro e-mail" onChange={(e) => setNovo(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && novo && (liberar(novo), setNovo(''))} aria-label="Liberar outro e-mail" />
        <button type="button" className="btn small" disabled={!novo.trim()} onClick={() => (liberar(novo), setNovo(''))}>
          <Icon name="plus" size={14} /> liberar
        </button>
      </div>
      <button type="button" className="link small pn-teste" disabled={gerando} onClick={() => void teste()}>
        <Icon name="link" size={14} /> {gerando ? 'gerando…' : 'copiar link de teste (24 h)'}
      </button>
    </div>
  )
}
