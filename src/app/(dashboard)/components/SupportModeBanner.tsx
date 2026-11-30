"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/components/SupportModeBanner.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    30/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Faixa fixa no topo do sistema do cliente quando o administrador da plataforma está em modo
 * suporte: empresa, horário em que o acesso expira e o botão "Sair do modo suporte" (volta à
 * ficha da empresa no painel). Só aparece para o vínculo de suporte; o cliente não a vê.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consome: `POST /api/support/exit`
 * - Consumido por: `app/(dashboard)/layout.tsx`
 *
 * CHANGELOG:
 * - [30/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import { LifeBuoy } from "lucide-react";
import { formatDateTime } from "@/modules/admin/admin-labels";

interface SupportModeBannerProps {
  orgName: string;
  expiresAt: string;
}

export function SupportModeBanner({ orgName, expiresAt }: SupportModeBannerProps) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  async function handleExit() {
    setLeaving(true);
    let target = "/admin/clients";
    try {
      const response = await fetch("/api/support/exit", { method: "POST" });
      const payload = await response.json().catch(() => ({}));
      target = payload?.data?.redirectTo ?? target;
    } finally {
      router.push(target);
      router.refresh();
    }
  }

  return (
    <div className="sticky top-0 z-30 bg-amber-500 text-amber-950 px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-sm">
      <span className="inline-flex items-center gap-2 font-medium">
        <LifeBuoy className="h-4 w-4" />
        Modo suporte em <strong>{orgName}</strong> · expira às {formatDateTime(expiresAt)}
      </span>
      <button
        type="button"
        onClick={handleExit}
        disabled={leaving}
        className="rounded-lg bg-amber-950 text-amber-50 px-3 py-1 text-xs font-semibold disabled:opacity-60"
      >
        {leaving ? "Saindo..." : "Sair do modo suporte"}
      </button>
    </div>
  );
}
