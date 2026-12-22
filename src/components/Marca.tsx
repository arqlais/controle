import { useMemo } from 'react'
import { marcaMedidas, temMarca } from '../review'

/* Marca d'água fina por cima da imagem: uma camada só, parada, sobre o render e o print. `de`/`ate`: só um pedaço, em % (a parte do print, ou a do render). */
export function Marca({ w, h, text, de = 0, ate = 100 }: { w?: number; h?: number; text: string; de?: number; ate?: number }) {
  const W = w || 1600
  const H = h || 1200
  const m = useMemo(() => marcaMedidas(W, H, text), [W, H, text])
  return (
    <svg
      className="cpr-marca"
      aria-hidden="true"
      viewBox={`0 0 ${W} ${H}`}
      preserveAspectRatio="xMidYMid slice"
      style={{ clipPath: `inset(0 ${100 - ate}% 0 ${de}%)` }}
    >
      <g transform={`translate(${W / 2} ${H / 2}) rotate(-22.5)`} fontFamily={m.familia} fontWeight={300} fontSize={m.size} letterSpacing={m.espaco} textAnchor="middle" dominantBaseline="central">
        {m.pontos.map(([x, y]) => (
          <g key={`${x}|${y}`}>
            <text x={x + m.sombra} y={y + m.sombra} fill={m.escuro}>
              {m.label}
            </text>
            <text x={x} y={y} fill={m.claro}>
              {m.label}
            </text>
          </g>
        ))}
      </g>
    </svg>
  )
}

/** A camada certa para a imagem na tela. Nas novas, uma só por cima de tudo. As antigas já têm a marca gravada:
 *  a camada cobre só o lado que não tem, no mesmo desenho, para nunca repetir nem sumir ao arrastar. */
export function MarcaFixa({ v, outra, cut, text }: { v: { w?: number; h?: number; marked?: boolean; at?: string }; outra?: { marca?: boolean } | null; cut: number; text: string }) {
  const gravada = temMarca(v)
  if (gravada && (!outra || outra.marca)) return null
  return <Marca w={v.w} h={v.h} text={text} de={!gravada && outra?.marca ? cut : 0} ate={gravada ? cut : 100} />
}
