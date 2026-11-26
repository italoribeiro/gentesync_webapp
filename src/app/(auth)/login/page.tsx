"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(auth)/login/page.tsx
 * CAMADA:  Presentation / Authentication Page (Login & Cadastro Inicial)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    26/11/2026
 * VERSÃO:  2.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * - Aba "Entrar": autentica o usuário e direciona para `/dashboard` (o layout do servidor
 *   redireciona automaticamente para `/onboarding` caso o usuário ainda não tenha empresa).
 * - Aba "Criar Conta": solicita apenas E-mail corporativo e Senha; se a sessão for criada
 *   na hora, leva direto ao `/onboarding` completo. Se o Supabase exigir confirmação de
 *   e-mail, orienta o usuário a confirmar e entrar.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Tela inicial de login e cadastro simples de empresa.
 * - [26/11/2026] v2.0.0: Refatoração para fluxo automático de onboarding empresarial
 *   completo (`/onboarding`) com delegação da regra para `account.service.ts`.
 * =========================================================================================
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  Sparkles,
} from "lucide-react";
import {
  signInWithEmail,
  signUpAccountOnly,
} from "@/modules/auth/account.service";

type AuthMode = "login" | "signup";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<AuthMode>("login");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setSubmitting(true);

    try {
      if (mode === "login") {
        await signInWithEmail(email, password);
        router.push("/dashboard");
        router.refresh();
      } else {
        const result = await signUpAccountOnly(email, password);

        if (result.requiresEmailConfirmation) {
          setInfo(
            "Conta criada! Confirme o link enviado ao seu e-mail e depois faça login para completar o cadastro da sua empresa."
          );
          setMode("login");
        } else {
          router.push("/onboarding");
          router.refresh();
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao autenticar.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 p-8 shadow-xs space-y-6">
        {/* Identidade */}
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-blue-600 text-white flex items-center justify-center shrink-0">
            <Sparkles className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900 tracking-tight">
              GenteSync
            </h1>
            <p className="text-xs text-slate-500">
              Agentes Inteligentes para RH &amp; TOTVS RM
            </p>
          </div>
        </div>

        {/* Alternador Entrar / Criar Conta */}
        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100">
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`py-2 rounded-lg text-sm font-semibold transition ${
              mode === "login"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Entrar
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("signup");
              setError(null);
            }}
            className={`py-2 rounded-lg text-sm font-semibold transition ${
              mode === "signup"
                ? "bg-white text-slate-900 shadow-2xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Criar Conta
          </button>
        </div>

        {/* Alertas */}
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {info && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-700 flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{info}</span>
          </div>
        )}

        {/* Formulário */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              E-mail corporativo
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nome@empresa.com.br"
                className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Senha {mode === "signup" && "(mín. 8 caracteres)"}
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="password"
                required
                minLength={mode === "signup" ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl border border-slate-300 pl-10 pr-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition shadow-xs"
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === "login"
              ? submitting
                ? "Entrando..."
                : "Entrar no GenteSync"
              : submitting
                ? "Criando conta..."
                : "Criar Conta e Cadastrar Empresa"}
          </button>
        </form>
      </div>
    </div>
  );
}