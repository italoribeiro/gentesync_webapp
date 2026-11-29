/**
 * =========================================================================================
 * ARQUIVO: src/modules/billing/asaas-mapping.ts
 * CAMADA:  Domain / Business Rules (Mapeamento GenteSync <-> Asaas)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Funções puras (sem I/O) usadas na integração com o Asaas:
 * - Referências externas com prefixo próprio (`gentesync:`), porque a conta Asaas pode ser
 *   compartilhada com outros produtos e nunca devemos casar clientes de terceiros.
 * - Conversão de centavos para reais, data de vencimento no fuso de São Paulo e competência.
 * - Normalização de telefone e CEP (somente dígitos) e leitura das mensagens de erro do Asaas.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `src/lib/billing/asaas/*` e `src/lib/billing/checkout.ts`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do mapeamento puro para o Asaas.
 * - [28/11/2026] v1.1.0: `addDaysToDate` (vencimento em D+3).
 * =========================================================================================
 */

/** Nome do grupo de clientes no Asaas (recurso nativo `groupName`). */
export const ASAAS_CUSTOMER_GROUP = "GenteSync";

/** Referência externa do cliente Asaas = organização GenteSync. */
export function customerExternalReference(organizationId: string): string {
  return `gentesync:org:${organizationId}`;
}

/** Referência externa da assinatura Asaas = linha de `module_subscriptions`. */
export function subscriptionExternalReference(subscriptionId: string): string {
  return `gentesync:sub:${subscriptionId}`;
}

/** Converte centavos inteiros em reais (valor numérico aceito pelo Asaas). */
export function centsToReais(cents: number): number {
  return Math.round(cents) / 100;
}

/** Converte reais (valor numérico do Asaas) em centavos inteiros. */
export function reaisToCents(reais: number): number {
  return Math.round(reais * 100);
}

/**
 * Data civil (AAAA-MM-DD) no fuso de São Paulo, formato exigido pelo Asaas em `nextDueDate`.
 */
export function dateInSaoPaulo(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/**
 * Soma dias a uma data AAAA-MM-DD (aritmética em UTC, sem efeito de horário de verão).
 */
export function addDaysToDate(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** Competência (AAAA-MM) a partir de uma data de vencimento AAAA-MM-DD. */
export function referencePeriodOf(dueDate: string): string {
  return dueDate.slice(0, 7);
}

/** Mantém apenas dígitos; devolve `undefined` quando vazio. */
export function onlyDigits(value: string | null | undefined): string | undefined {
  const digits = (value ?? "").replace(/\D/g, "");
  return digits.length > 0 ? digits : undefined;
}

/** Item de erro devolvido pelo Asaas (`errors[]`). */
export interface AsaasErrorItem {
  code?: string;
  description?: string;
}

/** Junta as descrições de erro do Asaas em uma única mensagem legível. */
export function describeAsaasErrors(
  errors: AsaasErrorItem[] | undefined | null,
  fallback = "O provedor de pagamento recusou a operação."
): string {
  const messages = (errors ?? [])
    .map((item) => item.description?.trim())
    .filter((text): text is string => Boolean(text));

  return messages.length > 0 ? messages.join(" ") : fallback;
}
