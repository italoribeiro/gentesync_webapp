"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/page.tsx
 * CAMADA:  Presentation / Assinatura & Pagamento
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  2.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Exibe o plano do módulo Coparticipação (definido pela faixa de funcionários da empresa), o
 * estado de acesso (carga gratuita, assinatura, carência ou bloqueio) e as cobranças. O botão de
 * pagamento chama o checkout e abre a fatura hospedada do Asaas (Pix, boleto ou cartão). Somente
 * o `owner` pode assinar. A confirmação do pagamento chega por webhook e a tela acompanha o pagamento pendente sozinha (sem etapa manual).
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação da tela visual de assinatura e desbloqueio de módulos.
 * - [28/11/2026] v2.0.0: Integração com o checkout (Asaas), estado de acesso e cobranças.
 * - [28/11/2026] v2.1.0: Acompanhamento automático do pagamento pendente (sem etapa manual).
 * =========================================================================================
 */

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Lock,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import {
  fetchBillingSummary,
  requestBillingSync,
  requestCheckout,
  type BillingAccessState,
  type BillingSummary,
} from "@/services/billing.service";
import { formatCurrencyFromCents } from "@/services/dashboard.service";

const ACCESS_LABELS: Record<BillingAccessState, { title: string; text: string }> = {
  free_available: {
    title: "Carga gratuita disponível",
    text: "Você pode processar uma fatura completa, até o envio ao TOTVS RM, sem custo. Assine quando quiser continuar.",
  },
  free_in_progress: {
    title: "Carga gratuita em andamento",
    text: "Conclua o envio da fatura atual ao RM. Novas cargas exigem uma assinatura.",
  },
  free_consumed: {
    title: "Carga gratuita utilizada",
    text: "Assine um plano para importar e processar novas cargas. O histórico segue disponível para consulta.",
  },
  subscribed: {
    title: "Assinatura ativa",
    text: "Todos os recursos do módulo estão liberados.",
  },
  past_due_grace: {
    title: "Pagamento em atraso",
    text: "Regularize o pagamento para evitar o bloqueio do módulo.",
  },
  blocked: {
    title: "Módulo bloqueado",
    text: "A assinatura não está em vigor. Regularize o pagamento para voltar a operar.",
  },
};

const PLAN_PROBLEMS: Record<string, string> = {
  no_range: "A faixa de funcionários da empresa não foi informada no cadastro.",
  unknown_range: "A faixa de funcionários cadastrada não corresponde a nenhum plano.",
  no_plan: "Ainda não há plano disponível para a faixa de funcionários da empresa.",
};

const CHARGE_STATUS_LABELS: Record<string, string> = {
  expected: "Aguardando pagamento",
  confirmed: "Pago",
  overdue: "Vencida",
  divergent: "Divergente",
  canceled: "Cancelada",
  refunded: "Estornada",
};

/** Intervalo entre conferências automáticas do pagamento (ms) e limite de tentativas. */
const WATCH_INTERVAL_MS = 15_000;
const MAX_WATCH_ATTEMPTS = 40;

