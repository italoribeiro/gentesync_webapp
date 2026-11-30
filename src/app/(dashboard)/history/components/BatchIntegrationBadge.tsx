/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/history/components/BatchIntegrationBadge.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Histórico de Cargas
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Situação de integração de uma carga no TOTVS RM:
 * - Execução concluída (`runStatus === "completed"`): selo "Integrado" e, se houver linhas
 *   terminais sem integração (demitido ou não localizado no RM), o aviso "N sem integração".
 * - Linhas fora do plano (status 9) aparecem como "N fora do plano" em qualquer situação.
 * - Demais casos: progresso do Histórico de Saúde e da Folha (registros gravados / total).
 * Somente apresentação: os contadores já vêm calculados de `modules/dashboard/summary.service.ts`.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/components/status-pill.tsx`
 * - Consumido por: `history/components/BatchesTable.tsx`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Extraído de `history/page.tsx`.
 * - [29/11/2026] v1.1.0: Selo "N fora do plano".
 * =========================================================================================
 */

import { CheckCircle2, Clock } from "lucide-react";
import { StatusPill } from "@/components/status-pill";

interface BatchIntegrationBadgeProps {
  runStatus: string;
  totalRecords: number;
  historySyncedCount: number;
  envelopeSyncedCount: number;
  notIntegratedCount: number;
  /** Linhas acima do limite de vidas do plano (status 9). */
  outOfPlanCount?: number;
}

export function BatchIntegrationBadge({
  runStatus,
  totalRecords,
  historySyncedCount,
  envelopeSyncedCount,
  notIntegratedCount,
  outOfPlanCount = 0,
}: BatchIntegrationBadgeProps) {
  const outOfPlan =
    outOfPlanCount > 0 ? (
      <StatusPill tone="warning" size="sm">
        {outOfPlanCount} fora do plano
      </StatusPill>
    ) : null;

  if (runStatus === "completed") {
    return (
      <div className="flex flex-wrap items-center gap-1.5">
        <StatusPill tone="success" icon={CheckCircle2}>
          Integrado
        </StatusPill>
        {notIntegratedCount > 0 && (
          <StatusPill tone="neutral" size="sm">
            {notIntegratedCount} sem integração
          </StatusPill>
        )}
        {outOfPlan}
      </div>
    );
  }

  return (
    <div className="flex flex-wrap gap-1.5">
      <StatusPill tone="info" size="sm">
        Histórico: {historySyncedCount}/{totalRecords}
      </StatusPill>
      <StatusPill tone="warning" size="sm" icon={Clock}>
        Folha: {envelopeSyncedCount}/{totalRecords}
      </StatusPill>
      {outOfPlan}
    </div>
  );
}
