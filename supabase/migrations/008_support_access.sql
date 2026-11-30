-- =========================================================================================
-- ARQUIVO: supabase/migrations/008_support_access.sql
-- CAMADA:  Database / Segurança (Acesso de Suporte do Painel de Administração)
-- PRODUTO: GenteSync Enterprise SaaS
-- AUTOR:   GenteSync Engineering
-- DATA:    30/11/2026
-- VERSÃO:  1.0.0
-- =========================================================================================
-- REGRA DE NEGÓCIO:
-- O administrador da plataforma "entra no sistema do cliente" virando membro da empresa por um
-- prazo (2 horas). O vínculo de suporte é uma linha comum de `organization_members` com
-- `support_expires_at` preenchido. Ao sair, a linha é apagada; se ninguém sair, o PRAZO VALE NO
-- BANCO:
-- - a política de SELECT de `organization_members` passa a ignorar vínculos de suporte vencidos.
--   Como as demais políticas consultam `organization_members` por subconsulta (sujeita a essa
--   política), o acesso a todas as tabelas da empresa termina no vencimento;
-- - `user_organization_ids()` (SECURITY DEFINER, não passa pela política) ganha o mesmo filtro;
-- - as funções da tela de Equipe ignoram vínculos vencidos na checagem de acesso e NÃO listam
--   vínculos de suporte (o cliente não vê o suporte na equipe).
-- Para vínculos comuns (`support_expires_at` nulo) nada muda.
--
-- CHANGELOG:
-- - [30/11/2026] v1.0.0: Criação.
-- =========================================================================================

begin;

alter table public.organization_members
  add column if not exists support_expires_at timestamptz;

comment on column public.organization_members.support_expires_at is
  'Preenchido só em vínculo de suporte do painel de administração: o acesso termina neste instante.';

-- 1. Política de leitura dos próprios vínculos: ignora vínculo de suporte vencido.
drop policy if exists select_own_membership on public.organization_members;
create policy select_own_membership on public.organization_members
  for select
  to authenticated
  using (
    user_id = auth.uid()
    and (support_expires_at is null or support_expires_at > now())
  );

-- 2. Organizações do usuário (usada pelas políticas de rm_connections, unimed_staging e module_subscriptions).
create or replace function public.user_organization_ids()
returns setof uuid
language sql
stable
security definer
set search_path to 'public'
as $function$
  select organization_id
  from public.organization_members
  where user_id = auth.uid()
    and (support_expires_at is null or support_expires_at > now());
$function$;

-- 3. Equipe: não lista vínculos de suporte; acesso só com vínculo válido.
create or replace function public.get_organization_members_with_email(p_org_id uuid)
returns table(user_id uuid, email text, role text, created_at timestamp with time zone)
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not exists (
    select 1
    from public.organization_members om_check
    where om_check.organization_id = p_org_id
      and om_check.user_id = auth.uid()
      and (om_check.support_expires_at is null or om_check.support_expires_at > now())
  ) then
    raise exception 'Acesso negado a esta organização.';
  end if;

  return query
  select
    om.user_id,
    u.email::text,
    om.role::text,
    om.created_at
  from public.organization_members om
  join auth.users u on u.id = om.user_id
  where om.organization_id = p_org_id
    and om.support_expires_at is null
  order by om.created_at asc;
end;
$function$;

create or replace function public.add_organization_member_by_email(p_org_id uuid, p_email text, p_role text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_target_user_id uuid;
begin
  if not exists (
    select 1 from public.organization_members
    where organization_id = p_org_id
      and user_id = auth.uid()
      and role in ('owner', 'admin')
      and (support_expires_at is null or support_expires_at > now())
  ) then
    raise exception 'Apenas Proprietários ou Administradores podem gerenciar a equipe.';
  end if;

  if p_role not in ('admin', 'operator', 'viewer') then
    raise exception 'Papel inválido. Use admin, operator ou viewer.';
  end if;

  select id into v_target_user_id
  from auth.users
  where lower(email) = lower(trim(p_email))
  limit 1;

  if v_target_user_id is null then
    raise exception 'Nenhum usuário encontrado com este e-mail. Peça para ele criar uma conta no GenteSync primeiro.';
  end if;

  if exists (
    select 1 from public.organization_members
    where organization_id = p_org_id
      and user_id = v_target_user_id
      and role = 'owner'
  ) then
    raise exception 'Não é possível alterar o papel do Proprietário.';
  end if;

  insert into public.organization_members (organization_id, user_id, role)
  values (p_org_id, v_target_user_id, p_role)
  on conflict (organization_id, user_id)
  do update set role = excluded.role;
end;
$function$;

create or replace function public.remove_organization_member(p_org_id uuid, p_target_user_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if not exists (
    select 1 from public.organization_members
    where organization_id = p_org_id
      and user_id = auth.uid()
      and role in ('owner', 'admin')
      and (support_expires_at is null or support_expires_at > now())
  ) then
    raise exception 'Apenas Proprietários ou Administradores podem remover membros.';
  end if;

  if p_target_user_id = auth.uid() then
    raise exception 'Você não pode remover o seu próprio acesso.';
  end if;

  if exists (
    select 1 from public.organization_members
    where organization_id = p_org_id
      and user_id = p_target_user_id
      and role = 'owner'
  ) then
    raise exception 'Não é possível remover o Proprietário da organização.';
  end if;

  delete from public.organization_members
  where organization_id = p_org_id
    and user_id = p_target_user_id;
end;
$function$;

commit;
