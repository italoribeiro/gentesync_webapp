/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/clients/[id]/sync/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Conferir com o Asaas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * POST: confere agora a assinatura da empresa com o Asaas (auditado).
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
import { syncClientAsAdmin } from "@/lib/admin/clients";

const idSchema = z.string().uuid();

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return withPlatformAdmin((admin) => syncClientAsAdmin(admin, idSchema.parse(id)));
}