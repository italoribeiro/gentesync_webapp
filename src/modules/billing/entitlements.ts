/**
 * =========================================================================================
 * ARQUIVO: src/modules/billing/entitlements.ts
 * CAMADA:  Domain / Business Rules (Módulo Billing & Entitlements)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    26/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Centraliza a matriz de liberação de recursos (Entitlements) cruzando o status da
 * assinatura da organização (`subscription_status`) com o papel RBAC do usuário (`role`):
 * - Se `subscription_status !== 'active'`, todos os recursos operacionais e administrativos
 *   são bloqueados (`false`), mantendo apenas Dashboard (leitura) e `/billing`.
 * - Se `subscription_status === 'active'`, aplica as restrições de perfil RBAC
 *   (`viewer` somente leitura; `operator` opera agentes; `owner`/`admin` acesso total).
 * - Preparado para receber níveis de plano (`G1`, `G2`, `G3`) sem alterar os componentes.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de:
 *     - `src/lib/rbac.ts` (`hasPermission`)
 * - Consumido por:
 *     - `src/lib/subscription-guard.ts` (bloqueio server-side de rotas diretas)
 *     - `src/app/api/dashboard/summary/route.ts` (injeção da matriz no payload do Dashboard)
 *     - `src/services/dashboard.service.ts` (tipagem do contrato `DashboardSummaryResponse`)
 *
 * CHANGELOG:
 * - [26/11/2026] v1.0.0: Criação do motor centralizado de Entitlements (Plano + RBAC).
 * - [26/11/2026] v1.1.0: Adicionada documentação de correlações arquiteturais no JSDoc.
 * =========================================================================================
 */

import { hasPermission } from "@/lib/rbac";

/**
 * Contrato de permissões efetivas da organização + usuário autenticado.
 */
export interface OrganizationEntitlements {
  isSubscriptionActive: boolean;
  canAccessAgents: boolean;
  canOperateAgents: boolean;
  canAccessHistory: boolean;
  canConfigureRm: boolean;
  canManageTeam: boolean;
}

/**
 * Avalia todas as permissões efetivas do usuário combinando assinatura ativa + RBAC.
 */
export function evaluateEntitlements(
  subscriptionStatus: string | null | undefined,
  role: string | null | undefined
): OrganizationEntitlements {
  const isSubscriptionActive = subscriptionStatus === "active";
  const safeRole = role ?? "viewer";

  // Conta inativa bloqueia todos os módulos operacionais e administrativos
  if (!isSubscriptionActive) {
    return {
      isSubscriptionActive: false,
      canAccessAgents: false,
      canOperateAgents: false,
      canAccessHistory: false,
      canConfigureRm: false,
      canManageTeam: false,
    };
  }

  // Conta ativa aplica a matriz de permissões por papel RBAC
  return {
    isSubscriptionActive: true,
    canAccessAgents: true,
    canOperateAgents: safeRole !== "viewer",
    canAccessHistory: true,
    canConfigureRm: hasPermission(safeRole, "rm:configure"),
    canManageTeam: hasPermission(safeRole, "team:manage"),
  };
}