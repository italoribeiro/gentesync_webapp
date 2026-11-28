/**
 * =========================================================================================
 * ARQUIVO: src/components/alert-banner.tsx
 * CAMADA:  Presentation / UI Widget (Compartilhado)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Aviso em faixa (erro, sucesso, alerta ou informação) com ícone, título opcional, texto e uma
 * ação opcional à direita. Substitui os blocos `rounded-xl border border-red-200 bg-red-50`
 * (erros) e `border-amber-200 bg-amber-50` (alertas) repetidos nas telas. Somente apresentação.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `billing/page.tsx`, `history/page.tsx` e `dashboard/page.tsx`.
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Criação do widget AlertBanner.
 * =========================================================================================
 */

import type { ReactNode } from "react";
import { AlertCircle, CheckCircle2, Info, Lock, type LucideIcon } from "lucide-react";

export type AlertBannerVariant = "error" | "success" | "warning" | "info";

interface AlertBannerProps {
  variant?: AlertBannerVariant;
  title?: string;
  /** Substitui o ícone padrão da variante. */
  icon?: LucideIcon;
  /** Elemento exibido à direita (ex.: botão ou link de ação). */
  action?: ReactNode;
  children?: ReactNode;
}

const VARIANTS: Record<
  AlertBannerVariant,
  { container: string; icon: string; title: string; body: string; Icon: LucideIcon }
> = {
  error: {
    container: "border-red-200 bg-red-50",
    icon: "text-red-600",
    title: "text-red-900",
    body: "text-red-700",
    Icon: AlertCircle,
  },
  success: {
    container: "border-emerald-200 bg-emerald-50",
    icon: "text-emerald-600",
    title: "text-emerald-900",
    body: "text-emerald-800",
    Icon: CheckCircle2,
  },
  warning: {
    container: "border-amber-200 bg-amber-50",
    icon: "text-amber-600",
    title: "text-amber-900",
    body: "text-amber-800",
    Icon: Lock,
  },
  info: {
    container: "border-blue-200 bg-blue-50",
    icon: "text-blue-600",
    title: "text-blue-900",
    body: "text-blue-800",
    Icon: Info,
  },
};

export function AlertBanner({
  variant = "info",
  title,
  icon,
  action,
  children,
}: AlertBannerProps) {
  const styles = VARIANTS[variant];
  const Icon = icon ?? styles.Icon;

  return (
    <div
      role={variant === "error" ? "alert" : "status"}
      className={`rounded-xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${styles.container}`}
    >
      <div className="flex items-start gap-3">
        <Icon className={`h-5 w-5 shrink-0 mt-0.5 ${styles.icon}`} />
        <div className="text-sm">
          {title && <p className={`font-semibold ${styles.title}`}>{title}</p>}
          {children && (
            <div className={title ? `text-xs mt-0.5 ${styles.body}` : styles.body}>{children}</div>
          )}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}
