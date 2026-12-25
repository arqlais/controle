import { CLOUD, supabase } from './cloud'
import { uid } from './utils'

/* Só o envio do aviso (páginas públicas do cliente). Fica separado de src/avisar.ts, que lê e aplica os avisos
   e precisa do sistema inteiro: assim a página do cliente abre leve. */

export interface ClientEvent {
  user: string // conta do profissional
  kind: 'assinatura' | 'recado' | 'aprovacao' | 'visualizou' | 'pedido' | 'dados' | 'imagens' | 'avaliacao' | 'pagamento' | 'abriu' | 'email'
  ref: string // o que é (token do contrato, id do recado): não repete
  cliente: string
  titulo: string
  texto?: string
  code?: string // assinatura: o código que confere com o texto do contrato
  clienteEmail?: string
  painel?: string // token do painel (recados) ou da proposta (aprovação)
  opcao?: string // aprovação: opção escolhida
  studio?: string
  aparelho?: string // cadastro de e-mail no painel: prova de que entrou com o código
  link?: string // assinatura: endereço da cópia do contrato assinado
}

export const LOCAL = 'avisos-de-clientes'
export type Row = { id: string | number; kind: string; ref: string; payload: { cliente?: string; titulo?: string; texto?: string; code?: string; painel?: string; contato?: string; opcao?: string }; created_at: string }

/** Manda o aviso (página pública). Sem nuvem (prévia), fica neste navegador. Nunca trava a página. */
export async function avisar(ev: ClientEvent): Promise<boolean> {
  if (CLOUD && ev.user) {
    try {
      const { error } = await supabase!.functions.invoke('avisos', { body: { tipo: 'cliente', ...ev } })
      return !error
    } catch {
      return false
    }
  }
  try {
    const all = JSON.parse(localStorage.getItem(LOCAL) || '[]') as Row[]
    if (!all.some((r) => r.kind === ev.kind && r.ref === ev.ref)) {
      all.push({ id: uid(), kind: ev.kind, ref: ev.ref, payload: { cliente: ev.cliente, titulo: ev.titulo, texto: ev.texto, code: ev.code, painel: ev.painel, contato: ev.clienteEmail, opcao: ev.opcao }, created_at: new Date().toISOString() })
      localStorage.setItem(LOCAL, JSON.stringify(all.slice(-50)))
    }
    return true
  } catch {
    return false
  }
}
