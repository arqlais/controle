import type { DocsState, SavedDoc } from './docTypes'

export type ClientType =
  | 'final' // cliente final: a pessoa dona da casa/obra (quem contrata arquiteto ou designer)
  | 'arquiteto'
  | 'designer'
  | 'escritorio'
  | 'construtora'
  | 'estudante'
  | 'outro'

/** Como a conta trabalha: presta serviço para escritórios, atende cliente final ou os dois. */
export type WorkProfile = 'freelancer' | 'final' | 'ambos'

/** Ficha do cliente final (mais dados para conhecer a família e o imóvel). */
export interface ClientProfile {
  profession?: string
  marital?: string
  birthDate?: string
  household?: string // quem mora / vai usar o espaço
  kids?: string
  pets?: string
  routine?: string
  style?: string
  propertyType?: string
  propertyOwnership?: string
  propertyAddress?: string
  propertyArea?: string
  investment?: string
  deadline?: string
}

export interface ClientNote {
  id: string
  date: string
  text: string
}

export interface Client {
  id: string
  name: string
  company: string
  type: ClientType
  email: string
  phone: string
  instagram: string
  city: string
  cep?: string
  address?: string // rua e bairro
  addressNumber?: string // nº e complemento
  document: string // CPF/CNPJ para recibos
  companyDoc?: string // CNPJ do escritório/empresa
  companyLegal?: string // razão social
  companyKind?: string // MEI, ME, EPP, LTDA…
  billTo?: 'pessoa' | 'empresa' // em nome de quem sai o recibo
  origin: string // indicação, instagram, site...
  notes: string
  favorite: boolean
  history: ClientNote[] // conversas e combinados, com data
  profile?: ClientProfile // só para cliente final
  panel?: ClientPanel // painel do cliente (link com tudo o que o profissional compartilhar)
  noReminders?: boolean // não manda lembrete automático de parcela para esta cliente
  partner?: PartnerTable // valores especiais de parceria (só a dona): valem nos orçamentos deste cliente
  contractData?: ContractData // dados completos para o contrato (preenchidos pelo cliente no link ou à mão)
  dataLink?: ContractDataLink // pedido de dados por link
  archived: boolean
  createdAt: string
}

/** Endereço completo (contrato). */
export interface FullAddress {
  cep: string
  street: string
  number: string
  complement: string
  district: string
  city: string
  uf: string
}
/** Pessoa que aparece no contrato: o próprio cliente ou um sócio. */
export interface ContractPerson {
  id: string
  name: string
  cpf: string
  rg: string
  rgIssuer: string // órgão emissor (SSP/SP)
  nationality: string
  civilState: string // solteira(o), casada(o)…
  profession: string
  email: string
  phone: string
  role: string // sócio, sócia administradora, representante…
  address?: FullAddress // residência (o titular sempre tem; sócio, se quiser)
}
/** Tudo o que o contrato precisa sobre quem contrata. */
export interface ContractData {
  signAs: 'empresa' | 'pessoa' // em nome de quem sai o contrato
  company: {
    legalName: string // razão social
    tradeName: string // nome fantasia
    cnpj: string
    kind: string // MEI, ME, LTDA…
    stateReg: string // inscrição estadual / municipal (opcional)
    email: string
    phone: string
    address: FullAddress
  }
  person: ContractPerson // quem preenche (titular / responsável)
  partners: ContractPerson[] // sócios (empresa) ou outras pessoas que assinam (cônjuge…)
  property?: FullAddress // endereço do imóvel do projeto (cliente final)
  signers: string[] // ids de quem assina (titular e/ou sócios)
  contractName: string // nome que aparece como contratante
  notes: string
  extra?: { id: string; label: string; value: string }[] // perguntas a mais que você criou
  updatedAt: string
  by: 'cliente' | 'voce'
}
/** Formulário de dados para contrato: o que é obrigatório, opcional ou não é pedido, e perguntas a mais. */
export type DataFieldRule = 'obrigatorio' | 'opcional' | 'oculto'
export type DataFieldKey =
  | 'cnpj' | 'legalName' | 'tradeName' | 'kind' | 'companyEmail' | 'companyPhone' | 'stateReg' | 'companyAddress'
  | 'name' | 'cpf' | 'rg' | 'rgIssuer' | 'nationality' | 'civilState' | 'profession' | 'role' | 'email' | 'phone' | 'personAddress' | 'repAddress'
  | 'partners' | 'signers' | 'contractName' | 'notes' | 'propertyAddress'
export interface DataQuestion {
  id: string
  label: string
  kind: 'texto' | 'longo' | 'simnao' | 'escolha'
  options: string[]
  required: boolean
  step: 'empresa' | 'voce' | 'final'
}
export interface DataFormConfig {
  intro: string
  rules: Partial<Record<DataFieldKey, DataFieldRule>>
  extra: DataQuestion[]
}
/** Link para o cliente preencher os dados do contrato. */
export interface ContractDataLink {
  id: string
  quoteId?: string // orçamento que define o formulário (serviço e para quem)
  audience?: 'b2b' | 'final'
  sentAt: string
  status: 'enviado' | 'respondido'
  answeredAt?: string
  short?: boolean // link curto (só o código; abre pela tabela)
}

/** Valor especial de um serviço para um parceiro (o que não for preenchido segue a tabela). */
export interface PartnerPrice {
  price?: number // R$ por unidade / por m²
  tiers?: PriceTier[] // pacotes
  areaTiers?: AreaTier[] // faixas de área (por m²)
  min?: number
  incluso?: string // texto "incluso" na tabela de parceria
  plantas?: string[] // plantas inclusas (serviço por m²): ajustam o valor pelo peso de cada uma e aparecem na tabela
  complexity?: Complexity // complexidade do projeto deste parceiro (ajusta o m²)
}
/** Tabela de parceria: valores combinados com um escritório parceiro, usados nos orçamentos dele e na tabela em PDF. */
export interface PartnerTable {
  on: boolean
  services: Record<string, PartnerPrice> // por id do serviço (só os que entram na parceria)
  title?: string // "parceria"
  payment?: string
  schedule?: string
  files?: string
  number?: number // nº que aparece na tabela (opcional)
  date?: string
}

