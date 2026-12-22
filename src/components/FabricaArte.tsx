import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Modal } from './ui'
import { Icon } from './Icon'
import { toast } from './dialog'
import { saveFile } from './saveFile'
import { askGemini } from './AIChat'
import { Palco } from '../palco/palco'
import { useStore } from '../store'
import { ARTIFACT } from '../env'
import type { PostFormat, Settings } from '../types'

/* planê.conteúdo · arte da fábrica
   Cada slide é montado do zero com peças desenhadas (contador, celular, post, checklist, antes e depois,
   moldes, caixa de comentário, foto em arco, anotação à mão), no estilo da marca ou num estilo aprendido
   com referências. A IA é o Gemini com a chave da própria usuária. Fotos e arte ficam guardadas
   neste aparelho (IndexedDB); estilos e pedidos fixos ficam nas configurações (sincronizam). */

Palco.base(`${import.meta.env.BASE_URL || '/'}palco/`)

export interface FabricaFonte {
  id: string
  format: PostFormat
  title: string
  hook: string
  script: string
  caption: string
  cta: string
}
type Bloco = Record<string, any> & { tipo: string }
interface Slide {
  cab: string
  titulo: string
  blocos: Bloco[]
  nota: string
  notaPos: string
  notaSeta: string
  notaAntes: boolean
  alinha: string
  topo: boolean
  tituloDepois: boolean
  foco: string
}
interface Arte {
  estilo: string
  slides: Slide[]
  fotos: string[] // data URLs (só neste aparelho)
}
type Estilo = Record<string, any> & { id: string; nome: string; direcao?: string }

/* ---------- guardar neste aparelho ---------- */
const DB = 'plane-conteudo'
function idb<T>(fn: (st: IDBObjectStore) => IDBRequest<T>, mode: IDBTransactionMode = 'readonly'): Promise<T> {
  return new Promise((ok, err) => {
    const r = indexedDB.open(DB, 1)
    r.onupgradeneeded = () => r.result.createObjectStore('artes')
    r.onerror = () => err(r.error)
    r.onsuccess = () => {
      const q = fn(r.result.transaction('artes', mode).objectStore('artes'))
      q.onsuccess = () => ok(q.result)
      q.onerror = () => err(q.error)
    }
  })
}
const lerArte = (id: string) => idb<Arte | undefined>((s) => s.get(id)).catch(() => undefined)
const gravarArte = (id: string, a: Arte) => idb((s) => s.put(a, id), 'readwrite').catch(() => undefined)

async function reduz(f: Blob, max = 1600, q = 0.85): Promise<string> {
  const bmp = await createImageBitmap(f)
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height))
  const c = document.createElement('canvas')
  c.width = Math.round(bmp.width * k)
  c.height = Math.round(bmp.height * k)
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', q)
}
const anexo = (url: string, name: string) => ({ name, mime: 'image/jpeg', data: url.split(',')[1] })
function json(t: string) {
  const a = t.indexOf('{'),
    b = t.lastIndexOf('}')
  if (a < 0 || b < a) throw new Error('a IA não devolveu a arte')
  return JSON.parse(t.slice(a, b + 1))
}

