/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/clients/[id]/courtesy/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Conceder ou Renovar Cortesia)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    30/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * POST { untilDate: "AAAA-MM-DD" (último dia coberto), planCode, reason? }: concede ou renova a
 * cortesia; com assinatura no Asaas, suspende a cobrança enquanto durar.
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
import { grantCourtesy } from "@/lib/admin/commercial";

const idSchema = z.string().uuid();
const bodySchema = z.object({
  untilDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  planCode: z.string().min(1),
  reason: z.string().trim().max(500).optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  return withPlatformAdmin(async (admin) => {
    const input = bodySchema.parse(body);
    return grantCourtesy(admin, idSchema.parse(id), { ...input, reason: input.reason || null });
  });
}