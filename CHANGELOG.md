# Changelog — GenteSync Enterprise SaaS

Registro das mudanças relevantes do projeto, da mais recente para a mais antiga.
Formato inspirado em [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/). O projeto ainda não usa
versionamento semântico: cada entrada é identificada por data e commit.

> Para entender o projeto como um todo (arquitetura, decisões, estado atual e próximos passos), leia
> [`CONTEXTO_PROJETO.md`](./CONTEXTO_PROJETO.md). O planejamento por sprints está em [`ROADMAP.md`](./ROADMAP.md).

**Tags de retorno**

| Tag | Commit | Significado |
| :--- | :--- | :--- |
| `pre-billing-2026-11-28` | `7c3d62c` | Estado estável antes do billing por módulo, da carga gratuita e da integração Asaas. |

---

## [Não publicado]

### Segurança
- Staging Unimed gravado só pelo servidor: as rotas do agente (upload, auditoria, sincronização de histórico e envelope, reversão e estorno) gravam com a service_role depois de conferir permissão, acesso e limite de vidas; a migration 013 tira do usuário a escrita direta (antes um proprietário, administrador ou operador podia, pela API pública do Supabase, mudar linhas "Fora do plano" para "Importado").
- Migration 012: RLS por papel. unimed_staging só aceita gravação de owner/admin/operator (antes qualquer membro, inclusive visualizador); rm_connections só de owner/admin (um operador ou visualizador podia trocar o host do RM e receber a senha enviada pelo servidor); removida a política duplicada que ignorava o prazo do modo suporte.

### Corrigido
- Migrations: a 001 tinha colado no fim o conteúdo da 002, e a 002 estava vazia; várias tabelas, colunas, políticas e permissões existiam só no banco real (audit_logs, cadastro da empresa, colunas de lote do staging, permissões do anon, RLS automática). A 002 foi reescrita com tudo isso; aplicar 001..012 num banco novo reproduz a produção (conferido objeto a objeto).
- Assinatura reativada: a mensalidade já gerada do próximo ciclo não era reconhecida (chargesForNextCycle exigia um pagamento confirmado na mesma assinatura do Asaas), então upgrade, reajuste de preço, desconto "a partir do próximo ciclo" e campanha para clientes atuais não chegavam a ela. Agora vale o fim do período pago.

