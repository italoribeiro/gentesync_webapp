"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/agents/unimed-copart/components/ReconciliationPanel.tsx
 * CAMADA:  Presentation / Agente Unimed (Painel de conciliação)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    03/12/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Total do lote agrupado por processo (pedido do Italo): Base do lote, Agrupado Histórico RM,
 * Agrupado Envelope e a conciliação (diferença e de onde ela vem). Fica entre os botões de
 * processamento e as tabelas. Regras em `modules/unimed/reconciliation.ts`; a consolidação é a
 * mesma das prévias e do envio ao RM (`consolidateForPreview`).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `modules/unimed/reconciliation.ts`, `services/unimed-agent.service.ts`
 * - Consumido por: `agents/unimed-copart/page.tsx`
 *
 * CHANGELOG:
 * - [03/12/2026] v1.0.0: Criação.
 * - [03/12/2026] v1.1.0: Lote recém-importado (nada auditado) mostra só a orientação, sem "diferença".
 * =========================================================================================
 */

import { useMemo } from "react";
import { FLOW_STATUSES, reconcileBatch, type ReconState } from "@/modules/unimed/reconciliation";
import type { FolhaEvents } from "@/modules/unimed/folha-events";
import { consolidateForPreview, formatBrl, type UnimedStagingRow } from "@/services/unimed-agent.service";

interface ReconciliationPanelProps {
  rows: UnimedStagingRow[];
  eventos: FolhaEvents;
}

const STATE_VIEW: Record<ReconState, { title: string; tone: string }> = {
  awaiting: { title: "Aguardando auditoria", tone: "text-slate-600" },
  reconciled: { title: "Conciliado", tone: "text-emerald-700" },
  explained: { title: "Diferença explicada", tone: "text-amber-700" },
  divergent: { title: "Divergência", tone: "text-red-600" },
};

const label = "text-[11px] font-semibold uppercase tracking-wide text-slate-500";
const sub = "text-xs text-slate-500 mt-0.5";

export function ReconciliationPanel({ rows, eventos }: ReconciliationPanelProps) {
  const recon = useMemo(() => {
    const flow = rows.filter((row) => FLOW_STATUSES.includes(row.status_integracao));
    return reconcileBatch(
      rows,
      consolidateForPreview(flow, "history", eventos),
      consolidateForPreview(flow, "envelope", eventos)
    );
  }, [rows, eventos]);

  const fmt = (n: number) => n.toLocaleString("pt-BR");
  const money = (cents: number) => formatBrl(cents / 100);
  const view = STATE_VIEW[recon.state];
  // Recém-importado (nada auditado): orienta o próximo passo em vez de mostrar uma "diferença".
  const awaiting = recon.state === "awaiting";
  const pending = <div className="text-xl font-bold text-slate-300 mt-1">—</div>;

  return (
    <section
      aria-label="Conciliação do lote"
      className="bg-white rounded-xl border border-slate-200 border-l-4 border-l-blue-600 px-5 py-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
    >
      <div>
        <div className={label}>1. Base do lote (Analítica)</div>
        <div className="text-xl font-bold text-slate-900 mt-1">{money(recon.base.cents)}</div>
        <div className={sub}>{fmt(recon.base.count)} registros</div>
      </div>

      <div>
        <div className={label}>2. Agrupado Histórico RM</div>
        {awaiting ? pending : <div className="text-xl font-bold text-blue-600 mt-1">{money(recon.history.cents)}</div>}
        <div className={sub}>{awaiting ? "disponível após a auditoria" : `${fmt(recon.history.groups)} itens agrupados`}</div>
      </div>

      <div>
        <div className={label}>3. Agrupado Envelope (Folha)</div>
        {awaiting ? pending : <div className="text-xl font-bold text-emerald-700 mt-1">{money(recon.envelope.cents)}</div>}
        <div className={sub}>{awaiting ? "disponível após a auditoria" : `${fmt(recon.envelope.groups)} lançamentos de folha`}</div>
      </div>

      <div>
        <div className={label}>4. Reconciliação / Divergência</div>
        <div className={`text-xl font-bold mt-1 ${view.tone}`}>{view.title}</div>
        {awaiting && <div className={sub}>Rode &quot;1. Auditar no RM&quot; para conciliar o lote.</div>}
        {!awaiting && recon.differenceCents !== 0 && (
          <div className={`text-xs mt-0.5 ${view.tone}`}>Diferença: {money(recon.differenceCents)}</div>
        )}
        {!awaiting && recon.exclusions.length > 0 && recon.differenceCents !== 0 && (
          <ul className="text-[11px] text-slate-500 mt-1 space-y-0.5">
            {recon.exclusions.map((item) => (
              <li key={item.label}>
                {item.label}: {money(item.cents)} ({fmt(item.count)})
              </li>
            ))}
          </ul>
        )}
        {recon.historyEnvelopeCents !== 0 && (
          <div className="text-[11px] text-red-600 mt-1">
            Histórico e Envelope diferem em {money(recon.historyEnvelopeCents)}.
          </div>
        )}
        {recon.unexplainedCents !== 0 && (
          <div className="text-[11px] text-red-600 mt-1">Sem explicação: {money(recon.unexplainedCents)}.</div>
        )}
      </div>
    </section>
  );
}
