/**
 * =========================================================================================
 * ARQUIVO: src/app/api/billing/payment/route.ts
 * CAMADA:  API Route Handler (Pagamento no Site: Pix e Boleto)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Devolve os dados para pagar a cobrança em aberto do módulo dentro do site:
 * - `method=summary`: valor, vencimento, status e link da fatura hospedada do Asaas;
 * - `method=pix`: QR Code (base64) e código copia e cola;
 * - `method=boleto`: linha digitável e PDF.
 * Somente quem pode gerenciar a cobrança (`owner`). A cobrança é derivada da assinatura da
 * organização ativa (nunca de um id enviado pelo navegador). 404 quando não há cobrança em aberto.
 * Cartão não passa por aqui: é pago somente na fatura do Asaas.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/billing/open-charge.ts`
 * - Consumido por: `src/services/billing.service.ts`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { z } from "zod";
import { getActiveOrgContext } from "@/lib/supabase/server";
import { guardErrorResponse } from "@/lib/subscription-guard";
import { assertPermission } from "@/lib/rbac";
import { AsaasError } from "@/lib/billing/asaas/client";
import {
  getOpenChargeBoleto,
  getOpenChargePix,
  getOpenChargeSummary,
} from "@/lib/billing/open-charge";
import { MODULE_SLUGS } from "@/modules/billing/module-access";

const querySchema = z.object({ method: z.enum(["summary", "pix", "boleto"]) });

const NO_OPEN_CHARGE = "Não há cobrança em aberto para pagar.";

/**
 * GET /api/billing/payment?method=summary|pix|boleto
 */
export async function GET(request: Request) {
  try {
    const { method } = querySchema.parse({
      method: new URL(request.url).searchParams.get("method") ?? undefined,
    });

    const ctx = await getActiveOrgContext();
    assertPermission(ctx.role, "billing:manage");

    const moduleSlug = MODULE_SLUGS.COPARTICIPACAO;
    const loaders = {
      summary: getOpenChargeSummary,
      pix: getOpenChargePix,
      boleto: getOpenChargeBoleto,
    } as const;

    const data = await loaders[method](ctx.organizationId, moduleSlug, ctx.user.id);

    if (!data) {
      return NextResponse.json({ status: "ERRO", mensagem: NO_OPEN_CHARGE }, { status: 404 });
    }

    return NextResponse.json(
      { status: "SUCESSO", method, ...data },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    // Erros internos do Next (ex.: saída da pré-renderização no build) não são falhas da rota.
    unstable_rethrow(error);
    const guarded = guardErrorResponse(error);
    if (guarded) return guarded;

    if (error instanceof AsaasError) {
      console.error("[GenteSync][Billing] Falha ao obter dados de pagamento:", error.message, error.requestId);
      return NextResponse.json(
        {
          status: "ERRO",
          mensagem: `O provedor de pagamento não respondeu como esperado: ${error.message}`,
          requestId: error.requestId,
        },
        { status: 502 }
      );
    }

    if (error instanceof Error && error.message.includes("Acesso negado (RBAC)")) {
      return NextResponse.json({ status: "ERRO", mensagem: error.message }, { status: 403 });
    }

    console.error("[GenteSync][Billing] Falha ao obter dados de pagamento:", error);
    return NextResponse.json(
      { status: "ERRO", mensagem: "Erro ao obter os dados de pagamento." },
      { status: 500 }
    );
  }
}
