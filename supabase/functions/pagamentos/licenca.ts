// Licença de quem comprou dentro dos arquivos do Office (planilha, Word e PowerPoint).
// O PDF é feito com o pdf-lib em ape.ts. Aqui só se mexe no XML dentro do zip, sem bibliotecas novas.
import { unzipSync, zipSync, strToU8, strFromU8 } from 'npm:fflate@0.8.2'

export type Licenca = {
  nome: string
  cpf: string // já mascarado (***.123.456-**) ou vazio
  pedido: string // nº que aparece nos e-mails
  data: string // dd/mm/aaaa
  loja: string // planê.arquivos, planê.arq, planê.apê
}

export const linhaLicenca = (l: Licenca) =>
  `licenciado para ${l.nome}${l.cpf ? ` · CPF ${l.cpf}` : ''} · pedido ${l.pedido} · uso pessoal e intransferível`

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Hash de senha do Excel (o mesmo para a aba e para a estrutura). A senha é aleatória e não fica guardada. */
function hashExcel(pw: string) {
  let h = 0
  for (let i = pw.length - 1; i >= 0; i--) {
    h = ((h >> 14) & 1) | ((h << 1) & 0x7fff)
    h ^= pw.charCodeAt(i)
  }
  h = ((h >> 14) & 1) | ((h << 1) & 0x7fff)
  h ^= pw.length
  h ^= 0xce4b
  return h.toString(16).toUpperCase().padStart(4, '0')
}
const senha = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => (b % 36).toString(36)).join('')

/** Põe o texto antes da primeira tag da lista que existir (ordem que o Office exige), ou antes do fechamento. */
function antesDe(doc: string, tags: string[], fim: string, texto: string) {
  let pos = -1
  for (const t of tags) {
    const m = doc.search(new RegExp(`<${t}[\\s/>]`))
    if (m >= 0 && (pos < 0 || m < pos)) pos = m
  }
  if (pos < 0) pos = doc.lastIndexOf(fim)
  if (pos < 0) return doc
  return doc.slice(0, pos) + texto + doc.slice(pos)
}

/** Propriedades do arquivo (Arquivo → Informações): assunto e descrição com a licença. */
function propriedades(files: Record<string, Uint8Array>, l: Licenca) {
  const p = 'docProps/core.xml'
  if (!files[p]) return
  let d = strFromU8(files[p])
  const linha = xml(linhaLicenca(l))
  for (const [tag, val] of [['dc:subject', linha], ['dc:description', `${linha} · ${xml(l.loja)} · useplane.com.br · protegido pela Lei 9.610/98`]] as const) {
    const re = new RegExp(`<${tag}(\\s[^>]*)?(/>|>[\\s\\S]*?</${tag}>)`)
    // o prefixo "dc" nem sempre está declarado no arquivo: declara junto
    const el = `<${tag} xmlns:dc="http://purl.org/dc/elements/1.1/">${val}</${tag}>`
    if (re.test(d)) d = d.replace(re, el)
    else d = d.replace(/(<\/[\w]+:coreProperties>)\s*$/, `${el}$1`)
  }
  files[p] = strToU8(d)
}

// ---------- planilha ----------
const DEPOIS_DO_RODAPE = ['rowBreaks', 'colBreaks', 'customProperties', 'cellWatches', 'ignoredErrors', 'smartTags', 'drawing', 'legacyDrawing', 'legacyDrawingHF', 'drawingHF', 'picture', 'oleObjects', 'controls', 'webPublishItems', 'tableParts', 'extLst']
const DEPOIS_DA_PROTECAO = ['autoFilter', 'sortState', 'dataConsolidate', 'customSheetViews', 'mergeCells', 'phoneticPr', 'conditionalFormatting', 'dataValidations', 'hyperlinks', 'printOptions', 'pageMargins', 'pageSetup', 'headerFooter', ...DEPOIS_DO_RODAPE]

