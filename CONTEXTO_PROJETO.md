# GenteSync Enterprise SaaS — Documento Fonte da Verdade

> **Propósito deste arquivo**
> Este documento é a **fonte da verdade** do projeto para humanos e para assistentes de IA. Quem o ler do início ao
> fim deve entender o que o sistema é, como foi construído, o que já foi feito, em que ponto exato o trabalho parou
> e como continuar, como se tivesse participado de toda a conversa anterior.
>
> **Mantenha-o atualizado** a cada mudança relevante (funcionalidade, decisão, bug, configuração) e registre na seção
> [Changelog do contexto](#19-changelog-do-contexto). Complementos: [`CHANGELOG.md`](./CHANGELOG.md) (histórico de
> mudanças), [`ROADMAP.md`](./ROADMAP.md) (planejamento por sprints) e [`README.md`](./README.md) (visão de engenharia;
> **parcialmente desatualizado**, veja a seção 15).
>
> ⚠️ **O repositório é público** (o Italo o deixou privado por algumas horas em 28/11/2026 e o tornou público de novo). Trate-o
> como público: nunca escreva
> pessoais ou dados reais de clientes.

**Última atualização do contexto:** 03/12/2026. **Fases 1 a 6 concluídas e enviadas.** Fase 7: Etapa A pronta; Etapa B
decidida, a fazer. Em 03/12/2026 entrou o bloco "processamento do agente Unimed": **lotes de importação** (migration 014),
eventos da folha só da Conexão RM, faturas com mais de 1.000 linhas, CPF sem zero à esquerda, filtros e paginação,
biblioteca de planilhas atualizada, empresas sem plano e o **diálogo de confirmação** do sistema. Migrations 001..014
aplicadas. Tudo enviado à `main` (perguntar antes de cada push; juntar funcionalidades antes de cada commit). Veja "Onde o trabalho parou" (seção 2) e o
backlog no `ROADMAP.md`.

---

## 0. Leia primeiro (regras de ouro para quem continua o trabalho)

1. **Next.js 16 não é o Next que você conhece.** O `AGENTS.md` manda ler `node_modules/next/dist/docs/` antes de
   escrever código. O projeto usa **Cache Components** e **Partial Prefetching** (seção 4). Ler hora (`new Date()`,
   `Date.now()`) durante o render sem `await io()` gera o alerta "Blocking Route".
2. **Fale em português** com o usuário. Ele prefere respostas diretas, sem jargão, e decisões explicadas.
3. **Nada de passos manuais recorrentes.** O usuário rejeitou botões de "verificação manual": prefere automação
   (webhook, rotina agendada, acompanhamento pela tela). Projete para escalar para muitos clientes.
4. **Antes de mudanças grandes:** criar uma **tag** de retorno. Um **commit único** por etapa. **Pergunte antes de
   dar push** (o push na `main` publica na Vercel automaticamente).
5. **Build Gate:** nunca enviar à `main` sem `next build` limpo (seção 14 explica como rodar sem atrapalhar o servidor
   de desenvolvimento).
6. **Banco de produção é o único banco** (não existe banco de desenvolvimento). Hoje os dados são de teste, mas
   mudanças de schema devem ser **aditivas**, testadas com *dry-run* (transação que termina em erro proposital) e só
   então aplicadas.
7. **Token de escrita do Supabase** (`SUPABASE_ACCESS_TOKEN` no `.env.local`): foi concedido só para as migrations
   aprovadas pelo usuário. **Avise antes de qualquer outra escrita no banco.** Recomendar revogação ao final.
8. **Nunca commitar** `.env*`, segredos nem planilhas com dados reais de pessoas (trate o repositório como se pudesse vazar). A
   `UNIMED_planilha_modelo.xlsx` da raiz **é versionada porque o usuário confirmou que são apenas dados de teste**;
   qualquer outra planilha só entra no git com essa mesma confirmação.
9. **Cabeçalho JSDoc obrigatório** em todo arquivo (seção 13) e **regra de negócio só em `.ts`** (`src/modules`,
   `src/lib`); `.tsx` só apresentação.
   **Interface em widgets reutilizáveis** (padrão do Italo, seção 13): nada de JSX repetido em `page.tsx`.
10. **Teste de verdade:** o usuário valoriza validação com dados reais (sandbox do Asaas, empresa de teste), não só
    compilação.

---

## 1. O que é o projeto

**GenteSync** é um SaaS B2B multi-tenant que automatiza rotinas de RH/Departamento Pessoal para empresas que usam o
**TOTVS RM (RM Labore)**. Opera 100% em nuvem (sem instalador local) e é **modular**: uma conexão segura com o ERP e
uma camada única de governança (RBAC + acesso por módulo) servem a vários módulos/agentes.

O primeiro módulo em produção é **Coparticipação** (agente **Unimed**): pega a planilha de coparticipação da Unimed,
cruza cada pessoa com o cadastro do RM pelo CPF/chapa, grava no **Histórico de Assistência à Saúde** e lança o valor
como desconto na **folha** (envelope de pagamento `PFMOVTEMP`). Há reversão ("botão de pânico").

### Origem
O produto nasceu como um componente **Java (WAR) embarcado no TOTVS Fluig**, repositório
`C:\git_gentesync\gentesync` (documento `CONTEXTO_PROJETO.md` desse projeto). Decidiu-se oferecê-lo **como serviço**
(SaaS) neste repositório (`C:\git_gentesync\gentesync_webapp`). A lógica dos 4 passos do Java foi portada para
TypeScript (seção 18).

### Modelo de negócio (decisões vigentes)
- Cobrança por **assinatura mensal por módulo**. O **usuário escolhe o plano** em `/billing`; cada plano tem um
  **limite de vidas por ciclo de cobrança** (decisão de 28/11/2026 com o Italo). A faixa de funcionários declarada no
  cadastro é só uma **sugestão** de plano. Vidas acima do limite ficam **sem processamento** ("Fora do plano").
- **Uma carga gratuita** por módulo (uma fatura processada até o envio ao RM), limitada a `free_load_max_lives` vidas (50,
  o menor plano; parâmetro em `billing_settings`); depois exige plano.
- Provedor de pagamento: **Asaas** (sandbox hoje), isolado para permitir troca.
- Cada **empresa (CNPJ)** é um cliente no Asaas, agrupado em **"GenteSync"**.

---

## 2. Estado atual (snapshot em 29/11/2026)

| Área | Situação |
| :--- | :--- |
| Autenticação, onboarding empresarial (CNPJ/CEP via BrasilAPI), RBAC, equipe | ✅ Pronto |
| Agente Unimed (upload → auditoria → histórico → envelope → reversão), em lotes | ✅ Pronto |
| Menu agrupado por módulo | ✅ Pronto |
| Acesso por módulo + carga gratuita (telas e APIs) | ✅ Pronto, testado com empresa de teste |
| `agent_runs` + Dashboard/Histórico lendo `agent_runs` | ✅ Pronto |
| Hardening de RLS (migration 003) e modelo de billing (migration 004) | ✅ Aplicadas no banco |
| Checkout Asaas (cliente no grupo, assinatura, fatura hospedada) | ✅ Pronto, testado no sandbox |
| Webhook `/api/webhooks/billing` + reconciliação automática (tela + cron) | ✅ Código pronto, testado localmente |
| Deploy na Vercel (`https://gentesync.vercel.app`) | ✅ No ar com o commit `7948160` |
| Variáveis `ASAAS_WEBHOOK_TOKEN` e `CRON_SECRET` na Vercel | ✅ Cadastradas pelo Italo (valem a partir do próximo deploy) |
| Webhook cadastrado no Asaas | ✅ Cadastrado em 28/11/2026 (`GenteSync`, 11 eventos, envio sequencial); já recebeu `PAYMENT_CREATED` real. Existe outro webhook, criado pelo Italo, para `/api/webhook/payments/asaas` (rota inexistente, 404): remover ou corrigir |
| Interface em widgets reutilizáveis (padrão do Italo) | ✅ Pronto (`fd8832f`) |
| **Fase 1** — planos por vidas escolhidos pelo usuário (migration 005, `PlanSelector`, checkout com `planCode`, vencimento D+3) | ✅ Pronto (`1f87372`), testado no sandbox |
| **Fase 2** — pagamento no site: Pix e boleto (`PaymentPanel`, `/api/billing/payment`); cartão só na fatura do Asaas | ✅ Pronto (`5ea9550`). Pix testado pelo usuário em 29/11/2026 (depois de cadastrar um dispositivo no painel do Asaas); no sandbox, o QR Code é pago pelo próprio painel do Asaas |
| **Fase 3** — limite de vidas no agente Unimed (migration 006, status 9 "Fora do plano", aviso no upload, readmissão automática, carga grátis com `free_load_max_lives`) | ✅ Pronto, testado com sessão real (upload acima do limite, vida repetida, estorno e readmissão) |
| **Fase 5 A–C** — painel `/admin`: administradores com MFA, parâmetros, planos e preços (propagação ao próximo ciclo), clientes, controle do Asaas, auditoria imutável | ✅ Pronto, testado com MFA real (TOTP calculado no teste) e sessão real |
| **Fase 5 D** — entrar no sistema do cliente (modo suporte, proprietário por 2 h, prazo imposto pelo banco) | ✅ Pronto, 22 verificações ponta a ponta |
| **Fase 5 E** — desconto, cortesia, carga grátis extra (migration 009, preço efetivo por vencimento) | ✅ Pronto, testado no sandbox (valores conferidos no Asaas) |
| **Fase 6** — planos dinâmicos (CRUD, público/privado, destaque, vitrine reutilizável), campanhas e cupons | ✅ Pronto (3 etapas, commits locais), testado ponta a ponta com checkout real no sandbox |
| **Fase 4** — upgrade (agora, com cobrança avulsa da diferença proporcional), downgrade agendado, troca pelo admin (3 modos), cancelamento no fim do período e reativação | ✅ Pronto, 37 verificações ponta a ponta no sandbox |
| **Fase 7 A** - "Plano & Assinatura" no menu do proprietário, card "Seu plano" (vidas do ciclo, "Alterar plano", atalho de upgrade com convite perto do limite ou com vidas fora do plano) | ✅ Pronto, testado com sessão real e renderização |
| **Fase 7 B** - downgrade com atrito leve e cancelamento em etapas com ofertas de retenção (configuráveis no admin), pausa da assinatura, aviso ao admin por e-mail e no painel | ⏳ Decidido, a fazer (seção 10) |
| Teste de pagamento ponta a ponta | ✅ 29/11/2026: Pix pago no painel do sandbox; webhook `PAYMENT_RECEIVED` processado, cobrança `confirmed`, assinatura `active` e módulo liberado sozinho |
| Preços reais, tela de administrador de billing, estorno/chargeback, Asaas produção, NFS-e, Pix Automático | ❌ Backlog |

### Onde o trabalho parou
**03/12/2026, tudo enviado à `main` e em produção (commits do bloco "processamento do agente Unimed" e do painel de
conciliação + auditoria por pessoa):**
- **Lotes** (pedido do Italo): cada importação é um lote "Contrato X · Lote N · Mês/AA"; competência = mês da fatura,
  informada no upload com sugestão pelo nome do arquivo; folha preenchida com o mesmo mês; mesmo contrato + mesma competência
  bloqueado, salvo **planilha complementar** confirmada; numeração sequencial por empresa que nunca se repete
  (`agent_batch_counters`). Seção 8, "Lotes". **O Italo ainda vai confirmar** que a competência é o mês da fatura.
- **Eventos da Folha** só da Conexão RM (4 eventos, só leitura na tela; rotas recusam com 422 se faltar cadastro).
- **Faturas grandes:** leitura completa paginada (antes 1.000 linhas: cards errados e, no envio ao RM, valor parcial por
  pessoa); seletor de lotes pelas execuções; card "Total na Planilha" com lidas/rejeitadas.
- **CPF sem zero à esquerda** (arquivo com coluna numérica) completado antes da validação: o CSV do SEBRAE passou de 2.314
  para 3.413 linhas válidas.
- **Tabelas** Analítica e Sintéticas com filtros e paginação (`AnalyticTable`, `PreviewTable`, `table-pagination`).
- **Diálogo de confirmação** do sistema (`components/confirm-dialog.tsx`, `useConfirm`): substituiu os 12 `window.confirm`.
- **Painel de conciliação** do lote (Base, Agrupado Histórico, Agrupado Envelope e situação com a diferença explicada),
  entre os botões e as tabelas; recém-importado mostra só a orientação "Rode 1. Auditar no RM".
- **Auditoria uma vez por pessoa:** 278 consultas ao RM em vez de 3.413 no CSV do SEBRAE (44 s, 10 rodadas); resultado
  idêntico (seção 8). Auditoria de teste feita numa empresa temporária, já apagada; o lote do SEBRAE da empresa 1 continua
  auditado pela tela pelo usuário (mesmo resultado).
- **Empresas sem plano** (assinatura `manual`): o painel define o plano inicial sem cobrança.
- **SheetJS/xlsx 0.20.3** em `vendor/` (corrige 2 CVEs); `.vscode/` com Tailwind v4 e ESLint; ESLint sem problemas.
- **CSV do SEBRAE removido do GitHub** (histórico reescrito com force push); `artefatos/` ignorada pelo git; o arquivo fica
  só na máquina do usuário (`artefatos/` e `Documents\GenteSync_artefatos`).

**Antes (02/12/2026), também em produção:**
- Fase 4 enviada; **Fase 7 Etapa A** ("Plano & Assinatura" no menu do proprietário, card "Seu plano" com vidas do ciclo e
  atalho de upgrade).
- **Segurança:** migration 012 (RLS por papel em `unimed_staging` e `rm_connections`) e 013 (staging gravado só pelo
  servidor; o usuário só lê). Fecha o desvio do limite de vidas pela API pública. Testado na produção.
- **Bug corrigido:** cobrança do próximo ciclo não reconhecida em assinatura reativada (`chargesForNextCycle`).
- **Testes feitos:** carga grátis com 50 vidas e readmissão "Fora do plano" por webhook real.
- **Migrations reconciliadas:** 001 limpa e 002 reescrita; 001..013 num banco vazio reproduzem a produção.
- **README reescrito**; CHANGELOG sem duplicatas.
- **Autenticador do Italo:** ele disse que cadastrou, mas em 03/12/2026 o admin só tinha os 2 autenticadores do Euder
  ("Euder-Gentesync" e "Euder-GenteSync-Browser"); confirmar com ele.

**Próximo:** Fase 7 Etapa B (seção 10) ou a etapa de **testes automatizados** (Vitest). **Pendentes com o usuário:** papéis e permissões (ele vai discutir com o Italo; ex.:
o operador poder "Excluir Carga", hoje só owner/admin pela permissão `agent:panic`; **não mexer até decidirem**); carga grátis
extra para assinatura cancelada (deixar quieto); provedor de e-mail (Resend sugerido; falta saber se há domínio próprio);
banco de desenvolvimento (aguarda a senha do banco). O texto abaixo é o estado de 01/12/2026.

