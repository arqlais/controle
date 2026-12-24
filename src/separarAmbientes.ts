import type { Msg } from './components/AIChat'

/* Separar as imagens por ambiente olhando cada uma: usa o Gemini com a chave da própria usuária
   (configurações → assistente). As imagens vão pequenas; sem chave, fica a separação pelo nome do arquivo. */

const pequena = (src: string) =>
  new Promise<string>((ok, bad) => {
    const i = new Image()
    if (/^https?:/.test(src)) i.crossOrigin = 'anonymous'
    i.onload = () => {
      const k = Math.min(1, 560 / Math.max(i.naturalWidth, i.naturalHeight))
      const c = document.createElement('canvas')
      c.width = Math.max(1, Math.round(i.naturalWidth * k))
      c.height = Math.max(1, Math.round(i.naturalHeight * k))
      const g = c.getContext('2d')!
      g.fillStyle = '#fff'
      g.fillRect(0, 0, c.width, c.height)
      g.drawImage(i, 0, 0, c.width, c.height)
      try {
        ok(c.toDataURL('image/jpeg', 0.7).split(',')[1] ?? '')
      } catch (e) {
        bad(e)
      }
    }
    i.onerror = () => bad(new Error('imagem'))
    i.src = src
  })

/** Lê a resposta da IA: [{"i":1,"ambiente":"Cozinha"}] → ambiente de cada imagem, na ordem ('' = não soube). */
export function lerAmbientes(texto: string, n: number): string[] {
  const out = Array<string>(n).fill('')
  const a = texto.indexOf('['), b = texto.lastIndexOf(']')
  if (a < 0 || b <= a) throw new Error('resposta')
  const list = JSON.parse(texto.slice(a, b + 1)) as { i?: number; ambiente?: string }[]
  for (const x of Array.isArray(list) ? list : []) {
    const k = Number(x?.i) - 1
    const nome = String(x?.ambiente ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)
    if (Number.isInteger(k) && k >= 0 && k < n && nome) out[k] = nome[0].toLocaleUpperCase('pt-BR') + nome.slice(1)
  }
  return out
}

export async function separarAmbientes(key: string, srcs: string[], existentes: string[] = []): Promise<string[]> {
  const { askGemini } = await import('./components/AIChat')
  const out: string[] = []
  // de 16 em 16, passando os ambientes já encontrados para o mesmo cômodo não ganhar dois nomes
  for (let k = 0; k < srcs.length; k += 16) {
    const lote = srcs.slice(k, k + 16)
    const files = await Promise.all(lote.map(async (s, i) => ({ name: `imagem-${i + 1}.jpg`, mime: 'image/jpeg', data: await pequena(s) })))
    const jaTem = [...new Set([...existentes, ...out].filter(Boolean))]
    const text = `São ${lote.length} imagens (prints do SketchUp ou renders) de um projeto de arquitetura, na ordem: a primeira é i=1. Diga de qual ambiente é cada uma.
- Imagens do MESMO cômodo (mesmos móveis, cores e revestimentos vistos de outro ângulo, ou um detalhe dele) recebem exatamente o mesmo nome.
- Cômodos diferentes do mesmo tipo recebem nomes diferentes e curtos: "Quarto do casal", "Quarto infantil", "Banheiro da suíte".
- Ambientes integrados: use o que é o assunto principal da imagem.
- Nomes comuns em português do Brasil: Sala de estar, Sala de jantar, Cozinha, Área gourmet, Varanda, Lavabo, Banheiro, Lavanderia, Closet, Escritório, Hall, Fachada, Piscina, Jardim, Garagem, Planta.
${jaTem.length ? `- Ambientes que já existem (use o mesmo nome se for o mesmo): ${jaTem.join(', ')}.\n` : ''}Responda só com JSON, uma linha por imagem: [{"i":1,"ambiente":"Cozinha"}]`
    const msgs: Msg[] = [{ role: 'user', text, files }]
    out.push(...lerAmbientes(await askGemini(key, 'Você responde só com JSON válido.', msgs), lote.length))
  }
  return out
}
