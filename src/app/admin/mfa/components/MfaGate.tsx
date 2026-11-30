"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/mfa/components/MfaGate.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Painel de Administração
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Segunda etapa de entrada no painel. Se o administrador já tem autenticador, pede o código de
 * 6 dígitos (escolhendo qual autenticador, quando houver mais de um). Se ainda não tem nenhum
 * (primeiro acesso), cadastra o primeiro (`TotpEnrollment`). Ao confirmar, a sessão passa a
 * `aal2` e o painel abre.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/supabase/client.ts`, `admin/components/TotpEnrollment.tsx`
 * - Consumido por: `admin/mfa/page.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { AlertBanner } from "@/components/alert-banner";
import { ViewCard } from "@/components/view-card";
import { createClient } from "@/lib/supabase/client";
import { TotpEnrollment } from "../../components/TotpEnrollment";

interface VerifiedFactor {
  id: string;
  name: string;
}

export function MfaGate() {
  const router = useRouter();
  const [factors, setFactors] = useState<VerifiedFactor[] | null>(null);
  const [factorId, setFactorId] = useState<string>("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    createClient()
      .auth.mfa.listFactors()
      .then(({ data, error: listError }) => {
        if (listError) {
          setError(listError.message);
          setFactors([]);
          return;
        }
        const verified = (data?.totp ?? []).map((factor) => ({
          id: factor.id,
          name: factor.friendly_name || "Autenticador",
        }));
        setFactors(verified);
        setFactorId(verified[0]?.id ?? "");
      });
  }, []);

  function openPanel() {
    router.replace("/admin");
    router.refresh();
  }

  async function handleVerify() {
    setBusy(true);
    setError(null);
    const { error: verifyError } = await createClient().auth.mfa.challengeAndVerify({
      factorId,
      code: code.trim(),
    });
    setBusy(false);

    if (verifyError) {
      setError("Código inválido ou expirado. Confira o horário do celular e tente de novo.");
      return;
    }
    openPanel();
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-xl">
        <ViewCard
          padding="lg"
          title="Painel de administração"
          description="Confirme o acesso com o app autenticador."
          icon={
            <div className="h-12 w-12 rounded-xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <ShieldCheck className="h-6 w-6" />
            </div>
          }
        >
          {factors === null && <p className="text-sm text-slate-500">Carregando...</p>}

          {factors !== null && factors.length === 0 && (
            <div className="space-y-4">
              <AlertBanner variant="info" title="Primeiro acesso">
                Cadastre um app autenticador para proteger o painel. Depois, outras pessoas da equipe podem
                cadastrar o próprio autenticador em &quot;Autenticadores&quot;.
              </AlertBanner>
              <TotpEnrollment
                onEnrolled={async (name) => {
                  // Sessão já em aal2: registra o primeiro autenticador na auditoria do painel.
                  await fetch("/api/admin/security-log", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "mfa.enroll", factorName: name }),
                  }).catch(() => undefined);
                  openPanel();
                }}
              />
            </div>
          )}

          {factors !== null && factors.length > 0 && (
            <div className="space-y-4">
              {error && <AlertBanner variant="error">{error}</AlertBanner>}
              {factors.length > 1 && (
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-600">Autenticador</span>
                  <select
                    value={factorId}
                    onChange={(event) => setFactorId(event.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    {factors.map((factor) => (
                      <option key={factor.id} value={factor.id}>
                        {factor.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="flex gap-2 items-end">
                <label className="space-y-1.5">
                  <span className="text-xs font-medium text-slate-600">Código de 6 dígitos</span>
                  <input
                    value={code}
                    onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                    onKeyDown={(event) => event.key === "Enter" && code.length === 6 && handleVerify()}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    placeholder="000000"
                    className="w-36 rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tracking-widest"
                  />
                </label>
                <button
                  type="button"
                  onClick={handleVerify}
                  disabled={busy || code.length !== 6}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold"
                >
                  {busy ? "Conferindo..." : "Entrar"}
                </button>
              </div>
            </div>
          )}
        </ViewCard>
      </div>
    </div>
  );
}
