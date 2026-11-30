/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/overview/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Visão Geral)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * GET: indicadores da plataforma (receita, assinaturas, atrasos, divergências, webhooks com falha).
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
import { loadPlatformOverview } from "@/lib/admin/overview";

export async function GET() {
  return withPlatformAdmin(() => loadPlatformOverview());
}