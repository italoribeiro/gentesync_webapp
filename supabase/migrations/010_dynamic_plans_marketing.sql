-- =========================================================================================
-- ARQUIVO: supabase/migrations/010_dynamic_plans_marketing.sql
-- CAMADA:  Database / Billing (Planos Dinâmicos, Campanhas e Cupons)
-- PRODUTO: GenteSync Enterprise SaaS
-- AUTOR:   GenteSync Engineering
-- DATA:    01/12/2026
-- VERSÃO:  1.0.0
-- =========================================================================================
-- REGRA DE NEGÓCIO:
-- 1. PLANOS DINÂMICOS (criados pelo painel): a faixa de funcionários vira opcional (só sugestão) e
--    deixa de haver "um plano ativo por faixa". Novos campos: descrição e benefícios (marketing),
--    público/privado (privado só aparece para empresas liberadas em `plan_assignments`), selo de
--    destaque, arquivado (sai da lista do painel; nunca apagar plano com histórico) e autor.
-- 2. CAMPANHAS (`marketing_campaigns`): "do dia X ao dia Y" um preço promocional, % ou R$ de
--    desconto, para um ou vários planos (`plan_ids` nulo = todos). Público: só novas assinaturas
--    ou novas e atuais. Quem entra na campanha mantém o preço por `duration_months` meses.
-- 3. CUPONS (`coupons`, `coupon_redemptions`): código digitado na PRIMEIRA assinatura; % ou R$;
--    validade, limite de usos, planos e duração. Um uso por empresa.
-- 4. Campanha e cupom viram um desconto da empresa (`subscription_discounts`, `source`), aplicado
--    pela regra de preço já existente; vale SÓ O MAIOR desconto em cada vencimento. Novo tipo de
--    desconto `price` (preço promocional fixo).
-- Política de leitura de `plans` para autenticados passa a expor só planos ativos, públicos e não
-- arquivados (o app lê planos pelo servidor).
--
-- CHANGELOG:
-- - [01/12/2026] v1.0.0: Criação.
-- =========================================================================================

begin;

-- 1. Planos dinâmicos --------------------------------------------------------------------
alter table public.plans alter column employee_range_code drop not null;
drop index if exists public.uq_plans_active_module_range;

alter table public.plans
  add column if not exists description     text,
  add column if not exists features        text[] not null default '{}',
  add column if not exists is_public       boolean not null default true,
  add column if not exists highlight_label text,
  add column if not exists archived_at     timestamptz,
  add column if not exists created_by      uuid;

drop policy if exists "Autenticados leem planos ativos" on public.plans;
create policy "Autenticados leem planos ativos" on public.plans
  for select to authenticated
  using (is_active and is_public and archived_at is null);

create table if not exists public.plan_assignments (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  plan_id         uuid not null references public.plans(id) on delete cascade,
  created_by      uuid,
  created_at      timestamptz not null default now(),
  primary key (organization_id, plan_id)
);

-- 2. Campanhas ----------------------------------------------------------------------------
create table if not exists public.marketing_campaigns (
  id               uuid primary key default gen_random_uuid(),
  module_slug      text not null,
  name             text not null,
  description      text,
  kind             text not null check (kind in ('percent', 'fixed', 'price')),
  percent_off      numeric(5,2) check (percent_off is null or (percent_off > 0 and percent_off <= 100)),
  amount_off_cents integer check (amount_off_cents is null or amount_off_cents > 0),
  price_cents      integer check (price_cents is null or price_cents > 0),
  plan_ids         uuid[],
  starts_on        date not null,
  ends_on          date not null,
  audience         text not null default 'new' check (audience in ('new', 'new_and_existing')),
  duration_months  integer not null check (duration_months between 1 and 120),
  is_active        boolean not null default true,
  ended_at         timestamptz,
  created_by       uuid,
  created_at       timestamptz not null default now(),
  constraint ck_campaign_window check (ends_on >= starts_on),
  constraint ck_campaign_value check (
    (kind = 'percent' and percent_off is not null) or
    (kind = 'fixed' and amount_off_cents is not null) or
    (kind = 'price' and price_cents is not null)
  )
);

-- 3. Cupons -------------------------------------------------------------------------------
create table if not exists public.coupons (
  id               uuid primary key default gen_random_uuid(),
  module_slug      text not null,
  code             text not null,
  description      text,
  kind             text not null check (kind in ('percent', 'fixed')),
  percent_off      numeric(5,2) check (percent_off is null or (percent_off > 0 and percent_off <= 100)),
  amount_off_cents integer check (amount_off_cents is null or amount_off_cents > 0),
  plan_ids         uuid[],
  valid_from       date not null,
  valid_until      date,
  max_redemptions  integer check (max_redemptions is null or max_redemptions > 0),
  duration_months  integer check (duration_months is null or duration_months between 1 and 120),
  is_active        boolean not null default true,
  created_by       uuid,
  created_at       timestamptz not null default now(),
  constraint ck_coupon_code check (code = upper(code) and code ~ '^[A-Z0-9_-]{3,40}$'),
  constraint ck_coupon_window check (valid_until is null or valid_until >= valid_from),
  constraint ck_coupon_value check (
    (kind = 'percent' and percent_off is not null) or
    (kind = 'fixed' and amount_off_cents is not null)
  )
);

create unique index if not exists uq_coupons_module_code on public.coupons (module_slug, code);

create table if not exists public.coupon_redemptions (
  id              uuid primary key default gen_random_uuid(),
  coupon_id       uuid not null references public.coupons(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  discount_id     uuid,
  redeemed_at     timestamptz not null default now(),
  constraint uq_coupon_redemption unique (coupon_id, organization_id)
);

-- 4. Descontos de campanha/cupom e preço promocional --------------------------------------
alter table public.subscription_discounts
  add column if not exists price_cents integer check (price_cents is null or price_cents > 0),
  add column if not exists source      text not null default 'admin',
  add column if not exists campaign_id uuid references public.marketing_campaigns(id) on delete set null,
  add column if not exists coupon_id   uuid references public.coupons(id) on delete set null;

alter table public.subscription_discounts drop constraint if exists subscription_discounts_kind_check;
alter table public.subscription_discounts drop constraint if exists ck_discount_value;
alter table public.subscription_discounts
  add constraint subscription_discounts_kind_check check (kind in ('percent', 'fixed', 'price')),
  add constraint ck_discount_value check (
    (kind = 'percent' and percent_off is not null and amount_off_cents is null and price_cents is null) or
    (kind = 'fixed' and amount_off_cents is not null and percent_off is null and price_cents is null) or
    (kind = 'price' and price_cents is not null and percent_off is null and amount_off_cents is null)
  ),
  add constraint ck_discount_source check (source in ('admin', 'campaign', 'coupon'));

-- Acesso somente pelo servidor --------------------------------------------------------------
alter table public.plan_assignments    enable row level security;
alter table public.marketing_campaigns enable row level security;
alter table public.coupons             enable row level security;
alter table public.coupon_redemptions  enable row level security;
revoke all on public.plan_assignments    from anon, authenticated;
revoke all on public.marketing_campaigns from anon, authenticated;
revoke all on public.coupons             from anon, authenticated;
revoke all on public.coupon_redemptions  from anon, authenticated;

commit;