### Adicionado
- Meu plano (Fase 7, etapa A): item "Plano & Assinatura" no menu do proprietário; card "Seu plano" no topo do /billing com plano, valor, próximo vencimento, barra de vidas do ciclo (amarela a partir de 80%, vermelha no limite), vidas fora do plano, botão "Alterar plano" e atalho "Fazer upgrade para X" (abre a prévia da troca), com convite em destaque perto do limite ou com vidas fora do plano; /api/billing/summary devolve currentPlan e usage; PlanCardView ganha maxLives; o aviso de limite do agente passa a dizer "Fazer upgrade".
- Fase 4: troca de plano pelo cliente (upgrade na hora com cobrança avulsa da diferença proporcional, paga no painel de Pix/boleto; downgrade agendado para o fim do período, com desistência) e pelo painel (regras do cliente, imediata sem cobrança ou no próximo ciclo); preço promocional de campanha termina na troca; diferença vencida bloqueia após a carência; cancelamento pelo cliente no fim do período pago, com motivo, e reativação antes do fim; migration 011 (charge_kind, agendamento, cancelamento, plan_changes).
- Cupons (etapa 3 de planos e promoções): % ou R$, planos, validade, limite de usos e duração; só na primeira assinatura, um uso por empresa; campo "Tem um cupom?" no /billing com prévia da 1ª cobrança (avisa quando a campanha é melhor); link de divulgação /billing?cupom=CODIGO; checkout registra o uso; trocar de plano antes de pagar reaplica as ofertas. Aba Cupons no painel.
- Campanhas (etapa 2 de planos e promoções): "do dia X ao dia Y" preço promocional, % ou R$ para um ou vários planos; público escolhido pelo admin (só novas assinaturas ou novas e atuais; atuais a partir do próximo ciclo); o cliente mantém a oferta por N meses; aparece na vitrine ("de R$ 199 por R$ 149 até 31/12"); aplicada no checkout da nova assinatura; encerrar cancela as ofertas ainda não iniciadas. Aba Campanhas no painel.
- Planos dinâmicos (etapa 1 de planos e promoções): migration 010; cadastro completo no painel (criar, editar em painel lateral, duplicar, reordenar, pôr/tirar da venda, arquivar, restaurar, excluir só plano nunca usado); indicadores à venda, venda pelo site, público/privado, selo de destaque, descrição, benefícios e faixa sugerida; liberação de plano privado por empresa; tabela compacta e prévia "Ver como o cliente vê"; componentes reutilizáveis de vitrine (components/plans/plan-card, plan-grid, plans-showcase) e rota pública GET /api/public/plans; vale só o maior desconto quando mais de um se aplica.
- Ações comerciais do painel (subfase E): desconto por cliente (% ou R$, N meses ou sem prazo, a partir do próximo ciclo ou já na fatura em aberto), cortesia com prazo renovável e suspensão da cobrança no Asaas, carga grátis extra com limite escolhido; migration 009; regra central de preço por data de vencimento (modules/billing/pricing.ts, lib/billing/pricing-sync.ts) usada também na mudança de preço, no checkout, no webhook e na rotina diária; avisos de desconto e cortesia no /billing do cliente.
- Modo suporte do painel (subfase D): o administrador entra no sistema de qualquer cliente como proprietário por 2 horas (botão na ficha), com faixa "Modo suporte" e saída; migration 008 (organization_members.support_expires_at; prazo imposto pelas políticas do banco; Equipe não lista o suporte); empresa ativa resolvida num único lugar (lib/supabase/membership.ts, cookie gs_active_org); entradas e saídas auditadas.
- Painel de administração da plataforma (/admin), subfases A–C: migration 007 (platform_admins, platform_audit_logs imutável, module_subscriptions.contracted_price_cents, illing_settings.first_due_days); guarda com MFA por app autenticador (al2, vários autenticadores no mesmo usuário); telas de visão geral, clientes e ficha (com "Conferir com o Asaas"), planos e preços (novo preço vale para as assinaturas atuais a partir do próximo ciclo, inclusive cobranças já geradas do próximo ciclo), parâmetros, controle do Asaas e autenticadores; toda alteração auditada; scripts/grant-platform-admin.mjs; widgets data-table e kpi-card. O valor esperado das cobranças passa a ser o valor contratado da assinatura; o prazo do 1º vencimento vira parâmetro.
- Limite de vidas do plano no agente Unimed: migration 006 (plan_usage_lives, illing_settings.free_load_max_lives = 50), regra pura modules/unimed/plan-limit.ts, lib/plan-usage.ts; o upload marca as vidas excedentes com o status 9 "Fora do plano" (ordem da planilha) e devolve o resumo plano; aviso PlanLimitNotice na tela do agente; readmissão automática no estorno e em toda mudança de assinatura; selo "fora do plano" no Histórico e outOfPlanCount no resumo.
- Pagamento no site em /billing (PaymentPanel): Pix (QR Code e copia e cola) e boleto (linha digitável e PDF) da cobrança em aberto; cartão somente na fatura do Asaas, com aviso de segurança; fatura do Asaas sempre como alternativa. Rota GET /api/billing/payment?method=summary|pix|boleto (somente owner; cobrança derivada da assinatura da organização). Widgets copy-field e segmented-control. Imagem do QR Code fora da auditoria (uditResponse).
- Planos por vidas escolhidos pelo usuário em /billing (PlanSelector, PlanOptionCard); checkout recebe planCode; 1º vencimento D+3; migration 005 (plans.max_lives, sort_order); scripts/apply-migration.mjs (ensaio por padrão).
- `scripts/register-asaas-webhook.mjs`: cadastro idempotente do webhook na conta Asaas (modo ensaio por padrão,
  `--apply` para criar). Audita a chamada em `billing_provider_requests`.
