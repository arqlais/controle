import { useEffect, useRef, useState } from 'react'
import { BASE_SETTINGS } from '../baseSettings'
import { loadProposal, type ProposalPayload } from '../proposalLink'
import { applyCustomFont } from '../theme'
import type { Client, Settings } from '../types'
import { QuoteDoc } from './Docs'
import { PAGE } from './docs/DocPage'
import { Icon } from './Icon'
import { DocScale, usePdf } from './Print'
import { BOTH, comboTotal, isCombo, optionTotal, shownOptions } from '../utils'

/* PDF do orçamento dentro do painel do cliente: aparece na janela flutuante e baixa direto, sem ir para outra página.
   A folha é a mesma da proposta enviada. */
export type PartesDoOrcamento = { partes: { nome: string; valor: number }[]; total: number }

export default function OrcamentoPdf({ codigo, onPartes }: { codigo: string; onPartes?: (p: PartesDoOrcamento) => void }) {
  const [d, setD] = useState<ProposalPayload | null | undefined>(undefined)
  const [grande, setGrande] = useState(false) // celular: toque na folha para ler de perto
  const pdf = usePdf()
  const avisar = useRef(onPartes)
  avisar.current = onPartes
  useEffect(() => {
    let vivo = true
    loadProposal(codigo).then(
      (r) => {
        if (!vivo) return
        const s = r?.data.s
        if (s && (s.customFont || s.customBodyFont)) applyCustomFont({ customFont: s.customFont ?? '', customBodyFont: s.customBodyFont ?? '', displayFont: s.displayFont || BASE_SETTINGS.displayFont })
        setD(r?.data ?? null)
        // várias propostas fechadas juntas: o resumo mostra o valor de cada uma, igual ao PDF
        const q = r?.data.quote
        if (q && isCombo(q) && q.chosenOption === BOTH) avisar.current?.({ partes: shownOptions(q).map((o) => ({ nome: o.name.trim(), valor: optionTotal(o) })), total: comboTotal(q) })
      },
      () => vivo && setD(null),
    )
    return () => {
      vivo = false
    }
  }, [codigo])
  if (d === undefined) return <p className="orc-aviso">abrindo o PDF…</p>
  if (d === null) return <p className="orc-aviso">O PDF deste orçamento não está disponível agora.</p>
  const doc = <QuoteDoc s={{ ...BASE_SETTINGS, ...d.s } as Settings} client={{ id: '', name: d.clientFull } as Client} quote={d.quote} />
  const nome = `Orçamento ${d.number} - ${d.clientFull || d.studio}.pdf`
  return (
    <div className="orc-pdf">
      <div className="orc-btns">
        <button type="button" className="is-cheio" disabled={pdf.busy} onClick={() => (d.slides ? pdf.downloadSlides(doc, nome) : pdf.download(doc, nome))}>
          <Icon name="download" size={15} /> {pdf.busy ? 'gerando…' : 'baixar PDF'}
        </button>
      </div>
      <div className="orc-ver">
        <div className={`orc-folha${grande ? ' is-grande' : ''}`} onClick={() => setGrande((x) => !x)}>
          <DocScale width={d.slides ? PAGE.slide[0] : PAGE.a4[0]}>{doc}</DocScale>
        </div>
        <p className="orc-aviso orc-dica">{grande ? 'arraste para ler · toque para diminuir' : 'toque na folha para aumentar'}</p>
      </div>
      {pdf.portal}
    </div>
  )
}
