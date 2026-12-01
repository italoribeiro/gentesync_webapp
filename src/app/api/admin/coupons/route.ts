/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/coupons/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Cupons)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * GET: cupons com usos e situação. POST { code, description?, kind, value, planCodes (nulo = todos),
 * validFrom, validUntil?, maxRedemptions?, durationMonths?, reason? }: cria o cupom.
 * Exige administrador da plataforma com MFA (`withPlatformAdmin`). Alterações auditadas.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/admin/coupons.ts`
 * - Consumido por: `src/services/admin.service.ts`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */
import { z } from "zod";
import { withPlatformAdmin } from "@/lib/admin/route";
import { createCoupon, listCoupons } from "@/lib/admin/coupons";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const bodySchema = z.object({
  code: z.string().trim().min(3).max(40),
  description: z.string().trim().max(300).nullable().optional(),
  kind: z.enum(["percent", "fixed"]),
  value: z.number().positive(),
  planCodes: z.array(z.string().min(1)).min(1).nullable(),
  validFrom: date,
  validUntil: date.nullable().optional(),
  maxRedemptions: z.number().int().positive().max(1_000_000).nullable().optional(),
  durationMonths: z.number().int().min(1).max(120).nullable().optional(),
  reason: z.string().trim().max(500).optional(),
});

export async function GET() {
  return withPlatformAdmin(() => listCoupons());
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  return withPlatformAdmin(async (admin) => {
    const input = bodySchema.parse(body);
    return createCoupon(admin, {
      ...input,
      value: input.kind === "percent" ? input.value : Math.round(input.value),
      description: input.description ?? null,
      validUntil: input.validUntil ?? null,
      maxRedemptions: input.maxRedemptions ?? null,
      durationMonths: input.durationMonths ?? null,
      reason: input.reason || null,
    });
  });
}