- `CONTEXTO_PROJETO.md`: documento fonte da verdade para humanos e para outras IAs continuarem o trabalho.
- Este `CHANGELOG.md`.
- `UNIMED_planilha_modelo.xlsx`: planilha modelo de importação do agente Unimed (somente dados de teste, confirmado pelo usuário).

### Corrigido
- **Produção:** `permission denied for table agent_runs` derrubava o Dashboard, o Histórico e o agente. O papel `authenticated` não tem privilégio de tabela em `agent_runs`; o código novo (`agent-runs.ts`, `ensureAgentRunId` e `/api/dashboard/summary`) a acessava com o client do usuário. Agora o servidor acessa a tabela com a `service_role`, filtrando pela organização validada (sem migration). Efeito colateral positivo: um `viewer` não consegue mais gravar em `agent_runs` pela API pública.

### Refatorado (interface em widgets reutilizáveis, padrão do Italo)
- **Novos widgets compartilhados** em `src/components/`: `ViewCard`, `AlertBanner`, `StatusPill`, `PageHeader`, `EmptyState`, `SidebarNavLink` e `SidebarModuleGroup`.
- `billing/page.tsx` (364 linhas, tudo inline) agora só orquestra: `PlanCard` e `ChargesTable` (em `billing/components/`), hook `usePaymentWatch` e textos/tons em `modules/billing/billing-labels.ts`.
- `history/page.tsx` usa `BatchesTable` e `BatchIntegrationBadge`; o menu lateral foi composto por `SidebarModuleGroup`/`SidebarNavLink`; os banners do Dashboard usam `AlertBanner`.
- Sem mudança de comportamento. Pequenos ajustes visuais: situação das cobranças e do plano em selos coloridos e cabeçalhos de cartões padronizados.

### Corrigido (respostas das APIs)
- Usuário sem sessão agora recebe **HTTP 401** (`AuthRequiredError` em `getActiveOrgContext`), em vez de 500, nas rotas de billing, agentes, staging e configurações do RM. Corpo de requisição inválido (`ZodError`) recebe **HTTP 400** com o campo e o motivo. Tudo centralizado em `guardErrorResponse`.

### Corrigido (autorrecuperação do billing)
- Cobrança removida no painel do Asaas deixava a empresa travada (assinatura ativa no provedor, sem fatura, e o razão local ainda `expected`). Agora: a **sincronização** marca como `canceled` as cobranças do razão que não existem mais no provedor; o **checkout** reaproveita a fatura em aberto (pendente **ou vencida**), **descarta e recria** a assinatura vazia (sem fatura e sem pagamento) e, se o pagamento já foi confirmado, apenas atualiza o acesso. Testado no sandbox com a empresa de teste.
- `BillingError` movido para `lib/billing/errors.ts` (evita dependência circular).

### Documentação
- O repositório ficou **privado** por algumas horas (Italo) e voltou a **público**. Enquanto privado, a Vercel (time Hobby) bloqueou o deploy de commits cujo autor não é o dono do time ("GitHub user not found"); em repositório público a colaboração é gratuita. Armadilha e saídas registradas no `CONTEXTO_PROJETO.md`.

### Alterado
- `ROADMAP.md`: Sprint 1 reescrita com as decisões e entregas reais; Sprint 3 e Governança atualizadas.

---

## 2026-11-28 — `7948160` — Webhook do Asaas e reconciliação automática

