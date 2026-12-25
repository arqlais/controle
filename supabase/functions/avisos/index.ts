// (republicado com a versão atual: cupom já ativado no link e ART base R$ 290)
// publicado automaticamente pelo GitHub (workflow supabase.yml)
// Avisos por e-mail da planê (roda no Supabase, nunca no site).
// Cole este arquivo em: Supabase → Edge Functions → Deploy a new function → Via Editor → nome "avisos".
// Segredos (Edge Functions → Secrets): BREVO_API_KEY e CRON_SECRET. Opcionais: SENDER_EMAIL (remetente validado no Brevo), SITE_URL, REPLY_TO.
//
// Tipos de aviso:
//   boas-vindas  → quem acabou de entrar pela primeira vez (o próprio site pede, uma vez só)
//   ativada      → a dona ativou a assinatura no painel
//   novidade     → a dona manda uma novidade para todos (painel → novidades por e-mail)
//   diario       → todo dia (agendado): teste acabando em 3 dias, teste acabou, Pix vencendo em 3 dias
//   mensagem     → alguém escreveu no chat: avisa a dona (no máximo 1 e-mail a cada 30 min por pessoa)
//   sugestao     → alguém mandou uma sugestão: avisa a dona
//   resposta     → a dona respondeu no chat: avisa a pessoa (se ela não estiver usando o sistema agora)
//   sugestao-atualizada → a dona mudou a situação ou respondeu uma sugestão: avisa quem sugeriu
//   briefing     → o cliente final respondeu o briefing (página sem login): avisa quem mandou
//   rdl-chat     → chat de dúvidas da vistoria: avisa a Laís da mensagem do morador e o morador da resposta
//   rdl          → RDL Engenharia (reserva da vistoria): avisa o morador e a RDL em cada etapa
//                  (reserva, sinal, data, laudo, revistoria, cancelada), com a identidade da RDL
//   cliente      → o cliente final assinou um contrato ou mandou um recado pelo painel (sem login):
//                  guarda na tabela client_events (o sistema lê e mostra na central de avisos),
//                  avisa o profissional por e-mail e, se o cliente deixou e-mail, manda uma cópia para ele
// Cada aviso vai no máximo uma vez para cada pessoa (tabela email_log).

import { createClient } from 'npm:@supabase/supabase-js@2'
import { contratoPdf } from './contrato-pdf.ts'

const env = (k: string, d = '') => Deno.env.get(k) ?? d
const SITE = env('SITE_URL', 'https://useplane.com.br/')
// e-mails dos segredos: limpa espaço, aspas e quebra de linha; se não for um e-mail válido, usa o padrão
const isMail = (v: string) => /^[^\s@"'<>]+@[^\s@"'<>]+\.[^\s@"'<>]+$/.test(v)
const mailEnv = (k: string, d: string) => {
  const v = env(k).trim().replace(/^["'<\s]+|["'>\s;,]+$/g, '').trim().toLowerCase()
  return isMail(v) ? v : d
}
// remetente: sempre "Planê" (o nome antigo que ficou salvo nos segredos é ignorado)
const SENDER = { email: mailEnv('SENDER_EMAIL', 'equipe.plane@gmail.com'), name: 'Planê' }
// quem responder o e-mail fala direto com a dona
const REPLY_TO = mailEnv('REPLY_TO', 'equipe.plane@gmail.com')
// para onde vão os avisos de mensagem e sugestão nova
const OWNER_EMAIL = mailEnv('OWNER_EMAIL', REPLY_TO)
const SUG_LABEL: Record<string, string> = { recebida: 'recebida', analisando: 'em análise', planejada: 'planejada', feita: 'feita ✓', nao_agora: 'não por agora' }
const SUG_CAT: Record<string, string> = { nova: 'função nova', melhoria: 'melhoria', problema: 'algo não funciona', outro: 'outra ideia' }
const PRICES: Record<string, { name: string; price: number }> = {
  essencial: { name: 'Essencial', price: 39.9 },
  completo: { name: 'Completo', price: 59.9 },
  estudio: { name: 'Estúdio', price: 89.9 },
}
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
/** Texto do chat com **negrito**, _itálico_ e __sublinhado__ em HTML de e-mail. */
const rich = (t: string) =>
  t
    .split('\n')
    .map((l) =>
      esc(l)
        .replace(/__(?=\S)([^\n]*?\S)__/g, '<u>$1</u>')
        .replace(/\*\*(?=\S)([^\n]*?\S)\*\*/g, '<b>$1</b>')
        .replace(/(^|[^\p{L}\p{N}_])_(?=[^\s_])([^\n_]*?[^\s_])_(?![\p{L}\p{N}_])/gu, '$1<i>$2</i>'),
    )
    .join('<br>')
const quote = (html: string) => `<div style="margin:0 0 4px;padding:14px 16px;border-radius:14px;background:#f7f1ee;color:#3e4b57;">${html}</div>`
const money = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const br = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/')
const first = (name: string) => (name || '').trim().split(' ')[0]

/** Mesmo visual dos e-mails de cadastro e senha. */
function layout(o: { eyebrow: string; title: string; text: string; button?: string; url?: string; small?: string }) {
  const btn = o.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:999px;background:#3e4b57;"><a href="${o.url ?? SITE}" style="display:inline-block;padding:14px 30px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px;">${esc(o.button)}</a></td></tr></table>`
    : ''
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:0;background:#f3eae6;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3eae6;padding:32px 12px;font-family:Poppins,Helvetica,Arial,sans-serif;color:#3e4b57;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;">
<tr><td style="padding:0 8px 18px;"><img src="${SITE}icon-192.png" width="40" height="40" alt="" style="vertical-align:middle;border-radius:10px;"><span style="font-size:22px;font-weight:600;vertical-align:middle;margin-left:10px;">Planê</span></td></tr>
<tr><td style="background:#ffffff;border-radius:22px;padding:36px 32px;">
<p style="margin:0 0 6px;font-size:12px;letter-spacing:3px;color:#a88a80;">${esc(o.eyebrow)}</p>
<h1 style="margin:0 0 16px;font-size:26px;line-height:1.2;font-weight:700;color:#3e4b57;">${esc(o.title)}</h1>
<div style="margin:0 0 26px;font-size:15px;line-height:1.6;color:#5b6670;">${o.text}</div>
${btn}
${o.small ? `<p style="margin:26px 0 0;font-size:12px;line-height:1.6;color:#8b939a;">${o.small}</p>` : ''}
</td></tr>
<tr><td style="padding:18px 8px 0;font-size:12px;line-height:1.6;color:#a88a80;text-align:center;">planê · gestão leve para quem vive de projeto<br><span style="color:#8b939a;">Dúvidas? Fale com a gente pelo chat dentro da planê.</span></td></tr>
</table></td></tr></table></body></html>`
}


/** E-mail para a cliente final, com o nome do escritório (não o da planê). */
function studioLayout(o: { studio: string; accent?: string; eyebrow: string; title: string; text: string; button?: string; url?: string }) {
  const accent = /^#[0-9a-f]{3,8}$/i.test(o.accent ?? '') ? o.accent! : '#a88a80'
  const btn = o.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="border-radius:999px;background:#3e4b57;"><a href="${o.url}" style="display:inline-block;padding:14px 30px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px;">${esc(o.button)}</a></td></tr></table>`
    : ''
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:0;background:#f5f1ee;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f5f1ee;padding:32px 12px;font-family:Poppins,Helvetica,Arial,sans-serif;color:#3e4b57;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;">
<tr><td style="padding:0 8px 18px;font-size:20px;font-weight:600;">${esc(o.studio)}</td></tr>
<tr><td style="background:#ffffff;border-radius:22px;padding:34px 30px;">
<p style="margin:0 0 6px;font-size:12px;letter-spacing:3px;color:${accent};">${esc(o.eyebrow)}</p>
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;font-weight:700;color:#3e4b57;">${esc(o.title)}</h1>
<div style="margin:0 0 26px;font-size:15px;line-height:1.6;color:#5b6670;">${o.text}</div>
${btn}
</td></tr>
<tr><td style="padding:18px 8px 0;font-size:12px;line-height:1.6;color:#8b939a;text-align:center;">Para responder, é só responder este e-mail.<br><span style="color:${accent};">enviado por ${esc(o.studio)} · planê</span></td></tr>
</table></td></tr></table></body></html>`
}
const b64u = (u: string) => {
  const hex = u.replace(/-/g, '')
  let bin = ''
  for (let i = 0; i < 16; i++) bin += String.fromCharCode(parseInt(hex.slice(i * 2, i * 2 + 2), 16))
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const isUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)
const brDate = (iso: string) => iso.slice(0, 10).split('-').reverse().join('/')

type Sub = { user_id: string; email: string; name: string; plan: string; status: string; trial_ends: string; blocked: boolean; created_at?: string }
type Mail = { subject: string; html: string; attachment?: { name: string; content: string }[] }

const MAILS = {
  'boas-vindas': (s: Sub): Mail => ({
    subject: 'Boas-vindas à planê ✨',
    html: layout({
      eyebrow: 'boas-vindas',
      title: `Que bom ter você aqui${first(s.name) ? `, ${esc(first(s.name))}` : ''}!`,
      text: `<p style="margin:0 0 12px;">Seu teste grátis do plano ${PRICES[s.plan]?.name ?? ''} já começou e vai até <b>${br(s.trial_ends)}</b>.</p><p style="margin:0;">Para começar com o pé direito: faça sua primeira proposta em <b>orçamentos → novo</b>. A tabela de preços já vem pronta para o seu jeito de trabalhar, e o cliente você cadastra ali mesmo. Os primeiros passos, no início, te guiam.</p>`,
      button: 'abrir a planê',
      small: 'Ficou com dúvida? Fale com a gente pelo balão de conversa no canto da tela.',
    }),
  }),
  // sequência do teste grátis: um passo por e-mail, puxando para o que faz a pessoa ficar
  'teste-dia1': (s: Sub, quotes: number): Mail => ({
    subject: quotes ? 'Agora mande a proposta pelo link' : 'Sua primeira proposta em 5 minutos',
    html: layout({
      eyebrow: 'primeiros passos',
      title: quotes ? 'Mande a proposta pelo link' : 'Faça sua primeira proposta',
      text: quotes
        ? `<p style="margin:0 0 12px;">Oi${first(s.name) ? `, ${esc(first(s.name))}` : ''}! Você já montou um orçamento. O próximo passo é o que mais impressiona o cliente: no orçamento, toque em <b>link para aprovar</b>.</p><p style="margin:0;">A cliente abre no celular, escolhe a opção e aprova. Você fica sabendo na hora quando ela abrir e quando aprovar.</p>`
        : `<p style="margin:0 0 12px;">Oi${first(s.name) ? `, ${esc(first(s.name))}` : ''}! A sua tabela de preços já veio pronta para o seu jeito de trabalhar. Em <b>orçamentos → novo</b>, escolha os serviços e o cliente: o valor sai sozinho.</p><p style="margin:0;">Em 5 minutos você tem uma proposta bonita, com a sua marca, pronta para mandar.</p>`,
      button: quotes ? 'abrir meus orçamentos' : 'fazer minha proposta',
      url: `${SITE}#/orcamentos${quotes ? '' : '/novo'}`,
    }),
  }),
  'teste-dia3': (s: Sub): Mail => ({
    subject: 'Deixe a planê cobrar por você',
    html: layout({
      eyebrow: 'dica',
      title: 'Lembretes que trabalham sozinhos',
      text: `<p style="margin:0 0 12px;">Oi${first(s.name) ? `, ${esc(first(s.name))}` : ''}! Em <b>configurações → propostas → lembretes automáticos</b>, ligue os e-mails para a cliente: quando a proposta fica sem resposta e quando a parcela vai vencer, com a sua chave Pix.</p><p style="margin:0;">Sai com o nome do seu estúdio e, se a cliente responder, cai no seu e-mail.</p>`,
      button: 'ligar os lembretes',
      url: `${SITE}#/config`,
    }),
  }),
  'teste-dia7': (s: Sub): Mail => ({
    subject: 'Um link para a bio que traz pedidos de orçamento',
    html: layout({
      eyebrow: 'dica',
      title: 'Sua página com pedido de orçamento',
      text: `<p style="margin:0 0 12px;">Oi${first(s.name) ? `, ${esc(first(s.name))}` : ''}! No seu <b>perfil</b>, em “sua página”, você publica uma página simples com o que faz e um botão de pedir orçamento.</p><p style="margin:0;">Coloque o link na bio do Instagram: cada pedido chega na planê com o cliente cadastrado e o rascunho do orçamento pronto.</p>`,
      button: 'montar minha página',
      url: `${SITE}#/perfil`,
    }),
  }),
  'teste-acabando': (s: Sub): Mail => ({
    subject: 'Seu teste da planê acaba em 3 dias',
    html: layout({
      eyebrow: 'teste grátis',
      title: 'Faltam 3 dias do seu teste',
      text: `<p style="margin:0 0 12px;">Oi${first(s.name) ? `, ${esc(first(s.name))}` : ''}! Seu teste grátis vai até <b>${br(s.trial_ends)}</b>.</p><p style="margin:0;">Para continuar com tudo o que você já cadastrou, escolha seu plano em <b>minha assinatura</b>. Pix, sem fidelidade.</p>`,
      button: 'escolher meu plano',
      url: `${SITE}#/assinatura`,
    }),
  }),
  'teste-acabou': (s: Sub): Mail => ({
    subject: 'Seu teste da planê terminou',
    html: layout({
      eyebrow: 'teste grátis',
      title: 'Seu teste terminou, seus dados continuam aqui',
      text: `<p style="margin:0 0 12px;">Oi${first(s.name) ? `, ${esc(first(s.name))}` : ''}! Os dias grátis acabaram, mas nada foi apagado: clientes, orçamentos e o financeiro estão guardados.</p><p style="margin:0;">Para voltar a usar, é só escolher um plano.</p>`,
      button: 'escolher meu plano',
      url: `${SITE}#/assinatura`,
    }),
  }),
  ativada: (s: Sub): Mail => ({
    subject: 'Sua assinatura da planê está ativa 🎉',
    html: layout({
      eyebrow: 'assinatura',
      title: 'Pagamento confirmado!',
      text: `<p style="margin:0;">Obrigada${first(s.name) ? `, ${esc(first(s.name))}` : ''}! Sua assinatura do plano <b>${PRICES[s.plan]?.name ?? ''}</b> está ativa. Pode seguir usando tudo normalmente.</p>`,
      button: 'abrir a planê',
    }),
  }),
  'vence-em-breve': (s: Sub, until: string): Mail => ({
    subject: 'Sua assinatura da planê vence em 3 dias',
    html: layout({
      eyebrow: 'assinatura',
      title: `Vence em ${br(until)}`,
      text: `<p style="margin:0;">Oi${first(s.name) ? `, ${esc(first(s.name))}` : ''}! A mensalidade do plano <b>${PRICES[s.plan]?.name ?? ''}</b> (${money(PRICES[s.plan]?.price ?? 0)}) vence em <b>${br(until)}</b>. Vamos te mandar o Pix pelo chat da planê.</p>`,
      button: 'abrir a planê',
    }),
  }),
  novidade: (_s: Sub, title: string, text: string): Mail => ({
    subject: `Novidade na planê: ${title}`,
    html: layout({
      eyebrow: 'novidades',
      title,
      text: text
        .split(/\n\s*\n/)
        .map((p) => `<p style="margin:0 0 12px;">${esc(p.trim()).replace(/\n/g, '<br>')}</p>`)
        .join(''),
      button: 'ver na planê',
      small: 'Dentro do sistema, o botão “me mostra” leva direto até a novidade.',
    }),
  }),
}

/** E-mail escrito pela dona no painel (campanha). {nome} vira o primeiro nome de quem recebe. */
const campanha = (s: Sub, o: { subject: string; eyebrow: string; title: string; text: string; button: string; url: string }): Mail => {
  const nome = first(s.name)
  const fill = (t: string) => t.replace(/\{nome\}/g, nome).replace(/,\s*!/g, '!').replace(/\s+([,!?.])/g, '$1')
  return {
    subject: fill(o.subject),
    html: layout({
      eyebrow: o.eyebrow || 'planê',
      title: fill(o.title),
      text: fill(o.text)
        .split(/\n\s*\n/)
        .map((p) => `<p style="margin:0 0 12px;">${rich(p.trim())}</p>`)
        .join(''),
      button: o.button || undefined,
      url: o.url || SITE,
    }),
  }
}

