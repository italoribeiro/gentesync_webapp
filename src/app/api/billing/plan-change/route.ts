/**
 * =========================================================================================
 * ARQUIVO: src/app/api/billing/plan-change/route.ts
 * CAMADA:  API Route Handler (Cobrança: Troca de Plano)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * POST { planCode }: troca o plano (upgrade agora com cobrança da diferença; downgrade agendado).
 * DELETE: desiste do downgrade agendado. Somente o proprietário.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/billing/plan-change.ts`
 * - Consumido por: `src/services/billing.service.ts`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */
import { z } from "zod";
import { withBillingManager } from "@/lib/billing/route";
import { cancelScheduledPlanChange, requestPlanChange } from "@/lib/billing/plan-change";
import { MODULE_SLUGS } from "@/modules/billing/module-access";

const bodySchema = z.object({ planCode: z.string().min(1) });

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  return withBillingManager(async (ctx) => {
    const { planCode } = bodySchema.parse(body);
    return requestPlanChange(ctx.organizationId, MODULE_SLUGS.COPARTICIPACAO, planCode, {
      origin: "customer",
      requestedBy: ctx.user.id,
    });
  });
}

export async function DELETE() {
  return withBillingManager(async (ctx) => {
    await cancelScheduledPlanChange(ctx.organizationId, MODULE_SLUGS.COPARTICIPACAO, ctx.user.id);
    return { canceled: true };
  });
}