Em 01/12/2026 ficou pronta a **Fase 4** (seção 10): troca de plano pelo cliente e pelo painel, cancelamento e reativação, com a
migration 011. Validada com `tsc`, `eslint`, `next build` e 37 verificações ponta a ponta no sandbox. **Commit local, ainda não
enviado à `main`: perguntar ao usuário antes do push.** Com as Fases 1 a 6 prontas, o próximo trabalho vem do backlog
(`ROADMAP.md`, seção 16): preços reais, fluxo de retenção no cancelamento (o usuário quer pensar depois), Asaas de
produção e NFS-e, política de estorno/chargeback, webhook duplicado do Italo, teste da carga grátis com limite (empresa de
teste 2), README. A empresa de teste 1 ficou no plano de 200 vidas, **ativa com uma assinatura nova no Asaas**
(`sub_7pwo962hmwy9fyyj`, criada pela reativação do teste; a antiga `sub_anb9eopsnxfv5k98` foi removida), com a cobrança de
janeiro `pay_0_n9ok5hv9vfxv5g` (R$ 199, vence 01/01/2027) e uma diferença de teste de R$ 200 recebida no sandbox
(`pay_0_rkjjvlevi1yt2m`, "recebido em dinheiro").
---

## 3. Ambientes e acessos (sem segredos)

| Item | Valor / observação |
| :--- | :--- |
| Repositório | `https://github.com/italoribeiro/gentesync_webapp` (**público**; ficou privado por algumas horas em 28/11/2026), branch `main` |
| Produção | `https://gentesync.vercel.app/` — a Vercel publica a cada push na `main` |
| Supabase | **Um único projeto** (produção = desenvolvimento). Dados atuais são de teste |
| Asaas | **Sandbox** (`https://api-sandbox.asaas.com`). Conta **compartilhada** com outro produto do Italo (assinaturas "Ekonomi Premium" e 2 webhooks dele): nunca tocar no que não tem prefixo `gentesync:` |
| Node | **22.23.4** via nvm-windows (`nvm use 22.23.4`); as libs `@supabase/*` exigem Node ≥ 22 |
| Servidor local | `npm run dev` em `http://localhost:3000` (iniciado pelo usuário) |
| Git local → remoto | `origin` é HTTPS e **não autentica em terminal sem TTY**. Envie com a URL SSH: `git push git@github.com:italoribeiro/gentesync_webapp.git main` (a chave SSH do usuário autentica como colaborador) |

### Variáveis de ambiente (nomes; valores ficam no `.env.local` e na Vercel)

| Variável | Uso |
| :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Cliente Supabase (navegador e SSR) |
| `SUPABASE_SERVICE_ROLE_KEY` | Client admin (somente servidor; ignora RLS) |
| `ENCRYPTION_KEY` | AES-256-GCM (64 hex) das senhas do RM. **Deve ser a mesma** em todos os ambientes, pois o banco é um só |
| `ASAAS_API_URL` | `https://api-sandbox.asaas.com` (produção: `https://api.asaas.com`). O código valida o host |
| `ASAAS_API_KEY` | Chave de API. **Começa com `$`**: no `.env.local` escreva `\$aact_...` (o Next expande `$`); na Vercel, **sem** a barra |
| `ASAAS_WEBHOOK_TOKEN` | Valor enviado pelo Asaas no header `asaas-access-token`; 32–255 caracteres |
| `CRON_SECRET` | Segredo do cron (a Vercel o envia como `Authorization: Bearer`). Sem ele a rota responde 503 |
| `GEMINI_API_KEY` | Vazia e **não usada** (reservada ao Sprint 6) |
| `SUPABASE_ACCESS_TOKEN` | **Só ferramentas locais** (Management API para migrations). Nunca vai para a Vercel. Recomendar revogação |

---

## 4. Stack e particularidades do Next 16

- **Next.js 16.4.6** (App Router, Turbopack), **React 19.3**, **TypeScript** estrito, **Tailwind CSS 4.3**,
  **Supabase** (`@supabase/ssr`, `@supabase/supabase-js`), **zod**, **xlsx** (parser da planilha), **lucide-react**.
- `next.config.ts`: `cacheComponents: true`, `partialPrefetching: true`.
- **Cache Components:** qualquer acesso a dados de requisição (cookies) deve ficar dentro de `<Suspense>`. Ler a hora
  durante o render exige `await io()` (import de `next/cache`). Por isso `createClient()` (`lib/supabase/server.ts`) e
  `loadModuleAccess()` chamam `await io()`, e `evaluateModuleAccess` recebe `now` como parâmetro **obrigatório**
  (nunca `new Date()` como valor padrão).
- `maxDuration` em rota de API continua válido (usado no cron).
- Não há `middleware`/`proxy`: a proteção é feita por guardas nos layouts e nas rotas.
- Rotas autenticadas por cookie da Supabase; para testar rotas protegidas por script, monte o cookie
  `sb-<ref>-auth-token` com `base64-` + base64url da sessão (dividido em pedaços de 3180 caracteres).

---

## 5. Estrutura do código

```
src/
├── app/
│   ├── (auth)/login/                 # Login e criação de conta
│   ├── (dashboard)/                  # Shell autenticado (layout.tsx: sessão, onboarding, menu, cadeado por módulo)
│   │   ├── dashboard/                # KPIs (lê agent_runs)
│   │   ├── agents/                   # layout.tsx = guarda de módulo (redireciona p/ /billing se bloqueado)
│   │   │   └── unimed-copart/        # Agente Unimed (page + components)
│   │   ├── history/                  # Histórico de cargas (leitura; sem guarda de assinatura)
│   │   ├── billing/                  # Plano, estado de acesso, checkout, cobranças (acompanha pagamento sozinha)
│   │   └── settings/{rm,team}/       # Conexão RM e Equipe (só RBAC; livres de assinatura)
│   ├── onboarding/                   # Cadastro empresarial completo
│   ├── api/
│   │   ├── agents/unimed/            # upload, staging, audit-chunk, sync-history-chunk, sync-envelope-chunk, revert-envelope
│   │   ├── billing/{checkout,summary,sync,payment}/   # payment = dados de Pix/boleto da cobrança em aberto
│   │   ├── cron/billing-sync/        # Rotina agendada (Vercel Cron)
│   │   ├── webhooks/billing/         # Webhook do Asaas (público, autenticado por token)
│   │   ├── dashboard/summary/  auth/permissions/  onboarding/  settings/{rm,rm/test,team}/
│   └── page.tsx robots.ts sitemap.ts manifest.ts layout.tsx   # Landing + SEO
├── components/                       # Widgets compartilhados (kebab-case): view-card, alert-banner, status-pill, page-header,
│                                     #   empty-state, sidebar-nav-link, sidebar-module-group, dashboard-sidebar,
│                                     #   copy-field, segmented-control, data-table, kpi-card, side-panel, confirm-dialog
│                                     #   (useConfirm: perguntas Sim/Não), table-pagination
│   └── plans/                        #   plan-card, plan-grid, plans-showcase (vitrine reutilizável: home, cobrança, painel)
├── app/admin/                        # Painel da plataforma: mfa/ (2ª etapa) e (painel)/ (layout com guarda + telas)
├── app/api/admin/                    # APIs do painel (overview, settings, plans, clients, clients/[id], sync, support, monitor, security-log)
├── app/api/support/exit/             # Sair do modo suporte (chamado pela faixa no sistema do cliente)
├── lib/admin/                        # guard, route, audit, settings, plans, clients, monitor, overview, support, commercial,
│                                     #   campaigns, coupons
├── modules/admin/                    # settings-registry, price-change, overview, admin-labels (puros)
├── lib/
│   ├── supabase/{client,server,admin}.ts   # server.ts: createClient (com io()) e getActiveOrgContext
│   ├── rbac.ts rbac-guard.ts               # Papéis e permissões
│   ├── subscription-guard.ts               # Acesso por módulo: loadModuleAccess, requireModuleAccess,
│   │                                       #   guardAgentOperation, finalizeFreeLoadIfDone, guardErrorResponse
│   ├── agent-runs.ts                       # agent_runs: registerUploadRun, refreshAgentRunStatus, deleteAgentRun
│   ├── audit-log.ts crypto.ts
│   ├── rm/{client,lookup,health-history,pay-envelope}.ts   # SDK do TOTVS RM (portado do Java)
│   └── billing/
│       ├── asaas/{client,customers,subscriptions,payments}.ts   # TODO o código específico do Asaas
│       ├── plans.ts checkout.ts charges.ts webhook.ts sync.ts reconcile.ts open-charge.ts
├── modules/                          # Regras de negócio PURAS (sem I/O) — testáveis
│   ├── billing/{module-access,billing-state,asaas-mapping,reconcile-policy,entitlements,billing-labels}.ts
│   ├── navigation/module-registry.ts # Módulos e itens de menu como dados
│   ├── unimed/{parser,map-reduce,run-status}.ts
│   ├── dashboard/summary.service.ts  onboarding/{validators,lookup.service}.ts  team/  auth/
└── services/                         # Clientes HTTP tipados consumidos pela UI
scripts/register-asaas-webhook.mjs    # Provisionamento do webhook (idempotente; --apply)
scripts/grant-platform-admin.mjs      # Concede/retira acesso ao /admin (ensaio por padrão; --create, --revoke, --apply)
scripts/apply-migration.mjs           # Aplica migration pela Management API: ensaio por padrão, --apply para gravar
supabase/migrations/001..014_*.sql    # Ver seção 6
vercel.json                           # Cron diário
```

---

## 6. Banco de dados (Supabase / Postgres)

### Migrations (aplicadas manualmente, nesta ordem)
- `001_initial_gentesync.sql`: `organizations`, `organization_members`, `rm_connections`, `unimed_staging`, RLS e
  `user_organization_ids()` (estrutura inicial; corrigida em 02/12/2026: o trecho da 002 que estava colado no fim saiu).
- `002_saas_onboarding_runs.sql` (**reescrita em 02/12/2026**; estava vazia): `agent_runs`, `create_tenant_for_user`, colunas
  de assinatura legadas e de cadastro em `organizations`, colunas de lote/sincronização em `unimed_staging`, `audit_logs`,
  políticas de leitura `select_own_organization`/`select_own_membership`, permissões das tabelas base (`anon` sem acesso) e a
  RLS automática (`rls_auto_enable` + gatilho `ensure_rls`). Tudo isso existia só no banco real. Tolerante a rodar de novo
  (não desfaz a política da 008).
- `003_security_hardening.sql`: remove `authenticated_insert_organizations` e `authenticated_insert_own_membership`.
- `004_billing_foundation.sql`: tabelas de billing, triggers de imutabilidade, RLS e `claim_free_load`.
- `014_unimed_batches.sql` (**aplicada em 03/12/2026**): **lotes de importação** (pedido do Italo: o número do contrato se
  repete todo mês e não identifica a importação). `agent_runs` = lote: `reference_key` = id do lote, `batch_number` (Lote 1, 2,
  3... por empresa, via `agent_batch_counters` + `next_batch_number()` atômico; número nunca reaproveitado),
  `contract_number`, `competence` (mês da fatura, 1º dia). `unimed_staging.batch_id` e `plan_usage_lives.reference_key` =
  id do lote. Lotes antigos convertidos (Lote 1, competência nula). **O código implantado antes do lote não funciona com
  esta migration: publicar o código do lote junto.**
- `013_staging_server_only_writes.sql` (**aplicada em 02/12/2026, depois do deploy de `5c9e280`; testada na produção**): o usuário só lê `unimed_staging`; remove as políticas de escrita da 012 e as permissões de
  insert/update/delete e da sequência. Todas as gravações passam pelas rotas `/api/agents/unimed/*` com a `service_role`
  (`stagingDb = createAdminClient()`, sempre filtrando `organization_id`), depois de `guardAgentOperation` (permissão,
  acesso ao módulo) e do limite de vidas no upload.
- `012_rls_staging_rm_by_role.sql` (**aplicada em 02/12/2026**): RLS por papel. `unimed_staging`: leitura para membro ativo,
  escrita só para `owner`/`admin`/`operator` (`agent:execute`); `rm_connections`: leitura para membro ativo, escrita só para
  `owner`/`admin` (`rm:configure`; antes um operador ou visualizador podia trocar o `host_url` e receber a senha do RM enviada
  pelo servidor). Removida a política duplicada `members_all_unimed_staging`, que ignorava o prazo do modo suporte. Função
  `user_organization_ids_with_role(text[])` (SECURITY DEFINER, respeita `support_expires_at`). Testada com usuários reais de
  cada papel (28 verificações).
- `011_plan_changes.sql` (**aplicada em 01/12/2026**): `billing_expected_charges.charge_kind` (`subscription` | `proration`;
  o índice único de competência vale só para `subscription`), `module_subscriptions.pending_plan_id`,
  `pending_plan_effective_on`, `cancel_requested_at`, `cancel_reason`; tabela `plan_changes` (histórico de trocas, com a
  cobrança da diferença e os descontos de preço promocional encerrados, para desfazer).
- `010_dynamic_plans_marketing.sql` (**aplicada em 01/12/2026**): `plans` com `employee_range_code` opcional (removido o
  índice "um plano ativo por faixa"), `description`, `features text[]`, `is_public`, `highlight_label`, `archived_at`,
  `created_by`; política de leitura de `plans` para autenticados = ativos, públicos e não arquivados; `plan_assignments`
  (plano privado por empresa); `marketing_campaigns`; `coupons` + `coupon_redemptions` (um uso por empresa);
  `subscription_discounts` com `kind = price` (preço promocional), `price_cents`, `source` (admin|campaign|coupon),
  `campaign_id`, `coupon_id`.
- `009_commercial_actions.sql` (**aplicada em 30/11/2026**): `subscription_discounts` (desconto por empresa/módulo: `kind`
  percent|fixed, `percent_off`/`amount_off_cents`, janela de vencimentos `[starts_on, ends_on)`, `apply_to_open_invoice`,
  motivo, quem criou/encerrou; só `service_role`); `module_subscriptions.courtesy_until`, `courtesy_plan_id`,
  `free_load_round`, `free_load_max_lives`.
- `008_support_access.sql` (**aplicada em 30/11/2026**): `organization_members.support_expires_at` (vínculo de suporte do
  painel); a política `select_own_membership` (para `authenticated`) e `user_organization_ids()` ignoram vínculo de suporte
  vencido — como as demais políticas consultam `organization_members` por subconsulta, o prazo vale para todas as tabelas;
  as funções da Equipe (`get_organization_members_with_email`, `add_…`, `remove_…`) checam o prazo e não listam vínculos de
  suporte.
- `007_platform_admin.sql` (**aplicada em 29/11/2026**): `platform_admins`, `platform_audit_logs` (imutável por trigger),
  `module_subscriptions.contracted_price_cents` (preenchida com o preço do plano nas assinaturas existentes) e
  `billing_settings.first_due_days = 3`.
- `006_plan_usage_lives.sql` (**aplicada em 29/11/2026**): tabela `plan_usage_lives` (vidas admitidas por ciclo e fatura;
  só `service_role`) e `billing_settings.free_load_max_lives = 50`.
- `005_plans_by_lives.sql` (**aplicada em 28/11/2026**): `plans.max_lives` (limite de vidas; `null` = sem limite numérico) e
  `plans.sort_order`; renomeia os planos para "Coparticipação · até N vidas". Aplicar migrations com
  `node scripts/apply-migration.mjs --file supabase/migrations/NNN_x.sql [--verify "<sql>"]` (ensaio: roda e desfaz) e,
  depois de aprovado, o mesmo comando com `--apply`.
- **Sem *drift* desde 02/12/2026:** aplicar 001..012 em ordem num banco novo reproduz a estrutura da produção. Conferido com
  um Postgres 17 local (PGlite, com o mínimo do Supabase simulado: papéis `anon`/`authenticated`/`service_role`, `auth.users`,
  `auth.uid()` e as permissões padrão do schema `public`), comparando tabelas, colunas, restrições, índices, políticas,
  funções, triggers, permissões de tabela/função/sequência e os dados de referência (5 planos, 5 faixas, 3 parâmetros): zero
  diferenças. Ferramentas em `%TEMP%\gs_mig` (`snapshot.sql`, `snap_prod.cjs`, `replay.mjs`, `diff.mjs`, `extra.mjs`); rodar
  de novo a cada migration nova para garantir que a produção não volte a divergir. **Para criar um banco novo:** projeto
  Supabase novo, depois `node scripts/apply-migration.mjs --file supabase/migrations/NNN_x.sql --apply` de 001 a 012, com o
  `.env.local` apontando para ele. A 001 não é tolerante a repetição (só para banco vazio).