const OWNER_MAILS = {
  mensagem: (s: Sub, text: string): Mail => ({
    subject: `💬 ${s.name || s.email} escreveu no chat da planê`,
    html: layout({
      eyebrow: 'chat',
      title: `Mensagem de ${esc(first(s.name) || s.email)}`,
      text: `<p style="margin:0 0 12px;">${esc(s.name || '')} (${esc(s.email)}) · plano ${PRICES[s.plan]?.name ?? ''}</p>${quote(rich(text.slice(0, 2000)))}`,
      button: 'responder no painel',
      url: `${SITE}#/plataforma`,
      small: 'Se chegarem mais mensagens nos próximos 30 minutos, elas ficam só no painel (sem outro e-mail).',
    }),
  }),
  sugestao: (s: Sub, title: string, text: string): Mail => ({
    subject: `💡 Sugestão nova de ${first(s.name) || s.email}: ${title}`,
    html: layout({
      eyebrow: 'sugestões',
      title: esc(title),
      text: `<p style="margin:0 0 12px;">de ${esc(s.name || '')} (${esc(s.email)})</p>${text.trim() ? quote(rich(text.slice(0, 3000))) : ''}`,
      button: 'ver no painel',
      url: `${SITE}#/plataforma`,
    }),
  }),
}

const CLIENT_MAILS = {
  resposta: (s: Sub, text: string): Mail => ({
    subject: 'Você tem uma resposta na planê 💬',
    html: layout({
      eyebrow: 'chat',
      title: `Oi${first(s.name) ? `, ${esc(first(s.name))}` : ''}! Respondemos sua mensagem`,
      text: quote(rich(text.slice(0, 2000))),
      button: 'abrir a conversa',
      small: 'Para responder, use o balão de conversa no canto da tela da planê.',
    }),
  }),
  sugestao: (s: Sub, title: string, status: string, reply: string): Mail => ({
    subject: `Sua sugestão na planê: ${SUG_LABEL[status] ?? status}`,
    html: layout({
      eyebrow: 'sugestões',
      title: `“${esc(title)}”`,
      text: `<p style="margin:0 0 12px;">Oi${first(s.name) ? `, ${esc(first(s.name))}` : ''}! Sua sugestão agora está como <b>${esc(SUG_LABEL[status] ?? status)}</b>.</p>${reply.trim() ? quote(rich(reply.slice(0, 2000))) : ''}<p style="margin:12px 0 0;">Obrigada por ajudar a melhorar a planê 💛</p>`,
      button: 'ver minhas sugestões',
      url: `${SITE}#/sugestoes`,
    }),
  }),
}

const briefingMail = (s: Sub, client: string, title: string): Mail => ({
  subject: `📋 ${client || 'Seu cliente'} respondeu o briefing`,
  html: layout({
    eyebrow: 'briefing',
    title: `${esc(client || 'Seu cliente')} respondeu!`,
    text: `<p style="margin:0 0 12px;">Oi${first(s.name) ? `, ${esc(first(s.name))}` : ''}! As respostas de <b>${esc(title)}</b> chegaram.</p><p style="margin:0;">Abra a ficha do cliente na planê: as respostas estão lá e o que era da ficha (profissão, família, imóvel…) já foi preenchido.</p>`,
    button: 'ver as respostas',
    url: `${SITE}#/clientes`,
  }),
})

const dataMail = (s: Sub, client: string): Mail => ({
  subject: `${client || 'Seu cliente'} mandou os dados do contrato`,
  html: layout({
    eyebrow: 'dados para contrato',
    title: `${esc(client || 'Seu cliente')} mandou os dados!`,
    text: `<p style="margin:0 0 12px;">Oi${first(s.name) ? `, ${esc(first(s.name))}` : ''}! Os dados para o contrato chegaram: empresa, dados pessoais, sócios e quem assina.</p><p style="margin:0;">Ao abrir a planê, eles entram sozinhos no cadastro e no contrato. Dá para conferir e corrigir em clientes → dados para contrato.</p>`,
    button: 'ver os dados',
    url: `${SITE}#/dados-contrato`,
  }),
})

const CLIENT_KIND: Record<string, { eyebrow: string; did: string }> = {
  assinatura: { eyebrow: 'contrato', did: 'assinou o contrato' },
  recado: { eyebrow: 'painel do cliente', did: 'mandou um recado' },
  briefing: { eyebrow: 'briefing', did: 'respondeu o briefing' },
  aprovacao: { eyebrow: 'proposta aprovada', did: 'aprovou a proposta' },
  visualizou: { eyebrow: 'proposta', did: 'abriu a sua proposta' },
  pedido: { eyebrow: 'pedido de orçamento', did: 'pediu um orçamento pela sua página' },
  dados: { eyebrow: 'dados para contrato', did: 'mandou os dados do contrato' },
  imagens: { eyebrow: 'imagens', did: 'respondeu sobre as imagens' },
  avaliacao: { eyebrow: 'avaliação', did: 'avaliou o seu trabalho' },
  pagamento: { eyebrow: 'pagamento', did: 'avisou que pagou o sinal' },
  abriu: { eyebrow: 'link aberto', did: 'abriu o link' }, // painel ou avaliação: só registra (sem e-mail)
  email: { eyebrow: 'painel do cliente', did: 'cadastrou o e-mail para receber as atualizações' },
}
const clientEventMail = (s: Sub, kind: string, client: string, title: string, text: string, link = '', parcela = false): Mail => {
  // parcela: o "já paguei" do painel (o do sinal vem da proposta)
  const k = parcela ? { eyebrow: 'pagamento', did: 'avisou que pagou' } : CLIENT_KIND[kind] ?? CLIENT_KIND.recado
  return {
    subject: `${client || 'Seu cliente'} ${k.did}${title ? `: ${title}` : ''}`,
    html: layout({
      eyebrow: k.eyebrow,
      title: `${esc(client || 'Seu cliente')} ${k.did}`,
      text: `<p style="margin:0 0 12px;">Oi${first(s.name) ? `, ${esc(first(s.name))}` : ''}! ${title ? `<b>${esc(title)}</b>` : ''}</p>${text.trim() ? quote(rich(text.slice(0, 2000))) : ''}<p style="margin:12px 0 0;">Abra a planê: já está na central de avisos e na ficha do cliente${kind === 'assinatura' ? ', com a assinatura registrada no contrato' : kind === 'aprovacao' ? '. No orçamento, toque em fechar para criar a demanda e lançar os pagamentos' : kind === 'visualizou' ? '. Bom momento para mandar uma mensagem: ela acabou de ver' : kind === 'pedido' ? '. O rascunho do orçamento já está pronto, com o cliente e os serviços' : kind === 'imagens' ? '. Os pontos marcados já estão na demanda, em cima da imagem' : kind === 'avaliacao' ? '. Ela já está na demanda: é só aprovar para aparecer no seu portfólio' : parcela ? '. Confira o Pix no banco e toque em <b>confirmar</b>: com tudo pago, o link dos arquivos finais é liberado sozinho no painel' : kind === 'pagamento' ? '. Confira o Pix no banco e, no orçamento, toque em confirmar: a demanda é criada com o sinal pago' : ''}.</p>`,
      button: kind === 'assinatura' && link ? 'ver o contrato assinado' : 'abrir a planê',
      url: kind === 'assinatura' && link ? link : `${SITE}#/${parcela ? 'projetos' : kind === 'aprovacao' || kind === 'visualizou' || kind === 'pedido' || kind === 'pagamento' ? 'orcamentos' : kind === 'imagens' || kind === 'avaliacao' ? 'projetos' : 'clientes'}`,
    }),
  }
}
/* avaliação nova: as estrelas, o texto, a sugestão (só a profissional vê) e o botão para decidir o portfólio */
const ratingMail = (s: Sub, p: { cliente: string; titulo: string; texto: string; code: string }): Mail => {
  let fb: { stars?: number; pode?: boolean; m?: string; role?: string } = {}
  try {
    fb = JSON.parse(p.code || '{}')
  } catch {
    /* sem detalhes */
  }
  const n = Math.max(1, Math.min(5, Number(fb.stars) || 5))
  const estrelas = '★'.repeat(n) + '☆'.repeat(5 - n)
  const quem = p.cliente || 'Seu cliente'
  return {
    subject: `${estrelas} ${quem} avaliou o seu trabalho`,
    html: layout({
      eyebrow: 'avaliação nova',
      title: `${esc(quem)} avaliou o seu trabalho`,
      text: `<p style="margin:0 0 6px;font-size:26px;letter-spacing:4px;color:#c9a39a;">${estrelas}</p>${p.titulo ? `<p style="margin:0 0 12px;color:#8b939a;">${esc(p.titulo)}${fb.role ? ` · ${esc(fb.role)}` : ''}</p>` : ''}${p.texto.trim() ? quote(rich(p.texto.slice(0, 2000))) : ''}${(fb.m ?? '').trim() ? `<p style="margin:14px 0 4px;font-size:12px;color:#8b939a;">sugestão de melhoria · só você vê</p>${quote(rich(String(fb.m).slice(0, 1200)))}` : ''}<p style="margin:14px 0 0;">${fb.pode === false ? 'O cliente preferiu não mostrar publicamente: ela fica só para você.' : 'Ela está esperando a sua decisão na planê: mostrar no portfólio ou deixar só pra você.'}</p>`,
      button: fb.pode === false ? 'ver na planê' : 'decidir o portfólio',
      url: `${SITE}#/avaliacoes`,
    }),
  }
}
const clientCopyMail = (kind: string, studio: string, title: string, link = '', termos = ''): Mail => ({
  subject: kind === 'assinatura' ? `Cópia: você assinou "${title}"` : kind === 'aprovacao' ? `Você aprovou: ${title}` : `Recebemos: ${title || 'sua mensagem'}`,
  html: layout({
    eyebrow: CLIENT_KIND[kind]?.eyebrow ?? 'aviso',
    title: kind === 'assinatura' ? 'Contrato assinado' : kind === 'aprovacao' ? 'Proposta aprovada' : 'Recebido!',
    text:
      kind === 'assinatura'
        ? `<p style="margin:0 0 12px;">Sua assinatura de <b>${esc(title)}</b> foi registrada e ${esc(studio || 'o profissional')} já foi avisado(a).</p><p style="margin:0;">${link ? 'Abaixo está a sua cópia do contrato assinado pelas duas partes, com o certificado de assinatura. Dá para salvar em PDF.' : `Guarde este e-mail como comprovante. A via assinada, com o certificado de assinatura, fica disponível com ${esc(studio || 'o profissional')}.`}</p>`
        : kind === 'aprovacao' && termos
          ? `<p style="margin:0 0 12px;">Você aprovou <b>${esc(title)}</b> e aceitou os termos do serviço abaixo. ${esc(studio || 'O profissional')} já foi avisado(a). Guarde este e-mail: é a sua cópia do combinado.</p>${termos.split('\n').filter((l) => l.trim()).map((l) => `<p style="margin:0 0 8px;font-size:14px;">${esc(l)}</p>`).join('')}`
          : `<p style="margin:0;">${esc(studio || 'O profissional')} recebeu ${esc(title || 'sua mensagem')} e já foi avisado(a).</p>`,
    ...(kind === 'assinatura' && link ? { button: 'ver o contrato assinado', url: link } : {}),
  }),
})


/* ---------- painel do cliente: e-mails das atualizações importantes (vão em nome da profissional) ---------- */
const brlPn = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const pnMail = (eyebrow: string, title: string, subject: string, body: string, button: string) => (studio: string, nome: string, titulo: string, _v: number, link: string): Mail => ({
  subject: `${subject}${titulo ? ` · ${titulo}` : ''}`,
  html: layout({ eyebrow, title, text: `<p style="margin:0 0 12px;">Oi${first(nome) ? `, ${esc(first(nome))}` : ''}!</p><p style="margin:0;">${body.replace('{projeto}', `<b>${esc(titulo || 'seu projeto')}</b>`).replace('{quem}', esc(studio || 'a profissional'))}</p>`, button, url: link, small: 'Você recebe este e-mail porque cadastrou o seu e-mail no painel do projeto. Para responder, é só responder este e-mail.' }),
})
const PN_MAILS: Record<string, (studio: string, nome: string, titulo: string, valor: number, link: string) => Mail> = {
  sinal: pnMail('sinal recebido', 'Sinal recebido!', 'Sinal recebido', 'O sinal de {projeto} chegou, obrigada! Para começar, {quem} precisa das informações e dos arquivos do projeto (plantas, medidas e referências). Pode mandar pelo WhatsApp ou pelo painel.', 'abrir o meu painel'),
  previa: pnMail('prévia para aprovar', 'Tem prévia nova para você', 'Prévia para aprovar', 'A prévia de {projeto} já está no seu painel. Toque na imagem para marcar o que quer ajustar, ou aprove se estiver tudo certo. Demora no retorno e alterações podem mudar a data de entrega (fins de semana e feriados não contam).', 'ver a prévia'),
  saldo: (studio, nome, titulo, valor, link) => pnMail('pagamento final', 'Tudo aprovado! Falta só o pagamento', 'Falta só o pagamento para liberar os seus arquivos', `Você aprovou {projeto}. Falta o pagamento final:</p><p style="margin:14px 0;padding:16px;background:#f4ebe8;border-radius:12px;font-size:26px;font-weight:700;color:#3e4b57;text-align:center;">${esc(brlPn(valor))}</p><p style="margin:0 0 10px;">Assim que você pagar e {quem} confirmar, <b>o link dos arquivos finais aparece automaticamente no seu painel</b> e você recebe outro e-mail avisando.</p><p style="margin:0;">1. Pague pelo Pix no painel<br>2. Toque em <b>já paguei</b><br>3. Pagamento confirmado, arquivos liberados`, 'pagar com Pix no painel')(studio, nome, titulo, valor, link),
  entrega: pnMail('arquivos liberados', 'Seus arquivos estão liberados', 'Arquivos liberados', 'Os arquivos finais de {projeto} estão liberados no seu painel.', 'abrir os arquivos'),
  // último projeto entregue e o cliente nunca avaliou: só aí pede a avaliação
  'entrega-avaliar': pnMail('arquivos liberados', 'Seus arquivos estão liberados', 'Arquivos liberados', 'Os arquivos finais de {projeto} estão liberados no seu painel. Lá também dá para contar como foi a experiência: leva menos de um minuto e ajuda muito.', 'abrir os arquivos e avaliar'),
}