/** Painel do cliente: uma página só dele, pelo link, com projetos, etapas, pagamentos e documentos. */
export interface ClientPanel {
  token: string
  enabled: boolean
  file?: boolean // publicado como arquivo: link curto (/#/cliente/…)
  short?: string // atalho curto (/#/c/<código>), registrado na nuvem
  message?: string // recado no topo do painel
  showPayments: boolean
  showVisits?: boolean
  showQuotes?: boolean // propostas enviadas/fechadas
  showBriefings?: boolean
  hideProjects?: string[] // demandas que não aparecem
  contracts?: string[] // contratos compartilhados
  docs?: string[] // documentos salvos compartilhados
  files?: PanelFile[] // arquivos enviados (PDF, imagem…)
  links?: PanelLink[] // links do projeto (Drive, Pinterest, tour 360…)
  publishedAt?: string
  look?: PanelLook // estilo do painel com as cores da identidade
  cover?: string // foto de capa (link do arquivo enviado)
  capas?: Record<string, string> // capa da pastinha de cada projeto: link da foto ou 'pasta' (sem foto); sem nada, automática
  top?: 'escuro' | 'suave' | 'claro' // estilo do topo do painel (padrão: escuro)
  color?: string // cor deste painel (em branco: a cor da marca)
  coverPos?: import('./docTypes').PhotoPos // enquadramento da capa (arrastar e aproximar)
  greeting?: string // texto de boas-vindas no topo (no lugar do padrão)
  next?: { date: string; text: string } // próximo encontro (reunião, visita, apresentação)
  hide?: PanelSection[] // seções escondidas
  viewedAt?: string // o cliente abriu o painel pela primeira vez
  lastViewedAt?: string
  views?: number // em quantos dias diferentes abriu
  visitas?: import('./visitas').Visita[] // últimas visitas ao painel (data, tempo e imagens vistas)
  notifyEmail?: string // e-mail que o cliente cadastrou no painel (recebe as atualizações importantes)
  emailNovo?: string // entrou no painel com um e-mail diferente do da ficha: a profissional escolhe se troca
  acessos?: string[] // outros e-mails que a profissional liberou para entrar no painel
  semAcesso?: string[] // e-mails que a profissional tirou (perdem o acesso, inclusive nos aparelhos lembrados)
  pedidos?: { mail: string; at: string }[] // e-mails que tentaram entrar sem acesso (esperando a profissional liberar)
  mailed?: string[] // atualizações já avisadas por e-mail (sinal, prévia, saldo, entrega)
  mailOff?: boolean // true = não manda e-mail das atualizações
}
export type PanelLook = 'suave' | 'marcante' | 'claro'
export type PanelSection = 'resumo' | 'fazer' | 'etapas' | 'pagamentos' | 'documentos' | 'links' | 'recado' | 'contato'
export interface PanelLink {
  id: string
  label: string
  url: string
}
export interface PanelFile {
  id: string
  name: string
  url: string
  path?: string // caminho na nuvem (para apagar)
  size?: number
  type?: string
  projectId?: string
  at: string
}

/** Aviso dentro do sistema: algo que o cliente preencheu, assinou ou mandou. */
export interface Notice {
  id: string
  at: string
  kind: 'briefing' | 'assinatura' | 'recado' | 'aviso' | 'aprovacao' | 'visualizou' | 'pedido' | 'imagens' | 'avaliacao' | 'pagamento'
  title: string
  text?: string
  clientId?: string
  link?: string // rota interna (ex.: contratos/<id>)
  read?: boolean
  ref?: string // o que gerou o aviso (evita repetir)
}

export type ProjectStatus =
  | 'briefing'
  | 'producao'
  | 'revisao'
  | 'aguardando'
  | 'entregue'
  | 'pausado'
  | 'cancelado'
  | (string & {}) // colunas criadas pela usuária (ex.: "col-ab12")

export interface BoardColumn {
  id: string
  label: string
  color: string
}

export type Priority = 'baixa' | 'media' | 'alta' | 'urgente'

export interface Payment {
  id: string
  description: string
  amount: number
  dueDate: string // yyyy-mm-dd
  paidDate: string | null
  method: string
  fee?: number // taxa da maquininha/Mercado Pago (em branco: calcula pela % das configurações)
  monthly?: boolean // parcela mensal de um pacote: só vira "cobrar" perto do vencimento
  on?: 'fechamento' | 'conclusao' // quando é cobrada: sinal no fechamento, saldo na conclusão
  claimedAt?: string // a cliente avisou pelo painel que pagou (falta conferir no banco e confirmar)
  claimBack?: string // conferido e ainda não caiu: a cobrança volta para o painel
}

export interface Task {
  id: string
  text: string
  done: boolean
}

export interface TimeLog {
  id: string
  date: string
  hours: number
  note: string
}

/** Serviço pedido depois do fechamento (opcional). Entra no total e no financeiro. */
export interface Extra {
  id: string
  date: string
  title: string
  value: number
  mode: 'saldo' | 'separado' // somado à próxima parcela em aberto ou cobrado à parte
  quantity?: number // opcional: quantidade × valor unitário (ex.: 15 imagens × R$ 35)
  unitPrice?: number
  paymentId: string // parcela que recebeu o valor
  auto?: string // lançado sozinho: imagens aprovadas além das fechadas (id do projeto do combo ou 'projeto')
}

