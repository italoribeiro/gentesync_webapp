/**
 * =========================================================================================
 * ARQUIVO: src/components/status-pill.tsx
 * CAMADA:  Presentation / UI Widget (Compartilhado)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Selo arredondado de situação (sucesso, alerta, perigo, informação ou neutro) com ícone
 * opcional. Substitui os selos `inline-flex ... rounded-full` repetidos nas telas. O significado
 * (qual tom usar para cada status) é decidido por quem usa o widget, normalmente em um módulo
 * `.ts` (ex.: `modules/billing/billing-labels.ts`). Somente apresentação.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `billing/*`, `history/components/*`.
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do widget StatusPill.
 * =========================================================================================
 */

import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

export type StatusPillTone = "success" | "warning" | "danger" | "info" | "neutral";
type StatusPillSize = "sm" | "md";

interface StatusPillProps {
  tone?: StatusPillTone;
  size?: StatusPillSize;
  icon?: LucideIcon;
  className?: string;
  children?: ReactNode;
}

const TONES: Record<StatusPillTone, string> = {
  success: "bg-emerald-50 text-emerald-700 border-emerald-200",
  warning: "bg-amber-50 text-amber-800 border-amber-200",
  danger: "bg-red-50 text-red-700 border-red-200",
  info: "bg-indigo-50 text-indigo-700 border-indigo-200",
  neutral: "bg-slate-100 text-slate-700 border-slate-200",
};

const SIZES: Record<StatusPillSize, { box: string; icon: string }> = {
  sm: { box: "px-2 py-0.5 font-medium gap-1", icon: "h-3 w-3" },
  md: { box: "px-2.5 py-1 font-semibold gap-1.5", icon: "h-3.5 w-3.5" },
};

export function StatusPill({
  tone = "neutral",
  size = "md",
  icon: Icon,
  className = "",
  children,
}: StatusPillProps) {
  return (
    <span
      className={`inline-flex items-center rounded-full border text-xs ${TONES[tone]} ${SIZES[size].box} ${className}`.trim()}
    >
      {Icon && <Icon className={SIZES[size].icon} />}
      {children}
    </span>
  );
}
