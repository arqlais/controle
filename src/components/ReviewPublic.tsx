import { MarcaFixa } from './Marca'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { avisar } from '../avisarEnvio'
import { readShortCode } from '../linkPack'
import type { PanelPayload, PanelProject } from '../clientPanel'
import { printTemMarca, temMarca, textoDaMarca, STAGE_INFO, STAGES, type ReviewFeedback, type ReviewStage } from '../review'
import { fmtDate, today, uid, whatsappLink, PRAZO_NOTA } from '../utils'
import { Icon } from './Icon'

/* Página do cliente: imagens para aprovar. Ele toca na imagem para marcar o que quer ajustar
   (cada ponto com um comentário), compara com a versão anterior e aprova ou pede ajustes. */

type Scene = NonNullable<PanelProject['review']>[number]
type Base = { url: string; label: string; marca?: boolean } // marca: já tem a marca d'água gravada
type Draft = { id: string; x: number; y: number; text: string }
type Sent = { ok: boolean; at: string; drop?: boolean; de?: string } // de: a situação da cena quando ele respondeu

const sentKey = (token: string, scene: string, n: number) => `imagens:${token}:${scene}:${n}`
const readSent = (k: string): Sent | null => {
  try {
    return JSON.parse(localStorage.getItem(k) || 'null') as Sent | null
  } catch {
    return null
  }
}

/** Cena pedida no link (o que o cliente manda pelo WhatsApp ao falar de uma imagem). */
export const cenaDoLink = () => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('cena') ?? ''
/** Mensagem pronta para falar de uma imagem: qual é, de qual projeto, o que ele já escreveu e o link que abre nela. */
function falarDaCena(d: PanelPayload, p: PanelProject | undefined, s: Scene, one: string, v: number, escrito: string[]) {
  // o endereço /c/# mostra a prévia do painel na conversa
  const aqui = window.location.href.split('?')[0].replace('/#/c/', '/c/#')
  const link = /\/c\/?#|#\/(c|cliente)\//.test(aqui) ? `${aqui}?ver=imagens&cena=${s.id}` : ''
  const proj = p?.parts?.find((x) => x.id === s.item)?.title ?? p?.title
  const nome = `“${s.name}”${s.versions.length > 1 ? ` (versão ${v})` : ''}`
  const oi = `Oi${d.owner ? `, ${d.owner.split(' ')[0]}` : ''}! Quero falar sobre a ${one} ${nome}${proj ? ` de “${proj}”` : ''}.`
  return whatsappLink(d.phone!, [oi, link, escrito.join('\n')].filter(Boolean).join('\n\n') + '\n\n')
}

/** Quantas cenas esperam a resposta do cliente (para o número no menu). */
// o que falta o cliente responder; quando os renders já chegaram, as cenas (prints) ficaram para trás e não contam
export const scenesToReview = (d: PanelPayload) =>
  d.projects
    .filter((p) => !p.deliveredDate)
    .flatMap((p) => {
      const all = p.review ?? []
      const renders = all.some((s) => ((s.stage as ReviewStage) ?? 'renders') === 'renders' && s.versions.length)
      return all.filter((s) => !(renders && s.stage === 'cenas'))
    })
    .filter((s) => s.status === 'enviada' && s.versions.length).length
const SOON: Record<ReviewStage, string> = {
  cenas: 'As cenas chegam aqui para você escolher.',
  modelagem: 'O modelo 3D chega aqui para você conferir.',
  renders: 'As imagens finais chegam aqui.',
  executivo: 'As pranchas chegam aqui.',
}
const stageOf = (s: Scene): ReviewStage => (s.stage as ReviewStage) ?? 'renders'

/** Imagens juntas por ambiente, na ordem em que cada ambiente aparece. */
const porSala = (list: Scene[]) => {
  const m = new Map<string, Scene[]>()
  for (const s of list) m.set(s.room ?? '', [...(m.get(s.room ?? '') ?? []), s])
  return [...m.entries()]
}

/** Este projeto contratou a modelagem? (no combo, vale o projeto da cena) */
const comModelagem = (p: PanelProject | undefined, s: Scene) => (p?.parts?.length ? p.parts.find((x) => x.id === (s.item ?? p.parts?.[0]?.id))?.modelagem : p?.modelagem)
/** O que dá para ajustar em cada etapa: antes do render, livre dentro do conceito (ou pontual, se a modelagem veio do cliente); no render, o combinado por imagem. */
function sobreAjustes(p: PanelProject | undefined, s: Scene | undefined): string {
  if (!p || !s) return ''
  const k = stageOf(s)
  if (k === 'cenas' || k === 'modelagem') {
    const m = comModelagem(p, s)
    return m ? 'Os ajustes são dentro do conceito já criado.' : m === false ? 'Os ajustes aqui são pontuais: blocos, vegetação e texturas.' : ''
  }
  const n = k === 'renders' ? (p.revisions?.included ?? 0) : 0
  return n > 0 ? `Cada imagem inclui ${n === 1 ? '1 ajuste' : `${n} ajustes`}. Junte tudo numa resposta só.` : ''
}
const modKey = (token: string, p: string, item?: string) => `modelagem-ok:${token}:${p.split('~')[0]}:${item ?? ''}`

/** Prazo num lugar só: as imagens que esperam resposta e a data, quando é a mesma para todas (senão cada uma mostra a sua). */
function prazoDe(list: Scene[], token: string, feitos: Feitos) {
  const esperam = list.filter((s) => s.versions.length && s.status === 'enviada' && respostaDe(s, token, feitos) === 'falta')
  const datas = [...new Set(esperam.map((s) => s.due ?? ''))]
  return { esperam: esperam.length, data: datas.length === 1 ? datas[0] : '' }
}
function Prazo({ data }: { data: string }) {
  return (
    <p className={`cpr-due ${data < today() ? 'is-late' : ''}`}>
      <Icon name="clock" size={13} /> {data < today() ? `O prazo para responder era ${fmtDate(data)}. Responda assim que puder.` : `Responda até ${fmtDate(data)}`}
    </p>
  )
}

