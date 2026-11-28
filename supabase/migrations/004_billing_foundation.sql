-- =========================================================================================
-- ARQUIVO: supabase/migrations/004_billing_foundation.sql
-- CAMADA:  Database / Billing, Assinaturas por Módulo e Auditoria do Provedor
-- PRODUTO: GenteSync Enterprise SaaS
-- AUTOR:   GenteSync Engineering
-- DATA:    28/11/2026
-- VERSÃO:  1.0.0
-- =========================================================================================
-- REGRA DE NEGÓCIO:
-- Cria a fundação de cobrança do GenteSync (somente acréscimos; nada existente é alterado):
--  - employee_ranges:           faixas de funcionários com código estável (chave de preço).
--  - plans:                     planos por módulo e faixa de funcionários (preços FICTÍCIOS).
--  - module_subscriptions:      assinatura por organização e por módulo, com a reserva da
--                               carga grátis (free_run_id).
--  - billing_settings:          parâmetros editáveis (ex.: dias de carência).
--  - billing_events:            webhooks RECEBIDOS do provedor (idempotência por event id).
--  - billing_provider_requests: auditoria de TUDO que ENVIAMOS ao provedor (imutável).
--  - billing_expected_charges:  razão do que ESPERAMOS receber, para batimento de contas.
--  - claim_free_load():         reserva atômica da carga grátis (somente service_role).
--
-- PRINCÍPIOS:
--  - Escrita sempre pelo servidor (service_role). Membros apenas leem o que lhes cabe.
--  - Colunas neutras de provedor (provider, external_*), hoje 'asaas' (ou 'manual').
--  - Tabelas financeiras e de auditoria não aceitam DELETE; auditoria não aceita UPDATE do
--    que foi enviado (apenas o preenchimento único da resposta).
--
-- OBS.: o event trigger rls_auto_enable já liga o RLS em tabelas novas; ele é repetido aqui
--       de forma explícita para que a migration seja autossuficiente.
--
-- CHANGELOG:
-- - [28/11/2026] v1.0.0: Criação da fundação de billing.
-- =========================================================================================

begin;

-- -----------------------------------------------------------------------------------------
-- 0. Função utilitária de updated_at
-- -----------------------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Bloqueia DELETE em tabelas financeiras e de auditoria.
create or replace function public.billing_block_delete()
returns trigger
language plpgsql
as $$
begin
  raise exception 'Exclusão não permitida em %.% (registro financeiro/auditoria).',
    tg_table_schema, tg_table_name;
end;
$$;

-- -----------------------------------------------------------------------------------------
-- 1. Faixas de funcionários (texto do onboarding -> código estável)
-- -----------------------------------------------------------------------------------------
create table if not exists public.employee_ranges (
  code        text primary key,
  label       text not null unique,   -- texto exato gravado em organizations.faixa_funcionarios
  sort_order  int  not null
);

insert into public.employee_ranges (code, label, sort_order) values
  ('ate_50',      'Até 50 funcionários',          1),
  ('51_200',      '51 a 200 funcionários',        2),
  ('201_500',     '201 a 500 funcionários',       3),
  ('501_1500',    '501 a 1.500 funcionários',     4),
  ('acima_1500',  'Acima de 1.500 funcionários',  5)
on conflict (code) do nothing;

-- -----------------------------------------------------------------------------------------
-- 2. Planos por módulo e faixa (PREÇOS FICTÍCIOS PARA TESTE)
-- -----------------------------------------------------------------------------------------
create table if not exists public.plans (
  id                  uuid primary key default gen_random_uuid(),
  module_slug         text not null,
  code                text not null,
  name                text not null,
  employee_range_code text not null references public.employee_ranges(code),
  price_cents         integer not null check (price_cents >= 0),
  currency            text not null default 'BRL',
  billing_cycle       text not null default 'MONTHLY'
                      check (billing_cycle in ('MONTHLY', 'YEARLY')),
  checkout_enabled    boolean not null default true,  -- false = "sob consulta"
  is_active           boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (module_slug, code)
);

