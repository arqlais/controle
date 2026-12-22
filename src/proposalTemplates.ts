import type { Feature } from './plans'
import { rdlMode } from './rdl'
import { effectiveSettings, paletteToProposal, proposalSerif } from './brand'
import type { ProposalStyle, Settings } from './types'

/* Modelos de proposta em PDF. O "Proposta #001" é exclusivo da Laís (dona);
   os clientes escolhem entre os outros e personalizam cores e textos só na conta deles.
   O visual de cada modelo fica em src/platform.css (classes .tpl-…). */

export interface ProposalTemplate {
  id: string
  name: string
  description: string
  needs?: Feature // plano/permissão necessária (sem nada = todos os planos)
  colors: Pick<ProposalStyle, 'ink' | 'rose' | 'arch' | 'paper' | 'bar' | 'serif'>
}

export const TEMPLATES: ProposalTemplate[] = [
  {
    id: 'lais',
    name: 'Proposta #001',
    description: 'o modelo da Laís · exclusivo',
    needs: 'modeloExclusivo',
    colors: { ink: '#2a4352', rose: '#af8c86', arch: '#e7d5cf', paper: '#f7f5f1', bar: '#4a5d6b', serif: 'The Seasons' },
  },
  {
    id: 'coluna',
    name: 'coluna',
    description: 'coluna lateral de cor com seus dados',
    colors: { ink: '#26303a', rose: '#8c6f5a', arch: '#efe8df', paper: '#ffffff', bar: '#26303a', serif: 'Playfair Display' },
  },
  {
    id: 'faixa',
    name: 'faixa',
    description: 'cabeçalho em faixa larga, moderno',
    colors: { ink: '#1f2a24', rose: '#5f7563', arch: '#e3ebe2', paper: '#fbfcfa', bar: '#3f5446', serif: 'DM Serif Display' },
  },
  {
    id: 'planilha',
    name: 'planilha',
    description: 'limpo, em linhas retas, direto ao ponto',
    colors: { ink: '#111111', rose: '#6f6f6f', arch: '#f1f1f1', paper: '#ffffff', bar: '#111111', serif: 'Libre Baskerville' },
  },
  {
    id: 'editorial',
    name: 'editorial',
    description: 'número grande e título de revista',
    colors: { ink: '#3a2e28', rose: '#a4553a', arch: '#f3e6da', paper: '#fbf7f2', bar: '#a4553a', serif: 'Bodoni Moda' },
  },
]

export type Has = (f: Feature) => boolean

export const templateAllowed = (t: ProposalTemplate, has: Has) => !t.needs || has(t.needs)

/** Modelo que vale para esta conta: o escolhido (se o plano permite) ou o padrão do plano. */
export function resolveTemplate(p: ProposalStyle, has: Has): ProposalTemplate {
  if (rdlMode()) return TEMPLATES.find((t) => t.id === 'faixa')! // RDL: um modelo só
  const chosen = TEMPLATES.find((t) => t.id === p.template)
  if (chosen && templateAllowed(chosen, has)) return chosen
  return TEMPLATES.find((t) => t.id === (has('modeloExclusivo') ? 'lais' : 'coluna'))!
}

/** Cores e fontes que a folha usa: as da conta; quem nunca escolheu modelo usa as do modelo padrão do plano.
 *  A fonte exclusiva da dona (The Seasons) nunca aparece no PDF dos clientes. */
export function sheetColors(p: ProposalStyle, has: Has, s?: Settings) {
  const t = resolveTemplate(p, has)
  // seguindo a identidade: as cores e fontes escolhidas para o sistema valem também nos modelos
  if (s && followsBrand(p, has, s)) {
    const b = effectiveSettings(s, has)
    return { ...p, ...paletteToProposal(b), serif: proposalSerif(b.displayFont, has), sans: b.bodyFont || 'Poppins' }
  }
  const base = !p.template && t.id !== 'lais' ? { ...p, ...t.colors } : p
  return { ...base, serif: proposalSerif(base.serif, has), sans: base.sans || 'Poppins' }
}

/** Os modelos seguem as cores do sistema? (padrão sim; o modelo exclusivo da dona tem as cores dele) */
export function followsBrand(p: ProposalStyle, has: Has, s?: Settings) {
  if (rdlMode()) return true // RDL: documentos sempre na identidade da RDL
  if (!has('identidade') || resolveTemplate(p, has).id === 'lais') return false
  if (p.followBrand !== undefined) return p.followBrand
  // nunca escolheu: segue. Quem já tinha personalizado as cores da proposta continua com as dela
  if (!p.template || !s) return true
  const b = paletteToProposal(effectiveSettings(s, has))
  return (['ink', 'rose', 'arch', 'paper', 'bar'] as const).every((k) => (p[k] ?? '').toLowerCase() === b[k].toLowerCase())
}
/** Mostrar o logo nos modelos (padrão sim, quando há logo). */
export const showsLogo = (s: Settings) => !!s.logo && s.proposal.showLogo !== false

/** Aparência já resolvida para as páginas públicas (proposta e painel): lá não existe o plano da conta,
 *  então as cores e fontes vão prontas, em vez de cair no padrão. */
export function publicLook(s: Settings, has: Has): Pick<Settings, 'proposal' | 'displayFont' | 'bodyFont' | 'customFont' | 'customBodyFont'> {
  const b = effectiveSettings(s, has)
  return {
    proposal: { ...sheetColors(s.proposal, has, s), template: resolveTemplate(s.proposal, has).id, followBrand: false },
    displayFont: b.displayFont,
    bodyFont: b.bodyFont,
    customFont: b.customFont,
    customBodyFont: b.customBodyFont,
  }
}
