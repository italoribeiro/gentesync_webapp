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
 * - [03/12/2026] v1.1.0: Confirmações no diálogo do sistema (`useConfirm`), citando o lote.
 * =========================================================================================
 */

import { RotateCcw, Trash2 } from "lucide-react";
import { useConfirm } from "@/components/confirm-dialog";

interface PanicButtonProps {
  visible: boolean;
  disabled: boolean;
  hasEnvelopeRecords: boolean;
  /** Rótulo do lote aberto ("Contrato X · Lote N · Novembro/26"), citado na confirmação. */
  batchLabel: string | null;
  onRevertEnvelope: () => void;
  onDeleteContract: () => void;
}

export function PanicButton({
  visible,
  disabled,
  hasEnvelopeRecords,
  batchLabel,
  onRevertEnvelope,
  onDeleteContract,
}: PanicButtonProps) {
  const confirm = useConfirm();
  if (!visible) return null;
  const lote = batchLabel ?? "este lote";

  return (
    <div className="flex items-center gap-2">
      {hasEnvelopeRecords && (
        <button
          type="button"
          disabled={disabled}
          onClick={async () => {
            const ok = await confirm({
              title: "Reverter o envelope no RM?",
              message: `${lote}\nOs lançamentos deste lote no Envelope do RM serão excluídos e poderão ser reenviados.`,
              tone: "warning",
            });
            if (ok) onRevertEnvelope();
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
        onClick={async () => {
          const ok = await confirm({
            title: "Excluir a carga?",
            message: `${lote}\nTodas as linhas serão apagadas. O que já foi enviado ao RM não é desfeito.`,
            tone: "danger",
          });
          if (ok) onDeleteContract();
        }}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-semibold transition"
      >
        <Trash2 className="h-3.5 w-3.5" />
        Excluir Carga
      </button>
    </div>
  );
}