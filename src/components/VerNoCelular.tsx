import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from './Icon'

/* "Ver no celular": a dona vê a mesma página numa moldura de celular, sem sair do computador.
   É a página real (mesmo endereço), só que na largura de um celular: o que aparece ali é o que chega para o cliente. */

const NOME = 'planê-no-celular'
/** Esta página já está dentro da moldura (não mostra o botão nem os avisos da dona de novo). */
export const naMoldura = () => typeof window !== 'undefined' && window.name === NOME && window.parent !== window

const W = 390
const H = 844

export function VerNoCelular({ className = 'btn small' }: { className?: string }) {
  const [src, setSrc] = useState('')
  const [k, setK] = useState(1)
  useEffect(() => {
    if (!src) return
    const medir = () => setK(Math.min(1, (window.innerHeight - 112) / H))
    const tecla = (e: KeyboardEvent) => e.key === 'Escape' && setSrc('')
    medir()
    window.addEventListener('resize', medir)
    window.addEventListener('keydown', tecla)
    const antes = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('resize', medir)
      window.removeEventListener('keydown', tecla)
      document.body.style.overflow = antes
    }
  }, [src])
  if (naMoldura()) return null
  return (
    <>
      <button type="button" className={`${className} vcel-botao`} onClick={() => setSrc(window.location.href)}>
        <Icon name="smartphone" size={14} /> ver no celular
      </button>
      {src &&
        createPortal(
          <div className="vcel" role="dialog" aria-modal="true" aria-label="Como aparece no celular">
            <div className="vcel-topo">
              <span>como aparece no celular</span>
              <button type="button" className="btn small" onClick={() => setSrc('')} autoFocus>
                <Icon name="monitor" size={14} /> voltar ao computador
              </button>
            </div>
            <div className="vcel-fone" style={{ width: W * k, height: H * k }}>
              <iframe name={NOME} src={src} title="Como aparece no celular" style={{ width: W, height: H, transform: `scale(${k})` }} />
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
