/**
 * =========================================================================================
 * ARQUIVO: src/components/kpi-card.tsx
 * CAMADA:  Presentation / UI Widget (Compartilhado)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Cartão de indicador: rótulo, valor em destaque e detalhe opcional; `tone` destaca valores que
 * pedem atenção. Somente apresentação.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `src/app/admin/(painel)/page.tsx` (e futuramente o Dashboard)
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação do widget KpiCard.
 * =========================================================================================
 */

import type { ReactNode } from "react";

interface KpiCardProps {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  tone?: "default" | "danger" | "warning" | "success";
}

const VALUE_TONE: Record<NonNullable<KpiCardProps["tone"]>, string> = {
  default: "text-slate-900",
  danger: "text-red-700",
  warning: "text-amber-700",
  success: "text-emerald-700",
};

export function KpiCard({ label, value, detail, tone = "default" }: KpiCardProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={`mt-2 text-2xl font-bold ${VALUE_TONE[tone]}`}>{value}</p>
      {detail && <p className="mt-1 text-xs text-slate-500">{detail}</p>}
    </div>
  );
}
