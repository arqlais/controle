/* Envio em andamento (imagens subindo): enquanto houver, a planê não oferece "atualizar"
   e avisa antes de fechar a aba, para nada se perder no meio. */
let n = 0;
const ev = () => window.dispatchEvent(new Event("plane-ocupado"));
const segura = (e: BeforeUnloadEvent) => {
  e.preventDefault();
  e.returnValue = "";
};
export const ocupado = () => n > 0;
export function comecaEnvio() {
  if (n++ === 0) window.addEventListener("beforeunload", segura);
  ev();
}
export function terminaEnvio() {
  n = Math.max(0, n - 1);
  if (n === 0) window.removeEventListener("beforeunload", segura);
  ev();
}
