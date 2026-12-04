"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/components/confirm-dialog.tsx
 * CAMADA:  Presentation / Widget compartilhado (Diálogo de confirmação)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    03/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Substitui o `window.confirm` do navegador ("localhost:3000 diz") por um diálogo no padrão visual
 * do sistema. Uso, em qualquer tela:
 *
 *   const confirm = useConfirm();
 *   if (await confirm({ title: "Excluir carga?", message: "...", tone: "danger" })) { ... }
 *
 * - Botões padrão "Sim" e "Não" (podem ser trocados); devolve `true` só no "Sim".
 * - Tons: `danger` (ações destrutivas, foco inicial no "Não"), `warning` e `info`.
 * - Esc, clique fora e "Não" respondem `false`. Acessível: `role="alertdialog"`, título e texto
 *   ligados por `aria-labelledby`/`aria-describedby`, foco preso nos botões.
 * - Uma pergunta por vez: uma nova chamada responde `false` à anterior.
 * O `ConfirmDialogProvider` fica no layout raiz (`app/layout.tsx`).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: agente Unimed (Excluir Carga, Reverter Envelope, planilha complementar), Equipe,
 *   painel de administração (planos, campanhas, cupons, descontos, cortesia, autenticadores)
 *
 * CHANGELOG:
 * - [03/12/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { AlertTriangle, HelpCircle, Trash2 } from "lucide-react";

export type ConfirmTone = "danger" | "warning" | "info";

export interface ConfirmOptions {
  title: string;
  /** Texto explicativo (quebras de linha são mantidas). */
  message?: ReactNode;
  /** Padrão: "Sim". */
  confirmLabel?: string;
  /** Padrão: "Não". */
  cancelLabel?: string;
  /** Padrão: `info`. */
  tone?: ConfirmTone;
}

type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

const TONES: Record<ConfirmTone, { icon: typeof Trash2; iconBox: string; button: string }> = {
  danger: {
    icon: Trash2,
    iconBox: "bg-red-50 text-red-600",
    button: "bg-red-600 hover:bg-red-700 focus-visible:ring-red-500",
  },
  warning: {
    icon: AlertTriangle,
    iconBox: "bg-amber-50 text-amber-600",
    button: "bg-amber-600 hover:bg-amber-700 focus-visible:ring-amber-500",
  },
  info: {
    icon: HelpCircle,
    iconBox: "bg-blue-50 text-blue-600",
    button: "bg-blue-600 hover:bg-blue-700 focus-visible:ring-blue-500",
  },
};

interface PendingConfirm {
  options: ConfirmOptions;
  resolve: (value: boolean) => void;
}

/**
 * Pergunta de confirmação no padrão do sistema. Precisa do `ConfirmDialogProvider` acima.
 */
export function useConfirm(): ConfirmFn {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("useConfirm precisa do ConfirmDialogProvider (app/layout.tsx).");
  return confirm;
}

export function ConfirmDialogProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);
  const pendingRef = useRef<PendingConfirm | null>(null);

  const confirm = useCallback<ConfirmFn>((options) => {
    // Uma pergunta por vez: a anterior (se houver) é respondida com "Não".
    pendingRef.current?.resolve(false);
    return new Promise<boolean>((resolve) => {
      const next = { options, resolve };
      pendingRef.current = next;
      setPending(next);
    });
  }, []);

  const answer = useCallback((value: boolean) => {
    pendingRef.current?.resolve(value);
    pendingRef.current = null;
    setPending(null);
  }, []);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {pending && <ConfirmDialog options={pending.options} onAnswer={answer} />}
    </ConfirmContext.Provider>
  );
}

function ConfirmDialog({ options, onAnswer }: { options: ConfirmOptions; onAnswer: (value: boolean) => void }) {
  const tone = TONES[options.tone ?? "info"];
  const Icon = tone.icon;
  const titleId = useId();
  const messageId = useId();
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  const confirmRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    // Ação destrutiva começa com o foco no "Não" (Enter não apaga nada por engano).
    (options.tone === "danger" ? cancelRef : confirmRef).current?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onAnswer(false);
      }
      if (event.key === "Tab") {
        // Mantém o foco entre os dois botões enquanto o diálogo está aberto.
        event.preventDefault();
        const next = document.activeElement === cancelRef.current ? confirmRef.current : cancelRef.current;
        next?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [options.tone, onAnswer]);

  return (
    <div className="fixed inset-0 z-60 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label={options.cancelLabel ?? "Não"}
        tabIndex={-1}
        onClick={() => onAnswer(false)}
        className="absolute inset-0 bg-slate-900/50 backdrop-blur-[2px] cursor-default"
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={options.message ? messageId : undefined}
        className="relative w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-200 p-6"
      >
        <div className="flex items-start gap-4">
          <div className={`h-11 w-11 shrink-0 rounded-xl flex items-center justify-center ${tone.iconBox}`}>
            <Icon className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h2 id={titleId} className="text-base font-semibold text-slate-900">
              {options.title}
            </h2>
            {options.message && (
              <div id={messageId} className="mt-1.5 text-sm text-slate-600 whitespace-pre-line">
                {options.message}
              </div>
            )}
          </div>
        </div>

        <div className="mt-6 flex justify-center gap-3">
          <button
            ref={cancelRef}
            type="button"
            onClick={() => onAnswer(false)}
            className="min-w-24 px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2"
          >
            {options.cancelLabel ?? "Não"}
          </button>
          <button
            ref={confirmRef}
            type="button"
            onClick={() => onAnswer(true)}
            className={`min-w-24 px-4 py-2 rounded-lg text-sm font-semibold text-white focus:outline-hidden focus-visible:ring-2 focus-visible:ring-offset-2 ${tone.button}`}
          >
            {options.confirmLabel ?? "Sim"}
          </button>
        </div>
      </div>
    </div>
  );
}
