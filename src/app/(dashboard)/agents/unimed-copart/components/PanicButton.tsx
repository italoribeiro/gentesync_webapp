"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/agents/unimed-copart/components/PanicButton.tsx
 * CAMADA:  Presentation / UI Component (RBAC Protected)
 * PRODUTO: GenteSync Enterprise SaaS - Agente Coparticipação Unimed
 * AUTOR:   GenteSync Engineering
 * DATA:    24/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Renderiza os botões destrutivos (Reverter Envelope no RM e Excluir Carga) somente para
 * usuários com permissão RBAC `agent:panic` (owner/admin), exigindo confirmação explícita.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação do componente PanicButton com proteção RBAC.
 * =========================================================================================
 */

import { RotateCcw, Trash2 } from "lucide-react";

interface PanicButtonProps {
  visible: boolean;
  disabled: boolean;
  hasEnvelopeRecords: boolean;
  onRevertEnvelope: () => void;
  onDeleteContract: () => void;
}

export function PanicButton({
  visible,
  disabled,
  hasEnvelopeRecords,
  onRevertEnvelope,
  onDeleteContract,
}: PanicButtonProps) {
  if (!visible) return null;

  return (
    <div className="flex items-center gap-2">
      {hasEnvelopeRecords && (
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            if (
              window.confirm(
                "BOTÃO DE PÂNICO: Deseja estornar (DELETE) todos os lançamentos já enviados ao Envelope RM desta fatura?"
              )
            ) {
              onRevertEnvelope();
            }
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-semibold transition"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Reverter Envelope RM
        </button>
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (
            window.confirm(
              "Tem certeza que deseja EXCLUIR toda a carga desta fatura da Staging?"
            )
          ) {
            onDeleteContract();
          }
        }}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold transition"
      >
        <Trash2 className="h-3.5 w-3.5" />
        Excluir Carga
      </button>
    </div>
  );
}