### Adicionado
- Fase 4: troca de plano pelo cliente (upgrade na hora com cobrança avulsa da diferença proporcional, paga no painel de Pix/boleto; downgrade agendado para o fim do período, com desistência) e pelo painel (regras do cliente, imediata sem cobrança ou no próximo ciclo); preço promocional de campanha termina na troca; diferença vencida bloqueia após a carência; cancelamento pelo cliente no fim do período pago, com motivo, e reativação antes do fim; migration 011 (charge_kind, agendamento, cancelamento, plan_changes).
- Cupons (etapa 3 de planos e promoções): % ou R$, planos, validade, limite de usos e duração; só na primeira assinatura, um uso por empresa; campo "Tem um cupom?" no /billing com prévia da 1ª cobrança (avisa quando a campanha é melhor); link de divulgação /billing?cupom=CODIGO; checkout registra o uso; trocar de plano antes de pagar reaplica as ofertas. Aba Cupons no painel.
- Campanhas (etapa 2 de planos e promoções): "do dia X ao dia Y" preço promocional, % ou R$ para um ou vários planos; público escolhido pelo admin (só novas assinaturas ou novas e atuais; atuais a partir do próximo ciclo); o cliente mantém a oferta por N meses; aparece na vitrine ("de R$ 199 por R$ 149 até 31/12"); aplicada no checkout da nova assinatura; encerrar cancela as ofertas ainda não iniciadas. Aba Campanhas no painel.
- Planos dinâmicos (etapa 1 de planos e promoções): migration 010; cadastro completo no painel (criar, editar em painel lateral, duplicar, reordenar, pôr/tirar da venda, arquivar, restaurar, excluir só plano nunca usado); indicadores à venda, venda pelo site, público/privado, selo de destaque, descrição, benefícios e faixa sugerida; liberação de plano privado por empresa; tabela compacta e prévia "Ver como o cliente vê"; componentes reutilizáveis de vitrine (components/plans/plan-card, plan-grid, plans-showcase) e rota pública GET /api/public/plans; vale só o maior desconto quando mais de um se aplica.
- Ações comerciais do painel (subfase E): desconto por cliente (% ou R$, N meses ou sem prazo, a partir do próximo ciclo ou já na fatura em aberto), cortesia com prazo renovável e suspensão da cobrança no Asaas, carga grátis extra com limite escolhido; migration 009; regra central de preço por data de vencimento (modules/billing/pricing.ts, lib/billing/pricing-sync.ts) usada também na mudança de preço, no checkout, no webhook e na rotina diária; avisos de desconto e cortesia no /billing do cliente.
- Modo suporte do painel (subfase D): o administrador entra no sistema de qualquer cliente como proprietário por 2 horas (botão na ficha), com faixa "Modo suporte" e saída; migration 008 (organization_members.support_expires_at; prazo imposto pelas políticas do banco; Equipe não lista o suporte); empresa ativa resolvida num único lugar (lib/supabase/membership.ts, cookie gs_active_org); entradas e saídas auditadas.
- Painel de administração da plataforma (/admin), subfases A–C: migration 007 (platform_admins, platform_audit_logs imutável, module_subscriptions.contracted_price_cents, illing_settings.first_due_days); guarda com MFA por app autenticador (al2, vários autenticadores no mesmo usuário); telas de visão geral, clientes e ficha (com "Conferir com o Asaas"), planos e preços (novo preço vale para as assinaturas atuais a partir do próximo ciclo, inclusive cobranças já geradas do próximo ciclo), parâmetros, controle do Asaas e autenticadores; toda alteração auditada; scripts/grant-platform-admin.mjs; widgets data-table e kpi-card. O valor esperado das cobranças passa a ser o valor contratado da assinatura; o prazo do 1º vencimento vira parâmetro.
- Limite de vidas do plano no agente Unimed: migration 006 (plan_usage_lives, illing_settings.free_load_max_lives = 50), regra pura modules/unimed/plan-limit.ts, lib/plan-usage.ts; o upload marca as vidas excedentes com o status 9 "Fora do plano" (ordem da planilha) e devolve o resumo plano; aviso PlanLimitNotice na tela do agente; readmissão automática no estorno e em toda mudança de assinatura; selo "fora do plano" no Histórico e outOfPlanCount no resumo.
- Pagamento no site em /billing (PaymentPanel): Pix (QR Code e copia e cola) e boleto (linha digitável e PDF) da cobrança em aberto; cartão somente na fatura do Asaas, com aviso de segurança; fatura do Asaas sempre como alternativa. Rota GET /api/billing/payment?method=summary|pix|boleto (somente owner; cobrança derivada da assinatura da organização). Widgets copy-field e segmented-control. Imagem do QR Code fora da auditoria (uditResponse).
- Planos por vidas escolhidos pelo usuário em /billing (PlanSelector, PlanOptionCard); checkout recebe planCode; 1º vencimento D+3; migration 005 (plans.max_lives, sort_order); scripts/apply-migration.mjs (ensaio por padrão).
- **Webhook** `POST /api/webhooks/billing`: autenticação pelo header `asaas-access-token` (tempo constante),
  idempotência pelo id do evento em `billing_events`, eventos de assinaturas de terceiros ignorados sem gravar
  (a conta Asaas é compartilhada com outro produto) e resposta 200 mesmo se o processamento falhar, para não
  pausar a fila do provedor.
