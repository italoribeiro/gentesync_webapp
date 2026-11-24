-- ============================================================================
-- GENTESYNC SAAS - MIGRATION INICIAL (MULTI-TENANT + RLS)
-- ============================================================================

-- 1. Organizações (Clientes do SaaS)
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  cnpj text unique,
  plan text not null default 'pro',
  created_at timestamptz not null default now()
);

-- 2. Membros da Organização (Vínculo com auth.users do Supabase)
create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'admin', -- 'owner', 'admin', 'operator'
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);

-- 3. Conexões TOTVS RM (1 configuração ativa por organização)
create table public.rm_connections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade unique,
  host_url text not null,
  auth_user text not null,
  encrypted_auth_pass text not null,

  -- Rotas e parâmetros dinâmicos do TOTVS RM
  rota_consulta_sql text not null default '/api/framework/v1/consultaSQLServer/RealizaConsulta/',
  cod_sentenca_lookup text not null default 'IR_ASU_003',
  cod_coligada_lookup int not null default 1,
  cod_sistema_lookup text not null default 'G',

  rota_fop_assistencia text not null default '/rmsrestdataserver/rest/FopHstAssistenciaSaudeData',
  rota_fop_envelope text not null default '/rmsrestdataserver/rest/FopLancExternoData',

  evt_saude_titular text,
  evt_saude_dependente text,
  evt_envelope_titular text,
  evt_envelope_dependente text,

  last_tested_at timestamptz,
  updated_at timestamptz not null default now()
);

-- 4. Staging Unimed (Máquina de Estados 1 a 8)
create table public.unimed_staging (
  id bigserial primary key,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  num_contrato text not null,
  uploaded_by uuid references auth.users(id),
  data_importacao timestamptz not null default now(),

  -- Dados brutos da planilha Unimed
  cpf_titular text not null,
  funcional_titular text,
  nome_titular text,
  nome_usou text,
  data_pagto_sinistro text,
  procedimento_descricao text,
  coparticipacao_valor numeric(12,2) not null default 0,

  -- Dados enriquecidos via TOTVS RM
  erp_cod_empresa text,
  erp_matricula text,
  erp_nro_depend text,
  erp_situac_fun text,
  erp_evento text,

  -- Controle de Integração (1=Importado, 2=Válido, 3=Alerta Demitido, 4=Erro Audit,
  -- 5=Histórico OK, 6=Histórico Erro, 7=Envelope OK, 8=Envelope Erro)
  status_integracao smallint not null default 1,
  recibo_rm text,
  motivo_erro text
);

create index idx_unimed_org_contrato_status
  on public.unimed_staging (organization_id, num_contrato, status_integracao);

-- ============================================================================
-- FUNÇÃO AUXILIAR E POLÍTICAS DE SEGURANÇA (RLS)
-- ============================================================================

create or replace function public.user_organization_ids()
returns setof uuid
language sql
security definer
stable
as $$
  select organization_id
  from public.organization_members
  where user_id = auth.uid();
$$;

alter table public.organizations enable row level security;
alter table public.organization_members enable row level security;
alter table public.rm_connections enable row level security;
alter table public.unimed_staging enable row level security;

-- Policies: Organizations
create policy "Membros veem sua organização"
  on public.organizations for select
  using (id in (select public.user_organization_ids()));

-- Policies: Organization Members
create policy "Usuário vê seus próprios vínculos"
  on public.organization_members for select
  using (user_id = auth.uid());

-- Policies: RM Connections
create policy "Membros gerenciam conexão RM da organização"
  on public.rm_connections for all
  using (organization_id in (select public.user_organization_ids()))
  with check (organization_id in (select public.user_organization_ids()));

-- Policies: Unimed Staging
create policy "Membros gerenciam staging Unimed da organização"
  on public.unimed_staging for all
  using (organization_id in (select public.user_organization_ids()))
  with check (organization_id in (select public.user_organization_ids()));



  -- =========================================================================================
-- ARQUIVO: supabase/migrations/002_saas_onboarding_runs.sql
-- CAMADA:  Database / Multi-Tenant SaaS & Billing Prep
-- PRODUTO: GenteSync Enterprise SaaS
-- AUTOR:   GenteSync Engineering
-- DATA:    24/11/2026
-- VERSÃO:  1.0.0
-- =========================================================================================
-- REGRA DE NEGÓCIO:
-- 1. Prepara `organizations` para controle de assinatura/trial (Onda 2).
-- 2. Cria `agent_runs` para listar histórico de faturas/lotes por agente sem depender de
--    busca manual de contrato e permitir futura bilhetagem por volume.
-- 3. Cria a função `create_tenant_for_user` (SECURITY DEFINER) para que um usuário recém
--    cadastrado crie sua organização e seja vinculado atomicamente como 'owner'.
--
-- CHANGELOG:
-- - [24/11/2026] v1.0.0: Criação da tabela agent_runs, colunas de trial e RPC de onboarding.
-- =========================================================================================

-- 1. Preparação de Assinatura (Onda 2) na tabela organizations
alter table public.organizations
  add column if not exists subscription_status text not null default 'trial',
  add column if not exists trial_ends_at timestamptz not null default (now() + interval '14 days');

-- 2. Tabela Universal de Execuções / Lotes de Agentes (Multi-Agentes)
create table if not exists public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  agent_slug text not null,                 -- Ex: 'unimed-copart'
  reference_key text not null,              -- Ex: num_contrato da Unimed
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

-- 3. Função Atômica de Onboarding (Cria Organização + Vincula Usuário como Owner)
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

  -- Cria a organização
  insert into public.organizations (name, cnpj)
  values (trim(p_org_name), nullif(trim(coalesce(p_org_cnpj, '')), ''))
  returning id into v_org_id;

  -- Vincula o criador como OWNER (papel máximo no RBAC)
  insert into public.organization_members (organization_id, user_id, role)
  values (v_org_id, v_user_id, 'owner');

  return v_org_id;
end;
$$;