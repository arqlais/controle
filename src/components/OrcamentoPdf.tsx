import { useEffect, useState } from 'react'
import { BASE_SETTINGS } from '../baseSettings'
import { loadProposal, type ProposalPayload } from '../proposalLink'
import { applyCustomFont } from '../theme'
import type { Client, Settings } from '../types'
import { QuoteDoc } from './Docs'
import { PAGE } from './docs/DocPage'
import { Icon } from './Icon'
import { DocScale, usePdf } from './Print'

/* PDF do orçamento dentro do painel do cliente: abre e fecha ali mesmo e baixa direto, sem ir para outra página.
   A folha é a mesma da proposta enviada. */
export default function OrcamentoPdf({ codigo }: { codigo: string }) {
  const [d, setD] = useState<ProposalPayload | null | undefined>(undefined)
  const [aberto, setAberto] = useState(true)
  const [grande, setGrande] = useState(false) // celular: toque na folha para ler de perto
  const pdf = usePdf()
  useEffect(() => {
    let vivo = true
    loadProposal(codigo).then(
      (r) => {
        if (!vivo) return
        const s = r?.data.s
        if (s && (s.customFont || s.customBodyFont)) applyCustomFont({ customFont: s.customFont ?? '', customBodyFont: s.customBodyFont ?? '', displayFont: s.displayFont || BASE_SETTINGS.displayFont })
        setD(r?.data ?? null)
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
        <button type="button" onClick={() => setAberto((x) => !x)} aria-expanded={aberto}>
          <Icon name="file" size={15} /> {aberto ? 'fechar PDF' : 'abrir PDF'}
        </button>
        <button type="button" className="is-cheio" disabled={pdf.busy} onClick={() => (d.slides ? pdf.downloadSlides(doc, nome) : pdf.download(doc, nome))}>
          <Icon name="download" size={15} /> {pdf.busy ? 'gerando…' : 'baixar PDF'}
        </button>
      </div>
      {aberto && (
        <div className={`orc-folha${grande ? ' is-grande' : ''}`} onClick={() => setGrande((x) => !x)}>
          <DocScale width={d.slides ? PAGE.slide[0] : PAGE.a4[0]}>{doc}</DocScale>
        </div>
      )}
      {aberto && <p className="orc-aviso orc-dica">{grande ? 'arraste para ler · toque para diminuir' : 'toque na folha para aumentar'}</p>}
      {pdf.portal}
    </div>
  )
}
