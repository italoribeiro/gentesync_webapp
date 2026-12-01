/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/clients/[id]/plan-change/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Troca de Plano do Cliente)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * POST { planCode, mode: "customer_rules" | "immediate_free" | "next_cycle", preview?, reason? }: troca o
 * plano do cliente (ou só a prévia com `preview: true`). DELETE: desiste do agendamento. Exige
 * administrador com MFA. Auditado.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/billing/plan-change.ts`, `src/lib/admin/audit.ts`
 * - Consumido por: `src/services/admin.service.ts`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */
import { z } from "zod";
import { withPlatformAdmin } from "@/lib/admin/route";
import { recordAdminAction } from "@/lib/admin/audit";
import { cancelScheduledPlanChange, previewPlanChange, requestPlanChange, type PlanChangeMode } from "@/lib/billing/plan-change";
import { MODULE_SLUGS } from "@/modules/billing/module-access";

const idSchema = z.string().uuid();
const bodySchema = z.object({
  planCode: z.string().min(1),
  mode: z.enum(["customer_rules", "immediate_free", "next_cycle"]),
  preview: z.boolean().optional(),
  reason: z.string().trim().max(500).optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  return withPlatformAdmin(async (admin) => {
    const input = bodySchema.parse(body);
    const organizationId = idSchema.parse(id);
    const mode: PlanChangeMode | null = input.mode === "customer_rules" ? null : input.mode;

    if (input.preview) {
      return previewPlanChange(organizationId, MODULE_SLUGS.COPARTICIPACAO, input.planCode, "admin", mode);
    }

    const result = await requestPlanChange(organizationId, MODULE_SLUGS.COPARTICIPACAO, input.planCode, {
      origin: "admin",
      mode,
      requestedBy: admin.userId,
      reason: input.reason || null,
    });
    await recordAdminAction(admin, {
      action: "client.plan_change",
      targetType: "organization",
      targetId: organizationId,
      organizationId,
      after: { planCode: input.planCode, mode: result.mode, prorationCents: result.prorationCents, effectiveOn: result.effectiveOn },
      reason: input.reason || null,
    });
    return result;
  });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return withPlatformAdmin(async (admin) => {
    const organizationId = idSchema.parse(id);
    await cancelScheduledPlanChange(organizationId, MODULE_SLUGS.COPARTICIPACAO, admin.userId);
    await recordAdminAction(admin, { action: "client.plan_change_cancel", targetType: "organization", targetId: organizationId, organizationId });
    return { canceled: true };
  });
}