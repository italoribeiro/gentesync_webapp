/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/coupons/[id]/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Cupom)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * PATCH { isActive }: pausa ou reativa. DELETE: exclui (só cupom nunca usado).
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
import { deleteCoupon, setCouponActive } from "@/lib/admin/coupons";

const idSchema = z.string().uuid();
const bodySchema = z.object({ isActive: z.boolean() });

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  return withPlatformAdmin(async (admin) => {
    const { isActive } = bodySchema.parse(body);
    await setCouponActive(admin, idSchema.parse(id), isActive);
    return { isActive };
  });
}

export async function DELETE(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return withPlatformAdmin(async (admin) => {
    await deleteCoupon(admin, idSchema.parse(id));
    return { deleted: true };
  });
}