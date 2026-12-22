import { useMemo, useState } from 'react'
import { useStore } from '../store'
import { go } from '../router'
import { Icon } from '../components/Icon'
import { Empty, Section, Stat } from '../components/ui'
import { toast } from '../components/dialog'
import type { Project } from '../types'

/* Horas que a planê.mob contou no SketchUp: o plugin abre esta página com as horas do projeto
   (por dia e por etapa) e aqui a pessoa escolhe em qual projeto lançar. Cada dia vira um
   lançamento de horas; mandar de novo troca os lançamentos daquele projeto do SketchUp, sem duplicar. */

export const HORAS_SKETCHUP_KEY = 'horasSketchup'

interface Pacote {
  v: number
  p: string // nome do projeto (pasta)
  k: string // pasta do projeto no computador (só para identificar)
  e: { modelagem?: number; marcenaria?: number; detalhamento?: number }
  d: [string, number, number, number][] // aaaammdd, segundos de modelagem, marcenaria, detalhamento
}

const ETAPAS: [keyof Pacote['e'], string][] = [
  ['modelagem', 'modelagem'],
  ['marcenaria', 'marcenaria'],
  ['detalhamento', 'detalhamento'],
]

export function lerPacote(bruto: string | null): Pacote | null {
  if (!bruto) return null
  try {
    const b64 = bruto.replace(/-/g, '+').replace(/_/g, '/')
    const txt = decodeURIComponent(escape(atob(b64 + '==='.slice((b64.length + 3) % 4))))
    const o = JSON.parse(txt)
    if (o?.v !== 1 || typeof o.p !== 'string' || !Array.isArray(o.d)) return null
    return o as Pacote
  } catch {
    return null
  }
}

/** Identificador curto e estável da pasta do projeto (os lançamentos vindos dela começam com ele). */
export function marca(k: string) {
  let h = 5381
  for (const c of k) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0
  return `su-${h.toString(36)}-`
}

const fmt = (s: number) => {
  const m = Math.round(s / 60)
  // espaço que não quebra: "4 h 42" fica junto na linha
  if (m < 60) return `${m}\u00a0min`
  const h = Math.floor(m / 60)
  const r = m % 60
  return `${h}\u00a0h${r ? `\u00a0${String(r).padStart(2, '0')}` : ''}`
}
const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
// palavras comuns a quase todo projeto não servem para reconhecer o projeto
const COMUNS = new Set('casa apto apartamento ap cozinha sala suite quarto banho banheiro living estar jantar area gourmet projeto projetos render renders marcenaria interiores reforma obra novo nova de da do das dos e com em para the'.split(' '))
const palavras = (t: string) => semAcento(t).split(/[^a-z0-9]+/).filter((w) => w.length > 1 && !COMUNS.has(w))

