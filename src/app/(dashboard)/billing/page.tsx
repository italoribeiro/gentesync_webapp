"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/page.tsx
 * CAMADA:  Presentation / Assinatura & Pagamento (orquestração)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  4.3.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Orquestra a tela de cobrança do módulo Coparticipação: carrega o resumo, dispara o checkout
 * (abre a fatura hospedada do Asaas) e acompanha sozinha o pagamento pendente. Somente o
 * `owner` pode assinar. A interface é composta por widgets reutilizáveis (`PageHeader`,
 * `StatusPill`, `AlertBanner`, `PlanSelector`, `PaymentPanel`, `ChargesTable`); os textos e tons ficam em
 * `modules/billing/billing-labels.ts` e o acompanhamento em `use-payment-watch.ts`.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação da tela visual de assinatura e desbloqueio de módulos.
 * - [28/11/2026] v2.0.0: Integração com o checkout (Asaas), estado de acesso e cobranças.
 * - [28/11/2026] v2.1.0: Acompanhamento automático do pagamento pendente (sem etapa manual).
 * - [28/11/2026] v3.0.0: Refatorada em widgets reutilizáveis; regra de texto em `.ts` e hook
 *   `usePaymentWatch`.
 * - [28/11/2026] v4.0.0: Escolha do plano por vidas (`PlanSelector`); checkout recebe o plano.
 * - [29/11/2026] v4.1.0: Pagamento no site (`PaymentPanel`: Pix e boleto; cartão no Asaas).
 * - [30/11/2026] v4.2.0: Avisos de cortesia e desconto; sem painel de pagamento durante a cortesia.
 * - [01/12/2026] v4.3.0: Cupom na primeira assinatura (`CouponField`); links `?plano=` e `?cupom=`.
 * =========================================================================================
 */

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Lock } from "lucide-react";
import { AlertBanner } from "@/components/alert-banner";
import { PageHeader } from "@/components/page-header";
import { StatusPill } from "@/components/status-pill";
import { ChargesTable } from "./components/ChargesTable";
import { PaymentPanel } from "./components/PaymentPanel";
import { PlanSelector } from "./components/PlanSelector";
import { usePaymentWatch } from "./use-payment-watch";
import {
  ACCESS_PRESENTATION,
  courtesyNotice,
  discountNotice,
  PLAN_FEATURES,
} from "@/modules/billing/billing-labels";
import {
  fetchBillingSummary,
  previewCouponCode,
  requestCheckout,
  type BillingSummary,
  type CouponPreview,
} from "@/services/billing.service";
import { CouponField } from "./components/CouponField";

