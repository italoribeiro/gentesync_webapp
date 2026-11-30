"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/components/TotpEnrollment.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Painel de Administração
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Cadastro de um app autenticador (TOTP) no usuário administrador: nome do autenticador (ex.:
 * "Euder", "Italo"), QR Code e chave para digitar, e confirmação com o código de 6 dígitos.
 * Cada pessoa cadastra o seu; qualquer autenticador cadastrado libera o painel. Usa o Supabase
 * Auth MFA no navegador; ao confirmar, a sessão passa a `aal2` e `onEnrolled` é chamado.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/supabase/client.ts`, `src/components/copy-field.tsx`
 * - Consumido por: `admin/mfa/components/MfaGate.tsx`, `admin/(painel)/security/page.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { useState } from "react";
import { AlertBanner } from "@/components/alert-banner";
import { CopyField } from "@/components/copy-field";
import { createClient } from "@/lib/supabase/client";

interface TotpEnrollmentProps {
  /** Nome sugerido para o autenticador. */
  defaultName?: string;
  onEnrolled: (friendlyName: string) => void;
}

interface PendingEnrollment {
  factorId: string;
  qrCode: string;
  secret: string;
  friendlyName: string;
}

export function TotpEnrollment({ defaultName = "", onEnrolled }: TotpEnrollmentProps) {
  const [friendlyName, setFriendlyName] = useState(defaultName);
  const [pending, setPending] = useState<PendingEnrollment | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleStart() {
    const name = friendlyName.trim();
    if (name.length < 2) {
      setError("Dê um nome ao autenticador (ex.: seu primeiro nome).");
      return;
    }

    setBusy(true);
    setError(null);
    const supabase = createClient();

    try {
      // Remove tentativas anteriores não confirmadas com o mesmo nome (o nome precisa ser único).
      const { data: factors } = await supabase.auth.mfa.listFactors();
      for (const factor of factors?.all ?? []) {
        if (factor.status !== "verified" && factor.friendly_name === name) {
          await supabase.auth.mfa.unenroll({ factorId: factor.id });
        }
      }

      const { data, error: enrollError } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: name,
      });

      if (enrollError || !data) throw enrollError ?? new Error("Falha ao gerar o QR Code.");

      setPending({
        factorId: data.id,
        qrCode: data.totp.qr_code,
        secret: data.totp.secret,
        friendlyName: name,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Falha ao gerar o QR Code.");
    } finally {
      setBusy(false);
    }
  }

  async function handleVerify() {
    if (!pending) return;
    setBusy(true);
    setError(null);

    const { error: verifyError } = await createClient().auth.mfa.challengeAndVerify({
      factorId: pending.factorId,
      code: code.trim(),
    });

    setBusy(false);

    if (verifyError) {
      setError("Código inválido ou expirado. Confira o horário do celular e tente de novo.");
      return;
    }

    onEnrolled(pending.friendlyName);
  }

  return (
    <div className="space-y-4">
      {error && <AlertBanner variant="error">{error}</AlertBanner>}

      {!pending ? (
        <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
          <label className="flex-1 space-y-1.5">
            <span className="text-xs font-medium text-slate-600">Nome do autenticador</span>
            <input
              value={friendlyName}
              onChange={(event) => setFriendlyName(event.target.value)}
              placeholder="Ex.: Euder"
              maxLength={40}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </label>
          <button
            type="button"
            onClick={handleStart}
            disabled={busy}
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold"
          >
            {busy ? "Aguarde..." : "Gerar QR Code"}
          </button>
        </div>
      ) : (
        <div className="flex flex-col md:flex-row gap-6 items-start">
          {/* eslint-disable-next-line @next/next/no-img-element -- QR Code (SVG) gerado pelo Supabase Auth */}
          <img
            src={pending.qrCode}
            alt="QR Code para cadastrar o app autenticador"
            width={176}
            height={176}
            className="h-44 w-44 rounded-lg border border-slate-200 bg-white p-2 shrink-0"
          />
          <div className="flex-1 w-full space-y-4">
            <p className="text-sm text-slate-700">
              Leia o QR Code no app autenticador (Google Authenticator, Microsoft Authenticator, 1Password
              etc.) ou digite a chave abaixo. Depois informe o código de 6 dígitos que o app mostrar.
            </p>
            <CopyField label="Chave (para digitar no app)" value={pending.secret} />
            <div className="flex gap-2 items-end">
              <label className="space-y-1.5">
                <span className="text-xs font-medium text-slate-600">Código</span>
                <input
                  value={code}
                  onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="000000"
                  className="w-32 rounded-lg border border-slate-200 px-3 py-2 text-sm font-mono tracking-widest"
                />
              </label>
              <button
                type="button"
                onClick={handleVerify}
                disabled={busy || code.length !== 6}
                className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold"
              >
                {busy ? "Conferindo..." : "Confirmar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