- **Regras de estado** (`modules/billing/billing-state.ts`): puras e monotônicas (webhook repetido ou fora de ordem
  não regride o estado). Período pago = vencimento + 1 mês; inadimplência conta a partir do vencimento.
- **Razão de cobranças** (`lib/billing/charges.ts`): valor esperado vem do plano; divergência de valor é registrada
  em `notes` (status `divergent` reservado a chargebacks).
- **Reconciliação automática**, sem etapa manual:
  - tela `/billing` acompanha o pagamento pendente sozinha (a cada 15 s, aba visível, até 40 tentativas);
  - rotina agendada `GET /api/cron/billing-sync` (Vercel Cron, diária, protegida por `CRON_SECRET`);
  - política por prioridade (`modules/billing/reconcile-policy.ts`): só confere assinaturas que precisam
    (eventos com falha, pendentes, em atraso, renovação próxima, conferência semanal), em lotes de 25 e com
    orçamento de 45 s, para escalar com o número de clientes;
  - `POST /api/billing/sync` com intervalo mínimo de 10 s por assinatura.
- `vercel.json` com o cron diário (plano Hobby só aceita 1 execução por dia; expressão mais frequente falha o deploy).

### Removido
- Botão manual "Verificar pagamento" (a verificação passou a ser automática).

---

## 2026-11-28 — `1df0958` — Billing por módulo, carga gratuita, RLS e Asaas

### Segurança
- **Migration 003**: removidas duas políticas de RLS permissivas demais. `authenticated_insert_organizations`
  permitia criar organização já `active`; `authenticated_insert_own_membership` permitia a qualquer usuário
  autenticado virar `owner` de qualquer organização. Nenhum fluxo do app dependia delas.
- Rotas `/api/agents/unimed/*` passaram a exigir RBAC (`agent:execute`, `agent:panic` no estorno e na reversão) e
  acesso ao módulo (HTTP 402). Antes, um `viewer` conseguia chamar a API diretamente.

