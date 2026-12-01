-- =========================================================================================
-- ARQUIVO: supabase/migrations/002_saas_onboarding_runs.sql
-- CAMADA:  Database / Onboarding SaaS, Execuções de Agentes e Ajustes do Banco Real
-- PRODUTO: GenteSync Enterprise SaaS
-- AUTOR:   GenteSync Engineering
-- DATA:    24/11/2026
-- VERSÃO:  2.0.0
-- =========================================================================================
-- REGRA DE NEGÓCIO:
-- 1. `organizations`: colunas de assinatura legadas (`subscription_status`, `trial_ends_at`) e os
--    dados do cadastro da empresa (endereço, contatos, administrador, faixa de funcionários).
-- 2. `agent_runs`: histórico de execuções/lotes por agente. Acesso só pelo servidor
--    (`service_role`): o app não lê nem grava com a sessão do usuário.
-- 3. `create_tenant_for_user` (SECURITY DEFINER): cria a organização e vincula o usuário como owner.
-- 4. `unimed_staging`: colunas de lote, competência, valor em centavos e controle de sincronização.
-- 5. `audit_logs`: trilha de ações do cliente (leitura para owner/admin; cada um grava o próprio).
-- 6. Políticas de leitura de `organizations` e `organization_members` (versões do banco real) e
--    permissões das tabelas base: `anon` sem acesso; `authenticated` só o necessário.
-- 7. RLS automática em toda tabela nova do schema `public` (`rls_auto_enable` + gatilho
--    `ensure_rls`, mesma função que o Supabase cria com a opção "Enable automatic RLS").
--
-- HISTÓRICO: este arquivo ficou vazio por engano (o conteúdo original estava colado no fim da 001)
-- e os itens 1 (cadastro), 4, 5, 6 e 7 foram criados direto no banco de produção, sem migration.
-- Em 02/12/2026 tudo foi reunido aqui, conferido contra a produção. Em um banco NOVO, aplicar
-- 001..012 em ordem reproduz a estrutura da produção. Comandos tolerantes (`if not exists`,
-- `drop ... if exists`) para não quebrar se rodados de novo em um banco que já os tenha.
--
-- CHANGELOG:
-- - [24/11/2026] v1.0.0: agent_runs, colunas de trial e RPC de onboarding.
-- - [02/12/2026] v2.0.0: Conteúdo restaurado (estava na 001) + o que só existia no banco real.
-- =========================================================================================

begin;

-- -----------------------------------------------------------------------------------------
-- 1. Organizações: assinatura legada (Onda 2) e cadastro da empresa
-- -----------------------------------------------------------------------------------------
alter table public.organizations
  add column if not exists subscription_status text not null default 'trial',
  add column if not exists trial_ends_at timestamptz not null default (now() + interval '14 days'),
  add column if not exists cep text,
  add column if not exists logradouro text,
  add column if not exists numero text,
  add column if not exists bairro text,
  add column if not exists complemento text,
  add column if not exists cidade text,
  add column if not exists uf text,
  add column if not exists pais text default 'Brasil',
  add column if not exists whatsapp text,
  add column if not exists telefone_comercial text,
  add column if not exists email_corporativo text,
  add column if not exists site text,
  add column if not exists instagram text,
  add column if not exists facebook text,
  add column if not exists tiktok text,
  add column if not exists admin_nome text,
  add column if not exists admin_cpf text,
  add column if not exists admin_email text,
  add column if not exists admin_telefone text,
  add column if not exists admin_is_whatsapp boolean default true,
  add column if not exists qtd_coligadas integer default 1,
  add column if not exists operadoras text[] default '{}'::text[],
  add column if not exists faixa_funcionarios text;

-- -----------------------------------------------------------------------------------------
-- 2. Execuções / lotes de agentes (multiagente)
-- -----------------------------------------------------------------------------------------
create table if not exists public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  agent_slug text not null,                 -- Ex.: 'unimed-copart'
  reference_key text not null,              -- Ex.: num_contrato da Unimed
  status text not null default 'uploaded',  -- 'uploaded', 'audited', 'history_synced', 'completed', 'error'
  total_rows int not null default 0,
  total_amount numeric(14,2) not null default 0,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, agent_slug, reference_key)
);

create index if not exists idx_agent_runs_org_agent
  on public.agent_runs (organization_id, agent_slug, created_at desc);

alter table public.agent_runs enable row level security;

