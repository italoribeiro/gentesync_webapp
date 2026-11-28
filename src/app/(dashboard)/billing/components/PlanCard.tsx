"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/components/PlanCard.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Billing
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Cartão do plano do módulo: nome, faixa de funcionários, preço mensal (ou "sob consulta"),
 * benefícios e o botão de pagamento. Somente apresentação: o plano, o preço e se o usuário pode
 * pagar são decididos por quem usa o componente; o clique é devolvido por `onCheckout`.
 * - Mostra "Assinar e pagar" ou, havendo fatura em aberto, "Abrir fatura em aberto".
 * - Quem não é o proprietário vê um aviso no lugar do botão.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/components/view-card.tsx`, `status-pill.tsx`
 * - Consumido por: `billing/page.tsx`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Extraído de `billing/page.tsx`.
 * =========================================================================================
 */

import { CheckCircle2, CreditCard, ExternalLink, ShieldCheck, Sparkles } from "lucide-react";
import { ViewCard } from "@/components/view-card";
import { StatusPill } from "@/components/status-pill";
import { formatCurrencyFromCents } from "@/services/dashboard.service";

interface PlanCardProps {
  /** Nome do plano (nulo quando a empresa não tem plano definido). */
  planName: string | null;
  rangeLabel: string | null;
  priceCents: number | null;
  /** false = plano "sob consulta" (sem checkout). */
  checkoutEnabled: boolean;
  /** Motivo de o plano estar indisponível, já em texto. */
  problemText: string | null;
  features: readonly string[];
  /** Texto de apoio ao lado do botão. */
  hint: string;
  /** Mostra o botão de pagamento (módulo ainda sem assinatura em vigor e plano com checkout). */
  showPayButton: boolean;
  canManageBilling: boolean;
  /** Há uma assinatura criada aguardando o pagamento. */
  awaitingPayment: boolean;
  paying: boolean;
  onCheckout: () => void;
}

export function PlanCard({
  planName,
  rangeLabel,
  priceCents,
  checkoutEnabled,
  problemText,
  features,
  hint,
  showPayButton,
  canManageBilling,
  awaitingPayment,
  paying,
  onCheckout,
}: PlanCardProps) {
  return (
    <ViewCard
      padding="lg"
      title={planName ?? "GenteSync · Módulo Coparticipação"}
      description={
        rangeLabel
          ? `Plano definido pela faixa: ${rangeLabel}`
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
        {checkoutEnabled && priceCents !== null && (
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900">
              {formatCurrencyFromCents(priceCents)}
            </span>
            <span className="text-sm text-slate-500">/ mês</span>
          </div>
        )}

        {planName && !checkoutEnabled && (
          <p className="text-sm text-slate-700">
            O plano da sua faixa de funcionários é <strong>sob consulta</strong>. Entre em contato com o
            comercial para contratar.
          </p>
        )}

        {problemText && <p className="text-sm text-amber-800">{problemText}</p>}

        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-700">
          {features.map((item) => (
            <li key={item} className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <div className="pt-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <p className="text-xs text-slate-500">{hint}</p>

          {showPayButton &&
            (canManageBilling ? (
              <button
                type="button"
                onClick={onCheckout}
                disabled={paying}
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
                    : "Assinar e pagar"}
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