/** Item de um pacote fechado (ex.: 3 projetos com desconto). Retirado = cancelado, fica no histórico. */
export interface ProjectItem {
  id: string
  title: string
  price: number
  removed?: boolean // cliente cancelou depois de fechado (fica no histórico, não é apagado)
  removedAt?: string
  dueDate?: string // combo: prazo só deste projeto
  deliveredDate?: string // combo: este projeto já foi entregue (vira uma pasta própria no painel do cliente)
  finalLink?: string // combo: pasta do Drive só deste projeto
  imagens?: number // imagens fechadas neste projeto, corrigido à mão (vazio = o do orçamento; adicionais somam)
  finaisLiberados?: string // liberado antes do pagamento ("liberar mesmo assim"), nesta data
}

export interface Project {
  id: string
  clientId: string
  title: string
  service: string // id do serviço em settings.services
  quantity: number // nº de imagens / pranchas / segundos
  description: string
  status: ProjectStatus
  priority: Priority
  startDate: string
  dueDate: string
  noPhone?: boolean // true = prazo e parcelas desta demanda não vão para a agenda do celular
  deliveredDate: string | null
  entregaPrincipal?: string // demanda reaberta (imagens a mais, ajustes): guarda a data da entrega principal, que continua valendo
  value: number
  discount: number
  payments: Payment[]
  extras?: Extra[]
  items?: ProjectItem[] // opcional: pacote com vários projetos
  pkgDiscount?: number // desconto original do pacote (redistribuído se um item sair)
  revisionsIncluded: number
  revisionsUsed: number
  estimatedHours: number
  timeLogs: TimeLog[]
  tasks: Task[]
  filesLink: string
  timerStart: string | null // cronômetro rodando desde (ISO)
  notes: string
  createdAt: string
  kind?: 'final' | 'freela' | 'estudante' // tipo de trabalho escolhido à mão (vazio = pelo cliente)
  // plano Estúdio
  phases?: ProjectPhase[] // cronograma: etapas do projeto com prazo e parcela
  visits?: SiteVisit[] // acompanhamento de obra
  costs?: ProjectCost[] // custos do projeto (taxas, impressões, deslocamento…)
  portal?: ProjectPortal // página de acompanhamento para o cliente
  review?: ReviewScene[] // imagens para o cliente aprovar (aparecem na página do cliente)
  imagens?: number // imagens fechadas, corrigido à mão (vazio = o do orçamento; adicionais somam)
  reviewMark?: boolean // false = prévias sem marca d'água (padrão: com)
  finalLink?: string // arquivos finais (Drive): aparece para o cliente no painel
  avaliacao?: ProjectRating // avaliação do cliente depois da entrega
  finalFile?: { name: string; url: string; path?: string; size?: number } // arquivo final anexado (DWG, PDF, ZIP)
  finalSentAt?: string // arquivos finais mandados pelo WhatsApp nesta data
  finaisLiberados?: string // arquivos finais liberados antes do pagamento ("liberar mesmo assim"), nesta data
}

/** Avaliação que o cliente deixa pelo link depois da entrega. `site` = aparece no portfólio/página. */
export interface ProjectRating {
  pedidaEm?: string // quando o link foi enviado
  dispensada?: boolean // a profissional escolheu não pedir
  stars?: number
  abertaEm?: string // o cliente abriu o link da avaliação pela primeira vez
  abertaUltima?: string
  aberturas?: number // em quantos dias diferentes abriu
  text?: string
  name?: string
  role?: string
  at?: string // quando chegou
  pode?: boolean // o cliente deixou mostrar publicamente
  site?: boolean // aprovada para aparecer no portfólio
  service?: string // serviço mostrado junto (no portfólio)
  destaque?: boolean // fixada no topo do portfólio
  sugestao?: string // sugestão de melhoria (só a profissional vê, nunca vai para o site)
  vista?: boolean // a profissional já decidiu se vai para o portfólio (some dos avisos)
}

/** Avaliação que não é de uma demanda: chegou pelo link geral ou foi colada à mão (depoimento do WhatsApp). */
export interface Review extends ProjectRating {
  id: string
  origem: 'link' | 'manual'
}

/** Imagem para aprovação: uma cena (ex.: sala vista 1) com as versões enviadas ao cliente. */
export interface ReviewScene {
  id: string
  name: string
  versions: ReviewVersion[] // da mais antiga para a mais nova
  status: 'enviada' | 'ajustes' | 'aprovada' | 'descartada' // descartada: o cliente não quis esta cena
  item?: string // combo: de qual projeto do pacote é esta imagem (id do item)
  stage?: import('./review').ReviewStage // etapa do serviço (vazio = renders)
  ord?: boolean // a ordem foi conferida na tela de organizar (senão, os ambientes seguem a entrada da casa)
  room?: string // ambiente escolhido na organização (vazio = o que aparece no nome)
  page?: number // veio da folha N de um PDF (nova versão pega a mesma folha)
  from?: string // render: a cena (print) de onde ele saiu, para o cliente comparar
  base?: ReviewVersion // render: print mandado direto no card, para o cliente comparar (quando não há cena)
  approvedAt?: string
  approvedVersion?: number
  modelagemOk?: string // ao aprovar, o cliente confirmou que a modelagem está certa (quando)
  by?: string // quem aprovou (nome que o cliente deixou)
  due?: string // prazo para o cliente responder a versão atual (AAAA-MM-DD)
  via?: 'whatsapp' // a última resposta veio pelo WhatsApp e foi registrada à mão
  remindedAt?: string // último lembrete mandado (AAAA-MM-DD)
}
export interface ReviewVersion {
  id: string
  n: number // v1, v2…
  url: string
  path?: string // caminho na nuvem (para apagar)
  w?: number
  h?: number
  at: string
  pins?: ReviewPin[] // comentários presos num ponto da imagem
  note?: string // recado geral do cliente nesta versão
  counted?: boolean // já contou como revisão usada
  marked?: boolean // a marca d'água já foi gravada na imagem ao enviar
}
export interface ReviewPin {
  id: string
  x: number // 0 a 1, da esquerda
  y: number // 0 a 1, do topo
  text: string
  at: string
  done?: boolean // você já resolveu
}