/* ---------- regras de arte ---------- */
const CATALOGO = `peças (blocos) disponíveis e o formato de cada uma:
- contador {"tipo":"contador","rotulo":"visualizações","valor":"7.000.000"} número grande que sobe animado. só com número real do texto ou do negócio, nunca invente.
- celular {"tipo":"celular","foto":0,"pedir":"","perfil":"@…","legenda":"texto curto na tela"} celular mostrando um reel com foto do projeto; fica ao lado do texto.
- posts {"tipo":"posts","itens":[{"perfil":"@…","views":"760 mil","gancho":"frase da capa","foto":0,"pedir":""}]} 1 ou 2 cartões de post do instagram.
- etiqueta {"tipo":"etiqueta","titulo":"Por que prende:","texto":"explicação curta com *destaque*"} ótima logo depois de posts ou celular.
- checklist {"tipo":"checklist","itens":[{"texto":"…","riscar":"trecho a riscar (opcional)"}]} 2 a 4 itens.
- antesdepois {"tipo":"antesdepois","rotuloA":"original","antes":"…","rotuloB":"no meu projeto","depois":"…"}
- moldes {"tipo":"moldes","itens":["frase com [lacuna]","…","…"]} 3 cartões inclinados.
- comentario {"tipo":"comentario","palavra":"PALAVRA"} caixa de comentário digitando a palavra.
- foto {"tipo":"foto","foto":0,"pedir":"","forma":"arco|ret|meia"} foto do projeto em arco, retângulo ou meio arco.
- numero {"tipo":"numero","valor":"10 anos","texto":"…"}
- documento {"tipo":"documento","titulo":"…","linhas":["rótulo: texto"]}
- texto {"tipo":"texto","texto":"… com *destaque*","pequeno":true}
foto e pedir: "foto" é o índice de uma foto anexada que mostra exatamente o que o slide fala. se a imagem ideal não está entre as anexadas, use "foto":null e "pedir":"descrição curta da imagem ideal" (ex.: render da sala com luz da tarde): vira um espaço reservado para a dona colocar a imagem.
cada slide: {"cab":"1 a 3 palavras em minúsculo que nomeiam o capítulo","titulo":"até 60 caracteres, sentence case, com UMA expressão de 1 a 3 palavras entre *asteriscos*","blocos":[1 ou 2 peças],"nota":"anotação à mão entre parênteses, até 40 caracteres, ou vazio","notaPos":"baixo-dir|baixo-esq","notaSeta":"esq|cima|baixo|","notaAntes":true se a nota vai logo antes da última peça,"alinha":"esquerda|centro","topo":true se o slide tem muita coisa,"tituloDepois":true se o título fica embaixo da peça,"foco":"titulo|peca"}`

const PEDIDOS_PADRAO = `- nunca usar a fonte itálica de destaque em palavra toda maiúscula: nesse caso, poppins.
- não usar faixa com fundo rosinha.
- sempre o @ com o ícone do instagram no canto e as bolinhas de página.
- espaçamento caprichado, nada apertado nem sobrando.
- sem barra no final com @ e site.
- hierarquia clara: um protagonista por slide, o resto menor.
- usar imagens (deixa dinâmico), mas só as que combinam com o slide; se não tiver a certa, deixar o espaço e dizer qual imagem colocar.`

function limpaSlide(s: any, nf: number): Slide | null {
  if (!s || typeof s !== 'object') return null
  const okI = (v: any) => (v == null || v === '' || !nf ? null : Number.isInteger(+v) && +v >= 0 && +v < nf ? +v : 0)
  const ped = (v: any) => String(v || '').slice(0, 120)
  const blocos = (Array.isArray(s.blocos) ? s.blocos : [])
    .filter((b: any) => b && Palco.PECAS.includes(b.tipo))
    .map((b: any) => {
      const x = { ...b }
      if (b.tipo === 'foto' || b.tipo === 'celular') {
        x.foto = okI(x.foto)
        x.pedir = ped(x.pedir)
        if (x.foto == null && !x.pedir) x.pedir = 'uma imagem do projeto que mostre isso'
      }
      if (x.itens && b.tipo === 'posts') x.itens = x.itens.map((p: any) => ({ ...p, foto: okI(p.foto), pedir: ped(p.pedir) }))
      return x
    })
    .slice(0, 3)
  return {
    cab: String(s.cab || '').slice(0, 40),
    titulo: String(s.titulo || '').slice(0, 90),
    blocos,
    nota: String(s.nota || '').slice(0, 60),
    notaPos: s.notaPos === 'baixo-esq' ? 'baixo-esq' : 'baixo-dir',
    notaSeta: ['esq', 'cima', 'baixo'].includes(s.notaSeta) ? s.notaSeta : '',
    notaAntes: !!s.notaAntes,
    alinha: s.alinha === 'centro' ? 'centro' : 'esquerda',
    topo: !!s.topo,
    tituloDepois: !!s.tituloDepois,
    foco: s.foco === 'peca' ? 'peca' : s.foco === 'titulo' ? 'titulo' : '',
  }
}

