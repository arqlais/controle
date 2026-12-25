# planê — combinados do projeto

- Marca: **planê**, sempre no feminino ("a planê", "da planê", "na planê"; vale para planê.arquivos, planê.arq e planê.apê) · site useplane.com.br · e-mail equipe.plane@gmail.com · Instagram @sou.plane (ficam em `PLATFORM`, `src/plans.ts`).

- A cada atualização publicada, registre o que mudou em `src/news.ts` (novidades que os assinantes veem ao abrir o sistema): texto curto e geral, sem excesso de detalhe, agrupando mudanças parecidas. Nada de `beta: true` no que já está liberado.
- Emojis só em conversas (mensagens de WhatsApp, chat). Na interface, use ícones/símbolos.
- "R$" sempre com R maiúsculo (use `lower()` de `src/utils.ts` quando precisar mostrar texto em minúsculas).
- Foco visual: notebook e celular. No celular, o que for configuração avançada fica no computador e aparece o aviso `DesktopNote`.
- Antes de publicar: `npx tsc -b` e `npm run test:smoke`. Publicação: push para `main` e `plataforma`.
- Cores: só a paleta azul e rosa do planê (`src/palette.ts` e as variáveis de `src/styles.css`). Nada de verde, amarelo ou vermelho puro na interface; "ok" usa o azul, "atenção" e "urgente" usam os tons de rosa. As cores dos documentos de cada profissional continuam livres. Precisou de cor nova: use `SERIES`/`EXTRA` de `src/palette.ts`; se faltar um tom, acrescente lá um tom apagado que converse com o azul e o rosa (dá para passar por `harmonize()`), nunca uma cor viva solta no código.
- **Três frentes** (plano em `docs/FRENTES.md`, nomes e Instagrams em `src/frentes/frentes.ts`): página principal `#/plane` (raiz para quem não está logado), **planê.arquivos** `#/arquivos` e **planê.arq** `#/arq` (vitrines em `src/frentes/`, mesmo checkout da loja do apê; cada produto tem `frente` e `nicho` em `src/ape/model.ts`) e **planê.apê** (`/ape`). Endereços curtos em `public/arquivos`, `public/arq` (e `public/apzinho`, que abre o apê).
- **planê.apê** (`src/ape/`, guia em `docs/APE.md`): loja do apê e orçamentos dos futuros moradores do San Levi, em `#/ape` (público) e `#/ape-admin` (dona). Tem paleta própria só nas variáveis `--a-*` de `src/ape/ape.css` (a regra azul e rosa acima vale para o planê); mesmo assim, nada de verde, amarelo ou vermelho vivos. Não entra em `src/news.ts` (não é para assinantes).
- **RDL Engenharia** (`src/rdl.ts`, guia em `docs/RDL.md`): sistema separado da empresa do pai da Laís em `useplane.com.br/rdl`, só para ela e o Rogério. Dados em `rdl_workspace`, identidade da RDL (azul-marinho e laranja). Nada da RDL aparece na planê (tudo checa `rdlMode()`) e nada da planê aparece na RDL. Não entra em `src/news.ts`.

## Testes da conta na nuvem e das contas (25/12/2026)
- `npm run test:nuvem`: nuvem de mentira neste computador (`tests/nuvem-servidor.mjs`, roda a função `avisos` real) com profissional em dois aparelhos e cliente pelo link. Rodar quando mexer em `store.tsx`, `avisar.ts`, painel, proposta ou briefing.
- `npm run test:contas`: parcelas, totais, cancelada, despesa mensal.
- Tudo o que é publicado para cliente entra em `components/LinksNoAr.tsx` (tira do ar o que some da conta e mantém a proposta em dia). Não republicar à mão em telas.
