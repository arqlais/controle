import { useEffect, useState } from 'react'
import { useAccess } from '../access'
import { Icon } from '../components/Icon'
import { TRIAL_DAYS } from '../plans'

/* planê.mob: plugin de marcenaria paramétrica para SketchUp (repositório arqlais/plugins).
   Por enquanto só a dona vê esta página: baixar o plugin, a versão publicada, as novidades,
   como instalar e o rascunho de como vender. Nada aqui aparece para assinantes nem no site público. */

const RAMO = 'claude/elegant-archimedes-k2hbjw'
const BRUTO = `https://raw.githubusercontent.com/arqlais/plugins/${RAMO}`
const RBZ = `${BRUTO}/dist/marce.rbz`

interface Versao {
  versao: string
  notas?: string[]
}

export default function Mob() {
  const { isOwner } = useAccess()
  const [info, setInfo] = useState<Versao | null>(null)
  const [erro, setErro] = useState(false)
  useEffect(() => {
    if (!isOwner) return
    fetch(`${BRUTO}/versao.json?t=${Date.now()}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j: Versao) => setInfo(j))
      .catch(() => setErro(true))
  }, [isOwner])

  if (!isOwner)
    return (
      <div className="page">
        <section className="card">
          <p className="muted">Esta área ainda não está disponível.</p>
        </section>
      </div>
    )

  return (
    <div className="page mob">
      <section className="ind-hero">
        <span className="ind-gift" aria-hidden>
          <Icon name="ruler" size={30} />
        </span>
        <p className="eyebrow">planê.mob · só para você</p>
        <h1>
          marcenaria paramétrica <em>no SketchUp</em>
        </h1>
        <p className="ind-lead">
          Do volume no modelo ao detalhamento do marceneiro: caixaria, portas, gavetas com ferragens de verdade, aramados, conferência técnica, lista de peças, plano de corte e pranchas
          que se atualizam sozinhas quando o móvel muda.
        </p>
      </section>

      <section className="card">
        <h2>versão publicada</h2>
        {info ? (
          <>
            <p>
              <b>planê.mob {info.versao}</b>
            </p>
            {info.notas?.length ? (
              <ul>
                {info.notas.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            ) : null}
          </>
        ) : (
          <p className="muted">{erro ? 'Não foi possível consultar a versão agora (sem internet ou o GitHub fora do ar).' : 'consultando…'}</p>
        )}
        <p>
          <a className="btn primary" href={RBZ} download>
            baixar o instalador (.rbz)
          </a>
        </p>
        <p className="muted small">Quem já instalou não precisa baixar de novo: no SketchUp, o botão "Atualizar" da planê.mob instala a versão nova sozinho.</p>
      </section>

      <section className="card">
        <h2>editar sem o SketchUp</h2>
        <p>
          A mesma janela do plugin, no navegador: abra o projeto salvo pelo plugin (botão "Salvar projeto para o site", na aba Relatório), edite os móveis e o caderno de
          marcenaria e salve. No SketchUp, "Trazer projeto do site" atualiza cada móvel no lugar.
        </p>
        <p>
          <a className="btn primary" href="/mob/editor/" target="_blank" rel="noreferrer">
            abrir o editor da planê.mob
          </a>
        </p>
        <p className="muted small">O projeto fica só no seu computador (arquivo .planemob.json); nada é enviado para a internet.</p>
      </section>

      <section className="card">
        <h2>como instalar</h2>
        <ol className="ind-steps">
          <li>
            <b>1</b>
            <span>
              <strong>baixe o instalador</strong>
              <small>o arquivo marce.rbz, no botão acima</small>
            </span>
          </li>
          <li>
            <b>2</b>
            <span>
              <strong>no SketchUp: Extensões → Extension Manager → Install Extension</strong>
              <small>escolha o arquivo baixado e confirme</small>
            </span>
          </li>
          <li>
            <b>3</b>
            <span>
              <strong>rode o autoteste</strong>
              <small>Extensões → planê.mob → Autoteste: confere tudo e desfaz no fim</small>
            </span>
          </li>
        </ol>
      </section>

      <section className="card">
        <h2>como vender (rascunho, ainda não publicado)</h2>
        <p>A planê.mob pode ser assinada sozinha ou vir junto no plano mais completo da planê:</p>
        <ul>
          <li>
            <b>só a planê.mob</b>: para marceneiros e projetistas de móveis que não precisam da gestão
          </li>
          <li>
            <b>incluída no plano completo da planê</b>: vantagem para quem já assina a gestão
          </li>
          <li>
            <b>{TRIAL_DAYS} dias grátis</b>: depois do teste, as pranchas saem com marca d'água até assinar
          </li>
          <li>
            <b>no plugin</b>: entra com a conta da planê uma vez e confere a assinatura; sem internet, segue funcionando por um tempo
          </li>
        </ul>
        <p className="muted small">Preços e o que entra em cada plano ficam para decidir antes do lançamento.</p>
      </section>
    </div>
  )
}
