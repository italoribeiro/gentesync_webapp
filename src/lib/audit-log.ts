/**
 * =========================================================================================
 * ARQUIVO: src/lib/audit-log.ts
 * CAMADA:  Core Security / Audit Trail Service (Server-Side)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Registra eventos críticos na tabela `audit_logs` de forma imutável (append-only) e
 * resiliente (falhas de log não interrompem a transação principal de negócio, apenas
 * registram diagnóstico em stderr no servidor).
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação do serviço modular de trilha de auditoria multi-tenant.
 * =========================================================================================
 */

import { createClient } from "@/lib/supabase/server";

export interface AuditLogInput {
  organizationId: string;
  userId: string;
  module: string;
  action: string;
  metadata?: Record<string, unknown>;
}

/**
 * Grava um evento de auditoria associado à organização e ao usuário autenticado.
 */
export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  try {
    const supabase = await createClient();
    const { error } = await supabase.from("audit_logs").insert({
      organization_id: input.organizationId,
      user_id: input.userId,
      module: input.module,
      action: input.action,
      metadata: input.metadata ?? {},
    });

    if (error) {
      console.error("[GenteSync][AuditLog] Falha ao gravar auditoria:", error.message);
    }
  } catch (err) {
    console.error("[GenteSync][AuditLog] Exceção inesperada:", err);
  }
}