export default function BillingPage() {
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const searchParams = useSearchParams();
  // Links de divulgação: `?plano=<código>` pré-seleciona o plano; `?cupom=<código>` preenche o cupom.
  const [chosenCode, setChosenCode] = useState<string | null>(() => searchParams.get("plano"));
  const [couponInput, setCouponInput] = useState(() => (searchParams.get("cupom") ?? "").toUpperCase());
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null);
  const [couponPreview, setCouponPreview] = useState<CouponPreview | null>(null);
  const [checkingCoupon, setCheckingCoupon] = useState(false);
  /** Incrementado a cada checkout, para o painel de pagamento recarregar a fatura. */
  const [checkoutCount, setCheckoutCount] = useState(0);

  useEffect(() => {
    fetchBillingSummary()
      .then(setSummary)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  // Acompanhamento automático: enquanto o pagamento está pendente (ou em atraso), a tela confere
  // com o provedor e libera o módulo assim que o pagamento é confirmado.
  const subscriptionStatus = summary?.subscription?.status;
  const watchPayment =
    Boolean(summary?.canManageBilling) &&
    Boolean(summary?.subscription?.hasProviderSubscription) &&
    (subscriptionStatus === "pending" || subscriptionStatus === "past_due");

  usePaymentWatch(watchPayment, (fresh, subscriptionChanged) => {
    setSummary(fresh);
    if (subscriptionChanged && fresh.subscription?.status === "active") {
      setNotice("Pagamento confirmado! O módulo foi liberado.");
    }
  });

  // Plano escolhido: a escolha do usuário; senão o plano atual, o sugerido ou o primeiro disponível.
  const selectedCode =
    chosenCode ??
    summary?.currentPlanCode ??
    summary?.suggestedPlanCode ??
    summary?.plans.find((plan) => plan.checkoutEnabled)?.code ??
    null;

  /**
   * Cria (ou retoma) a assinatura do plano escolhido. O pagamento é feito no painel "Pagar fatura"
   * (Pix e boleto no site; cartão na página do Asaas).
   */
  /** Troca de plano: o cupom precisa ser conferido de novo para o plano novo. */
  function handleSelectPlan(code: string) {
    setChosenCode(code);
    setAppliedCoupon(null);
    setCouponPreview(null);
  }

  async function handleApplyCoupon() {
    if (!selectedCode || !couponInput.trim()) return;
    setCheckingCoupon(true);
    try {
      const preview = await previewCouponCode(selectedCode, couponInput.trim());
      setCouponPreview(preview);
      setAppliedCoupon(preview.valid ? couponInput.trim() : null);
    } catch (err) {
      setCouponPreview({ valid: false, message: err instanceof Error ? err.message : "Falha ao conferir o cupom.", firstChargeCents: null, offerLabel: null });
      setAppliedCoupon(null);
    } finally {
      setCheckingCoupon(false);
    }
  }

  async function handleCheckout() {
    if (!selectedCode) return;
    setPaying(true);
    setError(null);
    setNotice(null);

    try {
      const result = await requestCheckout(selectedCode, appliedCoupon);
      setNotice(
        result.reused
          ? "Você já possui uma fatura em aberto deste plano. Pague pelo painel abaixo."
          : "Assinatura criada. Escolha como pagar no painel abaixo."
      );
      setSummary(await fetchBillingSummary());
      setCheckoutCount((count) => count + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao iniciar o pagamento.");
    } finally {
      setPaying(false);
    }
  }

  if (loading) {
    return <div className="text-sm text-slate-500">Carregando dados de cobrança...</div>;
  }

  if (!summary) {
    return (
      <div className="max-w-4xl">
        <AlertBanner variant="error">
          {error ?? "Não foi possível carregar a cobrança."}
        </AlertBanner>
      </div>
    );
  }

  const presentation = ACCESS_PRESENTATION[summary.access.state];
  const isActive =
    summary.access.state === "subscribed" || summary.access.state === "past_due_grace";
  const awaitingPayment =
    summary.subscription?.status === "pending" &&
    summary.subscription.hasProviderSubscription &&
    selectedCode === summary.currentPlanCode;
  // Painel de pagamento: fatura em aberto do plano escolhido, ou assinatura em atraso.
  const inCourtesy = Boolean(summary.courtesyUntil);
  const showPaymentPanel =
    !inCourtesy && watchPayment && (awaitingPayment || summary.subscription?.status === "past_due");

  const hint = isActive
    ? "Sua assinatura está em vigor."
    : awaitingPayment
      ? "Fatura em aberto: pague pelo painel acima. Esta página acompanha o pagamento e libera o módulo assim que for confirmado."
      : "Escolha o plano e pague por Pix, boleto ou cartão.";

  return (
    <div className="max-w-4xl space-y-8">
      <PageHeader
        eyebrow={
          <StatusPill
            tone={presentation.tone}
            icon={summary.access.isLocked ? Lock : CheckCircle2}
          >
            {presentation.title}
          </StatusPill>
        }
        title="Assinatura GenteSync"
        description={presentation.text}
      />

      {error && <AlertBanner variant="error">{error}</AlertBanner>}
      {notice && <AlertBanner variant="success">{notice}</AlertBanner>}
      {summary.courtesyUntil && (
        <AlertBanner variant="info" title="Cortesia">
          {courtesyNotice(summary.courtesyUntil)}
        </AlertBanner>
      )}
      {summary.discount && (
        <AlertBanner variant="info" title="Desconto">
          {discountNotice(summary.discount)}
        </AlertBanner>
      )}

      {showPaymentPanel && (
        <PaymentPanel key={`${summary.currentPlanCode ?? ""}|${checkoutCount}`} />
      )}

      <PlanSelector
        plans={summary.plans}
        selectedCode={selectedCode}
        suggestedCode={summary.suggestedPlanCode}
        currentCode={summary.currentPlanCode}
        rangeLabel={summary.rangeLabel}
        features={PLAN_FEATURES}
        hint={hint}
        showPayButton={!isActive && !awaitingPayment}
        canManageBilling={summary.canManageBilling}
        paying={paying}
        onSelect={handleSelectPlan}
        extra={
          summary.couponEligible && summary.canManageBilling && !isActive ? (
            <CouponField
              value={couponInput}
              onChange={(value) => {
                setCouponInput(value);
                setCouponPreview(null);
              }}
              onApply={handleApplyCoupon}
              onClear={() => {
                setAppliedCoupon(null);
                setCouponPreview(null);
                setCouponInput("");
              }}
              checking={checkingCoupon}
              appliedCode={appliedCoupon}
              preview={couponPreview}
            />
          ) : null
        }
        onCheckout={handleCheckout}
      />

      {summary.charges.length > 0 && <ChargesTable charges={summary.charges} />}
    </div>
  );
}
