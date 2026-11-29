/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/asaas/client.ts
 * CAMADA:  Core / Infrastructure (Cliente HTTP do Asaas com Auditoria)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Único ponto de saída para o Asaas. Toda chamada é auditada em `billing_provider_requests`
 * (migration 004): a linha é gravada ANTES do envio (o que enviamos fica registrado mesmo se a
 * chamada falhar ou der timeout) e a resposta é preenchida uma única vez depois. Isso permite o
 * batimento de contas futuro. A chave de API nunca é gravada.
 * Todo o código específico do Asaas fica nesta pasta, para facilitar uma troca de provedor.
 * Somente servidor (usa `service_role` e a chave de API).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/supabase/admin.ts`, `src/modules/billing/asaas-mapping.ts`
 * - Consumido por: `customers.ts`, `subscriptions.ts`
 * - Tabela: `billing_provider_requests` (imutável após a resposta)
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do cliente HTTP auditado.
 * - [29/11/2026] v1.1.0: `auditResponse` para reduzir respostas volumosas na auditoria (QR Code Pix).
 * =========================================================================================
 */

import { randomUUID } from "crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  describeAsaasErrors,
  type AsaasErrorItem,
} from "@/modules/billing/asaas-mapping";

export const ASAAS_PROVIDER = "asaas";

const DEFAULT_TIMEOUT_MS = 20000;
const ALLOWED_HOSTS = ["api-sandbox.asaas.com", "api.asaas.com"];

/**
 * Configuração do Asaas lida do ambiente.
 */
export function getAsaasConfig(): { baseUrl: string; apiKey: string } {
  const rawUrl = process.env.ASAAS_API_URL?.trim();
  const apiKey = process.env.ASAAS_API_KEY?.trim();

  if (!rawUrl || !apiKey) {
    throw new Error("ASAAS_API_URL e ASAAS_API_KEY precisam estar configuradas no servidor.");
  }

  const url = new URL(rawUrl);
  if (!ALLOWED_HOSTS.includes(url.hostname)) {
    throw new Error(
      `ASAAS_API_URL inválida (${url.hostname}). Use https://api-sandbox.asaas.com ou https://api.asaas.com.`
    );
  }

  return { baseUrl: `${url.origin}/v3`, apiKey };
}

/**
 * Contexto de auditoria de uma chamada ao Asaas.
 */
export interface AsaasCallContext {
  organizationId: string;
  moduleSlug: string;
  /** Usuário que originou a chamada; 
ull em rotinas automáticas. */
  requestedBy: string | null;
}

/**
 * Descrição de uma chamada ao Asaas.
 */
export interface AsaasCall {
  /** Nome lógico da operação, ex.: `customer.create`. */
  operation: string;
  method: "GET" | "POST" | "PUT" | "DELETE";
  /** Caminho a partir de `/v3`, ex.: `/customers`. Pode incluir query string. */
  path: string;
  body?: unknown;
  timeoutMs?: number;
  /**
   * Reduz a resposta antes de gravar na auditoria (ex.: remover a imagem base64 do QR Code Pix).
   * A resposta devolvida a quem chamou não é alterada.
   */
  auditResponse?: (parsed: unknown) => unknown;
}

export interface AsaasResult<T> {
  data: T;
  /** Id da linha de auditoria (`billing_provider_requests.id`). */
  requestId: string;
  status: number;
}

/**
 * Erro devolvido pelo Asaas (HTTP não 2xx) ou falha de comunicação.
 */
export class AsaasError extends Error {
  constructor(
    message: string,
    public readonly status: number | null,
    public readonly requestId: string
  ) {
    super(message);
    this.name = "AsaasError";
  }
}

/**
 * Executa uma chamada ao Asaas com auditoria completa.
 *
 * @throws {AsaasError} em respostas não 2xx, timeout ou falha de rede
 */
export async function asaasRequest<T>(
  ctx: AsaasCallContext,
  call: AsaasCall
): Promise<AsaasResult<T>> {
  const { baseUrl, apiKey } = getAsaasConfig();
  const admin = createAdminClient();
  const requestId = randomUUID();

  // 1. Registra o que será enviado ANTES de enviar.
  const { error: insertError } = await admin.from("billing_provider_requests").insert({
    id: requestId,
    organization_id: ctx.organizationId,
    module_slug: ctx.moduleSlug,
    provider: ASAAS_PROVIDER,
    operation: call.operation,
    http_method: call.method,
    endpoint: call.path,
    idempotency_key: requestId,
    request_payload: call.body ?? null,
    requested_by: ctx.requestedBy,
  });

  if (insertError) {
    throw new Error(`Falha ao registrar a auditoria da chamada ao provedor: ${insertError.message}`);
  }

  // 2. Envia.
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), call.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  let status: number | null = null;
  let parsed: unknown = null;
  let failure: string | null = null;

  try {
    const response = await fetch(`${baseUrl}${call.path}`, {
      method: call.method,
      headers: {
        access_token: apiKey,
        "Content-Type": "application/json",
        "User-Agent": "GenteSync/1.0",
      },
      body: call.body !== undefined ? JSON.stringify(call.body) : undefined,
      signal: controller.signal,
      cache: "no-store",
    });

    status = response.status;
    const text = await response.text();

    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = { raw: text.slice(0, 2000) };
    }

    if (!response.ok) {
      failure = describeAsaasErrors((parsed as { errors?: AsaasErrorItem[] } | null)?.errors);
    }
  } catch (error) {
    failure =
      error instanceof Error && error.name === "AbortError"
        ? "Tempo esgotado ao comunicar com o provedor de pagamento."
        : `Falha de comunicação com o provedor de pagamento: ${
            error instanceof Error ? error.message : String(error)
          }`;
  } finally {
    clearTimeout(timer);
  }

  // 3. Preenche a resposta (uma única vez; depois disso a linha é imutável).
  const externalRef =
    parsed && typeof parsed === "object" && typeof (parsed as { id?: unknown }).id === "string"
      ? ((parsed as { id: string }).id)
      : null;

  const { error: updateError } = await admin
    .from("billing_provider_requests")
    .update({
      response_status: status,
      response_payload: call.auditResponse && !failure ? call.auditResponse(parsed) : parsed,
      responded_at: new Date().toISOString(),
      duration_ms: Date.now() - startedAt,
      error_message: failure,
      external_ref: externalRef,
    })
    .eq("id", requestId);

  if (updateError) {
    console.error("[GenteSync][Asaas] Falha ao gravar a resposta na auditoria:", updateError);
  }

  if (failure) {
    throw new AsaasError(failure, status, requestId);
  }

  return { data: parsed as T, requestId, status: status as number };
}
