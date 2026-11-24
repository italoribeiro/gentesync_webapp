"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/agents/unimed-copart/components/UploadDropzone.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Agente Coparticipação Unimed
 * AUTOR:   GenteSync Engineering
 * DATA:    24/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Zona de seleção de planilha Excel (.xlsx / .xls) da Unimed com disparo controlado.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação do componente UploadDropzone.
 * =========================================================================================
 */

import { useRef } from "react";
import { FileSpreadsheet, UploadCloud } from "lucide-react";

interface UploadDropzoneProps {
  uploading: boolean;
  disabled?: boolean;
  onFileSelected: (file: File) => void;
}

export function UploadDropzone({
  uploading,
  disabled,
  onFileSelected,
}: UploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <div className="bg-white rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center">
      <div className="mx-auto h-12 w-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-3">
        <FileSpreadsheet className="h-6 w-6" />
      </div>
      <h3 className="text-base font-bold text-slate-900">
        Importar Fatura Unimed (.xlsx / .xls)
      </h3>
      <p className="text-xs text-slate-500 mt-1 mb-4">
        O motor de Data Quality valida automaticamente CPF, Data de Sinistro e valores.
      </p>

      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFileSelected(file);
          e.target.value = "";
        }}
      />

      <button
        type="button"
        disabled={uploading || disabled}
        onClick={() => inputRef.current?.click()}
        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition"
      >
        <UploadCloud className="h-4 w-4" />
        {uploading ? "Lendo e saneando planilha..." : "Selecionar Planilha Excel"}
      </button>
    </div>
  );
}