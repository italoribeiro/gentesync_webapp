/**
 * =========================================================================================
 * ARQUIVO: src/lib/admin/audit.ts
 * CAMADA:  Core / Auditoria (Ações do Painel de Administração)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Toda ação que ALTERA dados pelo painel grava uma linha em `platform_audit_logs` (imutável):
 * administrador, ação, alvo, empresa, dados antes e depois e motivo. A linha é gravada logo após
 * a alteração; se a gravação falhar, a rota devolve erro para o administrador saber que a ação
 * ficou sem registro.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Tabela: `platform_audit_logs` (migration 007)
 * - Consumido por: `src/lib/admin/*.ts`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { createAdminClient } from "@/lib/supabase/admin";
import type { PlatformAdminContext } from "@/lib/admin/guard";

export interface AdminActionRecord {
  action: string;
  targetType: string;
  targetId?: string | null;
  organizationId?: string | null;
  before?: unknown;
  after?: unknown;
  reason?: string | null;
}

/**
 * Grava a ação no registro de auditoria do painel.
 *
 * @throws quando a gravação falha
 */
export async function recordAdminAction(
  admin: PlatformAdminContext,
  record: AdminActionRecord
): Promise<void> {
  const { error } = await createAdminClient().from("platform_audit_logs").insert({
    admin_user_id: admin.userId,
    action: record.action,
    target_type: record.targetType,
    target_id: record.targetId ?? null,
    organization_id: record.organizationId ?? null,
    before_data: record.before ?? null,
    after_data: record.after ?? null,
    reason: record.reason ?? null,
  });

  if (error) {
    throw new Error(`Falha ao registrar a auditoria da ação: ${error.message}`);
  }
}
