import { useEffect, useRef, useState } from 'react'
import { separarAmbientes } from '../separarAmbientes'
import { ordemDaSala } from '../review'
import { uid } from '../utils'
import { Icon } from './Icon'
import { Modal } from './ui'
import { toast } from './dialog'

/* Organizar as imagens por ambiente, antes de enviar ou depois. A IA separa sozinha as que não têm
   o ambiente no nome; aqui dá para corrigir: tocar nas imagens e escolher o ambiente, ou arrastar. */

export interface CenaSolta {
  id: string
  src: string
  room: string // '' = sem ambiente
}
interface Grupo {
  key: string
  room: string
  ids: string[]
}
const AMBIENTES = ['Sala de estar', 'Sala de jantar', 'Cozinha', 'Área gourmet', 'Varanda', 'Lavabo', 'Banheiro', 'Quarto do casal', 'Quarto infantil', 'Quarto', 'Suíte', 'Closet', 'Escritório', 'Lavanderia', 'Hall', 'Fachada', 'Piscina', 'Jardim']
const igual = (a: string, b: string) => a.trim().toLocaleLowerCase('pt-BR') === b.trim().toLocaleLowerCase('pt-BR')

const agrupar = (items: { id: string; room: string }[]): Grupo[] => {
  const g: Grupo[] = []
  for (const x of items) {
    const r = x.room.trim()
    const t = g.find((y) => igual(y.room, r))
    if (t) t.ids.push(x.id)
    else g.push({ key: uid(), room: r, ids: [x.id] })
  }
  // as sem ambiente ficam por último
  return g.sort((a, b) => (a.room ? 0 : 1) - (b.room ? 0 : 1))
}
const soltar = (g: Grupo[]) => g.flatMap((x) => x.ids.map((id) => ({ id, room: x.room.trim() })))

/** Primeira separação: os ambientes na ordem de quem entra na casa. */
const porCaminho = (g: Grupo[]) => [...g].sort((a, b) => ordemDaSala(a.room) - ordemDaSala(b.room))

