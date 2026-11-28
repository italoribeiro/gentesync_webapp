/**
 * =========================================================================================
 * ARQUIVO: src/modules/billing/billing-labels.ts
 * CAMADA:  Domain / Presentation Rules (Textos e Tons da Tela de Cobrança)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Concentra, em dados (sem JSX), o que a tela `/billing` mostra para cada situação: título,
 * texto e tom do selo por estado de acesso ao módulo; mensagens de plano indisponível; rótulo e
 * tom de cada status de cobrança. Mantém a regra fora dos arquivos `.tsx` (que só apresentam).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/modules/billing/module-access.ts` (estados de acesso)
 * - Consumido por: `src/app/(dashboard)/billing/page.tsx` e `billing/components/*`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Extraído de `billing/page.tsx`.
 * =========================================================================================
 */

import type { ModuleAccessState } from "@/modules/billing/module-access";

/** Tom visual de um selo (traduzido para cores pelo widget `StatusPill`). */
export type PresentationTone = "success" | "warning" | "danger" | "info" | "neutral";

export interface AccessPresentation {
  title: string;
  text: string;
  tone: PresentationTone;
}

/** Título, texto e tom do selo para cada estado de acesso ao módulo. */
export const ACCESS_PRESENTATION: Record<ModuleAccessState, AccessPresentation> = {
  free_available: {
    title: "Carga gratuita disponível",
    text: "Você pode processar uma fatura completa, até o envio ao TOTVS RM, sem custo. Assine quando quiser continuar.",
    tone: "success",
  },
  free_in_progress: {
    title: "Carga gratuita em andamento",
    text: "Conclua o envio da fatura atual ao RM. Novas cargas exigem uma assinatura.",
    tone: "success",
  },
  free_consumed: {
    title: "Carga gratuita utilizada",
    text: "Assine um plano para importar e processar novas cargas. O histórico segue disponível para consulta.",
    tone: "warning",
  },
  subscribed: {
    title: "Assinatura ativa",
    text: "Todos os recursos do módulo estão liberados.",
    tone: "success",
  },
  past_due_grace: {
    title: "Pagamento em atraso",
    text: "Regularize o pagamento para evitar o bloqueio do módulo.",
    tone: "warning",
  },
  blocked: {
    title: "Módulo bloqueado",
    text: "A assinatura não está em vigor. Regularize o pagamento para voltar a operar.",
    tone: "warning",
  },
};

export type PlanProblem = "no_range" | "unknown_range" | "no_plan";

/** Mensagem para cada motivo de plano indisponível. */
export const PLAN_PROBLEM_TEXT: Record<PlanProblem, string> = {
  no_range: "A faixa de funcionários da empresa não foi informada no cadastro.",
  unknown_range: "A faixa de funcionários cadastrada não corresponde a nenhum plano.",
  no_plan: "Ainda não há plano disponível para a faixa de funcionários da empresa.",
};

export interface ChargePresentation {
  label: string;
  tone: PresentationTone;
}

/** Rótulo e tom para cada status de cobrança (`billing_expected_charges.status`). */
export const CHARGE_PRESENTATION: Record<string, ChargePresentation> = {
  expected: { label: "Aguardando pagamento", tone: "neutral" },
  confirmed: { label: "Pago", tone: "success" },
  overdue: { label: "Vencida", tone: "danger" },
  divergent: { label: "Divergente", tone: "warning" },
  canceled: { label: "Cancelada", tone: "neutral" },
  refunded: { label: "Estornada", tone: "info" },
};

/** Benefícios exibidos no cartão do plano. */
export const PLAN_FEATURES: readonly string[] = [
  "Saneamento e Data Quality de faturas",
  "Raio-X automático no TOTVS RM",
  "Gravação no Histórico de Saúde e Folha",
  "Cadastro de Operadores DP e Visualizadores",
];

/**
 * Presentation de um status de cobrança, com fallback para status desconhecidos.
 */
export function chargePresentation(status: string): ChargePresentation {
  return CHARGE_PRESENTATION[status] ?? { label: status, tone: "neutral" };
}
