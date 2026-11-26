# GenteSync Enterprise SaaS
> 📋 **Acompanhamento detalhado de Sprints:** consulte o arquivo [ROADMAP.md](./ROADMAP.md) ou a aba **Projects** deste repositório.

> **Plataforma modular de agentes inteligentes para automação de rotinas de RH e Departamento Pessoal integradas ao TOTVS RM (RM Labore).**

![Next.js](https://img.shields.io/badge/Next.js-16_App_Router-000000?style=flat-square&logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss)
![Supabase](https://img.shields.io/badge/Supabase-Postgres_%2B_RLS-3ECF8E?style=flat-square&logo=supabase)
![Vercel](https://img.shields.io/badge/Deploy-Vercel-000000?style=flat-square&logo=vercel)

---

## 1. Visão Geral

O **GenteSync** é um SaaS B2B multi-tenant projetado para eliminar retrabalho manual no Departamento Pessoal de empresas que operam o **TOTVS RM / RM Labore**. A plataforma opera 100% em nuvem (sem instaladores locais) e foi arquitetada como um **ecossistema modular**: uma única conexão segura com o ERP e uma única camada de governança (RBAC + Entitlements) sustentam múltiplos agentes de RH.

O primeiro módulo operacional em produção é a **Coparticipação Unimed** (saneamento de faturas Excel, auditoria no RM, Histórico de Assistência à Saúde e Envelope de Pagamento / `PFMOVTEMP`), preparando a fundação para novos módulos (Hapvida, Bradesco Saúde, Férias, Admissão, etc.).

---

## 2. Arquitetura & Stack Tecnológica

| Camada | Tecnologia | Responsabilidade |
| :--- | :--- | :--- |
| **Framework & SSR** | Next.js 16 (App Router) | Server Components, Route Guards, API Routes e SEO técnico |
| **Linguagem** | TypeScript (Strict) | Tipagem forte e contratos explícitos entre domínio e UI |
| **Estilização** | Tailwind CSS v4 | Design system responsivo com sintaxe canônica v4 |
| **Banco & Auth** | Supabase (PostgreSQL + Auth) | Multi-tenancy com Row Level Security (RLS), RPCs e Auth |
| **Integrações Externas** | BrasilAPI & TOTVS RM REST | Consulta pública de CNPJ/CEP e integração nativa com o ERP |
| **Infraestrutura** | Vercel | Deploy contínuo (CI/CD via GitHub) e Serverless Functions |

### Princípios de Engenharia (Padrão do Repositório)
1. **Separação Estrita de Camadas:** Toda regra de negócio, validação matemática, parser e agregação reside exclusivamente em arquivos `.ts` dentro de `src/modules/` ou `src/lib/`. Arquivos `.tsx` atuam apenas como camada de apresentação e orquestração de UI.
2. **Governança Documental (JSDoc Obrigatório):** Todos os scripts do projeto devem conter cabeçalho JSDoc completo com `ARQUIVO`, `CAMADA`, `PRODUTO`, `AUTOR`, `DATA`, `VERSÃO`, `REGRA DE NEGÓCIO`, `CORRELAÇÕES ARQUITETURAIS` e `CHANGELOG`.
3. **Nomenclatura Portável:** Todos os arquivos e diretórios seguem estritamente `kebab-case` para compatibilidade entre Windows (dev) e Linux (Vercel).
4. **Defesa em Profundidade (Server-First Security):** Nenhuma restrição de acesso depende apenas de ocultar botões na UI. Rotas protegidas validam sessão, organização, assinatura (`subscription_status`) e papel (`role`) diretamente no servidor antes da renderização.

---

## 3. Estrutura de Diretórios

```text
src/
├── app/
│   ├── (auth)/
│   │   └── login/                  # Login e criação de conta enxuta (E-mail + Senha)
│   ├── (dashboard)/
│   │   ├── layout.tsx              # Shell autenticado + redirect automático para /onboarding
│   │   ├── dashboard/              # Visão geral, KPIs financeiros e CTAs condicionados
│   │   ├── billing/                # Tela visual de assinatura e ativação de plano
│   │   ├── agents/
│   │   │   ├── layout.tsx          # Subscription Guard server-side (/agents/*)
│   │   │   └── unimed-copart/      # Módulo Coparticipação Unimed
│   │   ├── history/
│   │   │   ├── layout.tsx          # Subscription Guard server-side (/history)
│   │   │   └── page.tsx            # Histórico de cargas agrupado por contrato
│   │   └── settings/
│   │       ├── layout.tsx          # Subscription Guard + RBAC Admin Guard (/settings/*)
│   │       ├── rm/                 # Configuração e credenciais do TOTVS RM
│   │       └── team/               # Gestão de equipe e cadastro direto RBAC
│   ├── onboarding/                 # Cadastro empresarial completo (CNPJ/CEP + Lead B2B)
│   ├── api/
│   │   ├── agents/unimed/upload/   # Ingestão de planilhas Excel em lote
│   │   ├── auth/permissions/       # Consulta de permissões efetivas da sessão
│   │   ├── dashboard/summary/      # Resumo consolidado de KPIs + Entitlements
│   │   ├── onboarding/register/    # Persistência segura da organização via Admin Client
│   │   └── settings/team/          # CRUD de equipe + criação direta via Auth Admin
│   ├── layout.tsx                  # Root Layout (pt-BR, Inter, Global SEO Metadata)
│   ├── page.tsx                    # Landing Page B2B + JSON-LD multi-schema
│   ├── robots.ts                   # Diretivas dinâmicas de rastreamento (/robots.txt)
│   ├── sitemap.ts                  # Mapa XML de rotas públicas (/sitemap.xml)
│   └── manifest.ts                 # Identidade Web App (/manifest.webmanifest)
├── components/
│   └── dashboard-sidebar.tsx       # Menu lateral retrátil com RBAC e cadeados de plano
├── lib/
│   ├── supabase/
│   │   ├── client.ts               # Cliente browser
│   │   ├── server.ts               # Cliente SSR com cookies
│   │   └── admin.ts                # Cliente Service Role (Server-Only)
│   ├── rbac.ts                     # Matriz de papéis e permissões
│   ├── rbac-guard.ts               # Guarda server-side de permissões administrativas
│   ├── subscription-guard.ts       # Guarda server-side de assinatura ativa
│   └── audit-log.ts                # Serviço append-only de trilha de auditoria
├── modules/
│   ├── auth/account.service.ts     # Regras de login e criação de conta inicial
│   ├── billing/entitlements.ts     # Motor central de Entitlements (Plano + RBAC)
│   ├── dashboard/summary.service.ts# Agregação financeira em centavos e lotes por contrato
│   ├── onboarding/
│   │   ├── validators.ts           # Módulo 11 (CPF/CNPJ), máscaras e validadores de tipo
│   │   └── lookup.service.ts       # Integração BrasilAPI (CNPJ e CEP)
│   ├── team/team.domain.ts         # Validação de cadastro direto de colaboradores
│   └── unimed/parser.ts            # Motor de Data Quality e leitura Excel Unimed
└── services/                       # Clientes HTTP tipados consumidos pela UI