/** Etapa do cronograma (estudo preliminar, anteprojeto, executivo…). */
export interface ProjectPhase {
  id: string
  name: string
  start?: string
  due?: string
  done?: boolean
  doneAt?: string
  paymentId?: string // parcela que é cobrada quando esta etapa termina
  note?: string
  checklist?: Task[] // o que fazer nesta etapa (vem do processo; o cliente vê o andamento)
}
export interface VisitPhoto {
  id: string
  path?: string // arquivo guardado na nuvem (pasta da conta)
  data?: string // prévia: a própria imagem (só neste aparelho)
  caption?: string
}
/** Visita de obra: o que foi visto, fotos e o que fazer depois. */
export interface SiteVisit {
  id: string
  date: string
  title: string
  notes: string
  next?: string // próximos passos / pendências
  photos: VisitPhoto[]
}
export interface ProjectCost {
  id: string
  date: string
  description: string
  category: string
  amount: number
}
export interface ProjectPortal {
  token: string
  enabled: boolean
  showPayments: boolean
  showFiles: boolean
  showVisits: boolean
  message?: string
  publishedAt?: string
  file?: boolean // publicada também como arquivo: link curto (/#/p/…)
}

export type ExpenseCategory =
  | 'software'
  | 'equipamento'
  | 'impostos'
  | 'marketing'
  | 'internet'
  | 'cursos'
  | 'terceiros'
  | 'outros'

export interface Expense {
  id: string
  description: string
  category: ExpenseCategory
  amount: number
  date: string
  recurring: boolean // repete todo mês
  until?: string // mensal encerrada: último mês em que conta (vazio = continua)
  notes: string
}

export type EventType = 'reuniao' | 'faculdade' | 'entrega' | 'pessoal' | 'outro'

export interface CalendarEvent {
  id: string
  title: string
  date: string
  time: string
  type: EventType
  customType?: string // quando o tipo é "outro": nome digitado (ex.: "curso", "médico")
  noPhone?: boolean // true = não vai para a agenda do celular
  projectId: string
  clientId?: string // cliente do compromisso (vem do projeto, ou escolhido sem projeto)
  endTime?: string // horário de término
  place?: string // endereço ou link da chamada
  notes: string
  done: boolean
}

export type QuoteStatus = 'rascunho' | 'enviado' | 'aprovado' | 'recusado'

export type Complexity = 'simples' | 'media' | 'alta'

export interface QuoteItem {
  id: string
  service: string // id do serviço ('' = personalizado)
  title: string // nome que aparece na proposta
  detail: string // "5 imagens", "120 m² · complexidade média"…
  description: string // o que está incluso
  quantity: number
  complexity: Complexity
  price: number // valor total do item
  unitDiscount?: number // desconto em R$ por unidade (ex.: por imagem) sobre a tabela
  auto: boolean // true = valor segue a tabela; false = digitado à mão
  joined?: boolean // cobrado junto com o serviço de cima (um valor só para os dois)
  openFee?: boolean // valor digitado à mão já com a taxa de arquivo aberto somada
  ai?: boolean // valor sugerido pela IA: passa a seguir a tabela quando muda área, quantidade, complexidade ou pavimentos
}

export interface QuoteOption {
  id: string
  name: string // título do quadro (ex.: "renderização V-Ray • 10 imagens")
  items: QuoteItem[] // serviços desta opção, cada um com valor
  note: string // observação dentro do quadro
  discount: number // desconto desta opção (R$)
  discountNote: string // texto abaixo do total
  deadlineDays: number
  // área e pavimentos deste quadro (opções/propostas de projetos diferentes); em branco = os do orçamento
  area?: number
  areaApprox?: boolean
  floors?: number
  floorsHidden?: boolean // não mostra os pavimentos no PDF (só servem para o valor)
  // campos antigos (propostas criadas antes do modelo novo)
  summary?: string
  included?: string[]
  price?: number
}