/** Lançamentos de horas do pacote para um projeto (substitui os que vieram antes da mesma pasta). */
export function lancar(p: Project, pac: Pacote): Project['timeLogs'] {
  const pre = marca(pac.k || pac.p)
  const outros = p.timeLogs.filter((t) => !t.id.startsWith(pre))
  const novos = pac.d
    .map(([d, m, c, det]) => {
      const total = m + c + det
      const partes = ETAPAS.map(([, nome], i) => [nome, [m, c, det][i]] as const).filter(([, s]) => s >= 60).map(([nome, s]) => `${nome} ${fmt(s)}`)
      return { id: pre + d, date: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`, hours: Math.round((total / 3600) * 100) / 100, note: `SketchUp (planê.mob): ${partes.join(', ')}` }
    })
    .filter((t) => t.hours > 0)
  return [...outros, ...novos].sort((a, b) => a.date.localeCompare(b.date))
}

export default function HorasSketchup() {
  const { data, upsert } = useStore()
  const pac = useMemo(() => {
    let bruto: string | null = null
    try {
      bruto = sessionStorage.getItem(HORAS_SKETCHUP_KEY)
    } catch {
      /* sem sessionStorage */
    }
    if (!bruto) bruto = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('d')
    return lerPacote(bruto)
  }, [])

  const projetos = useMemo(() => data.projects.filter((p) => p.status !== 'briefing'), [data.projects])
  const clienteDe = (p: Project) => data.clients.find((c) => c.id === p.clientId)
  // sugere o projeto com mais palavras em comum com o nome da pasta (título ou cliente)
  const sugerido = useMemo(() => {
    if (!pac) return ''
    const alvo = new Set(palavras(pac.p))
    let melhor = ''
    let nota = 0
    for (const p of projetos) {
      const c = clienteDe(p)
      const ws = new Set([...palavras(p.title), ...palavras(c?.name ?? ''), ...palavras(c?.company ?? '')])
      const n = [...alvo].filter((w) => ws.has(w)).length
      if (n > nota) {
        nota = n
        melhor = p.id
      }
    }
    return melhor
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pac, projetos])
  const [escolha, setEscolha] = useState('')
  const alvoId = escolha || sugerido

  if (!pac)
    return (
      <div className="page">
        <Empty icon="clock" title="Nenhuma hora para lançar" text="Abra pela planê.mob, no SketchUp: Horas do projeto, botão mandar para a planê." />
      </div>
    )

  const total = ETAPAS.reduce((s, [k]) => s + (pac.e[k] ?? 0), 0)
  const alvo = projetos.find((p) => p.id === alvoId)
  const pre = marca(pac.k || pac.p)
  const jaTinha = alvo ? alvo.timeLogs.filter((t) => t.id.startsWith(pre)).reduce((s, t) => s + t.hours, 0) : 0
  const ordenados = [...projetos].sort((a, b) => (a.id === sugerido ? -1 : b.id === sugerido ? 1 : (b.startDate || '').localeCompare(a.startDate || '')))

  const confirmar = () => {
    if (!alvo) return toast('Escolha o projeto.')
    upsert('projects', { ...alvo, timeLogs: lancar(alvo, pac) })
    try {
      sessionStorage.removeItem(HORAS_SKETCHUP_KEY)
    } catch {
      /* ok */
    }
    toast(`${fmt(total)} do SketchUp lançadas em ${alvo.title}.`)
    go('projetos', alvo.id)
  }

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <span className="muted small">vindo da planê.mob</span>
          <h1>
            horas do <em>SketchUp</em>
          </h1>
        </div>
      </div>
      <div className="stack">
        <div className="stats">
          <Stat label="projeto no SketchUp" value={pac.p} icon="folder" />
          <Stat
            label="tempo contado"
            value={fmt(total)}
            icon="clock"
            sub={`${pac.d.length} ${Math.abs(Number(pac.d.length)) === 1 ? 'dia' : 'dias'} · ${ETAPAS.filter(([k]) => (pac.e[k] ?? 0) >= 60).map(([k, nome]) => `${nome} ${fmt(pac.e[k] ?? 0)}`).join(' · ')}`}
          />
        </div>
        <Section title="lançar no projeto">
          {projetos.length === 0 ? (
            <p className="muted">Crie o projeto na planê primeiro e volte a mandar pelo SketchUp.</p>
          ) : (
            <div className="stack">
              <select value={alvoId} onChange={(e) => setEscolha(e.target.value)} aria-label="Projeto">
                {!alvoId && <option value="">escolha o projeto</option>}
                {ordenados.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                    {clienteDe(p) ? ` · ${clienteDe(p)!.name}` : ''}
                    {p.id === sugerido ? ' (sugerido)' : ''}
                  </option>
                ))}
              </select>
              <p className="muted small">
                Cada dia vira um lançamento de horas no projeto. {jaTinha > 0 ? `Este projeto já tinha ${jaTinha.toFixed(1).replace('.', ',')} h vindas desta pasta: elas serão trocadas pelas de agora, sem duplicar.` : 'Mandar de novo depois só atualiza, não duplica.'}
              </p>
              <div>
                <button className="btn primary" onClick={confirmar} disabled={!alvo}>
                  <Icon name="check" size={15} /> lançar {fmt(total)}
                </button>
              </div>
            </div>
          )}
        </Section>
      </div>
    </div>
  )
}
