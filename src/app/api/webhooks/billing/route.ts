/**
 * =========================================================================================
 * ARQUIVO: src/app/api/webhooks/billing/route.ts
 * CAMADA:  API Route Handler (Webhook de Cobrança - Asaas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Endpoint público chamado pelo Asaas. Segurança e contrato:
 * - Autentica pelo header `asaas-access-token` (comparação em tempo constante com
 *   `ASAAS_WEBHOOK_TOKEN`). Sem token configurado ou token inválido: 401.
 * - Corpo inválido: 400. Falha ao PERSISTIR o evento: 500 (o Asaas reenvia).
 * - Evento ignorado, duplicado, processado ou com erro de processamento (já gravado): 200,
 *   para não pausar a fila do provedor. A sincronização manual corrige estados.
 * - Não faz parte do app autenticado (sem sessão); o acesso é protegido apenas pelo token.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/billing/webhook.ts`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do endpoint de webhook do Asaas.
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { processAsaasWebhook } from "@/lib/billing/webhook";

/**
 * Compara o token recebido com o esperado em tempo constante.
 */
function isValidToken(received: string | null): boolean {
  const expected = process.env.ASAAS_WEBHOOK_TOKEN?.trim();
  if (!expected || !received) return false;

  const a = Buffer.from(received);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * POST /api/webhooks/billing
 */
export async function POST(request: NextRequest) {
  if (!isValidToken(request.headers.get("asaas-access-token"))) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Corpo inválido." }, { status: 400 });
  }

  try {
    const result = await processAsaasWebhook(payload);
    return NextResponse.json({ received: true, outcome: result.outcome });
  } catch (error) {
    console.error("[GenteSync][Webhook] Falha ao persistir o evento:", error);
    return NextResponse.json({ error: "Falha ao registrar o evento." }, { status: 500 });
  }
}
