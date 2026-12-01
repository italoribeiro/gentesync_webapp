/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/clients/[id]/plans/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Planos Privados do Cliente)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * POST { code, assigned }: libera (ou retira) um plano privado para a empresa.
 * Exige administrador da plataforma com MFA (`withPlatformAdmin`). Alterações auditadas.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/admin/plans.ts`
 * - Consumido por: `src/services/admin.service.ts`
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */
import { z } from "zod";
import { withPlatformAdmin } from "@/lib/admin/route";
import { setPlanAssignment } from "@/lib/admin/plans";

const idSchema = z.string().uuid();
const bodySchema = z.object({ code: z.string().min(1), assigned: z.boolean() });

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const body = await request.json().catch(() => null);
  return withPlatformAdmin(async (admin) => {
    const { code, assigned } = bodySchema.parse(body);
    await setPlanAssignment(admin, idSchema.parse(id), code, assigned);
    return { assigned };
  });
}