/* ---------- RDL Engenharia: e-mails da reserva da vistoria (identidade da RDL, remetente da planê) ---------- */
const RDL_EMAIL = 'roger.rdl76@yahoo.com.br'
const RDL_FROM = 'RDL Engenharia'
const brl = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const dBR = (iso?: string) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('/') : '')
type RdlRow = { id: string; token: string; criado: string; dados: Record<string, unknown>; status: Record<string, string>; cancelada: boolean; avisos?: Record<string, string>; contrato?: Record<string, unknown> }
// contrato assinado em PDF, para ir anexado (gerado aqui no servidor)
let logoRdl: string | null | undefined
async function anexoContrato(r: RdlRow): Promise<{ name: string; content: string }[]> {
  try {
    const k = (r.contrato ?? {}) as Record<string, unknown>
    if (!k.texto) return []
    if (logoRdl === undefined) {
      try {
        const res = await fetch(`${SITE}rdl/logo-email.png`)
        const u = new Uint8Array(await res.arrayBuffer())
        let bin = ''
        for (let i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode(...u.subarray(i, i + 0x8000))
        logoRdl = res.ok ? `data:image/png;base64,${btoa(bin)}` : null
      } catch {
        logoRdl = null
      }
    }
    const d = r.dados as Record<string, string>
    const content = await contratoPdf({ ...(k as Record<string, string>), id: r.id, texto: String(k.texto), versao: Number(k.versao ?? 1), pago: (r.status ?? {}).contratada } as never, logoRdl)
    const un = `${d.torre ? `T${d.torre} ` : ''}AP${d.apto}`
    return [{ name: `Contrato RDL ${un}.pdf`, content }]
  } catch (e) {
    console.error('pdf do contrato', e)
    return []
  }
}
const rdlSub = (id: string, email: string, name: string): Sub => ({ user_id: id, email, name, plan: '', status: '', trial_ends: '', blocked: false })
// deno-lint-ignore no-explicit-any
async function rdlCfg(db: any): Promise<RdlCfg> {
  let cfg: RdlCfg = { preco: 280, individual: 297, minimo: 10, revistoria: 150, periodo: 'entre dezembro de 2026 e março de 2027', pix: 'c01ef22d-c13e-4ffd-a9a2-e6e9af3e461a', pixNome: 'Rogério Francisco Vieira', pixBanco: 'Banco do Brasil', empreendimento: 'Condomínio San Levi (MRV)' }
  try {
    const f = await db.storage.from('agenda').download('7d1e0000-0000-4000-8000-00000000d1d1/reserva-vistoria.json')
    if (f.data) {
      const j = JSON.parse(await f.data.text())
      cfg = { ...cfg, ...j, pix: j.pix || cfg.pix, pixNome: !j.pixNome || j.pixNome === 'RDL Engenharia' ? 'Rogério Francisco Vieira' : j.pixNome, pixBanco: j.pixBanco || 'Banco do Brasil' }
    }
  } catch {
    /* usa o padrão */
  }
  return cfg
}
function rdlAbandono(nome: string, servicos: string) {
  const pn = esc(nome.split(' ')[0] || '')
  return {
    subject: 'Faltou só assinar · vistoria do San Levi',
    html: rdlLayout({
      eyebrow: 'faltou pouco',
      title: `${pn ? `${pn}, ` : ''}você parou bem no final`,
      text: `<p style="margin:0 0 12px;">Vimos que você começou a reserva${servicos ? ` (${esc(servicos)})` : ''} e não chegou a assinar. Seus dados ficaram salvos no aparelho que você usou.</p><p style="margin:0;">Ficou com alguma dúvida? É só responder este e-mail ou chamar no WhatsApp. ${'Quem reserva antes escolhe o horário antes.'}</p>`,
      button: 'Terminar a minha reserva',
      url: `${SITE}vistoria/#reservar`,
    }),
  } as Mail
}
type GrupoRow = { cancelada?: boolean; status?: Record<string, unknown>; dados?: Record<string, unknown> }
const noGrupo = (x: GrupoRow) => !x.cancelada && !(x.status ?? {}).cortesia && (x.dados as { servicos?: { vistoria?: boolean } } | undefined)?.servicos?.vistoria !== false
// deno-lint-ignore no-explicit-any
async function rdlGrupo(db: any) {
  const rows = ((await db.from('rdl_reservas').select('status,dados,cancelada').eq('cancelada', false)).data ?? []) as GrupoRow[]
  const g = rows.filter(noGrupo)
  return { grupo: g.length, pagos: g.filter((x) => !!(x.status ?? {}).sinal).length }
}
/** Grupo fechado: quando o mínimo paga o sinal (cláusula 4.3), cada morador do grupo recebe um e-mail garantindo o
 *  valor de grupo (uma vez só, avisos["grupo-fechado"]). Quem reserva depois já fica sabendo no e-mail da reserva. */
// deno-lint-ignore no-explicit-any
async function rdlGrupoFechado(db: any, cfg: RdlCfg) {
  const min = cfg.minimo ?? 10
  const { data } = await db.from('rdl_reservas').select('*').eq('cancelada', false)
  const rows = ((data ?? []) as RdlRow[]).filter((x) => noGrupo(x as unknown as GrupoRow))
  const pagos = rows.filter((x) => !!(x.status ?? {}).sinal).length
  if (pagos < min) return 0
  let n = 0
  for (const r of rows) {
    const av = r.avisos ?? {}
    if (av['grupo-fechado']) continue
    const to = String((r.dados as Record<string, string>).email ?? '').trim()
    try {
      if (isMail(to)) {
        await send(rdlSub(r.id, to, String((r.dados as Record<string, string>).nome ?? '')), rdlMails(r, cfg, rows.length, pagos)['grupo-fechado'], RDL_EMAIL, RDL_FROM)
        n++
      }
      await db.from('rdl_reservas').update({ avisos: { ...av, 'grupo-fechado': new Date().toISOString() } }).eq('id', r.id)
    } catch (e) {
      console.error(e)
    }
  }
  // aviso para a RDL, junto com o primeiro envio
  if (n) {
    const m = { subject: `Grupo fechado: ${pagos} sinais pagos · vistoria San Levi`, html: rdlLayout({ eyebrow: 'grupo fechado', title: `O grupo fechou com ${pagos} sinais`, text: `<p style="margin:0;">${n} ${n === 1 ? 'morador recebeu' : 'moradores receberam'} o e-mail garantindo o valor de grupo (${brl(cfg.preco)}). Quem reservar daqui em diante também paga ${brl(cfg.preco)}.</p>` }) } as Mail
    if (OWNER_EMAIL !== RDL_EMAIL) await send(rdlSub('grupo', OWNER_EMAIL, ''), m, RDL_EMAIL, RDL_FROM).catch((e) => console.error(e))
  }
  return n
}
/** Aviso diário da RDL: lembrete do sinal no 5º dia e e-mail de quem foi cancelado por falta de sinal. */
// deno-lint-ignore no-explicit-any
async function rdlDiario(db: any) {
  await db.rpc('rdl_expirar')
  const cfg = await rdlCfg(db)
  const { data } = await db.from('rdl_reservas').select('*').gte('criado', new Date(Date.now() - 30 * 864e5).toISOString())
  const rows = (data ?? []) as RdlRow[]
  const { grupo, pagos } = await rdlGrupo(db)
  let n = await rdlGrupoFechado(db, cfg)
  for (const r of rows) {
    const st = (r.status ?? {}) as Record<string, string>
    const av = r.avisos ?? {}
    const idade = (Date.now() - new Date(r.criado).getTime()) / 864e5
    const amanha = new Date(Date.now() + 864e5 - 3 * 36e5).toISOString().slice(0, 10)
    const cv = ((r.contrato ?? {}) as { versao?: number }).versao ?? 1
    // um aviso por vez, do mais importante para o menos
    const k = r.cancelada
      ? st.expirada ? 'expirada' : ''
      : !st.sinal && !st.cortesia && idade >= 6 ? 'ultimo'
      : !st.sinal && !st.cortesia && idade >= 5 ? 'lembrete-auto'
      : !st.sinal && !st.cortesia && idade >= 2 ? 'lembrete2'
      : st.data === amanha ? `vespera:${st.data}`
      : cv < 2 ? 'contratoNovo'
      : ''
    if (!k || av[k]) continue
    const to = String((r.dados as Record<string, string>).email ?? '').trim()
    if (!isMail(to)) continue
    const qual = k.startsWith('vespera') ? 'vespera' : k === 'lembrete-auto' ? 'lembrete' : k
    try {
      await send(rdlSub(r.id, to, String((r.dados as Record<string, string>).nome ?? '')), rdlMails(r, cfg, grupo, pagos)[qual], RDL_EMAIL, RDL_FROM)
      await db.from('rdl_reservas').update({ avisos: { ...av, [k]: new Date().toISOString() } }).eq('id', r.id)
      n++
    } catch (e) {
      console.error(e)
    }
  }
  // quem preencheu os dados e não assinou (há mais de 2 horas): um lembrete só
  const { data: leads } = await db.from('rdl_leads').select('*').is('avisado', null).lt('atualizado', new Date(Date.now() - 2 * 36e5).toISOString())
  for (const l of (leads ?? []) as { sessao: string; dados: Record<string, unknown> }[]) {
    const ld = l.dados as { nome?: string; email?: string; servicos?: { vistoria?: boolean; reforma?: boolean } }
    const to = String(ld.email ?? '').trim().toLowerCase()
    const assinou = rows.some((r) => String((r.dados as Record<string, string>).email ?? '').toLowerCase() === to)
    if (assinou || !isMail(to)) {
      await db.from('rdl_leads').update({ avisado: new Date().toISOString() }).eq('sessao', l.sessao)
      continue
    }
    try {
      const sv = ld.servicos ?? {}
      await send(rdlSub(l.sessao, to, String(ld.nome ?? '')), rdlAbandono(String(ld.nome ?? ''), [sv.vistoria !== false ? 'vistoria' : '', sv.reforma ? 'ART de reforma' : ''].filter(Boolean).join(' + ')), RDL_EMAIL, RDL_FROM)
      await db.from('rdl_leads').update({ avisado: new Date().toISOString() }).eq('sessao', l.sessao)
      n++
    } catch (e) {
      console.error(e)
    }
  }
  return n
}
function rdlLayout(o: { eyebrow: string; title: string; text: string; button?: string; url?: string; rows?: [string, string][] }) {
  const btn = o.button
    ? `<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:6px;"><tr><td style="border-radius:12px;background:#FF8216;"><a href="${o.url}" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:12px;">${esc(o.button)}</a></td></tr></table>`
    : ''
  const rows = o.rows?.length
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;background:#F1F2F6;border-radius:12px;">${o.rows
        .map(([k, v]) => `<tr><td style="padding:9px 14px;font-size:11px;letter-spacing:1.4px;color:#7A7F92;font-weight:600;white-space:nowrap;vertical-align:top;">${esc(k.toUpperCase())}</td><td style="padding:9px 14px;font-size:14px;color:#012C60;font-weight:600;">${esc(v)}</td></tr>`)
        .join('')}</table>`
    : ''
  return `<!doctype html><html lang="pt-BR"><body style="margin:0;padding:0;background:#FAF8F4;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#FAF8F4;padding:28px 12px;font-family:Poppins,Helvetica,Arial,sans-serif;color:#012C60;"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;">
<tr><td align="center" style="padding:0 0 18px;"><img src="${SITE}rdl/logo-email.png" width="190" alt="RDL Engenharia e Representações" style="display:block;width:190px;height:auto;"></td></tr>
<tr><td style="background:#ffffff;border:1px solid #E6E4DE;border-radius:18px;padding:32px 28px;">
<p style="margin:0 0 8px;font-size:11px;letter-spacing:2.6px;color:#FF8216;font-weight:600;">${esc(o.eyebrow.toUpperCase())}</p>
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.25;font-weight:700;color:#012C60;">${esc(o.title)}</h1>
<div style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#46506A;">${o.text}</div>
${rows}${btn}
</td></tr>
<tr><td style="padding:0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:16px;background:#012C60;border-top:4px solid #FF8216;border-radius:0 0 14px 14px;"><tr>
<td style="padding:14px 18px;font-size:12px;line-height:1.55;color:#ffffff;"><b style="font-size:13px;">Eng. Rogério Francisco Vieira</b><br><span style="color:#B8C4D6;">RDL Engenharia e Representações · CNPJ 48.624.017/0001-46</span></td>
<td style="padding:14px 18px;font-size:12px;line-height:1.55;color:#ffffff;text-align:right;white-space:nowrap;">(11) 9 7520-8296<br><span style="color:#B8C4D6;">${RDL_EMAIL}</span></td></tr></table></td></tr>
<tr><td style="padding:14px 8px 0;font-size:11.5px;line-height:1.6;color:#7A7F92;text-align:center;">Para falar com a RDL, é só responder este e-mail ou chamar no WhatsApp.</td></tr>
</table></td></tr></table></body></html>`
}
type RdlCfg = { preco: number; individual?: number; minimo?: number; revistoria: number; periodo: string; pix: string; pixNome?: string; pixBanco?: string; empreendimento: string }
/** Cupom exclusivo da loja planê.apê para quem pagou o sinal (igual a cupomRdl do site). */
const cupomRdl = (id: string) => `RDL${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`

function rdlMails(r: RdlRow, cfg: RdlCfg, grupo = 0, pagos = 0) {
  const d = r.dados as Record<string, string | boolean>
  const nome = String(d.nome ?? '')
  const pn = nome.split(' ')[0]
  const un = `${d.torre ? `torre ${d.torre}, ` : ''}apto ${d.apto}`
  const painel = `${SITE}#/vistoria/${r.id}.${r.token}`
  const fimPix = new Date(new Date(r.criado).getTime() + 7 * 864e5)
  const prazoPix = fimPix.getTime() > Date.now() ? fimPix.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : ''
  const svc = (d.servicos as unknown as { vistoria?: boolean; reforma?: boolean } | undefined) ?? {}
  const temVist = svc.vistoria !== false
  const temRef = !!svc.reforma
  // valores de quando a pessoa fechou (guardados na reserva); a tabela nova vale só para quem fechar depois
  const valRef = temRef ? Number(d.reformaEstimativa ?? (r.status as Record<string, { valor?: number }>)?.reforma?.valor ?? 290) : 0
  const precoV = Number(d.precoVistoria ?? cfg.preco)
  const metade = (temVist ? precoV / 2 : 0) + valRef / 2
  const servTxt = [temVist ? 'vistoria de entrega' : '', temRef ? 'ART de reforma' : ''].filter(Boolean).join(' + ')
  const emp = cfg.empreendimento.replace(/\s*\(.*\)/, '')
  const s = (r.status ?? {}) as Record<string, string> & { reforma?: Record<string, string | number> }
  const rf = s.reforma ?? {}
  const min = cfg.minimo ?? 10
  const ind = cfg.individual ?? 297
  const planta = String(d.planta ?? '')
  const base: [string, string][] = [['morador', nome], ['unidade', `${emp} · ${un}`], ...(planta ? [['planta', planta] as [string, string]] : []), ['reserva', `nº ${r.id.slice(0, 8).toUpperCase()}`]]
  // passou do mínimo: o morador não vê mais quantos são
  const grupoTxt = pagos >= min ? `O grupo já fechou: o valor de grupo (${brl(cfg.preco)}) está garantido para você também.` : grupo >= min ? `O grupo já completou ${min} reservas; o valor de grupo (${brl(cfg.preco)}) fica garantido quando as ${min} pagarem o sinal.` : `O grupo está com ${grupo} de ${min} reservas. Com ${min}, todos pagam ${brl(cfg.preco)}; se não chegar, a diferença para ${brl(ind)} entra no restante, no dia da vistoria.`
  return {
    reserva: {
      subject: `Contrato assinado: ${servTxt} · ${un}`,
      html: rdlLayout({
        eyebrow: 'reserva da vistoria',
        title: `Recebemos a sua reserva, ${pn}!`,
        text: `<p style="margin:0 0 12px;">O seu contrato (${esc(servTxt)}) foi assinado e está guardado no seu painel.</p><p style="margin:0;"><b>Para garantir</b>, falta o sinal de <b>${brl(metade)}</b>, em até 7 dias (sem o sinal, a reserva é cancelada sozinha)${cfg.pix ? `, no Pix <b>${esc(cfg.pix)}</b>` : ''}. Depois de pagar, toque em <b>Já paguei</b> no seu painel: o Rogério confere e confirma.</p>${temVist ? `<p style="margin:12px 0 0;">${grupoTxt}</p>` : ''}`,
        rows: [...base, ['serviços', servTxt], ['total', brl((temVist ? precoV : 0) + valRef)], ['agora no Pix', brl(metade)], ...(temVist ? ([['previsão da MRV', cfg.periodo], ['grupo', pagos >= min ? 'fechado' : `${Math.min(grupo, min)} de ${min} reservas`]] as [string, string][]) : []), ['revistoria', d.revistoria ? `combinada (${brl(cfg.revistoria)}, paga no dia)` : 'não, por enquanto']],
        button: 'Abrir o meu painel',
        url: painel,
      }),
    },
    sinal: {
      subject: `Pagamento recebido: o seu painel de acompanhamento · ${un}`,
      html: rdlLayout({
        eyebrow: 'pagamento recebido',
        title: temVist ? 'Vaga garantida! Acompanhe tudo pelo seu painel' : 'Tudo certo! Acompanhe pelo seu painel',
        text: `<p style="margin:0 0 12px;">Oi, ${esc(pn)}! Recebemos o seu pagamento${temVist ? ' e a sua vaga na agenda está garantida' : ''}. O contrato agora está assinado pelas duas partes.</p>
<p style="margin:0 0 8px;"><b style="color:#012C60;">O seu painel já está no ar.</b> É um link só seu, sem senha, que se atualiza sozinho. Nele você acompanha:</p>
<p style="margin:0 0 12px;">${[temVist ? '• a data e o horário da vistoria' : '', '• o contrato assinado e os pagamentos', temVist ? '• o laudo com fotos e a ART da vistoria, assim que ficarem prontos' : '', temRef ? '• a ART de reforma e o plano de reforma para o condomínio' : '', '• o chat de dúvidas direto com a RDL'].filter(Boolean).join('<br>')}</p>
${temVist ? `<p style="margin:0;">Quando a MRV liberar as datas (${esc(cfg.periodo)}), avise o Rogério <b>antes</b> de confirmar o horário com ela, para combinarem juntos.</p>` : ''}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:18px 0 0;border-collapse:separate;"><tr><td style="background:#012C60;border-radius:16px;padding:18px 20px;color:#ffffff;">
<span style="display:inline-block;background:#FF8216;color:#ffffff;font-size:11px;font-weight:700;letter-spacing:1.5px;padding:4px 10px;border-radius:99px;">PRESENTE EXCLUSIVO</span>
<p style="margin:10px 0 4px;font-size:21px;font-weight:700;line-height:1.2;color:#ffffff;">10% OFF na loja planê.apê</p>
<p style="margin:0 0 12px;font-size:13px;color:#D6E0EE;">Para quem garantiu a vistoria: planilha de obra, guia de medidas, marcenaria, pisos e mais.</p>
<p style="margin:0 0 12px;border:2px dashed #FF8216;border-radius:12px;padding:12px;text-align:center;font-size:24px;font-weight:700;letter-spacing:3px;color:#ffffff;">${cupomRdl(r.id)}</p>
<a href="${SITE}ape/?cupom=${cupomRdl(r.id)}" style="display:block;background:#FF8216;color:#ffffff;text-decoration:none;text-align:center;font-weight:700;font-size:14px;padding:12px;border-radius:10px;">Usar na loja</a>
<p style="margin:10px 0 0;font-size:11.5px;color:#B9C7DA;">Só seu e já ativado: tocando em "Usar na loja", o desconto entra sozinho no pagamento. Vale uma compra, em todos os arquivos.</p>
</td></tr></table>
<p style="margin:12px 0 0;font-size:13px;color:#7A7F92;">Dica: salve este e-mail ou adicione o painel à tela inicial do celular para achar fácil depois.</p>`,
        rows: [...base, ['pago', `${brl(metade)} em ${dBR(s.sinal)}`], ['restante', `${brl((temVist ? precoV : 0) + valRef - metade)}${temVist ? ' no dia da vistoria' : ' na entrega da ART'}`]],
        button: 'Abrir o meu painel',
        url: painel,
      }),
    },
    data: {
      subject: `Vistoria marcada: ${dBR(s.data)}${s.hora ? ` às ${s.hora}` : ''}`,
      html: rdlLayout({
        eyebrow: 'vistoria marcada',
        title: `${dBR(s.data)}${s.hora ? ` às ${s.hora}` : ''}`,
        text: `<p style="margin:0 0 12px;">Oi, ${esc(pn)}! A sua vistoria de entrega de chaves está marcada.</p><p style="margin:0;">• água e luz ligadas pela MRV<br>• você ou alguém de confiança acompanhando<br>• restante de <b>${brl(precoV + valRef - metade)}</b> no dia, por Pix</p>`,
        rows: [...base, ['data', `${dBR(s.data)}${s.hora ? ` às ${s.hora}` : ''}`]],
        button: 'Abrir o meu painel',
        url: painel,
      }),
    },
    laudo: {
      subject: `Laudo pronto: vistoria do ${un}`,
      html: rdlLayout({
        eyebrow: 'laudo e ART',
        title: 'O seu laudo está pronto',
        text: `<p style="margin:0 0 12px;">Oi, ${esc(pn)}! O laudo da vistoria, com fotos e a ART, está pronto.</p><p style="margin:0 0 12px;"><b>Antes de mandar para a MRV, leia e assine o laudo</b> pelo botão abaixo (leva 1 minuto, pelo celular). Depois, salve em PDF.</p><p style="margin:0;">Encaminhe para a MRV pelo atendimento deles e guarde o protocolo. Se quiser a revistoria depois dos reparos (${brl(cfg.revistoria)}), é só responder este e-mail.</p>`,
        rows: base,
        button: 'Ler e assinar o laudo',
        url: (r.status as Record<string, unknown>).laudoDados ? `${SITE}#/vistoria/laudo-${r.id}.${r.token}` : /^https?:\/\//.test(s.laudo ?? '') ? s.laudo : painel,
      }),
    },
    revistoria: {
      subject: `Revistoria marcada: ${dBR(s.revistoriaData)}`,
      html: rdlLayout({
        eyebrow: 'revistoria',
        title: `Revistoria em ${dBR(s.revistoriaData)}`,
        text: /9\.2 Valor garantido/.test(String(((r.contrato ?? {}) as { texto?: string }).texto ?? '')) ? `<p style="margin:0 0 12px;">Oi, ${esc(pn)}! A revistoria para conferir os reparos da MRV está marcada.</p><p style="margin:0;"><b>Para confirmar a data, pague ${brl(cfg.revistoria)} por Pix</b> (o valor que você garantiu na reserva). A chave e o Pix copia e cola estão no seu painel. Dá para remarcar uma vez, avisando com 48 horas.</p>` : `<p style="margin:0;">Oi, ${esc(pn)}! A revistoria para conferir os reparos da MRV está marcada. O valor de ${brl(cfg.revistoria)} é pago no dia.</p>`,
        rows: base,
        button: 'Abrir o meu painel',
        url: painel,
      }),
    },
    cancelada: {
      subject: `Reserva cancelada: vistoria do ${un}`,
      html: rdlLayout({ eyebrow: 'reserva', title: 'Reserva cancelada', text: `<p style="margin:0;">Oi, ${esc(pn)}. A reserva da vistoria do ${esc(un)} foi cancelada. Se tiver qualquer dúvida, é só responder este e-mail.</p>`, rows: base }),
    },
    endereco: {
      subject: `Falta corrigir seu endereço atual · vistoria do ${un}`,
      html: rdlLayout({
        eyebrow: 'seus dados',
        title: `${pn}, falta só corrigir seu endereço`,
        text: `<p style="margin:0 0 12px;">Na sua reserva, o endereço atual ficou como o do próprio San Levi (${esc(String(d.endereco ?? ''))}). Como o prédio ainda não foi entregue, precisamos do endereço onde você <b>mora hoje</b>.</p><p style="margin:0 0 8px;"><b>Por que isso é importante:</b></p><ul style="margin:0 0 12px;padding-left:20px;"><li style="margin-bottom:6px;"><b>ART da vistoria:</b> o registro no CREA-SP pede os dados do contratante, com o endereço de residência. Com o endereço errado, a ART não pode ser emitida.</li><li style="margin-bottom:6px;"><b>Recibos e documentos:</b> o laudo, os recibos e, se precisar, a nota fiscal saem com esse endereço.</li><li><b>Contato:</b> é por ele que a gente te encontra se precisar mandar algum documento até a entrega das chaves.</li></ul><p style="margin:0;">Leva menos de um minuto: toque no botão, coloque o CEP e o número, e pronto. Se preferir, é só responder este e-mail com o endereço completo (rua, número, complemento, bairro, cidade e CEP) que a gente atualiza para você.</p>`,
        rows: base,
        button: 'Corrigir meu endereço',
        url: `${SITE}#/vistoria/endereco-${r.id}.${r.token}`,
      }),
    },
    'laudo-assinado': {
      subject: `Laudo assinado: ${nome} · ${un}`,
      html: rdlLayout({ eyebrow: 'laudo assinado', title: `${pn} assinou o laudo`, text: `<p style="margin:0;">O laudo da vistoria foi assinado eletronicamente pelo(a) proprietário(a)${s.laudoAssinado ? ` em ${new Date(String((s.laudoAssinado as unknown as { em?: string }).em ?? '')).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })}` : ''}. Já está no painel dele(a), pronto para mandar à construtora.</p>`, rows: base, button: 'Ver o laudo', url: `${SITE}#/vistoria/laudo-${r.id}.${r.token}` }),
    },
    'endereco-ok': {
      subject: `Endereço atualizado: ${nome} · ${un}`,
      html: rdlLayout({ eyebrow: 'endereço atualizado', title: `${pn} corrigiu o endereço`, text: `<p style="margin:0;">Novo endereço atual: <b>${esc(String(d.endereco ?? ''))}</b>. Já está na reserva e na ficha do cliente.</p>`, rows: base }),
    },
    'grupo-fechado': {
      subject: `Grupo fechado: sua vistoria fica em ${brl(cfg.preco)} · ${un}`,
      html: rdlLayout({
        eyebrow: 'grupo fechado',
        title: `${pn}, o grupo fechou!`,
        text: `<p style="margin:0 0 12px;">${min} apartamentos do ${esc(emp)} já pagaram o sinal. Com isso, o valor de grupo está <b>garantido</b>: a sua vistoria fica em <b>${brl(precoV)}</b>, sem a diferença de ${brl(ind - cfg.preco)} do valor individual (cláusula 4.3).</p><p style="margin:0;">${s.sinal ? 'O seu sinal já está confirmado. O restante é pago no dia da vistoria, por Pix.' : `Para manter a sua vaga, falta o sinal de <b>${brl(metade)}</b>${prazoPix ? ` até <b>${prazoPix}</b>` : ''}. O Pix está no seu painel.`} Assim que a MRV liberar a agenda, combinamos a data com você.</p>`,
        rows: [...base, ['vistoria', `${brl(precoV)} (valor de grupo)`], ['grupo', 'fechado']],
        button: 'Abrir o meu painel',
        url: painel,
      }),
    },
    lembrete: {
      subject: `Lembrete: sinal da vistoria do ${un}`,
      html: rdlLayout({
        eyebrow: 'lembrete',
        title: 'Falta o sinal para garantir a vaga',
        text: `<p style="margin:0 0 12px;">Oi, ${esc(pn)}! A sua reserva está feita, mas a vaga só fica garantida com o sinal de <b>${brl(metade)}</b>${cfg.pix ? ` (Pix <b>${esc(cfg.pix)}</b>)` : ''}.</p><p style="margin:0;">O prazo é de 7 dias depois da assinatura. Sem o sinal, a reserva é cancelada sozinha, sem custo. Se já pagou, toque em <b>Já paguei</b> no seu painel.</p>`,
        rows: base,
        button: 'Abrir o meu painel',
        url: painel,
      }),
    },
    expirada: {
      subject: `Reserva cancelada por falta de sinal: ${un}`,
      html: rdlLayout({
        eyebrow: 'reserva',
        title: 'Sua reserva foi cancelada',
        text: `<p style="margin:0 0 12px;">Oi, ${esc(pn)}. Como o sinal não foi pago em 7 dias, a reserva da vistoria do ${esc(un)} foi cancelada automaticamente, sem nenhum custo.</p><p style="margin:0;">Se ainda quiser a vistoria, é só reservar de novo pelo link (enquanto houver vagas) ou responder este e-mail.</p>`,
        rows: base,
        button: 'Reservar de novo',
        url: `${SITE}vistoria/`,
      }),
    },
    contrato: {
      subject: `Sua cópia do contrato assinado · ${un}`,
      html: rdlLayout({
        eyebrow: 'contrato assinado',
        title: 'Sua cópia do contrato',
        text: `<p style="margin:0 0 12px;">Oi, ${esc(pn)}! Segue a sua cópia do contrato da ${temVist ? 'vistoria' : 'ART de reforma'}, <b>assinado por você e pela RDL Engenharia</b>.</p><p style="margin:0 0 12px;">O PDF traz o registro completo da assinatura eletrônica: data e hora, IP, aparelho e o código do documento, que garante que o texto é o mesmo que você assinou.</p><p style="margin:0;"><b>O PDF está anexado neste e-mail.</b> Guarde-o: o contrato também fica sempre no seu painel.</p>`,
        rows: base,
        button: 'Abrir o contrato (PDF)',
        url: `${SITE}#/vistoria/contrato-${r.id}.${r.token}`,
      }),
    },
    pix: {
      subject: `Chave Pix para garantir a sua vistoria · ${un}`,
      html: rdlLayout({
        eyebrow: 'chave pix',
        title: 'Aqui está a chave Pix da RDL',
        text: `<p style="margin:0 0 12px;">Oi, ${esc(pn)}! Como combinado, segue a chave Pix para o pagamento de <b>${brl(metade)}</b> que garante a sua ${temVist ? 'vistoria' : 'ART de reforma'}${prazoPix ? `, até <b>${prazoPix}</b>` : ''}.</p>
<div style="margin:0 0 14px;padding:14px 16px;border-radius:12px;background:#F1F4F9;border:1px solid #DCE3EE;"><div style="font-size:11px;letter-spacing:1.5px;color:#7A7F92;font-weight:600;">CHAVE PIX ALEATÓRIA</div><div style="font-size:16px;font-weight:700;color:#012C60;word-break:break-all;margin-top:4px;">${esc(cfg.pix)}</div><div style="font-size:13px;color:#46506A;margin-top:8px;">${esc(cfg.pixNome ?? '')} · ${esc(cfg.pixBanco ?? '')}</div></div>
<p style="margin:0 0 8px;">No app do banco: <b>Pix → Pagar → Chave</b>, cole a chave e digite ${brl(metade)}. Se preferir, o seu painel tem o <b>Pix copia e cola</b>, que já vem com o valor.</p>
<p style="margin:0;">Depois de pagar, toque em <b>Já paguei</b> no painel. O Rogério confere e confirma, e você recebe o e-mail com tudo para acompanhar.</p>`,
        rows: [...base, ['valor', brl(metade)]],
        button: 'Abrir o meu painel',
        url: painel,
      }),
    },
    pago: {
      subject: `Conferir pagamento: ${nome} · ${un}`,
      html: rdlLayout({
        eyebrow: 'pagamento informado',
        title: `${nome} marcou que pagou`,
        text: `<p style="margin:0 0 12px;">O morador tocou em <b>Já paguei</b> no painel. Confira no extrato se o Pix de <b>${brl(metade)}</b> entrou${cfg.pix ? ` na chave ${esc(cfg.pix)}` : ''}.</p><p style="margin:0;">Se entrou, abra <b>vistorias</b> no sistema da RDL e toque em <b>sinal recebido</b>: o contrato fica assinado pelas duas partes e ele recebe o e-mail com o painel.</p>`,
        rows: [...base, ['valor', brl(metade)], ['WhatsApp', String(d.tel ?? '')]],
        button: 'Abrir o sistema da RDL',
        url: `${SITE}rdl/#reservas`,
      }),
    },
    'reforma-pedido': {
      subject: `Pedido de ART de reforma: ${nome} · ${un}`,
      html: rdlLayout({
        eyebrow: 'ART de reforma',
        title: `${nome} pediu orçamento de ART de reforma`,
        text: `<p style="margin:0 0 12px;">O que vai fazer na reforma:</p><p style="margin:0;padding:12px 14px;background:#FFF1E4;border-radius:10px;color:#012C60;">${esc(String(rf.pedido ?? ''))}</p><p style="margin:12px 0 0;">Para responder, abra <b>vistorias</b> no sistema da RDL, coloque o escopo, o valor e o prazo e envie. O morador aprova pelo painel.</p>`,
        rows: [...base, ['WhatsApp', String(d.tel ?? '')]],
        button: 'Abrir o sistema da RDL',
        url: `${SITE}rdl/`,
      }),
    },
    'reforma-orcamento': {
      subject: `Orçamento da ART de reforma: ${un}`,
      html: rdlLayout({
        eyebrow: 'ART de reforma',
        title: 'Seu orçamento chegou',
        text: `<p style="margin:0 0 12px;">Oi, ${esc(pn)}! O Rogério analisou o seu pedido de ART de reforma.</p><p style="margin:0;">Para contratar, é só abrir o painel e tocar em <b>Aprovar orçamento</b>.</p>`,
        rows: [...base, ['o que cobre', String(rf.escopo ?? '')], ['valor', brl(Number(rf.valor ?? 0))], ...(rf.prazo ? [['prazo', String(rf.prazo)] as [string, string]] : [])],
        button: 'Ver e aprovar no painel',
        url: painel,
      }),
    },
    'reforma-aprovada': {
      subject: `ART de reforma aprovada: ${nome} · ${un}`,
      html: rdlLayout({
        eyebrow: 'ART de reforma',
        title: 'Orçamento aprovado',
        text: `<p style="margin:0;">${esc(nome)} aprovou o orçamento da ART de reforma pelo painel (${brl(Number(rf.valor ?? 0))}). O próximo passo é receber as informações da obra e combinar o pagamento.</p>`,
        rows: [...base, ['valor', brl(Number(rf.valor ?? 0))], ['WhatsApp', String(d.tel ?? '')]],
        button: 'Abrir o sistema da RDL',
        url: `${SITE}rdl/`,
      }),
    },
    lembrete2: {
      subject: `Sua reserva está quase garantida · ${un}`,
      html: rdlLayout({
        eyebrow: 'falta pouco',
        title: `${esc(pn)}, falta só o Pix`,
        text: `<p style="margin:0 0 12px;">O seu contrato já está assinado. Para garantir ${temVist ? 'a sua vaga na agenda' : 'a sua ART de reforma'}, falta o pagamento de <b>${brl(metade)}</b>${cfg.pix ? ` no Pix <b>${esc(cfg.pix)}</b>` : ''}.</p><p style="margin:0;">Você tem até 7 dias depois da assinatura. ${temVist ? 'Lembrando: os horários seguem a ordem de pagamento.' : ''}</p>`,
        rows: base,
        button: 'Ver o Pix no meu painel',
        url: painel,
      }),
    },
    ultimo: {
      subject: `Último dia para garantir: ${un}`,
      html: rdlLayout({
        eyebrow: 'último dia',
        title: 'Hoje é o último dia do prazo',
        text: `<p style="margin:0 0 12px;">Oi, ${esc(pn)}! O prazo para o pagamento de <b>${brl(metade)}</b> termina hoje. Depois disso, a reserva é cancelada sozinha, sem custo.</p><p style="margin:0;">Se já pagou, toque em <b>Já paguei</b> no seu painel.</p>`,
        rows: base,
        button: 'Pagar pelo meu painel',
        url: painel,
      }),
    },
    vespera: {
      subject: `Amanhã é a sua vistoria${s.hora ? ` às ${s.hora}` : ''}`,
      html: rdlLayout({
        eyebrow: 'lembrete da vistoria',
        title: `Amanhã${s.hora ? `, às ${s.hora}` : ''}`,
        text: `<p style="margin:0 0 12px;">Oi, ${esc(pn)}! Amanhã é a vistoria de entrega do seu apê. Para dar tudo certo:</p><p style="margin:0;">• confirme com a MRV que água e luz estarão ligadas<br>• você ou alguém de confiança acompanha a vistoria<br>• leve o restante de <b>${brl(precoV / 2)}</b> (Pix)<br>• se tiver a planta e o manual do proprietário, leve também</p>`,
        rows: [...base, ['data', `${dBR(s.data)}${s.hora ? ` às ${s.hora}` : ''}`]],
        button: 'Abrir o meu painel',
        url: painel,
      }),
    },
    contratoNovo: {
      subject: 'Atualizamos o seu contrato da vistoria',
      html: rdlLayout({
        eyebrow: 'contrato atualizado',
        title: `${esc(pn)}, temos uma versão nova do contrato`,
        text: `<p style="margin:0 0 12px;">Deixamos as condições mais claras (prazo do pagamento, grupo de 10, revistoria) e agora dá para incluir a <b>ART de reforma</b> no mesmo contrato, se você for fazer obra no apê.</p><p style="margin:0;">É só abrir o painel, ler e assinar a nova versão. Leva um minuto.</p>`,
        rows: base,
        button: 'Ver e assinar o contrato novo',
        url: painel,
      }),
    },
    rdl: {
      subject: `Nova reserva: ${nome} · ${un}`,
      html: rdlLayout({
        eyebrow: 'nova reserva pelo link',
        title: `${nome} assinou: ${servTxt}`,
        text: `<p style="margin:0;">O contrato foi assinado no link. Falta o pagamento de <b>${brl(metade)}</b> no Pix. Os dados completos, o contrato e as mensagens prontas estão em <b>vistorias</b>, no sistema da RDL.</p>`,
        rows: [...base, ['WhatsApp', String(d.tel ?? '')], ['e-mail', String(d.email ?? '')], ['revistoria', d.revistoria ? 'combinada' : 'não']],
        button: 'Abrir o sistema da RDL',
        url: `${SITE}rdl/`,
      }),
    },
  } as Record<string, Mail>
}

