# Roadmap & Planejamento de Sprints — GenteSync Enterprise SaaS

> **Documento vivo de engenharia e produto.** Organiza as entregas do GenteSync em Sprints incrementais, com escopo técnico, regras de negócio e critérios de aceite claros para toda a equipe de desenvolvimento.

---

## Legenda de Status

- `[x]` Concluído e validado em produção
- `[ ]` Planejado / Backlog
- `[-]` Em andamento

---

## Sprint 0 — Fundação MVP, Segurança RBAC & SEO (Concluído)

**Objetivo:** Estabelecer a base multi-tenant segura (Next.js 16 + Supabase + Tailwind CSS v4), onboarding empresarial completo, bloqueio de assinatura e módulo inicial de Coparticipação Unimed.

- [x] Arquitetura modular (`src/modules/` para domínio `.ts` e `src/app/` para apresentação `.tsx`)
- [x] Engenharia de SEO avançada (`layout.tsx` pt-BR, `robots.ts`, `sitemap.ts`, `manifest.ts`, JSON-LD `Organization`, `SoftwareApplication` e `FAQPage`)
- [x] Fluxo automático `/login` (cadastro enxuto) → `/onboarding` (BrasilAPI CNPJ/CEP, máscaras numéricas, Módulo 11, Site obrigatório e qualificação de lead B2B)
- [x] Motor central de Entitlements (`src/modules/billing/entitlements.ts`) + bloqueio server-side de rotas pagas (`subscription-guard.ts`)
- [x] Segurança RBAC server-side (`rbac-guard.ts`), trilha de auditoria (`audit_logs`) e cadastro direto de equipe pelo Master (`/settings/team`)
- [x] Dashboard e Histórico alinhados ao schema real em português (`unimed_staging`) e ingestão Excel Unimed

---

## Sprint 1 — Monetização, Billing & Planos (G1, G2, G3)

**Objetivo:** Conectar o gateway de pagamento à tela `/billing`, automatizar a ativação/bloqueio de contas via webhook e suportar múltiplos níveis de plano no motor de Entitlements.

### Entregas Técnicas
- [ ] **Definição de Gateway & Planos:** Escolher gateway (Asaas, Stripe, Pagar.me ou Mercado Pago) e configurar produtos/assinaturas **G1**, **G2** e **G3**
- [ ] **Checkout & Portal de Faturas (`/billing`):** Substituir o placeholder visual por checkout real (Pix, Boleto e Cartão de Crédito recorrente)
- [ ] **Webhook de Assinatura (`/api/webhooks/billing`):** Atualizar automaticamente `organizations.subscription_status` (`active`, `past_due`, `canceled`) e gravar evento em `audit_logs`
- [ ] **Evolução de `entitlements.ts`:** Adicionar limites por plano (quantidade de coligadas, número de operadores/visualizadores e módulos contratados)

### Critérios de Aceite
- Pagamento confirmado libera imediatamente os módulos bloqueados sem intervenção manual no banco.
- Inadimplência após período de carência bloqueia os módulos operacionais mantendo acesso somente leitura ao Dashboard e `/billing`.

---

## Sprint 2 — Jurídico, Conformidade LGPD & Mensageria Transacional

**Objetivo:** Adequar o SaaS às exigências legais para tratamento de dados pessoais e sensíveis de saúde (LGPD) e habilitar comunicação oficial por e-mail.

### Entregas Técnicas
- [ ] **Documentação Legal Pública:** Criar páginas `/termos-de-uso`, `/privacidade` e aceite obrigatório com registro de timestamp/IP no `/onboarding`
- [ ] **DPA (Acordo de Processamento de Dados):** Disponibilizar contrato padrão definindo o Cliente como Controlador e o GenteSync como Operador
- [ ] **Política de Retenção & Expurgo (LGPD):** Rotina para anonimização ou exclusão automática de dados sensíveis de saúde (`unimed_staging`) após período configurável pós-integração
- [ ] **Mensageria Transacional (Resend + Custom SMTP Supabase):** Configurar domínio próprio para confirmação de conta, recuperação de senha, convites de equipe e alertas de fechamento