export interface Quote {
  id: string
  number: number
  clientId: string
  title: string
  mode: 'escopo' | 'opcoes' // valor único com escopo, ou 2–3 opções para o cliente escolher
  pdf: boolean // gera a proposta em PDF (nem todo orçamento precisa)
  area: number // m² do projeto, mostrado na legenda da proposta (0 = não mostrar)
  areaApprox?: boolean // área estimada: aparece como "≈ 45.000 m²"
  floors?: number // nº de pavimentos (1 = térreo só); cada um a mais encarece
  floorsHidden?: boolean // não mostra os pavimentos no PDF (só servem para o valor)
  clientLabel: string // nome em "para …" (vazio = nome do cliente)
  items: QuoteItem[]
  options: QuoteOption[]
  chosenOption: string // id da opção escolhida, ou 'ambas' (2 propostas fechadas juntas)
  combo?: boolean // 2 propostas independentes: fechar as duas juntas dá desconto
  comboDiscount?: number // desconto em R$ para fechar as duas juntas
  discount: number
  discountNote: string
  files: string // formatos de arquivos entregues
  filesAuto?: boolean // true = o texto de entrega sai dos serviços escolhidos
  openFile?: boolean // cliente quer o arquivo aberto (taxa interna, não aparece no PDF)
  schedule: string // prazos e cronograma (texto da proposta)
  urgency: boolean
  urgencyHidden?: boolean // taxa de urgência embutida no total, sem aparecer no PDF nem no texto
  deadlineDays: number
  validityDays: number
  revisions: number
  paymentTerms: string
  notes: string
  status: QuoteStatus
  sentAt: string // quando foi enviado ao cliente (para lembrar de cobrar resposta)
  closedAt?: string // quando a cliente fechou (pode ser dias depois do orçamento)
  pdfAt?: string // quando o PDF deste rascunho foi baixado (reserva o número)
  imported?: boolean // veio da importação de orçamentos antigos (mantém o número real)
  noNumber?: boolean // orçamento antigo lançado sem número (não entra na numeração)
  months?: number // pacote / parceria: o total dividido em parcelas mensais (0 ou vazio = normal)
  dateFixed?: boolean // rascunho com data escolhida por ela (senão a data vai para hoje ao abrir)
  createdAt: string
  projectId: string
  closedValue?: number // valor fechado depois da negociação (0 = o da proposta)
  projectRemoved?: boolean // a demanda deste orçamento foi apagada de propósito (não pede para lançar de novo)
  closedNote?: string // o que mudou no fechamento (escopo, valor…)
  table?: PartnerTable // tabela de valores (terceirização, só a dona): o PDF sai como a tabela "proposta parceria"
  studentOn?: boolean // desconto de estudante ligado neste orçamento (não entra sozinho)
  audience?: QuoteAudience // para quem é: cliente final (proposta em slides, etapas) ou escritório parceiro (vazio = parceiro)
  processId?: string // processo de trabalho usado como base das etapas
  steps?: ProcessStep[] // etapas do projeto (cliente final): o que inclui, prazo e % do pagamento
  intro?: string // texto de abertura da proposta (cliente final)
  layout?: 'slides' | 'folha' // cliente final: proposta em slides (padrão) ou folha única objetiva
  shareToken?: string // link da proposta para a cliente ver e aprovar (arquivo público)
  clientApproval?: QuoteApproval // a cliente aprovou pelo link
  viewedAt?: string // a cliente abriu o link da proposta pela primeira vez
  lastViewedAt?: string // última vez que abriu
  views?: number // em quantos dias diferentes abriu
  closing?: import('./serviceTerms').Closing // como fecha pelo link (vazio = termos + Pix do sinal)
  signalClaimedAt?: string // a cliente avisou pelo link que pagou o sinal (falta confirmar)
}

/** Aprovação feita pela cliente no link da proposta. */
export interface QuoteApproval {
  at: string // quando aprovou
  option: string // opção escolhida ('' = valor único; 'ambas' = juntas)
  label?: string // nome da opção, como ela viu
  total?: number // valor que ela viu e aprovou
  name?: string // nome que ela digitou
  note?: string // recado junto com a aprovação
  terms?: string // termos do serviço que ela aceitou (texto exato)
  termsV?: number // versão do modelo dos termos
  email?: string // e-mail que deixou para receber a cópia
}

export type QuoteAudience = 'final' | 'parceiro'

/** Uma etapa do processo de projeto (briefing, layout, anteprojeto, executivo, obra…). */
export interface ProcessStep {
  id: string
  name: string
  description: string
  items: string[] // o que está incluído nesta etapa (vira lista na proposta)
  days: number // prazo desta etapa (0 = sem prazo)
  dayType?: 'uteis' | 'corridos'
  percent: number // parte do pagamento cobrada nesta etapa (0 = nada)
}

/** Jeito de trabalhar (interiores, arquitetônico, consultoria online…): cada pessoa edita o seu. */
export interface ProjectProcess {
  id: string
  name: string
  description: string
  steps: ProcessStep[]
}

export type Pricing = 'unidade' | 'pacote' | 'm2' | 'hora' | 'livre'

/** Faixa de área (serviços por m²): até tantos m², tantos R$/m². upTo 0 = acima da última faixa. */
export interface AreaTier {
  upTo: number
  price: number
}

export interface PriceTier {
  qty: number // a partir desta quantidade
  price: number // valor do pacote (ex.: 5 imagens = 370)
}

export interface ServiceDef {
  id: string
  name: string
  unit: string // imagem, prancha, m², projeto
  group?: string // grupo na tabela (ex.: "projetos complementares"), só para organizar
  pricing: Pricing // por unidade, pacotes, por m² × complexidade ou valor livre
  price: number // R$ por unidade (ou por m²)
  tiers: PriceTier[] // pacotes com desconto por quantidade
  min: number // valor mínimo do item
  base?: number // valor base do projeto, somado ao m² (serviços por m²)
  hours: number // horas estimadas por unidade
  studentPrice?: number // (antigo) substituído pelo desconto de estudante
  checklistTitle?: string // ex.: "plantas executivas" (título da lista que o cliente escolhe)
  askText?: string // pergunta ao cliente sobre esta lista (ex.: "Quais plantas você gostaria?")
  checklist?: string[] // o que o cliente pode escolher (plantas, tipos de detalhamento…)
  checklistPrices?: Record<string, number> // valor de cada opção: R$/m² (serviço por m²) ou R$ cada (por unidade)
  customRate?: number // valor de um item personalizado (escrito à mão), na mesma unidade
  delivery?: string // como é entregue (ex.: "PDF fechado, pronto para execução")
  noteHints?: string[] // observações prontas para este serviço (aparecem como sugestão no orçamento)
  deliveryOpen?: string // como é entregue quando o cliente quer o arquivo aberto ('' = não se aplica)
  audience?: 'final' | 'parceiro' | 'ambos' // para quem este serviço aparece no orçamento (vazio = pelo tipo do serviço)
  fixed?: boolean // valor fixo por unidade: não muda com a complexidade nem com o desconto de estudante (ex.: mapas)
  perFloor?: boolean // encarece a cada pavimento a mais (pranchas, arquivos e modelos em dobro, triplo…)
  areaTiers?: AreaTier[] // por m² com faixas: quanto maior a área, menor o R$/m² (valor para complexidade média); a lista vira peso (%) de cada planta
}

export interface MessageTemplate {
  id: string
  name: string // quando usar (ex.: "cobrar resposta do orçamento")
  text: string // com {cliente}, {projeto}, {valor}…
}