drop policy if exists "Membros gerenciam execucoes de agentes da organizacao" on public.agent_runs;
create policy "Membros gerenciam execucoes de agentes da organizacao"
  on public.agent_runs for all
  using (
    exists (
      select 1 from public.organization_members om
      where om.organization_id = agent_runs.organization_id
        and om.user_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.organization_members om
      where om.organization_id = agent_runs.organization_id
        and om.user_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------------------
-- 3. Onboarding atômico (cria a organização e vincula o usuário como owner)
-- -----------------------------------------------------------------------------------------
create or replace function public.create_tenant_for_user(
  p_org_name text,
  p_org_cnpj text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid;
  v_org_id uuid;
begin
  v_user_id := auth.uid();

  if v_user_id is null then
    raise exception 'Usuário não autenticado para realizar onboarding.';
  end if;

  -- Evita duplicação caso o usuário já possua organização ativa
  select organization_id into v_org_id
  from public.organization_members
  where user_id = v_user_id
  limit 1;

  if v_org_id is not null then
    return v_org_id;
  end if;

  insert into public.organizations (name, cnpj)
  values (trim(p_org_name), nullif(trim(coalesce(p_org_cnpj, '')), ''))
  returning id into v_org_id;

  insert into public.organization_members (organization_id, user_id, role)
  values (v_org_id, v_user_id, 'owner');

  return v_org_id;
end;
$$;

-- -----------------------------------------------------------------------------------------
-- 4. Staging Unimed: lote, competência, valor em centavos e sincronização
-- -----------------------------------------------------------------------------------------
alter table public.unimed_staging
  add column if not exists batch_id text,
  add column if not exists competence text,
  add column if not exists amount_cents bigint default 0,
  add column if not exists history_synced boolean not null default false,
  add column if not exists envelope_synced boolean not null default false,
  add column if not exists status text not null default 'PENDING';

create index if not exists idx_unimed_staging_org_batch
  on public.unimed_staging (organization_id, batch_id);

-- -----------------------------------------------------------------------------------------
-- 5. Trilha de auditoria do cliente
-- -----------------------------------------------------------------------------------------
create table if not exists public.audit_logs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete restrict,
  module text not null,
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_org_created
  on public.audit_logs (organization_id, created_at desc);

alter table public.audit_logs enable row level security;

drop policy if exists admins_select_audit_logs on public.audit_logs;
create policy admins_select_audit_logs on public.audit_logs
  for select to authenticated
  using (
    exists (
      select 1 from public.organization_members om
      where om.organization_id = audit_logs.organization_id
        and om.user_id = auth.uid()
        and om.role = any (array['owner', 'admin'])
    )
  );

drop policy if exists members_insert_audit_logs on public.audit_logs;
create policy members_insert_audit_logs on public.audit_logs
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.organization_members om
      where om.organization_id = audit_logs.organization_id
        and om.user_id = auth.uid()
    )
  );

-- -----------------------------------------------------------------------------------------
-- 6. Políticas de leitura (versões do banco real) e permissões das tabelas base
-- -----------------------------------------------------------------------------------------
drop policy if exists "Membros veem sua organização" on public.organizations;
drop policy if exists select_own_organization on public.organizations;
create policy select_own_organization on public.organizations
  for select to authenticated
  using (
    exists (
      select 1 from public.organization_members om
      where om.organization_id = organizations.id
        and om.user_id = auth.uid()
    )
  );

-- A 008 recria esta política com o prazo do modo suporte; por isso só é criada se ainda não
-- existir (rodar a 002 de novo não desfaz a versão da 008).
drop policy if exists "Usuário vê seus próprios vínculos" on public.organization_members;
do $$
begin
  if not exists (
    select 1 from pg_policy
    where polrelid = 'public.organization_members'::regclass and polname = 'select_own_membership'
  ) then
    create policy select_own_membership on public.organization_members
      for select to authenticated
      using (user_id = auth.uid());
  end if;
end;
$$;

-- `anon` (visitante sem login) não acessa nenhuma tabela base.
revoke all on public.organizations, public.organization_members, public.rm_connections,
  public.unimed_staging, public.agent_runs, public.audit_logs from anon;

-- `authenticated`: o necessário (as linhas continuam limitadas pelas políticas acima).
revoke all on public.organizations, public.organization_members, public.agent_runs,
  public.audit_logs from authenticated;
grant select, insert, update on public.organizations to authenticated;
grant select, insert on public.organization_members to authenticated;
grant select, insert on public.audit_logs to authenticated;
grant select, insert, update, delete on public.rm_connections, public.unimed_staging to authenticated;
-- `agent_runs`: sem acesso pela sessão do usuário (só o servidor, com `service_role`).

revoke all on sequence public.unimed_staging_id_seq from anon, authenticated;
grant usage, select on sequence public.unimed_staging_id_seq to authenticated;

-- -----------------------------------------------------------------------------------------
-- 7. RLS automática em tabelas novas do schema public
-- -----------------------------------------------------------------------------------------
create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
security definer
set search_path to 'pg_catalog'
as $function$
declare
  cmd record;
  tbl name;
begin
  for cmd in
    select *
    from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table', 'partitioned table')
  loop
    if cmd.schema_name is not null and cmd.schema_name in ('public')
       and cmd.schema_name not in ('pg_catalog', 'information_schema')
       and cmd.schema_name not like 'pg_toast%' and cmd.schema_name not like 'pg_temp%' then
      begin
        select c.relname into tbl from pg_catalog.pg_class c where c.oid = cmd.objid;
        execute format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        raise log 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      exception
        when others then
          raise log 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      end;
    else
      raise log 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
    end if;
  end loop;
end;
$function$;

-- Criar gatilho de evento exige privilégio elevado; se faltar, a migration segue (todas as
-- migrations seguintes já ativam a RLS das suas tabelas explicitamente).
do $$
begin
  if not exists (select 1 from pg_event_trigger where evtname = 'ensure_rls') then
    create event trigger ensure_rls on ddl_command_end
      when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      execute function public.rls_auto_enable();
  end if;
exception
  when insufficient_privilege then
    raise notice 'ensure_rls não criado (sem privilégio); ative "automatic RLS" no painel do Supabase.';
end;
$$;

commit;
