/**
 * =========================================================================================
 * ARQUIVO: src/modules/billing/entitlements.ts
 * CAMADA:  Domain / Business Rules (Módulo Billing & Entitlements)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  2.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Centraliza a matriz de liberação de recursos (Entitlements) cruzando o acesso ao módulo
 * (`ModuleAccess`, derivado da assinatura e da carga grátis) com o papel RBAC (`role`):
 * - Módulo bloqueado (`isModuleLocked`): agentes bloqueados. Dashboard e Histórico seguem em
 *   leitura, e o Billing segue acessível.
 * - Conexão TOTVS RM e Equipe NÃO dependem de assinatura: dependem apenas do papel RBAC.
 * - `viewer` é somente leitura; `operator` opera agentes; `owner`/`admin` têm acesso total.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de:
 *     - `src/lib/rbac.ts` (`hasPermission`)
 *     - `src/modules/billing/module-access.ts` (`ModuleAccess`)
 * - Consumido por:
 *     - `src/app/api/dashboard/summary/route.ts` (injeção da matriz no payload do Dashboard)
 *     - `src/services/dashboard.service.ts` (tipagem do contrato `DashboardSummaryResponse`)
 *
 * CHANGELOG:
 * - [26/11/2026] v1.0.0: Criação do motor centralizado de Entitlements (Plano + RBAC).
 * - [26/11/2026] v1.1.0: Adicionada documentação de correlações arquiteturais no JSDoc.
 * - [28/11/2026] v2.0.0: Passa a receber `ModuleAccess` (carga grátis por módulo). Conexão RM
 *   e Equipe deixam de depender de assinatura. Novo campo `isModuleLocked`.
 * =========================================================================================
 */

import { hasPermission } from "@/lib/rbac";
import type { ModuleAccess } from "@/modules/billing/module-access";

/**
 * Contrato de permissões efetivas da organização + usuário autenticado.
 */
export interface OrganizationEntitlements {
  /** true quando o módulo tem cadeado (carga grátis consumida, vencido ou cancelado). */
  isModuleLocked: boolean;
  /** Assinatura paga em vigor (inclui carência). Falso durante a carga grátis. */
  isSubscriptionActive: boolean;
  canAccessAgents: boolean;
  canOperateAgents: boolean;
  canAccessHistory: boolean;
  canConfigureRm: boolean;
  canManageTeam: boolean;
}

/**
 * Avalia todas as permissões efetivas do usuário combinando acesso ao módulo + RBAC.
 */
export function evaluateEntitlements(
  access: ModuleAccess,
  role: string | null | undefined
): OrganizationEntitlements {
  const safeRole = role ?? "viewer";
  const isModuleLocked = access.isLocked;
  const canAccessAgents = !isModuleLocked;

  return {
    isModuleLocked,
    isSubscriptionActive:
      access.state === "subscribed" || access.state === "past_due_grace",
    canAccessAgents,
    canOperateAgents: canAccessAgents && safeRole !== "viewer",
    canAccessHistory: true,
    canConfigureRm: hasPermission(safeRole, "rm:configure"),
    canManageTeam: hasPermission(safeRole, "team:manage"),
  };
}