/** Em que etapa ele escolhe as imagens: nas cenas ou, se não houver, nos prints do modelo. Com o render pronto, a escolha já passou. */
function ondeEscolhe(p: PanelProject | undefined, so?: Scene): ReviewStage | undefined {
  const tem = (k: ReviewStage) => (p?.review ?? []).some((s) => stageOf(s) === k && s.versions.length && (!so || (s.item ?? p?.parts?.[0]?.id) === (so.item ?? p?.parts?.[0]?.id)))
  return tem('renders') ? undefined : tem('cenas') ? 'cenas' : tem('modelagem') ? 'modelagem' : undefined
}
const fechou = (p: PanelProject | undefined, s: Scene) => (p?.parts?.length ? (p.parts.find((x) => x.id === (s.item ?? p.parts?.[0]?.id))?.imagens ?? 0) : (p?.imagens ?? 0))

/** Quantas cenas ele já escolheu, das que fechou. Nunca bloqueia: passou do combinado, avisa que está tudo bem. */
type Feitos = Record<string, Sent>
type Resposta = 'aprovada' | 'ajustes' | 'nao' | 'falta'
/** A resposta que vale agora: a que ele acabou de dar ou a que já está na demanda (a mais nova). */
function respostaDe(s: Scene, token: string, feitos: Feitos): Resposta {
  const r = feitos[s.id] ?? readSent(sentKey(token, s.id, s.versions[s.versions.length - 1].n))
  const dada = r ? (r.drop ? 'nao' : r.ok ? 'aprovada' : 'ajustes') : undefined
  if (dada && r?.de === s.status) return dada
  if (s.status === 'aprovada') return 'aprovada'
  if (s.status === 'descartada') return 'nao'
  return dada ?? (s.status === 'ajustes' ? 'ajustes' : 'falta')
}
const RESPOSTA: Record<Resposta, [string, string, string]> = { aprovada: ['aprovada', 'aprovadas', 'check'], ajustes: ['com ajustes', 'com ajustes', 'pen'], nao: ['não quis', 'não quis', 'x'], falta: ['falta ver', 'faltam', 'clock'] }

/** Teste do passo a passo (só a dona, "testar como cliente"): tudo começa sem resposta e nada é enviado nem guardado. */
const emTreino = (token: string) => token.startsWith('treino')
function Treino({ items, token, feitos }: { items: Item[]; token: string; feitos: Feitos }) {
  const lista = items.filter((x) => x.s.versions.length).map((x) => ({ s: x.s, r: respostaDe(x.s, token, feitos) }))
  const tem = (k: Resposta) => lista.some((x) => x.r === k)
  const passos: [string, boolean][] = [
    ['toque em “aprovar” na imagem que ele quer', tem('aprovada')],
    ['toque num ponto da imagem, escreva e “pedir ajustes”', tem('ajustes')],
    ['toque em “não quero esta cena”', tem('nao')],
    ['responda todas e confira no final', !tem('falta')],
  ]
  const vez = passos.findIndex(([, ok]) => !ok)
  return (
    <div className="cpr-treino" role="status">
      <header>
        <b>teste · nada é enviado</b>
        <button type="button" className="link" onClick={() => window.location.reload()}>
          recomeçar
        </button>
      </header>
      <ol>
        {passos.map(([t, ok], i) => (
          <li key={t} className={ok ? 'is-ok' : i === vez ? 'is-vez' : ''}>
            <i>{ok ? <Icon name="check" size={12} /> : i + 1}</i> {t}
          </li>
        ))}
      </ol>
    </div>
  )
}

