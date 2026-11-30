-- =========================================================================================
-- ARQUIVO: supabase/migrations/007_platform_admin.sql
-- CAMADA:  Database / Administração da Plataforma
-- PRODUTO: GenteSync Enterprise SaaS
-- AUTOR:   GenteSync Engineering
-- DATA:    29/11/2026
-- VERSÃO:  1.0.0
-- =========================================================================================
-- REGRA DE NEGÓCIO:
-- Base do painel de administração da plataforma (`/admin`), usado pela equipe GenteSync:
-- - `platform_admins`: usuários com acesso ao painel. O acesso também exige MFA (app
--   autenticador, nível `aal2`), conferido no servidor.
-- - `platform_audit_logs`: registro IMUTÁVEL de toda ação feita no painel (quem, o quê, em qual
--   cliente, antes e depois, motivo). UPDATE e DELETE bloqueados por trigger.
-- - `module_subscriptions.contracted_price_cents`: valor contratado da assinatura. Passa a ser o
--   valor esperado das cobranças (antes: sempre o preço atual do plano). Permite mudar o preço
--   de um plano só a partir do próximo ciclo e, no futuro, descontos por cliente. Preenchido
--   com o preço atual do plano nas assinaturas existentes que têm plano.
-- - `billing_settings.first_due_days`: dias até o 1º vencimento (antes fixo no código, 3).
--
-- Somente acréscimos. As tabelas novas são acessadas apenas pelo servidor (`service_role`).
--
-- CHANGELOG:
-- - [29/11/2026] v1.0.0: Criação.
-- =========================================================================================

begin;

create table if not exists public.platform_admins (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  label      text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.platform_audit_logs (
  id              uuid primary key default gen_random_uuid(),
  admin_user_id   uuid not null,
  action          text not null,
  target_type     text not null,
  target_id       text,
  organization_id uuid,
  before_data     jsonb,
  after_data      jsonb,
  reason          text,
  created_at      timestamptz not null default now()
);

create index if not exists idx_platform_audit_logs_created
  on public.platform_audit_logs (created_at desc);

create index if not exists idx_platform_audit_logs_org
  on public.platform_audit_logs (organization_id, created_at desc);

create or replace function public.platform_audit_logs_immutable()
returns trigger
language plpgsql
as $$
begin
  raise exception 'platform_audit_logs é imutável (% não permitido).', tg_op;
end;
$$;

drop trigger if exists trg_platform_audit_logs_immutable on public.platform_audit_logs;
create trigger trg_platform_audit_logs_immutable
  before update or delete on public.platform_audit_logs
  for each row execute function public.platform_audit_logs_immutable();

alter table public.platform_admins     enable row level security;
alter table public.platform_audit_logs enable row level security;
revoke all on public.platform_admins     from anon, authenticated;
revoke all on public.platform_audit_logs from anon, authenticated;

alter table public.module_subscriptions
  add column if not exists contracted_price_cents integer
    check (contracted_price_cents is null or contracted_price_cents >= 0);

update public.module_subscriptions ms
   set contracted_price_cents = p.price_cents
  from public.plans p
 where ms.plan_id = p.id
   and ms.contracted_price_cents is null;

insert into public.billing_settings (key, value, description) values
  ('first_due_days', '3', 'Dias entre a assinatura e o 1º vencimento (dá tempo de pagar boleto).')
on conflict (key) do nothing;

commit;
