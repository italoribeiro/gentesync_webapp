# GenteSync Enterprise SaaS
> 📋 **Acompanhamento detalhado de Sprints:** consulte o arquivo [ROADMAP.md](./ROADMAP.md) ou a aba **Projects** deste repositório.
> 🧭 **Contexto completo (arquitetura, decisões, estado atual e próximos passos):** [CONTEXTO_PROJETO.md](./CONTEXTO_PROJETO.md). Mudanças: [CHANGELOG.md](./CHANGELOG.md).

> **Plataforma modular de agentes inteligentes para automação de rotinas de RH e Departamento Pessoal integradas ao TOTVS RM (RM Labore).**

![Next.js](https://img.shields.io/badge/Next.js-16_App_Router-000000?style=flat-square&logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss)
![Supabase](https://img.shields.io/badge/Supabase-Postgres_%2B_RLS-3ECF8E?style=flat-square&logo=supabase)
![Asaas](https://img.shields.io/badge/Billing-Asaas-0030B9?style=flat-square)
![Vercel](https://img.shields.io/badge/Deploy-Vercel-000000?style=flat-square&logo=vercel)

---

## 1. Visão Geral

O **GenteSync** é um SaaS B2B multi-tenant projetado para eliminar retrabalho manual no Departamento Pessoal de empresas que operam o **TOTVS RM / RM Labore**. A plataforma opera 100% em nuvem (sem instaladores locais) e foi arquitetada como um **ecossistema modular**: uma única conexão segura com o ERP e uma única camada de governança (RBAC + acesso por módulo) sustentam múltiplos agentes de RH.

O primeiro módulo operacional é a **Coparticipação Unimed** (saneamento de faturas Excel, auditoria no RM, Histórico de Assistência à Saúde e Envelope de Pagamento / `PFMOVTEMP`), preparando a fundação para novos módulos (Hapvida, Bradesco Saúde, Férias, Admissão, etc.).

**Cobrança por módulo:** cada empresa tem uma carga gratuita e depois assina um plano por **vidas** (pessoas com coparticipação na fatura do ciclo). Pagamento por Pix ou boleto na própria tela, ou cartão na fatura do Asaas. Upgrade na hora com diferença proporcional, downgrade agendado, cancelamento no fim do período e reativação. Um **painel de administração** (`/admin`, com MFA por app autenticador) gerencia planos, preços, campanhas, cupons, descontos, cortesias e o acesso de suporte aos clientes.

---

## 2. Arquitetura & Stack Tecnológica

| Camada | Tecnologia | Responsabilidade |
| :--- | :--- | :--- |
| **Framework & SSR** | Next.js 16 (App Router, Cache Components) | Server Components, Route Guards, API Routes e SEO técnico |
| **Linguagem** | TypeScript (Strict) | Tipagem forte e contratos explícitos entre domínio e UI |
| **Estilização** | Tailwind CSS v4 | Design system responsivo com widgets reutilizáveis |
| **Banco & Auth** | Supabase (PostgreSQL + Auth + MFA TOTP) | Multi-tenancy com Row Level Security (RLS), RPCs e Auth |
| **Cobrança** | Asaas (API v3, webhook) | Clientes, assinaturas, cobranças avulsas, Pix e boleto |
| **Integrações Externas** | BrasilAPI & TOTVS RM REST | Consulta pública de CNPJ/CEP e integração nativa com o ERP |
| **Infraestrutura** | Vercel | Deploy contínuo (CI/CD via GitHub), Serverless Functions e Cron diário |

### Princípios de Engenharia (Padrão do Repositório)
1. **Separação Estrita de Camadas:** Toda regra de negócio, validação matemática, parser e agregação reside exclusivamente em arquivos `.ts` dentro de `src/modules/` (regras puras, sem I/O) ou `src/lib/` (servidor, com I/O). Arquivos `.tsx` atuam apenas como camada de apresentação e orquestração de UI.
2. **Governança Documental (JSDoc Obrigatório):** Todos os scripts do projeto devem conter cabeçalho JSDoc completo com `ARQUIVO`, `CAMADA`, `PRODUTO`, `AUTOR`, `DATA`, `VERSÃO`, `REGRA DE NEGÓCIO`, `CORRELAÇÕES ARQUITETURAIS` e `CHANGELOG`.
3. **Nomenclatura Portável:** Arquivos e diretórios em `kebab-case` (exceto componentes de tela em `PascalCase.tsx`) para compatibilidade entre Windows (dev) e Linux (Vercel).
4. **Defesa em Profundidade (Server-First Security):** Nenhuma restrição de acesso depende apenas de ocultar botões na UI. Rotas validam sessão, organização ativa, papel (`role`) e acesso ao módulo no servidor; o banco reforça com RLS. Tabelas sensíveis (cobrança, staging do agente, execuções) só são gravadas pelo servidor (`service_role`).

---

## 3. Estrutura de Diretórios

```text
src/
├── app/
│   ├── (auth)/login/               # Login e criação de conta (e-mail + senha)
│   ├── (dashboard)/                # Sistema do cliente (shell autenticado, menu, modo suporte)
│   │   ├── dashboard/              # Visão geral e KPIs
│   │   ├── agents/unimed-copart/   # Módulo Coparticipação Unimed (upload, auditoria, RM)
│   │   ├── history/                # Histórico de cargas
│   │   ├── billing/                # Plano & Assinatura: seu plano, troca, pagamento, cancelamento
│   │   └── settings/{rm,team}/     # Conexão TOTVS RM e equipe (RBAC)
│   ├── admin/                      # Painel da plataforma (MFA obrigatório)
│   │   ├── mfa/                    # Cadastro/verificação do app autenticador
│   │   └── (painel)/               # Visão geral, clientes, planos, parâmetros, cobranças, segurança
│   ├── onboarding/                 # Cadastro empresarial (CNPJ/CEP)
│   ├── api/
│   │   ├── agents/unimed/          # upload, staging, audit-chunk, sync-*-chunk, revert-envelope
│   │   ├── billing/                # summary, checkout, payment, coupon, plan-change, cancel, reactivate, sync
│   │   ├── admin/                  # APIs do painel (planos, campanhas, cupons, clientes, suporte...)
│   │   ├── webhooks/billing/       # Webhook do Asaas (token no header, idempotente)
│   │   ├── cron/billing-sync/      # Reconciliação diária (Vercel Cron, CRON_SECRET)
│   │   ├── public/plans/           # Vitrine pública de planos (para a home)
│   │   └── auth, dashboard, onboarding, settings, support
│   ├── page.tsx                    # Landing page B2B + JSON-LD
│   └── robots.ts, sitemap.ts, manifest.ts
├── components/                     # Widgets compartilhados (view-card, alert-banner, data-table, kpi-card...)
│   └── plans/                      # plan-card, plan-grid, plans-showcase (vitrine reutilizável)
│                                   # confirm-dialog (useConfirm: perguntas Sim/Não), table-pagination
├── lib/                            # Servidor (I/O)
│   ├── supabase/                   # Clientes browser, SSR e service role; empresa ativa (membership)
│   ├── billing/                    # Checkout, cobranças, webhook, reconciliação, preços, troca de plano
│   │   └── asaas/                  # Cliente HTTP único e auditado do Asaas
│   ├── admin/                      # Guarda com MFA, auditoria imutável, ações comerciais, suporte
│   ├── rm/                         # Integração TOTVS RM
│   ├── plan-usage.ts               # Limite de vidas do plano no agente
│   ├── subscription-guard.ts       # Acesso por módulo (carga grátis, assinatura, carência)
│   └── rbac.ts, rbac-guard.ts, agent-runs.ts, audit-log.ts, crypto.ts
├── modules/                        # Regras puras (sem I/O), testáveis isoladamente
│   ├── billing/                    # Estados de acesso, preços, catálogo, cupons, troca de plano
│   ├── admin/                      # Regras do painel (reajuste, parâmetros, rótulos)
│   ├── unimed/                     # Parser Excel, limite de vidas, status da execução
│   └── auth, dashboard, navigation, onboarding, team
└── services/                       # Clientes HTTP tipados consumidos pela UI

supabase/migrations/                # 001..014, aplicadas em ordem (ver seção 5)
scripts/                            # apply-migration, grant-platform-admin, register-asaas-webhook
```

---

## 4. Como rodar localmente

1. Node.js 22 ou superior e `npm install`.
2. Crie o `.env.local` (nunca versionado) com as variáveis abaixo. Os valores ficam com os responsáveis do projeto e na Vercel.

| Variável | Uso |
| :--- | :--- |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Projeto Supabase (públicas, usadas no navegador) |
| `SUPABASE_SERVICE_ROLE_KEY` | Cliente de serviço (somente servidor) |
| `ENCRYPTION_KEY` | Criptografia AES-256-GCM da senha do RM |
| `ASAAS_API_URL`, `ASAAS_API_KEY` | API do Asaas (sandbox em desenvolvimento) |
| `ASAAS_WEBHOOK_TOKEN` | Token conferido no webhook do Asaas |
| `CRON_SECRET` | Proteção da rotina diária `/api/cron/billing-sync` |
| `SUPABASE_ACCESS_TOKEN` | Opcional: só para aplicar migrations (Management API) |

3. `npm run dev` (http://localhost:3000). Antes de publicar: `npm run lint`, `npm test` e `npm run build`.

**Testes:** `npm test` roda os testes automatizados de `tests/` (Vitest + Testing Library + jsdom), sem acessar banco, Asaas ou RM; `npm run test:watch` roda a cada alteração.

---

## 5. Banco de dados

As migrations ficam em `supabase/migrations/` e são aplicadas **em ordem** pela Management API do Supabase:

```bash
# Ensaio (executa e desfaz tudo no fim):
node scripts/apply-migration.mjs --file supabase/migrations/014_unimed_batches.sql
# Aplicação real:
node scripts/apply-migration.mjs --file supabase/migrations/014_unimed_batches.sql --apply
```

**Banco novo:** crie um projeto no Supabase e aplique de `001` a `014`, nessa ordem. O resultado reproduz a estrutura da produção (conferido objeto a objeto em 02/12/2026). Cada migration nova deve ser somente de acréscimos, passar pelo ensaio antes e ser registrada no `CONTEXTO_PROJETO.md` (seção 6).

Administradores do painel: `node scripts/grant-platform-admin.mjs --email <e-mail> --label "<nome>"` (ensaio por padrão; `--apply` para gravar).

---

## 6. Documentação

| Documento | Conteúdo |
| :--- | :--- |
| [CONTEXTO_PROJETO.md](./CONTEXTO_PROJETO.md) | Fonte da verdade: arquitetura, decisões, banco, billing, armadilhas e próximos passos |
| [CHANGELOG.md](./CHANGELOG.md) | Registro das mudanças por data e commit |
| [ROADMAP.md](./ROADMAP.md) | Planejamento por sprints e backlog |
| [AGENTS.md](./AGENTS.md) | Regras para agentes de IA (versão do Next.js) |
