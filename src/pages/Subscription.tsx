import { tirarTudoDoAr } from '../components/LinksNoAr'
import { PayNow } from '../components/PayNow'
import { useEffect, useState } from 'react'
import { signOut } from '../components/Auth'
import { BillingFields, billingMissing, validDoc } from './Checkout'
import type { Billing } from '../platform'
import { useAccess } from '../access'
import { Icon } from '../components/Icon'
import { Badge, Section } from '../components/ui'
import { ask, toast } from '../components/dialog'
import { LAUNCHED, cardPrice, cyclePrice, PLAN_PROFILE, REFERRAL, effectivePlan, PLANS, PLAN_LIST, PLATFORM, STATUS_LABEL, TRIAL_DAYS, money0, type PlanId } from '../plans'
import { platform, refLink, trialDaysLeft, trialOver, type MyReferral } from '../platform'
import { go, href } from '../router'
import { download, today } from '../utils'
import { useStore } from '../store'
import { CycleToggle, PlanPrice, cycleHint, useCycle } from '../components/PlanPrice'

/* "Minha assinatura": plano, teste grátis e troca de plano (em modo teste, sem cobrança). */

export default function SubscriptionPage({ onChat }: { onChat: () => void }) {
  const access = useAccess()
  const sub = access.sub
  const [busy, setBusy] = useState(false)
  if (access.isOwner)
    return (
      <div className="page">
        <Section title="sua conta">
          <p className="muted">Você é a dona da plataforma: tem tudo liberado e não paga assinatura. Os assinantes ficam no painel da plataforma.</p>
          <a className="btn primary" href={href('plataforma')}>
            <Icon name="crown" size={16} /> abrir painel
          </a>
        </Section>
      </div>
    )
  const left = trialDaysLeft(sub)
  // teste: troca o plano testado · assinar: vira um pedido, e quem libera é a administração
  const tryPlan = async (plan: PlanId) => {
    if (!(await ask(`Testar o plano ${PLANS[plan].name}? Você continua no teste grátis até o fim do prazo.`, { confirmLabel: 'Trocar plano' }))) return
    setBusy(true)
    try {
      await platform.choosePlan(plan)
      await access.refresh()
      toast(`Agora você está testando o plano ${PLANS[plan].name}.`)
    } catch {
      toast('Não foi possível trocar agora. Tente de novo ou fale com a gente no chat.')
    }
    setBusy(false)
  }
  // assinar: tela de compra (dados, endereço, pagamento) → vira pedido que a administração libera
  const request = (plan: PlanId) => go('assinatura', plan)
  const [cycle, setCycle] = useCycle()
  return (
    <div className="page">
      <div className="page-head">
        <div>
          <p className="eyebrow">sua conta</p>
          <h1>
            minha <em>assinatura</em>
          </h1>
        </div>
      </div>
      <p className="pf-note">
        <Icon name="alert" size={16} />
        <span>
          <b>Como assinar:</b> toque em “assinar”, preencha seus dados e a forma de pagamento. O {PLATFORM.support} confirma o pagamento com você e libera a sua conta. Nada é cobrado automaticamente.
        </span>
      </p>
      {/pago=1/.test(location.hash) && (
        <p className="pf-note">
          <Icon name="check" size={16} />
          <span>
            <b>Pagamento recebido!</b> A sua conta é liberada sozinha em poucos minutos. Se ainda aparecer como teste, atualize a página daqui a pouco.
          </span>
        </p>
      )}
      {/pago=pendente/.test(location.hash) && (
        <p className="pf-note is-warn">
          <Icon name="clock" size={16} />
          <span>Pagamento em análise. Assim que for aprovado, a conta é liberada sozinha.</span>
        </p>
      )}
      {sub && (
        <Section title="seu plano">
          <div className="pf-current">
            <div>
              <span className="pf-current-name">{PLANS[effectivePlan(sub)].name}</span>
              <span className="muted"> · {money0(PLANS[effectivePlan(sub)].price)}/mês</span>
            </div>
            <Badge color={sub.status === 'ativa' ? '#4f6475' : sub.status === 'trial' ? '#7d8c99' : '#b08a7e'}>{STATUS_LABEL[sub.status]}</Badge>
          </div>
          {sub.requestedPlan && (
            <p className="pf-note is-warn">
              <Icon name="clock" size={16} />
              <span>
                Pedido de assinatura do plano <b>{PLANS[sub.requestedPlan].name}</b> enviado{sub.requestedAt ? ` em ${new Date(sub.requestedAt).toLocaleDateString('pt-BR')}` : ''}. Aguardando a liberação do {PLATFORM.support}.
              </span>
            </p>
          )}
          {sub.requestedPlan && sub.status !== 'ativa' && (
            <PayNow plan={sub.requestedPlan} cycle={sub.requestedCycle ?? 'mensal'} pixAmount={cyclePrice(PLANS[sub.requestedPlan].price, sub.requestedCycle ?? 'mensal')} cardAmount={cardPrice(PLANS[sub.requestedPlan].price, sub.requestedCycle ?? 'mensal')} />
          )}
          {sub.status === 'trial' && (
            <>
              <div className="pf-trial-bar" aria-label={`${Math.max(0, left)} de ${TRIAL_DAYS} dias`}>
                <i style={{ width: `${Math.min(100, Math.max(0, ((TRIAL_DAYS - left) / TRIAL_DAYS) * 100))}%` }} />
              </div>
              <p className="muted small">{trialOver(sub) ? 'Seu teste grátis terminou. Assine um plano para continuar usando.' : `Faltam ${left} ${Math.abs(Number(left)) === 1 ? 'dia' : 'dias'} do teste grátis (até ${new Date(sub.trialEnds).toLocaleDateString('pt-BR')}).`}</p>
            </>
          )}
        </Section>
      )}
      {sub && (
        <button className="ref-promo" onClick={() => go('indique')}>
          <Icon name="gift" size={20} />
          <span className="grow">
            <b>indique e ganhe {REFERRAL.months === 1 ? '1 mês grátis' : `${REFERRAL.months} meses grátis`}</b>
            <small>a cada amigo que assinar · quem você indica ganha {REFERRAL.discount}% no 1º mês</small>
          </span>
          <Icon name="chevronR" size={16} />
        </button>
      )}
      <div className="cy-row">
        <CycleToggle value={cycle} onChange={setCycle} />
        <span className="muted small">{cycleHint(cycle)}</span>
      </div>
      <div className="pf-plan-cards">
        {PLAN_LIST.map((p) => {
          const current = effectivePlan(sub) === p.id
          return (
            <article key={p.id} className={`card pf-plan ${current ? 'is-current' : ''} ${p.featured ? 'is-featured' : ''}`}>
              <header>
                <h3>{p.name}</h3>
                {current && <Badge color="#3e4b57">{sub?.status === 'trial' ? 'no teste' : 'seu plano'}</Badge>}
              </header>
              <p className="lp-plan-for small">{PLAN_PROFILE[p.id]}</p>
              <PlanPrice price={p.price} cycle={cycle} />
              <p className="muted small">{p.pitch}</p>
              <ul className="pf-checks">
                {p.highlights.map((h) => (
                  <li key={h}>
                    <Icon name="check" size={14} /> {h}
                  </li>
                ))}
              </ul>
              <div className="stack-s">
                {sub?.status === 'ativa' && current ? (
                  <p className="muted small center">plano ativo ✓</p>
                ) : sub?.requestedPlan === p.id ? (
                  <p className="muted small center">pedido enviado · aguardando liberação</p>
                ) : (
                  <button className="btn primary block" disabled={busy || sub?.blocked} onClick={() => request(p.id)}>
                    {sub?.status === 'ativa' ? `trocar para o ${p.name}` : `assinar o ${p.name}`}
                  </button>
                )}
                {!current && sub?.status === 'trial' && !trialOver(sub) && (
                  <button className="btn ghost block" disabled={busy} onClick={() => void tryPlan(p.id)}>
                    testar este plano
                  </button>
                )}
              </div>
            </article>
          )
        })}
      </div>
      <MyBilling />
      <CloseAccount />
      <Section title="precisa de ajuda?">
        <p className="muted small">Dúvidas sobre o sistema, sugestões ou problemas: fale direto com a gente pelo chat.</p>
        <button className="btn" onClick={onChat}>
          <Icon name="chat" size={16} /> conversar com {PLATFORM.supportWith}
        </button>
      </Section>
    </div>
  )
}

