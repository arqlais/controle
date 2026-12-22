import { StrictMode, Suspense, lazy, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { DialogHost } from './components/dialog'
import { ErrorBoundary } from './components/ErrorBoundary'
import { FileReadyHost } from './components/saveFile'
import { ShortOpen } from './components/ShortOpen'
import { useRoute } from './router'
import '@fontsource/poppins/latin-400.css'
import '@fontsource/poppins/latin-500.css'
import '@fontsource/poppins/latin-600.css'
import '@fontsource/poppins/latin-700.css'
import '@fontsource/cormorant-garamond/latin-500.css'
import './styles.css'
import './platform.css'

// fontes extras (assinatura, marcas de cada estúdio): depois da primeira tela, como no sistema
void import('./brandFonts').catch(() => undefined)

/* Entrada leve das páginas que o cliente abre pelo link (painel e avaliação): não carrega o sistema
   nem espera a configuração dos planos. As outras páginas continuam na entrada completa (src/boot.tsx). */

const ClientPanelPublic = lazy(() => import('./components/ClientPanelPublic').then((m) => ({ default: m.ClientPanelPublic })))
const RatingPublic = lazy(() => import('./components/RatingPublic').then((m) => ({ default: m.RatingPublic })))

export const LEVES = ['cliente', 'c', 'avalie', 'a']

// versão nova publicada com a página aberta: recarrega uma vez para pegar a nova
window.addEventListener('vite:preloadError', () => {
  try {
    if (Date.now() - Number(sessionStorage.getItem('recarregou-versao') || 0) < 60_000) return
    sessionStorage.setItem('recarregou-versao', String(Date.now()))
  } catch {
    /* segue */
  }
  // sem preventDefault: senão a tela recebe um arquivo vazio e mostra "não abriu direito" antes de recarregar
  location.reload()
})

function Publico() {
  const { page, id } = useRoute()
  const fora = !LEVES.includes(page) || !id
  // foi para outra tela: recarrega pela entrada completa
  useEffect(() => {
    if (fora) location.reload()
  }, [fora])
  const wait = <div className="loading-screen" />
  if (fora || !id) return wait
  if (page === 'c') return <ShortOpen code={id} />
  return <Suspense fallback={wait}>{page === 'cliente' ? <ClientPanelPublic id={id} /> : <RatingPublic key={id} code={id} />}</Suspense>
}

export function render() {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary full>
        <Publico />
      </ErrorBoundary>
      <DialogHost />
      <FileReadyHost />
    </StrictMode>,
  )
}
