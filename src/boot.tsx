import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import { AuthGate } from './components/Auth'
import { DialogHost } from './components/dialog'
import { FileReadyHost } from './components/saveFile'
// o sistema em si só baixa depois do login: a página de vendas e os links públicos (proposta, página, painel) abrem leves
const App = lazy(() => import('./App'))
import { ErrorBoundary } from './components/ErrorBoundary'
import { captureRef, platform } from './platform'
import { setTabBrand } from './theme'
import { rdlMode, rdlTab, setRdlFavicon } from './rdl'
captureRef()
// páginas da RDL (sistema e reserva da vistoria): ícone e nome da RDL na aba desde o primeiro instante
if (rdlTab()) setRdlFavicon(rdlMode() ? 'RDL Engenharia' : 'Vistoria de entrega de chaves · RDL Engenharia')
// nome e ícone da aba escolhidos pela dona
void platform.tabBrand().then(setTabBrand).catch(() => undefined)
// fontes embutidas (mesma origem): garantem a tipografia certa no app e no PDF
import '@fontsource/poppins/latin-300.css'
import '@fontsource/poppins/latin-400.css'
import '@fontsource/poppins/latin-500.css'
import '@fontsource/poppins/latin-600.css'
import '@fontsource/poppins/latin-700.css'
import '@fontsource/cormorant-garamond/latin-400.css'
import '@fontsource/cormorant-garamond/latin-500.css'
import '@fontsource/cormorant-garamond/latin-400-italic.css'
import '@fontsource/cormorant-garamond/latin-500-italic.css'
import './styles.css'
import './platform.css'

// as outras fontes entram por trás, sem segurar a primeira tela
void import('./brandFonts').catch(() => undefined)

// versão nova publicada com o sistema aberto: um arquivo antigo some; recarrega uma vez para pegar a nova
window.addEventListener('vite:preloadError', () => {
  try {
    const last = Number(sessionStorage.getItem('recarregou-versao') || 0)
    if (Date.now() - last < 60_000) return
    sessionStorage.setItem('recarregou-versao', String(Date.now()))
  } catch {
    /* segue */
  }
  // sem preventDefault: senão a tela recebe um arquivo vazio e mostra "não abriu direito" antes de recarregar
  location.reload()
})

export const renderApp = () =>
  createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary full>
      <AuthGate>
        <Suspense fallback={<div className="loading-screen" />}>
          <App />
        </Suspense>
      </AuthGate>
    </ErrorBoundary>
    <DialogHost />
    <FileReadyHost />
  </StrictMode>,
)
