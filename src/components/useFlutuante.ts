import { useEffect, useRef, type RefObject } from 'react'

/** Janela flutuante do painel do cliente: trava a rolagem do fundo, prende o Tab dentro dela e fecha no Esc. */
export function useFlutuante(caixa: RefObject<HTMLDivElement | null>, onClose: () => void) {
  const fechar = useRef(onClose)
  fechar.current = onClose
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    const rolagem = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    caixa.current?.focus({ preventScroll: true })
    const k = (e: KeyboardEvent) => {
      // outra janela por cima (ex.: "arquivo pronto" no iPhone): o teclado é dela
      if (document.querySelector('.modal-backdrop')) return
      if (e.key === 'Escape') return fechar.current()
      if (e.key !== 'Tab' || !caixa.current) return
      const f = [...caixa.current.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], textarea, input')]
      const i = f.indexOf(document.activeElement as HTMLElement)
      if (e.shiftKey ? i <= 0 : i < 0 || i === f.length - 1) {
        e.preventDefault()
        f[e.shiftKey ? f.length - 1 : 0]?.focus()
      }
    }
    window.addEventListener('keydown', k)
    return () => {
      window.removeEventListener('keydown', k)
      document.body.style.overflow = rolagem
      antes?.focus?.({ preventScroll: true })
    }
  }, [caixa])
}