function estilosDe(s: Settings, exclusiva: boolean) {
  const cores = exclusiva ? ['#f5f2ee', '#3e4d59', '#ab8e86'] : [s.background || '#f5f1ee', s.accent || '#3e4b57', s.accentSoft ? Palco.mistura(s.accentSoft, s.accent || '#3e4b57', 0.25) : '#ab8e86']
  const semSeasons = (e: any) => (exclusiva ? e : { ...e, destF: e.destF === 'seasons' ? 'instrument' : e.destF })
  const seus: Estilo[] = [{ id: 'marca', ...semSeasons(Palco.estiloMarca({ cores }, false)), direcao: 'assinatura da marca: foto do projeto em arco, fundo sempre claro, respiro e composição limpa.' }, ...((s as any).estilosArte ?? [])]
  const fab: Estilo[] = [
    { id: 'argila', ...Palco.ESTILOS.argila },
    { id: 'moderno', ...semSeasons(Palco.estiloMarca({ cores }, true)) },
    { id: 'galeria', ...Palco.ESTILOS.galeria },
    { id: 'noite', ...Palco.ESTILOS.noite },
  ]
  return { seus, fab }
}

/* um slide desenhado numa caixa de largura w */
function Mini({ slide, estilo, ctx, w, editavel, onEdit }: { slide: Slide; estilo: Estilo; ctx: any; w: number; editavel?: boolean; onEdit?: (el: HTMLElement) => void }) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) return
    const p = Palco.monta(box, slide, estilo, ctx)
    p.style.transform = `scale(${w / Palco.W})`
    p.style.transformOrigin = '0 0'
    if (editavel)
      p.querySelectorAll('[data-k]').forEach((el: Element) => {
        ;(el as HTMLElement).contentEditable = 'plaintext-only'
        ;(el as HTMLElement).spellcheck = false
      })
  }, [slide, estilo, ctx, w, editavel])
  return <div ref={ref} className="fab-mini" style={{ width: w, height: (Palco.H * w) / Palco.W }} onInput={(e) => onEdit?.(e.target as HTMLElement)} />
}

function desRico(el: HTMLElement) {
  const k = el.cloneNode(true) as HTMLElement
  k.querySelectorAll('svg').forEach((s) => s.remove())
  k.querySelectorAll('.d').forEach((s) => s.replaceWith('*' + s.textContent + '*'))
  k.querySelectorAll('s').forEach((s) => s.replaceWith(s.textContent || ''))
  return (k.textContent || '').replace(/^“|”$/g, '').replace(/\s+/g, ' ').trim()
}
function poe(obj: any, cam: string, v: string) {
  const ps = cam.split('.')
  let o = obj
  for (let i = 0; i < ps.length - 1; i++) {
    o = o?.[ps[i]]
    if (o == null) return
  }
  o[ps[ps.length - 1]] = v
}
const nomeArq = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s.-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 50)

