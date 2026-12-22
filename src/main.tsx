import { HAS_CLOUD } from './supaConfig'

/* Três portas de entrada:
   - links que o cliente abre (painel e avaliação): entrada leve, sem o sistema (src/publico.tsx);
   - páginas públicas da planê (principal e vitrines): entrada leve, sem o sistema (abre bem mais rápido);
   - todo o resto (login, sistema, links de proposta, planê.apê): o sistema completo. */

// useplane.com.br/arquivos/ e /arq/ abrem a própria vitrine (páginas que o Google lê, geradas em vite.config.ts)
const caminho = location.pathname.match(/\/(arquivos|arq)\/?$/)?.[1]
if (caminho && !location.hash.replace(/^#\/?/, '')) history.replaceState(null, '', `${location.pathname}${location.search}#/${caminho}`)

const pagina = location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]
const logada = () => {
  try {
    return Object.keys(localStorage).some((k) => /^sb-.+-auth-token$/.test(k))
  } catch {
    return false
  }
}
const publica = HAS_CLOUD && (pagina === 'plane' || pagina === 'arquivos' || pagina === 'arq' || ((pagina === '' || pagina === 'inicio') && !logada()))

// painel do cliente e avaliação: só o que a página precisa
const doCliente = /^#?\/?(cliente|c|avalie|a)\/./.test(location.hash)

if (doCliente) {
  void import('./publico').then((m) => m.render())
} else if (publica) {
  void import('./frentes/entry').then((m) => m.render())
} else {
  // o sistema começa a baixar já (em paralelo) enquanto os planos editados no painel chegam
  void import('./planConfig').then(({ loadPlanConfig }) => {
    const boot = import('./boot')
    void loadPlanConfig().finally(async () => (await boot).renderApp())
  })
}
