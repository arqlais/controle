import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { go } from '../router'
import { Icon } from './Icon'

/* Gerador de blocos 3D da Laís (public/blocos): menu e topo da planê, painéis dele em abas.
   Só a dona vê. Os blocos que ela salva, muda ou apaga ficam em settings.blocos. */
const ABAS = [
  { v: 'ref', nome: 'novo bloco', d: 'M12 5v14M5 12h14' },
  { v: 'pecas', nome: 'peças', d: 'M12 3l9 5-9 5-9-5zM3 12.500l9 5 9-5M3 17l9 5 9-5' },
  { v: 'med', nome: 'medidas', d: 'M3 8h18v8H3zM7 8v3M11 8v4M15 8v3M19 8v3' },
  { v: 'mat', nome: 'texturas', d: 'M4 4h16v16H4zM4 12L12 4M4 20L20 4M12 20l8-8' },
  { v: 'loja', nome: 'comprar', d: 'M4 9l1.500-5h13L20 9M4 9h16M5 9v11h14V9M9.500 20v-6h5v6' },
]

export default function GeradorBlocos() {
  const { data, setSettings } = useStore()
  const salvo = data.settings.blocos
  const atual = useRef<Record<string, unknown>>(salvo ?? {})
  const quadro = useRef<HTMLIFrameElement>(null)
  const [aba, setAba] = useState('ref')
  const manda = (m: Record<string, unknown>) => quadro.current?.contentWindow?.postMessage(m, location.origin)

  useEffect(() => {
    atual.current = salvo ?? {}
    manda({ blocos: 'dados', dados: atual.current })
  }, [salvo])

  useEffect(() => {
    const ouvir = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== quadro.current?.contentWindow) return
      const m = e.data as { blocos?: string; chave?: string; valor?: unknown }
      if (m?.blocos === 'oi') manda({ blocos: 'dados', dados: atual.current })
      if (m?.blocos === 'aba') setAba(String(m.valor))
      if (m?.blocos === 'voltar') go('inicio')
      if (m?.blocos === 'salvar' && typeof m.chave === 'string') {
        atual.current = { ...atual.current, [m.chave]: m.valor ?? null }
        setSettings({ blocos: atual.current })
      }
    }
    window.addEventListener('message', ouvir)
    return () => window.removeEventListener('message', ouvir)
  }, [setSettings])

  useEffect(() => {
    document.body.classList.add('fabrica-aberta')
    return () => document.body.classList.remove('fabrica-aberta')
  }, [])

  const acao = (valor: string) => manda({ blocos: 'acao', valor })

  return (
    <div className="ig-fabrica">
      <div className="ig-linha">
        <div className="ig-abas" role="tablist" aria-label="Gerador de blocos">
          {ABAS.map((x) => (
            <button key={x.v} type="button" role="tab" aria-selected={aba === x.v} className={aba === x.v ? 'on' : ''} onClick={() => manda({ blocos: 'aba', valor: x.v })}>
              <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d={x.d} />
              </svg>
              {x.nome}
            </button>
          ))}
        </div>
        <div className="ig-acoes">
          <button type="button" className="btn ghost" onClick={() => acao('acervo')}>
            acervo
          </button>
          <button type="button" className="btn ghost" onClick={() => acao('salvar')}>
            salvar
          </button>
          <button type="button" className="btn primary" onClick={() => acao('exportar')}>
            <Icon name="cube" size={16} /> levar pro sketchup
          </button>
        </div>
      </div>
      <iframe ref={quadro} src="./blocos/index.html" title="gerador de blocos" allow="clipboard-write; fullscreen" />
    </div>
  )
}