/** Aviso no topo durante o teste grátis (e quando ele termina). */
/** Teste grátis: uma linha só. Aparece no início (e em todas as telas nos 3 últimos dias). */
export function TrialBanner({ page }: { page?: string }) {
  const { sub, isOwner } = useAccess()
  if (isOwner || !sub || sub.status !== 'trial') return null
  const left = trialDaysLeft(sub)
  if (left > 3 && page && page !== 'inicio') return null
  return (
    <a className={`slim-banner pf-trial-banner ${left <= 3 ? 'is-urgent' : ''}`} href={href('assinatura')} title={`Teste do plano ${PLANS[effectivePlan(sub)].name}: tudo liberado até o fim do teste`}>
      <Icon name="star" size={14} />
      <span className="grow">{left > 0 ? <>teste grátis · <b>{left} {left === 1 ? 'dia' : 'dias'}</b></> : <b>teste encerrado</b>}</span>
      <span className="slim-cta">
        planos <Icon name="chevronR" size={13} />
      </span>
    </a>
  )
}

/** Conta bloqueada pela dona (ou teste encerrado): dados preservados, só a leitura do aviso + chat + backup. */
export function BlockedScreen({ onChat }: { onChat: () => void }) {
  const { data } = useStore()
  const { sub } = useAccess()
  const expired = trialOver(sub)
  if (sub?.deletedAt)
    return (
      <div className="page">
        <section className="card pf-blocked">
          <Icon name="lock" size={30} />
          <h1>
            conta <em>apagada</em>
          </h1>
          <p className="muted">Você apagou esta conta e os dados do sistema foram removidos. Se quiser voltar, crie uma conta nova com outro e-mail ou fale com a gente.</p>
          <div className="row gap-s wrap center">
            <button className="btn" onClick={onChat}>
              <Icon name="chat" size={16} /> conversar com {PLATFORM.supportWith}
            </button>
            <button className="btn ghost" onClick={() => signOut()}>
              sair
            </button>
          </div>
        </section>
      </div>
    )
  return (
    <div className="page">
      <section className="card pf-blocked">
        <Icon name="lock" size={30} />
        <h1>
          {expired ? (
            <>
              seu teste <em>terminou</em>
            </>
          ) : (
            <>
              conta <em>pausada</em>
            </>
          )}
        </h1>
        <p className="muted">
          {expired && !LAUNCHED
            ? `Obrigada por testar! As assinaturas abrem no lançamento da ${PLATFORM.name}. Quer continuar testando até lá? É só pedir pelo chat. Seus dados estão guardados e nada foi apagado.`
            : expired
            ? 'Para continuar usando, peça a assinatura de um plano. Seus dados estão guardados e nada foi apagado.'
            : `Seu acesso está pausado no momento. Seus dados estão guardados e nada foi apagado. Fale com ${PLATFORM.supportWith} pelo chat para resolver.`}
        </p>
        <div className="row gap-s wrap center">
          {expired && LAUNCHED && (
            <a className="btn primary" href={href('assinatura')}>
              pedir assinatura
            </a>
          )}
          <button className="btn" onClick={onChat}>
            <Icon name="chat" size={16} /> conversar com {PLATFORM.supportWith}
          </button>
          <button className="btn ghost" onClick={() => download(`backup-${today()}.json`, JSON.stringify(data, null, 2))}>
            <Icon name="download" size={16} /> baixar meus dados
          </button>
        </div>
      </section>
    </div>
  )
}

