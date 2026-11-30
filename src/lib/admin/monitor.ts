/**
 * =========================================================================================
 * ARQUIVO: src/lib/admin/monitor.ts
 * CAMADA:  Core / Administração (Controle do Asaas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Acompanhamento das tabelas de controle da integração com o Asaas, para todas as empresas:
 * - webhooks recebidos (`billing_events`), com destaque para os que falharam ao processar;
 * - chamadas que fizemos ao Asaas (`billing_provider_requests`), com destaque para erros;
 * - cobranças que pedem atenção no razão (`billing_expected_charges`): vencidas, divergentes,
 *   com valor diferente do esperado.
 * Somente leitura. Os payloads completos não são enviados à tela (só metadados).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `src/app/api/admin/monitor/route.ts`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { createAdminClient } from "@/lib/supabase/admin";

const LIMIT = 50;

/**
 * Dados do controle do Asaas.
 */
export async function loadBillingMonitor() {
  const client = createAdminClient();

  const [events, failedEvents, requests, failedRequests, charges, orgs] = await Promise.all([
    client
      .from("billing_events")
      .select("id, event_type, organization_id, received_at, processed_at, processing_error, external_event_id")
      .order("received_at", { ascending: false })
      .limit(LIMIT),
    client
      .from("billing_events")
      .select("id, event_type, organization_id, received_at, processed_at, processing_error, external_event_id")
      .not("processing_error", "is", null)
      .order("received_at", { ascending: false })
      .limit(LIMIT),
    client
      .from("billing_provider_requests")
      .select("id, organization_id, operation, http_method, endpoint, response_status, error_message, requested_at, duration_ms")
      .order("requested_at", { ascending: false })
      .limit(LIMIT),
    client
      .from("billing_provider_requests")
      .select("id, organization_id, operation, http_method, endpoint, response_status, error_message, requested_at, duration_ms")
      .not("error_message", "is", null)
      .order("requested_at", { ascending: false })
      .limit(LIMIT),
    client
      .from("billing_expected_charges")
      .select("id, organization_id, external_charge_id, reference_period, due_date, expected_amount_cents, received_amount_cents, status, notes")
      .or("status.in.(overdue,divergent),notes.like.VALOR_DIVERGENTE*")
      .order("due_date", { ascending: false })
      .limit(LIMIT),
    client.from("organizations").select("id, name"),
  ]);

  for (const result of [events, failedEvents, requests, failedRequests, charges, orgs]) {
    if (result.error) throw result.error;
  }

  const orgName = new Map((orgs.data ?? []).map((org) => [org.id as string, org.name as string]));
  const withOrg = <T extends { organization_id?: unknown }>(rows: T[] | null) =>
    (rows ?? []).map((row) => ({
      ...row,
      organization_name: row.organization_id ? orgName.get(row.organization_id as string) ?? null : null,
    }));

  return {
    events: withOrg(events.data),
    failedEvents: withOrg(failedEvents.data),
    requests: withOrg(requests.data),
    failedRequests: withOrg(failedRequests.data),
    attentionCharges: withOrg(charges.data),
  };
}

export type BillingMonitorData = Awaited<ReturnType<typeof loadBillingMonitor>>;
