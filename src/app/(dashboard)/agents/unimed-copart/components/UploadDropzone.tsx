"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/agents/unimed-copart/components/UploadDropzone.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Agente Coparticipação Unimed
 * AUTOR:   GenteSync Engineering
 * DATA:    24/11/2026
 * VERSÃO:  2.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Seleção da planilha da Unimed (.xlsx, .xls ou .csv) e da COMPETÊNCIA do lote (mês da fatura).
 * Ao escolher o arquivo, a competência vem sugerida pelo nome ("SEBRAE CE 11.2026.CSV" → 11/2026;
 * sem mês no nome, o mês atual) e o usuário confirma ou corrige antes de importar. Cada importação
 * vira um lote novo.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação do componente UploadDropzone.
 * - [03/12/2026] v2.0.0: Competência do lote (sugerida pelo nome do arquivo) e aceite de .csv.
 * =========================================================================================
 */

import { useRef, useState } from "react";
import { FileSpreadsheet, UploadCloud, X } from "lucide-react";
import { formatCompetence, isCompetenceInput, suggestCompetence } from "@/modules/unimed/batch";

interface UploadDropzoneProps {
  uploading: boolean;
  disabled?: boolean;
  /** Importa o arquivo como um lote novo da competência informada (`AAAA-MM`). */
  onSubmit: (file: File, competencia: string) => void;
}

export function UploadDropzone({ uploading, disabled, onSubmit }: UploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [competencia, setCompetencia] = useState("");

  function chooseFile(selected: File) {
    setFile(selected);
    setCompetencia(suggestCompetence(selected.name, new Date().toISOString().slice(0, 10)));
  }

  const valid = isCompetenceInput(competencia);

  return (
    <div className="bg-white rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center">
      <div className="mx-auto h-12 w-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-3">
        <FileSpreadsheet className="h-6 w-6" />
      </div>
      <h3 className="text-base font-bold text-slate-900">Importar Fatura Unimed (.xlsx / .xls / .csv)</h3>
      <p className="text-xs text-slate-500 mt-1 mb-4">
        Cada importação vira um lote. O motor de Data Quality valida automaticamente CPF, Data de Sinistro e valores.
      </p>

      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="hidden"
        onChange={(e) => {
          const selected = e.target.files?.[0];
          if (selected) chooseFile(selected);
          e.target.value = "";
        }}
      />

      {!file ? (
        <button
          type="button"
          disabled={uploading || disabled}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition"
        >
          <UploadCloud className="h-4 w-4" />
          Selecionar Planilha
        </button>
      ) : (
        <div className="max-w-md mx-auto space-y-4 text-left">
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm">
            <span className="truncate font-medium text-slate-800" title={file.name}>
              {file.name}
            </span>
            <button
              type="button"
              disabled={uploading}
              onClick={() => setFile(null)}
              className="text-slate-500 hover:text-slate-800"
              title="Trocar arquivo"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Competência da fatura (mês do lote)</label>
            <input
              type="month"
              value={competencia}
              onChange={(e) => setCompetencia(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <p className="text-[11px] text-slate-500 mt-1">
              {valid
                ? `O lote será identificado como ${formatCompetence(competencia)}. A competência da folha vem preenchida com o mesmo mês.`
                : "Informe o mês e o ano da fatura."}
            </p>
          </div>

          <button
            type="button"
            disabled={uploading || disabled || !valid}
            onClick={() => onSubmit(file, competencia)}
            className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition"
          >
            <UploadCloud className="h-4 w-4" />
            {uploading ? "Lendo e saneando planilha..." : "Importar como novo lote"}
          </button>
        </div>
      )}
    </div>
  );
}
