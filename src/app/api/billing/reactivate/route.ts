/**
 * =========================================================================================
 * ARQUIVO: src/app/api/billing/reactivate/route.ts
 * CAMADA:  API Route Handler (Cobrança: Reativação)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * POST: desfaz o cancelamento antes do fim do período pago (nova assinatura no Asaas com vencimento no
 * fim do período). Somente o proprietário.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/billing/plan-change.ts`
 * - Consumido por: `src/services/billing.service.ts`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */
import { withBillingManager } from "@/lib/billing/route";
import { reactivateSubscription } from "@/lib/billing/plan-change";
import { MODULE_SLUGS } from "@/modules/billing/module-access";

export async function POST() {
  return withBillingManager((ctx) => reactivateSubscription(ctx.organizationId, MODULE_SLUGS.COPARTICIPACAO, ctx.user.id));
}