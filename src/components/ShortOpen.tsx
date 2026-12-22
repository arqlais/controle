import { useEffect, useState } from 'react'
import { openShort } from '../atalho'

/** Link curto do painel (#/c/<código>): abre o painel de verdade. */
export function ShortOpen({ code }: { code: string }) {
  const [erro, setErro] = useState(false)
  useEffect(() => {
    void openShort(code).then((ok) => !ok && setErro(true))
  }, [code])
  if (!erro) return <div className="loading-screen" />
  return (
    <div className="bf-public">
      <p className="muted" style={{ padding: 24, textAlign: 'center' }}>Este link não abriu. Confira se ele chegou inteiro ou peça um novo para quem mandou.</p>
    </div>
  )
}
