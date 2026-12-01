-- =========================================================================================
-- ARQUIVO: supabase/migrations/012_rls_staging_rm_by_role.sql
-- CAMADA:  Database / Segurança (RLS por papel)
-- PRODUTO: GenteSync Enterprise SaaS
-- AUTOR:   GenteSync Engineering
-- DATA:    02/12/2026
-- VERSÃO:  1.0.0
-- =========================================================================================
-- REGRA DE NEGÓCIO:
-- As políticas antigas de `unimed_staging` e `rm_connections` deixavam QUALQUER membro da empresa
-- (inclusive `viewer`) gravar, alterar e apagar linhas direto pela API pública do Supabase. Uma
-- delas (`members_all_unimed_staging`) também ignorava o prazo do modo suporte.
-- Agora a leitura continua para todo membro ativo e a escrita segue a matriz de `src/lib/rbac.ts`:
-- - `unimed_staging`: escrever = `agent:execute` (owner, admin, operator).
-- - `rm_connections`: escrever = `rm:configure` (owner, admin). Evita que um operador ou visualizador
--   troque o `host_url` e receba a senha do RM enviada pelo servidor.
-- Membros de suporte com prazo vencido não acessam nada (mesma regra de `user_organization_ids`).
-- Nenhum dado é alterado; somente políticas e uma função auxiliar.
--
-- CHANGELOG:
-- - [02/12/2026] v1.0.0: Criação.
-- =========================================================================================

begin;

-- Empresas em que o usuário tem um dos papéis informados (membro ativo, suporte dentro do prazo).
create or replace function public.user_organization_ids_with_role(roles text[])
returns setof uuid
language sql
stable
security definer
set search_path = public
as $$
  select organization_id
  from public.organization_members
  where user_id = auth.uid()
    and role = any(roles)
    and (support_expires_at is null or support_expires_at > now());
$$;

revoke all on function public.user_organization_ids_with_role(text[]) from public, anon;
grant execute on function public.user_organization_ids_with_role(text[]) to authenticated;

-- ---------------------------------------------------------------- unimed_staging
drop policy if exists "Membros gerenciam staging Unimed da organização" on public.unimed_staging;
drop policy if exists "members_all_unimed_staging" on public.unimed_staging;

create policy staging_select_members on public.unimed_staging
  for select to authenticated
  using (organization_id in (select public.user_organization_ids()));

create policy staging_insert_executors on public.unimed_staging
  for insert to authenticated
  with check (organization_id in (select public.user_organization_ids_with_role(array['owner','admin','operator'])));

create policy staging_update_executors on public.unimed_staging
  for update to authenticated
  using (organization_id in (select public.user_organization_ids_with_role(array['owner','admin','operator'])))
  with check (organization_id in (select public.user_organization_ids_with_role(array['owner','admin','operator'])));

create policy staging_delete_executors on public.unimed_staging
  for delete to authenticated
  using (organization_id in (select public.user_organization_ids_with_role(array['owner','admin','operator'])));

-- ---------------------------------------------------------------- rm_connections
drop policy if exists "Membros gerenciam conexão RM da organização" on public.rm_connections;

create policy rm_select_members on public.rm_connections
  for select to authenticated
  using (organization_id in (select public.user_organization_ids()));

create policy rm_insert_configurers on public.rm_connections
  for insert to authenticated
  with check (organization_id in (select public.user_organization_ids_with_role(array['owner','admin'])));

create policy rm_update_configurers on public.rm_connections
  for update to authenticated
  using (organization_id in (select public.user_organization_ids_with_role(array['owner','admin'])))
  with check (organization_id in (select public.user_organization_ids_with_role(array['owner','admin'])));

create policy rm_delete_configurers on public.rm_connections
  for delete to authenticated
  using (organization_id in (select public.user_organization_ids_with_role(array['owner','admin'])));

commit;