export interface ProposalStyle {
  version: number
  eyebrow: string // "proposta de"
  title: string // "orçamento"
  serif: string // fonte do título
  ink: string // azul dos textos
  rose: string // rosé dos rótulos
  arch: string // fundo da faixa do total
  paper: string // fundo da folha
  bar: string // faixa do topo e ícones
  files: string // formatos de arquivos entregues (padrão)
  schedule: string // prazos e cronograma (padrão)
  showArch: boolean
  template?: string // modelo escolhido (src/proposalTemplates.ts); vazio = padrão do plano
  pdfOff?: boolean // não usa PDF: orçamento vai só como resumo no WhatsApp
  sans?: string // fonte dos textos da proposta (padrão Poppins)
  finalLayout?: 'slides' | 'folha' // formato padrão da proposta para cliente final
  showLogo?: boolean // logo do perfil nos modelos (vazio = sim, quando tem logo)
  followBrand?: boolean // cores e fontes dos modelos seguem a identidade do sistema (vazio = sim)
}

/** Modelo de contrato com {variáveis} preenchidas pelo orçamento. */
export interface ContractTemplate {
  id: string
  name: string
  body: string
  html?: string // modelo da própria pessoa (do Word), com o desenho dela
  fileHtml?: string // desenho do arquivo anexado, guardado (dá para usar depois em "usar o desenho do arquivo")
  letterhead?: Letterhead // papel timbrado: o texto entra por cima do desenho da folha
}

/** Papel timbrado: o desenho da folha (logo, cabeçalho, rodapé, fundo) e as margens onde o texto entra (px na folha A4 de 794 × 1123). */
export interface Letterhead {
  first: string // imagem da 1ª folha
  rest?: string // imagem das folhas seguintes (vazio = a mesma da 1ª)
  top: number
  bottom: number
  side: number
}

export interface ContractSettings {
  off?: boolean // não usa contratos (some do menu)
  templates: ContractTemplate[]
  hidden?: string[] // modelos prontos que a pessoa apagou (não voltam sozinhos)
}

export type ContractStatus = 'rascunho' | 'enviado' | 'assinado'

/** Assinatura registrada: pelo link da planê (aceite com nome e CPF) ou por um site de assinatura. */
export interface ContractSignature {
  via: 'link' | 'externo'
  name: string
  doc?: string // CPF / CNPJ de quem assinou
  at: string // data e hora (ISO)
  hash?: string // código que liga a assinatura a este texto exato (pelo link)
  site?: string // site usado (gov.br, ZapSign…)
  method?: 'desenho' | 'digitado' // como o cliente assinou pelo link
  drawing?: string // traço da assinatura desenhada (caminho SVG, área 600 × 200)
  font?: string // letra escolhida para o nome digitado
  contact?: string // e-mail ou WhatsApp informado por quem assinou
  device?: string // aparelho e navegador usados
  tz?: string // fuso horário do aparelho
  geo?: string // localização aproximada (só se a pessoa permitiu)
  docHash?: string // SHA-256 do texto do contrato assinado
  confirmedAt?: string // quando a confirmação chegou e foi registrada
}

export interface Contract {
  id: string
  title: string
  quoteId: string
  clientId: string
  templateId: string
  body: string // texto final (já preenchido e editável)
  html?: string // contrato no modelo da pessoa (desenho do Word); o body fica com o texto puro
  letterhead?: Letterhead // papel timbrado (vem do modelo ou escolhido no contrato)
  pdfPages?: string[] // PDF pronto: as folhas exatamente como são (o body guarda o texto, para o código da assinatura)
  status: ContractStatus
  createdAt: string
  signToken?: string // identifica o link de assinatura
  signLink?: string
  sign?: ContractSignature
  manualKeys?: string[] // o que foi mudado à mão no contrato (não volta para o valor do orçamento)
  vars?: Record<string, string> // valores usados para preencher (para atualizar sozinho quando os dados mudam)
  ownerSign?: ContractSignature // assinatura da contratada, registrada ao gerar o link
}

export type UiColorKey = 'sidebar' | 'sidebarText' | 'active' | 'activeText' | 'page' | 'card' | 'text' | 'button' | 'detail' | 'border'

