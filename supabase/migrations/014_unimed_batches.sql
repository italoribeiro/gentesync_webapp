-- =========================================================================================
-- ARQUIVO: supabase/migrations/014_unimed_batches.sql
-- CAMADA:  Database / Agente Unimed (Lotes de importação)
-- PRODUTO: GenteSync Enterprise SaaS
-- AUTOR:   GenteSync Engineering
-- DATA:    03/12/2026
-- VERSÃO:  1.0.0
-- =========================================================================================
-- REGRA DE NEGÓCIO (decisões do usuário e do Italo, 03/12/2026):
-- O número do contrato da Unimed se repete todo mês, então não identifica uma importação. Cada
-- importação passa a ser um LOTE:
-- - `agent_runs` = o lote. `reference_key` passa a ser o id do próprio lote (texto do `id`), e
--   ganha `batch_number` (Lote 1, 2, 3... sequencial por empresa e agente), `contract_number` e
--   `competence` (mês da fatura, 1º dia do mês). Rótulo: "Contrato 9999999 · Lote 1 · Novembro/26".
-- - `unimed_staging.batch_id` (coluna da 002, sem uso até aqui) = id do lote.
-- - `plan_usage_lives.reference_key` = id do lote (o estorno libera as vidas do lote).
-- - Mesmo contrato + mesma competência: o app bloqueia, salvo confirmação de planilha complementar.
-- Lotes antigos: numerados pela data de criação, com competência nula ("não informada").
-- Numeração: `agent_batch_counters` + `next_batch_number()` (atômico; um número nunca se repete,
-- nem depois de excluir o lote).
-- Somente acréscimos e preenchimento das colunas novas; nenhuma linha é apagada.
--
-- CHANGELOG:
-- - [03/12/2026] v1.0.0: Criação.
-- =========================================================================================

begin;

alter table public.agent_runs
  add column if not exists batch_number integer,
  add column if not exists contract_number text,
  add column if not exists competence date;

-- Numeração dos lotes existentes (ordem de criação) e contrato = chave antiga.
with numbered as (
  select id,
         reference_key,
         row_number() over (partition by organization_id, agent_slug order by created_at, id) as n
  from public.agent_runs
  where batch_number is null
)
update public.agent_runs r
set batch_number = numbered.n,
    contract_number = coalesce(r.contract_number, numbered.reference_key)
from numbered
where r.id = numbered.id;

-- Linhas do staging passam a apontar para o lote (antes ligadas pelo número do contrato).
update public.unimed_staging s
set batch_id = r.id::text
from public.agent_runs r
where s.batch_id is null
  and r.organization_id = s.organization_id
  and r.agent_slug = 'unimed-copart'
  and r.reference_key = s.num_contrato;

-- Vidas contadas passam a apontar para o lote.
update public.plan_usage_lives l
set reference_key = r.id::text
from public.agent_runs r
where r.organization_id = l.organization_id
  and r.agent_slug = 'unimed-copart'
  and r.reference_key = l.reference_key
  and r.reference_key = r.contract_number;

-- Por último, a chave do lote vira o próprio id.
update public.agent_runs
set reference_key = id::text
where reference_key = contract_number;

-- Contador de lotes por empresa e agente (um número nunca é reaproveitado).
create table if not exists public.agent_batch_counters (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  agent_slug text not null,
  last_number integer not null default 0 check (last_number >= 0),
  primary key (organization_id, agent_slug)
);

alter table public.agent_batch_counters enable row level security;
revoke all on public.agent_batch_counters from anon, authenticated;

insert into public.agent_batch_counters (organization_id, agent_slug, last_number)
select organization_id, agent_slug, max(batch_number)
from public.agent_runs
where batch_number is not null
group by organization_id, agent_slug
on conflict (organization_id, agent_slug)
  do update set last_number = greatest(agent_batch_counters.last_number, excluded.last_number);

-- Próximo número de lote (atômico: dois uploads simultâneos recebem números diferentes).
create or replace function public.next_batch_number(p_org_id uuid, p_agent_slug text)
returns integer
language sql
volatile
security definer
set search_path = public
as $$
  insert into public.agent_batch_counters (organization_id, agent_slug, last_number)
  values (p_org_id, p_agent_slug, 1)
  on conflict (organization_id, agent_slug)
    do update set last_number = agent_batch_counters.last_number + 1
  returning last_number;
$$;

revoke all on function public.next_batch_number(uuid, text) from public, anon, authenticated;
grant execute on function public.next_batch_number(uuid, text) to service_role;

create unique index if not exists uq_agent_runs_batch_number
  on public.agent_runs (organization_id, agent_slug, batch_number)
  where batch_number is not null;

create index if not exists idx_agent_runs_contract_competence
  on public.agent_runs (organization_id, agent_slug, contract_number, competence);

create index if not exists idx_unimed_staging_org_batch_status
  on public.unimed_staging (organization_id, batch_id, status_integracao);

commit;