/** Meus dados de cobrança: a pessoa confere e corrige (os mesmos que a dona vê no painel). */
function MyBilling() {
  const [b, setB] = useState<Billing | null>(null)
  const [edit, setEdit] = useState(false)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    platform.myBilling().then(setB).catch(() => undefined)
  }, [])
  if (!b) return null
  const set = (patch: Partial<Billing>) => setB((x) => (x ? { ...x, ...patch } : x))
  const missing = billingMissing(b)
  return (
    <Section
      title="meus dados"
      action={
        !edit && (
          <button className="btn small" onClick={() => setEdit(true)}>
            <Icon name="edit" size={14} /> corrigir
          </button>
        )
      }
    >
      {edit ? (
        <>
          <BillingFields part="dados" b={b} set={set} docOk={validDoc(b.doc)} />
          <BillingFields part="endereco" b={b} set={set} docOk={validDoc(b.doc)} />
          {missing.length > 0 && <p className="text-bad small">Falta: {missing.join(', ')}.</p>}
          <div className="row gap-s">
            <button
              className="btn primary"
              disabled={busy || missing.length > 0}
              onClick={async () => {
                setBusy(true)
                try {
                  await platform.saveBilling(null, b)
                  toast('Dados atualizados.')
                  setEdit(false)
                } catch {
                  toast('Não foi possível salvar agora. Tente de novo.')
                }
                setBusy(false)
              }}
            >
              salvar
            </button>
            <button className="btn ghost" onClick={() => (setEdit(false), void platform.myBilling().then(setB))}>
              cancelar
            </button>
          </div>
        </>
      ) : (
        <p className="muted small">
          {b.fullName} · {b.doc} · {b.phone} · {b.email}
          <br />
          {[b.address, b.number, b.complement].filter(Boolean).join(', ')} · {b.city}
        </p>
      )}
    </Section>
  )
}