### Adicionado
- Fase 4: troca de plano pelo cliente (upgrade na hora com cobrança avulsa da diferença proporcional, paga no painel de Pix/boleto; downgrade agendado para o fim do período, com desistência) e pelo painel (regras do cliente, imediata sem cobrança ou no próximo ciclo); preço promocional de campanha termina na troca; diferença vencida bloqueia após a carência; cancelamento pelo cliente no fim do período pago, com motivo, e reativação antes do fim; migration 011 (charge_kind, agendamento, cancelamento, plan_changes).
- Cupons (etapa 3 de planos e promoções): % ou R$, planos, validade, limite de usos e duração; só na primeira assinatura, um uso por empresa; campo "Tem um cupom?" no /billing com prévia da 1ª cobrança (avisa quando a campanha é melhor); link de divulgação /billing?cupom=CODIGO; checkout registra o uso; trocar de plano antes de pagar reaplica as ofertas. Aba Cupons no painel.
- Campanhas (etapa 2 de planos e promoções): "do dia X ao dia Y" preço promocional, % ou R$ para um ou vários planos; público escolhido pelo admin (só novas assinaturas ou novas e atuais; atuais a partir do próximo ciclo); o cliente mantém a oferta por N meses; aparece na vitrine ("de R$ 199 por R$ 149 até 31/12"); aplicada no checkout da nova assinatura; encerrar cancela as ofertas ainda não iniciadas. Aba Campanhas no painel.
- Planos dinâmicos (etapa 1 de planos e promoções): migration 010; cadastro completo no painel (criar, editar em painel lateral, duplicar, reordenar, pôr/tirar da venda, arquivar, restaurar, excluir só plano nunca usado); indicadores à venda, venda pelo site, público/privado, selo de destaque, descrição, benefícios e faixa sugerida; liberação de plano privado por empresa; tabela compacta e prévia "Ver como o cliente vê"; componentes reutilizáveis de vitrine (components/plans/plan-card, plan-grid, plans-showcase) e rota pública GET /api/public/plans; vale só o maior desconto quando mais de um se aplica.
- Ações comerciais do painel (subfase E): desconto por cliente (% ou R$, N meses ou sem prazo, a partir do próximo ciclo ou já na fatura em aberto), cortesia com prazo renovável e suspensão da cobrança no Asaas, carga grátis extra com limite escolhido; migration 009; regra central de preço por data de vencimento (modules/billing/pricing.ts, lib/billing/pricing-sync.ts) usada também na mudança de preço, no checkout, no webhook e na rotina diária; avisos de desconto e cortesia no /billing do cliente.
- Modo suporte do painel (subfase D): o administrador entra no sistema de qualquer cliente como proprietário por 2 horas (botão na ficha), com faixa "Modo suporte" e saída; migration 008 (organization_members.support_expires_at; prazo imposto pelas políticas do banco; Equipe não lista o suporte); empresa ativa resolvida num único lugar (lib/supabase/membership.ts, cookie gs_active_org); entradas e saídas auditadas.
- Painel de administração da plataforma (/admin), subfases A–C: migration 007 (platform_admins, platform_audit_logs imutável, module_subscriptions.contracted_price_cents, illing_settings.first_due_days); guarda com MFA por app autenticador (al2, vários autenticadores no mesmo usuário); telas de visão geral, clientes e ficha (com "Conferir com o Asaas"), planos e preços (novo preço vale para as assinaturas atuais a partir do próximo ciclo, inclusive cobranças já geradas do próximo ciclo), parâmetros, controle do Asaas e autenticadores; toda alteração auditada; scripts/grant-platform-admin.mjs; widgets data-table e kpi-card. O valor esperado das cobranças passa a ser o valor contratado da assinatura; o prazo do 1º vencimento vira parâmetro.
- Limite de vidas do plano no agente Unimed: migration 006 (plan_usage_lives, illing_settings.free_load_max_lives = 50), regra pura modules/unimed/plan-limit.ts, lib/plan-usage.ts; o upload marca as vidas excedentes com o status 9 "Fora do plano" (ordem da planilha) e devolve o resumo plano; aviso PlanLimitNotice na tela do agente; readmissão automática no estorno e em toda mudança de assinatura; selo "fora do plano" no Histórico e outOfPlanCount no resumo.
- Pagamento no site em /billing (PaymentPanel): Pix (QR Code e copia e cola) e boleto (linha digitável e PDF) da cobrança em aberto; cartão somente na fatura do Asaas, com aviso de segurança; fatura do Asaas sempre como alternativa. Rota GET /api/billing/payment?method=summary|pix|boleto (somente owner; cobrança derivada da assinatura da organização). Widgets copy-field e segmented-control. Imagem do QR Code fora da auditoria (uditResponse).
- Planos por vidas escolhidos pelo usuário em /billing (PlanSelector, PlanOptionCard); checkout recebe planCode; 1º vencimento D+3; migration 005 (plans.max_lives, sort_order); scripts/apply-migration.mjs (ensaio por padrão).
- **Menu agrupado por módulo** (`modules/navigation/module-registry.ts`); grupo recolhível "Coparticipação".
- **Acesso por módulo** (`modules/billing/module-access.ts`, `lib/subscription-guard.ts`): estados
  `free_available`, `free_in_progress`, `free_consumed`, `subscribed`, `past_due_grace`, `blocked`.
  Carga gratuita = uma fatura processada até o envio ao RM; reserva atômica na primeira gravação no RM
  (`claim_free_load`); encerrada quando a execução não tem pendências. Dashboard e Histórico seguem em leitura;
  Conexão RM e Equipe nunca são bloqueadas.
