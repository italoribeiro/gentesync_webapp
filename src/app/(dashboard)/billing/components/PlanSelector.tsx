"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/components/PlanSelector.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Billing
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Escolha do plano por vidas e botão de pagamento. O usuário escolhe livremente; a faixa de
 * funcionários declarada apenas marca um plano como "Sugerido". Havendo fatura em aberto do
 * plano escolhido, o botão reabre a fatura. Quem não é proprietário vê um aviso no lugar do
 * botão. O cartão é pago somente na página segura do Asaas, e a tela informa isso.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `view-card.tsx`, `status-pill.tsx`, `PlanOptionCard.tsx`
 * - Consumido por: `billing/page.tsx`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Substitui o cartão de plano único (`PlanCard`).
 * =========================================================================================
 */

import { CheckCircle2, CreditCard, ExternalLink, ShieldCheck, Sparkles } from "lucide-react";
import { ViewCard } from "@/components/view-card";
import { StatusPill } from "@/components/status-pill";
import { PlanOptionCard } from "./PlanOptionCard";
import {
  CARD_VIA_ASAAS_NOTICE,
  LIVES_EXPLANATION,
  livesLimitLabel,
} from "@/modules/billing/billing-labels";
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
  /** Há uma assinatura criada, aguardando o pagamento, do plano escolhido. */
  awaitingPayment: boolean;
  paying: boolean;
  onSelect: (code: string) => void;
  onCheckout: () => void;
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
  awaitingPayment,
  paying,
  onSelect,
  onCheckout,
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

        <div
          role="radiogroup"
          aria-label="Planos por vidas"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
        >
          {plans.map((plan) => (
            <PlanOptionCard
              key={plan.code}
              name={plan.name}
              maxLives={plan.maxLives}
              priceCents={plan.priceCents}
              checkoutEnabled={plan.checkoutEnabled}
              selected={plan.code === selectedCode}
              suggested={plan.code === suggestedCode}
              current={plan.code === currentCode}
              onSelect={() => onSelect(plan.code)}
            />
          ))}
        </div>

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
                disabled={paying || !selected}
                className="shrink-0 inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition"
              >
                {awaitingPayment ? (
                  <ExternalLink className="h-4 w-4" />
                ) : (
                  <CreditCard className="h-4 w-4" />
                )}
                {paying
                  ? "Aguarde..."
                  : awaitingPayment
                    ? "Abrir fatura em aberto"
                    : selected
                      ? `Assinar ${livesLimitLabel(selected.maxLives).toLowerCase()}`
                      : "Escolha um plano"}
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
