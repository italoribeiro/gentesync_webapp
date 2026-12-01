/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/clients/[id]/discounts/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Criar Desconto)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    30/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * POST { kind: "percent"|"fixed", value, months?, applyToOpenInvoice, reason? }: cria o desconto
 * (% de 0,01 a 100, ou centavos) a partir do próximo ciclo ou já na fatura em aberto.
 * Exige administrador da plataforma com MFA (`withPlatformAdmin`). Auditado.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/admin/commercial.ts`
 * - Consumido por: `src/services/admin.service.ts`
 *
 * CHANGELOG:
 * - [30/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */
import { z } from "zod";
import { withPlatformAdmin } from "@/lib/admin/route";
import { createDiscount } from "@/lib/admin/commercial";

const idSchema = z.string().uuid();
const bodySchema = z.object({
  kind: z.enum(["percent", "fixed"]),
  value: z.number().positive(),
  months: z.number().int().min(1).max(120).nullable().optional(),
  applyToOpenInvoice: z.boolean(),
  reason: z.string().trim().max(500).optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  return withPlatformAdmin(async (admin) => {
    const input = bodySchema.parse(body);
    return createDiscount(admin, idSchema.parse(id), {
      kind: input.kind,
      value: input.kind === "fixed" ? Math.round(input.value) : input.value,
      months: input.months ?? null,
      applyToOpenInvoice: input.applyToOpenInvoice,
      reason: input.reason || null,
    });
  });
}