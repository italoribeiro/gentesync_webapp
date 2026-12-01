-- =========================================================================================
-- ARQUIVO: supabase/migrations/011_plan_changes.sql
-- CAMADA:  Database / Billing (Troca de Plano e Cancelamento)
-- PRODUTO: GenteSync Enterprise SaaS
-- AUTOR:   GenteSync Engineering
-- DATA:    01/12/2026
-- VERSÃO:  1.0.0
-- =========================================================================================
-- REGRA DE NEGÓCIO (decisões do usuário, 01/12/2026):
-- - UPGRADE vale na hora, com uma cobrança AVULSA da diferença proporcional (vencimento em
--   `first_due_days`). Ela fica no razão com `charge_kind = 'proration'`: não estende o período
--   pago e não conta no "uma cobrança por competência" (índice único só para `subscription`).
--   Vencida e não paga, bloqueia como qualquer cobrança vencida (após a carência).
-- - DOWNGRADE fica agendado para o fim do período pago (`pending_plan_id`,
--   `pending_plan_effective_on`); o cliente pode desistir até lá.
-- - CANCELAMENTO pelo cliente: vale no fim do período pago; o motivo fica registrado
--   (`cancel_requested_at`, `cancel_reason`) para um futuro fluxo de retenção.
-- - `plan_changes`: histórico de trocas (cliente ou painel), com a cobrança da diferença e os
--   descontos de preço promocional encerrados pela troca (para desfazer se o agendamento for
--   cancelado).
--
-- Somente acréscimos (o índice único de competência é recriado com o filtro do tipo).
--
-- CHANGELOG:
-- - [01/12/2026] v1.0.0: Criação.
-- =========================================================================================

begin;

alter table public.billing_expected_charges
  add column if not exists charge_kind text not null default 'subscription';

alter table public.billing_expected_charges drop constraint if exists ck_expected_charge_kind;
alter table public.billing_expected_charges
  add constraint ck_expected_charge_kind check (charge_kind in ('subscription', 'proration'));

drop index if exists public.uq_expected_charges_period;
create unique index uq_expected_charges_period
  on public.billing_expected_charges (organization_id, module_slug, reference_period)
  where status <> 'canceled' and charge_kind = 'subscription';

alter table public.module_subscriptions
  add column if not exists pending_plan_id          uuid references public.plans(id),
  add column if not exists pending_plan_effective_on date,
  add column if not exists cancel_requested_at      timestamptz,
  add column if not exists cancel_reason            text;

create table if not exists public.plan_changes (
  id                 uuid primary key default gen_random_uuid(),
  organization_id    uuid not null references public.organizations(id) on delete cascade,
  module_slug        text not null,
  from_plan_id       uuid references public.plans(id),
  to_plan_id         uuid not null references public.plans(id),
  kind               text not null check (kind in ('upgrade', 'downgrade', 'lateral')),
  origin             text not null check (origin in ('customer', 'admin')),
  mode               text not null check (mode in ('immediate_prorated', 'immediate_free', 'next_cycle')),
  effective_on       date not null,
  proration_cents    integer not null default 0 check (proration_cents >= 0),
  external_charge_id text,
  ended_discounts    jsonb not null default '[]',
  status             text not null default 'scheduled' check (status in ('scheduled', 'applied', 'canceled')),
  requested_by       uuid,
  reason             text,
  created_at         timestamptz not null default now(),
  applied_at         timestamptz,
  canceled_at        timestamptz
);

create index if not exists idx_plan_changes_org on public.plan_changes (organization_id, module_slug, created_at desc);

alter table public.plan_changes enable row level security;
revoke all on public.plan_changes from anon, authenticated;

commit;
