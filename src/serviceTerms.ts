import { money } from './utils'
import { REVIEW_DAYS } from './review'

/* Termos do serviço: um acordo curto que a cliente aceita no link da proposta, antes de pagar o sinal.
   Serve para quem não trabalha com contrato (quem prefere contrato escolhe "contrato" no orçamento).
   O texto sai do próprio orçamento (serviço, valor, sinal, prazo, ajustes) e o texto aceito fica guardado. */

export const TERMOS_VERSAO = 2

/** Como a proposta fecha pelo link: termos + Pix do sinal (padrão), contrato para assinar, ou só aprovar. */
export type Closing = 'termos' | 'contrato' | 'aprovar'
export const CLOSING_LABEL: Record<Closing, string> = {
  termos: 'termos do serviço + Pix do sinal',
  contrato: 'contrato para assinar',
  aprovar: 'só aprovar',
}

/** Regra do sinal: uma porcentagem do total, ou a 1ª parcela de um pacote mensal. */
export type SignalRule = { pct: number } | { months: number }

export function signalOf(rule: SignalRule, total: number): { amount: number; label: string } {
  if ('months' in rule) {
    const each = Math.floor((total / rule.months) * 100) / 100
    return { amount: Math.round((total - each * (rule.months - 1)) * 100) / 100, label: `1ª parcela de ${rule.months}` }
  }
  const pct = Math.min(100, Math.max(1, Math.round(rule.pct)))
  return { amount: Math.round(total * pct) / 100, label: pct === 100 ? 'pagamento integral' : `sinal de ${pct}%` }
}

export interface TermsInput {
  studio: string // quem presta o serviço
  number: string // nº da proposta
  service: string // o que foi escolhido (título + opção)
  total: number
  signal: { amount: number; label: string }
  rest: string // como fica o restante (texto da proposta)
  deadlineDays: number
  revisions: number
}

/** Texto dos termos, em itens curtos. O mesmo texto vai para a tela, para o aviso e para a cópia de quem aceitou. */
export function serviceTerms(t: TermsInput): string {
  const who = t.studio || 'o(a) profissional'
  const restante = Math.round((t.total - t.signal.amount) * 100) / 100
  const linhas = [
    `1. Serviço: ${t.service}, conforme a proposta nº ${t.number}. Está incluído o que aparece na proposta.`,
    `2. Valor: ${money(t.total)}. Para começar, ${t.signal.label} de ${money(t.signal.amount)} por Pix.${restante > 0 ? ` O restante, ${money(restante)}, ${t.rest.trim() ? `conforme a proposta: ${t.rest.trim().replace(/\s*\|\s*/g, '; ').replace(/\.$/, '')}.` : 'conforme combinado na proposta.'}` : ''}`,
    `3. Início e prazo: o trabalho começa depois da confirmação do pagamento e do recebimento das informações necessárias (medidas, fotos, referências).${t.deadlineDays > 0 ? ` O prazo é de ${t.deadlineDays} dias úteis a partir daí.` : ' O prazo é combinado no início.'} Fins de semana e feriados não contam.`,
    `4. Respostas: cada envio para aprovação tem ${REVIEW_DAYS} dias úteis para resposta. O tempo de espera pela resposta não conta no prazo de entrega: demora no retorno e pedidos de alteração podem mudar a data.`,
    `5. Ajustes: ${t.revisions > 0 ? `estão incluídas ${t.revisions} rodada${t.revisions > 1 ? 's' : ''} de ajustes` : 'ajustes não estão incluídos'}. Ajustes além disso, ou mudanças de escopo depois de uma etapa aprovada, são orçados à parte.`,
    `6. Desistência: dá para desistir em até 7 dias depois do aceite. Se o trabalho ainda não tiver começado, o valor pago é devolvido por inteiro; se já tiver começado a pedido de quem contratou, é descontado o que já foi feito.`,
    `7. Autoria: o projeto é de autoria de ${who} (Lei 9.610/98) e é para uso no que foi contratado. Os arquivos não podem ser revendidos nem repassados para outros projetos.`,
    `8. Aceite: ao aceitar, quem contratou confirma que leu e concorda com estes termos. Nome, data e hora do aceite ficam registrados.`,
  ]
  return linhas.join('\n')
}
