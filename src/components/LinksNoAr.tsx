import { useEffect, useMemo, useRef } from 'react'
import { useStore } from '../store'
import { useAccess } from '../access'
import { viewingAsClient } from '../viewAs'
import { unpublishPanel } from '../clientPanel'
import { proposalPayload, publishProposal, unpublishProposal } from '../proposalLink'
import { unpublishSign } from '../contractSign'
import { deleteBriefingLink } from '../briefingApi'
import { cancelDataLink } from '../contractData'
import { unpublishPortal } from '../studioApi'
import { unpublishPage } from '../studioPage'
import { CLOUD, publishAgenda } from '../cloud'
import type { Data } from '../types'

/* Tudo o que está publicado para clientes (painel, proposta, contrato, briefing, pedido de dados) acompanha a conta:
   - o que some da conta (cliente, orçamento, contrato ou briefing apagado, cadastros juntados) sai do ar;
   - a proposta publicada é atualizada quando o orçamento muda em qualquer tela, não só com o editor aberto.
   O que não deu para tirar (sem internet) fica numa fila e é tentado de novo. */

const links = (d: Data): string[] => [
  ...d.clients.filter((c) => c.panel?.enabled && c.panel.token).map((c) => `painel:${c.panel!.token}`),
  ...d.clients.filter((c) => c.dataLink?.status === 'enviado').map((c) => `dados:${c.dataLink!.id}`),
  ...d.quotes.filter((q) => q.shareToken).map((q) => `proposta:${q.shareToken}`),
  ...(d.contracts ?? []).filter((c) => c.signToken).map((c) => `contrato:${c.signToken}`),
  ...(d.briefings ?? []).map((b) => `briefing:${b.id}`),
  ...d.projects.filter((p) => p.portal?.enabled && p.portal.token).map((p) => `portal:${p.portal!.token}`),
]

const tira = async (userId: string, link: string) => {
  const [tipo, id] = [link.slice(0, link.indexOf(':')), link.slice(link.indexOf(':') + 1)]
  if (tipo === 'painel') await unpublishPanel(userId, id)
  else if (tipo === 'proposta') await unpublishProposal(userId, id)
  else if (tipo === 'contrato') await unpublishSign(id, userId)
  else if (tipo === 'briefing') await deleteBriefingLink(id, userId)
  else if (tipo === 'dados') await cancelDataLink(id, userId)
  else if (tipo === 'portal') await unpublishPortal(id, userId)
  // se voltar (backup, versão anterior), publica de novo
  try {
    localStorage.removeItem(tipo === 'painel' ? `painel-privado:${id}` : `proposta-no-ar:${id}`)
  } catch {
    /* ok */
  }
}

/** Conta apagada: tudo o que ela publicou sai do ar antes (depois a conta não consegue mais mexer nos links). */
export async function tirarTudoDoAr(userId: string, d: Data) {
  for (const link of links(d)) await tira(userId, link)
  await unpublishPage(userId)
  if (CLOUD) await publishAgenda(userId, '', '')
}

const resumo = (t: string) => {
  let a = 5381
  let b = 52711
  for (let i = 0; i < t.length; i++) {
    const c = t.charCodeAt(i)
    a = (a * 33) ^ c
    b = (b * 33) ^ c
  }
  return `${t.length}.${(a >>> 0).toString(36)}.${(b >>> 0).toString(36)}`
}
const le = (k: string) => {
  try {
    return localStorage.getItem(k) ?? ''
  } catch {
    return ''
  }
}
const grava = (k: string, v: string) => {
  try {
    if (v) localStorage.setItem(k, v)
    else localStorage.removeItem(k)
  } catch {
    /* sem espaço */
  }
}

export function LinksNoAr() {
  const { data, userId, isSample, sync } = useStore()
  const { has } = useAccess()
  // nuvem carregando = dados deste aparelho podem ser antigos; exemplo e "ver como cliente" não são a conta
  const on = !isSample && sync !== 'loading' && !viewingAsClient()
  const emDia = on && sync !== 'offline' // sem conexão a cópia pode ser antiga: não publica nada com ela

  // 1) o que saiu da conta sai do ar
  const antes = useRef<Set<string> | null>(null)
  const filaKey = `links-a-tirar:${userId}`
  const tirando = useRef(false)
  const esvazia = useRef(async () => {})
  esvazia.current = async () => {
    if (tirando.current || !navigator.onLine) return
    tirando.current = true
    for (const link of le(filaKey).split('\n').filter(Boolean)) {
      try {
        if (!(antes.current?.has(link) ?? false)) await tira(userId, link)
        grava(filaKey, le(filaKey).split('\n').filter((x) => x && x !== link).join('\n'))
      } catch {
        /* tenta de novo depois */
      }
    }
    tirando.current = false
  }
  useEffect(() => {
    if (!on) return
    const agora = new Set(links(data))
    const sumiu = antes.current ? [...antes.current].filter((x) => !agora.has(x)) : []
    antes.current = agora
    if (sumiu.length) grava(filaKey, [...new Set([...le(filaKey).split('\n').filter(Boolean), ...sumiu])].join('\n'))
    if (le(filaKey)) void esvazia.current()
  }, [on, data.clients, data.quotes, data.contracts, data.briefings, data.projects, filaKey])
  useEffect(() => {
    const f = () => void esvazia.current()
    window.addEventListener('online', f)
    return () => window.removeEventListener('online', f)
  }, [])

  // 2) proposta publicada sempre igual ao orçamento
  const lista = useMemo(
    () =>
      emDia
        ? data.quotes
            .filter((q) => q.shareToken && q.clientId)
            .map((q) => {
              const p = proposalPayload(data.settings, data.clients.find((c) => c.id === q.clientId), q, has)
              return { k: `proposta-no-ar:${q.shareToken}`, sig: resumo(JSON.stringify({ ...p, updatedAt: '' })), p }
            })
        : [],
    [emDia, data.quotes, data.clients, data.settings, has],
  )
  useEffect(() => {
    const mudou = lista.filter((x) => le(x.k) !== x.sig)
    if (!mudou.length) return
    let vivo = true
    const t = setTimeout(async () => {
      for (const x of mudou) {
        if (!vivo) return
        try {
          await publishProposal(userId, x.p)
          grava(x.k, x.sig)
        } catch {
          return // sem conexão: a próxima mudança ou abertura tenta de novo
        }
      }
    }, 1200)
    return () => {
      vivo = false
      clearTimeout(t)
    }
  }, [lista, userId])
  return null
}