- **Migration 004**: `employee_ranges`, `plans`, `module_subscriptions`, `billing_settings`, `billing_events`,
  `billing_provider_requests` (auditoria imutável do que enviamos ao provedor) e `billing_expected_charges`
  (razão do que esperamos receber, para batimento de contas); função `claim_free_load`; migração das 3
  organizações já ativas para `module_subscriptions` com provedor `manual`.
- **Execuções (`agent_runs`)**: o upload registra a carga com totais e metadados; as etapas atualizam o status
  (derivado da staging em `modules/unimed/run-status.ts`) e os contadores por `status_integracao`
  (`metadata.statusCounts`).
- **Integração Asaas (sandbox)**: cliente HTTP único auditado (`lib/billing/asaas/client.ts`); cada empresa vira
  um cliente no grupo "GenteSync" (`groupName`), com referência externa `gentesync:org:<id>`; assinatura mensal
  `UNDEFINED` (Pix, boleto ou cartão escolhidos na fatura hospedada); `POST /api/billing/checkout` e
  `GET /api/billing/summary`; tela `/billing` com plano, estado de acesso e cobranças.
- Plano resolvido pela faixa de funcionários da empresa (preços **fictícios** para teste).

### Alterado
- Dashboard e Histórico leem `agent_runs` em vez de varrer `unimed_staging`.
- `entitlements.ts` recebe o acesso ao módulo e não depende mais de assinatura para Conexão RM e Equipe.
- Histórico: selo "Integrado" (antes "100% Integrado") e aviso "N sem integração" para linhas de demitido ou
  não localizadas.
- `createClient()` e `loadModuleAccess()` chamam `await io()` (Cache Components do Next 16).

### Corrigido
- KPIs do Dashboard: a classificação antiga tratava `status >= 3` como histórico e `>= 4` como envelope, que não
  correspondiam aos status gravados (histórico = 5 e 7; envelope = 7; pendente = 1, 2, 5, 6 e 8).
- Dashboard consultava `rm_connections.base_url` (coluna inexistente); o correto é `host_url`.
- Alerta de DevTools "Blocking Route / `Date.now()`" (leitura de hora durante o prerender).
- `ASAAS_API_URL` apontava para o site de login; correto: `https://api-sandbox.asaas.com`.
- Chave do Asaas começa com `$`, que o Next expande nos `.env`; no `.env.local` ela precisa de `\$`.

### Removido
- `history/layout.tsx` (Histórico deixou de exigir assinatura) e a exigência de assinatura em `/settings/*`.

---

## 2026-11-26

- `7720ee7`, `0168dac`, `59abe7b`, `7c3d62c`: documentação de engenharia no README e `ROADMAP.md` por sprints.
- `89f678b`: correção do RLS no onboarding (via client admin), máscaras numéricas e site obrigatório.
- `132f73f`: ajustes em `dashboard.service.ts` e `entitlements.ts`.
- `d51e469`: redirecionamento automático para `/onboarding` no layout do dashboard.

## 2026-11-25

- `d569e9c`: cadastro direto de equipe (RBAC) e endpoint de blindagem para o visualizador.
- `c07f7a3`: onboarding empresarial (CNPJ/CEP, BrasilAPI), bloqueio por assinatura e ajustes de Tailwind v4.
- `be5675f`, `79a34ef`: alinhamento do dashboard ao schema real (`unimed_staging`), RPC de equipe e exibição do erro
  real do Postgres no upload.
- `c370264`, `a440abc`: bloqueios RBAC no servidor, trilha de auditoria (`audit_logs`) e SEO avançado.
- `820d3c4`: menu lateral retrátil, dashboard inicial, histórico de cargas e gestão de equipe.
- `c890ced`: remoção de `new Date()` do rodapé (compatibilidade com o prerender do Next 16).

## 2026-11-24

- `6510af8`: MVP do GenteSync SaaS (Next.js + Supabase + agente Unimed com TOTVS RM), portado do projeto Java
  `gentesync` (WAR no Fluig).
- `434fb0d`: commit inicial (Create Next App).