export function OrganizarCenas({ items, aiKey, auto, confirmar, onClose, onSave }: { items: CenaSolta[]; aiKey?: string; auto?: boolean; confirmar: string; onClose: () => void; onSave: (list: { id: string; room: string }[]) => void }) {
  const [grupos, setGrupos] = useState<Grupo[]>(() => (auto ? porCaminho(agrupar(items)) : agrupar(items)))
  const [sel, setSel] = useState<string[]>([])
  const [lendo, setLendo] = useState(false)
  const [novo, setNovo] = useState<string | null>(null)
  const [arrasta, setArrasta] = useState<string | null>(null)
  const vivo = useRef(true)
  const src = (id: string) => items.find((x) => x.id === id)?.src

  const separar = async (soSem: boolean) => {
    if (!aiKey) return
    const alvo = soltar(grupos).filter((x) => !soSem || !x.room)
    if (!alvo.length) return
    setLendo(true)
    try {
      const nomes = await separarAmbientes(aiKey, alvo.map((x) => src(x.id)!), soSem ? grupos.map((g) => g.room) : [])
      if (!vivo.current) return
      const de = new Map(alvo.map((x, i) => [x.id, nomes[i]]))
      // o que ela já arrumou à mão enquanto a IA lia não muda
      setGrupos((g) => porCaminho(agrupar(soltar(g).map((x) => ({ id: x.id, room: soSem && x.room ? x.room : de.get(x.id) || x.room })))))
    } catch (e) {
      if (vivo.current) toast(/^(O Gemini|Limite|A chave|Os créditos)/.test((e as Error).message) ? (e as Error).message : 'Não deu para separar sozinho agora. Toque nas imagens e escolha o ambiente.')
    } finally {
      if (vivo.current) setLendo(false)
    }
  }
  const comecou = useRef(false)
  useEffect(() => {
    vivo.current = true
    if (auto && !comecou.current) {
      comecou.current = true
      void separar(true)
    }
    return () => {
      vivo.current = false
    }
    // só ao abrir
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const mover = (ids: string[], room: string, antes?: string) => {
    setGrupos((g) => {
      const fica = g.map((x) => ({ ...x, ids: x.ids.filter((i) => !ids.includes(i)) }))
      const alvo = fica.find((x) => igual(x.room, room))
      if (alvo) {
        const k = antes ? alvo.ids.indexOf(antes) : -1
        alvo.ids.splice(k < 0 ? alvo.ids.length : k, 0, ...ids)
      } else fica.push({ key: uid(), room: room.trim(), ids })
      return fica.filter((x) => x.ids.length).sort((a, b) => (a.room ? 0 : 1) - (b.room ? 0 : 1))
    })
    setSel([])
    setNovo(null)
  }
  // uma imagem só: muda de lugar dentro do ambiente
  const andar = (n: number) =>
    setGrupos((g) =>
      g.map((x) => {
        const k = x.ids.indexOf(sel[0])
        if (k < 0 || k + n < 0 || k + n >= x.ids.length) return x
        const ids = [...x.ids]
        ;[ids[k], ids[k + n]] = [ids[k + n], ids[k]]
        return { ...x, ids }
      }),
    )
  const subir = (k: number, n: number) =>
    setGrupos((g) => {
      if (k + n < 0 || k + n >= g.length) return g
      const o = [...g]
      ;[o[k], o[k + n]] = [o[k + n], o[k]]
      return o
    })
  const renomear = (key: string, room: string) => setGrupos((g) => agrupar(soltar(g.map((x) => (x.key === key ? { ...x, room } : x)))))
  const toque = (id: string) => setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]))
  const semLugar = sel.length === 1 ? grupos.find((g) => g.ids.includes(sel[0])) : undefined
  const destinos = grupos.filter((g) => g.room && !sel.every((i) => g.ids.includes(i)))

  return (
    <Modal
      wide
      title="organizar por ambiente"
      onClose={onClose}
      footer={
        sel.length > 0 ? (
          <div className="oc-mover">
            <span className="oc-mover-n">{sel.length === 1 ? '1 imagem' : `${sel.length} imagens`} para:</span>
            <div className="oc-destinos">
              {destinos.map((g) => (
                <button key={g.key} type="button" className="btn small" onClick={() => mover(sel, g.room)}>
                  {g.room}
                </button>
              ))}
              {novo === null ? (
                <button type="button" className="btn small ghost" onClick={() => setNovo('')}>
                  <Icon name="plus" size={13} /> novo ambiente
                </button>
              ) : (
                <form className="oc-novo" onSubmit={(e) => (e.preventDefault(), novo.trim() && mover(sel, novo))}>
                  <input autoFocus list="oc-ambientes" value={novo} onChange={(e) => setNovo(e.target.value)} placeholder="ex.: cozinha" aria-label="Nome do ambiente" />
                  <button type="submit" className="btn small primary" disabled={!novo.trim()}>
                    ok
                  </button>
                </form>
              )}
              {semLugar && semLugar.ids.length > 1 && (
                <span className="oc-andar">
                  <button type="button" className="icon-btn" aria-label="Antes" title="antes" disabled={semLugar.ids[0] === sel[0]} onClick={() => andar(-1)}>
                    <Icon name="chevronL" size={15} />
                  </button>
                  <button type="button" className="icon-btn" aria-label="Depois" title="depois" disabled={semLugar.ids[semLugar.ids.length - 1] === sel[0]} onClick={() => andar(1)}>
                    <Icon name="chevronR" size={15} />
                  </button>
                </span>
              )}
            </div>
            <button type="button" className="icon-btn" aria-label="Soltar a seleção" title="soltar a seleção" onClick={() => (setSel([]), setNovo(null))}>
              <Icon name="x" size={15} />
            </button>
          </div>
        ) : (
          <>
            <button type="button" className="btn ghost" onClick={onClose}>
              cancelar
            </button>
            <button type="button" className="btn primary" onClick={() => onSave(soltar(grupos))}>
              <Icon name="check" size={15} /> {confirmar}
            </button>
          </>
        )
      }
    >
      <datalist id="oc-ambientes">
        {AMBIENTES.map((a) => (
          <option key={a} value={a} />
        ))}
      </datalist>
      <div className="oc-topo">
        <p className="small muted" role="status">
          {lendo ? 'separando por ambiente…' : 'Toque nas imagens para mudar de ambiente.'}
        </p>
        {aiKey && (
          <button type="button" className="btn small ghost" disabled={lendo} onClick={() => void separar(false)}>
            <Icon name="sparkle" size={14} /> separar sozinho
          </button>
        )}
      </div>
      {grupos.map((g, k) => (
        <section key={g.key} className={`oc-grupo ${arrasta ? 'is-alvo' : ''}`} onDragOver={(e) => arrasta && e.preventDefault()} onDrop={(e) => (e.preventDefault(), arrasta && mover([arrasta], g.room), setArrasta(null))}>
          <header>
            <input
              key={g.room}
              list="oc-ambientes"
              defaultValue={g.room}
              placeholder="sem ambiente: dê um nome"
              aria-label="Nome do ambiente"
              onBlur={(e) => e.target.value.trim() !== g.room && renomear(g.key, e.target.value.trim())}
              onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
            />
            <span>{g.ids.length}</span>
            {grupos.length > 1 && (
              <>
                <button type="button" className="icon-btn" aria-label="Subir o ambiente" title="subir" disabled={k === 0} onClick={() => subir(k, -1)}>
                  <Icon name="chevronU" size={15} />
                </button>
                <button type="button" className="icon-btn" aria-label="Descer o ambiente" title="descer" disabled={k === grupos.length - 1} onClick={() => subir(k, 1)}>
                  <Icon name="chevronD" size={15} />
                </button>
              </>
            )}
          </header>
          <div className="oc-fotos">
            {g.ids.map((id, n) => (
              <button
                key={id}
                type="button"
                className={`oc-foto ${sel.includes(id) ? 'is-on' : ''}`}
                aria-pressed={sel.includes(id)}
                aria-label={`${g.room || 'Imagem'} ${n + 1}`}
                draggable
                onDragStart={(e) => (setArrasta(id), e.dataTransfer.setData('text/plain', id))}
                onDragEnd={() => setArrasta(null)}
                onDragOver={(e) => arrasta && e.preventDefault()}
                onDrop={(e) => (e.preventDefault(), e.stopPropagation(), arrasta && arrasta !== id && mover([arrasta], g.room, id), setArrasta(null))}
                onClick={() => toque(id)}
              >
                <img src={src(id)} alt="" draggable={false} />
                {sel.includes(id) && (
                  <i>
                    <Icon name="check" size={12} />
                  </i>
                )}
              </button>
            ))}
          </div>
        </section>
      ))}
    </Modal>
  )
}
