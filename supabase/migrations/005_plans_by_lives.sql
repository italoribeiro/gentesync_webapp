-- =========================================================================================
-- ARQUIVO: supabase/migrations/005_plans_by_lives.sql
-- CAMADA:  Database / Billing (Planos por Vidas)
-- PRODUTO: GenteSync Enterprise SaaS
-- AUTOR:   GenteSync Engineering
-- DATA:    28/11/2026
-- VERSÃO:  1.0.0
-- =========================================================================================
-- REGRA DE NEGÓCIO:
-- O plano deixa de ser definido pela faixa de funcionários declarada no cadastro e passa a ser
-- ESCOLHIDO pelo usuário na tela de cobrança. Cada plano tem um limite de VIDAS: pessoas únicas
-- (titular e dependentes) que aparecem com coparticipação nas faturas do ciclo. Acima do limite,
-- as demais vidas ficam sem processamento (status "fora do plano").
--
-- - `plans.max_lives`: limite de vidas do ciclo (NULL = sem limite numérico, ex.: "sob consulta").
-- - `plans.sort_order`: ordem de exibição dos planos na tela.
-- - Ajusta o nome dos 5 planos existentes para refletir a unidade (vidas).
--
-- Somente acréscimos e ajuste de dados dos planos de teste (preços continuam FICTÍCIOS).
-- A coluna `plans.employee_range_code` e a tabela `employee_ranges` permanecem (a faixa declarada
-- no cadastro vira apenas uma SUGESTÃO de plano).
--
-- CHANGELOG:
-- - [28/11/2026] v1.0.0: Criação (limite de vidas e ordem de exibição dos planos).
-- =========================================================================================

begin;

alter table public.plans
  add column if not exists max_lives integer
    check (max_lives is null or max_lives > 0),
  add column if not exists sort_order integer not null default 0;

update public.plans set max_lives = 50,   sort_order = 1, name = 'Coparticipação · até 50 vidas'
  where module_slug = 'coparticipacao' and code = 'copart_ate_50';

update public.plans set max_lives = 200,  sort_order = 2, name = 'Coparticipação · até 200 vidas'
  where module_slug = 'coparticipacao' and code = 'copart_51_200';

update public.plans set max_lives = 500,  sort_order = 3, name = 'Coparticipação · até 500 vidas'
  where module_slug = 'coparticipacao' and code = 'copart_201_500';

update public.plans set max_lives = 1500, sort_order = 4, name = 'Coparticipação · até 1.500 vidas'
  where module_slug = 'coparticipacao' and code = 'copart_501_1500';

update public.plans set max_lives = null, sort_order = 5, name = 'Coparticipação · acima de 1.500 vidas'
  where module_slug = 'coparticipacao' and code = 'copart_acima_1500';

commit;