/** Encerrar a conta: desativar (tudo guardado, dá para voltar) ou apagar de vez. */
function CloseAccount() {
  const access = useAccess()
  const { data, userId } = useStore()
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const run = async (apagar: boolean) => {
    setBusy(true)
    try {
      // antes de apagar, os links que os clientes têm saem do ar (depois a conta não consegue mais mexer neles)
      if (apagar) await tirarTudoDoAr(userId, data)
      await platform.closeAccount(apagar)
      if (apagar) {
        toast('Conta apagada.')
        await signOut()
      } else {
        toast('Conta desativada. Seus dados continuam guardados.')
        await access.refresh()
      }
    } catch {
      toast('Não foi possível agora. Tente de novo ou fale com a gente no chat.')
    }
    setBusy(false)
  }
  return (
    <Section title="encerrar conta">
      {!open ? (
        <>
          <p className="muted small">Quer dar uma pausa ou sair da {PLATFORM.name}? Você pode desativar (tudo fica guardado) ou apagar a conta.</p>
          <button className="btn ghost small" onClick={() => setOpen(true)}>
            ver opções
          </button>
        </>
      ) : (
        <div className="close-account">
          <div className="close-opt">
            <b>desativar minha conta</b>
            <p className="muted small">A assinatura para e ninguém cobra nada. Seus clientes, orçamentos e o financeiro ficam guardados: é só pedir para voltar quando quiser.</p>
            <button className="btn small" disabled={busy} onClick={async () => (await ask('Desativar sua conta? Seus dados continuam guardados e dá para voltar quando quiser.', { confirmLabel: 'Desativar' })) && run(false)}>
              desativar
            </button>
          </div>
          <div className="close-opt is-danger">
            <b>apagar minha conta</b>
            <p className="muted small">Apaga de vez os dados do sistema (clientes, orçamentos, demandas, financeiro) e tira do ar os links que seus clientes têm. Não dá para desfazer. Antes, se quiser, baixe uma cópia.</p>
            <button className="btn ghost small" onClick={() => download(`backup-${today()}.json`, JSON.stringify(data, null, 2))}>
              <Icon name="download" size={14} /> baixar meus dados
            </button>
            <label className="field">
              <span className="field-label">para confirmar, escreva APAGAR</span>
              <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="APAGAR" autoCapitalize="characters" />
            </label>
            <button className="btn danger small" disabled={busy || typed.trim().toUpperCase() !== 'APAGAR'} onClick={() => void run(true)}>
              apagar minha conta
            </button>
          </div>
          <button className="link small" onClick={() => (setOpen(false), setTyped(''))}>
            deixa para lá
          </button>
        </div>
      )}
    </Section>
  )
}

