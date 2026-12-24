import { useEffect, useRef, useState } from 'react'
import { DateInput } from './DateInput'
import { useStore } from '../store'
import { useAccess } from '../access'
import { go } from '../router'
import { finaisLiberados, panelLink, removePanelFile, uploadPanelFile } from '../clientPanel'
import { comecaEnvio, terminaEnvio } from '../busy'
import { imageSig, lastVersion, mantemRevisoes, printTemMarca, temMarca, textoDaMarca, readReviewFiles, nomeNaSala, organizarCenas, roomOf, salaDe, sigMatch, removeReviewVersion, REVIEW_DAYS, REVIEW_STATUS, reviewDue, reviewLate, sceneLabel, sceneName, STAGE_INFO, STAGES, stageFor, stageOf, uploadReviewVersion, type ReviewSource, type ReviewStage } from '../review'
import { PAL } from '../palette'
import { Icon } from './Icon'
import { MarcaFixa } from './Marca'
import { imagensExtras, imagensFechadas, partesDoCombo, valorImagemExtra } from '../imagensFechadas'
import { OrganizarCenas, type CenaSolta } from './OrganizarCenas'
import { Badge, Section } from './ui'
import { ask, askDelete, toast } from './dialog'
import type { Client, Project, ReviewScene, ReviewVersion } from '../types'
import { fmtDate, projectPaid, projectTotal, today, uid, whatsappLink } from '../utils'

/* Imagens para aprovação, dentro da demanda: cada cena com as versões enviadas.
   O cliente vê na página dele, marca pontos com comentário e aprova; a resposta volta sozinha para cá. */

const COLOR: Record<ReviewScene['status'], string> = { enviada: PAL.warn, ajustes: PAL.bad, aprovada: PAL.good, descartada: PAL.mist }
const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\b(render|cena|print|final)\b/g, '').replace(/[^a-z0-9]+/g, '')
const NOUN: Record<ReviewStage, string> = { cenas: 'cenas', modelagem: 'prints do modelo', renders: 'imagens', executivo: 'pranchas' }