-- Apenas um plano ativo por módulo e faixa.
create unique index if not exists uq_plans_active_module_range
  on public.plans (module_slug, employee_range_code)
  where is_active;

drop trigger if exists trg_plans_updated_at on public.plans;
create trigger trg_plans_updated_at
  before update on public.plans
  for each row execute function public.set_updated_at();

insert into public.plans
  (module_slug, code, name, employee_range_code, price_cents, checkout_enabled)
values
  ('coparticipacao', 'copart_ate_50',     'Coparticipação · Até 50',        'ate_50',     9900,  true),
  ('coparticipacao', 'copart_51_200',     'Coparticipação · 51 a 200',      '51_200',     19900, true),
  ('coparticipacao', 'copart_201_500',    'Coparticipação · 201 a 500',     '201_500',    39900, true),
  ('coparticipacao', 'copart_501_1500',   'Coparticipação · 501 a 1.500',   '501_1500',   79900, true),
  ('coparticipacao', 'copart_acima_1500', 'Coparticipação · Acima de 1.500','acima_1500', 0,     false)
on conflict (module_slug, code) do nothing;

-- -----------------------------------------------------------------------------------------
-- 3. Assinatura por organização e por módulo
-- -----------------------------------------------------------------------------------------
create table if not exists public.module_subscriptions (
  id                       uuid primary key default gen_random_uuid(),
  organization_id          uuid not null references public.organizations(id) on delete cascade,
  module_slug              text not null,
  plan_id                  uuid references public.plans(id),
  status                   text not null default 'inactive'
                           check (status in ('inactive', 'pending', 'active', 'past_due', 'canceled')),
  provider                 text,                       -- 'asaas' | 'manual'
  external_customer_id     text,
  external_subscription_id text,
  current_period_end       timestamptz,
  past_due_since           timestamptz,
  canceled_at              timestamptz,

  -- Carga grátis: reservada para UMA execução; o marcador é permanente (sem FK de propósito,
  -- para que estornar/excluir a execução não devolva a carga grátis).
  free_run_id              uuid,
  free_load_claimed_at     timestamptz,
  free_load_completed_at   timestamptz,

  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now(),
  unique (organization_id, module_slug)
);

create unique index if not exists uq_module_subscriptions_external
  on public.module_subscriptions (provider, external_subscription_id)
  where external_subscription_id is not null;

drop trigger if exists trg_module_subscriptions_updated_at on public.module_subscriptions;
create trigger trg_module_subscriptions_updated_at
  before update on public.module_subscriptions
  for each row execute function public.set_updated_at();

-- Migra as organizações hoje ativas (ativadas manualmente) para não bloqueá-las.
insert into public.module_subscriptions (organization_id, module_slug, status, provider)
select o.id, 'coparticipacao', 'active', 'manual'
from public.organizations o
where o.subscription_status = 'active'
on conflict (organization_id, module_slug) do nothing;

-- -----------------------------------------------------------------------------------------
-- 4. Parâmetros editáveis
-- -----------------------------------------------------------------------------------------
create table if not exists public.billing_settings (
  key         text primary key,
  value       text not null,
  description text,
  updated_at  timestamptz not null default now()
);

drop trigger if exists trg_billing_settings_updated_at on public.billing_settings;
create trigger trg_billing_settings_updated_at
  before update on public.billing_settings
  for each row execute function public.set_updated_at();

insert into public.billing_settings (key, value, description) values
  ('grace_days_past_due', '5', 'Dias de carência após vencimento antes de bloquear (valor provisório).')
on conflict (key) do nothing;

-- -----------------------------------------------------------------------------------------
-- 5. Webhooks recebidos (idempotência)
-- -----------------------------------------------------------------------------------------
create table if not exists public.billing_events (
  id                uuid primary key default gen_random_uuid(),
  provider          text not null,
  external_event_id text not null,
  event_type        text not null,
  organization_id   uuid,                 -- sem FK: auditoria sobrevive à organização
  payload           jsonb not null,
  received_at       timestamptz not null default now(),
  processed_at      timestamptz,
  processing_error  text,
  unique (provider, external_event_id)
);

create index if not exists idx_billing_events_org
  on public.billing_events (organization_id, received_at desc);

