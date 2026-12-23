import { useEffect, useRef, useState } from 'react'
import { useStore } from '../store'
import { Icon } from './Icon'

/* Fábrica de conteúdo da Laís (feed pronto, calendário, stories, legendas), em public/fabrica.
   Só a dona vê esta aba. O que ela muda (legenda, data, horário, aprovado, postado) fica em
   settings.fabrica, na mesma conta da planê: aparece igual no celular e no notebook. */
export function FabricaConteudo() {
  const { data, setSettings } = useStore()
  const salvo = data.settings.fabrica
  const atual = useRef<Record<string, unknown>>(salvo ?? {})
  const quadro = useRef<HTMLIFrameElement>(null)
  const [cheia, setCheia] = useState(false)

  useEffect(() => {
    atual.current = salvo ?? {}
    quadro.current?.contentWindow?.postMessage({ fabrica: 'dados', dados: atual.current }, location.origin)
  }, [salvo])

  useEffect(() => {
    const ouvir = (e: MessageEvent) => {
      if (e.origin !== location.origin || e.source !== quadro.current?.contentWindow) return
      const m = e.data as { fabrica?: string; chave?: string; valor?: unknown }
      if (m?.fabrica === 'oi') quadro.current?.contentWindow?.postMessage({ fabrica: 'dados', dados: atual.current }, location.origin)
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
  }, [setSettings])

  useEffect(() => {
    document.body.classList.toggle('fabrica-cheia', cheia)
    return () => document.body.classList.remove('fabrica-cheia')
  }, [cheia])

  return (
    <div className={`ig-fabrica${cheia ? ' cheia' : ''}`}>
      <button className="btn ghost ig-fabrica-bt" onClick={() => setCheia(!cheia)}>
        <Icon name={cheia ? 'chevronL' : 'eye'} size={16} /> {cheia ? 'voltar para a planê' : 'ver em tela cheia'}
      </button>
      <iframe ref={quadro} src="./fabrica/index.html" title="fábrica de conteúdo" allow="clipboard-write; web-share; fullscreen" />
    </div>
  )
}
