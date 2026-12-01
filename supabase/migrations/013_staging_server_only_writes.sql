-- =========================================================================================
-- ARQUIVO: supabase/migrations/013_staging_server_only_writes.sql
-- CAMADA:  Database / Segurança (staging Unimed gravado só pelo servidor)
-- PRODUTO: GenteSync Enterprise SaaS
-- AUTOR:   GenteSync Engineering
-- DATA:    02/12/2026
-- VERSÃO:  1.0.0
-- =========================================================================================
-- REGRA DE NEGÓCIO:
-- O limite de vidas do plano é aplicado no upload; as etapas seguintes processam as linhas pelo
-- status. Com a escrita liberada para owner/admin/operator (012), quem tivesse um desses papéis
-- podia, pela API pública do Supabase (chave pública + token da própria sessão), mudar linhas
-- "Fora do plano" (9) para "Importado" (1) ou inserir linhas sem contar vidas.
-- Agora o usuário só LÊ o staging da própria empresa; todas as gravações passam pelas rotas
-- `/api/agents/unimed/*`, que conferem a permissão (`agent:execute` / `agent:panic`), o acesso ao
-- módulo e o limite de vidas, e gravam com a `service_role` filtrando pela organização.
--
-- ORDEM DE IMPLANTAÇÃO: publicar antes o código que grava com a `service_role` (commit "staging
-- gravado só pelo servidor"); aplicar esta migration depois do deploy.
--
-- CHANGELOG:
-- - [02/12/2026] v1.0.0: Criação.
-- =========================================================================================

begin;

drop policy if exists staging_insert_executors on public.unimed_staging;
drop policy if exists staging_update_executors on public.unimed_staging;
drop policy if exists staging_delete_executors on public.unimed_staging;

revoke insert, update, delete, truncate, references, trigger on public.unimed_staging from authenticated, anon;
revoke all on sequence public.unimed_staging_id_seq from authenticated, anon;

-- Leitura continua: `staging_select_members` (012) e `grant select` (002).

commit;
