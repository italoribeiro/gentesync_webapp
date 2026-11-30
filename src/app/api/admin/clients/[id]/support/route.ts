/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/clients/[id]/support/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Entrar no Sistema do Cliente)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    30/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * POST: entra (ou renova por mais 2 horas) no sistema da empresa como proprietário, em modo
 * suporte, e grava o cookie da empresa ativa. A tela segue para `/dashboard`. Auditado.
 * Exige administrador com MFA (`withPlatformAdmin`).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/admin/support.ts`
 * - Consumido por: `src/services/admin.service.ts`
 *
 * CHANGELOG:
 * - [30/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { z } from "zod";
import { withPlatformAdmin } from "@/lib/admin/route";
import { enterSupportMode } from "@/lib/admin/support";

const idSchema = z.string().uuid();

export async function POST(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return withPlatformAdmin((admin) => enterSupportMode(admin, idSchema.parse(id)));
}
