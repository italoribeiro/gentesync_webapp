"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/billing/components/CouponField.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Billing
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Campo "Tem um cupom?" da primeira assinatura: código, botão "Aplicar" e o resultado da
 * conferência (válido, com o valor da primeira cobrança; ou o motivo de não valer). Quem decide e
 * confere é o servidor; este componente só coleta o código e mostra o resultado.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `billing/page.tsx` (dentro do `PlanSelector`)
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { Ticket } from "lucide-react";
import type { CouponPreview } from "@/services/billing.service";
import { formatCurrencyFromCents } from "@/services/dashboard.service";

interface CouponFieldProps {
  value: string;
  onChange: (value: string) => void;
  onApply: () => void;
  onClear: () => void;
  checking: boolean;
  /** Código já conferido e válido (será enviado no checkout). */
  appliedCode: string | null;
  preview: CouponPreview | null;
}

export function CouponField({ value, onChange, onApply, onClear, checking, appliedCode, preview }: CouponFieldProps) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 p-4 space-y-2">
      <label className="flex items-center gap-2 text-sm font-medium text-slate-700" htmlFor="coupon-code">
        <Ticket className="h-4 w-4 text-slate-500" />
        Tem um cupom?
      </label>
      <div className="flex gap-2">
        <input
          id="coupon-code"
          value={value}
          onChange={(event) => onChange(event.target.value.toUpperCase())}
          onKeyDown={(event) => event.key === "Enter" && value.trim() && onApply()}
          placeholder="CÓDIGO"
          maxLength={40}
          disabled={Boolean(appliedCode)}
          className="w-full max-w-xs rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono uppercase tracking-wide disabled:bg-slate-50"
        />
        {appliedCode ? (
          <button type="button" onClick={onClear} className="px-4 py-2 rounded-lg border border-slate-300 text-sm">
            Remover
          </button>
        ) : (
          <button
            type="button"
            onClick={onApply}
            disabled={checking || !value.trim()}
            className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-semibold"
          >
            {checking ? "Conferindo..." : "Aplicar"}
          </button>
        )}
      </div>
      {preview && (
        <p className={`text-xs ${preview.valid ? "text-emerald-700" : "text-red-700"}`}>
          {preview.message}
          {preview.valid && preview.firstChargeCents !== null && ` Primeira cobrança: ${formatCurrencyFromCents(preview.firstChargeCents)}.`}
        </p>
      )}
    </div>
  );
}