### Tabelas
| Tabela | Observações |
| :--- | :--- |
| `organizations` | Empresa: `name`, `cnpj` (único), endereço, contatos, `admin_*`, `qtd_coligadas`, `operadoras text[]`, `faixa_funcionarios` (texto autodeclarado). Colunas **legadas e não usadas pelo app:** `plan`, `subscription_status` (o onboarding ainda grava `inactive`), `trial_ends_at` |
| `organization_members` | `(organization_id, user_id)` PK; `role`: `owner`, `admin`, `operator`, `viewer`; `support_expires_at` (só no vínculo de suporte do painel: o acesso termina neste instante) |
| `rm_connections` | Uma por organização; `host_url`, `auth_user`, `encrypted_auth_pass` (AES-256-GCM), rotas, códigos de sentença/coligada, eventos (verbas) |
| `unimed_staging` | Linhas da planilha + enriquecimento do RM + `status_integracao` 1–8, `recibo_rm`, `motivo_erro`. Colunas legadas NOT NULL com default (`history_synced`, `envelope_synced`, `status`, `batch_id`, `competence`, `amount_cents`): um *bulk insert* com chaves heterogêneas as zera para `null` e viola NOT NULL |
| `agent_runs` | Uma linha por carga: `agent_slug`, `reference_key` (= `num_contrato`), `status`, `total_rows`, `total_amount`, `metadata` (`arquivo`, `statusCounts`...). Único por `(organization_id, agent_slug, reference_key)` |
| `audit_logs` | Trilha de auditoria (INSERT por membro; SELECT só `owner`/`admin`). Hoje só a rota de equipe escreve nela |
| `employee_ranges` | `code` (`ate_50`, `51_200`, `201_500`, `501_1500`, `acima_1500`) ↔ `label` (texto exato do onboarding) |
| `plans` | Por módulo: `code`, `name`, `price_cents`, `billing_cycle`, `checkout_enabled` (false = "sob consulta"), `max_lives`, `sort_order`, `employee_range_code` (faixa que o plano **sugere**). Planos: `copart_ate_50` (50 vidas, R$ 99), `copart_51_200` (200, R$ 199), `copart_201_500` (500, R$ 399), `copart_501_1500` (1.500, R$ 799), `copart_acima_1500` (sob consulta). **Preços fictícios** |
| `module_subscriptions` | Uma por `(organization_id, module_slug)`: `status` (`inactive`, `pending`, `active`, `past_due`, `canceled`), `provider`, `external_customer_id`, `external_subscription_id`, `current_period_end`, `past_due_since`, `canceled_at`, **`free_run_id`/`free_load_claimed_at`/`free_load_completed_at`** (sem FK, de propósito: estornar a execução não devolve a carga grátis) |
| `billing_settings` | Chave/valor editável pelo painel (catálogo `modules/admin/settings-registry.ts`): `grace_days_past_due = 5`, `free_load_max_lives = 50`, `first_due_days = 3` |
| `platform_admins` | Administradores do painel `/admin` (`user_id`, `label`). Só `service_role`. Gerenciar com `scripts/grant-platform-admin.mjs` |
| `platform_audit_logs` | Toda alteração feita pelo painel: `admin_user_id`, `action`, `target_type/id`, `organization_id`, `before_data`, `after_data`, `reason`. **UPDATE/DELETE bloqueados por trigger.** Contém linhas dos testes automáticos de 30/11/2026 (`setting.update` first_due_days 4↔3, `plan.update` copart_51_200 199↔209, `client.sync`, `mfa.*`) |
| `plan_changes` | Histórico de trocas de plano: de/para, `kind` (upgrade/downgrade/lateral), `origin` (customer/admin), `mode`, `effective_on`, `proration_cents`, `external_charge_id`, `ended_discounts`, `status` (scheduled/applied/canceled). Só `service_role` |
| `plan_assignments` | Planos privados liberados por empresa. Só `service_role` |
| `marketing_campaigns` | Campanhas: oferta (`percent`/`fixed`/`price`), `plan_ids` (nulo = todos), `[starts_on, ends_on]` (inclusive), `audience` (new / new_and_existing), `duration_months`, `ended_at`. Só `service_role` |
| `coupons`, `coupon_redemptions` | Cupons (código em maiúsculas, validade, `max_redemptions`, `duration_months`, `plan_ids`) e usos (único por cupom e empresa). Só `service_role` |
| `subscription_discounts` | Descontos por empresa (histórico completo; encerrar = antecipar `ends_on`). Só `service_role` |
| `plan_usage_lives` | Vidas admitidas no plano: `(organization_id, module_slug, cycle_key, life_key, reference_key)` único. Vidas usadas no ciclo = `count(distinct life_key)`. Só `service_role` |
| `billing_events` | Webhooks recebidos; único `(provider, external_event_id)` (idempotência); `processed_at`, `processing_error` |
| `billing_provider_requests` | **Auditoria imutável** de tudo que enviamos ao provedor (request antes do envio; resposta preenchida uma única vez; DELETE bloqueado por trigger) |
| `billing_expected_charges` | **Razão do que esperamos receber** (batimento de contas): `expected_amount_cents`, `received_amount_cents`, `status` (`expected`, `confirmed`, `overdue`, `divergent`, `canceled`, `refunded`), `notes`. DELETE bloqueado por trigger |

### Funções
`user_organization_ids()`, `create_tenant_for_user()` (não usada pelo onboarding atual), `add_organization_member_by_email()`,
`remove_organization_member()`, `get_organization_members_with_email()` (todas `SECURITY DEFINER`),
`rls_auto_enable()` (*event trigger*: liga RLS em tabela nova do schema `public`), `claim_free_load(org, módulo, run)`
(reserva atômica; só `service_role`), `set_updated_at()`, `billing_block_delete()`, `billing_provider_requests_guard()`.

### RLS e privilégios (resumo pós-003/004)
- Membros leem/escrevem (via RLS por `user_organization_ids()` ou subconsulta de membership): `rm_connections` e
  `unimed_staging`. ⚠️ Isso permite a um `viewer` escrever direto pela API pública do Supabase, passando por cima do
  RBAC do app (dívida técnica; as rotas que chamam o RM estão protegidas pelo guarda).
- **`agent_runs`: o papel `authenticated` NÃO tem nenhum privilégio de tabela** (ACL real: só `Dxtm`). Existe uma política
  de RLS `ALL`, mas sem o `GRANT` o Postgres nega antes (`permission denied for table agent_runs`). Por isso **todo
  acesso a `agent_runs` é feito pelo servidor com a `service_role`**, sempre filtrando pela organização já validada
  (`lib/agent-runs.ts`, `ensureAgentRunId` em `subscription-guard.ts` e `api/dashboard/summary`). Nunca leia ou
  grave `agent_runs` com o client do usuário.
- `organizations` e `organization_members`: **somente SELECT** para o usuário; escritas pelo servidor (`service_role`).
- `module_subscriptions`, `plans`, `employee_ranges`: SELECT para autenticados (assinaturas só da própria organização).
  `billing_expected_charges`: SELECT só `owner`/`admin`.
- `billing_settings`, `billing_events`, `billing_provider_requests`: **sem acesso** para `anon`/`authenticated`.
- **Toda escrita de billing é feita pelo servidor com a `service_role`.**

---

## 7. Segurança, papéis e guardas

- **Papéis** (`lib/rbac.ts`): `owner` (tudo, inclui `billing:manage`), `admin` (RM, equipe, operar, pânico),
  `operator` (`agent:execute`, `agent:view`), `viewer` (`agent:view`).
- **Defesa em profundidade:** nenhuma restrição depende de esconder botão. Páginas usam guardas nos layouts; APIs usam
  `guardAgentOperation` (RBAC + acesso ao módulo) e devolvem **403** (RBAC) ou **402** (módulo bloqueado, com
  `mensagem` exibida pela UI).
- **Webhook:** header `asaas-access-token` comparado em tempo constante; **cron:** `Authorization: Bearer CRON_SECRET`
  em tempo constante, e **fail-closed** (sem segredo, 503).
- **Segredos:** senha do RM cifrada (AES-256-GCM); chave de API do Asaas nunca é gravada na auditoria; o `authToken` do
  webhook é omitido na auditoria do script de cadastro.
- **Incidente de 28/11/2026 (corrigido):** o Dashboard, o Histórico e o agente quebraram em produção com `permission denied for table agent_runs`, porque o código novo acessava a tabela com o client do usuário e os testes só tinham usado a `service_role`. **Lição: teste sempre com uma sessão real de usuário (cookie), não só com a `service_role`.**
- **Falha de segurança já corrigida (migration 003):** um usuário autenticado podia criar organização `active` ou
  entrar como `owner` de qualquer organização pela API pública.

---

## 8. Agente Unimed (módulo Coparticipação)

### Máquina de estados (`unimed_staging.status_integracao`)
| Status | Significado | Como chega |
| :--- | :--- | :--- |
| 1 | A processar | Upload |
| 2 | Válido | Auditoria achou o beneficiário no RM |
| 3 | Alerta (demitido) | Auditoria: situação `D`. **Terminal** (não segue para histórico) |
| 4 | Erro RM | Não localizado. **Terminal** |
| 5 | Histórico OK | Gravado em `FopHstAssistenciaSaudeData` |
| 6 | Erro histórico | RM recusou (disjuntor se período/folha fechada) |
| 7 | Envelope OK | Lançado em `FopLancExternoData` (`PFMOVTEMP`); `recibo_rm` guarda a chave para reversão |
| 8 | Erro envelope | RM recusou |
| 9 | **Fora do plano** | Upload: a vida passou do limite do plano no ciclo (`motivo_erro` explica). Não é processada (as rotas só leem 1/2/5/6/8); volta a 1 sozinha quando há espaço (pagamento, renovação, troca de plano, estorno de outra fatura). Não impede a conclusão da execução nem da carga grátis. Sem DDL |
Reversão ("botão de pânico"): DELETE no RM, 7 volta para 5.

### Rotas (todas por lotes/chunks, por limite de tempo serverless)
`POST /api/agents/unimed/upload` (planilha .xlsx/.xls/.csv + `competencia` → lote novo no staging) · `audit-chunk` (consulta o
RM, paralelo controlado) · `sync-history-chunk` (Map-Reduce, disjuntor) · `sync-envelope-chunk` (Map-Reduce, upsert
silencioso POST→PUT) · `revert-envelope` · `GET /staging?lote=` (lotes da empresa + linhas do lote) · `DELETE /staging?lote=`
(Excluir Carga). Todas as rotas de operação recebem `loteId` (uuid); a guarda devolve 404 para lote inexistente (não cria
mais execução). O front orquestra os loops em `services/unimed-agent.service.ts`.

