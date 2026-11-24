"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/agents/unimed-copart/components/AuditProgress.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Agente Coparticipação Unimed
 * AUTOR:   GenteSync Engineering
 * DATA:    24/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Exibe barra de progresso em tempo real para qualquer operação em lotes (chunked)
 * contra o TOTVS RM, evitando percepção de travamento na Vercel.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação do componente AuditProgress.
 * =========================================================================================
 */

import { Loader2 } from "lucide-react";
import { ChunkProgressState } from "@/services/unimed-agent.service";

export function AuditProgress({ progress }: { progress: ChunkProgressState | null }) {
  if (!progress || !progress.active) return null;

  const total = progress.processed + progress.remaining;
  const pct = total > 0 ? Math.min(100, Math.round((progress.processed / total) * 100)) : 100;

  return (
    <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 space-y-2">
      <div className="flex items-center justify-between text-sm font-semibold text-blue-900">
        <span className="inline-flex items-center gap-2">
          <Loader2 className="h-4 w-4 animate-spin" />
          {progress.label}
        </span>
        <span>
          {progress.processed} / {total} ({pct}%)
        </span>
      </div>
      <div className="w-full h-2 bg-blue-100 rounded-full overflow-hidden">
        <div
          className="h-full bg-blue-600 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}