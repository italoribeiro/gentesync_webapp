"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/components/side-panel.tsx
 * CAMADA:  Presentation / UI Widget (Compartilhado)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    01/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Painel lateral sobreposto (drawer) para criar/editar sem sair da lista: título, descrição,
 * conteúdo rolável e rodapé fixo com ações. Fecha no "X", no fundo escuro e na tecla Esc.
 * Somente apresentação.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: telas do painel de administração (planos, campanhas, cupons)
 *
 * CHANGELOG:
 * - [01/12/2026] v1.0.0: Criação do widget SidePanel.
 * =========================================================================================
 */

import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

interface SidePanelProps {
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  footer?: ReactNode;
  /** Largura: `md` (formulários) ou `xl` (prévias). */
  width?: "md" | "xl";
  children?: ReactNode;
}

export function SidePanel({ open, title, description, onClose, footer, width = "md", children }: SidePanelProps) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="Fechar" onClick={onClose} className="absolute inset-0 bg-slate-900/40" />
      <div className={`relative h-full w-full ${width === "xl" ? "max-w-6xl" : "max-w-xl"} bg-white shadow-xl flex flex-col`}>
        <header className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">{title}</h2>
            {description && <p className="text-xs text-slate-500 mt-0.5">{description}</p>}
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="rounded-lg p-1 text-slate-500 hover:bg-slate-100">
            <X className="h-5 w-5" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-5">{children}</div>
        {footer && <footer className="border-t border-slate-200 px-6 py-3 flex justify-end gap-2">{footer}</footer>}
      </div>
    </div>
  );
}