export interface Settings {
  mapsFixed?: boolean // serviço de mapas já marcado como valor fixo
  mapsAdded?: boolean // serviço de mapas urbanos já entrou na tabela da dona (uma vez só)
  menuLook?: 'classico' | 'claro' | 'flutuante-tema' | 'flutuante' // jeito do menu: fixo como era, fixo claro ou flutuante de vidro
  dataForm?: DataFormConfig // formulário de dados para contrato: escritórios e profissionais (só a dona, por enquanto)
  dataFormFinal?: DataFormConfig // formulário de dados para contrato: cliente final
  dataMessage?: string // mensagem que vai junto com o link de dados ({nome} e {link})
  workProfile?: WorkProfile // vazio = como sempre foi (freelancer)
  hourlyCost?: number // quanto vale uma hora sua (para o lucro por projeto)
  lastRaise?: { at: string; pct: number } // último reajuste da tabela de preços
  rdlServicosV2?: boolean // RDL: tabela de serviços só com os da engenharia (vistoria, revistoria, ART de reforma)
  simpleMenu?: boolean // menu enxuto (conta nova): só o essencial, com "todas as funções" no fim
  pricesTouched?: boolean // a pessoa já mexeu na tabela de preços (primeiros passos)
  page?: import('./studioPage').StudioPageCfg // página do profissional (link da bio)
  processes?: ProjectProcess[] // processos de trabalho para cliente final (vazio = os prontos)
  servicesSetup?: boolean // já fez o primeiro passo "o que você faz e quanto cobra"
  processesKnown?: string[] // processos prontos que a pessoa já recebeu (um novo entra uma vez; apagou, não volta)
  freelaTasks?: string[] // etapas da demanda freelancer / escritório parceiro (vazio = as prontas)
  studentTasks?: string[] // etapas da demanda de estudante (vazio = as prontas)
  portfolioPos?: (import('./docTypes').PhotoPos | undefined)[] // recorte/encaixe de cada foto do portfólio
  portfolio?: string[] // fotos de projetos para a proposta e a apresentação (data URL, trocáveis)
  about?: string // "sobre" do escritório, na proposta para cliente final
  briefingTemplates?: BriefingTemplate[] // modelos de briefing criados ou editados pela pessoa
  hiddenBriefings?: string[] // modelos prontos que a pessoa tirou da lista dela
  docs?: DocsState // documentos do estúdio (guia de medição, placa de obra, apresentação)
  brandName: string
  tagline: string
  ownerName: string
  email: string
  phone: string
  instagram: string
  website: string
  document: string
  pixKey: string
  pixType?: PixType // tipo da chave (celular, CPF, CNPJ, e-mail ou aleatória)
  closingRest?: string // texto do restante na mensagem de fechamento
  docLooks?: Record<string, string> // modelo de layout de cada documento (vazio = o mesmo da proposta)
  calendarToken: string // chave secreta do link de agenda para o celular ('' = desligada)
  calendarSync?: { entregas: boolean; pagamentos: boolean; compromissos: boolean; periodos?: boolean } // o que vai para o celular
  city: string
  cep?: string
  address?: string // rua e bairro
  addressNumber?: string // nº e complemento
  logo: string // data URL
  avatarIcon?: string // símbolo no lugar da foto (quando não há logo)
  customFont: string // arquivo de fonte enviado (data URL), ex.: The Seasons
  customBodyFont?: string // arquivo de fonte do texto enviado (data URL)
  themeVersion: number
  accent: string
  accentSoft: string
  accentInk: string // rosé terroso dos itálicos e rótulos
  background: string
  surface: string
  text: string
  displayFont: string
  bodyFont: string
  radius: number
  uppercaseLabels: boolean
  dark: boolean
  monthlyGoal: number
  studentDiscount: number // % de desconto na tabela para estudantes
  complexity: Record<Complexity, number> // multiplicadores do m²
  legalName: string // nome completo (proposta, recibo)
  proposal: ProposalStyle
  meiLimit: number // teto anual do MEI
  dasPaid?: string // AAAA-MM do último DAS marcado como pago (lembrete no início)
  yearGoal?: number // meta de faturamento do ano (para qualquer tipo de empresa ou autônomo)
  hourlyTarget: number
  urgencyFee: number // %
  openFileFee?: number // % a mais quando o cliente quer o arquivo aberto (interno)
  floorFee?: number // % a mais por pavimento adicional
  defaultRevisions: number
  quoteStart?: number // numeração dos orçamentos começa aqui (ex.: 100); depois segue o maior + 1
  revisionsV1?: boolean // já migrou o padrão de rodadas de ajuste para 1
  defaultPaymentTerms: string
  paymentMethods?: string[] // formas de receber (lista editável)
  cardFee?: number // % de taxa no cartão de crédito (Mercado Pago, receber na hora)
  clientReminders?: { on: boolean; before: number; late: boolean } // e-mail automático para a cliente: parcela vencendo / em aberto
  quoteReminders?: { on: boolean; days: number } // e-mail automático para a cliente: proposta sem resposta depois de X dias (uma vez)
  signature?: string // imagem da assinatura (data URL), vai no contrato
  signFont?: string // letra da assinatura digitada da dona (quando não tem imagem)
  ownerSignOff?: boolean // não assinar como contratada ao gerar o link
  firstStepsHidden?: boolean // cartão "primeiros passos" escondido
  tour?: string // passo a passo do primeiro acesso: 'feito' ou a data em que escolheu "ver depois"
  newsSeen?: string[] // novidades já vistas (vazio/ausente: ainda não começou a acompanhar)
  newsShown?: string[] // novidades que já abriram sozinhas uma vez (cada atualização aparece sozinha uma vez só)
  welcomed?: boolean // já viu o cartão de boas-vindas
  eventLabels?: Partial<Record<EventType, string>> // nomes dos tipos de compromisso (editáveis)
  aiKey?: string // chave do Gemini (Google AI Studio) para o chat
  messagesV3?: boolean // migração: mensagens de cobrar retorno (ajustes/aprovação)
  messagesV2?: boolean // migração: mensagens padrão reescritas em minúsculas, com emojis
  imagesV1?: boolean // migração: imagens deixaram de encarecer por pavimento
  servicesGroupsV1?: boolean // migração: serviços sem área organizados nas áreas do catálogo
  slidesV1?: boolean // migração: serviço de apresentação em slides
  pricingV2?: boolean // migração (só a dona): faixas de área, peso das plantas, detalhamento por peça/ambiente
  aiLowercase?: boolean // respostas da IA em minúsculas (R$ sempre maiúsculo); padrão ligado
  aiNotes?: string // regras e jeito de trabalhar, escritas por você, para a IA seguir
  notDuplicates?: string[] // pares de clientes marcados como pessoas diferentes (ids "a|b")
  aiShareNames?: boolean // mandar nomes de clientes para a IA (padrão: não)
  services: ServiceDef[]
  customColumns: BoardColumn[] // colunas extras do quadro de demandas
  navOrder: string[] // ordem do menu lateral
  uiColors?: Partial<Record<UiColorKey, string>> // cores finas do sistema (só a dona): menu lateral, cartões, botões…
  navHidden?: string[] // telas escondidas do menu (vazio = o padrão do perfil de trabalho)
  messages: MessageTemplate[] // mensagens padrão para o cliente
  contracts?: ContractSettings // modelos de contrato (plano Completo)
  rdlDocs?: Record<string, Record<string, string>> // RDL: textos editados no editor ao vivo dos documentos (checklist, laudo em branco, recibos)
  fabrica?: Record<string, unknown> // feed pronto da dona: só o que ela mudou (legenda, data, status)
  blocos?: Record<string, unknown> // gerador de blocos da dona: os que ela salvou ou apagou (null)
  instagramOff?: boolean // não usa o planejamento do instagram (some do menu)
}

