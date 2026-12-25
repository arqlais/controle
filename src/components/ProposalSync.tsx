import { useEffect, useMemo, useRef } from 'react'
import { useAccess } from '../access'
import { useStore } from '../store'
import { proposalPayload, publishProposal } from '../proposalLink'
import { hashSig } from './ClientPanel'
import type { Client, Quote, Settings } from '../types'

const chave = (token: string) => `proposta-publicada:${token}`
const lida = (token: string) => {
  try {
    return localStorage.getItem(chave(token)) ?? ''
  } catch {
    return ''
  }
}
const guarda = (token: string, sig: string) => {
  try {
    localStorage.setItem(chave(token), sig)
  } catch {
    /* sem espaço: confere de novo na próxima vez */
  }
}

/** Mantém as propostas no ar em dia: mudou o valor, o status ou os dados em qualquer tela, a página da cliente acompanha. */
export function ProposalSync() {
  const { data, userId, isSample, sync } = useStore()
  const { has } = useAccess()
  // enquanto a nuvem carrega (ou sem conexão), os dados deste aparelho podem ser antigos: não publica nada
  const on = !isSample && sync !== 'loading' && sync !== 'offline'
  // só refaz a conta do orçamento que mudou
  const feito = useRef(new Map<string, { q: Quote; c?: Client; s: Settings; has: unknown; sig: string }>())
  const list = useMemo(() => {
    if (!on) return []
    return data.quotes
      .filter((q) => q.shareToken && q.clientId)
      .map((q) => {
        const c = data.clients.find((x) => x.id === q.clientId)
        const old = feito.current.get(q.id)
        if (old && old.q === q && old.c === c && old.s === data.settings && old.has === has) return { q, c, sig: old.sig }
        const sig = hashSig(JSON.stringify({ ...proposalPayload(data.settings, c, q, has), updatedAt: '' }))
        feito.current.set(q.id, { q, c, s: data.settings, has, sig })
        return { q, c, sig }
      })
  }, [on, data.quotes, data.clients, data.settings, has])
  const last = useRef<Record<string, string>>({})
  useEffect(() => {
    const mudou = list.filter(({ q, sig }) => {
      const t = q.shareToken!
      last.current[t] ??= lida(t)
      // primeira vez neste aparelho: a proposta já aprovada fica como a cliente viu
      if (!last.current[t] && (q.status === 'aprovado' || q.clientApproval)) {
        last.current[t] = sig
        guarda(t, sig)
      }
      return last.current[t] !== sig
    })
    if (!mudou.length) return
    const timer = setTimeout(async () => {
      for (const { q, c, sig } of mudou) {
        const t = q.shareToken!
        last.current[t] = sig
        await publishProposal(userId, proposalPayload(data.settings, c, q, has)).then(
          () => guarda(t, sig),
          () => (last.current[t] = 'erro'), // sem internet: tenta de novo na próxima mudança
        )
      }
    }, 1200)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, userId])
  return null
}