export function ReviewSection({ p, client, save, onExtra }: { p: Project; client?: Client; save: (patch: Partial<Project>) => void; onExtra?: (x: { title: string; quantity: number; unitPrice: number }) => void }) {
  const { userId, data } = useStore()
  const { has } = useAccess()
  const scenes = p.review ?? []
  const st = data.settings
  const [name, setName] = useState('')
  const [adding, setAdding] = useState(false)
  // etapa aberta: a da última cena enviada, ou a que combina com o serviço
  const serviceName = st.services.find((x) => x.id === p.service)?.name ?? p.title
  const [stage, setStage] = useState<ReviewStage>(() => (scenes.length ? stageOf(scenes[scenes.length - 1]) : stageFor(serviceName)))
  const [sending, setSending] = useState('')
  const many = useRef<HTMLInputElement>(null)
  // organizar por ambiente: antes de enviar (arquivos novos) ou o que já está no ar
  const [org, setOrg] = useState<{ items: CenaSolta[]; list?: ReviewSource[]; pares?: Map<number, ReviewScene>; skipped?: string[] } | null>(null)
  // arquivo final anexado direto (quando não vai por link do Drive)
  const fin = useRef<HTMLInputElement>(null)
  const [enviandoFinal, setEnviandoFinal] = useState('')
  const anexar = async (f?: File) => {
    if (!f) return
    setEnviandoFinal('enviando…')
    try {
      const up = await uploadPanelFile(userId, f)
      save({ finalFile: { name: up.name, url: up.url, ...(up.path ? { path: up.path } : {}), size: up.size } })
      toast('Arquivo anexado: aparece no painel depois do pagamento.')
    } catch {
      toast('Não deu para anexar. Arquivos muito grandes ficam melhor no Drive.')
    } finally {
      setEnviandoFinal('')
      if (fin.current) fin.current.value = ''
    }
  }
  const tirarArquivo = async () => {
    if (!p.finalFile || !(await askDelete(`o arquivo "${p.finalFile.name}"`))) return
    await removePanelFile(userId, { id: '', name: p.finalFile.name, url: p.finalFile.url, ...(p.finalFile.path ? { path: p.finalFile.path } : {}), size: p.finalFile.size ?? 0, type: '', at: '' }).catch(() => undefined)
    save({ finalFile: undefined })
  }
  const box = useRef<HTMLDivElement>(null)
  // veio do "novo envio" (painel do cliente): rola até aqui
  useEffect(() => {
    try {
      if (sessionStorage.getItem('abrir-envio') !== p.id) return
      sessionStorage.removeItem('abrir-envio')
    } catch {
      return
    }
    setTimeout(() => box.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350)
  }, [p.id])
  const panelOn = !!client?.panel?.enabled
  // link que já abre a página do cliente nas imagens
  const link = panelOn ? `${panelLink(userId, client!.panel!.token, client!.panel!.short)}?ver=imagens` : ''
  // combo: cada projeto do pacote tem as suas cenas e renders
  const partes = (p.items ?? []).filter((i) => !i.removed && i.title.trim())
  const [parte, setParte] = useState(() => (partes.length > 1 ? partes.find((i) => !i.deliveredDate)?.id ?? partes[0].id : ''))
  const daParte = (s: ReviewScene) => !parte || s.item === parte || (!s.item && parte === partes[0]?.id)
  const shown = scenes.filter((s) => stageOf(s) === stage && daParte(s))
  // imagens fechadas × escolhidas (deste projeto do combo, se for um)
  const doCombo = partesDoCombo(p).find((i) => i.id === parte)
  const fechadas = imagensFechadas(p, data, doCombo?.id)
  const escolhidas = scenes.filter((s) => stageOf(s) === 'cenas' && s.status === 'aprovada' && (!doCombo || daParte(s))).length
  const mudaFechadas = (v: string) => {
    const imagens = v.trim() === '' ? undefined : Math.max(0, Math.round(Number(v) || 0) - imagensExtras(p, doCombo?.id))
    save(doCombo ? { items: (p.items ?? []).map((i) => (i.id === doCombo.id ? { ...i, imagens } : i)) } : { imagens })
  }
  const approved = scenes.filter((s) => s.status === 'aprovada').length
  // a marca d'água é uma camada por cima das imagens: liga e desliga na hora, sem reenviar nada
  const comMarca = p.reviewMark !== false
  const antigas = scenes.filter((s) => s.versions.length && temMarca(lastVersion(s))).length
  const marca = (v: ReviewVersion) => textoDaMarca(v, st.instagram, st.brandName || st.ownerName)

  const setScenes = (next: ReviewScene[], extraRevision = false) => save({ review: next, ...(extraRevision ? { revisionsUsed: (p.revisionsUsed ?? 0) + 1 } : next.length < (p.review ?? []).length ? { revisionsUsed: mantemRevisoes(p, next) } : {}) })
  const first = () => (client ? `, ${client.name.split(' ')[0]}` : '')
  const pendentes = scenes.filter((s) => s.status === 'enviada' && s.versions.length)
  const prazo = pendentes.map((s) => s.due).filter(Boolean).sort()[0]
  const lembrete = (s: ReviewScene) =>
    `Oi${first()}! Passando para lembrar de “${s.name}” de “${p.title}”, que está esperando a sua resposta${s.due ? ` (o prazo era ${fmtDate(s.due)})` : ''}. É rapidinho: toque na imagem para marcar o que quer ajustar, ou aprove por lá. Demora no retorno e alterações podem mudar a data de entrega (fins de semana e feriados não contam): ${link}`
  const addScene = () => {
    const n = name.trim() || `${STAGE_INFO[stage].one[0].toUpperCase()}${STAGE_INFO[stage].one.slice(1)} ${shown.length + 1}`
    setScenes([...scenes, { id: uid(), name: n, versions: [], status: 'enviada', stage, ...(parte ? { item: parte } : {}) }])
    setName('')
    setAdding(false)
  }
  // vários arquivos de uma vez: cada imagem vira uma cena; um PDF vira uma prancha por folha
  const sendMany = async (files: File[]) => {
    if (!files.length) return
    comecaEnvio()
    try {
    setSending('lendo os arquivos…')
    const { list, skipped } = await readReviewFiles(files)
    // renders: cada um acha sozinho a cena de onde saiu (pelo nome do arquivo ou pela imagem parecida)
    const pares = stage === 'renders' ? await matchRenders(list, scenes.filter(daParte)) : new Map<number, ReviewScene>()
    // o mesmo ambiente da cena de onde o render saiu, ou o que aparece no nome do arquivo
    const salas = list.map((src, i) => (stage === 'executivo' ? '' : (pares.has(i) ? salaDe(pares.get(i)!, scenes) : '') || roomOf(src.name) || ''))
    // várias imagens: primeiro separa por ambiente e ela confere; só depois sobe
    if (list.length > 1 && stage !== 'executivo') return setOrg({ items: list.map((x, i) => ({ id: String(i), src: x.src, room: salas[i] })), list, pares, skipped })
    await subir(list, salas, pares, skipped)
    } catch {
      toast('Não deu para ler os arquivos. Tente de novo.')
    } finally {
      setSending('')
      if (many.current) many.current.value = ''
      terminaEnvio()
    }
  }
  const subir = async (list: ReviewSource[], salas: string[], pares: Map<number, ReviewScene>, skipped: string[]) => {
    comecaEnvio()
    try {
    const made: ReviewScene[] = []
    // cada imagem fica salva assim que sobe (se a internet cair no meio, as que já foram não se perdem)
    const acc = [...scenes]
    const count: Record<string, number> = {}
    const nextOf = (room: string) => {
      const base = scenes.filter((x) => stageOf(x) === stage && daParte(x) && salaDe(x, scenes) === room).length
      count[room] = (count[room] ?? base) + 1
      return nomeNaSala(room, count[room])
    }
    for (const [i, src] of list.entries()) {
      setSending(`enviando ${i + 1} de ${list.length}…`)
      try {
        const v = await uploadReviewVersion(userId, src, 1)
        const cena = pares.get(i)
        const room = salas[i]
        const nm =
          stage === 'executivo' && src.page ? `Prancha ${src.page}`
          : cena && (!room || salaDe(cena, scenes) === room) ? sceneName(cena, scenes)
          : room ? nextOf(room)
          : sceneLabel(stage, shown.length + i + 1)
        const nova: ReviewScene = { id: uid(), name: nm, versions: [v], status: 'enviada', stage, ...(src.page ? { page: src.page } : {}), ...(cena ? { from: cena.id } : {}), ...(room ? { room } : {}), ...(parte ? { item: parte } : {}), due: reviewDue() }
        made.push(nova)
        acc.push(nova)
        setScenes([...acc])
      } catch {
        skipped.push(src.name)
      } finally {
        if (src.src.startsWith('blob:')) URL.revokeObjectURL(src.src)
      }
    }
    setSending('')
    if (many.current) many.current.value = ''
    if (made.length) toast(`${made.length} ${made.length > 1 ? NOUN[stage] : STAGE_INFO[stage].one} no ar para o cliente`)
    if (skipped.length) toast(`Não abriu: ${skipped.slice(0, 3).join(', ')}${skipped.length > 3 ? '…' : ''}. Use JPG, PNG, WEBP ou PDF.`)
    } finally {
      setSending('')
      terminaEnvio()
    }
  }
  const salvarOrg = (ordem: { id: string; room: string }[]) => {
    const o = org
    setOrg(null)
    if (!o) return
    if (!o.list) {
      setScenes(organizarCenas(scenes, ordem))
      toast('Imagens organizadas: o cliente já vê assim.')
      return
    }
    const idx = ordem.map((x) => Number(x.id))
    void subir(idx.map((i) => o.list![i]), ordem.map((x) => x.room), new Map(idx.flatMap((i, k) => (o.pares!.has(i) ? [[k, o.pares!.get(i)!] as [number, ReviewScene]] : []))), o.skipped ?? [])
  }
  const fecharOrg = async () => {
    if (org?.list && !(await ask('Sair sem enviar as imagens?', { confirmLabel: 'Sair' }))) return
    for (const x of org?.list ?? []) if (x.src.startsWith('blob:')) URL.revokeObjectURL(x.src)
    setOrg(null)
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link)
      toast('Link copiado')
    } catch {
      toast('Não deu para copiar agora')
    }
  }
  const msg = `Oi${first()}! ${stage === 'cenas' ? `As cenas de “${p.title}” estão prontas para você escolher antes do render: aprove as que quer, marque o que mudar ou descarte as que não quer` : `As ${NOUN[stage]} de “${p.title}” estão prontas para você ver. Toque na imagem para marcar o que quer ajustar, ou aprove por lá`}${prazo ? `, até ${fmtDate(prazo)}` : ''}. Fica tudo registrado. Demora no retorno e alterações podem mudar a data de entrega (fins de semana e feriados não contam): ${link}`

  if (!has('portal')) return null
  return (
    <Section
      title={`Para o cliente aprovar${scenes.length ? ` · ${approved}/${scenes.filter((s) => s.status !== 'descartada').length}` : ''}`}
      hint={`Escolha a etapa e envie os arquivos (imagens ou PDF, vários de uma vez). O cliente abre a página dele, marca o que quer ajustar e aprova. Cada envio tem ${REVIEW_DAYS} dias úteis para resposta (dá para mudar a data). Nos renders, pedir ajustes conta uma revisão por imagem; nas cenas e na modelagem não conta.`}
      action={
        <button className="btn small ghost" onClick={() => setAdding(true)}>
          <Icon name="plus" size={14} /> Cena
        </button>
      }
    >
      {org && (
        <OrganizarCenas items={org.items} aiKey={st.aiKey} auto={!!org.list} confirmar={org.list ? `enviar ${org.list.length} ${NOUN[stage]}` : 'salvar'} onClose={() => void fecharOrg()} onSave={salvarOrg} />
      )}
      {partes.length > 1 && (
        <div className="rv-partes" role="tablist" aria-label="Projeto do combo">
          {partes.map((i) => (
            <button key={i.id} role="tab" aria-selected={parte === i.id} className={`rv-stage ${parte === i.id ? 'is-on' : ''}`} onClick={() => setParte(i.id)}>
              {i.deliveredDate && <Icon name="check" size={13} />} {i.title}
            </button>
          ))}
        </div>
      )}
      <div ref={box} className="rv-stages" role="tablist" aria-label="Etapa">
        {STAGES.map((k) => {
          const n = scenes.filter((s) => stageOf(s) === k && daParte(s)).length
          return (
            <button key={k} role="tab" aria-selected={stage === k} className={`rv-stage ${stage === k ? 'is-on' : ''}`} onClick={() => setStage(k)}>
              {STAGE_INFO[k].label}
              {n > 0 && <span>{n}</span>}
            </button>
          )
        })}
      </div>
      <p className="small muted rv-stage-help">{STAGE_INFO[stage].admin}</p>
      {stage === 'cenas' && (
        <div className="rv-fechadas small">
          <label>
            imagens fechadas
            <input key={`${parte}-${fechadas}`} type="number" inputMode="numeric" min={0} defaultValue={fechadas || ''} placeholder="0" onFocus={(e) => e.target.select()} onBlur={(e) => e.target.value !== String(fechadas || '') && mudaFechadas(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
          </label>
          {fechadas > 0 && (
            <span>
              <b>{escolhidas}</b> {escolhidas === 1 ? 'escolhida' : 'escolhidas'}
            </span>
          )}
          {fechadas > 0 && escolhidas > fechadas && (
            <span className="rv-amais">
              <b>+{escolhidas - fechadas}</b> a mais
              {onExtra && (
                <button type="button" className="link" onClick={() => onExtra({ title: `+${escolhidas - fechadas} ${escolhidas - fechadas === 1 ? 'imagem' : 'imagens'}${doCombo ? ` | ${doCombo.title.replace(/\s*\|\s*/g, ' ')}` : ''}`, quantity: escolhidas - fechadas, unitPrice: valorImagemExtra(data) })}>
                  lançar adicional
                </button>
              )}
            </span>
          )}
        </div>
      )}

      <div className="rv-send">
        <input ref={many} type="file" accept="image/*,application/pdf,.pdf" multiple hidden className="rv-multi" onChange={(e) => void sendMany([...(e.target.files ?? [])])} />
        <button className="btn primary" disabled={!!sending} onClick={() => many.current?.click()}>
          <Icon name="upload" size={15} /> {sending || `enviar ${NOUN[stage]}`}
        </button>
        {stage !== 'executivo' && shown.filter((s) => s.versions.length).length > 1 && (
          <button className="btn small ghost" disabled={!!sending} onClick={() => setOrg({ items: shown.filter((s) => s.versions.length).map((s) => ({ id: s.id, src: lastVersion(s).url, room: salaDe(s, scenes) })) })}>
            <Icon name="layers" size={14} /> organizar por ambiente
          </button>
        )}
        <label className="rv-mark small">
          <input type="checkbox" checked={comMarca} onChange={(e) => (save({ reviewMark: e.target.checked }), toast(e.target.checked ? "Marca d'água ligada" : "Marca d'água desligada"))} /> marca d'água {comMarca ? 'ligada' : 'desligada'}
        </label>
        {antigas > 0 && <small className="muted rv-marca-nota">{antigas === 1 ? '1 imagem antiga tem' : `${antigas} imagens antigas têm`} a marca gravada: para ligar e desligar, use “substituir” e envie de novo.</small>}
      </div>

      {!panelOn ? (
        <p className="small muted rv-note">
          <Icon name="link" size={14} /> Aparece na página do cliente.{' '}
          {client && (
            <button className="link" onClick={() => go(`clientes/${client.id}`)}>
              ativar a página de {client.name.split(' ')[0]}
            </button>
          )}
        </p>
      ) : (
        scenes.some((s) => s.versions.length) && (
          <div className="row gap-s wrap rv-share">
            {client?.phone && (
              <a className="btn small" href={whatsappLink(client.phone, msg)} target="_blank" rel="noreferrer">
                <Icon name="whatsapp" size={14} /> Mandar no WhatsApp
              </a>
            )}
            <button className="btn small ghost" onClick={() => void copy()}>
              <Icon name="copy" size={14} /> Copiar link
            </button>
          </div>
        )
      )}

      <label className="rv-final">
        <span className="small">
          <Icon name="download" size={14} /> arquivos finais (link do Drive)
        </span>
        <input type="url" inputMode="url" value={p.finalLink ?? ''} placeholder="cole aqui o link da pasta" onChange={(e) => save({ finalLink: e.target.value.trim() || undefined })} onPaste={() => setTimeout(() => toast('Link salvo.'), 0)} />
        <small className="muted">Aparece no painel do cliente depois do pagamento. Os arquivos pesados ficam no Drive, organizados do seu jeito.</small>
      </label>
      {(p.finalLink || p.finalFile) && !finaisLiberados(p) && (
        <p className="rv-libera small">
          <Icon name="lock" size={14} /> esperando o pagamento para aparecer no painel
          <button type="button" className="btn small ghost" onClick={() => save({ finaisLiberados: today() })}>
            liberar mesmo assim
          </button>
        </p>
      )}
      {p.finaisLiberados && projectTotal(p) - projectPaid(p) > 0.5 && (
        <p className="rv-libera small">
          <Icon name="check" size={14} /> liberado antes do pagamento
          <button type="button" className="btn small ghost" onClick={() => save({ finaisLiberados: undefined })}>
            desfazer
          </button>
        </p>
      )}
      <div className="rv-final-mais">
        <input ref={fin} type="file" hidden accept=".dwg,.dxf,.pdf,.zip,.rar,.7z,.skp,.rvt,.png,.jpg,.jpeg" onChange={(e) => void anexar(e.target.files?.[0])} />
        {p.finalFile ? (
          <span className="rv-final-file">
            <Icon name="file" size={14} /> <a href={p.finalFile.url} target="_blank" rel="noreferrer">{p.finalFile.name}</a>
            <button type="button" className="icon-btn" title="tirar o arquivo" aria-label="Tirar o arquivo" onClick={() => void tirarArquivo()}>
              <Icon name="trash" size={14} />
            </button>
          </span>
        ) : (
          <button type="button" className="btn small ghost" disabled={!!enviandoFinal} onClick={() => fin.current?.click()}>
            <Icon name="upload" size={14} /> {enviandoFinal || 'anexar o arquivo (DWG, PDF, ZIP)'}
          </button>
        )}
        <label className="rv-final-wpp small">
          <input type="checkbox" checked={!!p.finalSentAt} onChange={(e) => save({ finalSentAt: e.target.checked ? today() : undefined })} /> enviado pelo WhatsApp
          {p.finalSentAt && <DateInput value={p.finalSentAt} onChange={(e) => e.target.value && save({ finalSentAt: e.target.value })} aria-label="Data do envio pelo WhatsApp" />}
        </label>
      </div>

      {adding && (
        <div className="row gap-s rv-add">
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addScene()} placeholder={`Nome (ex.: sala · vista 1)`} />
          <button className="btn small primary" onClick={addScene}>
            Criar
          </button>
          <button className="btn small ghost" onClick={() => setAdding(false)}>
            Cancelar
          </button>
        </div>
      )}

      {shown.length === 0 && !adding ? (
        <p className="muted small">Nada em “{STAGE_INFO[stage].label}” ainda. Toque em “enviar {NOUN[stage]}” e escolha os arquivos: cada um entra em ordem ({sceneLabel(stage, 1)}, {sceneLabel(stage, 2)}…).</p>
      ) : (
        <div className="rv-groups">
          {groupByRoom(shown, scenes).map(([room, items]) => (
            <div key={room || '-'} className="rv-group">
              {room && (
                <h4 className="rv-room">
                  {room} <span>{items.length}</span>
                </h4>
              )}
        <div className="rv-list">
          {items.map((s) => (
            <SceneCard
              label={sceneName(s, scenes)}
              key={s.id}
              s={s}
              userId={userId}
              marca={comMarca ? marca : undefined}
              cenas={stage === 'renders' ? scenes.filter((x) => (stageOf(x) === 'cenas' || stageOf(x) === 'modelagem') && daParte(x) && x.versions.length) : []}
              onChange={(next, rev) => setScenes(scenes.map((x) => (x.id === s.id ? next : x)), rev)}
              remind={panelOn && client?.phone ? whatsappLink(client.phone, lembrete(s)) : undefined}
              onDelete={async () => {
                if (!(await askDelete(`“${s.name}”${s.versions.length ? ` e as ${s.versions.length} versões` : ''}`))) return
                for (const v of s.versions) await removeReviewVersion(userId, v)
                if (s.base) await removeReviewVersion(userId, s.base)
                setScenes(scenes.filter((x) => x.id !== s.id))
              }}
            />
          ))}
        </div>
            </div>
          ))}
        </div>
      )}
    </Section>
  )
}

