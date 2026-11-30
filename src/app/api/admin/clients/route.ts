/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/clients/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Clientes)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * GET ?q=: lista de empresas (filtro por nome ou CNPJ).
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
import { withPlatformAdmin } from "@/lib/admin/route";
import { listClients } from "@/lib/admin/clients";

export async function GET(request: Request) {
  const search = new URL(request.url).searchParams.get("q");
  return withPlatformAdmin(() => listClients(search));
}