function planilha(files: Record<string, Uint8Array>, l: Licenca) {
  const wbPath = 'xl/workbook.xml'
  const relPath = 'xl/_rels/workbook.xml.rels'
  if (!files[wbPath] || !files[relPath] || !files['[Content_Types].xml']) throw new Error('planilha fora do padrão')
  // 1) rodapé em todas as abas (sai na impressão e no PDF que a pessoa gerar)
  // no rodapé do Excel "&" é código: "&L" alinha à esquerda, "&7" é o tamanho; o "&" do texto vira "&&"
  const rodape = `<headerFooter><oddFooter>${xml(`&L&7${linhaLicenca(l).replace(/&/g, '&&')}`)}</oddFooter></headerFooter>`
  for (const p of Object.keys(files)) {
    if (!/^xl\/worksheets\/[^/]+\.xml$/.test(p)) continue
    let d = strFromU8(files[p])
    d = d.replace(/<headerFooter[\s\S]*?(<\/headerFooter>|\/>)/, '')
    files[p] = strToU8(antesDe(d, DEPOIS_DO_RODAPE, '</worksheet>', rodape))
  }
  // 2) aba "Licença" no fim, travada
  const ws = senha()
  const linhas = [
    'Licença de uso pessoal e intransferível',
    '',
    `Licenciado para: ${l.nome}`,
    l.cpf ? `CPF: ${l.cpf}` : '',
    `Pedido: nº ${l.pedido} · ${l.data}`,
    `Loja: ${l.loja} · useplane.com.br`,
    '',
    'Este arquivo é protegido pela Lei de Direitos Autorais (Lei 9.610/98).',
    'Não pode ser copiado, compartilhado, enviado em grupos, revendido nem usado depois de um cancelamento ou reembolso.',
    'Cada cópia leva a identificação de quem comprou.',
  ]
  const rows = linhas
    .map((t, i) => (t ? `<row r="${i + 1}"><c r="A${i + 1}" t="inlineStr"><is><t xml:space="preserve">${xml(t)}</t></is></c></row>` : ''))
    .join('')
  files['xl/worksheets/licenca.xml'] = strToU8(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetViews><sheetView workbookViewId="0" showGridLines="0"/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="1" width="110" customWidth="1"/></cols><sheetData>${rows}</sheetData><sheetProtection password="${hashExcel(ws)}" sheet="1" objects="1" scenarios="1" selectLockedCells="1" selectUnlockedCells="1"/><pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>${rodape}</worksheet>`,
  )
  let wb = strFromU8(files[wbPath])
  const ids = [...wb.matchAll(/<sheet\s[^>]*sheetId="(\d+)"/g)].map((m) => Number(m[1]))
  const nomeAba = ids.length && /name="Licença"/.test(wb) ? 'Licença do arquivo' : 'Licença'
  wb = wb.replace('</sheets>', `<sheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" name="${nomeAba}" sheetId="${Math.max(0, ...ids) + 1}" r:id="rIdLicenca"/></sheets>`)
  // 3) estrutura travada: a aba da licença não pode ser apagada nem renomeada
  // (o openpyxl grava um <workbookProtection/> vazio: troca por um que trava de verdade)
  const trava = `<workbookProtection workbookPassword="${hashExcel(senha())}" lockStructure="1"/>`
  const atual = wb.match(/<workbookProtection(\s[^>]*)?\/>|<workbookProtection(\s[^>]*)?>[\s\S]*?<\/workbookProtection>/)
  if (!atual) wb = antesDe(wb, ['bookViews', 'sheets'], '</workbook>', trava)
  else if (!/lockStructure="(1|true)"/.test(atual[0])) wb = wb.replace(atual[0], trava)
  files[wbPath] = strToU8(wb)
  files[relPath] = strToU8(
    strFromU8(files[relPath]).replace(
      '</Relationships>',
      '<Relationship Id="rIdLicenca" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="/xl/worksheets/licenca.xml"/></Relationships>',
    ),
  )
  files['[Content_Types].xml'] = strToU8(
    strFromU8(files['[Content_Types].xml']).replace(
      '</Types>',
      '<Override PartName="/xl/worksheets/licenca.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    ),
  )
}

// ---------- Word ----------
function word(files: Record<string, Uint8Array>, l: Licenca) {
  const p = 'word/document.xml'
  if (!files[p]) throw new Error('Word fora do padrão')
  const par = `<w:p><w:pPr><w:jc w:val="center"/><w:spacing w:before="0" w:after="0"/></w:pPr><w:r><w:rPr><w:color w:val="9E9994"/><w:sz w:val="14"/></w:rPr><w:t xml:space="preserve">${xml(linhaLicenca(l))}</w:t></w:r></w:p>`
  let d = strFromU8(files[p])
  // antes das configurações da página (o sectPr do fim do corpo), senão antes do fechamento do corpo
  const fimSect = d.search(/<w:sectPr[\s>](?:(?!<w:sectPr[\s>])[\s\S])*?<\/w:sectPr>\s*<\/w:body>/)
  const pos = fimSect >= 0 ? fimSect : d.lastIndexOf('</w:body>')
  if (pos < 0) throw new Error('Word fora do padrão')
  files[p] = strToU8(d.slice(0, pos) + par + d.slice(pos))
  // e no rodapé de todas as páginas, quando o documento tem rodapé
  for (const f of Object.keys(files)) {
    if (!/^word\/footer\d*\.xml$/.test(f)) continue
    d = strFromU8(files[f])
    files[f] = strToU8(d.replace(/<\/w:ftr>\s*$/, `${par}</w:ftr>`))
  }
}

// ---------- PowerPoint ----------
function apresentacao(files: Record<string, Uint8Array>, l: Licenca) {
  const pres = files['ppt/presentation.xml'] ? strFromU8(files['ppt/presentation.xml']) : ''
  const m = pres.match(/<p:sldSz[^>]*cx="(\d+)"[^>]*cy="(\d+)"/)
  const cx = m ? Number(m[1]) : 12192000
  const cy = m ? Number(m[2]) : 6858000
  const linha = xml(linhaLicenca(l))
  // faixa fina na lateral direita, girada, como no PDF; sem seleção para não sair com um clique
  const comp = Math.round(cy * 0.6)
  const alt = Math.max(90000, Math.round(Math.min(cx, cy) * 0.018))
  const sz = Math.max(500, Math.min(900, Math.round((comp / 12700 / Math.max(40, linha.length)) * 100 * 1.6)))
  const cxC = cx - alt / 2 - Math.round(cx * 0.004)
  const cyC = Math.round(cy * 0.5)
  let n = 0
  for (const p of Object.keys(files)) {
    if (!/^ppt\/slides\/slide\d+\.xml$/.test(p)) continue
    let d = strFromU8(files[p])
    const id = Math.max(1, ...[...d.matchAll(/<p:cNvPr\s[^>]*id="(\d+)"/g)].map((x) => Number(x[1]))) + 1
    const sp = `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Licença"/><p:cNvSpPr txBox="1"><a:spLocks noGrp="1" noSelect="1" noRot="1" noMove="1" noResize="1" noTextEdit="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr userDrawn="1"/></p:nvSpPr><p:spPr><a:xfrm rot="-5400000"><a:off x="${Math.round(cxC - comp / 2)}" y="${Math.round(cyC - alt / 2)}"/><a:ext cx="${comp}" cy="${alt}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="none" lIns="0" tIns="0" rIns="0" bIns="0" anchor="ctr"><a:noAutofit/></a:bodyPr><a:lstStyle/><a:p><a:pPr algn="ctr"/><a:r><a:rPr lang="pt-BR" sz="${sz}" dirty="0"><a:solidFill><a:srgbClr val="9E9994"><a:alpha val="60000"/></a:srgbClr></a:solidFill></a:rPr><a:t>${linha}</a:t></a:r></a:p></p:txBody></p:sp>`
    const fim = d.lastIndexOf('</p:spTree>')
    if (fim < 0) continue
    d = d.slice(0, fim) + sp + d.slice(fim)
    files[p] = strToU8(d)
    n++
  }
  if (!n) throw new Error('PowerPoint fora do padrão')
}

/** Devolve o arquivo com a licença de quem comprou. Erro = arquivo fora do padrão (quem chama decide o que fazer). */
export function licenciarOffice(src: Uint8Array, tipo: string, l: Licenca): Uint8Array {
  const files = unzipSync(src)
  if (tipo === 'planilha') planilha(files, l)
  else if (tipo === 'word') word(files, l)
  else if (tipo === 'apresentacao') apresentacao(files, l)
  else throw new Error('tipo sem licença')
  propriedades(files, l)
  // o [Content_Types].xml vai primeiro, como o Office espera
  const ordem: Record<string, Uint8Array> = {}
  if (files['[Content_Types].xml']) ordem['[Content_Types].xml'] = files['[Content_Types].xml']
  for (const [k, v] of Object.entries(files)) if (k !== '[Content_Types].xml') ordem[k] = v
  return zipSync(ordem, { level: 6 })
}
