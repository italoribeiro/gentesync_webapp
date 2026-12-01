/**
 * =========================================================================================
 * ARQUIVO: src/app/api/cron/billing-sync/route.ts
 * CAMADA:  API Route Handler (Rotina Agendada de Reconciliação de Cobrança)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Chamada pela Vercel Cron (ver `vercel.json`). Confere com o Asaas as assinaturas que precisam
 * (política em `reconcile-policy.ts`) e corrige o estado local. É a rede de segurança do webhook.
 * - Autenticação: a Vercel envia `Authorization: Bearer <CRON_SECRET>`. Sem `CRON_SECRET`
 *   configurado, a rota recusa tudo (503): nunca fica aberta.
 * - Frequência: diária por padrão (o plano Hobby da Vercel só aceita 1 execução por dia; o deploy
 *   falha se a expressão for mais frequente). No plano Pro pode ser reduzida em `vercel.json`.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/billing/reconcile.ts`
 * - Configurada em: `vercel.json`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação da rotina agendada de reconciliação.
 * - [30/11/2026] v1.1.0: Também aplica o preço de desconto/cortesia (`syncAllPricingRules`) e os downgrades agendados.
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { reconcileDueSubscriptions } from "@/lib/billing/reconcile";
import { syncAllPricingRules } from "@/lib/billing/pricing-sync";
import { applyDuePlanChanges } from "@/lib/billing/plan-change";

/** Tempo máximo de execução da função na Vercel (segundos). */
export const maxDuration = 60;

/**
 * Valida `Authorization: Bearer <CRON_SECRET>` em tempo constante.
 */
function isAuthorized(request: NextRequest, secret: string): boolean {
  const received = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;

  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * GET /api/cron/billing-sync
 */
export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET?.trim();

  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET não configurado." }, { status: 503 });
  }

  if (!isAuthorized(request, secret)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  try {
    // Downgrades agendados cuja data chegou.
    const plansChanged = await applyDuePlanChanges();
    const report = await reconcileDueSubscriptions({ limit: 25, budgetMs: 40_000 });
    // Desconto e cortesia: confere o valor das cobranças e assinaturas afetadas.
    const pricing = await syncAllPricingRules(25);
    return NextResponse.json({ status: "SUCESSO", ...report, pricing, plansChanged });
  } catch (error) {
    console.error("[GenteSync][Cron] Falha na reconciliação:", error);
    const message = error instanceof Error ? error.message : "Erro na reconciliação.";
    return NextResponse.json({ status: "ERRO", mensagem: message }, { status: 500 });
  }
}
