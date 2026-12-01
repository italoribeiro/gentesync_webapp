/**
 * =========================================================================================
 * ARQUIVO: src/modules/billing/module-access.ts
 * CAMADA:  Domain / Business Rules (Acesso por Módulo: Assinatura + Carga Grátis)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Decide, por organização e por módulo, o que o usuário pode fazer, a partir de um retrato
 * (`ModuleSubscriptionSnapshot`) da tabela `module_subscriptions`. Função pura, sem I/O.
 *
 * Estados de acesso:
 * - `free_available`:   nenhuma carga grátis reservada. Tudo liberado, sem cadeado.
 * - `free_in_progress`: a carga grátis foi reservada para UMA execução (`freeRunId`), na
 *                       primeira gravação no RM. Somente essa execução continua operável;
 *                       novas cargas exigem plano.
 * - `free_consumed`:    carga grátis concluída e sem plano. Cadeado, somente leitura.
 * - `subscribed`:       assinatura ativa (ou cancelada com período pago em curso).
 * - `past_due_grace`:   vencida, ainda dentro dos dias de carência. Tudo liberado.
 * - `blocked`:          vencida além da carência, ou cancelada e expirada. Cadeado.
 *
 * Em `free_consumed` e `blocked` o Dashboard, o Histórico e o Billing permanecem em leitura,
 * e Conexão RM e Equipe seguem livres (não dependem do módulo).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por:
 *     - `src/lib/subscription-guard.ts` (carrega o retrato e aplica nas rotas/telas)
 *     - `src/modules/billing/entitlements.ts` (matriz de permissões do usuário)
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação da regra de acesso por módulo com carga grátis.
 * - [28/11/2026] v1.0.1: `now` e `graceDays` obrigatórios (evita `new Date()` implícito no render).
 * - [30/11/2026] v1.1.0: Cortesia (`courtesyUntil`) libera o módulo enquanto durar.
 * =========================================================================================
 */

/** Slugs de módulos de negócio (devem coincidir com `module_subscriptions.module_slug`). */
export const MODULE_SLUGS = {
  COPARTICIPACAO: "coparticipacao",
} as const;

/** Slug do agente Unimed em `agent_runs.agent_slug`. */
export const UNIMED_AGENT_SLUG = "unimed-copart";

/** Carência padrão quando `billing_settings.grace_days_past_due` não estiver disponível. */
export const DEFAULT_GRACE_DAYS = 5;

export type ModuleSubscriptionStatus =
  | "inactive"
  | "pending"
  | "active"
  | "past_due"
  | "canceled";

/**
 * Retrato da assinatura de um módulo (colunas relevantes de `module_subscriptions`).
 */
export interface ModuleSubscriptionSnapshot {
  status: ModuleSubscriptionStatus;
  pastDueSince: string | null;
  currentPeriodEnd: string | null;
  freeRunId: string | null;
  freeLoadCompletedAt: string | null;
  /** Cortesia (acesso sem cobrança) até este instante, exclusivo. Opcional: ausente = sem cortesia. */
  courtesyUntil?: string | null;
}

export type ModuleAccessState =
  | "free_available"
  | "free_in_progress"
  | "free_consumed"
  | "subscribed"
  | "past_due_grace"
  | "blocked";

/**
 * Resultado da avaliação de acesso a um módulo.
 */
export interface ModuleAccess {
  state: ModuleAccessState;
  /** Execução dona da carga grátis (somente em `free_in_progress` e `free_consumed`). */
  freeRunId: string | null;
  /** true quando o módulo deve exibir cadeado e bloquear a operação de agentes. */
  isLocked: boolean;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/**
 * Avalia o acesso a um módulo.
 *
 * @param subscription Retrato da assinatura; `null` quando a organização não possui linha
 * @param graceDays Dias de carência após o vencimento
 * @param now Instante de referência. Obrigatório (sem `new Date()` padrão) porque, com Cache
 *   Components, ler a hora durante o render exige `await io()` no chamador.
 */
export function evaluateModuleAccess(
  subscription: ModuleSubscriptionSnapshot | null,
  graceDays: number,
  now: Date
): ModuleAccess {
  const freeRunId = subscription?.freeRunId ?? null;

  // Cortesia concedida pelo painel: liberado enquanto durar, qualquer que seja a situação da cobrança.
  if (subscription?.courtesyUntil && new Date(subscription.courtesyUntil).getTime() > now.getTime()) {
    return { state: "subscribed", freeRunId, isLocked: false };
  }

  if (subscription?.status === "active") {
    return { state: "subscribed", freeRunId, isLocked: false };
  }

  if (subscription?.status === "past_due") {
    const since = subscription.pastDueSince
      ? new Date(subscription.pastDueSince).getTime()
      : null;
    const withinGrace =
      since !== null && now.getTime() - since <= graceDays * MS_PER_DAY;

    return withinGrace
      ? { state: "past_due_grace", freeRunId, isLocked: false }
      : { state: "blocked", freeRunId, isLocked: true };
  }

  if (subscription?.status === "canceled") {
    const end = subscription.currentPeriodEnd
      ? new Date(subscription.currentPeriodEnd).getTime()
      : null;

    return end !== null && end > now.getTime()
      ? { state: "subscribed", freeRunId, isLocked: false }
      : { state: "blocked", freeRunId, isLocked: true };
  }

  // 'inactive', 'pending' ou sem linha: vale a regra da carga grátis.
  if (!freeRunId) {
    return { state: "free_available", freeRunId: null, isLocked: false };
  }

  if (!subscription?.freeLoadCompletedAt) {
    return { state: "free_in_progress", freeRunId, isLocked: false };
  }

  return { state: "free_consumed", freeRunId, isLocked: true };
}

/**
 * Indica se é permitido importar uma nova planilha (criar uma nova carga).
 */
export function canUploadNewRun(access: ModuleAccess): boolean {
  return (
    access.state === "free_available" ||
    access.state === "subscribed" ||
    access.state === "past_due_grace"
  );
}

/**
 * Indica se é permitido operar (auditar, enviar ao RM, reverter) a execução informada.
 *
 * @param access Resultado de `evaluateModuleAccess`
 * @param runId Id da execução em `agent_runs`
 */
export function canOperateRun(access: ModuleAccess, runId: string): boolean {
  switch (access.state) {
    case "free_available":
    case "subscribed":
    case "past_due_grace":
      return true;
    case "free_in_progress":
      return access.freeRunId === runId;
    default:
      return false;
  }
}

/**
 * Indica se uma gravação no RM por esta execução deve reservar a carga grátis.
 */
export function shouldClaimFreeLoad(access: ModuleAccess): boolean {
  return access.state === "free_available";
}

/**
 * Mensagem ao usuário para cada motivo de bloqueio.
 */
export function describeBlock(access: ModuleAccess, kind: "upload" | "run"): string {
  if (access.state === "free_in_progress") {
    return kind === "upload"
      ? "Sua carga gratuita já está em andamento. Conclua o envio dela ao RM ou assine um plano para importar novas cargas."
      : "Sua carga gratuita está reservada para outra fatura. Conclua aquela carga ou assine um plano para operar esta.";
  }

  return "A carga gratuita deste módulo já foi utilizada. Assine um plano para continuar operando.";
}