function SceneCard({ s, label, userId, marca, cenas, onChange, onDelete, remind }: { s: ReviewScene; label: string; userId: string; marca?: (v: ReviewVersion) => string; cenas: ReviewScene[]; onChange: (s: ReviewScene, extraRevision?: boolean) => void; onDelete: () => void; remind?: string }) {
  const last = s.versions.length ? lastVersion(s) : undefined
  const [shown, setShown] = useState<number | null>(null)
  const v = s.versions.find((x) => x.n === shown) ?? last
  const [busy, setBusy] = useState(false)
  const [rename, setRename] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const printIn = useRef<HTMLInputElement>(null)
  // print do SketchUp para o cliente arrastar e comparar com o render
  const putPrint = async (f?: File) => {
    if (!f) return
    setBusy(true)
    try {
      const { list } = await readReviewFiles([f])
      if (!list[0]) throw new Error('formato')
      const b = await uploadReviewVersion(userId, list[0], 0)
      for (const x of list) if (x.src.startsWith('blob:')) URL.revokeObjectURL(x.src)
      if (s.base) await removeReviewVersion(userId, s.base)
      onChange({ ...s, base: b })
      toast('Print no ar: o cliente arrasta para comparar com o render')
    } catch {
      toast('Não deu para enviar. Use JPG, PNG ou WEBP.')
    } finally {
      setBusy(false)
      if (printIn.current) printIn.current.value = ''
    }
  }
  const dropPrint = async () => {
    if (!s.base) return
    await removeReviewVersion(userId, s.base)
    onChange({ ...s, base: undefined })
  }
  // o que dá para comparar com este render: a cena ligada (ou de mesmo nome) e o print
  const cena = stageOf(s) === 'renders' ? (s.from && cenas.find((x) => x.id === s.from)) || cenas.find((x) => x.name.trim().toLowerCase() === s.name.trim().toLowerCase()) : undefined
  const cenaV = cena && cena.versions.length ? cena.versions.find((x) => x.n === cena.approvedVersion) ?? lastVersion(cena) : undefined
  const bases = [...(cenaV ? [{ url: cenaV.url, label: 'cena', marca: temMarca(cenaV) }] : []), ...(stageOf(s) === 'renders' && s.base ? [{ url: s.base.url, label: 'print', marca: printTemMarca(s.base) }] : [])]
  const [vs, setVs] = useState<string | null>(null)
  const pick = bases.find((b) => b.label === vs)
  const [cut, setCut] = useState(50)
  const shotRef = useRef<HTMLElement>(null)
  const dragging = useRef(false)
  const moveCut = (e: React.PointerEvent) => {
    const r = shotRef.current?.getBoundingClientRect()
    if (r) setCut(Math.round(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100))))
  }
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
      // PDF: pega a mesma folha desta prancha
      const { list } = await readReviewFiles([f])
      const src: ReviewSource | undefined = list.find((x) => x.page === s.page) ?? list[0]
      if (!src) throw new Error('formato')
      const nv = await uploadReviewVersion(userId, src, n)
      for (const x of list) if (x.src.startsWith('blob:')) URL.revokeObjectURL(x.src)
      onChange({ ...s, versions: [...s.versions, nv], status: 'enviada', approvedAt: undefined, approvedVersion: undefined, by: undefined, via: undefined, due: reviewDue(), remindedAt: undefined })
      setShown(null)
      toast(`Versão ${n} enviada · já aparece para o cliente`)
    } catch {
      toast('Não deu para enviar. Use JPG, PNG, WEBP ou PDF e tente de novo.')
    } finally {
      setBusy(false)
      if (file.current) file.current.value = ''
    }
  }
  const swapIn = useRef<HTMLInputElement>(null)
  const swap = async (f?: File) => {
    if (!f || !v) return
    setBusy(true)
    try {
      const { list } = await readReviewFiles([f])
      const src: ReviewSource | undefined = list.find((x) => x.page === s.page) ?? list[0]
      if (!src) throw new Error('formato')
      const nv = await uploadReviewVersion(userId, src, v.n)
      for (const x of list) if (x.src.startsWith('blob:')) URL.revokeObjectURL(x.src)
      await removeReviewVersion(userId, v)
      onChange({ ...s, versions: s.versions.map((x) => (x.id === v.id ? { ...nv, pins: x.pins, note: x.note } : x)) })
      toast(`Imagem da v${v.n} substituída`)
    } catch {
      toast('Não deu para substituir. Use JPG, PNG, WEBP ou PDF.')
    } finally {
      setBusy(false)
      if (swapIn.current) swapIn.current.value = ''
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
          <input autoFocus defaultValue={label} onBlur={(e) => (onChange({ ...s, name: e.target.value.trim() || s.name }), setRename(false))} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
        ) : (
          <button className="rv-name" onClick={() => setRename(true)} title="Renomear">
            {label}
          </button>
        )}
        {s.versions.length > 0 && <Badge color={COLOR[s.status]}>{s.status === 'aprovada' && s.approvedVersion ? `aprovada · v${s.approvedVersion}` : REVIEW_STATUS[s.status]}</Badge>}
        <button className="icon-btn" onClick={onDelete} aria-label="Apagar cena" title="Apagar cena">
          <Icon name="trash" size={14} />
        </button>
      </header>
      {s.status === 'aprovada' && s.modelagemOk && <small className="muted rv-modok">modelagem confirmada em {fmtDate(s.modelagemOk.slice(0, 10))}</small>}

      {v ? (
        <>
          <figure
            ref={shotRef}
            className={`rv-shot ${s.status === 'descartada' ? 'is-off' : ''} ${pick ? 'is-compare' : ''}`}
            onPointerDown={(e) => { if (!pick) return; dragging.current = true; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); moveCut(e) }}
            onPointerMove={(e) => dragging.current && moveCut(e)}
            onPointerUp={() => (dragging.current = false)}
            onPointerCancel={() => (dragging.current = false)}
          >
            <img src={v.url} alt={`${s.name} · versão ${v.n}`} loading="lazy" draggable={false} />
            {marca && <MarcaFixa v={v} outra={pick} cut={cut} text={marca(v)} />}
            {pick && (
              <>
                <img className="cpr-before" src={pick.url} alt={pick.label} draggable={false} style={{ clipPath: `inset(0 ${100 - cut}% 0 0)` }} />
                <span className="cpr-cut" style={{ left: `${cut}%` }}>
                  <i>
                    <Icon name="chevronL" size={11} />
                    <Icon name="chevronR" size={11} />
                  </i>
                </span>
                <span className="cpr-tag is-l">{pick.label}</span>
              </>
            )}
            {bases.length > 0 && (
              <span className="cpr-cmp" onPointerDown={(e) => e.stopPropagation()}>
                {pick ? (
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
                    <Icon name="layers" size={12} /> <span>comparar<span className="rv-longo"> com {b.label === 'print' ? 'o print' : 'a cena'}</span></span>
                  </button>
                ))
                )}
              </span>
            )}
            {!pick && (v.pins ?? []).map((x, i) => (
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
            <input ref={swapIn} type="file" accept="image/*,application/pdf,.pdf" hidden onChange={(e) => void swap(e.target.files?.[0])} />
            <span className="rv-vtools">
              <button className="icon-btn" disabled={busy} onClick={() => swapIn.current?.click()} aria-label={`Substituir a v${v.n}`} title={`substituir a v${v.n}`}>
                <Icon name="upload" size={14} />
              </button>
              <button className="icon-btn" onClick={() => void dropVersion()} aria-label={`Apagar a v${v.n}`} title={`apagar a v${v.n}`}>
                <Icon name="trash" size={14} />
              </button>
            </span>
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
                <DateInput value={s.due ?? ''} min={today()} onChange={(e) => onChange({ ...s, due: e.target.value || undefined })} aria-label="Prazo para o cliente responder" />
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
          {cenas.length > 0 && (
            <label className="rv-from small">
              <Icon name="layers" size={14} /> comparar com a cena
              <select value={s.from ?? ''} onChange={(e) => onChange({ ...s, from: e.target.value || undefined })} aria-label="Cena para o cliente comparar com este render">
                <option value="">nenhuma</option>
                {cenas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {stageOf(s) === 'renders' && (
            <div className="rv-print">
              <input ref={printIn} type="file" accept="image/*" hidden onChange={(e) => void putPrint(e.target.files?.[0])} />
              {s.base ? (
                <>
                  <img src={s.base.url} alt="" />
                  <span className="small grow">print<span className="rv-longo"> para comparar</span></span>
                  <button className="btn small ghost" disabled={busy} onClick={() => printIn.current?.click()}>trocar</button>
                  <button className="icon-btn" onClick={() => void dropPrint()} aria-label="Tirar o print" title="tirar o print">
                    <Icon name="x" size={14} />
                  </button>
                </>
              ) : (
                <button className="btn small" disabled={busy} onClick={() => printIn.current?.click()}>
                  <Icon name="layers" size={14} /> pôr print para comparar
                </button>
              )}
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

      <input ref={file} type="file" accept="image/*,application/pdf,.pdf" hidden onChange={(e) => void upload(e.target.files?.[0])} />
      <button className="btn small rv-up" disabled={busy} onClick={() => file.current?.click()}>
        <Icon name="upload" size={14} /> {busy ? 'enviando…' : last ? `Enviar versão ${last.n + 1}` : 'Enviar versão 1'}
      </button>
    </article>
  )
}

/** Cenas agrupadas por ambiente (só quando há mais de um ambiente). */
function groupByRoom(list: ReviewScene[], all: ReviewScene[]): [string, ReviewScene[]][] {
  const m = new Map<string, ReviewScene[]>()
  for (const s of list) {
    const r = salaDe(s, all)
    m.set(r, [...(m.get(r) ?? []), s])
  }
  if (m.size < 2) return [['', list]]
  return [...m.entries()].sort((a, b) => (a[0] ? 0 : 1) - (b[0] ? 0 : 1))
}

/** Liga cada render à cena de onde saiu: primeiro pelo nome, depois pela imagem mais parecida (uma cena para cada render). */
async function matchRenders(list: ReviewSource[], scenes: ReviewScene[]): Promise<Map<number, ReviewScene>> {
  const out = new Map<number, ReviewScene>()
  const cenas = scenes.filter((x) => (stageOf(x) === 'cenas' || stageOf(x) === 'modelagem') && x.versions.length && x.status !== 'descartada')
  if (!cenas.length) return out
  const used = new Set<string>()
  list.forEach((src, i) => {
    const c = cenas.find((x) => !used.has(x.id) && norm(x.name) && norm(x.name) === norm(src.name))
    if (c) (out.set(i, c), used.add(c.id))
  })
  const free = list.map((_, i) => i).filter((i) => !out.has(i))
  if (!free.length) return out
  const cs = await Promise.all(cenas.map((c) => imageSig(c.versions[c.versions.length - 1].url)))
  const rs = await Promise.all(free.map((i) => imageSig(list[i].src)))
  const pairs: { i: number; c: number; v: number }[] = []
  free.forEach((i, a) =>
    cenas.forEach((c, b) => {
      if (used.has(c.id)) return
      let v = sigMatch(rs[a], cs[b])
      const ra = roomOf(list[i].name), rb = roomOf(c.name)
      if (ra && rb) v += ra === rb ? 0.15 : -0.3
      pairs.push({ i, c: b, v })
    }),
  )
  pairs.sort((x, y) => y.v - x.v)
  for (const p of pairs) {
    if (p.v < 0.35 || out.has(p.i) || used.has(cenas[p.c].id)) continue
    out.set(p.i, cenas[p.c])
    used.add(cenas[p.c].id)
  }
  // sem imagem que decida: mesmo ambiente; sem ambiente no nome, a cena de mesmo número
  list.forEach((src, i) => {
    if (out.has(i)) return
    const r = roomOf(src.name)
    const c = r ? cenas.find((x) => !used.has(x.id) && roomOf(x.name) === r) : cenas.filter((x) => !used.has(x.id))[0]
    if (c) (out.set(i, c), used.add(c.id))
  })
  return out
}