export function FabricaArte({ fonte, exclusiva, onClose }: { fonte: FabricaFonte; exclusiva: boolean; onClose: () => void }) {
  const { data, setSettings } = useStore()
  const s = data.settings
  const key = s.aiKey
  const { seus, fab } = useMemo(() => estilosDe(s, exclusiva), [s, exclusiva])
  const todos = [...seus, ...fab]
  const porId = (id?: string) => todos.find((e) => e.id === id) || seus[0]
  const [arte, setArte] = useState<Arte | null>(null)
  const [carregou, setCarregou] = useState(false)
  const [sel, setSel] = useState(0)
  const [prev, setPrev] = useState<string | null>(null)
  const [fotos, setFotos] = useState<string[]>([])
  const [refs, setRefs] = useState<string[]>([])
  const [busy, setBusy] = useState('')
  const [pedido, setPedido] = useState('')
  const [sempre, setSempre] = useState(false)
  const [verPedidos, setVerPedidos] = useState(false)
  const pedidos: string = (s as any).pedidosArte ?? PEDIDOS_PADRAO
  const [pedTxt, setPedTxt] = useState(pedidos)
  const palcoRef = useRef<HTMLDivElement>(null)
  const inFotos = useRef<HTMLInputElement>(null)
  const inRefs = useRef<HTMLInputElement>(null)
  const inEstilo = useRef<HTMLInputElement>(null)
  const inSlideFoto = useRef<HTMLInputElement>(null)
  const perfil = s.instagram ? (s.instagram.startsWith('@') ? s.instagram : '@' + s.instagram) : ''

  const [fontes, setFontes] = useState(0)
  useEffect(() => {
    Palco.prontas().then(() => setFontes(1))
  }, [])
  useEffect(() => {
    lerArte(fonte.id).then((a) => {
      if (a) {
        setArte(a)
        setFotos(a.fotos)
      }
      setCarregou(true)
    })
  }, [fonte.id])
  const salva = (a: Arte) => {
    setArte(a)
    gravarArte(fonte.id, a)
  }
  const estiloVisto = porId(prev || arte?.estilo || (s as any).estiloArte || 'marca')
  const ctx = (i: number, extra: any = {}) => ({ fotos: arte?.fotos ?? fotos, perfil, site: s.website || '', n: i, tot: arte?.slides.length ?? 1, fontes, ...extra })
  const salvaSettings = (patch: Record<string, any>) => setSettings(patch as Partial<Settings>)

  const precisaChave = () => {
    if (key) return false
    toast('Para a fábrica criar, coloque sua chave do Gemini em configurações → assistente.')
    return true
  }
  const pedidosFixos = () => (pedidos.trim() ? `\npedidos fixos da dona para TODAS as artes (siga sempre, acima de qualquer outra regra):\n${pedidos}\n` : '')

  async function fazer() {
    if (precisaChave() || busy) return
    setBusy('olhando as fotos e montando…')
    try {
      const est = porId((s as any).estiloArte || 'marca')
      const nf = fotos.length
      const qt = fonte.format === 'carrossel' ? Math.min(10, Math.max(3, fonte.script.split('\n').filter((l) => l.trim()).length + 1)) : 1
      const texto = `você é diretora de arte de carrosséis de instagram que NÃO parecem feitos por ia nem por modelo pronto de canva: cada conteúdo é criado do zero para esta marca, a partir do assunto, do jeito dela e das referências que ela escolheu. cada slide é uma página editorial montada com peças desenhadas (interface do instagram, contador, cartões, checklist, anotação à mão), como numa revista. nunca foto de fundo com texto por cima.
marca: ${s.brandName || s.ownerName || ''} ${perfil}
${pedidosFixos()}${est.direcao ? `estilo escolhido (recrie o espírito, não copie): ${est.direcao}` : ''}
conteúdo: "${fonte.title}"
gancho: ${fonte.hook}
roteiro (um slide por linha):
${fonte.script}
legenda: ${fonte.caption.slice(0, 400)}
chamada: ${fonte.cta}
imagens deixam o carrossel vivo: use imagem em boa parte dos slides (mais ou menos metade), sempre dentro de uma peça (foto, celular ou post).
${nf ? `fotos do projeto anexadas primeiro: ${nf} (índices 0 a ${nf - 1}). olhe cada uma e entenda o que mostra. só use uma foto no slide em que ela mostra EXATAMENTE o que o texto fala.` : 'nenhuma foto anexada.'} quando o slide pede imagem e nenhuma anexada combina, deixe o espaço reservado com "foto":null e "pedir".
${refs.length ? `as últimas ${refs.length} imagens anexadas são REFERÊNCIAS de composição: inspire-se no clima, na composição e no ritmo, sem copiar, e não use como foto.` : ''}
${CATALOGO}
regras: ${qt} ${Math.abs(Number(qt)) === 1 ? 'slide' : 'slides'}. hierarquia: cada slide tem UM protagonista (o título OU a peça, marque em foco); o resto é coadjuvante, menor e mais calmo. a capa tem o gancho mais forte e uma peça que prende. não repita a mesma peça em slides seguidos. textos curtos que cabem. mantenha o sentido do roteiro (pode encurtar). anotação à mão em mais ou menos metade dos slides. ${qt > 1 ? 'último slide = chamada: comentario com a palavra da chamada, de preferência com moldes ou um texto curto dizendo o que a pessoa recebe.' : ''} português do brasil.
responda só json: {"slides":[…]}`
      const files = [...fotos.map((f, i) => anexo(f, `foto-${i}.jpg`)), ...refs.map((f, i) => anexo(f, `referencia-${i}.jpg`))]
      const r = json(await askGemini(key!, 'Você responde só com JSON válido.', [{ role: 'user', text: texto, files }]))
      const sl = (r.slides || []).slice(0, qt).map((x: any) => limpaSlide(x, nf)).filter(Boolean) as Slide[]
      if (!sl.length) throw new Error('a IA não devolveu a arte')
      salva({ estilo: (s as any).estiloArte || 'marca', slides: sl, fotos })
      setSel(0)
      setPrev(null)
      setRefs([])
      toast('Arte pronta. Toque no texto para mudar o que quiser.')
    } catch (e: any) {
      toast(e?.message || 'Não deu para criar agora. Tente de novo.')
    } finally {
      setBusy('')
    }
  }

  async function ajustar() {
    if (!arte || !pedido.trim() || precisaChave() || busy) return
    setBusy('ajustando…')
    try {
      const txt = `você ajusta um slide de carrossel montado com peças desenhadas. ${CATALOGO}
fotos disponíveis: ${arte.fotos.length} (índices a partir de 0).
slide atual (json): ${JSON.stringify(arte.slides[sel])}
pedido da dona: "${pedido}"${pedidosFixos()}
faça exatamente o que ela pediu e mantenha o resto. responda só o json do slide inteiro, no mesmo formato.`
      const r = json(await askGemini(key!, 'Você responde só com JSON válido.', [{ role: 'user', text: txt }]))
      const novo = limpaSlide(r.slide || r, arte.fotos.length)
      if (!novo) throw new Error('não entendi a resposta')
      const slides = [...arte.slides]
      slides[sel] = novo
      salva({ ...arte, slides })
      if (sempre) salvaSettings({ pedidosArte: `${pedidos.trim()}\n- ${pedido.trim()}` })
      setPedido('')
      setSempre(false)
    } catch (e: any) {
      toast(e?.message || 'Não deu para ajustar agora.')
    } finally {
      setBusy('')
    }
  }

  async function aprender(arqs: File[]) {
    if (precisaChave() || busy || !arqs.length) return
    setBusy('olhando as referências…')
    try {
      const imgs = await Promise.all(arqs.slice(0, 4).map((f) => reduz(f, 1024, 0.8)))
      const txt = `estas são referências de arte (pinterest, prints) que a dona gostou. aprenda o estilo para criar carrosséis NOVOS e só dela, inspirados nessas referências, sem copiar nenhuma arte, marca ou layout: paleta, contraste, letras, jeito de montar a página, quanto usa foto, se tem anotação à mão, textura.
escolha as fontes entre: tit "dm" (serifa marcante), "instrument" (serifa fina e alta), "cormorant" (serifa clássica), "poppins" (sem serifa); destF "instrument", "seasons", "cormorant" ou "caveat".
a marca dela: cores ${s.background}, ${s.accent}, ${s.accentSoft}. o clima e o jeito de montar vêm das referências, mas puxe a paleta para perto das cores da marca quando combinar.
responda só json: {"nome":"2 palavras em minúsculo","bg":"#…","ink":"#…","dest":"#…","etq":"#…","etqInk":"#…","mao":"#…","card":"#…","card2":"#…","escuro":"#…","escuroInk":"#…","tit":"…","destF":"…","titPeso":400 ou 600,"grao":0 a 0.6,"direcao":"até 400 caracteres: como montar slides nesse estilo"}`
      const r = json(await askGemini(key!, 'Você responde só com JSON válido.', [{ role: 'user', text: txt, files: imgs.map((u, i) => anexo(u, `ref-${i}.jpg`)) }]))
      const hx = (x: any) => /^#[0-9a-f]{6}$/i.test(x || '')
      const base: any = Palco.ESTILOS.argila
      const e: Estilo = { id: 'e' + Date.now().toString(36), nome: String(r.nome || 'estilo novo').toLowerCase().slice(0, 24) }
      for (const k of ['bg', 'ink', 'dest', 'etq', 'etqInk', 'mao', 'card', 'card2', 'escuro', 'escuroInk']) e[k] = hx(r[k]) ? r[k] : base[k]
      Object.assign(e, { dest2: e.dest, tit: (Palco.FAM as any)[r.tit] ? r.tit : 'dm', destF: (Palco.FAM as any)[r.destF] ? r.destF : 'instrument', txt: 'poppins', maoF: 'caveat', titPeso: r.titPeso == 600 ? 600 : 400, grao: Math.max(0, Math.min(0.6, +r.grao || 0.3)), direcao: String(r.direcao || '').slice(0, 500) })
      e.titLs = e.tit === 'poppins' ? '-.03em' : '-.012em'
      salvaSettings({ estilosArte: [...((s as any).estilosArte ?? []), e] })
      setPrev(e.id)
      toast(`Aprendi o estilo “${e.nome}”.`)
    } catch (er: any) {
      toast(er?.message || 'Não deu para aprender agora.')
    } finally {
      setBusy('')
    }
  }

  const editou = (el: HTMLElement) => {
    if (!arte) return
    const k = el.closest('[data-k]') as HTMLElement | null
    if (!k) return
    const slides = structuredClone(arte.slides)
    const sl = slides[sel]
    const b = k.closest('[data-b]') as HTMLElement | null
    const alvo = b ? sl.blocos[+b.dataset.b!] : sl
    if (!alvo) return
    poe(alvo, k.dataset.k!, desRico(k))
    // guarda sem redesenhar o slide grande (o cursor fica onde está)
    arte.slides = slides
    gravarArte(fonte.id, { ...arte, slides })
  }

  const animar = () => {
    const p = palcoRef.current?.querySelector('.palco') as HTMLElement | null
    if (!p) return
    const t0 = performance.now()
    const loop = () => {
      const t = (performance.now() - t0) / 1000
      Palco.anima(p, t)
      if (t < 4.2) requestAnimationFrame(loop)
      else Palco.fixa(p)
    }
    loop()
  }

  async function noExport(i: number) {
    let box = document.getElementById('fab-export')
    if (!box) {
      box = document.createElement('div')
      box.id = 'fab-export'
      box.style.cssText = 'position:fixed;left:-20000px;top:0;width:1080px;height:1350px;pointer-events:none'
      document.body.appendChild(box)
    }
    const p = Palco.monta(box, arte!.slides[i], porId(arte!.estilo), ctx(i, { exporta: true }))
    await Palco.prontas()
    await Promise.all([...p.querySelectorAll('img')].map((im: any) => im.decode().catch(() => undefined)))
    return p
  }
  const base = `${nomeArq(s.brandName || 'arte')} - ${nomeArq(fonte.title)}`
  async function baixar(video: boolean) {
    if (!arte || busy) return
    if (ARTIFACT) return toast('Para baixar, use o sistema publicado.')
    try {
      for (let i = 0; i < arte.slides.length; i++) {
        setBusy(`${video ? 'animando' : 'preparando'} ${i + 1} de ${arte.slides.length}…`)
        const p = await noExport(i)
        if (video) {
          const v = await Palco.video(p, { seg: 4, fps: 20 })
          saveFile(v.blob, `${base} - ${String(i + 1).padStart(2, '0')}.${v.ext}`, 'Vídeo baixado.')
        } else saveFile((await Palco.paraPng(p)) as Blob, `${base} - ${String(i + 1).padStart(2, '0')}.png`, 'Slide baixado.')
        await new Promise((r) => setTimeout(r, 250))
      }
    } catch {
      toast('Não foi possível gerar agora. Tente de novo.')
    } finally {
      setBusy('')
    }
  }

  // foto do slide atual
  const slide = arte?.slides[sel]
  const alvoFoto = slide ? slide.blocos.find((b) => b.tipo === 'foto' || b.tipo === 'celular') || slide.blocos.find((b) => b.tipo === 'posts') : undefined
  const fotoAtual = alvoFoto ? (alvoFoto.tipo === 'posts' ? alvoFoto.itens?.[0]?.foto : alvoFoto.foto) : null
  const pedeFoto = alvoFoto ? (alvoFoto.tipo === 'posts' ? alvoFoto.itens?.[0]?.pedir : alvoFoto.pedir) : ''
  const poeFoto = (f: number | null) => {
    if (!arte || !slide) return
    const slides = structuredClone(arte.slides)
    const bl = slides[sel].blocos
    const i = bl.findIndex((x) => x.tipo === 'foto' || x.tipo === 'celular')
    const ip = bl.findIndex((x) => x.tipo === 'posts')
    if (f == null) {
      if (i >= 0) bl.splice(i, 1)
      else if (ip >= 0) bl[ip].itens.forEach((p: any) => ((p.foto = null), (p.pedir = '')))
    } else if (i >= 0) bl[i].foto = f
    else if (ip >= 0) bl[ip].itens[0].foto = f
    else bl.push({ tipo: 'foto', foto: f, forma: 'arco' })
    salva({ ...arte, slides })
  }

  const tile = (e: Estilo) => {
    const uso = e.id === (arte?.estilo || 'marca')
    return (
      <button
        key={e.id}
        type="button"
        className={`fab-tile${uso ? ' uso' : ''}${prev === e.id ? ' prev' : ''}`}
        onClick={() => setPrev(uso ? null : e.id)}
      >
        {arte && <Mini slide={arte.slides[0]} estilo={e} ctx={ctx(0)} w={84} />}
        <span>
          {e.nome}
          {uso && <small>em uso</small>}
        </span>
      </button>
    )
  }

  const largura = Math.min(460, (typeof window !== 'undefined' ? window.innerWidth : 500) - 140)
  return (
    <Modal wide title="arte da fábrica" onClose={onClose}>
      <div className="fab">
        <input ref={inFotos} type="file" accept="image/*" multiple hidden onChange={async (e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; const add = await Promise.all(fs.slice(0, 8).map((f) => reduz(f))); setFotos((x) => [...x, ...add].slice(0, 8)) }} />
        <input ref={inRefs} type="file" accept="image/*" multiple hidden onChange={async (e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; setRefs(await Promise.all(fs.slice(0, 4).map((f) => reduz(f, 1024, 0.8)))) }} />
        <input ref={inEstilo} type="file" accept="image/*" multiple hidden onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; aprender(fs) }} />
        <input ref={inSlideFoto} type="file" accept="image/*" hidden onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f || !arte) return; const u = await reduz(f); const fotos2 = [...arte.fotos, u]; const a = { ...arte, fotos: fotos2 }; salva(a); setFotos(fotos2); setTimeout(() => poeFotoEm(a, fotos2.length - 1), 0) }} />

        <div className="fab-topo">
          <div className="muted">fotos do conteúdo ({fotos.length})</div>
          <div className="fab-fotos">
            {fotos.map((f, i) => (
              <button key={i} type="button" className="fab-ft" title="tirar" onClick={() => setFotos((x) => x.filter((_, k) => k !== i))}>
                <img src={f} alt="" />
              </button>
            ))}
            <button type="button" className="btn ghost sm" onClick={() => inFotos.current?.click()}>
              <Icon name="plus" size={14} /> fotos
            </button>
            <button type="button" className="btn ghost sm" onClick={() => inRefs.current?.click()}>
              <Icon name="plus" size={14} /> referências{refs.length ? ` (${refs.length})` : ''}
            </button>
          </div>
          <div className="fab-acoes">
            <button className="btn primary" disabled={!!busy} onClick={fazer}>
              <Icon name="sparkle" size={15} /> {arte ? 'refazer a arte' : 'fazer a arte'}
            </button>
            <span className="muted">{busy}</span>
          </div>
        </div>

        {!carregou || !fontes ? null : !arte ? (
          <p className="muted fab-vazio">mande as fotos do projeto (e referências, se quiser) e toque em fazer a arte. a fábrica monta cada slide do zero, no seu estilo.</p>
        ) : (
          <>
            <div className="fab-lab">seus estilos</div>
            <div className="fab-estilos">
              {seus.map(tile)}
              <button type="button" className="fab-tile novo" onClick={() => inEstilo.current?.click()}>
                <div className="fab-novo">＋</div>
                <span>aprender um estilo novo</span>
              </button>
            </div>
            <div className="fab-lab">da fábrica</div>
            <div className="fab-estilos">{fab.map(tile)}</div>
            {prev && (
              <div className="fab-prevbar">
                <span>
                  vendo no estilo <b>{porId(prev).nome}</b>
                </span>
                <span>
                  <button className="btn primary sm" onClick={() => { salva({ ...arte, estilo: prev }); salvaSettings({ estiloArte: prev }); setPrev(null) }}>usar este estilo</button>{' '}
                  <button className="btn ghost sm" onClick={() => setPrev(null)}>voltar</button>
                </span>
              </div>
            )}

            <div className="fab-palco">
              <button className="icon-btn" disabled={sel === 0} onClick={() => setSel(sel - 1)} aria-label="anterior">
                <Icon name="chevronL" size={18} />
              </button>
              <div ref={palcoRef} className="fab-grande">
                <Mini key={`${sel}-${estiloVisto.id}-${arte.slides.length}-${JSON.stringify(arte.slides[sel]).length}-${arte.fotos.length}`} slide={arte.slides[sel]} estilo={estiloVisto} ctx={ctx(sel)} w={largura} editavel onEdit={editou} />
              </div>
              <button className="icon-btn" disabled={sel === arte.slides.length - 1} onClick={() => setSel(sel + 1)} aria-label="próximo">
                <Icon name="chevronR" size={18} />
              </button>
            </div>
            <div className="fab-linha">
              <span className="muted">
                slide {sel + 1} de {arte.slides.length}
              </span>
              <button className="btn ghost sm" onClick={animar}>▶ ver animado</button>
            </div>
            <p className="muted fab-dica">toque no texto do slide para trocar palavras direto.</p>

            <div className="fab-fotos">
              {pedeFoto && fotoAtual == null && <div className="fab-sug">a fábrica sugere: <b>{pedeFoto}</b></div>}
              <span className="muted">foto deste slide:</span>
              <button className="btn ghost sm" onClick={() => inSlideFoto.current?.click()}>
                <Icon name="plus" size={14} /> subir
              </button>
              {arte.fotos.map((f, i) => (
                <button key={i} type="button" className={`fab-ft${i === fotoAtual ? ' on' : ''}`} onClick={() => poeFoto(i)}>
                  <img src={f} alt="" />
                </button>
              ))}
              {alvoFoto && (
                <button className="btn ghost sm" onClick={() => poeFoto(null)}>
                  sem foto
                </button>
              )}
            </div>

            <div className="fab-pedir">
              <textarea rows={2} value={pedido} onChange={(e) => setPedido(e.target.value)} placeholder="editar este slide: ex.: troca o celular por uma foto em arco e deixa o título mais curto" />
              <div className="fab-linha">
                <button className="btn primary sm" disabled={!pedido.trim() || !!busy} onClick={ajustar}>pedir à fábrica</button>
                <label className="fab-check">
                  <input type="checkbox" checked={sempre} onChange={(e) => setSempre(e.target.checked)} /> valer para todas as próximas artes
                </label>
              </div>
            </div>

            <div className="fab-minis">
              {arte.slides.map((sl, i) => (
                <button key={i} type="button" className={`fab-mn${i === sel ? ' on' : ''}`} onClick={() => setSel(i)}>
                  <Mini slide={sl} estilo={estiloVisto} ctx={ctx(i)} w={70} />
                </button>
              ))}
            </div>

            <div className="fab-linha">
              <button className="btn ghost" disabled={!!busy} onClick={() => baixar(false)}>
                <Icon name="download" size={15} /> baixar slides
              </button>
              <button className="btn ghost" disabled={!!busy} onClick={() => baixar(true)}>
                ▶ baixar animado
              </button>
            </div>
          </>
        )}

        <button className="btn ghost sm fab-ped-bt" onClick={() => setVerPedidos(!verPedidos)}>
          seus pedidos para todas as artes
        </button>
        {verPedidos && (
          <div className="fab-pedir">
            <textarea rows={6} value={pedTxt} onChange={(e) => setPedTxt(e.target.value)} />
            <button className="btn primary sm" onClick={() => { salvaSettings({ pedidosArte: pedTxt.trim() }); toast('Pedidos salvos: valem para as próximas artes.') }}>
              salvar pedidos
            </button>
          </div>
        )}
      </div>
    </Modal>
  )

  function poeFotoEm(a: Arte, f: number) {
    const slides = structuredClone(a.slides)
    const bl = slides[sel].blocos
    const i = bl.findIndex((x) => x.tipo === 'foto' || x.tipo === 'celular')
    const ip = bl.findIndex((x) => x.tipo === 'posts')
    if (i >= 0) bl[i].foto = f
    else if (ip >= 0) bl[ip].itens[0].foto = f
    else bl.push({ tipo: 'foto', foto: f, forma: 'arco' })
    salva({ ...a, slides })
  }
}
