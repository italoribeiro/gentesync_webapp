"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/components/PlanSelector.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Billing
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  2.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Escolha do plano por vidas e botão de pagamento. O usuário escolhe livremente; a faixa de
 * funcionários declarada apenas marca um plano como "Sugerido". Quem não é proprietário vê um aviso no lugar do
 * botão. Com fatura em aberto do plano escolhido, o botão some (o pagamento fica no painel
 * "Pagar fatura"). O cartão é pago somente na página segura do Asaas, e a tela informa isso.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `view-card.tsx`, `status-pill.tsx`, `components/plans/plan-grid.tsx`
 * - Consumido por: `billing/page.tsx`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Substitui o cartão de plano único (`PlanCard`).
 * - [29/11/2026] v1.1.0: Sem o botão "Abrir fatura" (pagamento no `PaymentPanel`).
 * - [01/12/2026] v2.0.0: Cartões da vitrine compartilhada (`PlanGrid`), com oferta de campanha.
 * - [01/12/2026] v2.1.0: Modo troca de plano (`changeMode`).
 * =========================================================================================
 */

import type { ReactNode } from "react";
import { CheckCircle2, CreditCard, ShieldCheck, Sparkles } from "lucide-react";
import { ViewCard } from "@/components/view-card";
import { StatusPill } from "@/components/status-pill";
import { PlanGrid } from "@/components/plans/plan-grid";
import { CARD_VIA_ASAAS_NOTICE, LIVES_EXPLANATION } from "@/modules/billing/billing-labels";
import type { BillingPlanOption } from "@/services/billing.service";

interface PlanSelectorProps {
  plans: BillingPlanOption[];
  selectedCode: string | null;
  suggestedCode: string | null;
  currentCode: string | null;
  rangeLabel: string | null;
  features: readonly string[];
  /** Texto de apoio ao lado do botão. */
  hint: string;
  /** Mostra o botão de pagamento (módulo ainda sem assinatura em vigor). */
  showPayButton: boolean;
  canManageBilling: boolean;
  paying: boolean;
  onSelect: (code: string) => void;
  onCheckout: () => void;
  /** Conteúdo extra antes do botão (ex.: campo de cupom). */
  extra?: ReactNode;
  /** Assinatura em vigor: o botão troca o plano em vez de assinar. */
  changeMode?: boolean;
}

export function PlanSelector({
  plans,
  selectedCode,
  suggestedCode,
  currentCode,
  rangeLabel,
  features,
  hint,
  showPayButton,
  canManageBilling,
  paying,
  onSelect,
  onCheckout,
  extra,
  changeMode = false,
}: PlanSelectorProps) {
  const selected = plans.find((plan) => plan.code === selectedCode) ?? null;
  const hasConsultPlan = plans.some((plan) => !plan.checkoutEnabled);

  return (
    <ViewCard
      padding="lg"
      title="Escolha o plano do módulo Coparticipação"
      description={
        rangeLabel
          ? `Sua empresa declarou a faixa ${rangeLabel}. Você pode escolher qualquer plano.`
          : "Integração nativa TOTVS RM, auditoria automática e gestão de usuários."
      }
      icon={
        <div className="h-12 w-12 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
          <Sparkles className="h-6 w-6" />
        </div>
      }
      headerRight={
        <StatusPill tone="neutral" icon={ShieldCheck}>
          Pagamento seguro via Asaas
        </StatusPill>
      }
    >
      <div className="space-y-6">
        <p className="text-xs text-slate-500">{LIVES_EXPLANATION}</p>

        <PlanGrid
          plans={plans}
          mode="select"
          selectedCode={selectedCode}
          onSelect={onSelect}
          badges={Object.fromEntries(
            plans.map((plan) => [
              plan.code,
              [
                ...(plan.code === currentCode ? [{ label: "Plano atual", tone: "success" as const }] : []),
                ...(plan.code === suggestedCode && plan.code !== currentCode
                  ? [{ label: "Sugerido", tone: "info" as const }]
                  : []),
              ],
            ])
          )}
        />

        {hasConsultPlan && (
          <p className="text-xs text-slate-500">
            Precisa de mais vidas? Fale com o comercial para um plano sob medida.
          </p>
        )}

        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-700">
          {features.map((item) => (
            <li key={item} className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        {extra}

        <div className="pt-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs text-slate-500">{hint}</p>
            <p className="text-xs text-slate-500">{CARD_VIA_ASAAS_NOTICE}</p>
          </div>

          {showPayButton &&
            (canManageBilling ? (
              <button
                type="button"
                onClick={onCheckout}
                disabled={paying || !selected || (changeMode && selected.code === currentCode)}
                className="shrink-0 inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition"
              >
                <CreditCard className="h-4 w-4" />
                {paying
                  ? "Aguarde..."
                  : !selected
                    ? "Escolha um plano"
                    : changeMode
                      ? selected.code === currentCode
                        ? "Este é o seu plano"
                        : `Trocar para ${selected.name}`
                      : `Assinar ${selected.name}`}
              </button>
            ) : (
              <span className="text-xs text-slate-500">
                Somente o proprietário da conta pode assinar.
              </span>
            ))}
        </div>
      </div>
    </ViewCard>
  );
}