### Lotes de importação (03/12/2026, migration 014)
- O número do contrato se repete todo mês; cada importação é um **lote** = linha de `agent_runs` (`reference_key` = id do
  lote, `batch_number`, `contract_number`, `competence` = 1º dia do mês da fatura). `unimed_staging.batch_id` e
  `plan_usage_lives.reference_key` apontam para o lote. Rótulo: `batchLabel` ("Contrato 51994042060 · Lote 3 ·
  Novembro/26"); lotes antigos aparecem com "competência não informada".
- Numeração: `next_batch_number(org, agente)` (contador atômico `agent_batch_counters`), nunca reaproveitada.
- Upload: competência obrigatória (`AAAA-MM`), sugerida por `suggestCompetence` (mês do nome do arquivo, senão o atual).
  Mesmo contrato + mesma competência → 409 `DUPLICADO` com `podeConfirmarComplemento`; a tela pergunta no diálogo e reenvia
  com `confirmarComplemento=true` (`metadata.complemento = true`). Falha no meio desfaz linhas, vidas e o lote.
- A competência da folha (Ano/Mês Comp.) vem preenchida com o mês do lote. Regras puras em `modules/unimed/batch.ts`.

### Eventos da Folha, leitura completa e telas (03/12/2026)
- Os 4 eventos (Histórico Saúde e Envelope, titular e dependente) vêm só de `/settings/rm` → "3. Eventos da Folha"
  (`modules/unimed/folha-events.ts`). A tela mostra só para leitura; as rotas ignoram evento do navegador e recusam (422) a
  etapa se faltar cadastro. Histórico usa o evento da auditoria (ou o de saúde); envelope usa sempre o de envelope.
- `lib/unimed-staging.ts` (`fetchAllStagingRows`) lê o lote inteiro em páginas de 1.000 (limite do PostgREST) na tela, no
  envio de histórico/envelope e na reversão.
- Parser: `normalizeCpf` completa CPF de 9 ou 10 dígitos com zeros antes da validação do dígito verificador.
- Tabela Analítica (busca nome/chapa/CPF/motivo, status, situação RM) e Sintéticas (busca chapa/coligada, evento) com
  paginação 25/50/100 e totais do filtro (`modules/unimed/table-filters.ts`). O envio ao RM manda a prévia inteira.
- Confirmações (Excluir Carga, Reverter Envelope, planilha complementar) no diálogo do sistema.
- **Auditoria uma vez por pessoa** (03/12/2026): a consulta ao RM (`IR_ASU_003`) só recebe CHAPA + NOME, então
  `audit-chunk` agrupa as linhas pendentes por pessoa (`modules/unimed/audit-groups.ts`) e consulta o RM uma vez por grupo
  (`lib/async-pool.ts`, no máximo 6 simultâneas), aplicando a resposta a todas as linhas; grava uma atualização por pessoa
  com erro conferido e recalcula o status do lote só no fim. Rodada = 30 pessoas. CSV do SEBRAE, em empresa temporária:
  **278 consultas em vez de 3.413, 10 rodadas, 44 s** (antes ~228 rodadas, estimativa de 4 a 10 min); resultado: 2.118
  válidas, 805 demitidos, 490 não localizados. Equivalência: amostra de 20 linhas igual à consulta linha a linha, e as 278
  consultas devolvem 0 ou 1 resultado (nenhuma com mais de um, então não há "primeiro resultado" que varie).
  Opção futura: uma sentença que devolva todos os beneficiários da coligada (1 consulta por lote; exige alterar o RM).
- **Painel de conciliação** (pedido do Italo, entre os botões e as tabelas; `ReconciliationPanel`,
  `modules/unimed/reconciliation.ts`): 1. Base do lote (todas as linhas); 2. Agrupado Histórico RM e 3. Agrupado Envelope
  (linhas que seguem para a folha, status 2/5/6/7/8, consolidadas com `consolidateForPreview`, o mesmo cálculo das prévias e
  do envio); 4. Situação: Aguardando auditoria, Conciliado, Diferença explicada (por não auditados, demitidos, não
  localizados, fora do plano) ou Divergência (Histórico ≠ Envelope ou sobra sem explicação).

### `agent_runs` e status da execução (`modules/unimed/run-status.ts`)
Derivado das contagens por `status_integracao`, nesta ordem:
`completed` (há 7 e nada em 1/2/5/6/8) → `error` (há 6 ou 8, **ou só status 4**) → `history_synced` (há 5 ou 7) →
`audited` (nada em 1 e há 2 ou 3) → `uploaded`. Os contadores ficam em `agent_runs.metadata.statusCounts` e alimentam o
Dashboard/Histórico (`modules/dashboard/summary.service.ts`): histórico gravado = status 5 e 7; envelope = 7;
pendente = 1, 2, 5, 6, 8; "sem integração" = 3 e 4.

---

## 9. Acesso por módulo e carga gratuita

Regras puras em `modules/billing/module-access.ts`; aplicação no servidor em `lib/subscription-guard.ts`.

| Estado | Quando | Efeito |
| :--- | :--- | :--- |
| `free_available` | Nenhuma carga reservada | Tudo liberado, sem cadeado |
| `free_in_progress` | Carga gratuita reservada para **uma** execução | Só ela opera; nova importação exige plano |
| `free_consumed` | A execução reservada terminou (ou foi estornada) e não há plano | **Cadeado**; leitura |
| `subscribed` | Assinatura `active` (ou `canceled` com período pago em curso) | Tudo liberado |
| `past_due_grace` | `past_due` dentro da carência (`billing_settings`) | Tudo liberado |
| `blocked` | `past_due` além da carência, ou `canceled` expirada | **Cadeado**; leitura |

- **Reserva da carga gratuita:** na **primeira gravação no RM** (histórico ou envelope), via `claim_free_load` (atômica,
  idempotente para a mesma execução). Auditoria (leitura do RM) e upload continuam livres até lá.
- **Encerramento:** quando a execução dona não tem linhas em 2/5/6/8 e há ao menos uma em 7
  (`finalizeFreeLoadIfDone`, chamada no fim do envelope), ou quando ela é estornada.
- **Cadeado só no agente.** Dashboard, Histórico e Billing: leitura. **Conexão RM e Equipe: nunca bloqueadas.**
- Menu: `module-registry.ts` (`lockWhenBlocked` por item) + `lockedModules` calculado no layout do shell.

---

## 10. Billing e Asaas

### Plano e preço (por vidas, escolhido pelo usuário)
O usuário **escolhe** o plano em `/billing` (`PlanSelector` + `PlanOptionCard`). `organizations.faixa_funcionarios` é só
**sugestão** (selo "Sugerido", via `suggestPlanForOrganization` em `lib/billing/plans.ts`). Cada plano tem `plans.max_lives`
(migration 005): R$ 99 (até 50 vidas), 199 (200), 399 (500), 799 (1.500); "acima de 1.500" é **sob consulta** (sem checkout).
Preços **fictícios**. O servidor valida o `planCode` e usa sempre o preço do banco (nunca o do navegador).
`/api/billing/summary` devolve `plans[]`, `suggestedPlanCode`, `currentPlanCode`, `rangeLabel`, `subscription`, `charges`.

### Plano das fases "planos por vidas + pagamento no site" (decisões do usuário e do Italo, 28/11/2026)
**Decisões fechadas (não reabrir sem o usuário):**
- **Vida** = pessoa que aparece com coparticipação nas faturas (titular ou dependente que usou o plano). **Não** é o nº de
  titulares nem de funcionários.
- Contagem = **pessoas únicas no ciclo de cobrança, somando todas as faturas** do ciclo; o contador **zera a cada ciclo**.
  Chave do ciclo: `'P:' + current_period_end` (data) quando há assinatura; `'M:' + aaaa-mm` sem assinatura; `'FREE'` na carga grátis.
- Excedente: **aviso prévio** no upload (quantas ficam de fora) e status **9 "Fora do plano"**; admissão na **ordem da
  planilha**; o usuário sabe quantas ficaram de fora. Readmissão automática 9 → 1 após pagamento/upgrade ou novo ciclo.
- **Carga grátis limitada ao menor plano (50 vidas).** Organizações sem `plan_id` (ativadas à mão, `provider = 'manual'`)
  = **sem limite**.
- Mantidas as 5 faixas; o limite fica em `plans`. **Só mensal** por enquanto. Upgrade **imediato** cobrando a **diferença
  proporcional**; downgrade **no próximo ciclo**.
- Pagamento no site: Pix e boleto (vencimento **D+3**); **cartão só pela fatura do Asaas** (decisão de segurança/PCI: não
  replicar o formulário de cartão do Ekonomi); a fatura do Asaas fica sempre como alternativa. **Pix Automático:** estudar
  depois, com calma (faltam insumos).
- Referência de pagamento no site: projeto do Italo `C:\git_gentesync\ekonomi` (`src/app/api/asaas/subscribe/route.ts`).

**Fase 1 ✅ (`1f87372`)** — migration 005, catálogo de planos, `startCheckout(ctx, moduleSlug, planCode)` (reaproveita a
fatura só se `subscription.plan_id === plan.id`; plano diferente antes de pagar ⇒ `discardEmptySubscription` e recria),
`addDaysToDate`, UI de escolha.

**Fase 2 ✅ (`5ea9550`)** — ver "Pagamento no site" abaixo.

**Fase 3 ✅ — limite de vidas no agente Unimed.** Implementado conforme o desenho abaixo: regra pura
`modules/unimed/plan-limit.ts` (`lifeKey`, `allocateLives`, `cycleKeyFor`, `summarizeOutOfPlan`, `outOfPlanMessage`), servidor
`lib/plan-usage.ts` (`resolveLivesPolicy`, `planUploadAllocation`, `recordAdmittedLives`, `releaseLivesOfReference`,
`releaseOutOfPlanRows[Safely]`). Ganchos: upload (readmite antigas, aloca, insere 1/9, grava vidas, desfaz tudo se falhar,
devolve `plano`), estorno (`DELETE staging` libera as vidas e readmite), `saveSubscriptionState` (toda mudança de assinatura
readmite; nunca derruba o webhook). UI: `agents/unimed-copart/components/PlanLimitNotice.tsx` (aviso com link para `/billing`),
rótulo "9. Fora do Plano", selo "N fora do plano" no Histórico, `outOfPlanCount` no resumo. Limitação: dois uploads
simultâneos da mesma empresa podem passar do limite em poucas vidas (sem trava). Desenho original:
1. Migration **006** (aditiva, ensaio antes): tabela `plan_usage_lives(organization_id, module_slug, cycle_key, life_key,
   reference_key /* num_contrato */, created_at)`, único em `(organization_id, module_slug, cycle_key, life_key, reference_key)`,
   RLS ligada e acesso só pela `service_role`. Vidas usadas no ciclo = `count(distinct life_key)`.
2. Regra pura `src/modules/unimed/plan-limit.ts`: `lifeKey(linha)` = dígitos de `cpf_titular` + `|` + nome normalizado
   (`nome_usou` ou, se vazio, `nome_titular`; sem acento, maiúsculo, espaços simples); `allocateLives(linhas, jáUsadas, limite)`
   devolve quais linhas entram (ordem da planilha; vida já contada no ciclo não consome limite de novo) e quais vão para 9.
   Validar com script de asserts.
3. Aplicar no **upload** (`api/agents/unimed/upload`): calcular o ciclo, gravar as vidas admitidas, inserir excedentes com
   status 9 e devolver `plano: { limite, usadas, novasAdmitidas, foraDoPlano }`; banner (widget) na tela do agente com o aviso.
4. Estorno de um contrato (`DELETE staging`) remove as linhas de `plan_usage_lives` com aquele `reference_key`.
5. `releaseOutOfPlanRows(org, módulo)`: após pagamento confirmado/upgrade (webhook/sync) ou novo ciclo, readmite 9 → 1 até o
   novo limite.
6. Incluir o 9 em `STAGING_STATUSES`, `modules/unimed/run-status.ts` e no resumo do Dashboard/Histórico (conta como
   "fora do plano", não como pendente).

**Fase 5 — painel de administração da plataforma (`/admin`).** Subfases A, B e C ✅ (30/11/2026); D e E ❌.

*Como funciona (A–C):*
- **Acesso:** `lib/admin/guard.ts`. `evaluateAdminGate` usa `supabase.auth.getClaims()` (valida o JWT) → `platform_admins` →
  exige `aal === "aal2"`. Páginas: `requirePlatformAdminPage` (sem sessão → `/login`; não admin → 404; sem MFA →
  `/admin/mfa`). APIs: `withPlatformAdmin` (`lib/admin/route.ts`) → 401/404/403, zod 400, `BillingError`, Asaas 502,
  `unstable_rethrow`. Tudo do painel lê com a `service_role`, por isso a guarda é obrigatória em toda página e rota.
- **MFA (TOTP do Supabase, até 10 por usuário, já habilitado no projeto):** `/admin/mfa` (`MfaGate`) pede o código ou, se
  não houver nenhum, cadastra o primeiro (`TotpEnrollment`). `/admin/security` lista, adiciona (cada pessoa cadastra o
  próprio app no usuário compartilhado: "Euder", "Italo") e remove (não deixa remover o último). Cadastro e remoção vão para a
  auditoria (`/api/admin/security-log`). **Bootstrap:** enquanto o usuário não tem autenticador, quem tiver a senha cadastra o
  primeiro; fazer o primeiro acesso logo.
- **Usuário administrador:** um único, compartilhado (decisão do usuário; auditoria registra "admin fez X"):
  `gentesync.admin@gmail.com`, label "Equipe GenteSync". Gerenciar: `node scripts/grant-platform-admin.mjs --email
  <e-mail> --label "<nome>" [--create] [--revoke] [--apply]` (ensaio por padrão; `--create` cria o usuário com senha
  aleatória exibida uma vez). Sem empresa vinculada: o layout do sistema dos clientes manda o administrador para `/admin`.
- **Telas** (`src/app/admin/(painel)/*`, moldura `AdminShell`, hook `use-admin-data.ts`, textos `modules/admin/admin-labels.ts`):
  visão geral (`modules/admin/overview.ts`: MRR = valor contratado das assinaturas Asaas `active`/`past_due`; manuais à parte;
  recebido no mês; atrasos; divergências; webhooks com falha), clientes (busca por nome/CNPJ; ficha com cadastro, usuários,
  assinatura, vidas do ciclo, cobranças, cargas, webhooks, chamadas ao Asaas, ações do painel; botão "Conferir com o Asaas"),
  planos e preços (`PlanEditor`), parâmetros (`SettingRow`), controle do Asaas (cobranças vencidas/divergentes, webhooks e
  chamadas, filtro "só falhas"), autenticadores. Widgets novos compartilhados: `data-table`, `kpi-card`.
- **Valor contratado:** `module_subscriptions.contracted_price_cents` é o valor esperado de cobrança nova no razão
  (`charges.ts`); o checkout grava o preço do plano. Base para descontos (subfase E).
- **Mudança de preço** (`lib/admin/plans.ts` + `modules/admin/price-change.ts`): só assinaturas que seguem o preço de tabela
  (contratado = preço antigo ou nulo); no Asaas, `PUT /subscriptions/{id}` com `updatePendingPayments: false` e, para cada
  cobrança PENDING com vencimento depois do último pagamento confirmado (próximo ciclo), `PUT /payments/{id}` + razão
  (`expected_amount_cents`, nota `PRECO_ALTERADO`); grava o novo valor contratado. Primeira fatura ainda não paga e cobranças
  vencidas mantêm o valor. Manuais não mudam. Relatório (alteradas, negociadas mantidas, falhas) na tela e na auditoria.
  **Testado no sandbox** (199 → 209 → 199: assinatura, cobrança de janeiro e razão acompanharam; dezembro paga intacta).
- **Limite de vidas maior** num plano readmite as linhas "Fora do plano" das empresas do plano.

*Modo suporte (subfase D, 30/11/2026):* o administrador entra no sistema de qualquer cliente quando quiser, sem pedir
autorização, como **proprietário**, por **2 horas** (decisão do usuário). Botão "Entrar no sistema (2 h)" na ficha do cliente →
`POST /api/admin/clients/[id]/support` (`lib/admin/support.ts`): cria/renova o vínculo em `organization_members` com
`support_expires_at`, grava o cookie `gs_active_org` (httpOnly, 2 h) e audita (`support.enter`). Faixa amarela "Modo suporte em
<empresa> · expira às <hora>" no topo do sistema do cliente (`app/(dashboard)/components/SupportModeBanner.tsx`) com "Sair do
modo suporte" → `POST /api/support/exit` (apaga o vínculo, limpa o cookie, audita `support.exit`, volta à ficha). Vencido o
prazo, o banco deixa de reconhecer o vínculo e o administrador cai no painel; basta entrar de novo. Vínculo de suporte só vale
com MFA concluído na sessão (`aal2`). O cliente não vê o suporte na Equipe nem a faixa. **Empresa ativa:** todas as telas e
rotas do sistema do cliente usam `resolveActiveMembership` (`lib/supabase/membership.ts`): usuário comum = o único vínculo;
administrador = a empresa do cookie (cada navegador a sua; Euder e Italo podem atender empresas diferentes ao mesmo tempo).
Os 7 pontos que usavam `limit(1)` foram trocados (server.ts, subscription-guard, rbac-guard, layout, auth/permissions,
dashboard/summary, settings/team). Testes com um administrador temporário (criado e apagado), porque cadastrar um
autenticador novo num usuário que já tem um exige sessão `aal2`.

*Ações comerciais (subfase E, 30/11/2026; "o administrador decide tudo"):*
- **Preço efetivo** (`modules/billing/pricing.ts`, puro): preço de uma cobrança pela DATA DE VENCIMENTO = preço do plano com o
  desconto que vale naquela data. Desconto em % acompanha o preço do plano; em R$ é fixo. Mínimo do Asaas: **R$ 5,00** (desconto
  que passa disso é recusado; para não cobrar, cortesia).
- **Aplicação** (`lib/billing/pricing-sync.ts`, `syncSubscriptionPricing`, idempotente): cortesia → remove cobranças em aberto
  com vencimento antes do fim (DELETE com 3 tentativas, porque o sandbox responde 500 às vezes) e adia `nextDueDate` da
  assinatura para o fim; cobranças do próximo ciclo (e as em aberto, se pedido) recebem o valor pela data de vencimento
  (razão: `PRECO_AJUSTADO`); valor da assinatura = preço no próximo vencimento; grava `contracted_price_cents`. Chamada em:
  criar/encerrar desconto ou cortesia, mudança de preço de plano (substituiu a propagação antiga), checkout, webhook
  `PAYMENT_CREATED` (só se houver desconto/cortesia) e rotina diária (`syncAllPricingRules`). O valor esperado de cobrança
  nova no razão passou a ser o preço efetivo no vencimento.
- **Desconto** (`lib/admin/commercial.ts`): % ou R$, N meses ou sem prazo; o admin escolhe **a partir do próximo ciclo**
  (padrão; início = vencimento da 1ª cobrança do próximo ciclo ou `nextDueDate`) ou **já na fatura em aberto** (início =
  vencimento da cobrança em aberto mais antiga). Novo desconto encerra o anterior na data de início. Encerrar = fim hoje.
- **Cortesia**: até uma data (renovável), com o plano que define o limite de vidas (contagem mensal `M:aaaa-mm`). Libera o
  módulo (`evaluateModuleAccess` com `courtesyUntil`). Com assinatura no Asaas: cobrança suspensa (ver acima). Encerrar antes:
  próximo vencimento = o que vier depois entre hoje + `first_due_days` e o fim do período já pago. O cliente vê o aviso em
  `/billing` e não vê o painel de pagamento.
- **Carga grátis extra**: zera a reserva da carga grátis, nova rodada de contagem (`FREE:<n>`) e limite escolhido (padrão = o
  parâmetro geral). Só tem efeito sem assinatura em vigor nem cortesia.
- **Tela:** `admin/(painel)/clients/components/ClientCommercialPanel.tsx` na ficha do cliente. O cliente vê desconto e cortesia
  em `/billing` (`courtesyNotice`, `discountNotice`).

*Decisões do usuário (29/11/2026):*
- Administradores: **o usuário (Euder) e o Italo**; aceitam um **único usuário compartilhado** (a IA recomendou dois usuários,
  um para cada, para a auditoria saber quem fez o quê; decisão final com eles). **MFA por app autenticador obrigatório**
  (Supabase Auth TOTP, nível `aal2`) para entrar no `/admin`.
- **Entrar no sistema do cliente: livre, com registro** (opção "a"; sem aviso ao cliente por enquanto), para ajuda remota e
  configuração. Desenho recomendado: **acesso de suporte temporário** (membro provisório da organização, com papel e prazo,
  que expira sozinho; faixa "modo suporte" no topo), aproveitando o RLS existente. Exige trocar a resolução da organização
  ativa (`getActiveOrgContext`/`requireModuleAccess` hoje pegam a primeira membership com `limit(1)`) por uma organização
  ativa escolhida (cookie), e esconder o membro de suporte da tela de Equipe. LGPD: as planilhas têm CPF e dados de saúde;
  todo acesso vai para `audit_logs`.
- **Mudança de preço de plano vale para as assinaturas atuais a partir do próximo ciclo** (atualizar o valor da assinatura
  no Asaas sem alterar cobranças já emitidas) e para as novas.
- **Descontos: por cliente, definidos pelo admin** (% ou R$, por N ciclos ou sem prazo, com motivo). Sem cupom por enquanto.
- **Cortesia: ter a opção** de ativar cliente sem cobrança (hoje existe `provider = 'manual'`, sem tela).
- **Ordem: Fase 3 → painel (Fase 5) → Fase 4.** A troca de plano feita pelo admin reaproveita a lógica da Fase 4.
- Telas propostas: visão geral (receita, assinaturas por situação, inadimplência, webhooks com falha); clientes (ficha,
  membros, plano, cobranças, vidas do ciclo, execuções; ações: trocar plano, desconto, cortesia, carga grátis extra, cancelar,
  forçar sincronização, entrar no cliente); planos e preços; descontos; parâmetros (`billing_settings`); controle do Asaas
  (`billing_events` com reprocessamento, `billing_provider_requests`, cobranças divergentes). Toda ação registrada (quem,
  o quê, cliente, antes/depois). Fazer em subfases com commit por subfase.

**Fase 6 ✅ — planos dinâmicos, campanhas e cupons (01/12/2026).** Decisões do usuário: planos criados pelo admin (o Italo
quer mais opções); indicador de ativo; campanha "do dia X ao dia Y"; cupom; **campanha: o admin escolhe o público (só novas
ou novas e atuais)**; **quem entra mantém a oferta por N meses**; **cupom só na primeira assinatura**; **campanha e cupom não
se somam, vale o maior**; **plano privado faz sentido**; planos componentizados para a home do Italo.
- **Planos** (`lib/admin/plans.ts`, `lib/billing/plans.ts` v3): à venda (ativo), venda pelo site (senão "sob consulta"),
  público/privado (`plan_assignments`), selo de destaque, descrição, benefícios, ordem, faixa sugerida (opcional). Excluir só
  nunca usado (assinatura, cortesia, cobrança, liberação ou campanha); senão arquivar (sai da venda; quem assina continua).
  Duplicar cria cópia fora da venda. Código gerado do nome (`modules/admin/plan-rules.ts`).
- **Vitrine** (`modules/billing/plan-catalog.ts` puro; `lib/billing/public-catalog.ts`): cartões com a melhor campanha em
  vigor ("de R$ 199 por R$ 149 até 31/12, por 3 meses"). Visitante: só públicos, em cache (`"use cache"`, `cacheLife("minutes")`,
  tag `plan-catalog`, invalidada por `revalidatePlanCatalog()` a cada mudança no painel). Empresa logada: públicos + privados
  liberados, sem cache (o `/api/billing/summary` devolve `plans` = cartões).
- **Componentes para a home (guia para o Italo):**
  ```tsx
  import { PlansShowcase } from "@/components/plans/plans-showcase";
  <PlansShowcase />                                    // título, subtítulo e cartões com CTA "Começar agora" → /login?plano=<código>
  <PlansShowcase title="Escolha seu plano" ctaHrefTemplate="/login?plano={plan}" ctaLabel="Assinar" compact />
  ```
  `PlansShowcase` é Server Component, busca os dados sozinho e tem `Suspense` com esqueleto. Para outra disposição:
  `loadPublicPlanCards()` (server) + `PlanGrid` (`mode="cta"`, `ctaHrefTemplate`) ou `PlanCard`. Fora do React:
  `GET /api/public/plans` (sem login; só planos públicos). Na tela de cobrança, `?plano=<código>` pré-seleciona o plano.
- **Campanhas** (`lib/admin/campaigns.ts`): preço promocional, % ou R$; um, vários ou todos os planos; período; público;
  duração. Novas assinaturas: aplicada no checkout (`lib/billing/offers.ts`, desconto `source = campaign` a partir do 1º
  vencimento por N meses). Atuais (se escolhido): aplicada na criação, a partir do próximo ciclo e não antes do início.
  Encerrar: sai da vitrine; ofertas não iniciadas canceladas; as em curso seguem. Validações: não abaixo de R$ 5,00 em nenhum
  plano; preço promocional menor que o do plano.
- **Cupons** (`modules/billing/coupons.ts` puro, `lib/admin/coupons.ts`, `lib/billing/offers.ts`): % ou R$, planos, validade,
  limite de usos, duração (ou sem prazo). Só na primeira assinatura (empresa sem cobrança confirmada), um uso por empresa.
  O cliente confere em `/billing` (`CouponField`, `POST /api/billing/coupon`, mostra a 1ª cobrança e avisa quando a campanha
  é melhor) e o checkout registra (`couponCode`; cupom inválido é recusado antes de mexer na assinatura). Link de divulgação:
  `/billing?cupom=CODIGO` (botão no painel). Pausar/reativar; excluir só nunca usado.
- **Troca de plano antes de pagar:** as ofertas da tentativa anterior (campanha, cupom e o uso do cupom) são desfeitas e
  reaplicadas para o novo plano (`resetPendingOffers`).
- **Regra de preço:** `bestDiscountOn` = o desconto que deixa a cobrança mais barata naquela data (admin, campanha e cupom não
  se somam); `kind = price` = preço promocional (nunca acima do preço do plano). O desconto manual do admin encerra só
  descontos manuais anteriores.
- **Tela** `/admin/plans` ("Planos e promoções"): abas Planos (tabela compacta, ações na linha, painel lateral `SidePanel`,
  "Ver como o cliente vê"), Campanhas e Cupons. Ficha do cliente: cartão "Planos privados".
- **Testes (01/12/2026):** 27 verificações do CRUD de planos, 22 de campanhas e 26 de cupons/checkout, com sessões reais e
  valores conferidos no Asaas (cupom 20% → 1ª cobrança R$ 79,20; troca para o plano com campanha → R$ 149).

**Fase 4 ✅ — troca de plano, cancelamento e reativação (01/12/2026).** Decisões do usuário: upgrade com **cobrança avulsa
na hora** ("mais profissional"); diferença não paga = cobrança vencida (carência e bloqueio); cálculo (preço efetivo novo −
atual) × dias restantes ÷ dias do período, com descontos; na troca o **preço promocional de campanha termina**, % e R$
continuam; **o cliente pode cancelar** (o fluxo de retenção será pensado depois).
- **Regra pura** `modules/billing/plan-change.ts`: `classifyPlanChange` (preço de tabela maior = upgrade; menor = downgrade;
  igual = lateral) e `prorateUpgrade` (diferença abaixo de R$ 5,00 não é cobrada).
- **Servidor** `lib/billing/plan-change.ts`: `previewPlanChange`, `requestPlanChange` (upgrade: troca `plan_id` na hora, cria a
  cobrança avulsa `POST /payments` com `externalReference = gentesync:prorata:<plan_change_id>`, vencimento em
  `first_due_days`, razão `charge_kind = proration`; downgrade: `pending_plan_id` + `pending_plan_effective_on` = fim do período
  pago; lateral ou cortesia: na hora, sem cobrança), `cancelScheduledPlanChange` (devolve os descontos de preço promocional),
  `applyDuePlanChanges` (rotina diária e o resumo de cobrança; o limite de vidas já usa o plano novo na data), `cancelSubscription`
  (remove a assinatura no Asaas, mensalidades futuras `canceled` no razão, status `canceled` com o período pago preservado,
  motivo em `cancel_reason`), `reactivateSubscription` (nova assinatura no Asaas com vencimento no fim do período).
  Pré-condições do cliente: assinatura paga e em dia, sem diferença em aberto, sem cancelamento.
- **A diferença não estende o período pago:** o webhook trata cobrança avulsa de diferença só no razão (sem
  `subscriptionAfterCharge`); a sincronização atualiza as diferenças em aberto por `GET /payments/{id}` e não as marca como
  "removidas"; o acesso trata diferença vencida como atraso (`loadModuleAccess`); o painel de pagamento (`open-charge.ts`)
  inclui a diferença em aberto.
- **Preço por data com downgrade agendado:** `pricing-sync` e o razão usam o preço do plano novo para vencimentos a partir da
  data de efeito (a cobrança do próximo ciclo já sai com o valor novo).
- **Telas:** `/billing` (botão "Trocar para X" com `PlanChangeConfirm` mostrando a prévia; avisos de mudança agendada com
  "Desistir", de diferença em aberto e de cancelamento com "Reativar"; `CancelSubscriptionCard` com motivo opcional). Painel:
  `ClientPlanChangeCard` na ficha (3 modos: regras do cliente, imediata sem cobrança, próximo ciclo; prévia; agendamento com
  "Desistir"; motivo do cancelamento do cliente; histórico de trocas).
- **Rotas:** `POST /api/billing/plan-change/preview`, `POST|DELETE /api/billing/plan-change`, `POST /api/billing/cancel`,
  `POST /api/billing/reactivate` (envelope `withBillingManager`, `lib/billing/route.ts`); `POST|DELETE
  /api/admin/clients/[id]/plan-change` (com `preview: true` para a prévia).
- **Testado** (37 verificações): prévia de upgrade (R$ 200 por 31/31 dias, 200 → 500 vidas) e downgrade (vale em 01/01/2027);
  upgrade com cobrança avulsa no Asaas; diferença vencida há 10 dias bloqueia o módulo; diferença paga ("recebido em
  dinheiro" no sandbox) confirmada sem estender o período; downgrade agendado muda o valor da assinatura no Asaas (R$ 99) e a
  desistência devolve (R$ 399); os 3 modos do admin; aplicação automática na data; cancelamento (assinatura removida no Asaas,
  acesso mantido) e reativação (nova assinatura).

**Fase 7 - meu plano, incentivo ao upgrade e retenção (02/12/2026).** Pedido do usuário: logado como proprietário, ele não
achava onde mudar de plano (o menu só tinha Coparticipação e Administração; a troca exigia clicar em outro cartão da grade).
Ele quer o **upgrade incentivado e simples** e o **downgrade/cancelamento possíveis, mas com certa "dificuldade"**.
- **Etapa A ✅ (visibilidade e upgrade).** Item **"Plano & Assinatura"** (`/billing`) no grupo Administração do menu, só para
  quem tem `billing:manage` (proprietário). Card **"Seu plano"** (`billing/components/CurrentPlanCard.tsx`) no topo de `/billing`
  quando há plano com acesso em vigor: plano, valor contratado, próximo vencimento, barra de vidas do ciclo (verde; amarela a
  partir de 80%; vermelha no limite), vidas aguardando "Fora do plano", botão **"Alterar plano"** (rola até a grade) e atalho
  **"Fazer upgrade para X"** (abre direto a prévia `PlanChangeConfirm`). O convite fica em destaque quando há vidas fora do
  plano ou uso a partir de 80%. Regras puras em `modules/billing/plan-usage-view.ts` (`usageLevel`, `usagePercent`,
  `nextPlanUp` = menor plano contratável com mais vidas, `upgradeNudge`). `/api/billing/summary` ganhou `currentPlan` (pode
  estar fora da vitrine; preço = `contracted_price_cents`) e `usage` (`countLivesInCycle` + `countOutOfPlanLives` em
  `lib/plan-usage.ts`; `limit = null` = sem limite). `PlanCardView` ganhou `maxLives` (também na vitrine pública). O aviso de
  limite do agente agora diz "Fazer upgrade". Testado: 14 verificações das regras puras, 6 de renderização (card e menu) e
  sessão real (resumo da empresa 1, menu do proprietário, vitrine pública).
- **Etapa B ⏳ (decisões do usuário, 02/12/2026).** Downgrade: planos menores recolhidos em "Ver planos menores", prévia do
  impacto ("no último ciclo você teve N vidas; no plano X, M ficariam sem processamento") e caixa "Entendo que...". Cancelamento
  em página própria (link discreto no rodapé de `/billing`), em etapas: motivo obrigatório (lista) → oferta conforme o motivo →
  o que o cliente perde (números reais) → digitar "CANCELAR". **Ofertas de retenção configuráveis no admin**, numa área própria
  "Ofertas para cancelamento" (ex.: preço → desconto X% por N meses, uma vez por ano; uso baixo → downgrade; problema técnico →
  suporte). **Pausa da assinatura**: sim, com prazo máximo configurável na tabela de parâmetros (`billing_settings`). **Aviso ao
  admin: por e-mail e no painel** (o projeto ainda não tem envio de e-mail; a Equipe cria usuários sem SMTP; será preciso um
  provedor, ex.: Resend, com a chave na Vercel). **Desconto de incentivo ao upgrade: depois.** Cuidado combinado: atrito só por
  informação e ofertas, sem esconder o caminho (Decreto 11.034/2022 e CDC pedem cancelamento simples).

### Checkout (`lib/billing/checkout.ts`)
1. Valida o plano escolhido (`planCode`; inexistente ou sob consulta ⇒ 422; sem `planCode` ⇒ 400); 2. garante a linha em `module_subscriptions`; 3. se já existe assinatura no provedor: **devolve a fatura em aberto (pendente ou vencida)** se o plano for o mesmo (plano diferente: descarta e recria); se a assinatura ficou
vazia (sem fatura e sem pagamento, ex.: cobrança apagada no painel do Asaas) **descarta no provedor e recria**; se já foi
paga, apenas atualiza o acesso; 4. `ensureAsaasCustomer`: busca por `externalReference=gentesync:org:<id>` e só então cria
(`groupName: "GenteSync"`, sem duplicar mesmo após timeout; envia telefones e endereço); 5. cria a assinatura
(`billingType: UNDEFINED`, `cycle: MONTHLY`, vencimento = hoje + 3 dias (São Paulo), `externalReference: gentesync:sub:<id>`);
6. persiste os ids **imediatamente**; 7. lista as cobranças, grava a primeira em `billing_expected_charges` com o valor
**esperado do plano**. A assinatura fica `pending`: **só o pagamento confirmado a ativa**. Apenas `owner` pode assinar.

### Pagamento no site (`lib/billing/open-charge.ts`, rota `/api/billing/payment`)
A assinatura continua `billingType: UNDEFINED`. O painel "Pagar fatura" busca a cobrança em aberto (PENDING/OVERDUE, a de
vencimento mais antigo) da assinatura da organização ativa (o id nunca vem do navegador) e mostra: **Pix** via
`GET /payments/{id}/pixQrCode` (imagem base64 + copia e cola; a imagem não vai para a auditoria), **boleto** via
`GET /payments/{id}/identificationField` + `bankSlipUrl`, e **cartão somente na fatura hospedada do Asaas** (fora do escopo
PCI). A confirmação continua pelo webhook + `usePaymentWatch`. Somente `owner`. UI: `billing/components/PaymentPanel.tsx`
(abas Pix | Boleto | Cartão com `SegmentedControl`), `PixPaymentView`, `BoletoPaymentView`, `HostedInvoiceNotice`; dados pelo
hook `billing/use-open-charge-payment.ts` (carrega a cobrança e o Pix ao montar; boleto sob demanda; o painel é remontado com
outra `key` após novo checkout). O botão "Assinar" só cria a assinatura (não abre nova aba); com fatura em aberto do plano
escolhido o botão some e o pagamento fica no painel. Resposta de `summary` usa `chargeStatus` (não `status`, que é o
`SUCESSO`/`ERRO` da rota). A rota usa `unstable_rethrow` no `catch` para não engolir erros internos do Next no build.
**Sandbox (29/11/2026):** `pixQrCode` devolve "Ocorreu um erro desconhecido" após ~30 s para qualquer cobrança da conta
(inclusive avulsa PIX criada só para teste) e o PDF do boleto (`bankSlipUrl`, `/b/pdf/...`) não responde; linha digitável
e fatura hospedada funcionam. A conta está aprovada e tem chave Pix ativa; o Ekonomi gerava Pix nela em julho. Na tela,
falha vira aviso com "Tentar novamente" e o link da fatura. Testar o pagamento de QR Code no sandbox exige **outra conta
sandbox com saldo** pagando o payload via `POST /v3/pix/qrCodes/pay` (doc "Testar pagamento de QRCodes Pix" do Asaas).

### Auditoria de chamadas (`lib/billing/asaas/client.ts`)
Toda chamada ao Asaas grava antes em `billing_provider_requests` (operação, método, rota, payload sem credenciais,
usuário) e depois a resposta (status, corpo, tempo, erro, id devolvido). Nunca chame o Asaas sem passar por aí.
`AsaasCall.auditResponse` permite reduzir respostas volumosas antes de gravar (usado no QR Code Pix: grava só a validade).
Tempo limite padrão: 20 s.

### Estado de cobrança (`modules/billing/billing-state.ts`, puro e monotônico)
- Status Asaas → local: `RECEIVED/CONFIRMED/RECEIVED_IN_CASH` → `confirmed`; `OVERDUE` → `overdue`; `REFUNDED...` →
  `refunded`; chargebacks → `divergent`; `deleted` → `canceled`; demais → `expected`.
- **Monotonicidade:** `confirmed` não volta para `expected/overdue`; `refunded` não regride. Webhooks repetidos ou fora
  de ordem são seguros.
- Pagamento confirmado → assinatura `active`, `past_due_since = null`, `current_period_end = vencimento + 1 mês`
  (nunca encurta). Cobrança vencida em assinatura ativa → `past_due` desde o **vencimento**. Assinatura inativa/removida
  no Asaas → `canceled` (preserva o período pago).

### Webhook (`lib/billing/webhook.ts`, rota `/api/webhooks/billing`)
Valida o token → identifica a assinatura local pelo id do provedor (**eventos de terceiros são ignorados e nada é
gravado**) → persiste em `billing_events` (idempotência pelo `id` do evento) → atualiza razão e assinatura → grava
`processed_at`/`processing_error`. **Falha de processamento responde 200** (não pausar a fila do Asaas, que pausa após 15
falhas); só falha ao *persistir* devolve 500. Eventos assinados: `PAYMENT_CREATED/UPDATED/CONFIRMED/RECEIVED/OVERDUE/
DELETED/REFUNDED/PARTIALLY_REFUNDED/CHARGEBACK_REQUESTED`, `SUBSCRIPTION_INACTIVATED/DELETED`. Envio sequencial.

### Reconciliação automática (sem passo manual; escala com o nº de clientes)
Três camadas: **(1)** webhook; **(2)** tela `/billing` (chama `POST /api/billing/sync` a cada 15 s com a aba visível, até
40 vezes, enquanto `pending`/`past_due`; intervalo mínimo de 10 s por assinatura no servidor); **(3)** rotina diária
`GET /api/cron/billing-sync` → `reconcileDueSubscriptions` (lotes de 25, orçamento de 45 s). A política
(`reconcile-policy.ts`) só confere quem precisa, por prioridade: 0 evento com falha · 1 pendente (≥1 h sem conferência e
criada há <45 dias) · 2 em atraso · 3 ativa com renovação em ≤3 dias ou vencida · 4 ativa sem conferência há ≥7 dias.
`canceled`/`inactive` e checkouts abandonados nunca são consultados. Cada conferência "toca" `updated_at` (fila justa).
**Limite da Vercel Hobby:** cron só 1×/dia (expressão mais frequente **falha o deploy**); no plano Pro pode ser mais
frequente editando o `vercel.json`.

### Dados de referência do sandbox
Grupo "GenteSync"; a conta é **compartilhada** com o Ekonomi (do Italo). Webhooks da conta: o nosso (`GenteSync`, id
`3cefed70-...`, `/api/webhooks/billing`), os do Ekonomi (**não alterar**) e um duplicado criado pelo Italo, "GenteSync
Pagamentos", para `/api/webhook/payments/asaas` (rota inexistente, 404: remover ou corrigir). O usuário tem acesso ao
painel do sandbox como usuário convidado da conta do Italo. A API de criação de webhook exige `authToken` de 32–255
caracteres sem espaços e sem sequências simples.

---

## 11. Dados de teste e ferramentas

- **Empresa de teste:** `EMPRESA TESTE CARGA GRATIS`, CNPJ fictício `11.222.333/0001-81` (válido pelo módulo 11), faixa
  "51 a 200 funcionários" (plano sugerido: até 200 vidas). Estado em 29/11/2026: fatura fictícia `TESTE-0001` (12 linhas: 10 no
  envelope, 1 demitido, 1 não localizado) já processada, ou seja, **carga gratuita consumida** (`free_consumed`); assinatura
  Asaas **ativa** do plano **até 200 vidas** (`sub_anb9eopsnxfv5k98`): a fatura `pay_0_9ffm7ibvoojbxz` (R$ 199) foi **paga por
  Pix** no sandbox em 29/11/2026; período até 01/01/2027; próxima cobrança `pay_0_oq0090ew3oxx1j` (vence 01/01/2027). Ciclo de
  vidas atual: `P:2027-01-02` (limpo: os testes da Fase 3 usaram contratos `TESTE-LIM-*`, já estornados). Para testar a carga
  grátis, use uma empresa nova ou o reset (`gs_seed_test_org.js reset`). **O login e a senha estão com o usuário** (não os registre aqui). Telefones de teste seguem o
  padrão brasileiro `8599` + 7 dígitos.
- **Estado em 03/12/2026 (noite):** a empresa 1 tem o lote do CSV de homologação do SEBRAE ("Contrato 51994042060 · Lote 2 ·
  Novembro/26", 3.413 linhas, R$ 16.482,99; o Lote 1 foi excluído pelo usuário), **auditado pela tela**: 2.118 válidas, 805
  demitidos, 490 não localizados (mesmo resultado da auditoria de teste em empresa temporária). Nada enviado ao RM e a **conexão RM copiada da EngineNow** (mesmo
  RM em nuvem, coligada 7; eventos 7028/7029). Só a empresa 1 e a EngineNow têm conexão RM: as duas gravam no **mesmo RM**.
  A EngineNow também tem esse contrato importado (Lote 1, 2.314 linhas, da importação antes da correção do CPF). Próximo lote
  da empresa 1 = Lote 3.
- **Estado em 02/12/2026 (empresa 1):** plano **até 500 vidas (R$ 399)**, assinatura `sub_7pwo962hmwy9fyyj` ativa; a cobrança
  de janeiro `pay_0_n9ok5hv9vfxv5g` foi corrigida para R$ 399 e **recebida em dinheiro no sandbox**; período pago até
  01/02/2027 (ciclo de vidas `P:2027-02-02`, vazio). **Testes de 02/12/2026:** carga grátis na empresa 2 (deixada como nova e
  restaurada depois): 210 vidas, 50 admitidas no ciclo `FREE`, 160 "Fora do plano", estorno liberou tudo; readmissão por
  webhook na empresa 1: 520 vidas, 500 no plano e 20 fora; o pagamento no sandbox chegou à produção pelo webhook e as 20 foram
  readmitidas no ciclo novo em 9 s; planilha estornada. Scripts: `gs_e2e_free50.js`, `gs_make_limw.js`,
  `gs_e2e_webhook_readmit.js`, `gs_rls_test.js`, `gs_nextcycle_test.cjs` (em `%TEMP%`).
- **Organizações já existentes** (dados de teste do usuário): ativadas manualmente (`module_subscriptions` com
  `provider = 'manual'`); só uma tem `rm_connections` (RM em nuvem TOTVS).
- **Scripts auxiliares** usados na sessão ficaram em `%TEMP%` (fora do git, podem ter sido apagados): seed/reset da empresa
  de teste (`gs_seed_test_org.js seed|reset`), teste do limite de vidas (`gs_make_lim.js` gera planilhas fictícias com CPFs válidos; `gs_e2e_lim.js up1|up2|del1|del2|state`),
  e2e com sessão real (`gs_e2e_plans.js`: monta o cookie da Supabase e chama
  `/api/billing/summary`, `checkout` com `planCode` e `payment?method=`), renderização de componentes no servidor
  (`gs_render_check.cjs`, `gs_render_plans.cjs`, `gs_render_payment.cjs`: transpila `.tsx` com `typescript`, renderiza com
  `react-dom/server` e confere o HTML com `node:assert`). Rodar com `NODE_PATH=<projeto>\node_modules`. Podem ser recriados;
  a ideia é versionar em `scripts/` quando fizer sentido. Já versionados: `scripts/register-asaas-webhook.mjs` e
  `scripts/apply-migration.mjs`.
- **Testes das regras puras:** o projeto **não tem executor de testes**. As regras de `src/modules/**` são puras e foram
  validadas com scripts descartáveis rodados pelo Node 22 (`node --experimental-strip-types` é padrão no 22.18+):
  `import` direto do `.ts`, com asserts de `node:assert`. Considerar adotar Vitest (decisão pendente).
- **Supabase Management API:** `POST https://api.supabase.com/v1/projects/<ref>/database/query` com
  `{ query, read_only }` e o token pessoal. Um token somente leitura roda como `supabase_read_only_user`. Para *dry-run*
  de migrations: rodar o SQL com um bloco final `raise exception` (a transação inteira é desfeita).

---

## 12. Fluxos de usuário (visão rápida)

1. Cadastro em `/login` → `/onboarding` (CNPJ/CEP via BrasilAPI, faixa de funcionários, operadoras) → vira `owner`.
2. Configura **Conexão TOTVS RM** (`/settings/rm`), livre de assinatura.
3. **Carga gratuita:** importa a planilha → audita → grava histórico → envia à folha. Ao concluir, o agente ganha
   cadeado; o histórico permanece em leitura.
4. `/billing`: escolhe o plano por vidas (o da faixa aparece como "Sugerido") e clica "Assinar até N vidas" → aparece o
   painel "Pagar fatura" com Pix (QR Code/copia e cola), boleto (linha digitável/PDF) ou cartão (página do Asaas) → paga →
   a tela acompanha e libera o módulo sozinha (webhook em segundos; tela a cada 15 s; rotina diária). Trocar de plano antes
   de pagar descarta a fatura anterior e cria outra.

---

## 13. Convenções de código e documentação

- **Camadas:** regras em `.ts` (`src/modules`, `src/lib`); `.tsx` só UI. Arquivos e pastas em **kebab-case**.
- **Widgets de interface (padrão do Italo, `<ViewCard>`):** toda interface nova nasce como componente reutilizável.
  - **Compartilhados** (usados em mais de uma tela) ficam em `src/components/<kebab-case>.tsx`: `ViewCard` (cartão), `AlertBanner`,
    `StatusPill`, `PageHeader`, `EmptyState`, `SidebarNavLink`, `SidebarModuleGroup`, `DashboardSidebar`, `CopyField`,
    `SegmentedControl`.
  - **Específicos de uma tela** ficam em `<tela>/components/<PascalCase>.tsx` (ex.: `UploadDropzone`, `PlanSelector`,
    `PlanOptionCard`, `PaymentPanel`, `PixPaymentView`, `BoletoPaymentView`, `HostedInvoiceNotice`, `ChargesTable`,
    `BatchesTable`, `BatchIntegrationBadge`).
  - **`page.tsx` só orquestra:** estado, chamadas a `services` e composição de widgets. Textos, tons e regras ficam em
    `src/modules/**.ts` (ex.: `billing-labels.ts`); lógica de efeito/estado reaproveitável vira hook em `<tela>/use-*.ts`.
  - **Contrato de cada componente:** cabeçalho JSDoc completo, `interface NomeProps`, `export function Nome`, sem regra de
    negócio, dados e ações por props/callbacks. Antes de escrever JSX repetido (cartão, banner, selo, cabeçalho, estado vazio),
    use o widget existente; se faltar, crie um novo em `src/components/`.
  - **Pendente (migração gradual):** telas com JSX inline (KPIs do Dashboard, `agents/unimed-copart/page.tsx` com 800+ linhas,
    `settings/*`, `onboarding`, `login`, landing) devem passar para widgets (ex.: `KpiCard`) ao serem tocadas.
- **Cabeçalho JSDoc obrigatório** em todo arquivo: `ARQUIVO`, `CAMADA`, `PRODUTO`, `AUTOR`, `DATA`, `VERSÃO`,
  `REGRA DE NEGÓCIO`, `CORRELAÇÕES ARQUITETURAIS`, `CHANGELOG`. Incremente a versão e acrescente a linha ao alterar.
- **Tailwind v4** (classes canônicas v4). **Comentários e mensagens em português.**
- **Funções puras primeiro:** a regra de negócio nasce em `src/modules/**` sem I/O e é testada isoladamente.
- **Mensagens de commit:** `tipo: resumo` em português sem acentos, corpo descritivo. Mudança grande ⇒ tag antes.
- **Atualizar sempre:** `CHANGELOG.md`, `ROADMAP.md` e este documento.

---

## 13.1 Testes automatizados (Etapas 1 e 2, 04/12/2026)
- **Como rodar:** `npm test` (uma vez) ou `npm run test:watch`. **Faz parte do Build Gate:** `npm test` e `npm run build` antes
  de cada push. Ferramentas (só desenvolvimento): Vitest 4 (o 5 exige `@types/node` 22+; o projeto usa 20), jsdom,
  @testing-library/react e @testing-library/dom, `@vitejs/plugin-react`. Configuração em `vitest.config.mts` (jsdom, `@/` pelo
  tsconfig nativo do Vite, fuso de São Paulo), preparação em `tests/setup.ts`.
- **Onde ficam:** `tests/modules/*.test.ts` (regras puras, com `// @vitest-environment node` no topo, porque a biblioteca de
  planilhas se comporta como navegador no jsdom) e `tests/components/*.test.tsx` (telas com clique e digitação). Nada acessa
  banco, Asaas ou RM; planilhas de teste são geradas no próprio teste com CPFs fictícios válidos.
- **Cobertura atual (58 testes):** preço/descontos/cortesia, troca de plano e diferença proporcional, acesso ao módulo,
  próximo ciclo (bug da reativação), card "Seu plano"; parser (CPF sem zero, rejeições), limite de vidas, status do lote,
  lotes/competência, eventos da folha, auditoria por pessoa e concorrência, consolidação/prévias, conciliação, filtros e
  paginação; diálogo de confirmação, botão de pânico, upload com competência, painel de conciliação, tabelas, card do plano.
  Validado reintroduzindo dois bugs antigos (os testes falham).
- **Etapa 2 (rotas da API, `tests/routes/`, 23 testes):** banco simulado por `tests/helpers/fake-supabase.ts` (tabelas em
  memória, mesmo encadeamento do supabase-js, **limite de 1.000 linhas por consulta como o PostgREST**, índices únicos que
  devolvem 23505, `calls` com o que foi lido/gravado; recurso não implementado lança erro). Simulados só as bordas: sessão
  (`getActiveOrgContext`), banco (`createAdminClient`), RM (`lib/rm/*`) e Asaas (`lib/billing/asaas/*`, `pricing-sync`).
  Guarda de permissão/acesso, parser, paginação, agrupamento e consolidação rodam de verdade. Cobre: upload por lote
  (competência obrigatória, bloqueio e complemento, numeração, 403 do visualizador); staging com 1.500 linhas e Excluir Carga
  (só o lote, só quem pode, outra empresa intacta); auditoria uma vez por pessoa, rodadas, falha do RM, 422 sem eventos, 404
  sem lote, 403; histórico consolidando 1.200 linhas de uma pessoa num lançamento e disjuntor; webhook (token, eventos de
  terceiros, pagamento estende o período, idempotência, cancelamento); troca de plano (upgrade com diferença, empresa sem
  plano, manual sem cobrança). Validado reintroduzindo 6 bugs antigos (todos pegos). **Total: 81 testes, ~6 s.**
- **GitHub Actions:** o usuário preferiu não usar (04/12/2026); os testes rodam no Build Gate local.
- **npm da máquina do usuário (10.5.2)** tem um bug ao resolver dependências de pares ("Cannot read properties of null (reading
  'edgesOut')"): instalar pacotes com `npx -y npm@11 install ...`. `npm ci` funciona normalmente.
- **Ainda manuais** (precisam do banco ou do RM reais, ficam em `%TEMP%` até o banco de dev): políticas RLS por papel (só o
  Postgres as aplica), chamadas reais ao RM e ao Asaas sandbox.

## 14. Armadilhas conhecidas (ambiente e ferramentas)

**Windows / PowerShell 5.1**
- Mandar script com acentos por **stdin** (`... | node -`) **corrompe os acentos** (viram `?`). Já aconteceu e danificou
  dados da empresa de teste. Grave o script em arquivo UTF-8 sem BOM (`[IO.File]::WriteAllText(..., UTF8Encoding($false))`)
  ou use escapes `\u00e1`.
- O console exibe acentos quebrados ao ler arquivos, mas **os arquivos estão corretos em UTF-8**. Não "conserte".
- Caminhos com parênteses (`src/app/(dashboard)`) exigem `Set-Location -LiteralPath`/`-LiteralPath`.
- `[RandomNumberGenerator]::GetBytes` não existe no PS 5.1: gere segredos com `node -e "...randomBytes..."`.
- Comandos de longa duração (`npm run dev`) são bloqueados no ambiente de agentes; peça ao usuário.

**Next / ambiente**
- Dev server às vezes serve módulo antigo logo após edição (HMR); repita ou reinicie antes de diagnosticar.
- **Build Gate sem atrapalhar o `npm run dev`:** o Turbopack **não segue atalhos (junction)** de `node_modules`. Copie o
  projeto para uma pasta temporária **com `node_modules` copiado de verdade** (`robocopy`, ~490 MB, **não exclua** a pasta
  `src/lib/supabase` ao filtrar `supabase`), rode `npm run build` lá e apague depois.
- `.env.local`: o `$` da chave do Asaas precisa de `\`. Scripts Node que leem o arquivo cru devem remover a barra.
- Chaves do Supabase/Asaas em `.env.local` mudam só com *reload* do servidor; confira com um *probe*.
- PostgREST: inserir em lote objetos com chaves diferentes preenche as ausentes com `null` (quebra NOT NULL).
- **`react-hooks/set-state-in-effect`** (lint do projeto) proíbe `setState` síncrono dentro de `useEffect`: busque dados no
  efeito e grave o estado só no `.then`, ou dispare a busca no evento (clique); para "resetar", remonte o componente com `key`.
- **Rotas com `try/catch` que leem cookies:** no build (Cache Components) o Next lança um erro interno para sair da
  pré-renderização; chame `unstable_rethrow(error)` (de `next/navigation`) no início do `catch` para não registrá-lo como falha.
- **PowerShell:** `Select-String` não tem `-Recurse` (use `git grep`); em comandos, caminhos com `(dashboard)` precisam de aspas
  simples (senão o PS tenta executar `dashboard`).

**Git**
- `origin` HTTPS não autentica sem terminal interativo: use a URL SSH (seção 3). Depois de enviar por URL, o
  `origin/main` local fica desatualizado ("ahead N"); `git fetch` resolve.
- **Deploy na Vercel x repositório privado (causa do bloqueio de 28/11/2026; hoje o repositório está **público** e a colaboração é gratuita):** o projeto está num time **Hobby** do Italo. Pelas
  regras da Vercel, o Hobby **não suporta colaboração em repositório privado**: o *autor do commit* precisa ser o **dono do time
  Hobby** (ligado ao GitHub dele). Colaboração é gratuita só em repositório **público**. Enquanto o repositório era público, os
  pushes do Euder publicavam sozinhos; depois que virou privado, o deploy de qualquer commit do Euder fica **Blocked**
  ("GitHub user not found" / conta Vercel indisponível). A produção continua rodando o último commit que foi publicado
  (`f09adca`, a correção de `agent_runs`); os commits seguintes (`a7aa51d` em diante) só tinham documentação e script.
  **Saídas (decisão do usuário/Italo):** (a) tornar o repositório público de novo; (b) plano **Pro** da Vercel + Euder como
  membro do time; (c) manter privado e o Italo fazer *Redeploy* manual ou ser o autor dos commits (ex.: merge feito por ele
  no GitHub). Deploy Hook **não** é garantido como atalho (a Vercel diz que ele passa pelas mesmas verificações de autor).
- **E-mail do autor:** o e-mail dos commits vem do `user.email` do Git (`~/.gitconfig` global da máquina do usuário = e-mail do
  trabalho). O GitHub liga o commit a uma conta pelo e-mail do autor; **confira `git config user.email` antes de commitar**. Neste
  repositório já está definido localmente (`.git/config`) o e-mail pessoal do usuário, que precisa estar verificado na conta
  `euderlevi2`; alternativa garantida: o e-mail `noreply` da conta (`<id>+euderlevi2@users.noreply.github.com`). A chave
  SSH **não** define o autor; só autentica o envio. A IA não enxerga o status dos deploys (só o usuário, no dashboard da Vercel).
- `UNIMED_planilha_modelo.xlsx` (modelo de importação) está versionada: o usuário confirmou que são só dados de teste.
  Para planilhas novas, confirme antes se há dados reais (CPF/nomes de pessoas) e, se houver, não as commite.

---

## 15. Dívidas técnicas, bugs conhecidos e decisões pendentes

**Bugs / dívidas**
1. ~~APIs devolviam 500 quando o usuário não estava autenticado~~ (**resolvido em 28/11/2026**: `AuthRequiredError` → 401 e `ZodError` → 400 via `guardErrorResponse`).
2. ~~`eslint` aponta 2 erros pré-existentes (`react-hooks/set-state-in-effect`)~~ (**resolvido em 02/12/2026**: a carga inicial
   das duas telas só muda o estado quando a resposta chega). `npx eslint .` sem problemas.
3. ~~**`xlsx` 0.18.5** com CVEs conhecidas~~ (**resolvido em 03/12/2026**): SheetJS **0.20.3** guardada no projeto em
   `vendor/xlsx-0.20.3.tgz` (sha256 `8dc73fc3...b99fe8`), instalada como `file:vendor/xlsx-0.20.3.tgz`, como a SheetJS
   recomenda (o npm parou na 0.18.5; a fonte oficial é https://cdn.sheetjs.com). Corrige o prototype pollution
   (CVE-2023-30533, até 0.19.2) e o ReDoS (CVE-2024-22363, antes da 0.20.2). `npm audit`: 0 vulnerabilidades. O parser deu
   resultado idêntico (hash) com as duas versões em 5 arquivos (modelo, 3 planilhas de limite e o CSV de homologação) e o
   upload real funcionou. Para atualizar no futuro: baixar o tgz novo da CDN para `vendor/` e reinstalar.
4. `README.md` está parcialmente desatualizado (estrutura de pastas e seções de billing/Asaas/menu).
5. ~~Migration `002` vazia e conteúdo duplicado na `001`; *drift* entre migrations e banco real~~ (**resolvido em 02/12/2026**,
   seção 6).
6. ~~`viewer` consegue escrever em `unimed_staging` direto pela API pública do Supabase~~ (**resolvido em 02/12/2026**, migration
   012, junto com `rm_connections`). Restante: quem pode escrever (owner/admin/operator) ainda poderia, pela API pública,
   inserir linhas sem passar pelo limite de vidas (ex.: `PATCH /rest/v1/unimed_staging` mudando o status 9 para 1). **Fechado
   em 02/12/2026:** as 6 rotas do agente gravam com a `service_role` e a migration 013 tira do usuário a escrita no staging.
18. **Carga grátis extra não vale para assinatura cancelada:** em `evaluateModuleAccess`, `canceled` com período vencido dá
    `blocked` antes da regra da carga grátis, então "Liberar carga grátis extra" no painel não tem efeito para ex-clientes
    (achado em 02/12/2026; **o usuário pediu para deixar quieto por enquanto**).
20. `select_own_organization` (leitura de `organizations`) não confere o prazo do modo suporte: um admin com o suporte
    vencido ainda leria a linha da empresa (nome, CNPJ, cadastro), mas nada mais. Baixo impacto; ajustar numa migration futura.
19. ~~Cobrança do próximo ciclo não reconhecida em assinatura reativada~~ (**resolvido em 02/12/2026**): `chargesForNextCycle`
    exigia um pagamento confirmado na MESMA assinatura do Asaas; na reativação o período pago vem da anterior, então upgrade,
    reajuste, desconto "próximo ciclo" e campanha para clientes atuais não chegavam à mensalidade já gerada (a empresa de teste
    1 ficou com janeiro em R$ 199 no plano de R$ 399). Agora, sem pagamento confirmado, vale o fim do período pago
    (`paidThroughDateOf(current_period_end)`), em `pricing-sync`, `admin/commercial` e `admin/campaigns`.
7. `audit_logs` só é gravado pela rota de equipe; onboarding e billing não registram nele.
8. Colunas legadas em `organizations` (`plan`, `subscription_status`, `trial_ends_at`) e em `unimed_staging`.
9. Faixa de funcionários autodeclarada (possível subdeclaração para pagar menos); futura conferência com `PFUNC` do RM.
10. Telefone inválido no cadastro faz o Asaas recusar o cliente (o usuário decidiu validar no cadastro da empresa).
11. Bugs herdados do Java: validação de CPF sem dígito verificador; rota/sentença de consulta SQL do RM divergentes
    entre seed e código (`IR_ASU_002/003`, `IR_SAU_3`); ODataParser frágil (não aplicável ao SaaS).
12. **PDF do boleto no sandbox** (`/b/pdf/...`) não respondeu em 29/11/2026 (o Pix voltou a funcionar depois que o usuário
    cadastrou um dispositivo no painel do Asaas). Opção não decidida: conferir o PDF com tempo limite antes de exibir o link.
15. Painel: o usuário administrador compartilhado não diferencia Euder e Italo na auditoria (aceito pelo usuário).
17. Sem empresa vinculada, as APIs do sistema do cliente respondem 500 ("Usuário sem organização vinculada"); o ideal seria
    403 (comportamento antigo, sem impacto para clientes comuns).
16. `next dev` às vezes mantém um módulo antigo depois de criar uma função exportada nova (erro "is not a function"): reinicie
    o servidor antes de diagnosticar.
14. Dois uploads simultâneos da mesma empresa podem ultrapassar o limite de vidas em poucas vidas (sem trava entre eles).
13. A faixa de funcionários (`organizations.faixa_funcionarios`) agora só sugere o plano; nada mais depende dela para cobrar.

**Decisões pendentes (perguntar ao usuário)**
- **Competência do lote** (03/12/2026): adotada como o **mês da fatura**; o usuário vai confirmar com o Italo.
- **Lote da EngineNow** (`51994042060`, mesmo RM da empresa 1): excluir antes de enviar qualquer coisa ao RM, para não
  duplicar lançamentos.
- **Assinaturas `manual` (EngineNow, MAR & CEU, LEVISYS):** liberação gratuita criada na migration 004 para as contas
  que já existiam antes do billing (ativas, sem plano, sem Asaas, sem limite de vidas). Desde 03/12/2026 o painel define
  o plano delas ("Trocar plano" vira definição inicial, sem cobrança) e o cliente não vê troca/cancelamento pelo site.
  Decidir se elas continuam gratuitas ou passam a assinar pelo checkout.
- **Tailwind (pedido do Italo, 01/12/2026, "usar mais o Tailwind"):** a análise de 02/12 não achou classes fora da forma
  canônica nem avisos no CSS (o `.vscode/` versionado faz o editor ler `*.css` como Tailwind e recomenda a extensão). Aguardam
  resposta: (a) tema com `@theme` (cores com nome, ex. `primary`; hoje 964 usos diretos da paleta, 89 combinações) e (b) trocar
  `outline-none` (31 usos) por `outline-hidden` (acessibilidade no modo de alto contraste). Pedir ao Italo um print da aba
  Problems se os 3 avisos de CSS continuarem.
- **Papéis e permissões** (02/12/2026): o usuário vai discutir com o Italo. Hoje: owner tudo; admin sem billing; operator
  executa o agente mas não exclui carga nem reverte envelope (`agent:panic`); viewer só lê. Não alterar até decidirem.
- **Banco de desenvolvimento:** criar um segundo projeto Supabase e aplicar 001..013 (seção 6); aguarda a senha do banco.
- **E-mail transacional (Resend):** conta no e-mail da GenteSync, chave `RESEND_API_KEY`; definir se há domínio próprio.
- Preços reais dos planos e quem pode alterá-los (tela de administrador do sistema).
- Efeito de **estorno/chargeback** no acesso (hoje só o razão é atualizado).
- Prazo de carência definitivo (hoje 5 dias, provisório) e frequência do cron (depende do plano da Vercel).
- Migrar para o **Asaas de produção** e emitir **NFS-e**.
- **Testes automatizados:** Etapas 1 e 2 **feitas em 04/12/2026** (seção 13.1). GitHub Actions: o usuário não quer.
- Criar um **banco de desenvolvimento** separado antes de entrar em produção real.
- Revogar o `SUPABASE_ACCESS_TOKEN` de escrita quando as migrations terminarem.
- Eventual conta Asaas própria do GenteSync (hoje compartilhada com o produto do Italo).

---

## 16. Próximos passos (em ordem)

0. **Testes do agente com o RM** na empresa 1: auditar o lote do SEBRAE e conferir as prévias antes de enviar (o usuário
   ainda não quer enviar nada); excluir o lote da EngineNow antes de qualquer envio. Etapa de **testes automatizados**
   (Vitest + Testing Library + jsdom, seção 15).
1. **Fase 7 Etapa B** (seção 10): downgrade com atrito, cancelamento em etapas com ofertas de retenção (área "Ofertas para
   cancelamento" no admin), pausa da assinatura (prazo máximo nos parâmetros), aviso ao admin por e-mail e no painel.
   Depende de definir o e-mail (Resend; domínio próprio?).
2. **Decisões com o usuário/Italo:** papéis e permissões (não mexer até decidirem); preços reais; estorno/chargeback;
   carência definitiva; conta Asaas própria. Carga grátis extra para cancelados: deixar quieto.
3. **Antes de cobrar de verdade:** Asaas de produção e NFS-e; banco de desenvolvimento separado (aguarda a senha);
   validar telefone no cadastro; termos de uso, privacidade, DPA e expurgo LGPD (Sprint 2).
4. **Conferências futuras:** perto de 01/02/2027, ver se o Asaas gerou sozinho a cobrança de fevereiro da empresa 1
   (`sub_7pwo962hmwy9fyyj`, R$ 399); PDF do boleto no sandbox (conferir com tempo limite antes de exibir o link).
5. **Dívida técnica:** `audit_logs` sem onboarding/billing; colunas
   legadas; usuário sem empresa recebe 500 (deveria ser 403); `select_own_organization` sem prazo do suporte; executor de
   testes (Vitest) e scripts de teste versionados; revogar o `SUPABASE_ACCESS_TOKEN` de escrita.
6. **Italo:** remover no Asaas o webhook duplicado "GenteSync Pagamentos" (`/api/webhook/payments/asaas`, 404).
7. Seguir o `ROADMAP.md` (Sprint 2 em diante: LGPD, multi-operadora, novos agentes, IA).

---

## 17. Preferências do usuário e forma de trabalhar

- Idioma: **português do Brasil**; respostas objetivas, explicando conceitos quando ele pedir (já pediu explicações de
  RLS/políticas, do item `agent_runs` e da sincronização).
- Quer **automação** em vez de verificações manuais; pensa em **escala** (muitos clientes).
- Quer **tag de retorno** antes de mudanças grandes e **commit único** por etapa; **autoriza o push** explicitamente.
- **Não fazer commit a cada correção** (03/12/2026): juntar várias funcionalidades/correções e só fazer commit (e o Build
  Gate) quando ele pedir ou quando um bloco de trabalho fechar.
- Prefere que a IA **execute** o que for possível (cadastrar webhook por API, aplicar migrations aprovadas, criar
  empresa de teste) e só traga ao usuário o que depende de acesso dele (variáveis da Vercel, senhas, painéis).
- Dados de teste: telefones `8599` + 7 dígitos aleatórios; nunca repetir dígitos (o Asaas rejeitou `11999999999`).
- Valoriza que a IA **aponte riscos** (ex.: planilha com CPFs, política de RLS permissiva, conta Asaas compartilhada).

---

## 18. Mapeamento do projeto Java legado → TypeScript

Documentação do legado: `C:\git_gentesync\gentesync\CONTEXTO_PROJETO.md` (WAR Fluig, JAX-RS, SQL Server/MySQL/Oracle).

| Java (`gentesync`) | TypeScript (`gentesync_webapp`) |
| :--- | :--- |
| `UnimedParserService` (STEP 1, POI) | `modules/unimed/parser.ts` + `api/agents/unimed/upload` |
| `UnimedEnrichmentService` (STEP 2, `parallelStream`) | `api/agents/unimed/audit-chunk` + `lib/rm/lookup.ts` |
| `UnimedHealthHistorySyncService` + `RmHealthHistoryClientService` (STEP 3, circuit breaker) | `api/agents/unimed/sync-history-chunk` + `lib/rm/health-history.ts` + `modules/unimed/map-reduce.ts` |
| `UnimedPayEnvelopeSyncService` + `RmPayEnvelopeClientService` (STEP 4, Map-Reduce, upsert) | `api/agents/unimed/sync-envelope-chunk` + `lib/rm/pay-envelope.ts` |
| `DELETE /reverter/envelope-pagamento` | `api/agents/unimed/revert-envelope` |
| `GSY_CFG_GENTESYNC` (config no banco do Fluig) | `rm_connections` (por organização, senha cifrada) |
| `GSY_STG_UNIMED` | `unimed_staging` |
| Senha de fábrica fixa `X-Senha-Fabrica` | Substituída por Supabase Auth + RBAC |
| Paginação por dialeto SQL (multi-banco) | Não se aplica (Postgres único) |

---

## 19. Changelog do contexto

- **2026-12-04 (testes, Etapa 2)** - Rotas do agente e da cobrança testadas com Supabase falso em memória e RM/Asaas
  simulados (23 testes; total 81). Sem commit.

- **2026-12-04 (testes automatizados, Etapa 1)** - Vitest + Testing Library + jsdom; 58 testes em `tests/`; `npm test` no Build
  Gate; `npm audit fix` nas dependências de desenvolvimento (cross-spawn, minimatch). Sem commit.

- **2026-12-03 (auditoria mais rápida)** - Uma consulta ao RM por pessoa em vez de por linha (278 x 3.413 no SEBRAE; 44 s).
  Sem commit.

- **2026-12-03 (painel de conciliação)** - Painel com os 4 totais do lote por processo e a explicação da diferença. Sem commit.

- **2026-12-03 (diálogo de confirmação e commit do bloco)** - `components/confirm-dialog.tsx` (`ConfirmDialogProvider` no layout
  raiz, `useConfirm`): botões Sim/Não centralizados, tons danger/warning/info, foco no "Não" em ação destrutiva, Esc e clique
  fora = Não; substituiu os 12 `window.confirm` (agente, Equipe, painel). 11 verificações de interação com jsdom. Bloco
  "processamento do agente Unimed" enviado à `main`.

- **2026-12-03 (lotes)** - Cada importação é um lote ("Contrato 51994042060 · Lote 3 · Novembro/26"). Decisões: competência =
  mês da fatura, informada no upload com sugestão pelo nome do arquivo (`modules/unimed/batch.ts`); folha (Ano/Mês Comp.)
  preenchida com o mesmo mês; mesmo contrato + mesma competência bloqueado, salvo confirmação de **planilha complementar**
  (`metadata.complemento`); numeração sequencial por empresa. Todas as rotas do agente (`staging?lote=`, `audit-chunk`,
  `sync-*`, `revert-envelope`, exclusão) recebem `loteId` (uuid); a guarda não cria mais execução inexistente (404
  `AgentRunNotFoundError`); vidas e readmissão por lote; Dashboard/Histórico mostram "Lote N · Mês/AA" e o contrato. Upload
  aceita .csv. Migration 014. 18 verificações ponta a ponta + 4 unitárias. Sem commit.

- **2026-12-03 (tabelas do agente)** - Tabela Analítica e Sintéticas (Histórico/Envelope) com filtros e paginação
  (25/50/100 por página, padrão 50): Analítica busca nome, chapa, CPF e motivo do erro, filtra status (inclui "todos os
  erros") e situação no RM; Sintéticas buscam chapa/coligada e filtram evento. Totais (quantidade e valor) do resultado
  filtrado. Regras puras em `modules/unimed/table-filters.ts`; rodapé reutilizável `components/table-pagination.tsx`;
  componentes `AnalyticTable` e `PreviewTable`. O envio ao RM continua enviando a prévia inteira. Kanban sem mudança.
  Sem commit.

- **2026-12-03 (eventos da folha)** - A tela do agente tinha 2 campos editáveis (7000/9099 fixos no código) que sobrepunham
  os 4 eventos da Conexão RM na auditoria, no histórico e até no envelope. Agora os eventos vêm só de /settings/rm
  ("3. Eventos da Folha"): a tela mostra os 4 só para leitura (`modules/unimed/folha-events.ts`), as rotas ignoram
  eventos vindos do navegador e recusam (422) a etapa se faltar evento cadastrado; a prévia do envelope usa o evento de
  envelope (antes mostrava o de saúde). Sem commit.

- **2026-12-03 (faturas grandes e CPF)** - Importação real do CSV de homologação do SEBRAE (3.413 linhas) revelou: (1) a
  tela lia só 1.000 linhas (limite do PostgREST) e os cards mostravam 1.000; (2) **o envio de histórico/envelope ao RM
  consolidava por pessoa só as primeiras 1.000 linhas** (valor parcial + segundo lançamento para a mesma pessoa) e a
  reversão do envelope parava antes do fim; (3) o seletor de faturas lia só as 500 linhas mais recentes; (4) 1.099 linhas
  rejeitadas eram CPFs sem zero à esquerda (coluna numérica no arquivo), todos válidos ao completar. Corrigido:
  `lib/unimed-staging.ts` (`fetchAllStagingRows`, paginado) nas rotas `staging`, `sync-history-chunk`,
  `sync-envelope-chunk` e `revert-envelope`; seletor pelas execuções (`agent_runs`); card "Total na Planilha" com linhas
  lidas/rejeitadas (de `agent_runs.metadata`); `normalizeCpf` no parser. O CSV agora entra inteiro (3.413 válidas,
  R$ 16.482,99). Biblioteca `xlsx` 0.20.3 em `vendor/`. Tudo sem commit (o usuário pediu para juntar).

- **2026-12-03 (empresas sem plano)** - Painel define o plano inicial de assinatura `manual` (antes dava erro); troca
  em assinatura fora do Asaas nunca cobra diferença; `/billing` de assinatura manual sem troca/cancelamento, com aviso.
  Conexão RM copiada só para a empresa de teste 1; processamentos dela zerados para testes do zero.

- **2026-12-02 (lint e editor)** - Corrigidos os 2 erros antigos do ESLint; `.vscode/` com Tailwind e ESLint; análise do
  pedido do Italo sobre Tailwind registrada (seção 15).

- **2026-12-02 (documentos)** - README reescrito; CHANGELOG sem itens duplicados nas seções antigas; seção 16 refeita;
  pendências com o usuário (papéis com o Italo, e-mail, banco de dev) registradas; Italo já tem autenticador.

- **2026-12-02 (staging só pelo servidor)** - Rotas do agente gravam no staging com a `service_role`; migration 013 deixa o
  usuário só com leitura (fecha o desvio do limite de vidas pela API pública). Testado com proprietário, operador e
  visualizador reais.

- **2026-12-02 (migrations)** - 001 limpa e 002 reescrita com tudo o que só existia no banco real; 001..012 em banco vazio
  reproduzem a produção (zero diferenças). Explicado ao usuário o desvio do limite de vidas pela API pública (seção 15, item 6).

- **2026-12-02 (segurança e testes)** - Migration 012 (RLS por papel em `unimed_staging` e `rm_connections`); correção da
  cobrança do próximo ciclo em assinatura reativada; testes da carga grátis com 50 vidas e da readmissão por webhook real.

- **2026-12-02 (Fase 7 A)** - Fase 4 enviada (`c763e56`). "Plano & Assinatura" no menu do proprietário, card "Seu plano" com
  vidas do ciclo, "Alterar plano" e atalho de upgrade; decisões da Etapa B (retenção, pausa, aviso ao admin) registradas.

- **2026-12-01 (Fase 4)** — Troca de plano (upgrade com cobrança avulsa da diferença; downgrade agendado; 3 modos no painel),
  cancelamento no fim do período e reativação; migration 011.

- **2026-12-01 (planos dinâmicos, campanhas e cupons)** — Fase 6 em 3 etapas: migration 010, CRUD de planos com indicadores
  e planos privados, vitrine reutilizável para a home (`PlansShowcase`), campanhas e cupons; vale só o maior desconto.
  Commits locais, push adiado pelo usuário. Empresa de teste 2 criada.

- **2026-12-01 (ações comerciais)** — Subfase E do painel: migration 009, preço efetivo por vencimento, desconto (próximo
  ciclo ou fatura em aberto), cortesia com suspensão da cobrança no Asaas, carga grátis extra; avisos ao cliente.

- **2026-11-30 (modo suporte)** — Subfase D do painel: migration 008, empresa ativa única, entrar/sair do sistema do cliente
  como proprietário por 2 horas, prazo imposto pelo banco, auditoria.

- **2026-11-30 (e-mail do admin)** — O usuário administrador passou de `levisys.sistema+admin@gmail.com` para
  `gentesync.admin@gmail.com` (mesmo usuário e acesso; senha inalterada).

- **2026-11-30 (painel A–C)** — Painel de administração: migration 007, guarda com MFA, telas, auditoria imutável, valor
  contratado, mudança de preço ao próximo ciclo, usuário administrador compartilhado criado. Seção 10 detalha.

- **2026-11-29 (Fase 3 e painel)** — Limite de vidas no agente (migration 006, status 9, aviso, readmissão automática);
  pagamento ponta a ponta validado; decisões do painel de administração (Fase 5) registradas na seção 10.

- **2026-11-29 (planos por vidas + pagamento no site)** — Fases 1 e 2 concluídas e enviadas: planos por vidas escolhidos pelo
  usuário (migration 005, `PlanSelector`, checkout com `planCode`, vencimento D+3) e painel "Pagar fatura" (Pix, boleto,
  cartão via Asaas; `/api/billing/payment`). Registrados: todas as decisões do usuário/Italo sobre vidas, ciclo, excedente,
  carga grátis, upgrade/downgrade e cartão; o desenho detalhado das Fases 3 e 4; a falha do sandbox no Pix/PDF; novas
  armadilhas (lint `set-state-in-effect`, `unstable_rethrow`, PowerShell). Commits: `fd8832f` (widgets), `1f87372` (Fase 1),
  `5ea9550` (Fase 2).

- **2026-11-28 (widgets)** — Interface refatorada para o padrão de widgets reutilizáveis do Italo (`ViewCard` etc.); `billing` e `history` viraram composição de componentes, o menu foi dividido em `SidebarNavLink`/`SidebarModuleGroup` e os banners do Dashboard usam `AlertBanner`. Regra registrada na seção 13.

- **2026-11-28 (repositório público de novo)** — O Italo voltou o repositório para público e criou o `CRON_SECRET` na Vercel; novo push necessário para o deploy (as variáveis só valem em deploy novo).

- **2026-11-28 (APIs)** — Usuário sem sessão passa a receber 401 e corpo inválido 400 (`guardErrorResponse`).

- **2026-11-28 (autorrecuperação)** — A sincronização cancela no razão cobranças removidas no provedor; o checkout recria assinatura vazia e reaproveita fatura vencida. Empresa de teste agora com assinatura/fatura novas (`https://sandbox.asaas.com/i/0_9i5cbqffeu370n`).

- **2026-11-28 (identidade do Git e Vercel)** — O repositório foi privado por algumas horas (Italo) e voltou a **público**; durante o período privado a Vercel bloqueou o deploy. Registrados: o bloqueio de deploy na Vercel (time Hobby + repositório privado exigem que o autor seja o dono do time) e a armadilha do e-mail do autor dos commits; os 4 commits anteriores ficaram com o e-mail do trabalho.

- **2026-11-28 (correção)** — Registrado o incidente `permission denied for table agent_runs` (`authenticated` sem privilégio na tabela) e a correção: acesso a `agent_runs` somente pelo servidor (`service_role`). Seções 6 e 15 ajustadas.

- **2026-11-28** — Criação deste documento. Registra: menu agrupado por módulo; acesso por módulo e carga gratuita;
  `agent_runs`; hardening de RLS (003) e modelo de billing (004); integração Asaas (sandbox) com checkout, webhook e
  reconciliação automática; deploy em `https://gentesync.vercel.app`; pendências (variáveis `ASAAS_WEBHOOK_TOKEN` e
  `CRON_SECRET` na Vercel, cadastro do webhook, teste de pagamento). Tag de retorno `pre-billing-2026-11-28`.
