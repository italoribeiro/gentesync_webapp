/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/history/components/BatchIntegrationBadge.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Histórico de Cargas
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Situação de integração de uma carga no TOTVS RM:
 * - Execução concluída (`runStatus === "completed"`): selo "Integrado" e, se houver linhas
 *   terminais sem integração (demitido ou não localizado no RM), o aviso "N sem integração".
 * - Demais casos: progresso do Histórico de Saúde e da Folha (registros gravados / total).
 * Somente apresentação: os contadores já vêm calculados de `modules/dashboard/summary.service.ts`.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/components/status-pill.tsx`
 * - Consumido por: `history/components/BatchesTable.tsx`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Extraído de `history/page.tsx`.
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
}

export function BatchIntegrationBadge({
  runStatus,
  totalRecords,
  historySyncedCount,
  envelopeSyncedCount,
  notIntegratedCount,
}: BatchIntegrationBadgeProps) {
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
    </div>
  );
}
