-- =========================================================================================
-- ARQUIVO: supabase/migrations/001_initial_gentesync.sql
-- CAMADA:  Database / Base Multi-Tenant (organizações, membros, conexão RM, staging Unimed)
-- PRODUTO: GenteSync Enterprise SaaS
-- AUTOR:   GenteSync Engineering
-- DATA:    24/11/2026
-- VERSÃO:  1.1.0
-- =========================================================================================
-- REGRA DE NEGÓCIO:
-- Estrutura inicial do SaaS: organizações (clientes), vínculo com `auth.users`, uma conexão TOTVS
-- RM por organização e o staging da fatura Unimed (máquina de estados 1 a 8), com RLS por
-- organização via `user_organization_ids()`.
--
-- COMO USAR EM UM BANCO NOVO: aplicar 001, 002, 003... em ordem (ex.:
-- `node scripts/apply-migration.mjs --file supabase/migrations/001_initial_gentesync.sql --apply`).
-- O resultado de 001..012 foi conferido contra o banco de produção (seção 6 do CONTEXTO_PROJETO.md).
-- As políticas e permissões definitivas destas tabelas são ajustadas pelas migrations seguintes
-- (002: leitura e permissões; 008: prazo do modo suporte; 012: escrita por papel).
--
-- CHANGELOG:
-- - [24/11/2026] v1.0.0: Criação.
-- - [02/12/2026] v1.1.0: Removido o conteúdo da 002 que estava colado no fim deste arquivo (ficou
--   só na 002); cabeçalho no padrão do projeto.
-- =========================================================================================

begin;

-- 1. Organizações (clientes do SaaS)
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  cnpj text unique,
  plan text not null default 'pro',
  created_at timestamptz not null default now()
);

-- 2. Membros da organização (vínculo com auth.users do Supabase)
create table public.organization_members (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'admin', -- 'owner', 'admin', 'operator', 'viewer'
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

-- 4. Staging Unimed (máquina de estados 1 a 8)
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

  -- Controle de integração (1=Importado, 2=Válido, 3=Alerta Demitido, 4=Erro Audit,
  -- 5=Histórico OK, 6=Histórico Erro, 7=Envelope OK, 8=Envelope Erro; 9=Fora do plano, migration 006)
  status_integracao smallint not null default 1,
  recibo_rm text,
  motivo_erro text
);

create index idx_unimed_org_contrato_status
  on public.unimed_staging (organization_id, num_contrato, status_integracao);

-- =========================================================================================
-- FUNÇÃO AUXILIAR E POLÍTICAS DE SEGURANÇA (RLS)
-- =========================================================================================

-- Versão inicial; a 008 passa a respeitar o prazo do modo suporte.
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

-- Policies: Organizations (substituída na 002 por `select_own_organization`)
create policy "Membros veem sua organização"
  on public.organizations for select
  using (id in (select public.user_organization_ids()));

-- Policies: Organization Members (substituída na 002 por `select_own_membership`)
create policy "Usuário vê seus próprios vínculos"
  on public.organization_members for select
  using (user_id = auth.uid());

-- Policies: RM Connections (substituída na 012 por políticas por papel)
create policy "Membros gerenciam conexão RM da organização"
  on public.rm_connections for all
  using (organization_id in (select public.user_organization_ids()))
  with check (organization_id in (select public.user_organization_ids()));

-- Policies: Unimed Staging (substituída na 012 por políticas por papel)
create policy "Membros gerenciam staging Unimed da organização"
  on public.unimed_staging for all
  using (organization_id in (select public.user_organization_ids()))
  with check (organization_id in (select public.user_organization_ids()));

commit;