/** ART (CREA) ou RRT (CAU): o registro de responsabilidade técnica de cada serviço. */
export type ArtStatus = 'a emitir' | 'emitida' | 'paga' | 'baixada'
export interface ArtRecord {
  id: string
  kind: 'ART' | 'RRT'
  number: string // número do registro no CREA/CAU
  service: string // vistoria de entrega, reforma, projeto…
  clientId?: string
  clientName?: string // quando o cliente não está cadastrado
  place: string // endereço, torre e apto
  contractValue: number // valor do contrato declarado no registro
  fee: number // taxa do CREA/CAU
  status: ArtStatus
  issuedAt: string // data de emissão
  dueAt?: string // vencimento do boleto
  quoteId?: string
  notes: string
  createdAt: string
}

/** Vistoria de entrega de chaves de um morador (sistema da RDL): da reserva até o laudo e a revistoria. */
export interface Vistoria {
  id: string
  clientId: string
  name: string
  cpf: string
  email: string
  phone: string
  tower: string // torre
  unit: string // apto
  revistoria: boolean // já quer a revistoria (paga só quando for feita)
  mrvDate?: string // data da vistoria marcada pela MRV (AAAA-MM-DD)
  time?: string // horário combinado (HH:MM)
  sinal: boolean // sinal de 50% pago
  quitado: boolean // restante pago
  done?: boolean // vistoria feita
  laudoAt?: string // laudo enviado em
  revistoriaAt?: string // revistoria feita em
  quoteId?: string
  docId?: string // checklist de vistoria
  source: 'link' | 'manual'
  notes: string
  createdAt: string // ordem de reserva
}

export interface Data {
  version: number
  demo?: boolean // true enquanto só houver dados de exemplo
  clients: Client[]
  projects: Project[]
  expenses: Expense[]
  events: CalendarEvent[]
  quotes: Quote[]
  posts?: SocialPost[] // planejamento do instagram
  contracts?: Contract[] // contratos gerados a partir dos orçamentos
  briefings?: Briefing[] // briefings enviados para clientes finais
  docs?: SavedDoc[] // documentos salvos nas fichas dos clientes (guia, placa, apresentação…)
  notices?: Notice[] // central de avisos (o que os clientes preencheram)
  arts?: ArtRecord[] // ARTs e RRTs emitidas (controle de responsabilidade técnica)
  vistorias?: Vistoria[] // vistorias de entrega de chaves (sistema da RDL)
  avaliacoes?: Review[] // avaliações do link geral e depoimentos colados à mão
  deleted?: string[] // ids apagados (outro aparelho aberto com a versão antiga não traz de volta)
  settings: Settings
}

export type BriefingKind = 'text' | 'long' | 'choice' | 'multi' | 'photos' | 'date'
export interface BriefingQuestion {
  id: string
  section: string
  label: string
  kind: BriefingKind
  options?: string[]
  field?: keyof ClientProfile // a resposta também preenche a ficha do cliente
  required?: boolean
  hint?: string // explicação curta embaixo da pergunta
  images?: string[] // imagens de referência que o arquiteto mostra (ex.: estilos)
  other?: boolean // escolha com opção "outro" para escrever
  photoCols?: number // opções com foto (qualquer quantidade; a grade se arruma sozinha, sempre equilibrada)
  optionImages?: Record<string, string> // escolha por imagem: foto/ilustração de cada opção ("art:..." = ilustração pronta)
  optionNotes?: Record<string, string> // explicação curta embaixo da legenda de cada opção com foto
  showIf?: { q: string; is?: string; value?: string } // sub-pergunta: só aparece quando a pergunta `q` tem a resposta `is` (`value` nos links antigos)
  tips?: string[] // fotos sugeridas (perguntas de anexar fotos): "de cada parede", "do teto"…
}
export interface BriefingSection {
  id: string
  title: string
  description?: string
}
/** Modelo de briefing (os prontos do sistema e os que a pessoa cria ou edita). */
export interface BriefingTemplate {
  id: string
  name: string
  description: string
  icon?: string
  sections: BriefingSection[]
  questions: BriefingQuestion[]
  updatedAt?: string
}
export type BriefingAnswers = Record<string, string | string[]>
export interface Briefing {
  id: string // também é o código do link
  clientId: string
  title: string
  questions: BriefingQuestion[]
  sections?: BriefingSection[]
  templateId?: string
  answers?: BriefingAnswers
  status: 'enviado' | 'respondido'
  createdAt: string
  answeredAt?: string
  pack?: string // cópia compacta que vai dentro do link (abre mesmo sem a nuvem)
  short?: string // código do link curto (/#/b/…): o briefing fica num arquivo público da conta
}

export type PostFormat = 'carrossel' | 'reels' | 'story' | 'post'
export type PostStatus = 'ideia' | 'produzindo' | 'pronto' | 'postado'
/** Postagem planejada do instagram (conteúdo pronto e editável). */
export interface SocialPost {
  id: string
  date: string // aaaa-mm-dd ('' = sem data, fica no banco de ideias do mês)
  time: string
  format: PostFormat
  pillar: string
  title: string
  hook: string // primeira frase / capa
  script: string // slides do carrossel, cenas do reels ou telas do story (uma por linha)
  caption: string
  art: string // ideia de arte
  cta: string
  hashtags: string
  status: PostStatus
  ideaId?: string // de qual ideia pronta veio
}

export type PixType = 'celular' | 'cpf' | 'cnpj' | 'email' | 'aleatoria'