export default function BillingPage() {
  const [summary, setSummary] = useState<BillingSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    fetchBillingSummary()
      .then(setSummary)
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  /**
   * Inicia o checkout e abre a fatura do Asaas em uma nova aba.
   */
  async function handleCheckout() {
    setPaying(true);
    setError(null);
    setNotice(null);

    try {
      const result = await requestCheckout();

      if (result.invoiceUrl) {
        window.open(result.invoiceUrl, "_blank", "noopener,noreferrer");
        setNotice(
          result.reused
            ? "Você já possui uma fatura em aberto. Abrimos o link novamente."
            : "Assinatura criada. A fatura foi aberta em uma nova aba."
        );
      } else {
        setNotice("Assinatura criada. O link da fatura ficará disponível em instantes.");
      }

      setSummary(await fetchBillingSummary());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao iniciar o pagamento.");
    } finally {
      setPaying(false);
    }
  }

  // Acompanhamento automático: enquanto o pagamento está pendente (ou em atraso), a tela confere
  // com o provedor a cada poucos segundos e libera o módulo assim que o pagamento é confirmado.
  const subscriptionStatus = summary?.subscription?.status;
  const watchPayment =
    Boolean(summary?.canManageBilling) &&
    Boolean(summary?.subscription?.hasProviderSubscription) &&
    (subscriptionStatus === "pending" || subscriptionStatus === "past_due");

  useEffect(() => {
    if (!watchPayment) return;

    let cancelled = false;
    let attempts = 0;

    async function check() {
      if (cancelled || document.visibilityState !== "visible") return;
      attempts += 1;

      try {
        const result = await requestBillingSync();
        const fresh = await fetchBillingSummary();
        if (cancelled) return;

        setSummary(fresh);
        if (result.subscriptionChanged && fresh.subscription?.status === "active") {
          setNotice("Pagamento confirmado! O módulo foi liberado.");
        }
      } catch {
        // Silencioso: uma nova tentativa ocorre no próximo ciclo.
      }
    }

    void check();
    const timer = setInterval(() => {
      if (attempts >= MAX_WATCH_ATTEMPTS) {
        clearInterval(timer);
        return;
      }
      void check();
    }, WATCH_INTERVAL_MS);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [watchPayment]);
  if (loading) {
    return <div className="text-sm text-slate-500">Carregando dados de cobrança...</div>;
  }

  if (!summary) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center gap-2 max-w-4xl">
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>{error ?? "Não foi possível carregar a cobrança."}</span>
      </div>
    );
  }

  const label = ACCESS_LABELS[summary.access.state];
  const isActive =
    summary.access.state === "subscribed" || summary.access.state === "past_due_grace";
  const awaitingPayment =
    summary.subscription?.status === "pending" && summary.subscription.hasProviderSubscription;
  const canPay = Boolean(summary.plan?.checkoutEnabled) && !isActive;

  return (
    <div className="max-w-4xl space-y-8">
      <div>
        <div
          className={`inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-semibold mb-3 ${
            summary.access.isLocked
              ? "bg-amber-50 border-amber-200 text-amber-800"
              : "bg-emerald-50 border-emerald-200 text-emerald-800"
          }`}
        >
          {summary.access.isLocked ? (
            <Lock className="h-3.5 w-3.5" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5" />
          )}
          {label.title}
        </div>
        <h1 className="text-2xl font-bold text-slate-900">Assinatura GenteSync</h1>
        <p className="text-sm text-slate-500 mt-1">{label.text}</p>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
          {notice}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-8 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-6">
          <div className="flex items-center gap-3">
            <div className="h-12 w-12 rounded-xl bg-blue-600 text-white flex items-center justify-center">
              <Sparkles className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {summary.plan?.name ?? "GenteSync · Módulo Coparticipação"}
              </h2>
              <p className="text-xs text-slate-500">
                {summary.rangeLabel
                  ? `Plano definido pela faixa: ${summary.rangeLabel}`
                  : "Integração nativa TOTVS RM, auditoria automática e gestão de usuários."}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
            <ShieldCheck className="h-4 w-4 text-blue-600" />
            Pagamento seguro via Asaas
          </span>
        </div>

        {summary.plan && summary.plan.checkoutEnabled && (
          <div className="flex items-baseline gap-2">
            <span className="text-3xl font-bold text-slate-900">
              {formatCurrencyFromCents(summary.plan.priceCents)}
            </span>
            <span className="text-sm text-slate-500">/ mês</span>
          </div>
        )}

        {summary.plan && !summary.plan.checkoutEnabled && (
          <p className="text-sm text-slate-700">
            O plano da sua faixa de funcionários é <strong>sob consulta</strong>. Entre em contato com o
            comercial para contratar.
          </p>
        )}

        {summary.planProblem && (
          <p className="text-sm text-amber-800">{PLAN_PROBLEMS[summary.planProblem]}</p>
        )}

        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm text-slate-700">
          {[
            "Saneamento e Data Quality de faturas",
            "Raio-X automático no TOTVS RM",
            "Gravação no Histórico de Saúde e Folha",
            "Cadastro de Operadores DP e Visualizadores",
          ].map((item) => (
            <li key={item} className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-500 shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>

        <div className="pt-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <p className="text-xs text-slate-500">
            {isActive
              ? "Sua assinatura está em vigor."
              : awaitingPayment
                ? "Aguardando a confirmação do pagamento. Esta página acompanha automaticamente e libera o módulo assim que for confirmado."
                : "Escolha Pix, boleto ou cartão na fatura do Asaas."}
          </p>

          {canPay &&
            (summary.canManageBilling ? (
              <button
                type="button"
                onClick={handleCheckout}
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

      {summary.charges.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-xs">
          <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-semibold text-slate-800">
            Cobranças
          </div>
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Competência</th>
                <th className="px-5 py-3 font-semibold">Vencimento</th>
                <th className="px-5 py-3 font-semibold text-right">Valor</th>
                <th className="px-5 py-3 font-semibold">Situação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summary.charges.map((charge) => (
                <tr key={charge.id}>
                  <td className="px-5 py-3 text-slate-800">{charge.reference_period}</td>
                  <td className="px-5 py-3 text-slate-600">
                    {charge.due_date
                      ? new Date(`${charge.due_date}T12:00:00`).toLocaleDateString("pt-BR")
                      : "-"}
                  </td>
                  <td className="px-5 py-3 text-right font-medium text-slate-900">
                    {formatCurrencyFromCents(charge.expected_amount_cents)}
                  </td>
                  <td className="px-5 py-3 text-slate-700">
                    {CHARGE_STATUS_LABELS[charge.status] ?? charge.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
