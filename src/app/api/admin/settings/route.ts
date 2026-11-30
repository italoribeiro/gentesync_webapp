/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/settings/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Parâmetros)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * GET: parâmetros editáveis. PATCH { key, value, reason? }: altera um parâmetro (auditado).
 * Exige administrador da plataforma com MFA (`withPlatformAdmin`).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/admin/*`
 * - Consumido por: `src/services/admin.service.ts`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */
import { z } from "zod";
import { withPlatformAdmin } from "@/lib/admin/route";
import { listPlatformSettings, updatePlatformSetting } from "@/lib/admin/settings";

const patchSchema = z.object({
  key: z.string().min(1),
  value: z.number().int(),
  reason: z.string().trim().max(500).optional(),
});

export async function GET() {
  return withPlatformAdmin(() => listPlatformSettings());
}

export async function PATCH(request: Request) {
  const body = await request.json().catch(() => null);
  return withPlatformAdmin(async (admin) => {
    const { key, value, reason } = patchSchema.parse(body);
    return updatePlatformSetting(admin, key, value, reason || null);
  });
}