/** Conferência: todas as imagens lado a lado com a resposta de cada uma. Tocar numa volta para ela. */
function Conferir({ scenes, projeto, d, token, feitos, total, onIr, botao }: { scenes: Scene[]; projeto: string; d: PanelPayload; token: string; feitos: Feitos; total: number; onIr: (id: string) => void; botao?: React.Ref<HTMLButtonElement> }) {
  const [aberta, setAberta] = useState(false)
  const lista = scenes.filter((s) => s.versions.length).map((s) => ({ s, r: respostaDe(s, token, feitos) }))
  const n = (k: Resposta) => lista.filter((x) => x.r === k).length
  const faltam = n('falta')
  // respondeu a última que faltava: a conferência abre sozinha
  const antes = useRef(faltam)
  useEffect(() => {
    const era = antes.current
    antes.current = faltam
    if (!era || faltam) return
    const t = window.setTimeout(() => setAberta(true), 700)
    return () => window.clearTimeout(t)
  }, [faltam])
  useEffect(() => {
    if (!aberta) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setAberta(false)
    window.addEventListener('keydown', k)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', k)
      document.body.style.overflow = ''
    }
  }, [aberta])
  if (lista.length < 2) return null
  const ir = (id: string) => (setAberta(false), window.setTimeout(() => onIr(id), 60))
  const partes = (['aprovada', 'ajustes', 'nao', 'falta'] as Resposta[]).filter((k) => n(k) > 0).map((k) => `${n(k)} ${RESPOSTA[k][n(k) > 1 ? 1 : 0]}`)
  const linhas = lista.filter((x) => x.r !== 'falta').map((x) => `${x.s.name}: ${RESPOSTA[x.r][0]}`)
  const quem = (d.owner || d.studio).split(' ')[0]
  return (
    <>
      <button ref={botao} type="button" className="btn cpr-conferir" onClick={() => setAberta(true)}>
        <Icon name="grid" size={15} /> conferir minhas respostas <small>{lista.length - faltam}/{lista.length}</small>
      </button>
      {aberta &&
        createPortal(
          <div className="cp-layer cpr-ok-bg" onClick={(e) => e.target === e.currentTarget && setAberta(false)}>
            <div className="cpr-cf" role="dialog" aria-modal aria-label="Conferir as respostas">
              <header>
                <span>
                  <b>{faltam ? 'suas respostas até aqui' : 'tudo respondido'}</b>
                  <small>{partes.join(' · ')}</small>
                </span>
                <button type="button" className="icon-btn" onClick={() => setAberta(false)} aria-label="Fechar">
                  <Icon name="x" size={16} />
                </button>
              </header>
              <div className="cpr-cf-lista">
                {lista.map(({ s, r }) => (
                  <button key={s.id} type="button" className={`is-${r}`} onClick={() => ir(s.id)} aria-label={`${s.name}: ${RESPOSTA[r][0]}`}>
                    <img src={s.versions[s.versions.length - 1].url} alt="" draggable={false} />
                    <b>{s.name}</b>
                    <small>
                      <Icon name={RESPOSTA[r][2] as 'check'} size={12} /> {RESPOSTA[r][0]}
                    </small>
                  </button>
                ))}
              </div>
              <footer>
                <p>{faltam ? 'Cada resposta já fica guardada.' : total > n('aprovada') && n('ajustes') > 0 ? `Seu pacote tem ${total} ${total === 1 ? 'imagem' : 'imagens'}. Toque nas que têm ajustes e escolha as que você quer.` : 'Quer mudar alguma? Toque na imagem.'}</p>
                {faltam ? (
                  <button type="button" className="btn primary" onClick={() => ir(lista.find((x) => x.r === 'falta')!.s.id)}>
                    responder {faltam > 1 ? `as ${faltam} que faltam` : 'a que falta'}
                  </button>
                ) : emTreino(token) ? (
                  <>
                    <p>Aqui ele toca em “avisar que terminei” e esta lista chega no seu WhatsApp.</p>
                    <button type="button" className="btn primary" onClick={() => window.location.reload()}>
                      recomeçar o teste
                    </button>
                  </>
                ) : d.phone ? (
                  <a className="btn primary" href={whatsappLink(d.phone, `Oi, ${quem}! Terminei de ver as imagens de “${projeto}”: ${partes.join(', ')}.\n\n${linhas.join('\n')}`)} target="_blank" rel="noreferrer" onClick={() => setAberta(false)}>
                    <Icon name="whatsapp" size={15} /> avisar que terminei
                  </a>
                ) : (
                  <button type="button" className="btn primary" onClick={() => setAberta(false)}>
                    está tudo certo
                  </button>
                )}
              </footer>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}

function Contador({ p, token, feitos, so }: { p: PanelProject; token: string; feitos: Feitos; so?: Scene }) {
  const k = ondeEscolhe(p, so)
  const cenas = k ? (p.review ?? []).filter((s) => stageOf(s) === k && s.versions.length) : []
  const parteDe = (s: Scene) => p.parts?.find((x) => x.id === (s.item ?? p.parts?.[0]?.id))
  const partes = p.parts?.length ? p.parts.filter((x) => cenas.some((s) => parteDe(s)?.id === x.id) && (!so || parteDe(so)?.id === x.id)) : []
  const linhas = p.parts?.length ? partes.map((x) => ({ id: x.id, nome: partes.length > 1 ? x.title : '', total: x.imagens ?? 0, cenas: cenas.filter((s) => parteDe(s)?.id === x.id) })) : [{ id: p.id, nome: '', total: p.imagens ?? 0, cenas }]
  return (
    <>
      {linhas
        .filter((l) => l.total > 0 && l.cenas.length > 0)
        .map((l) => {
          const n = l.cenas.filter((s) => respostaDe(s, token, feitos) === 'aprovada').length
          const mais = n - l.total
          return (
            <div key={l.id} className="cpr-conta" role="status">
              {l.nome && <small>{l.nome}</small>}
              <p>
                <b>
                  {n}/{l.total}
                </b>{' '}
                imagens escolhidas
              </p>
              <i aria-hidden>
                <u style={{ width: `${Math.min(100, (n / l.total) * 100)}%` }} />
              </i>
              {mais >= 0 && <small>{mais === 0 ? 'Pacote completo. Quer mais? A gente faz, como adicional.' : `${mais} a mais que o pacote. Tudo bem, a gente faz! ${mais === 1 ? 'Entra como adicional.' : 'Entram como adicionais.'}`}</small>}
            </div>
          )
        })}
    </>
  )
}

type Item = { s: Scene; stage: ReviewStage; bases: Base[]; p: PanelProject }

export function ReviewPublic({ d, owner, token, preview, swipe, dona, sid = 'pn-imagens' }: { dona?: boolean; d: PanelPayload; owner: string; token: string; preview?: boolean; swipe?: boolean; sid?: string }) {
  // o que ele respondeu agora: o contador de imagens muda na hora
  const [feitos, setFeitos] = useState<Feitos>({})
  const onSent = (id: string, r: Sent) => setFeitos((f) => ({ ...f, [id]: r }))
  const list = d.projects.filter((p) => p.review?.length || p.finalLink || p.waitPay || p.stages?.length)
  if (!list.length) return null
  // projeto entregue sem nada para aprovar não mostra "para você aprovar" vazio
  const pendente = list.some((p) => !p.deliveredDate && (p.review ?? []).some((x) => x.status === 'enviada' && x.versions.length))
  const who = d.owner || d.studio
  // celular: uma imagem por vez, deslizando para o lado
  if (swipe) {
    const items: Item[] = list.flatMap((p) => {
      const all = p.review ?? []
      const cenas = all.filter((x) => (stageOf(x) === 'cenas' || stageOf(x) === 'modelagem') && x.versions.length)
      const renders = all.filter((x) => stageOf(x) === 'renders')
      const baseOf = (s: Scene): Base[] => {
        const c = (s.from && cenas.find((x) => x.id === s.from)) || cenas.find((x) => x.name.trim().toLowerCase() === s.name.trim().toLowerCase()) || (cenas.length === renders.length ? cenas[renders.indexOf(s)] : undefined)
        const v = c && (c.versions.find((x) => x.n === c.approvedVersion) ?? c.versions[c.versions.length - 1])
        return [...(v ? [{ url: v.url, label: 'cena', marca: temMarca(v) }] : []), ...(s.base ? [{ url: s.base.url, label: 'print', marca: printTemMarca(s.base) }] : [])]
      }
      const hasRenders = renders.some((x) => x.versions.length)
      return STAGES.filter((k) => !(hasRenders && k === 'cenas')).flatMap((k) => porSala(all.filter((s) => stageOf(s) === k && s.versions.length)).flatMap(([, x]) => x).map((s) => ({ s, stage: k, bases: k === 'renders' ? baseOf(s) : [], p })))
    })
    return (
      <section id={sid} className="cpr is-swipe">
        {list.map((p) =>
          p.finalLink ? (
            <a key={p.id} className="cm-linha" href={p.finalLink} target="_blank" rel="noreferrer">
              <Icon name="folder" size={18} />
              <span>
                <b>arquivos finais{list.length > 1 ? ` · ${p.title}` : ''}</b>
                <small>abrir pasta</small>
              </span>
              <Icon name="chevronR" size={16} />
            </a>
          ) : p.waitPay ? (
            <div key={p.id} className="cm-linha">
              <Icon name="lock" size={18} />
              <span>
                <b>arquivos finais prontos</b>
                <small>liberados depois do pagamento</small>
              </span>
            </div>
          ) : null,
        )}
        {emTreino(token) && items.length > 0 && <Treino items={items} token={token} feitos={feitos} />}
        {items.length > 0 ? <Swipe feitos={feitos} onSent={onSent} dona={dona} items={items} d={d} owner={owner} token={token} preview={preview} /> : d.projects.every((p) => p.deliveredDate) ? null : <p className="cm-vazio">As imagens chegam aqui para você aprovar.</p>}
      </section>
    )
  }
  return (
    <section id={sid} className={`cp-section cpr${list.every((p) => p.deliveredDate) ? ' is-entregue' : ''}`}>
      <h2 className="cp-h">
        <Icon name="image" size={18} /> {pendente ? 'para você aprovar' : list.every((p) => p.deliveredDate) ? 'imagens e arquivos entregues' : 'imagens'}
      </h2>
      <p className="cpr-help">
        {!pendente && list.every((p) => p.deliveredDate) ? (
          <>Tudo entregue. As imagens e os arquivos ficam guardados aqui.</>
        ) : list.some((p) => p.review?.length) ? (
          <>
            Toque no ponto que quer mudar ou em <b>aprovar</b>. {who} vê e responde assim que puder.
          </>
        ) : (
          <>Cada etapa chega aqui para você aprovar.</>
        )}
      </p>
      {emTreino(token) && <Treino items={list.flatMap((p) => (p.deliveredDate ? [] : (p.review ?? []).map((x) => ({ s: x, stage: stageOf(x), bases: [], p }))))} token={token} feitos={feitos} />}
      {list.map((p) => {
        const all = p.review ?? []
        // as etapas do serviço aparecem desde o começo; as que ainda não chegaram ficam como "em breve"
        const want = new Set<ReviewStage>(p.stages ?? [])
        const every = STAGES.map((k) => ({ k, scenes: all.filter((s) => stageOf(s) === k) }))
        // etapa vazia que ficou para trás (já chegou coisa depois dela) não aparece como "em breve"
        const lastFull = every.reduce((m, g, i) => (g.scenes.length ? i : m), -1)
        const groups = every.filter((g, i) => g.scenes.length || (want.has(g.k) && i > lastFull))
        // render ligado a uma cena: o cliente compara o print com o render arrastando
        const cenas = all.filter((x) => (stageOf(x) === 'cenas' || stageOf(x) === 'modelagem') && x.versions.length)
        const renders = all.filter((x) => stageOf(x) === 'renders')
        const baseOf = (s: Scene): Base[] => {
          const c = (s.from && cenas.find((x) => x.id === s.from)) || cenas.find((x) => x.name.trim().toLowerCase() === s.name.trim().toLowerCase()) || (cenas.length === renders.length ? cenas[renders.indexOf(s)] : undefined)
          const v = c && (c.versions.find((x) => x.n === c.approvedVersion) ?? c.versions[c.versions.length - 1])
          return [...(v ? [{ url: v.url, label: 'cena', marca: temMarca(v) }] : []), ...(s.base ? [{ url: s.base.url, label: 'print', marca: printTemMarca(s.base) }] : [])]
        }
        const prazo = prazoDe(all, token, feitos)
        const titled = groups.length > 1 || groups[0]?.k !== 'renders'
        const hasRenders = groups.some((g) => g.k === 'renders' && g.scenes.length)
        // com os renders, as cenas não aparecem separadas: ficam no botão comparar de cada render
        const ordered = hasRenders ? groups.filter((g) => g.k !== 'cenas') : groups
        return (
          <div key={p.id} className="cpr-project">
            {d.projects.length > 1 && <p className="cp-card-title">{p.title}</p>}
            {prazo.esperam > 0 && (
              <div className="cpr-prazo">
                {prazo.data && <Prazo data={prazo.data} />}
                <p className="cp-prazo-nota">{PRAZO_NOTA}</p>
              </div>
            )}
            {p.finalLink && (
              <a className="cp-card cpr-final" href={p.finalLink} target="_blank" rel="noreferrer">
                <span className="cpr-final-ico">
                  <Icon name="download" size={18} />
                </span>
                <span className="cpr-final-txt">
                  <b>arquivos finais</b>
                  <small>{/drive\.google|docs\.google/.test(p.finalLink) ? 'pasta no Google Drive' : 'abrir a pasta para baixar'}</small>
                </span>
                <Icon name="chevronR" size={16} />
              </a>
            )}
            {p.waitPay && (
              <div className="cp-card cpr-final is-wait">
                <span className="cpr-final-ico">
                  <Icon name="lock" size={18} />
                </span>
                <span className="cpr-final-txt">
                  <b>arquivos finais prontos</b>
                  <small>liberados aqui assim que o pagamento for confirmado</small>
                </span>
              </div>
            )}
            {ordered.map((g) =>
              (
              <div key={g.k} className="cpr-stage">
                {titled && (
                  <header className="cpr-stage-head">
                    <h3>{STAGE_INFO[g.k].label}</h3>
                    <p>{STAGE_INFO[g.k].client}</p>
                    {g.k === ondeEscolhe(p) && <Contador p={p} token={token} feitos={feitos} />}
                  </header>
                )}
                {g.scenes.some((s) => s.status === 'enviada') && sobreAjustes(p, g.scenes[0]) && <p className="cp-prazo-nota cpr-ajustes">{sobreAjustes(p, g.scenes[0])}</p>}
                {g.k === 'renders' && g.scenes.length > 0 && (
                  <p className="cpr-aviso">
                    <Icon name={p.ia ? "sparkle" : "alert"} size={15} />
                    <span>
                      {p.ia ? (
                        <>
                          <b>Imagens finalizadas com inteligência artificial.</b> A IA dá o acabamento a partir do modelo 3D, por isso detalhes pequenos, fachadas, janelas e o entorno (vizinhança, vegetação e céu) podem não ficar 100% iguais ao modelado.
                        </>
                      ) : (
                        <>
                          <b>Sobre as imagens:</b> o entorno (vizinhança, vegetação, céu e pessoas) é ilustrativo e pode não ser igual ao local real.
                        </>
                      )}
                    </span>
                  </p>
                )}
                {!g.scenes.length && (
                  <div className="cpr-soon">
                    <Icon name="clock" size={16} />
                    <span>
                      <b>{titled ? 'em breve' : STAGE_INFO[g.k].label}</b>
                      <small>{SOON[g.k]}</small>
                    </span>
                  </div>
                )}
                {porSala(g.scenes).flatMap(([sala, cs], _i, todas) => [
                  ...(todas.length > 1 && sala ? [<h4 key={`sala-${sala}`} className="cpr-sala">{sala}</h4>] : []),
                  ...cs.map((s) => (
                  <SceneBox key={s.id} s={s} stage={g.k} bases={g.k === 'renders' ? baseOf(s) : []} onSent={onSent} semPrazo={!!prazo.data} projectId={p.id} d={d} owner={owner} token={token} preview={preview} dona={dona} mark={!p.noMark} />
                  )),
                ])}
                {!p.deliveredDate && <Conferir total={g.scenes[0] && g.k === ondeEscolhe(p, g.scenes[0]) ? fechou(p, g.scenes[0]) : 0} scenes={porSala(g.scenes).flatMap(([, x]) => x)} projeto={p.title} d={d} token={token} feitos={feitos} onIr={(id) => document.querySelector(`[data-cena="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })} />}
              </div>
              ),
            )}
          </div>
        )
      })}
    </section>
  )
}

/** Celular: uma imagem por vez, que acompanha o dedo (deslizar ou setas), "aprovar" e "pedir ajustes" presos embaixo; avisos no "?". */
function Swipe({ items, d, owner, token, preview, dona, feitos, onSent }: { feitos: Feitos; onSent: (id: string, r: Sent) => void; dona?: boolean; items: Item[]; d: PanelPayload; owner: string; token: string; preview?: boolean }) {
  const pedida = cenaDoLink()
  const doLink = pedida ? items.findIndex((x) => x.s.id === pedida) : -1
  const first = doLink >= 0 ? doLink : Math.max(0, items.findIndex((x) => x.s.status === 'enviada'))
  const [i, setI] = useState(first)
  const [ajuda, setAjuda] = useState(false)
  const at = items[Math.min(i, items.length - 1)]
  // o trilho rola de lado com o próprio celular: a imagem segue o dedo e para certinha numa cena
  const trilho = useRef<HTMLDivElement>(null)
  const eu = useRef<HTMLDivElement>(null)
  const conferir = useRef<HTMLButtonElement>(null)
  const [barra, setBarra] = useState<HTMLDivElement | null>(null)
  const agora = useRef(first)
  const parou = useRef(0)
  // a cena atual, as vizinhas e as já vistas ficam prontas (o que o cliente escreveu continua lá)
  const [prontas, setProntas] = useState(() => new Set([first - 1, first, first + 1]))
  const passo = () => {
    const t = trilho.current
    const a = t?.children[0] as HTMLElement | undefined
    const b = t?.children[1] as HTMLElement | undefined
    return a && b ? b.offsetLeft - a.offsetLeft : 0
  }
  const vai = (n: number) => {
    const k = Math.max(0, Math.min(items.length - 1, agora.current + n))
    const calmo = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    trilho.current?.scrollTo({ left: k * passo(), behavior: calmo ? 'auto' : 'smooth' })
  }
  const rolou = () => {
    const w = passo()
    if (!w || !trilho.current) return
    const k = Math.max(0, Math.min(items.length - 1, Math.round(trilho.current.scrollLeft / w)))
    if (k !== agora.current) {
      agora.current = k
      setI(k)
      setProntas((v) => new Set([...v, k - 1, k, k + 1]))
    }
    // quando para numa cena nova, mostra ela desde o começo
    window.clearTimeout(parou.current)
    parou.current = window.setTimeout(() => {
      if (agora.current === vista.current) return
      vista.current = agora.current
      const y = eu.current?.getBoundingClientRect().top ?? 0
      if (y < 0) window.scrollTo({ top: window.scrollY + y - 12, behavior: 'smooth' })
    }, 140)
  }
  const vista = useRef(first)
  // largura da tela e altura da cena atual (cada cena tem a sua)
  useLayoutEffect(() => {
    const t = trilho.current
    if (!t) return
    let largura = 0
    const mede = () => {
      if (t.clientWidth !== largura) {
        largura = t.clientWidth
        const borda = eu.current && !eu.current.closest('.cp-lr-det, .cp-bloco') ? Math.max(0, Math.min(40, eu.current.getBoundingClientRect().left)) : 0
        eu.current?.style.setProperty('--sw-b', `${borda}px`)
        largura = t.clientWidth
        t.scrollLeft = agora.current * passo()
      }
      const h = (t.children[agora.current] as HTMLElement | undefined)?.firstElementChild?.getBoundingClientRect().height
      if (h) t.style.height = `${Math.ceil(h)}px`
    }
    mede()
    const ro = new ResizeObserver(mede)
    ro.observe(t)
    const c = t.children[agora.current]?.firstElementChild
    if (c) ro.observe(c)
    return () => ro.disconnect()
  }, [i, items.length])
  useEffect(() => () => window.clearTimeout(parou.current), [])
  const p = at.p
  const ia = at.stage === 'renders'
  const prazo = prazoDe(items.map((x) => x.s), token, feitos)
  return (
    <div className="cpr-sw" ref={eu}>
      <div className="cpr-sw-head">
        <button type="button" className="cpr-sw-arrow" disabled={i === 0} onClick={() => vai(-1)} aria-label="Imagem anterior">
          <Icon name="chevronL" size={16} />
        </button>
        <span className="cpr-sw-pos">
          {items.length > 1 && (
            <b key={i} className="cpr-sw-n" aria-live="polite">
              {i + 1} de {items.length}
            </b>
          )}
          {d.projects.length > 1 && <small>{p.title}</small>}
        </span>
        {ia && (
          <button type="button" className={`cpr-sw-help ${ajuda ? 'is-on' : ''}`} onClick={() => setAjuda((v) => !v)} aria-expanded={ajuda} aria-label="Sobre as imagens">
            ?
          </button>
        )}
        <button type="button" className="cpr-sw-arrow" disabled={items.length < 2} onClick={() => (i >= items.length - 1 ? conferir.current?.click() : vai(1))} aria-label={i >= items.length - 1 ? 'Conferir as respostas' : 'Próxima imagem'}>
          <Icon name="chevronR" size={16} />
        </button>
      </div>
      {at.stage !== 'renders' && (
        <header className="cpr-stage-head cpr-sw-stage">
          <h3>{STAGE_INFO[at.stage].label}</h3>
          <p>{STAGE_INFO[at.stage].client}</p>
          {at.stage === ondeEscolhe(p, at.s) && <Contador p={p} token={token} feitos={feitos} so={at.s} />}
        </header>
      )}
      {prazo.data && <Prazo data={prazo.data} />}
      {ajuda && (
        <div className="cpr-sw-ajuda">
          {ia && <p>{p.ia ? 'Imagens finalizadas com inteligência artificial: detalhes pequenos e o entorno podem não ficar 100% iguais ao modelado.' : 'O entorno (vizinhança, vegetação, céu e pessoas) é ilustrativo.'}</p>}
        </div>
      )}
      <div className="cpr-sw-trilho" ref={trilho} onScroll={rolou}>
        {items.map((x, k) => (
          <div key={x.s.id} className={`cpr-sw-cena ${k === i ? 'is-on' : ''}`}>
            {prontas.has(k) && <SceneBox s={x.s} stage={x.stage} bases={x.bases} projectId={x.p.id} d={d} owner={owner} token={token} preview={preview} dona={dona} mark={!x.p.noMark} onSent={onSent} semPrazo={!!prazo.data} fixed barra={k === i ? barra : null} />}
          </div>
        ))}
      </div>
      <div className="cpr-sw-barra" ref={setBarra} />
      {items.length > 1 && (
        <div className="cpr-sw-dots" aria-hidden>
          {items.map((x, k) => (
            <i key={x.s.id} className={`${k === i ? 'is-on' : ''} ${x.s.status === 'enviada' ? 'is-todo' : ''}`} />
          ))}
        </div>
      )}
      <Conferir key={`${p.id}-${at.stage}`} botao={conferir} scenes={items.filter((x) => x.p.id === p.id && x.stage === at.stage).map((x) => x.s)} projeto={p.title} d={d} token={token} feitos={feitos} total={at.stage === ondeEscolhe(p, at.s) ? fechou(p, at.s) : 0} onIr={(id) => vai(items.findIndex((x) => x.s.id === id) - agora.current)} />
      {prazo.esperam > 0 && <p className="cp-prazo-nota cpr-sw-nota">Toque na imagem para marcar o que mudar. {sobreAjustes(p, at.s)} {PRAZO_NOTA}</p>}
    </div>
  )
}

function SceneBox({ s, stage, bases, projectId, d, owner, token, preview, mark, fixed, barra, dona, onSent, semPrazo }: { semPrazo?: boolean; onSent?: (id: string, r: Sent) => void; dona?: boolean; barra?: HTMLElement | null; s: Scene; stage: ReviewStage; bases: Base[]; projectId: string; d: PanelPayload; owner: string; token: string; preview?: boolean; mark?: boolean; fixed?: boolean }) {
  const one = STAGE_INFO[stage].one
  const last = s.versions[s.versions.length - 1]
  const [n, setN] = useState(last.n)
  const v = s.versions.find((x) => x.n === n) ?? last
  const prev = s.versions.find((x) => x.n === v.n - 1)
  const isLast = v.n === last.n
  const key = sentKey(token, s.id, v.n)
  const [sent, setSent] = useState<Sent | null>(() => readSent(key))
  // mudar de ideia: vale por um dia (depois disso a profissional já pode ter começado)
  const [mudando, setMudando] = useState(false)
  const trocou = !!sent && sent.de === s.status
  const approved = !mudando && !trocou && s.status === 'aprovada' && s.approvedVersion === v.n
  const dropped = !mudando && !trocou && s.status === 'descartada' && isLast
  const canMark = isLast && (mudando || (!approved && !sent && !dropped))
  const projDaCena = d.projects.find((x) => x.id === projectId)
  // pediu ajustes, mas ainda não disse se quer a imagem no pacote: escolhe num toque, e os ajustes continuam anotados
  const podeEscolher = isLast && !canMark && stage === ondeEscolhe(projDaCena, s) && fechou(projDaCena, s) > 0 && !approved && !dropped && (sent ? !sent.ok && !sent.drop : s.status === 'ajustes')
  const podeMudar = isLast && !canMark && !!sent && Date.now() - Date.parse(sent.at) < 864e5
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [editing, setEditing] = useState<string | null>(null)
  const [note, setNote] = useState('')
  const [vs, setVs] = useState<string | null>(null)
  const compare = !!vs
  const pick = bases.find((b) => b.label === vs)
  const marca = textoDaMarca(v, d.instagram, d.studio || d.owner)
  const other = pick ? { url: pick.url, l: pick.label, r: 'render', marca: pick.marca } : vs === 'prev' && prev ? { url: prev.url, l: `v${prev.n}`, r: `v${v.n}`, marca: temMarca(prev) } : null
  // arrastar na imagem para comparar (como no site): mexe a linha
  const drag = useRef(false)
  const moveCut = (e: React.PointerEvent) => {
    if (!compare || !box.current) return
    const r = box.current.getBoundingClientRect()
    setCut(Math.round(Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100))))
  }
  const [cut, setCut] = useState(50)
  const [state, setState] = useState<'idle' | 'busy' | 'erro'>('idle')
  const box = useRef<HTMLDivElement>(null)
  const [big, setBig] = useState(false)
  // cenas: ao aprovar a primeira, confirma também a modelagem (uma vez por projeto; fica registrado em todas)
  const proj = d.projects.find((x) => x.id === projectId)
  const pedeModelagem = (stage === 'cenas' || stage === 'modelagem') && !!comModelagem(proj, s)
  // render que já usou o ajuste incluído: avisa, sem bloquear
  const usouAjustes = stage === 'renders' && !!proj?.revisions?.included && (s.ajustes ?? 0) >= proj.revisions.included
  const [confirma, setConfirma] = useState(false)
  const chaveMod = modKey(token, projectId, s.item)
  const aprovar = () => {
    let jaOk = false
    try {
      jaOk = !!localStorage.getItem(chaveMod)
    } catch {
      /* sem acesso: pergunta de novo */
    }
    if (pedeModelagem && !jaOk) setConfirma(true)
    else void send(true)
  }
  useEffect(() => {
    if (!confirma) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setConfirma(false)
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [confirma])
  useEffect(() => {
    if (!big) return
    const k = (e: KeyboardEvent) => e.key === 'Escape' && setBig(false)
    window.addEventListener('keydown', k)
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', k)
      document.body.style.overflow = ''
    }
  }, [big])

  const place = (e: React.MouseEvent) => {
    if (!canMark || compare) return
    const r = box.current!.getBoundingClientRect()
    const x = (e.clientX - r.left) / r.width
    const y = (e.clientY - r.top) / r.height
    const id = uid()
    setDrafts((ds) => [...ds, { id, x, y, text: '' }])
    setEditing(id)
  }
  const send = async (ok: boolean, drop = false) => {
    const pins = drop ? [] : drafts.filter((x) => x.text.trim()).map(({ x, y, text }) => ({ x, y, text: text.trim() }))
    if (!ok && !drop && !pins.length && !note.trim()) return
    const done: Sent = { ok, at: new Date().toISOString(), de: s.status, ...(drop ? { drop } : {}) }
    if (preview) {
      setMudando(false)
      setSent(done)
      onSent?.(s.id, done)
      return
    }
    setState('busy')
    const fb: ReviewFeedback = { p: projectId, s: s.id, v: v.n, ok, pins, ...(drop ? { drop } : {}), ...(ok && pedeModelagem ? { mod: true } : {}), ...(note.trim() ? { note: note.trim() } : {}) }
    const panel = token.includes('.') ? readShortCode(token)?.id ?? token : token
    const sum = drop ? `não quer esta ${one}` : ok ? `aprovou a versão ${v.n}${pedeModelagem ? ' e confirmou a modelagem' : ''}` : [pins.length ? `${pins.length} ${Math.abs(Number(pins.length)) === 1 ? 'ponto' : 'pontos'} para ajustar: ${pins.map((x, i) => `${i + 1}. ${x.text}`).join(' · ')}` : '', note.trim()].filter(Boolean).join(' · ')
    const res = await avisar({ user: owner, kind: 'imagens', ref: uid(), cliente: d.clientFull, titulo: s.name, texto: sum, code: JSON.stringify(fb), painel: panel, studio: d.studio })
    if (!res) return setState('erro')
    try {
      localStorage.setItem(key, JSON.stringify(done))
    } catch {
      /* sem espaço: só não lembra depois */
    }
    setMudando(false)
    setSent(done)
    onSent?.(s.id, done)
    setDrafts([])
    setNote('')
    setState('idle')
  }

  // no celular os botões ficam presos embaixo, sempre os da cena que está na tela
  const acoes = (
    <div className={`cpr-actions ${fixed ? 'is-fixed' : ''}`}>
      <button className="btn primary" disabled={state === 'busy'} onClick={aprovar}>
        <Icon name="check" size={15} /> {fixed ? 'aprovar' : `aprovar esta ${one}`}
      </button>
      <button className="btn" disabled={state === 'busy' || (!drafts.some((x) => x.text.trim()) && !note.trim())} onClick={() => void send(false)}>
        <Icon name="pen" size={15} /> pedir ajustes{drafts.filter((x) => x.text.trim()).length ? ` (${drafts.filter((x) => x.text.trim()).length})` : ''}
      </button>
    </div>
  )
  const old = v.pins ?? []
  const due = s.status === 'enviada' && isLast && !sent && s.due ? s.due : ''
  const atrasou = !!due && due < today()
  const status = mudando ? 'mudando a resposta' : approved ? (s.via === 'whatsapp' ? 'aprovada pelo WhatsApp' : 'aprovada') : dropped || sent?.drop ? 'você não quis' : sent ? (sent.ok ? 'aprovada' : 'ajustes enviados') : s.status === 'ajustes' && isLast ? 'ajustes em andamento' : isLast ? 'esperando você' : `versão anterior`
  return (
    <article data-cena={s.id} className={`cp-card cpr-scene ${dropped || sent?.drop ? 'is-off' : ''} ${fixed && canMark ? 'has-fixed' : ''}`}>
      <header className="cpr-head">
        <b>{s.name}</b>
        <span className={`cpr-status ${approved || sent?.ok ? 'is-ok' : sent || s.status === 'ajustes' ? 'is-adj' : ''}`}>
          {approved || sent?.ok ? <Icon name="check" size={12} /> : null} {status}
        </span>
      </header>

      {due && !semPrazo && (
        <p className={`cpr-due ${atrasou ? 'is-late' : ''}`}>
          <Icon name="clock" size={13} /> {atrasou ? `O prazo para responder era ${fmtDate(due)}. Responda assim que puder: a data de entrega pode mudar.` : `Responda até ${fmtDate(due)} para o projeto seguir no prazo.`}
        </p>
      )}
      {(() => {
        const el = (
        <div ref={box} className={`cpr-shot ${canMark && !compare ? 'can-mark' : ''} ${compare ? 'is-compare' : ''}`} onClick={place} onContextMenu={(e) => e.preventDefault()} onPointerDown={(e) => { if (!compare) return; drag.current = true; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); moveCut(e) }} onPointerMove={(e) => drag.current && moveCut(e)} onPointerUp={() => (drag.current = false)} onPointerCancel={() => (drag.current = false)} style={v.w && v.h ? { aspectRatio: `${v.w} / ${v.h}` } : undefined}>
          <img src={v.url} alt={`${s.name}, versão ${v.n}`} draggable={false} />
          {mark && <MarcaFixa v={v} outra={other} cut={cut} text={marca} />}
          {other && (
            <>
              <img className="cpr-before" src={other.url} alt={other.l} draggable={false} style={{ clipPath: `inset(0 ${100 - cut}% 0 0)` }} />
              <span className="cpr-cut" style={{ left: `${cut}%` }}>
                <i>
                  <Icon name="chevronL" size={11} />
                  <Icon name="chevronR" size={11} />
                </i>
              </span>
              <span className="cpr-tag is-l">{other.l}</span>
              <span className="cpr-tag is-r">{other.r}</span>
            </>
          )}
          {bases.length > 0 && (
            <span className="cpr-cmp" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
              {compare && pick ? (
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
                      <Icon name="layers" size={12} /> comparar com {b.label === 'print' ? 'o print' : 'a cena'}
                    </button>
                  ))
              )}
            </span>
          )}
          <button type="button" className="cpr-zoom" aria-label={big ? 'Fechar a imagem grande' : 'Ver a imagem grande'} onClick={(e) => (e.stopPropagation(), setBig((b) => !b))} onPointerDown={(e) => e.stopPropagation()}>
            <Icon name={big ? 'x' : 'search'} size={15} />
          </button>
          {!compare &&
            old.map((x, i) => (
              <span key={`o${i}`} className={`cpr-pin is-old ${x.done ? 'is-done' : ''}`} style={{ left: `${x.x * 100}%`, top: `${x.y * 100}%` }} title={x.text}>
                {x.done ? <Icon name="check" size={10} /> : i + 1}
              </span>
            ))}
          {!compare &&
            drafts.map((x, i) => (
              <span key={x.id} className="cpr-pin" style={{ left: `${x.x * 100}%`, top: `${x.y * 100}%` }} onClick={(e) => (e.stopPropagation(), setEditing(x.id))}>
                {old.length + i + 1}
              </span>
            ))}
        </div>
        )
        if (!big) return el
        // imagem grande: quase a tela toda, por cima do painel (comparar, marcar e marca d'água continuam)
        return (
          <>
            <div className="cpr-shot-ph" style={v.w && v.h ? { aspectRatio: `${v.w} / ${v.h}` } : undefined} />
            {createPortal(
              <div className="cpr-big" onClick={() => setBig(false)} style={{ ['--cp-accent' as string]: d.colors?.accent || d.accent || '#a88a80' }}>
                <div className="cpr-big-in" onClick={(e) => e.stopPropagation()} style={{ ['--ar' as string]: v.w && v.h ? v.w / v.h : 1.5 }}>
                  {el}
                </div>
              </div>,
              document.body,
            )}
          </>
        )
      })()}
      {compare && (
        <p className="cpr-tip">
          Arraste na imagem para comparar.
          {canMark && (
            <button type="button" className="link" onClick={() => setVs(null)}>
              marcar ajustes
            </button>
          )}
        </p>
      )}

      {dona && !emTreino(token) && (
        <a className="cpr-dona" href={`${location.pathname}#/projetos/${projectId.split('~')[0]}`}>
          <Icon name="eye" size={13} /> marca d'água {mark ? 'ligada' : 'desligada'} · <b>{mark ? 'desligar' : 'ligar'}</b> <small>só você vê</small>
        </a>
      )}

      <div className="cpr-bar">
        {s.versions.length > 1 &&
          s.versions.map((x) => (
            <button key={x.n} className={`cpr-v ${x.n === v.n ? 'is-on' : ''}`} onClick={() => (setN(x.n), setVs(null), setSent(readSent(sentKey(token, s.id, x.n))))}>
              v{x.n}
            </button>
          ))}
        <span className="cpr-grow" />
        {prev && (
          <button className={`cpr-v ${vs === 'prev' ? 'is-on' : ''}`} onClick={() => (setVs((c) => (c === 'prev' ? null : 'prev')), setCut(50))}>
            <Icon name="layers" size={12} /> comparar com v{prev.n}
          </button>
        )}
        {d.phone && (
          <a className="cpr-v cpr-zap" href={falarDaCena(d, d.projects.find((x) => x.id === projectId), s, one, v.n, [...drafts.filter((x) => x.text.trim()).map((x, i) => `${i + 1}. ${x.text.trim()}`), note.trim()].filter(Boolean))} target="_blank" rel="noreferrer">
            <Icon name="whatsapp" size={14} /> falar desta {one}
          </a>
        )}
      </div>

      {old.length > 0 && !compare && (
        <ol className="cpr-list is-old">
          {old.map((x, i) => (
            <li key={i} className={x.done ? 'is-done' : ''}>
              <b>{x.done ? <Icon name="check" size={11} /> : i + 1}</b> {x.text} {x.done && <em>resolvido</em>}
            </li>
          ))}
        </ol>
      )}

      {canMark && (
        <>
          {drafts.length > 0 && (
            <ol className="cpr-list" start={old.length + 1}>
              {drafts.map((x, i) => (
                <li key={x.id}>
                  <b>{old.length + i + 1}</b>
                  <input
                    autoFocus={editing === x.id}
                    value={x.text}
                    onChange={(e) => setDrafts((ds) => ds.map((y) => (y.id === x.id ? { ...y, text: e.target.value } : y)))}
                    placeholder="O que ajustar aqui? (ex.: madeira mais clara)"
                  />
                  <button className="cpr-x" onClick={() => setDrafts((ds) => ds.filter((y) => y.id !== x.id))} aria-label="Tirar ponto">
                    <Icon name="x" size={13} />
                  </button>
                </li>
              ))}
            </ol>
          )}
          {usouAjustes && <p className="cpr-tip">O ajuste incluído desta imagem já foi usado. Outros são combinados à parte.</p>}
          <textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Comentário geral (opcional)" spellCheck lang="pt-BR" />
          {state === 'erro' && <p className="bf-error">Não foi agora. Tente de novo em instantes.</p>}
          {fixed ? barra && createPortal(acoes, barra) : acoes}
          {(stage === 'cenas' || (stage === ondeEscolhe(proj, s) && fechou(proj, s) > 0)) && (
            <button className="link cpr-drop" disabled={state === 'busy'} onClick={() => void send(false, true)}>
              não quero esta cena
            </button>
          )}
        </>
      )}
      {confirma &&
        createPortal(
          <div className="cp-layer cpr-ok-bg" onClick={(e) => e.target === e.currentTarget && setConfirma(false)}>
            <div className="cpr-ok" role="dialog" aria-modal aria-label="Confirmar a modelagem">
              <b>a modelagem está certa?</b>
              <p>Ao aprovar as cenas, você confirma também a modelagem:</p>
              <ul>
                {['ambientes e medidas', 'móveis e decoração', 'cores e materiais'].map((x) => (
                  <li key={x}>
                    <Icon name="check" size={15} /> {x}
                  </li>
                ))}
              </ul>
              <p>As cenas aprovadas seguem para o render.</p>
              <div className="cpr-ok-btns">
                <button type="button" className="btn" onClick={() => setConfirma(false)}>
                  voltar
                </button>
                <button
                  type="button"
                  autoFocus
                  className="btn primary"
                  onClick={() => {
                    try {
                      localStorage.setItem(chaveMod, new Date().toISOString())
                    } catch {
                      /* sem espaço: pergunta de novo na próxima */
                    }
                    setConfirma(false)
                    void send(true)
                  }}
                >
                  está certa, aprovar
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
      {sent && isLast && !approved && !mudando && (
        <p className="pn-sent">
          <Icon name="check" size={16} /> {sent.drop ? `Combinado: esta ${one} fica de fora.` : sent.ok ? 'Aprovada. Obrigada!' : `Ajustes enviados. ${d.owner || d.studio} vai preparar a próxima versão.`}
        </p>
      )}
      {podeEscolher && (
        <button type="button" className="btn primary cpr-escolho" disabled={state === 'busy'} onClick={aprovar}>
          <Icon name="check" size={15} /> quero esta, com os ajustes
        </button>
      )}
      {podeMudar && (
        <button type="button" className="link cpr-mudar" onClick={() => setMudando(true)}>
          mudar resposta
        </button>
      )}
    </article>
  )
}