-- -----------------------------------------------------------------------------------------
-- 6. Auditoria do que ENVIAMOS ao provedor (imutável)
-- -----------------------------------------------------------------------------------------
create table if not exists public.billing_provider_requests (
  id               uuid primary key default gen_random_uuid(),
  organization_id  uuid,                  -- sem FK: auditoria sobrevive à organização
  module_slug      text,
  provider         text not null,
  operation        text not null,         -- ex.: 'customer.create', 'subscription.create'
  http_method      text not null,
  endpoint         text not null,         -- caminho, sem credenciais
  idempotency_key  text,
  request_payload  jsonb,                 -- já sem segredos (a chave de API nunca é gravada)
  requested_by     uuid,
  requested_at     timestamptz not null default now(),

  -- Preenchidos uma única vez, quando o provedor responde.
  response_status  int,
  response_payload jsonb,
  responded_at     timestamptz,
  duration_ms      int,
  error_message    text,
  external_ref     text                   -- id devolvido pelo provedor (cus_..., sub_..., pay_...)
);

create unique index if not exists uq_provider_requests_idempotency
  on public.billing_provider_requests (provider, idempotency_key)
  where idempotency_key is not null;

create index if not exists idx_provider_requests_org
  on public.billing_provider_requests (organization_id, requested_at desc);

create index if not exists idx_provider_requests_external_ref
  on public.billing_provider_requests (provider, external_ref);

-- Permite apenas o preenchimento único da resposta; o que foi enviado nunca muda.
create or replace function public.billing_provider_requests_guard()
returns trigger
language plpgsql
as $$
begin
  if old.responded_at is not null then
    raise exception 'billing_provider_requests é imutável após a resposta (id=%).', old.id;
  end if;

  if new.id              is distinct from old.id
     or new.organization_id is distinct from old.organization_id
     or new.module_slug     is distinct from old.module_slug
     or new.provider        is distinct from old.provider
     or new.operation       is distinct from old.operation
     or new.http_method     is distinct from old.http_method
     or new.endpoint        is distinct from old.endpoint
     or new.idempotency_key is distinct from old.idempotency_key
     or new.request_payload is distinct from old.request_payload
     or new.requested_by    is distinct from old.requested_by
     or new.requested_at    is distinct from old.requested_at then
    raise exception 'Os dados enviados ao provedor não podem ser alterados (id=%).', old.id;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_provider_requests_guard on public.billing_provider_requests;
create trigger trg_provider_requests_guard
  before update on public.billing_provider_requests
  for each row execute function public.billing_provider_requests_guard();

drop trigger if exists trg_provider_requests_no_delete on public.billing_provider_requests;
create trigger trg_provider_requests_no_delete
  before delete on public.billing_provider_requests
  for each row execute function public.billing_block_delete();

