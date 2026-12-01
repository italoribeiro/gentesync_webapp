-- =========================================================================================
-- ARQUIVO: supabase/migrations/009_commercial_actions.sql
-- CAMADA:  Database / Billing (Ações Comerciais do Painel: Desconto, Cortesia, Carga Grátis Extra)
-- PRODUTO: GenteSync Enterprise SaaS
-- AUTOR:   GenteSync Engineering
-- DATA:    30/11/2026
-- VERSÃO:  1.0.0
-- =========================================================================================
-- REGRA DE NEGÓCIO:
-- - `subscription_discounts`: desconto por empresa e módulo, em % (acompanha o preço do plano) ou
--   em R$ (valor fixo), válido para as cobranças com vencimento em [starts_on, ends_on)
--   (`ends_on` nulo = sem prazo). Encerrar um desconto = antecipar `ends_on` (o histórico fica).
-- - `module_subscriptions.courtesy_until`: cortesia (acesso sem cobrança) até este instante
--   (exclusivo), com o limite de vidas do plano `courtesy_plan_id`. Renovável. Durante a cortesia
--   a cobrança no Asaas fica suspensa (próximo vencimento adiado para o fim da cortesia).
-- - `module_subscriptions.free_load_round` e `free_load_max_lives`: carga grátis extra concedida
--   pelo painel (nova rodada de contagem de vidas e limite escolhido pelo administrador; nulo =
--   parâmetro geral `free_load_max_lives`).
--
-- Somente acréscimos. A tabela nova é acessada apenas pelo servidor (`service_role`).
--
-- CHANGELOG:
-- - [30/11/2026] v1.0.0: Criação.
-- =========================================================================================

begin;

create table if not exists public.subscription_discounts (
  id                     uuid primary key default gen_random_uuid(),
  organization_id        uuid not null references public.organizations(id) on delete cascade,
  module_slug            text not null,
  kind                   text not null check (kind in ('percent', 'fixed')),
  percent_off            numeric(5,2) check (percent_off is null or (percent_off > 0 and percent_off <= 100)),
  amount_off_cents       integer check (amount_off_cents is null or amount_off_cents > 0),
  starts_on              date not null,
  ends_on                date,
  apply_to_open_invoice  boolean not null default false,
  reason                 text,
  created_by             uuid,
  created_at             timestamptz not null default now(),
  canceled_at            timestamptz,
  canceled_by            uuid,
  constraint ck_discount_value check (
    (kind = 'percent' and percent_off is not null and amount_off_cents is null) or
    (kind = 'fixed' and amount_off_cents is not null and percent_off is null)
  ),
  constraint ck_discount_window check (ends_on is null or ends_on >= starts_on)
);

create index if not exists idx_subscription_discounts_org
  on public.subscription_discounts (organization_id, module_slug, starts_on);

alter table public.subscription_discounts enable row level security;
revoke all on public.subscription_discounts from anon, authenticated;

alter table public.module_subscriptions
  add column if not exists courtesy_until timestamptz,
  add column if not exists courtesy_plan_id uuid references public.plans(id),
  add column if not exists free_load_round integer not null default 0,
  add column if not exists free_load_max_lives integer
    check (free_load_max_lives is null or free_load_max_lives > 0);

commit;
