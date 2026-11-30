"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/settings/components/SettingRow.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Painel de Administração
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Um parâmetro: rótulo, explicação, faixa válida, valor atual, novo valor e motivo. Valida a
 * faixa na tela (o servidor valida de novo) e devolve o novo valor por `onSave`.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `admin/(painel)/settings/page.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { useState } from "react";
import { formatDateTime } from "@/modules/admin/admin-labels";
import type { AdminSettingView } from "@/services/admin.service";

interface SettingRowProps {
  setting: AdminSettingView;
  saving: boolean;
  onSave: (value: number, reason: string) => void;
}

export function SettingRow({ setting, saving, onSave }: SettingRowProps) {
  const [value, setValue] = useState(String(setting.value));
  const [reason, setReason] = useState("");
  const numeric = Number(value);
  const valid = value.trim() !== "" && Number.isInteger(numeric) && numeric >= setting.min && numeric <= setting.max;
  const changed = valid && numeric !== setting.value;

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
      <div>
        <p className="text-sm font-semibold text-slate-900">{setting.label}</p>
        <p className="text-xs text-slate-500">{setting.help}</p>
        <p className="text-[11px] text-slate-400 mt-1">
          Faixa: {setting.min} a {setting.max} {setting.unit} · padrão {setting.defaultValue} · alterado em{" "}
          {formatDateTime(setting.updatedAt)}
        </p>
      </div>
      <div className="flex flex-col md:flex-row gap-3 md:items-end">
        <label className="space-y-1">
          <span className="text-xs text-slate-600">Valor ({setting.unit})</span>
          <input
            value={value}
            onChange={(event) => setValue(event.target.value.replace(/\D/g, ""))}
            inputMode="numeric"
            className="w-36 rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
        </label>
        <label className="flex-1 space-y-1">
          <span className="text-xs text-slate-600">Motivo (vai para a auditoria)</span>
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={500}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
          />
        </label>
        <button
          type="button"
          onClick={() => onSave(numeric, reason)}
          disabled={saving || !changed}
          className="px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold"
        >
          {saving ? "Salvando..." : "Salvar"}
        </button>
      </div>
      {!valid && <p className="text-xs text-red-700">Informe um valor entre {setting.min} e {setting.max}.</p>}
    </div>
  );
}
