/* Links públicos com prévia própria no WhatsApp: useplane.com.br/<tipo>/#<código>.
   Cada pasta (public/<tipo>/) tem a sua arte e o seu título e abre a página certa do sistema.
   Fora do site oficial (prévia, testes, RDL), o link continua no formato de sempre. */

const official = () => {
  try {
    return /(^|\.)useplane\.com\.br$/.test(location.hostname) && location.pathname === '/'
  } catch {
    return false
  }
}

/** route: 'a', 'c', 'cliente', 'proposta', 'assinar', 'b', 'briefing'; rest: o que vem depois (código/…). */
export const prettyLink = (route: string, rest: string) =>
  official() ? `${location.origin}/${route}/#${rest}` : `${location.origin}${location.pathname}#/${route}/${rest}`
