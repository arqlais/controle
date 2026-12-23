import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { go } from '../router'
import { FABRICA_MENU } from '../fabricaTela'

/* Fábrica de conteúdo da Laís (feed pronto, calendário, stories, legendas), em public/fabrica.
   O menu lateral e o topo são os da planê; as telas viram abas (no celular ocupa a tela toda). Só a dona vê. O que ela muda (legenda, data, horário, aprovado, postado) fica em
   settings.fabrica, na mesma conta da planê: aparece igual no celular e no notebook. */
export function FabricaConteudo({ aoVerIdeias }: { aoVerIdeias: () => void }) {
  const { data, setSettings } = useStore()
  const salvo = data.settings.fabrica
  const atual = useRef<Record<string, unknown>>(salvo ?? {})
  const quadro = useRef<HTMLIFrameElement>(null)
  const [tela, setTela] = useState({ v: 'hoje', n: 0 })

  useEffect(() => {
    atual.current = salvo ?? {}
    quadro.current?.contentWindow?.postMessage({ fabrica: 'dados', dados: atual.current }, location.origin)
  }, [salvo])

  useEffect(() => {
    const ouvir = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== quadro.current?.contentWindow) return
      const m = e.data as { fabrica?: string; chave?: string; valor?: unknown }
      if (m?.fabrica === 'oi') quadro.current?.contentWindow?.postMessage({ fabrica: 'dados', dados: atual.current }, location.origin)
      if (m?.fabrica === 'tela') setTela({ v: String(m.chave), n: Number(m.valor) || 0 })
      if (m?.fabrica === 'voltar') go('inicio')
      if (m?.fabrica === 'ideias') aoVerIdeias()
      if (m?.fabrica === 'salvar' && typeof m.chave === 'string') {
        const n = { ...atual.current }
        if (m.valor == null) delete n[m.chave]
        else n[m.chave] = m.valor
        atual.current = n
        setSettings({ fabrica: n })
      }
    }
    window.addEventListener('message', ouvir)
    return () => window.removeEventListener('message', ouvir)
  }, [setSettings, aoVerIdeias])

  useEffect(() => {
    document.body.classList.add('fabrica-aberta')
    return () => document.body.classList.remove('fabrica-aberta')
  }, [])

  const ir = (v: string) => (v === 'ideias' ? aoVerIdeias() : quadro.current?.contentWindow?.postMessage({ fabrica: 'ir', tela: v }, location.origin))
  const aberta = tela.v === 'conteudo' ? 'conteudos' : tela.v

  return (
    <div className="ig-fabrica">
      <div className="ig-abas" role="tablist" aria-label="Fábrica de conteúdo">
        {FABRICA_MENU.map((x) => (
          <button key={x.tela} type="button" role="tab" aria-selected={aberta === x.tela} className={aberta === x.tela ? 'on' : ''} onClick={() => ir(x.tela)}>
            <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={x.d} />
            </svg>
            {x.nome}
            {x.tela === 'conteudos' && tela.n > 0 ? <em title="Posts para aprovar">{tela.n}</em> : null}
          </button>
        ))}
      </div>
      <iframe ref={quadro} src="./fabrica/index.html" title="fábrica de conteúdo" allow="clipboard-write; web-share; fullscreen" />
    </div>
  )
}
