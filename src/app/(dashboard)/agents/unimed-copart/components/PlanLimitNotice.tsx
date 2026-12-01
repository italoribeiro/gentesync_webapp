"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/agents/unimed-copart/components/PlanLimitNotice.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Agente Coparticipação Unimed
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Aviso de vidas "Fora do plano" na fatura aberta: quantas vidas e lançamentos ficaram sem
 * processamento e o link para trocar de plano (somente para quem gerencia a cobrança). O texto
 * vem de `modules/unimed/plan-limit.ts`; este componente só apresenta.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/components/alert-banner.tsx`
 * - Consumido por: `agents/unimed-copart/page.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import Link from "next/link";
import { Users } from "lucide-react";
import { AlertBanner } from "@/components/alert-banner";

interface PlanLimitNoticeProps {
  title: string;
  text: string;
  /** Mostra o link para a tela de planos. */
  canManageBilling: boolean;
}

export function PlanLimitNotice({ title, text, canManageBilling }: PlanLimitNoticeProps) {
  return (
    <AlertBanner
      variant="warning"
      icon={Users}
      title={title}
      action={
        canManageBilling ? (
          <Link
            href="/billing"
            className="text-xs font-semibold text-amber-900 underline whitespace-nowrap"
          >
            Fazer upgrade
          </Link>
        ) : undefined
      }
    >
      {text}
    </AlertBanner>
  );
}
