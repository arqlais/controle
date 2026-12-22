// Visitas ao painel do cliente: "online agora" (presença ao vivo, sem tabela) e um resumo por visita
// (data, tempo e imagens vistas). Não guarda localização nem aparelho. As prévias da dona não contam.
import { useEffect, useRef, useState } from 'react'
import { CLOUD, supabase } from './cloud'
import { avisar } from './avisarEnvio'
import { uid } from './utils'

export interface Visita {
  id: string
  at: string // quando começou
  dur: number // segundos com a página aberta na tela
  imgs: number // imagens vistas
  tabs?: string[] // telas que abriu
}

export const ABA_NOME: Record<string, string> = { inicio: 'início', imagens: 'imagens', pagamentos: 'pagamentos', arquivos: 'arquivos', falar: 'conversa' }

const canal = (panel: string) => `painel-${panel.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 60)}`
const PEND = 'plane-visita-pendente'

type Pend = { user: string; panel: string; cliente: string; studio: string; v: Visita; n: number }

function mandar(p: Pend) {
  const ref = `visita|${p.panel.slice(0, 40)}|${p.v.id}|${p.n}`
  return avisar({ user: p.user, kind: 'abriu', ref, cliente: p.cliente, titulo: 'visita', texto: JSON.stringify(p.v), painel: p.panel, studio: p.studio })
}

/** Lado da cliente: avisa que está online (e em que tela) e manda o resumo ao sair. */
export function useVisitaCliente(o: { on: boolean; user: string; panel: string; cliente: string; studio: string; tab: string }) {
  const tabRef = useRef(o.tab)
  const vis = useRef<{ v: Visita; desde: number | null; vistas: Set<string>; n: number; tabs: Set<string> } | null>(null)
  const ch = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null)
  tabRef.current = o.tab

  useEffect(() => {
    if (!o.on || !o.user || !o.panel) return
    // resumo que não saiu da última vez (a página fechou antes de enviar)
    try {
      const old = JSON.parse(localStorage.getItem(PEND) || 'null') as Pend | null
      if (old) void mandar(old).then((ok) => ok && localStorage.removeItem(PEND))
    } catch {
      /* segue */
    }
    const nova = () => ({ v: { id: uid().slice(0, 12), at: new Date().toISOString(), dur: 0, imgs: 0 }, desde: Date.now(), vistas: new Set<string>(), n: 0, tabs: new Set<string>([tabRef.current]) })
    vis.current = nova()
    // imagens vistas: cada cena que aparece na tela
    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (es) =>
              es.forEach((e) => {
                const id = (e.target as HTMLElement).dataset.cena
                if (e.isIntersecting && id) vis.current?.vistas.add(id)
              }),
            { threshold: 0.5 },
          )
        : null
    const olhar = () => document.querySelectorAll('[data-cena]').forEach((el) => io?.observe(el))
    olhar()
    const mo = new MutationObserver(olhar)
    mo.observe(document.body, { childList: true, subtree: true })

    const fechar = () => {
      const s = vis.current
      if (!s || s.desde === null) return
      s.v.dur += Math.round((Date.now() - s.desde) / 1000)
      s.desde = null
      s.v.imgs = s.vistas.size
      s.v.tabs = [...s.tabs]
      if (s.v.dur < 5) return
      s.n += 1
      const p: Pend = { user: o.user, panel: o.panel, cliente: o.cliente, studio: o.studio, v: { ...s.v }, n: s.n }
      try {
        localStorage.setItem(PEND, JSON.stringify(p))
      } catch {
        /* segue */
      }
      void mandar(p).then((ok) => {
        try {
          if (ok) localStorage.removeItem(PEND)
        } catch {
          /* segue */
        }
      })
    }
    const voltar = () => {
      const s = vis.current
      if (!s) return
      // longe por mais de 30 minutos: é outra visita
      const ultima = new Date(s.v.at).getTime() + s.v.dur * 1000
      if (Date.now() - ultima > 30 * 60 * 1000) vis.current = nova()
      else s.desde = Date.now()
    }
    const onVis = () => (document.visibilityState === 'hidden' ? fechar() : voltar())
    document.addEventListener('visibilitychange', onVis)
    window.addEventListener('pagehide', fechar)

    // online agora: presença ao vivo (só existe enquanto a página está aberta)
    if (CLOUD && supabase) {
      const c = supabase.channel(canal(o.panel), { config: { presence: { key: uid().slice(0, 8) } } })
      c.subscribe((st) => {
        if (st === 'SUBSCRIBED') void c.track({ tab: tabRef.current, at: new Date().toISOString() })
      })
      ch.current = c
    }
    return () => {
      fechar()
      document.removeEventListener('visibilitychange', onVis)
      window.removeEventListener('pagehide', fechar)
      io?.disconnect()
      mo.disconnect()
      if (ch.current && supabase) void supabase.removeChannel(ch.current)
      ch.current = null
    }
  }, [o.on, o.user, o.panel, o.cliente, o.studio])

  // trocou de tela: atualiza a presença e o resumo
  useEffect(() => {
    vis.current?.tabs.add(o.tab)
    if (ch.current) void ch.current.track({ tab: o.tab, at: new Date().toISOString() })
  }, [o.tab])
}

/** Lado da dona: quem está com o painel aberto agora, e em que tela. */
export function useOnline(panels: string[]) {
  const [on, setOn] = useState<Record<string, string>>({})
  const key = [...new Set(panels.filter(Boolean))].sort().join(',')
  useEffect(() => {
    if (!CLOUD || !supabase || !key) return
    const chans = key.split(',').map((p) => {
      const c = supabase!.channel(canal(p))
      const sync = () => {
        const st = c.presenceState() as Record<string, { tab?: string; at?: string }[]>
        const all = Object.values(st).flat()
        const last = all.sort((a, b) => String(b.at).localeCompare(String(a.at)))[0]
        setOn((m) => {
          const n = { ...m }
          if (last) n[p] = last.tab || 'inicio'
          else delete n[p]
          return n
        })
      }
      c.on('presence', { event: 'sync' }, sync).subscribe()
      return c
    })
    return () => {
      chans.forEach((c) => void supabase!.removeChannel(c))
      setOn({})
    }
  }, [key])
  return on
}

/** "online agora · vendo imagens", "visto há 10 min" ou "ainda não abriu". */
export function vistoTexto(online: string | undefined, last?: string): { text: string; on: boolean } {
  if (online) return { text: `online agora · ${ABA_NOME[online] ?? online}`, on: true }
  if (!last) return { text: 'ainda não abriu', on: false }
  const min = Math.max(0, Math.round((Date.now() - new Date(last).getTime()) / 60000))
  if (min < 1) return { text: 'visto agora há pouco', on: false }
  if (min < 60) return { text: `visto há ${min} min`, on: false }
  const h = Math.round(min / 60)
  if (h < 24) return { text: `visto há ${h} h`, on: false }
  const d = Math.round(h / 24)
  return { text: d === 1 ? 'visto ontem' : `visto há ${d} dias`, on: false }
}

export const durTexto = (s: number) => (s < 60 ? `${s} s` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`)
