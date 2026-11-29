/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/use-open-charge-payment.ts
 * CAMADA:  Presentation / Hook (Dados para Pagar no Site)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Carrega a cobrança em aberto e o Pix (QR Code e copia e cola); o boleto (linha digitável e PDF)
 * sob demanda. Cada forma é buscada uma única vez por cobrança; para recarregar após um novo
 * checkout, o painel é remontado. Uma falha em uma forma não impede as outras: a tela
 * oferece a fatura do Asaas como alternativa.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/services/billing.service.ts`
 * - Consumido por: `billing/components/PaymentPanel.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { useCallback, useEffect, useState } from "react";
import {
  fetchBoletoPayment,
  fetchOpenCharge,
  fetchPixPayment,
  type BoletoPayment,
  type OpenCharge,
  type PixPayment,
} from "@/services/billing.service";

export interface AsyncState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

const IDLE = { data: null, loading: false, error: null };

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

/**
 * Carrega a cobrança em aberto ao montar e, em seguida, o Pix (forma padrão do painel). Para
 * recarregar após um novo checkout, o painel é remontado (`key`).
 */
export function useOpenChargePayment() {
  const [charge, setCharge] = useState<AsyncState<OpenCharge>>({ ...IDLE, loading: true });
  const [pix, setPix] = useState<AsyncState<PixPayment>>({ ...IDLE, loading: true });
  const [boleto, setBoleto] = useState<AsyncState<BoletoPayment>>(IDLE);

  useEffect(() => {
    let cancelled = false;

    fetchOpenCharge()
      .then((data) => {
        if (cancelled) return;
        setCharge({ data, loading: false, error: null });
        return fetchPixPayment().then(
          (pixData) => !cancelled && setPix({ data: pixData, loading: false, error: null }),
          (error) =>
            !cancelled &&
            setPix({ data: null, loading: false, error: errorText(error, "Falha ao gerar o Pix.") })
        );
      })
      .catch((error) => {
        if (cancelled) return;
        setCharge({ data: null, loading: false, error: errorText(error, "Falha ao carregar a cobrança.") });
        setPix(IDLE);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  /** Busca o Pix uma vez; `force` tenta de novo após uma falha. */
  const loadPix = useCallback((force = false) => {
    if (pix.data || pix.loading || (pix.error && !force)) return;
    setPix({ data: null, loading: true, error: null });
    fetchPixPayment()
      .then((data) => setPix({ data, loading: false, error: null }))
      .catch((error) =>
        setPix({ data: null, loading: false, error: errorText(error, "Falha ao gerar o Pix.") })
      );
  }, [pix.data, pix.loading, pix.error]);

  /** Busca o boleto uma vez; `force` tenta de novo após uma falha. */
  const loadBoleto = useCallback((force = false) => {
    if (boleto.data || boleto.loading || (boleto.error && !force)) return;
    setBoleto({ data: null, loading: true, error: null });
    fetchBoletoPayment()
      .then((data) => setBoleto({ data, loading: false, error: null }))
      .catch((error) =>
        setBoleto({ data: null, loading: false, error: errorText(error, "Falha ao obter o boleto.") })
      );
  }, [boleto.data, boleto.loading, boleto.error]);

  return { charge, pix, boleto, loadPix, loadBoleto };
}
