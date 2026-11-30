-- =========================================================================================
-- ARQUIVO: supabase/migrations/006_plan_usage_lives.sql
-- CAMADA:  Database / Billing (Uso de Vidas por Ciclo)
-- PRODUTO: GenteSync Enterprise SaaS
-- AUTOR:   GenteSync Engineering
-- DATA:    29/11/2026
-- VERSÃO:  1.0.0
-- =========================================================================================
-- REGRA DE NEGÓCIO:
-- Registra as VIDAS admitidas no plano em cada ciclo de cobrança, para aplicar o limite
-- `plans.max_lives` no agente Unimed. Vida = pessoa (titular ou dependente) com coparticipação
-- nas faturas do ciclo; contada uma vez por ciclo, somando todas as faturas.
--
-- - `plan_usage_lives`: uma linha por (ciclo, vida, fatura). Vidas usadas no ciclo =
--   `count(distinct life_key)`. Guardar a fatura (`reference_key` = num_contrato) permite liberar
--   as vidas quando a fatura é estornada (se a vida não aparece em outra fatura do ciclo).
--   `cycle_key`: `P:<fim do período pago>`, `M:<aaaa-mm>` (sem assinatura) ou `FREE` (carga grátis).
--   `life_key`: dígitos do CPF do titular + '|' + nome normalizado de quem usou.
-- - `billing_settings.free_load_max_lives`: limite de vidas da carga gratuita (padrão 50 = menor
--   plano). Parâmetro editável (futuro painel de administração).
-- - Linhas acima do limite ficam com `unimed_staging.status_integracao = 9` ("Fora do plano");
--   a coluna já é numérica, sem DDL.
--
-- Somente acréscimos. Acesso apenas pelo servidor (`service_role`), como as demais tabelas de billing.
--
-- CHANGELOG:
-- - [29/11/2026] v1.0.0: Criação.
-- =========================================================================================

begin;

create table if not exists public.plan_usage_lives (
  id              uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  module_slug     text not null,
  cycle_key       text not null,
  life_key        text not null,
  reference_key   text not null,
  created_at      timestamptz not null default now(),
  constraint uq_plan_usage_lives unique (organization_id, module_slug, cycle_key, life_key, reference_key)
);

create index if not exists idx_plan_usage_lives_cycle
  on public.plan_usage_lives (organization_id, module_slug, cycle_key);

create index if not exists idx_plan_usage_lives_reference
  on public.plan_usage_lives (organization_id, module_slug, reference_key);

alter table public.plan_usage_lives enable row level security;
revoke all on public.plan_usage_lives from anon, authenticated;

insert into public.billing_settings (key, value, description) values
  ('free_load_max_lives', '50', 'Limite de vidas da carga gratuita (padrão: o menor plano).')
on conflict (key) do nothing;

commit;