/** Indique e ganhe: link próprio, compartilhar e quem já veio pela indicação. */
export function ReferralCard({ code, plain }: { code: string; plain?: boolean }) {
  const [list, setList] = useState<MyReferral[] | null>(null)
  useEffect(() => {
    platform.myReferrals().then(setList).catch(() => setList([]))
  }, [])
  const link = code ? refLink(code) : ''
  const text = `Uso a ${PLATFORM.name} para organizar clientes, orçamentos, contratos e obra. Testa grátis por ${TRIAL_DAYS} dias pelo meu link e ganha ${REFERRAL.discount}% de desconto no primeiro mês: ${link}`
  const gained = (list ?? []).filter((x) => x.rewarded).length
  const body = (
      <div className="ref-card">
        <p className="ref-lead">
          Quem você indicar ganha <b>{REFERRAL.discount}% de desconto no primeiro mês</b>. Quando a pessoa assinar, você ganha <b>{REFERRAL.months} {REFERRAL.months === 1 ? 'mês grátis' : 'meses grátis'}</b>. Sem limite de indicações.
        </p>
        {link ? (
          <>
            <div className="connect-link">
              <input readOnly value={link} onFocus={(e) => e.target.select()} aria-label="Seu link de indicação" />
              <button aria-label="Copiar" title="copiar" className="btn small" onClick={() => navigator.clipboard?.writeText(link).then(() => toast('Link copiado.'), () => toast(link))}>
                <Icon name="copy" size={14} />
              </button>
            </div>
            <div className="row gap-s wrap">
              <a className="btn small primary" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
                <Icon name="whatsapp" size={14} /> mandar no WhatsApp
              </a>
              <button className="btn small ghost" onClick={() => navigator.clipboard?.writeText(text).then(() => toast('Mensagem copiada.'), () => toast(text))}>
                <Icon name="copy" size={14} /> copiar mensagem
              </button>
            </div>
          </>
        ) : (
          <p className="muted small">Seu link aparece aqui assim que a conta terminar de ser configurada.</p>
        )}
        {list && list.length > 0 && (
          <>
            <p className="ref-count small">
              <b>{list.length}</b> {list.length === 1 ? 'pessoa veio' : 'pessoas vieram'} pela sua indicação{gained ? ` · ${gained} ${gained === 1 ? 'mês grátis liberado' : 'meses grátis liberados'}` : ''}
            </p>
            <ul className="ref-list">
              {list.map((x, i) => (
                <li key={i}>
                  <span className="ref-avatar">{(x.name || '?')[0].toUpperCase()}</span>
                  <b className="grow">{x.name}</b>
                  <span className={`ref-status is-${x.rewarded ? 'ok' : x.status === 'assinou' ? 'sub' : 'trial'}`}>{x.rewarded ? 'mês grátis liberado' : x.status}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
  )
  return plain ? body : <Section title="indique e ganhe">{body}</Section>
}