async function send(to: Sub, mail: Mail, replyTo?: string, fromName?: string) {
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': env('BREVO_API_KEY'), 'Content-Type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { ...SENDER, ...(fromName ? { name: fromName.slice(0, 60) } : {}) }, replyTo: { email: replyTo && isMail(replyTo.trim()) ? replyTo.trim() : REPLY_TO, name: fromName || SENDER.name }, to: [{ email: to.email, name: to.name || undefined }], subject: mail.subject, htmlContent: mail.html, ...(mail.attachment?.length ? { attachment: mail.attachment } : {}) }),
  })
  if (!r.ok) throw new Error(`Brevo ${r.status}: ${await r.text()}`)
}

/* ---------- quem pode entrar no painel do cliente ---------- */
const assinar = async (t: string) => {
  const seg = env('PAINEL_SEGREDO') || env('SUPABASE_SERVICE_ROLE_KEY')
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(seg), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const b = new Uint8Array(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(t)))
  return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
/** E-mail confirmado neste aparelho para este painel (vazio: aparelho não confirmado, vencido ou de outro painel). */
async function emailDoAparelho(u: string, id: string, aparelho: string): Promise<string> {
  const [m64, exp, sig, extra] = aparelho.split('.')
  if (!m64 || !exp || !sig || extra !== undefined || m64 === 'teste') return ''
  try {
    const m = atob(m64.replace(/-/g, '+').replace(/_/g, '/'))
    return m && Number(exp) > Date.now() && sig === (await assinar(`ap|${u}|${id}|${m}|${exp}`)) ? m : ''
  } catch {
    return ''
  }
}
/** O e-mail da ficha, os liberados pela dona e, em ficha sem e-mail, o primeiro confirmado. */
// deno-lint-ignore no-explicit-any
async function acessoDoPainel(db: any, u: string, id: string) {
  type Cli = { email?: string; panel?: { token?: string; acessos?: string[]; semAcesso?: string[] } }
  const { data: ws } = await db.from('workspace').select('clients:data->clients').eq('user_id', u).maybeSingle()
  const cli = ((ws as { clients?: Cli[] } | null)?.clients ?? []).find((c) => c?.panel?.token === id)
  const low = (x: unknown) => String(x ?? '').trim().toLowerCase()
  const ficha = low(cli?.email)
  const liberados = (cli?.panel?.acessos ?? []).map(low)
  const removidos = (cli?.panel?.semAcesso ?? []).map(low)
  const primeiro = async () => {
    const { data: l } = await db.from('email_log').select('ref, sent_at').eq('user_id', u).eq('kind', 'pn-primeiro').like('ref', `${id}|%`).order('sent_at', { ascending: true }).limit(1)
    return String((l as { ref: string }[] | null)?.[0]?.ref ?? '').split('|')[1] ?? ''
  }
  const pode = async (m: string) => {
    if (!m || removidos.includes(m)) return false
    if (m === ficha || liberados.includes(m)) return true
    if (ficha) return false
    const p1 = await primeiro()
    return !p1 || p1 === m
  }
  /** Já confirmado antes (não vale "ninguém entrou ainda"). */
  const confirmado = async (m: string) => !!m && !removidos.includes(m) && (m === ficha || liberados.includes(m) || (!ficha && (await primeiro()) === m))
  return { ficha, liberados, removidos, pode, confirmado }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'))
  // nomes e preços dos planos como estão no painel (planos)
  const cfg = (await db.from('platform_settings').select('data').eq('id', 1).maybeSingle()).data?.data as { plans?: Record<string, { name?: string; price?: number }> } | undefined
  for (const [id, p] of Object.entries(cfg?.plans ?? {})) if (PRICES[id]) PRICES[id] = { name: p.name || PRICES[id].name, price: p.price || PRICES[id].price }
  const body = await req.json().catch(() => ({}))
  const tipo = String(body.tipo ?? '')

  // quem está pedindo: o agendamento (senha própria) ou uma pessoa logada
  const cron = !!env('CRON_SECRET') && req.headers.get('x-cron-secret') === env('CRON_SECRET')
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  const { data: who } = token ? await db.auth.getUser(token) : { data: { user: null } }
  const uid = who?.user?.id ?? null
  const isOwner = uid ? !!(await db.from('admins').select('user_id').eq('user_id', uid).maybeSingle()).data : false

  // manda uma vez só: grava antes de enviar (se já existe, não manda de novo)
  // último erro do envio (Brevo recusou, chave errada…): volta na resposta para a dona ver
  let lastError = ''
  const once = async (s: Sub, kind: string, ref: string, mail: Mail) => {
    const { error } = await db.from('email_log').insert({ user_id: s.user_id, kind, ref })
    if (error) return false // já enviado
    try {
      await send(s, mail)
      return true
    } catch (e) {
      await db.from('email_log').delete().match({ user_id: s.user_id, kind, ref }) // falhou: tenta de novo na próxima
      console.error(e)
      lastError = String(e instanceof Error ? e.message : e).slice(0, 240)
      return false
    }
  }
  const result = (ok: boolean) => (ok ? { ok: true } : lastError ? { ok: false, erro: lastError } : { ok: false })
  const subOf = async (id: string) => (await db.from('subscriptions').select('*').eq('user_id', id).maybeSingle()).data as Sub | null

  if (tipo === 'boas-vindas') {
    if (!uid) return json({ erro: 'entre na conta' }, 401)
    const s = await subOf(uid)
    if (!s?.email) return json({ ok: false })
    return json(result(await once(s, 'boas-vindas', '1', MAILS['boas-vindas'](s))))
  }

  if (tipo === 'ativada') {
    if (!isOwner) return json({ erro: 'só a dona' }, 403)
    const s = await subOf(String(body.userId ?? ''))
    if (!s?.email) return json({ ok: false })
    return json(result(await once(s, 'ativada', new Date().toISOString().slice(0, 10), MAILS.ativada(s))))
  }

  if (tipo === 'novidade') {
    if (!isOwner) return json({ erro: 'só a dona' }, 403)
    const title = String(body.title ?? '').slice(0, 120)
    const text = String(body.text ?? '').slice(0, 3000)
    if (!title || !text) return json({ erro: 'escreva o título e o texto' }, 400)
    const { data } = await db.from('subscriptions').select('*').neq('status', 'cancelada').eq('blocked', false)
    let n = 0
    for (const s of (data ?? []) as Sub[]) if (s.email && (await once(s, 'novidade', title, MAILS.novidade(s, title, text)))) n++
    return json({ ok: true, enviados: n })
  }

  if (tipo === 'campanha') {
    if (!isOwner) return json({ erro: 'só a dona' }, 403)
    const o = {
      subject: String(body.subject ?? '').slice(0, 150),
      eyebrow: String(body.eyebrow ?? '').slice(0, 40),
      title: String(body.title ?? '').slice(0, 150),
      text: String(body.text ?? '').slice(0, 5000),
      button: String(body.button ?? '').slice(0, 40),
      url: /^https:\/\//.test(String(body.url ?? '')) ? String(body.url) : SITE,
    }
    if (!o.subject || !o.title || !o.text) return json({ erro: 'escreva o assunto, o título e o texto' }, 400)
    // teste: só para a dona, quantas vezes quiser
    if (body.teste) {
      try {
        const me: Sub = { user_id: uid!, email: OWNER_EMAIL, name: 'Laís', plan: 'estudio', status: 'ativa', trial_ends: '', blocked: false }
        await send(me, campanha(me, o))
        return json({ ok: true, enviados: 1 })
      } catch (e) {
        return json({ ok: false, erro: String(e instanceof Error ? e.message : e).slice(0, 240) })
      }
    }
    const para = String(body.para ?? 'todos')
    const status = para === 'teste' ? ['trial'] : para === 'assinantes' ? ['ativa', 'atrasada'] : para === 'saiu' ? ['cancelada'] : ['trial', 'ativa', 'atrasada']
    let q = db.from('subscriptions').select('*').in('status', status)
    if (para !== 'saiu') q = q.eq('blocked', false)
    const { data } = await q
    // mesmo e-mail não vai duas vezes para a mesma pessoa no mesmo dia
    const ref = `${o.subject} · ${new Date().toISOString().slice(0, 10)}`
    let n = 0
    for (const s of (data ?? []) as Sub[]) if (s.email && (await once(s, 'campanha', ref, campanha(s, o)))) n++
    return json(lastError && !n ? { ok: false, erro: lastError } : { ok: true, enviados: n })
  }

  // janela de 30 minutos: várias mensagens seguidas viram um e-mail só
  const slot = () => String(Math.floor(Date.now() / 1_800_000))
  const owner = (s: Sub): Sub => ({ ...s, user_id: s.user_id, email: OWNER_EMAIL, name: 'Laís' })

  if (tipo === 'mensagem') {
    if (!uid) return json({ erro: 'entre na conta' }, 401)
    if (isOwner) return json({ ok: false })
    const s = await subOf(uid)
    if (!s) return json({ ok: false })
    const text = String(body.text ?? '')
    return json(result(await once(owner(s), 'dona-mensagem', slot(), OWNER_MAILS.mensagem(s, text))))
  }

  if (tipo === 'sugestao') {
    if (!uid) return json({ erro: 'entre na conta' }, 401)
    const s = await subOf(uid)
    if (!s) return json({ ok: false })
    const title = String(body.title ?? '').slice(0, 140)
    if (!title) return json({ ok: false })
    return json(result(await once(owner(s), 'dona-sugestao', title, OWNER_MAILS.sugestao(s, title, String(body.text ?? '')))))
  }

  if (tipo === 'resposta') {
    if (!isOwner) return json({ erro: 'só a dona' }, 403)
    const s = await subOf(String(body.userId ?? ''))
    if (!s?.email) return json({ ok: false })
    // usando o sistema agora (visto nos últimos 3 min): já vê a resposta na tela
    const seen = Date.parse(String((s as Sub & { last_seen?: string }).last_seen ?? ''))
    if (seen && Date.now() - seen < 3 * 60_000) return json({ ok: false, motivo: 'online' })
    return json(result(await once(s, 'resposta', slot(), CLIENT_MAILS.resposta(s, String(body.text ?? '')))))
  }

  if (tipo === 'sugestao-atualizada') {
    if (!isOwner) return json({ erro: 'só a dona' }, 403)
    const { data: sg } = await db.from('suggestions').select('*').eq('id', String(body.id ?? '')).maybeSingle()
    if (!sg) return json({ ok: false })
    const s = await subOf(String(sg.user_id))
    if (!s?.email) return json({ ok: false })
    // um e-mail por situação nova (se só editar o texto da resposta, não manda de novo)
    return json(result(await once(s, 'sugestao', `${sg.id}:${sg.status}:${String(sg.reply ?? '').length > 0}`, CLIENT_MAILS.sugestao(s, String(sg.title ?? ''), String(sg.status ?? ''), String(sg.reply ?? '')))))
  }

  if (tipo === 'briefing') {
    // chamado pela página pública (sem login): só avisa de um briefing respondido há pouco
    const { data: b } = await db.from('briefing_links').select('*').eq('id', String(body.id ?? '')).maybeSingle()
    if (!b?.answered_at || Date.now() - Date.parse(b.answered_at) > 2 * 3_600_000) return json({ ok: false })
    const s = await subOf(String(b.user_id))
    if (!s?.email) return json({ ok: false })
    const p = (b.payload ?? {}) as { clientName?: string; title?: string; kind?: string }
    if (p.kind === 'dados') return json(result(await once(s, 'dados', String(b.id), dataMail(s, String(p.clientName ?? '')))))
    return json(result(await once(s, 'briefing', String(b.id), briefingMail(s, String(p.clientName ?? ''), String(p.title ?? 'briefing')))))
  }

  if (tipo === 'apagar-conta') {
    // só a dona: exclui de vez a conta de um assinante (login, assinatura, dados e arquivos). Nunca a conta de uma dona.
    if (!isOwner) return json({ ok: false, erro: 'sem permissão' }, 403)
    const target = String(body.userId ?? '')
    if (!isUuid(target) || target === uid) return json({ ok: false, erro: 'conta inválida' }, 400)
    if ((await db.from('admins').select('user_id').eq('user_id', target).maybeSingle()).data) return json({ ok: false, erro: 'conta de dona' }, 400)
    // todos os arquivos da conta: links e fotos (agenda), painéis dos clientes, fotos de obra e anexos dos briefings
    const esvaziar = async (bucket: string, pasta: string, nivel = 0): Promise<void> => {
      const st = db.storage.from(bucket)
      for (let i = 0; i < 50; i++) {
        const { data: files } = await st.list(pasta, { limit: 1000 })
        if (!files?.length) return
        const subs = files.filter((f) => !f.id)
        if (nivel < 4) for (const f of subs) await esvaziar(bucket, `${pasta}/${f.name}`, nivel + 1)
        const arqs = files.filter((f) => f.id).map((f) => `${pasta}/${f.name}`)
        if (arqs.length) await st.remove(arqs)
        if (files.length < 1000 || !arqs.length) return
      }
    }
    for (const b of ['agenda', 'paineis', 'obra']) await esvaziar(b, target)
    const { data: bfs } = await db.from('briefing_links').select('id').eq('user_id', target)
    for (const b of (bfs ?? []) as { id: string }[]) await esvaziar('briefing-anexos', b.id)
    // o resto sai junto com o login (tabelas ligadas à conta apagam em cascata); o que não tiver cascata, sai antes
    for (const t of ['workspace', 'workspace_history', 'briefing_links', 'portal_links', 'subscriber_admin', 'billing_info', 'usage_stats', 'client_events', 'access_log', 'email_log', 'support_messages', 'suggestions', 'feedbacks', 'subscriptions']) {
      await db.from(t).delete().eq(t === 'support_messages' ? 'client_id' : 'user_id', target).then(
        () => undefined,
        () => undefined,
      )
    }
    const { error } = await db.auth.admin.deleteUser(target)
    if (error) return json({ ok: false, erro: error.message }, 500)
    return json({ ok: true })
  }



  if (tipo === 'rdl-chat') {
    // chat de dúvidas da vistoria. evento "morador": mensagem nova pelo link (avisa a Laís por e-mail, no máximo
    // 1 a cada 10 min por conversa). evento "rdl": a RDL respondeu no sistema (avisa o morador por e-mail).
    const evento = String(body.evento ?? '')
    const cid = String(body.conversa ?? '')
    if (!/^[0-9a-f-]{36}$/i.test(cid) || !['morador', 'rdl'].includes(evento)) return json({ ok: false }, 400)
    const { data: conv } = await db.from('rdl_conversas').select('*').eq('id', cid).maybeSingle()
    const c = conv as { id: string; token: string; nome: string; contato: string; reserva: string | null; avisado: string | null } | null
    if (!c) return json({ ok: false }, 404)
    if (evento === 'morador' && String(body.token ?? '') !== c.token) return json({ ok: false }, 403)
    if (evento === 'rdl' && !isOwner && String(who?.user?.email ?? '').toLowerCase() !== RDL_EMAIL) return json({ ok: false }, 403)
    const { data: msgs } = await db.from('rdl_mensagens').select('autor, texto, criado').eq('conversa', cid).order('criado', { ascending: false }).limit(6)
    const ult = ((msgs ?? []) as { autor: string; texto: string; criado: string }[]).reverse()
    let res: RdlRow | null = null
    if (c.reserva) res = ((await db.from('rdl_reservas').select('*').eq('id', c.reserva).maybeSingle()).data as RdlRow | null) ?? null
    const rd = (res?.dados ?? {}) as Record<string, string>
    const quem = c.nome || rd.nome || 'Morador'
    const un = res ? `${rd.torre ? `torre ${rd.torre}, ` : ''}apto ${rd.apto}` : ''
    const bolhas = (meu: 'morador' | 'rdl') =>
      ult
        .map((m) => {
          const mine = m.autor === meu
          const hora = new Date(m.criado).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
          return `<tr><td align="${mine ? 'right' : 'left'}" style="padding:4px 0;"><table role="presentation" cellpadding="0" cellspacing="0" style="max-width:82%;"><tr><td style="background:${mine ? '#012C60' : '#F1F2F6'};color:${mine ? '#ffffff' : '#012C60'};border-radius:${mine ? '16px 16px 4px 16px' : '16px 16px 16px 4px'};padding:10px 13px;font-size:14px;line-height:1.5;">${rich(m.texto.slice(0, 1200))}<div style="font-size:10.5px;opacity:.65;margin-top:4px;text-align:right;">${m.autor === 'rdl' ? 'RDL' : esc(quem.split(' ')[0])} · ${hora}</div></td></tr></table></td></tr>`
        })
        .join('')
    const chat = (meu: 'morador' | 'rdl') => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;">${bolhas(meu)}</table>`
    try {
      if (evento === 'morador') {
        // no máximo 1 aviso a cada 10 minutos por conversa (as outras mensagens aparecem juntas no próximo)
        if (c.avisado && Date.now() - new Date(c.avisado).getTime() < 10 * 60_000) return json({ ok: true, motivo: 'avisado há pouco' })
        const html = rdlLayout({
          eyebrow: 'chat de dúvidas · vistoria',
          title: `${quem}${un ? ` · ${un}` : ''}`,
          text: `${chat('rdl')}<p style="margin:0;font-size:13px;color:#7A7F92;">Contato: ${esc(c.contato || rd.tel || rd.email || '')}. Responda pelo chat (a resposta aparece para a pessoa na página) ${isMail(c.contato || rd.email || '') ? 'ou respondendo este e-mail (vai direto para o e-mail dela)' : 'ou pelo WhatsApp'}.</p>`,
          button: 'Responder no chat',
          url: `${SITE}rdl/#reservas`,
        })
        const replyTo = isMail(c.contato) ? c.contato : isMail(rd.email ?? '') ? rd.email : undefined
        await send(rdlSub(cid, OWNER_EMAIL, ''), { subject: `Nova mensagem no chat: ${quem}`, html }, replyTo, `Chat ${RDL_FROM}`)
        await db.from('rdl_conversas').update({ avisado: new Date().toISOString() }).eq('id', cid)
        return json({ ok: true })
      }
      const to = isMail(c.contato) ? c.contato : String(rd.email ?? '')
      if (!isMail(to)) return json({ ok: true, email: false })
      const link = res ? `${SITE}#/vistoria/${res.id}.${res.token}` : `${SITE}#/vistoria/duvida-${c.id}.${c.token}`
      const html = rdlLayout({
        eyebrow: 'resposta da RDL',
        title: `Oi, ${esc(quem.split(' ')[0])}! Respondemos a sua dúvida`,
        text: `${chat('morador')}<p style="margin:0;font-size:13px;color:#7A7F92;">Para continuar a conversa, abra o chat pelo botão abaixo ou responda este e-mail.</p>`,
        button: 'Abrir a conversa',
        url: link,
      })
      await send(rdlSub(cid, to, quem), { subject: 'Resposta da RDL Engenharia sobre a vistoria', html }, RDL_EMAIL, RDL_FROM)
      return json({ ok: true })
    } catch (e) {
      console.error(e)
      return json({ ok: false })
    }
  }

  if (tipo === 'rdl-contrato') {
    // manda a cópia do contrato assinado para cada reserva ativa (uma vez), com cópia para a dona
    const servico = token === env('SUPABASE_SERVICE_ROLE_KEY')
    const mail = String(who?.user?.email ?? '').toLowerCase()
    if (!servico && !cron && !isOwner && mail !== RDL_EMAIL) return json({ ok: false }, 403)
    const cfg = await rdlCfg(db)
    const { data: rows } = await db.from('rdl_reservas').select('*').eq('cancelada', false)
    const enviados: string[] = []
    for (const r of (rows ?? []) as RdlRow[]) {
      const avisos = r.avisos ?? {}
      if (avisos['contrato-pdf']) continue
      const to = String((r.dados as Record<string, string>).email ?? '').trim()
      const nome = String((r.dados as Record<string, string>).nome ?? '')
      if (!isMail(to)) continue
      const m = { ...rdlMails(r, cfg, 0).contrato, attachment: await anexoContrato(r) }
      try {
        await send(rdlSub(r.id, to, nome), m, RDL_EMAIL, RDL_FROM)
        await send(rdlSub(r.id, OWNER_EMAIL, ''), { subject: `[cópia] ${m.subject} · ${nome}`, html: m.html, attachment: m.attachment }, to, RDL_FROM).catch((e) => console.error(e))
        await db.from('rdl_reservas').update({ avisos: { ...avisos, 'contrato-pdf': new Date().toISOString() } }).eq('id', r.id)
        enviados.push(nome)
      } catch (e) {
        console.error(e)
        lastError = String(e instanceof Error ? e.message : e).slice(0, 240)
      }
    }
    return json({ ok: true, enviados, erro: lastError || undefined })
  }

  if (tipo === 'rdl-pix') {
    // manda a chave Pix para quem assinou e ainda não pagou (uma vez por reserva), com cópia para a dona.
    // Quem pede: a RDL logada, a dona ou a rotina do GitHub (chave de serviço).
    const servico = token === env('SUPABASE_SERVICE_ROLE_KEY')
    const mail = String(who?.user?.email ?? '').toLowerCase()
    if (!servico && !cron && !isOwner && mail !== RDL_EMAIL) return json({ ok: false }, 403)
    const cfg = await rdlCfg(db)
    if (!cfg.pix) return json({ ok: false, motivo: 'sem chave Pix' })
    const { data: rows } = await db.from('rdl_reservas').select('*').eq('cancelada', false)
    const { grupo, pagos } = await rdlGrupo(db)
    const enviados: string[] = []
    for (const r of (rows ?? []) as RdlRow[]) {
      const st = r.status ?? {}
      const avisos = r.avisos ?? {}
      if (st.sinal || st.cortesia || avisos['pix-chave']) continue
      const to = String((r.dados as Record<string, string>).email ?? '').trim()
      const nome = String((r.dados as Record<string, string>).nome ?? '')
      if (!isMail(to)) continue
      const m = rdlMails(r, cfg, grupo, pagos).pix
      try {
        await send(rdlSub(r.id, to, nome), m, RDL_EMAIL, RDL_FROM)
        await send(rdlSub(r.id, OWNER_EMAIL, ''), { subject: `[cópia] ${m.subject} · ${nome}`, html: m.html }, to, RDL_FROM).catch((e) => console.error(e))
        await db.from('rdl_reservas').update({ avisos: { ...avisos, 'pix-chave': new Date().toISOString() } }).eq('id', r.id)
        enviados.push(nome)
      } catch (e) {
        console.error(e)
        lastError = String(e instanceof Error ? e.message : e).slice(0, 240)
      }
    }
    return json({ ok: true, enviados, erro: lastError || undefined })
  }

  if (tipo === 'rdl-endereco') {
    // pede o endereço atual certo para quem reservou com o endereço do próprio San Levi (uma vez por reserva)
    const servico = token === env('SUPABASE_SERVICE_ROLE_KEY')
    const mail = String(who?.user?.email ?? '').toLowerCase()
    if (!servico && !cron && !isOwner && mail !== RDL_EMAIL) return json({ ok: false }, 403)
    const cfg = await rdlCfg(db)
    const { data: rows } = await db.from('rdl_reservas').select('*').eq('cancelada', false)
    const enviados: string[] = []
    for (const r of (rows ?? []) as RdlRow[]) {
      const d = r.dados as Record<string, string>
      const avisos = r.avisos ?? {}
      const sanLevi = (/cata\s*preta/i.test(d.rua ?? '') && String(d.numero ?? '').replace(/\D/g, '') === '1098') || /cata\s*preta\D{0,6}1098/i.test(d.endereco ?? '') || /san\s*levi/i.test(`${d.rua ?? ''} ${d.complemento ?? ''} ${d.endereco ?? ''}`)
      if (!sanLevi || avisos.endereco) continue
      const to = String(d.email ?? '').trim()
      if (!isMail(to)) continue
      const m = rdlMails(r, cfg).endereco
      try {
        await send(rdlSub(r.id, to, d.nome ?? ''), m, OWNER_EMAIL, RDL_FROM) // a resposta cai no e-mail da Laís, que atualiza
        await send(rdlSub(r.id, OWNER_EMAIL, ''), { subject: `[cópia] ${m.subject} · ${d.nome}`, html: m.html }, to, RDL_FROM).catch((e) => console.error(e))
        await db.from('rdl_reservas').update({ avisos: { ...avisos, endereco: new Date().toISOString() } }).eq('id', r.id)
        enviados.push(d.nome ?? '')
      } catch (e) {
        console.error(e)
        lastError = String(e instanceof Error ? e.message : e).slice(0, 240)
      }
    }
    return json({ ok: true, enviados, erro: lastError || undefined })
  }

  if (tipo === 'rdl') {
    // reserva da vistoria (RDL Engenharia). "reserva": a página pública manda com o código do painel;
    // as outras etapas só a RDL (Laís ou Rogério, logados). Cada e-mail vai uma vez por etapa (coluna avisos).
    const evento = String(body.evento ?? '')
    const id = String(body.id ?? '')
    if (!/^[0-9a-f-]{36}$/i.test(id) || !['reserva', 'pago', 'sinal', 'data', 'laudo', 'revistoria', 'cancelada', 'lembrete', 'reforma-pedido', 'reforma-orcamento', 'reforma-aprovada', 'endereco-ok', 'laudo-assinado'].includes(evento)) return json({ ok: false }, 400)
    const { data: row } = await db.from('rdl_reservas').select('*').eq('id', id).maybeSingle()
    const r = row as RdlRow | null
    if (!r) return json({ ok: false }, 404)
    if (evento === 'reserva' || evento === 'pago' || evento === 'reforma-pedido' || evento === 'reforma-aprovada' || evento === 'endereco-ok' || evento === 'laudo-assinado') {
      if (String(body.token ?? '') !== r.token) return json({ ok: false }, 403)
    } else {
      const mail = String(who?.user?.email ?? '').toLowerCase()
      if (!isOwner && mail !== RDL_EMAIL) return json({ ok: false }, 403)
    }
    const st = r.status ?? {}
    const rfx = ((r.status ?? {}) as { reforma?: Record<string, string> }).reforma ?? {}
    const ref = evento === 'pago' ? `pago:${st.pagoInformado ?? ''}` : evento === 'lembrete' ? `lembrete:${new Date().toISOString().slice(0, 10)}` : evento === 'reforma-pedido' ? `rp:${rfx.pedidoEm ?? ''}` : evento === 'reforma-orcamento' ? `ro:${rfx.enviadoEm ?? ''}` : evento === 'data' ? `data:${st.data}:${st.hora ?? ''}` : evento === 'laudo' ? `laudo:${st.laudo ?? ''}` : evento === 'revistoria' ? `rev:${st.revistoriaData ?? ''}` : evento === 'endereco-ok' ? `end:${String((r.dados as Record<string, string>).endereco ?? '')}` : evento === 'laudo-assinado' ? `la:${String((st as unknown as { laudoAssinado?: { em?: string } }).laudoAssinado?.em ?? '')}` : evento
    const avisos = r.avisos ?? {}
    if (avisos[ref]) return json({ ok: true, motivo: 'já enviado' })
    // valores da campanha (arquivo público da RDL)
    const cfg = await rdlCfg(db)
    const { grupo, pagos } = await rdlGrupo(db)
    const mails = rdlMails(r, cfg, grupo, pagos)
    const to = String((r.dados as Record<string, string>).email ?? '').trim()
    const nome = String((r.dados as Record<string, string>).nome ?? '')
    const ok: string[] = []
    try {
      const paraRdl = evento === 'reforma-pedido' || evento === 'reforma-aprovada' || evento === 'pago' || evento === 'endereco-ok' || evento === 'laudo-assinado'
      if (isMail(to) && evento !== 'reforma-pedido' && evento !== 'pago' && evento !== 'endereco-ok' && evento !== 'laudo-assinado') {
        const base = evento === 'reforma-aprovada' ? { subject: `Você aprovou a ART de reforma`, html: mails['reforma-aprovada'].html } : mails[evento]
        await send(rdlSub(id, to, nome), evento === 'reserva' || evento === 'sinal' ? { ...base, attachment: await anexoContrato(r) } : base, RDL_EMAIL, RDL_FROM)
        ok.push('morador')
      }
      if (evento === 'reserva' || paraRdl) {
        const m = evento === 'reserva' ? mails.rdl : mails[evento]
        // o Rogério só recebe quando um cliente paga ("já paguei"); o resto vai só para a dona (Laís)
        if (evento === 'pago') await send(rdlSub(id, RDL_EMAIL, 'Rogério'), m, to || RDL_EMAIL, RDL_FROM)
        if (OWNER_EMAIL !== RDL_EMAIL || evento !== 'pago') await send(rdlSub(id, OWNER_EMAIL, ''), m, to || OWNER_EMAIL, RDL_FROM).catch((e) => console.error(e))
        ok.push('rdl')
      }
    } catch (e) {
      console.error(e)
      return json({ ok: false, erro: String(e instanceof Error ? e.message : e).slice(0, 240) })
    }
    // reserva nova com o grupo já fechado: o e-mail da reserva já avisou, não manda o de grupo fechado de novo
    const fechado = pagos >= (cfg.minimo ?? 10)
    await db.from('rdl_reservas').update({ avisos: { ...avisos, [ref]: new Date().toISOString(), ...(evento === 'reserva' && fechado ? { 'grupo-fechado': new Date().toISOString() } : {}) } }).eq('id', id)
    // sinal confirmado pode ter fechado o grupo: avisa todo mundo (uma vez só)
    if (evento === 'sinal') await rdlGrupoFechado(db, cfg).catch((e) => console.error(e))
    return json({ ok: true, enviados: ok })
  }

  // link curto do painel do cliente: guarda atalhos/<código>.json (código vem da conta + painel, não dá para escolher)
  if (tipo === 'atalho') {
    const id = String(body.id ?? '')
    if (!uid || !/^[0-9a-f-]{36}$/i.test(id)) return json({ ok: false }, 401)
    const B62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'
    const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${uid}:${id}`)))
    let code = ''
    for (let i = 0; i < 7; i++) code += B62[h[i] % 62]
    const st = db.storage.from('agenda')
    const path = `atalhos/${code}.json`
    const old = await st.download(path)
    if (old.data) {
      const a = JSON.parse(await old.data.text()) as { u?: string; t?: string }
      return json(a.u === uid && a.t === id ? { ok: true, code } : { ok: false })
    }
    const { error } = await st.upload(path, new Blob([JSON.stringify({ u: uid, t: id, k: 'cliente' })], { type: 'application/json' }), { contentType: 'application/json', upsert: false, cacheControl: '3600' })
    return json(error ? { ok: false } : { ok: true, code })
  }

  if (tipo === 'painel-cadastros') {
    // a profissional (logada) recupera o e-mail que cada cliente cadastrou no painel dela
    if (!uid) return json({ erro: 'entre na conta' }, 401)
    const { data: l, error } = await db.from('email_log').select('ref').eq('user_id', uid).eq('kind', 'pn-cadastro').order('sent_at', { ascending: false }).limit(500)
    if (error) return json({ ok: false }, 500)
    const por = new Map<string, string>()
    for (const { ref } of (l ?? []) as { ref: string }[]) {
      const i = ref.indexOf('|')
      if (i > 0 && !por.has(ref.slice(0, i))) por.set(ref.slice(0, i), ref.slice(i + 1))
    }
    return json({ ok: true, cadastros: [...por].map(([painel, mail]) => ({ painel, mail })) })
  }

  if (tipo === 'painel-emails') {
    // a profissional (logada) vê os e-mails que já saíram para o cliente de um painel dela
    if (!uid) return json({ erro: 'entre na conta' }, 401)
    const painel = String(body.painel ?? '')
    if (!/^[\w-]{8,80}$/.test(painel)) return json({ ok: false }, 400)
    const { data: l, error } = await db.from('email_log').select('kind, ref, sent_at').eq('user_id', uid).in('kind', ['pn-sinal', 'pn-previa', 'pn-saldo', 'pn-entrega']).like('ref', `${painel}|%`).order('sent_at', { ascending: false }).limit(50)
    if (error) return json({ ok: false }, 500)
    return json({ ok: true, emails: (l ?? []).map((x: { kind: string; ref: string; sent_at: string }) => ({ evento: x.kind.slice(3), ref: x.ref.slice(painel.length + 1), at: x.sent_at })) })
  }

  if (tipo === 'painel-aviso') {
    // a profissional (logada) avisa o cliente por e-mail de uma atualização importante do painel
    if (!uid) return json({ erro: 'entre na conta' }, 401)
    const to = String(body.to ?? '').trim().toLowerCase()
    const painel = String(body.painel ?? '').slice(0, 80)
    const ev = String(body.evento ?? '')
    const ref = String(body.ref ?? '').slice(0, 120)
    if (!isMail(to) || !painel || !ref || !PN_MAILS[ev]) return json({ ok: false }, 400)
    const { data: reg } = await db.from('email_log').select('ref').eq('user_id', uid).eq('kind', 'pn-cadastro').eq('ref', `${painel}|${to}`).maybeSingle()
    if (!reg) return json({ ok: false, motivo: 'e-mail não cadastrado pelo cliente' })
    const link = /^https:\/\/(useplane\.com\.br|[a-z0-9-]+\.github\.io)\/[^\s"'<>]*$/.test(String(body.link ?? '')) ? String(body.link) : SITE
    const studio = String(body.studio ?? '').slice(0, 80)
    const nome = String(body.nome ?? '').slice(0, 80)
    const mail = PN_MAILS[ev === 'entrega' && body.avaliar === true ? 'entrega-avaliar' : ev](studio, nome, String(body.titulo ?? '').slice(0, 140), Number(body.valor) || 0, link)
    const { error: dup } = await db.from('email_log').insert({ user_id: uid, kind: `pn-${ev}`, ref: `${painel}|${ref}` })
    if (dup) return json({ ok: true, ja: true })
    const s = await subOf(uid)
    const replyTo = s?.email || (await db.auth.admin.getUserById(uid)).data?.user?.email || undefined
    const dest: Sub = { user_id: uid, email: to, name: nome, plan: '', status: '', trial_ends: '', blocked: false }
    try {
      await send(dest, mail, replyTo, studio || undefined)
      return json({ ok: true })
    } catch (e) {
      await db.from('email_log').delete().match({ user_id: uid, kind: `pn-${ev}`, ref: `${painel}|${ref}` })
      console.error(e)
      return json({ ok: false })
    }
  }

  if (tipo === 'painel') {
    // painel do cliente: os dados ficam numa pasta privada e só saem por aqui — para a dona logada,
    // para um aparelho já confirmado ou depois do código enviado ao e-mail. Os links continuam os mesmos.
    if (body.saude === true) return json({ ok: true, painel: 2 })
    const u = String(body.u ?? '')
    const id = String(body.id ?? '')
    if (!/^[0-9a-f-]{36}$/i.test(u) || !/^[0-9a-f-]{36}$/i.test(id)) return json({ ok: false }, 400)
    const nome = `${u}/painel-${id}.json`
    const priv = await db.storage.from('paineis').download(nome)
    let txt = priv.data ? await priv.data.text() : ''
    if (!txt) {
      // painel antigo, ainda na pasta pública: passa para a privada e some de lá
      const velho = await db.storage.from('agenda').download(nome)
      if (velho.data) {
        txt = await velho.data.text()
        const { error: upErr } = await db.storage.from('paineis').upload(nome, new Blob([txt], { type: 'application/json' }), { contentType: 'application/json', upsert: true })
        if (!upErr) await db.storage.from('agenda').remove([nome])
      }
    }
    if (!txt) return json({ ok: false, fora: true })
    const data = JSON.parse(txt) as Record<string, unknown>
    // miniaturas das entregas: lê as pastas públicas do Drive (sem chave, sem custo) e devolve as fotos.
    // só depois de conferir quem pode entrar, e só para os links que estão no próprio painel.
    const minis = async () => {
      type Pj = { finalLink?: string; parts?: { finalLink?: string }[] }
      const links = [...new Set(((data.projects ?? []) as Pj[]).flatMap((p) => [p.finalLink, ...(p.parts ?? []).map((x) => x.finalLink)]).filter((x): x is string => !!x && /drive\.google\.com\/drive\/(u\/\d+\/)?folders\//.test(x)))].slice(0, 20)
      const ler = async (fid: string) => {
        try {
          const ctl = new AbortController()
          const t = setTimeout(() => ctl.abort(), 6000)
          const h = await (await fetch(`https://drive.google.com/embeddedfolderview?id=${fid}`, { signal: ctl.signal, headers: { 'user-agent': 'Mozilla/5.0' } })).text()
          clearTimeout(t)
          const fotos: string[] = []
          const pastas: { id: string; nome: string }[] = []
          for (const e of h.split('<div class="flip-entry" id="entry-').slice(1)) {
            const pasta = e.match(/drive\.google\.com\/drive\/folders\/([\w-]+)/)
            const arq = e.match(/\/file\/d\/([\w-]+)/)
            const titulo = (e.match(/flip-entry-title">([^<]*)</)?.[1] ?? '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, '&').trim()
            const nome = titulo.toLowerCase()
            if (pasta) pastas.push({ id: pasta[1], nome: titulo })
            else if (arq && (/\.(jpe?g|png|webp|heic|tiff?)$/.test(nome) || e.includes('<img src='))) fotos.push(arq[1])
          }
          return { fotos, pastas }
        } catch {
          return { fotos: [] as string[], pastas: [] as { id: string; nome: string }[] }
        }
      }
      const url = (id: string) => `https://drive.google.com/thumbnail?id=${id}&sz=w640`
      const out: Record<string, string[]> = {}
      const grupos: Record<string, { id: string; nome: string; fotos: string[] }[]> = {}
      await Promise.all(
        links.map(async (l) => {
          const fid = l.match(/folders\/([\w-]+)/)?.[1]
          if (!fid) return
          const a = await ler(fid)
          let fotos = a.fotos.slice(0, 8)
          // pasta só com subpastas (um apartamento por pasta, por exemplo): uma ou duas fotos de cada
          if (fotos.length < 4 && a.pastas.length) {
            const sub = await Promise.all(a.pastas.slice(0, 12).map((x) => ler(x.id)))
            // cada subpasta com fotos é uma casa ou apartamento
            const g = sub.map((x, i) => ({ ...a.pastas[i], fotos: x.fotos.slice(0, 6).map(url) })).filter((x) => x.fotos.length)
            if (g.length > 1) grupos[l] = g
            fotos = [...fotos, ...sub.flatMap((x) => x.fotos.slice(0, 2))].slice(0, 8)
          }
          if (fotos.length) out[l] = fotos.map(url)
        }),
      )
      return { mini: out, grupos }
    }
    const sai = async (o: Record<string, unknown>) => (body.miniaturas === true ? json({ ok: true, ...(await minis()) }) : json(o))
    const hmac = assinar
    const agora = Date.now()
    // link de teste: só a dona logada gera; vale 24 horas, só para ver (não conta visita nem manda nada)
    if (body.gerarTeste === true) {
      if (!(uid && uid === u)) return json({ ok: false }, 403)
      const ate = String(agora + 86400000)
      return json({ ok: true, teste: `teste.${ate}.${await hmac(`teste|${u}|${id}|${ate}`)}` })
    }
    if (uid && uid === u) return sai({ ok: true, data, dona: true })
    // quem pode entrar: o e-mail da ficha e os liberados pela dona; ficha sem e-mail: o primeiro confirmado.
    // e-mail removido pela dona perde o acesso, inclusive nos aparelhos já lembrados.
    const { ficha, liberados, removidos, pode } = await acessoDoPainel(db, u, id)
    // aparelho já confirmado: vale para este painel e este e-mail, por 60 dias
    const ap = String(body.aparelho ?? '').split('.')
    if (ap.length === 3 && ap[0] === 'teste') {
      const ok = Number(ap[1]) > agora && Number(ap[1]) <= agora + 86400000 + 60000 && ap[2] === (await hmac(`teste|${u}|${id}|${ap[1]}`)) && !removidos.includes('teste')
      return ok ? sai({ ok: true, data, teste: true }) : json({ ok: false, precisa: true, meta: { studio: data.studio, owner: data.owner, client: data.client, accent: data.accent, colors: data.colors, logo: data.logo, look: data.look, top: data.top, v: data.v }, erro: 'link de teste vencido' })
    }
    const m = await emailDoAparelho(u, id, String(body.aparelho ?? ''))
    if (m && (await pode(m))) return sai({ ok: true, data, mail: m })
    const meta = { studio: data.studio, owner: data.owner, client: data.client, accent: data.accent, colors: data.colors, logo: data.logo, look: data.look, top: data.top, v: data.v }
    const mail = String(body.mail ?? '').trim().toLowerCase().slice(0, 160)
    const codigo = String(body.codigo ?? '').replace(/\D/g, '')
    const desafio = String(body.desafio ?? '')
    if (mail && codigo && desafio) {
      const [exp, sig] = desafio.split('.')
      // no máximo 5 tentativas por código
      const { count } = await db.from('email_log').select('ref', { count: 'exact', head: true }).eq('user_id', u).eq('kind', 'pn-tentativa').like('ref', `${id}|${sig}|%`)
      if ((count ?? 0) >= 5) return json({ ok: false, precisa: true, meta, erro: 'muitas tentativas: peça outro código' })
      await db.from('email_log').insert({ user_id: u, kind: 'pn-tentativa', ref: `${id}|${sig}|${crypto.randomUUID()}` })
      if (!(Number(exp) > agora) || sig !== (await hmac(`cod|${u}|${id}|${mail}|${codigo}|${exp}`))) return json({ ok: false, precisa: true, meta, erro: 'código errado ou vencido' })
      if (!(await pode(mail))) return json({ ok: false, precisa: true, meta, erro: 'este e-mail não tem acesso a este painel' })
      // ficha sem e-mail: o primeiro confirmado fica como o da cliente (a dona é avisada pelo painel)
      if (!ficha && !liberados.includes(mail)) await db.from('email_log').insert({ user_id: u, kind: 'pn-primeiro', ref: `${id}|${mail}` })
      const ate = String(agora + 60 * 86400000)
      const m64 = btoa(mail).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
      return json({ ok: true, data, mail, aparelho: `${m64}.${ate}.${await hmac(`ap|${u}|${id}|${mail}|${ate}`)}` })
    }
    if (mail) {
      if (!isMail(mail)) return json({ ok: false, precisa: true, meta, erro: 'confira o e-mail' })
      if (!(await pode(mail))) {
        // outro e-mail: não manda código; a dona recebe o pedido e libera no painel, se quiser
        if (!removidos.includes(mail)) await db.from('client_events').insert({ user_id: u, kind: 'email', ref: `acesso|${id}|${mail}`, payload: { cliente: String(data.client ?? '').slice(0, 120), titulo: 'pedido de acesso', texto: '', code: '', contato: mail, painel: id, opcao: '' } })
        return json({ ok: false, precisa: true, meta, negado: true, erro: `este e-mail não tem acesso. Use o e-mail cadastrado ou peça para ${String(data.owner || data.studio || 'a profissional').split(' ')[0]} liberar.` })
      }
      // no máximo 4 códigos a cada 15 minutos por painel
      const desde = new Date(agora - 15 * 60000).toISOString()
      const { count } = await db.from('email_log').select('ref', { count: 'exact', head: true }).eq('user_id', u).eq('kind', 'pn-codigo').like('ref', `${id}|%`).gte('sent_at', desde)
      if ((count ?? 0) >= 4) return json({ ok: false, precisa: true, meta, erro: 'espere alguns minutos e peça de novo' })
      const cod = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000))
      const exp = String(agora + 15 * 60000)
      const sig = await hmac(`cod|${u}|${id}|${mail}|${cod}|${exp}`)
      await db.from('email_log').insert({ user_id: u, kind: 'pn-codigo', ref: `${id}|${mail}|${exp}|${crypto.randomUUID().slice(0, 8)}` })
      const studio = String(data.studio ?? '').slice(0, 80)
      const dest: Sub = { user_id: u, email: mail, name: '', plan: '', status: '', trial_ends: '', blocked: false }
      try {
        await send(dest, { subject: `${cod} é o seu código do painel`, html: studioLayout({ studio, accent: String(data.accent ?? ''), eyebrow: 'painel do projeto', title: cod, text: '<p style="margin:0;">Digite este código no painel para entrar. Ele vale por 15 minutos. Se não foi você, ignore este e-mail.</p>' }) }, undefined, studio || undefined)
      } catch (e) {
        console.error(e)
        return json({ ok: false, precisa: true, meta, erro: 'não deu para enviar o código agora' })
      }
      return json({ ok: false, precisa: true, meta, enviado: true, desafio: `${exp}.${sig}` })
    }
    return json({ ok: false, precisa: true, meta })
  }

  if (tipo === 'cliente') {
    // página pública (sem login): o cliente final assinou ou mandou algo. Um registro por coisa (não repete).
    const user = String(body.user ?? '')
    const kind = String(body.kind ?? '')
    const ref = String(body.ref ?? '').slice(0, 80)
    if (!/^[0-9a-f-]{36}$/i.test(user) || !CLIENT_KIND[kind] || !ref) return json({ ok: false }, 400)
    const payload = {
      cliente: String(body.cliente ?? '').slice(0, 120),
      titulo: String(body.titulo ?? '').slice(0, 160),
      texto: String(body.texto ?? '').slice(0, 2000),
      code: String(body.code ?? '').slice(0, 20000),
      contato: String(body.clienteEmail ?? '').slice(0, 160),
      painel: String(body.painel ?? '').slice(0, 80),
      opcao: String(body.opcao ?? '').slice(0, 80),
    }
    // cópia do contrato assinado: só endereços do próprio planê (o e-mail sai em nome do escritório)
    const link = /^https:\/\/(www\.)?(useplane\.com\.br|arqlais\.github\.io)\/[^\s"'<>]*#\/assinar\/[A-Za-z0-9_.\/-]+$/.test(String(body.link ?? '')) ? String(body.link).slice(0, 20000) : ''
    // e-mail para as atualizações do painel: só de quem entrou com o código (o link sozinho não basta para trocar o e-mail da ficha)
    if (kind === 'email') {
      const novo = payload.contato.trim().toLowerCase()
      const { pode, confirmado } = await acessoDoPainel(db, user, payload.painel)
      const deste = await emailDoAparelho(user, payload.painel, String(body.aparelho ?? ''))
      if (!isMail(novo) || !((deste && (await pode(deste))) || (await confirmado(novo)))) return json({ ok: false, motivo: 'e-mail não confirmado' }, 403)
    }
    // página pública sem login: um limite por hora para ninguém encher a central nem usar os e-mails da planê para spam
    const umaHora = new Date(Date.now() - 3_600_000).toISOString()
    const { count: nHora } = await db.from('client_events').select('id', { count: 'exact', head: true }).eq('user_id', user).gte('created_at', umaHora)
    if ((nHora ?? 0) >= 300) return json({ ok: false, motivo: 'muitos avisos seguidos: tente daqui a pouco' }, 429)
    const { error } = await db.from('client_events').insert({ user_id: user, kind, ref, payload })
    if (error) return json({ ok: false, motivo: 'já recebido' })
    if (kind === 'abriu') return json({ ok: true })
    // o cliente cadastrou o e-mail no painel: só esse endereço pode receber as atualizações daquele painel
    if (kind === 'email') {
      const to = payload.contato.trim().toLowerCase()
      if (isMail(to) && payload.painel) await db.from('email_log').insert({ user_id: user, kind: 'pn-cadastro', ref: `${payload.painel}|${to}` })
      return json({ ok: true })
    }
    // e-mail para o profissional (assinante; se não tiver assinatura, o e-mail da conta)
    let s = await subOf(user)
    if (!s?.email) {
      const { data: u } = await db.auth.admin.getUserById(user)
      if (!u?.user?.email) return json({ ok: true, email: false })
      s = { user_id: user, email: u.user.email, name: '', plan: '', status: '', trial_ends: '', blocked: false }
    }
    // proposta aberta: e-mail só na primeira vez (as outras aparecem no sistema)
    if (kind === 'visualizou') return json({ ok: true, email: await once(s, 'cliente-visualizou', payload.painel || ref, clientEventMail(s, kind, payload.cliente, payload.titulo, '')) })
    // pedido pela página: o contato vai junto no e-mail (para responder sem abrir o sistema)
    let text = payload.texto
    if (kind === 'pedido') {
      let req: { phone?: string; area?: number } = {}
      try {
        req = JSON.parse(payload.code || '{}')
      } catch {
        /* sem detalhes */
      }
      text = [payload.texto, req.area ? `área: ${req.area} m²` : '', req.phone ? `WhatsApp: ${String(req.phone).slice(0, 30)}` : '', payload.contato ? `e-mail: ${payload.contato}` : ''].filter(Boolean).join('\n')
    }
    const sent = await once(s, `cliente-${kind}`, ref, kind === 'avaliacao' ? ratingMail(s, payload) : clientEventMail(s, kind, payload.cliente, payload.titulo, text, link, kind === 'pagamento' && ref.startsWith('pix|')))
    // cópia para o cliente (só se deixou um e-mail); responder cai no e-mail do profissional
    const to = payload.contato.trim()
    const { count: nCopias } = await db.from('email_log').select('ref', { count: 'exact', head: true }).eq('user_id', user).like('kind', 'copia-%').gte('sent_at', umaHora)
    if (isMail(to) && (nCopias ?? 0) < 30) {
      const studio = String(body.studio ?? '').slice(0, 80)
      const copy: Sub = { ...s, email: to, name: payload.cliente }
      const { error: dup } = await db.from('email_log').insert({ user_id: user, kind: `copia-${kind}`, ref })
      let termos = ''
      if (kind === 'aprovacao') {
        try {
          const t = JSON.parse(payload.code || '{}') as { termos?: unknown }
          termos = typeof t.termos === 'string' ? t.termos.slice(0, 8000) : ''
        } catch {
          /* aprovação sem termos */
        }
      }
      if (!dup) await send(copy, clientCopyMail(kind, studio, payload.titulo, link, termos), s.email).catch((e) => console.error(e))
    }
    return json({ ok: true, email: sent })
  }

  if (tipo === 'diario') {
    if (!cron) return json({ erro: 'sem permissão' }, 403)
    // RDL: lembrete do sinal e reservas canceladas por falta de sinal (não trava o resto)
    await rdlDiario(db).catch((e) => console.error(e))
    const day = (iso: string) => Math.round((Date.parse(iso.slice(0, 10)) - Date.parse(new Date().toISOString().slice(0, 10))) / 86_400_000)
    const { data } = await db.from('subscriptions').select('*').eq('blocked', false)
    const { data: ctrl } = await db.from('subscriber_admin').select('user_id, data')
    const byId = new Map((ctrl ?? []).map((r) => [String(r.user_id), r.data as { paidUntil?: string; method?: string }]))
    let n = 0
    for (const s of (data ?? []) as Sub[]) {
      if (!s.email) continue
      if (s.status === 'trial') {
        const d = day(s.trial_ends)
        const since = s.created_at ? -day(s.created_at) : -1
        if (since === 1) {
          const { data: u } = await db.from('usage_stats').select('quotes').eq('user_id', s.user_id).maybeSingle()
          if (await once(s, 'teste-dia1', '1', MAILS['teste-dia1'](s, Number(u?.quotes ?? 0)))) n++
        }
        if (since === 3 && d > 3 && (await once(s, 'teste-dia3', '1', MAILS['teste-dia3'](s)))) n++
        if (since === 7 && d > 3 && (await once(s, 'teste-dia7', '1', MAILS['teste-dia7'](s)))) n++
        if (d === 3 && (await once(s, 'teste-acabando', s.trial_ends.slice(0, 10), MAILS['teste-acabando'](s)))) n++
        if (d <= 0 && d >= -2 && (await once(s, 'teste-acabou', s.trial_ends.slice(0, 10), MAILS['teste-acabou'](s)))) n++
      } else if (s.status === 'ativa' || s.status === 'atrasada') {
        const c = byId.get(s.user_id)
        if (c?.paidUntil && c.method !== 'cartao' && day(c.paidUntil) === 3 && (await once(s, 'vence-em-breve', c.paidUntil, MAILS['vence-em-breve'](s, c.paidUntil)))) n++
      }
    }
    // lembrete de parcela para a cliente final (quem ligou em configurações → propostas)
    const blocked = new Set(((data ?? []) as Sub[]).filter((s) => s.blocked || s.status === 'cancelada').map((s) => s.user_id))
    const { data: all } = await db.from('subscriptions').select('user_id, blocked, status')
    for (const r of all ?? []) if (r.blocked || r.status === 'cancelada') blocked.add(String(r.user_id))
    const { data: cfgs } = await db.from('workspace').select('user_id, cfg:data->settings->clientReminders')
    let c = 0
    for (const w of (cfgs ?? []) as { user_id: string; cfg?: { on?: boolean; before?: number; late?: boolean } }[]) {
      if (!w.cfg?.on || blocked.has(w.user_id)) continue
      const before = Math.min(10, Math.max(0, Number(w.cfg.before ?? 2)))
      const { data: ws } = await db.from('workspace').select('settings:data->settings, projects:data->projects, clients:data->clients').eq('user_id', w.user_id).maybeSingle()
      if (!ws) continue
      const st = (ws.settings ?? {}) as Record<string, any>
      const studio = String(st.brandName || st.ownerName || 'seu escritório')
      const reply = String(st.email || '')
      const clients = new Map(((ws.clients ?? []) as Record<string, any>[]).map((x) => [String(x.id), x]))
      for (const p of (ws.projects ?? []) as Record<string, any>[]) {
        const cl = clients.get(String(p.clientId))
        const to = String(cl?.email ?? '').trim()
        if (!cl || cl.noReminders || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) continue
        for (const pay of (p.payments ?? []) as Record<string, any>[]) {
          if (pay.paidDate || !pay.dueDate || !(pay.amount > 0)) continue
          const d = day(String(pay.dueDate))
          const kind = d === before ? 'parcela-vence' : w.cfg.late !== false && d === -1 ? 'parcela-atrasada' : ''
          if (!kind) continue
          const panel = cl.panel?.enabled && isUuid(String(cl.panel.token ?? '')) && isUuid(w.user_id) ? `${SITE}#/cliente/${b64u(w.user_id)}.${b64u(String(cl.panel.token))}` : ''
          const pix = st.pixKey ? `<p style="margin:12px 0 0;">Pix: <b>${esc(String(st.pixKey))}</b>${panel ? ' · ou pelo QR Code com o valor certo, no seu painel' : ''}</p>` : ''
          const late = kind === 'parcela-atrasada'
          const mail: Mail = {
            subject: late ? `${studio}: a parcela de ${brDate(pay.dueDate)} ficou em aberto` : `${studio}: parcela ${d === 0 ? 'vence hoje' : `vence em ${brDate(pay.dueDate)}`}`,
            html: studioLayout({
              studio,
              accent: st.accent,
              eyebrow: late ? 'lembrete' : 'pagamento',
              title: late ? 'Ficou uma parcela em aberto' : d === 0 ? 'Sua parcela vence hoje' : `Sua parcela vence em ${brDate(pay.dueDate)}`,
              text: `<p style="margin:0 0 12px;">Oi${first(cl.name) ? `, ${esc(first(cl.name))}` : ''}! ${late ? 'Passando para lembrar, com carinho, desta parcela do seu projeto:' : 'Só um lembrete da próxima parcela do seu projeto:'}</p>${quote(`<b>${esc(String(pay.description || 'parcela'))}</b> · ${money(Number(pay.amount))}<br><span style="color:#8b939a;">${esc(String(p.title || 'projeto'))} · ${late ? 'venceu' : 'vence'} em ${brDate(pay.dueDate)}</span>`)}${pix}<p style="margin:12px 0 0;">${late ? 'Se já pagou, desconsidere e me avise para eu dar baixa.' : 'Se já pagou, pode desconsiderar.'}</p>`,
              ...(panel ? { button: late ? 'ver e pagar' : 'ver no meu painel', url: panel } : {}),
            }),
          }
          const ref = `${pay.id}|${pay.dueDate}`
          const { error } = await db.from('email_log').insert({ user_id: w.user_id, kind, ref })
          if (error) continue // já mandou
          try {
            await send({ user_id: w.user_id, email: to, name: String(cl.name || ''), plan: '', status: '', trial_ends: '', blocked: false }, mail, reply, studio)
            c++
          } catch (e) {
            await db.from('email_log').delete().match({ user_id: w.user_id, kind, ref })
            console.error(e)
          }
        }
      }
    }
    // proposta sem resposta: um lembrete educado para a cliente, X dias depois do envio (uma vez por proposta)
    const { data: qcfgs } = await db.from('workspace').select('user_id, cfg:data->settings->quoteReminders')
    let qn = 0
    for (const w of (qcfgs ?? []) as { user_id: string; cfg?: { on?: boolean; days?: number } }[]) {
      if (!w.cfg?.on || blocked.has(w.user_id) || !isUuid(w.user_id)) continue
      const wait = Math.min(15, Math.max(2, Number(w.cfg.days ?? 3)))
      const { data: ws } = await db.from('workspace').select('settings:data->settings, quotes:data->quotes, clients:data->clients').eq('user_id', w.user_id).maybeSingle()
      if (!ws) continue
      const st = (ws.settings ?? {}) as Record<string, any>
      const studio = String(st.brandName || st.ownerName || 'seu escritório').replace(/\.$/, '')
      const reply = String(st.email || '')
      const clients = new Map(((ws.clients ?? []) as Record<string, any>[]).map((x) => [String(x.id), x]))
      for (const q of (ws.quotes ?? []) as Record<string, any>[]) {
        if (q.status !== 'enviado' || q.clientApproval || !q.sentAt || !isUuid(String(q.shareToken ?? ''))) continue
        if (q.validUntil && day(String(q.validUntil)) < 0) continue
        if (-day(String(q.sentAt)) !== wait) continue
        const cl = clients.get(String(q.clientId))
        const to = String(cl?.email ?? '').trim()
        if (!cl || cl.noReminders || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) continue
        const link = `${SITE}#/proposta/${b64u(w.user_id)}.${b64u(String(q.shareToken))}`
        const num = `#${String(q.number ?? '').padStart(3, '0')}`
        const mail: Mail = {
          subject: `${studio}: conseguiu ver a proposta ${num}?`,
          html: studioLayout({
            studio,
            accent: st.accent,
            eyebrow: 'proposta',
            title: 'Conseguiu ver a proposta?',
            text: `<p style="margin:0 0 12px;">Oi${first(cl.name) ? `, ${esc(first(cl.name))}` : ''}! Passando para saber se você conseguiu ver a proposta${q.title ? ` <b>${esc(String(q.title))}</b>` : ''}.</p><p style="margin:0;">Se quiser ajustar alguma coisa, é só responder este e-mail. E se estiver tudo certo, dá para aprovar direto pelo link.</p>`,
            button: 'ver a proposta',
            url: link,
          }),
        }
        const ref = String(q.id)
        const { error } = await db.from('email_log').insert({ user_id: w.user_id, kind: 'proposta-sem-resposta', ref })
        if (error) continue // já mandou
        try {
          await send({ user_id: w.user_id, email: to, name: String(cl.name || ''), plan: '', status: '', trial_ends: '', blocked: false }, mail, reply, studio)
          qn++
        } catch (e) {
          await db.from('email_log').delete().match({ user_id: w.user_id, kind: 'proposta-sem-resposta', ref })
          console.error(e)
        }
      }
    }
    return json({ ok: true, enviados: n, lembretesClientes: c, lembretesPropostas: qn })
  }

  return json({ erro: 'tipo desconhecido' }, 400)
})
