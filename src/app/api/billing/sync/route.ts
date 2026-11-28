/**
 * =========================================================================================
 * ARQUIVO: src/app/api/billing/sync/route.ts
 * CAMADA:  API Route Handler (Sincronização Manual de Cobrança)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Consulta o Asaas e corrige o estado local da assinatura e das cobranças do módulo
 * Coparticipação (rede de segurança do webhook). Chamada AUTOMATICAMENTE pela tela `/billing`
 * enquanto o pagamento está pendente. Exige `billing:manage` (somente o `owner`). Limita a
 * frequência por assinatura (10 s) para proteger o provedor.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/billing/sync.ts`
 * - Consumido por: `src/services/billing.service.ts` (acompanhamento automático da tela)
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do endpoint de sincronização.
 * - [28/11/2026] v1.0.1: Chamada automática pela tela; intervalo mínimo por assinatura.
 * =========================================================================================
 */

import { NextResponse } from "next/server";
import { getActiveOrgContext } from "@/lib/supabase/server";
import { guardErrorResponse } from "@/lib/subscription-guard";
import { assertPermission } from "@/lib/rbac";
import { BillingError } from "@/lib/billing/errors";
import { AsaasError } from "@/lib/billing/asaas/client";
import { syncModuleSubscription } from "@/lib/billing/sync";
import { MODULE_SLUGS } from "@/modules/billing/module-access";

/** Intervalo mínimo entre conferências da mesma assinatura vindas da tela. */
const MIN_INTERVAL_MS = 10_000;

/**
 * POST /api/billing/sync
 */
export async function POST() {
  try {
    const ctx = await getActiveOrgContext();
    assertPermission(ctx.role, "billing:manage");

    const result = await syncModuleSubscription(
      ctx.organizationId,
      MODULE_SLUGS.COPARTICIPACAO,
      ctx.user.id,
      { minIntervalMs: MIN_INTERVAL_MS }
    );
    return NextResponse.json({ status: "SUCESSO", ...result });
  } catch (error) {
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;
    if (error instanceof BillingError) {
      return NextResponse.json(
        { status: "ERRO", mensagem: error.message },
        { status: error.httpStatus }
      );
    }

    if (error instanceof AsaasError) {
      console.error("[GenteSync][Billing] Falha no provedor (sync):", error.message, error.requestId);
      return NextResponse.json(
        {
          status: "ERRO",
          mensagem: `Não foi possível consultar o provedor de pagamento: ${error.message}`,
          requestId: error.requestId,
        },
        { status: 502 }
      );
    }

    if (error instanceof Error && error.message.includes("Acesso negado (RBAC)")) {
      return NextResponse.json({ status: "ERRO", mensagem: error.message }, { status: 403 });
    }

    console.error("[GenteSync][Billing] Falha na sincronização:", error);
    const message = error instanceof Error ? error.message : "Erro ao sincronizar a cobrança.";
    return NextResponse.json({ status: "ERRO", mensagem: message }, { status: 500 });
  }
}
