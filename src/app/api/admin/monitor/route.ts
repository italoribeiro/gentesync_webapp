/**
 * =========================================================================================
 * ARQUIVO: src/app/api/admin/monitor/route.ts
 * CAMADA:  API Route Handler (Painel de Administração: Controle do Asaas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * GET: webhooks recebidos, chamadas ao Asaas e cobranças que pedem atenção (somente leitura).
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
import { loadBillingMonitor } from "@/lib/admin/monitor";

export async function GET() {
  return withPlatformAdmin(() => loadBillingMonitor());
}