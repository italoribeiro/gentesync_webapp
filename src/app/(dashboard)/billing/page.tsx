"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/page.tsx
 * CAMADA:  Presentation / Assinatura & Pagamento (orquestração)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  5.2.0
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
 * - [01/12/2026] v5.0.0: Troca de plano (`PlanChangeConfirm`), downgrade agendado, diferença em aberto,
 *   cancelamento (`CancelSubscriptionCard`) e reativação.
 * - [02/12/2026] v5.1.0: Card "Seu plano" (`CurrentPlanCard`): vidas do ciclo, "Alterar plano" e atalho de upgrade.
 * - [03/12/2026] v5.2.0: Assinatura manual (ativada pela equipe): sem troca nem cancelamento pelo site; aviso no lugar.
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
  cancelScheduledPlanChange,
  cancelSubscription,
  fetchBillingSummary,
  previewCouponCode,
  previewPlanChange,
  reactivateSubscription,
  requestCheckout,
  requestPlanChange,
  type BillingSummary,
  type CouponPreview,
  type PlanChangePreview,
} from "@/services/billing.service";
import { formatCurrencyFromCents } from "@/services/dashboard.service";
import { CancelSubscriptionCard } from "./components/CancelSubscriptionCard";
import { PlanChangeConfirm } from "./components/PlanChangeConfirm";
import { CouponField } from "./components/CouponField";
import { CurrentPlanCard } from "./components/CurrentPlanCard";
import { nextPlanUp } from "@/modules/billing/plan-usage-view";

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
  const [changePreview, setChangePreview] = useState<PlanChangePreview | null>(null);
  const [changing, setChanging] = useState(false);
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
    (Boolean(summary?.openProration) ||
      (Boolean(summary?.subscription?.hasProviderSubscription) &&
        (subscriptionStatus === "pending" || subscriptionStatus === "past_due")));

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
    setChangePreview(null);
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

  /** Executa uma operação da assinatura e recarrega a tela. */
  async function runSubscriptionAction(action: () => Promise<string>) {
    setChanging(true);
    setError(null);
    setNotice(null);
    try {
      setNotice(await action());
      setChangePreview(null);
      setSummary(await fetchBillingSummary());
      setCheckoutCount((count) => count + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha na operação.");
    } finally {
      setChanging(false);
    }
  }

  /** Assinatura em vigor: mostra a prévia da troca para o plano escolhido (ou o informado). */
  async function handlePreviewChange(code: string | null = selectedCode) {
    if (!code) return;
    setChanging(true);
    setError(null);
    try {
      setChangePreview(await previewPlanChange(code));
      document.getElementById("troca-plano")?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao calcular a troca.");
    } finally {
      setChanging(false);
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
    !inCourtesy &&
    watchPayment &&
    (awaitingPayment || summary.subscription?.status === "past_due" || Boolean(summary.openProration));
  // Assinatura em vigor (ou cortesia): o botão do seletor troca o plano.
  // Ativação manual (sem cobrança no Asaas): o plano é definido pela equipe GenteSync no painel.
  const isManual = summary.subscription?.provider === "manual";
  const canChangePlan =
    !isManual &&
    summary.canManageBilling &&
    isActive &&
    !summary.cancellation &&
    !summary.openProration &&
    (summary.subscription?.status === "active" || inCourtesy);
  const brDate = (iso: string | null | undefined) =>
    iso ? new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null;
  const dayLabel = (date: string | null | undefined) => (date ? date.split("-").reverse().join("/") : null);

  // Card "Seu plano": assinatura com plano e acesso em vigor (inclui cancelada até o fim do período).
  const showCurrentPlan = Boolean(summary.currentPlan) && isActive;
  const upgradePlan = summary.currentPlan
    ? nextPlanUp(summary.plans, summary.currentPlan.code, summary.usage ? summary.usage.limit : summary.currentPlan.maxLives)
    : null;

  /** Atalho de upgrade do card: seleciona o plano e abre a confirmação. */
  function handleUpgrade(code: string) {
    handleSelectPlan(code);
    void handlePreviewChange(code);
  }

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
      {isManual && isActive && (
        <AlertBanner variant="info" title="Assinatura ativada pela equipe GenteSync">
          O plano desta empresa é definido pela equipe GenteSync, sem cobrança pelo site. Para mudar de plano, fale com o suporte.
        </AlertBanner>
      )}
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

      {summary.pendingPlanChange && (
        <AlertBanner
          variant="info"
          title="Mudança de plano agendada"
          action={
            summary.canManageBilling ? (
              <button
                type="button"
                disabled={changing}
                onClick={() =>
                  runSubscriptionAction(async () => {
                    await cancelScheduledPlanChange();
                    return "Mudança de plano cancelada. Você continua no plano atual.";
                  })
                }
                className="text-xs font-semibold text-blue-900 underline"
              >
                Desistir da mudança
              </button>
            ) : undefined
          }
        >
          O plano {summary.pendingPlanChange.planName} passa a valer em {dayLabel(summary.pendingPlanChange.effectiveOn)}.
        </AlertBanner>
      )}
      {summary.cancellation && (
        <AlertBanner
          variant="warning"
          title="Assinatura cancelada"
          action={
            summary.canManageBilling ? (
              <button
                type="button"
                disabled={changing}
                onClick={() =>
                  runSubscriptionAction(async () => {
                    const result = await reactivateSubscription();
                    return `Assinatura reativada. A próxima cobrança vence em ${dayLabel(result.nextDueDate)}.`;
                  })
                }
                className="text-xs font-semibold text-amber-900 underline"
              >
                Reativar assinatura
              </button>
            ) : undefined
          }
        >
          O acesso continua até {brDate(summary.cancellation.accessUntil)}. Depois disso, o agente fica bloqueado.
        </AlertBanner>
      )}
      {summary.openProration && (
        <AlertBanner variant={summary.openProration.status === "overdue" ? "error" : "info"} title="Diferença da troca de plano">
          Cobrança de {formatCurrencyFromCents(summary.openProration.amountCents)}
          {summary.openProration.dueDate ? `, vencimento ${dayLabel(summary.openProration.dueDate)}` : ""}. Pague pelo painel abaixo.
        </AlertBanner>
      )}

      {showCurrentPlan && summary.currentPlan && (
        <CurrentPlanCard
          plan={summary.currentPlan}
          usage={summary.usage}
          nextDueLabel={summary.cancellation ? null : brDate(summary.subscription?.currentPeriodEnd)}
          upgradePlan={upgradePlan}
          canChange={canChangePlan}
          busy={changing}
          onChangePlan={() =>
            document.getElementById("planos")?.scrollIntoView({ behavior: "smooth", block: "start" })
          }
          onUpgrade={handleUpgrade}
        />
      )}

      {showPaymentPanel && (
        <PaymentPanel key={`${summary.currentPlanCode ?? ""}|${checkoutCount}`} />
      )}

      <div id="troca-plano" className="scroll-mt-6" />
      {changePreview && (
        <PlanChangeConfirm
          preview={changePreview}
          busy={changing}
          onCancel={() => setChangePreview(null)}
          onConfirm={() =>
            runSubscriptionAction(async () => {
              const result = await requestPlanChange(changePreview.toPlan.code);
              return result.mode === "next_cycle"
                ? `Mudança agendada: o plano ${result.toPlan.name} passa a valer em ${dayLabel(result.effectiveOn)}.`
                : result.charge
                  ? `Plano ${result.toPlan.name} ativo. Pague a diferença de ${formatCurrencyFromCents(result.prorationCents)} no painel abaixo.`
                  : `Plano ${result.toPlan.name} ativo.`;
            })
          }
        />
      )}

      <div id="planos" className="scroll-mt-6">
      <PlanSelector
        plans={summary.plans}
        selectedCode={selectedCode}
        suggestedCode={summary.suggestedPlanCode}
        currentCode={summary.currentPlanCode}
        rangeLabel={summary.rangeLabel}
        features={PLAN_FEATURES}
        hint={hint}
        showPayButton={(!isActive && !awaitingPayment) || canChangePlan}
        changeMode={canChangePlan}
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
        onCheckout={canChangePlan ? () => handlePreviewChange() : handleCheckout}
      />
      </div>

      {summary.charges.length > 0 && <ChargesTable charges={summary.charges} />}

      {summary.canManageBilling &&
        !summary.cancellation &&
        !isManual &&
        (summary.subscription?.status === "active" || summary.subscription?.status === "past_due") && (
          <CancelSubscriptionCard
            accessUntilLabel={brDate(summary.subscription?.currentPeriodEnd)}
            busy={changing}
            onConfirm={(reason) =>
              runSubscriptionAction(async () => {
                const result = await cancelSubscription(reason);
                return `Assinatura cancelada. O acesso continua até ${brDate(result.accessUntil) ?? "o fim do período pago"}.`;
              })
            }
          />
        )}
    </div>
  );
}