### Critérios de Aceite
- Nenhum novo cliente conclui `/onboarding` sem aceite explícito dos Termos e Política de Privacidade.
- E-mails transacionais disparados com domínio próprio e autenticação SPF/DKIM/DMARC.

---

## Sprint 3 — Refatoração Modular de Coparticipação & Blindagem de UX

**Objetivo:** Reorganizar o menu e o código para suportar múltiplas operadoras de saúde sob o módulo-pai **Coparticipação** e concluir a blindagem visual do perfil `viewer`.

### Entregas Técnicas
- [ ] **Menu Hierárquico Modular:** Criar pasta/grupo **Coparticipação** no `DashboardSidebar` contendo subitens para **Unimed**, **Hapvida** e espaço para **Bradesco Saúde**
- [ ] **Parser Hapvida (`src/modules/coparticipacao/hapvida/parser.ts`):** Implementar motor de Data Quality e leitura de layout da Hapvida isolado em `.ts`
- [ ] **Blindagem Total do Visualizador (`viewer`):** Consumir `/api/auth/permissions` em todas as telas de agentes para ocultar botões de mutação (*Upload*, *Auditoria*, *Enviar ao RM* e *Estorno*)
- [ ] **Normalização de Cabeçalhos TopSaúde:** Garantir `.trim().toUpperCase()` em todos os parsers para tolerar espaços invisíveis em planilhas de operadoras

### Critérios de Aceite
- Usuário `viewer` visualiza KPIs, lotes e detalhamento de coparticipação sem conseguir acionar nenhuma mutação (nem via UI, nem via API).
- Operadoras compartilham a mesma estrutura de auditoria e envio ao TOTVS RM sem duplicação de código.

---

## Sprint 4 — Motor ETL Self-Service v2 (Wizard De-Para & Versionamento)

**Objetivo:** Eliminar dependência de alterações de schema a cada mudança de planilha das operadoras, oferecendo mapeamento dinâmico e inteligente ao analista de DP.

### Entregas Técnicas
- [ ] **Banco Híbrido (Core + `JSONB`):** Nova estrutura de staging combinando colunas fixas de governança com `raw_payload` (`jsonb`) para absorver qualquer coluna nova sem `ALTER TABLE`
- [ ] **Versionamento de Layout (*Schema Drift Detection*):** Gerar hash dos cabeçalhos da planilha; pular o Wizard se o layout for conhecido ou destacar apenas colunas novas para criar a `v2`
- [ ] **Catálogo Dinâmico do TOTVS RM:** Introspecção via API do RM (`GetSchema` / metadados de DataServers como `FopHstAssistenciaSaudeData`) com cache por organização
- [ ] **Wizard Visual de De-Para:** Tabela interativa (`Coluna` | `Amostra` | `Tipo` | `Ligação RM` | `Papel` | `Transformação/Validação`) com motor de *Auto-Mapping* por sinônimos

### Critérios de Aceite
- Analista de DP importa uma planilha com colunas inéditas, mapeia no Wizard em menos de 3 minutos e salva como nova versão sem envolver a equipe de engenharia.

---

## Sprint 5 — Expansão do Ecossistema de Agentes de RH

**Objetivo:** Escalar o GenteSync como suíte completa de automação para TOTVS RM / RM Labore.

- [ ] **Módulo Férias:** Conferência automática de períodos aquisitivos, avisos e lançamentos de folha
- [ ] **Módulo Admissão Digital:** Validação de documentos e integração direta no cadastro de funcionários (`PFUNC` / `PPESSOA`)
- [ ] **Módulo Conferência de Folha:** Auditoria comparativa de variações entre competências antes do fechamento do RM Labore

---

## Governança de Contribuição

1. **Separação de Camadas:** Regras de negócio exclusivamente em `.ts` (`src/modules/` ou `src/lib/`); UI exclusivamente em `.tsx`.
2. **JSDoc Obrigatório:** Todo arquivo criado ou alterado deve manter cabeçalho completo com versão, regra de negócio, correlações arquiteturais e changelog.
3. **Tailwind CSS v4:** Utilizar apenas classes canônicas da v4 (sem sintaxes legadas da v3).
4. **Build Gate:** Nenhum commit deve ser enviado à branch principal sem aprovação limpa em `npm run build`.