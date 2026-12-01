/**
 * =========================================================================================
 * ARQUIVO: src/app/api/billing/cancel/route.ts
 * CAMADA:  API Route Handler (Cobrança: Cancelamento)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * POST { reason? }: cancela a assinatura no fim do período pago (o acesso continua até lá) e
 * registra o motivo. Somente o proprietário.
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
import { cancelSubscription } from "@/lib/billing/plan-change";
import { MODULE_SLUGS } from "@/modules/billing/module-access";

const bodySchema = z.object({ reason: z.string().trim().max(1000).optional() });

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  return withBillingManager(async (ctx) => {
    const { reason } = bodySchema.parse(body ?? {});
    return cancelSubscription(ctx.organizationId, MODULE_SLUGS.COPARTICIPACAO, ctx.user.id, reason || null);
  });
}