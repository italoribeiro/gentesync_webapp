/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/use-payment-watch.ts
 * CAMADA:  Presentation / Hook (Acompanhamento Automático do Pagamento)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Enquanto `enabled` for verdadeiro (pagamento pendente ou em atraso), confere com o provedor a
 * cada 15 segundos (somente com a aba visível, no máximo 40 tentativas) e devolve o resumo
 * atualizado. Não há etapa manual: o módulo é liberado assim que o pagamento é confirmado. O
 * servidor limita a frequência por assinatura (10 s) e o webhook continua sendo o caminho principal.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/services/billing.service.ts` (`requestBillingSync`, `fetchBillingSummary`)
 * - Consumido por: `billing/page.tsx`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Extraído de `billing/page.tsx`.
 * =========================================================================================
 */

import { useEffect, useRef } from "react";
import {
  fetchBillingSummary,
  requestBillingSync,
  type BillingSummary,
} from "@/services/billing.service";

/** Intervalo entre conferências (ms) e limite de tentativas. */
const WATCH_INTERVAL_MS = 15_000;
const MAX_WATCH_ATTEMPTS = 40;

/**
 * Acompanha o pagamento pendente.
 *
 * @param enabled Liga/desliga o acompanhamento
 * @param onRefresh Recebe o resumo atualizado e se a assinatura mudou nesta conferência
 */
export function usePaymentWatch(
  enabled: boolean,
  onRefresh: (fresh: BillingSummary, subscriptionChanged: boolean) => void
): void {
  const callbackRef = useRef(onRefresh);

  useEffect(() => {
    callbackRef.current = onRefresh;
  });

  useEffect(() => {
    if (!enabled) return;

    let cancelled = false;
    let attempts = 0;

    async function check() {
      if (cancelled || document.visibilityState !== "visible") return;
      attempts += 1;

      try {
        const result = await requestBillingSync();
        const fresh = await fetchBillingSummary();
        if (cancelled) return;

        callbackRef.current(fresh, result.subscriptionChanged);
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
  }, [enabled]);
}