-- -----------------------------------------------------------------------------------------
-- 7. Razão do que ESPERAMOS receber (batimento de contas)
-- -----------------------------------------------------------------------------------------
create table if not exists public.billing_expected_charges (
  id                       uuid primary key default gen_random_uuid(),
  organization_id          uuid not null,        -- sem FK: registro financeiro permanece
  module_slug              text not null,
  subscription_id          uuid references public.module_subscriptions(id) on delete restrict,
  plan_id                  uuid references public.plans(id),
  provider                 text not null,
  external_subscription_id text,
  external_charge_id       text,                 -- preenchido quando o provedor gera a cobrança
  reference_period         text not null,        -- competência, ex.: '2026-12'
  due_date                 date,
  expected_amount_cents    integer not null check (expected_amount_cents >= 0),
  currency                 text not null default 'BRL',
  status                   text not null default 'expected'
                           check (status in ('expected', 'confirmed', 'overdue',
                                             'divergent', 'canceled', 'refunded')),
  received_amount_cents    integer check (received_amount_cents >= 0),
  received_at              timestamptz,
  source_request_id        uuid references public.billing_provider_requests(id),
  reconciled_at            timestamptz,
  notes                    text,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create unique index if not exists uq_expected_charges_external
  on public.billing_expected_charges (provider, external_charge_id)
  where external_charge_id is not null;

create unique index if not exists uq_expected_charges_period
  on public.billing_expected_charges (organization_id, module_slug, reference_period)
  where status <> 'canceled';

create index if not exists idx_expected_charges_org_status
  on public.billing_expected_charges (organization_id, status, due_date);

drop trigger if exists trg_expected_charges_updated_at on public.billing_expected_charges;
create trigger trg_expected_charges_updated_at
  before update on public.billing_expected_charges
  for each row execute function public.set_updated_at();

drop trigger if exists trg_expected_charges_no_delete on public.billing_expected_charges;
create trigger trg_expected_charges_no_delete
  before delete on public.billing_expected_charges
  for each row execute function public.billing_block_delete();

-- -----------------------------------------------------------------------------------------
-- 8. RLS e privilégios (defesa em profundidade)
-- -----------------------------------------------------------------------------------------
alter table public.employee_ranges           enable row level security;
alter table public.plans                     enable row level security;
alter table public.module_subscriptions      enable row level security;
alter table public.billing_settings          enable row level security;
alter table public.billing_events            enable row level security;
alter table public.billing_provider_requests enable row level security;
alter table public.billing_expected_charges  enable row level security;

-- Tabelas internas: sem acesso para anon/authenticated (somente service_role).
revoke all on public.billing_settings          from anon, authenticated;
revoke all on public.billing_events            from anon, authenticated;
revoke all on public.billing_provider_requests from anon, authenticated;

-- Tabelas de leitura para o app: somente SELECT.
revoke all on public.employee_ranges          from anon, authenticated;
revoke all on public.plans                    from anon, authenticated;
revoke all on public.module_subscriptions     from anon, authenticated;
revoke all on public.billing_expected_charges from anon, authenticated;
grant select on public.employee_ranges, public.plans,
                public.module_subscriptions, public.billing_expected_charges
  to authenticated;

drop policy if exists "Autenticados leem faixas" on public.employee_ranges;
create policy "Autenticados leem faixas"
  on public.employee_ranges for select to authenticated
  using (true);

drop policy if exists "Autenticados leem planos ativos" on public.plans;
create policy "Autenticados leem planos ativos"
  on public.plans for select to authenticated
  using (is_active);

drop policy if exists "Membros leem assinaturas da organizacao" on public.module_subscriptions;
create policy "Membros leem assinaturas da organizacao"
  on public.module_subscriptions for select to authenticated
  using (organization_id in (select public.user_organization_ids()));

drop policy if exists "Owner e admin leem cobrancas da organizacao" on public.billing_expected_charges;
create policy "Owner e admin leem cobrancas da organizacao"
  on public.billing_expected_charges for select to authenticated
  using (
    exists (
      select 1 from public.organization_members om
      where om.organization_id = billing_expected_charges.organization_id
        and om.user_id = auth.uid()
        and om.role in ('owner', 'admin')
    )
  );

-- -----------------------------------------------------------------------------------------
-- 9. Reserva atômica da carga grátis (somente service_role)
-- -----------------------------------------------------------------------------------------
-- Retorna true se a execução p_run_id é (ou passou a ser) a dona da carga grátis do módulo.
-- Retorna false se outra execução já a reservou.
create or replace function public.claim_free_load(
  p_org_id      uuid,
  p_module_slug text,
  p_run_id      uuid
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_owner uuid;
begin
  insert into public.module_subscriptions (organization_id, module_slug)
  values (p_org_id, p_module_slug)
  on conflict (organization_id, module_slug) do nothing;

  update public.module_subscriptions
     set free_run_id = p_run_id,
         free_load_claimed_at = now()
   where organization_id = p_org_id
     and module_slug = p_module_slug
     and free_run_id is null;

  select free_run_id into v_owner
  from public.module_subscriptions
  where organization_id = p_org_id and module_slug = p_module_slug;

  return v_owner = p_run_id;
end;
$$;

revoke all on function public.claim_free_load(uuid, text, uuid) from public, anon, authenticated;
grant execute on function public.claim_free_load(uuid, text, uuid) to service_role;

commit;
