"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/components/copy-field.tsx
 * CAMADA:  Presentation / UI Widget (Compartilhado)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Campo somente leitura com botão "Copiar" (ex.: Pix copia e cola, linha digitável). Mostra
 * "Copiado" por 2 segundos. Se a área de transferência não estiver disponível, seleciona o texto
 * para o usuário copiar manualmente. Somente apresentação: não conhece regras de negócio.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `billing/components/PixPaymentView.tsx`, `BoletoPaymentView.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação do widget CopyField.
 * =========================================================================================
 */

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

interface CopyFieldProps {
  label: string;
  value: string;
  /** Exibe o valor em várias linhas (textos longos como o Pix copia e cola). */
  multiline?: boolean;
}

export function CopyField({ label, value, multiline = false }: CopyFieldProps) {
  const [copied, setCopied] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement & HTMLInputElement>(null);

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      inputRef.current?.select();
    }
  }

  const fieldClass =
    "w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-200";

  return (
    <div className="space-y-1.5">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      <div className="flex flex-col sm:flex-row gap-2">
        {multiline ? (
          <textarea
            ref={inputRef}
            readOnly
            value={value}
            rows={3}
            aria-label={label}
            className={`${fieldClass} resize-none break-all`}
          />
        ) : (
          <input ref={inputRef} readOnly value={value} aria-label={label} className={fieldClass} />
        )}
        <button
          type="button"
          onClick={handleCopy}
          className="shrink-0 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 transition"
        >
          {copied ? (
            <Check className="h-4 w-4 text-emerald-600" />
          ) : (
            <Copy className="h-4 w-4" />
          )}
          {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
    </div>
  );
}
