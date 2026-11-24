"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(auth)/login/page.tsx
 * CAMADA:  Presentation / UI (Acesso e Cadastro SaaS)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    24/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Ponto de entrada único do SaaS. Permite login de usuários existentes ou cadastro de uma
 * nova organização (Onboarding), redirecionando novos clientes direto ao Wizard do RM.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Implementação da tela de Login/Cadastro conectada ao auth.service.ts.
 * =========================================================================================
 */

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Lock, Mail, Sparkles } from "lucide-react";
import { signInWithEmail, signUpAndOnboard } from "@/services/auth.service";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [organizationName, setOrganizationName] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  /**
   * Submete o formulário delegando a regra de negócio para `auth.service.ts`.
   */
  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);

    try {
      if (mode === "login") {
        await signInWithEmail({ email, password });
        router.push("/agents/unimed-copart");
        router.refresh();
      } else {
        const result = await signUpAndOnboard({
          email,
          password,
          organizationName,
          cnpj,
        });

        if (result.requiresEmailConfirmation) {
          setInfoMsg(
            "Conta criada! Verifique sua caixa de entrada para confirmar o e-mail e fazer login."
          );
          setMode("login");
        } else {
          router.push("/settings/rm");
          router.refresh();
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erro inesperado.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
        <div className="flex items-center gap-2 mb-6">
          <div className="h-10 w-10 rounded-xl bg-blue-600 text-white flex items-center justify-center">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">GenteSync</h1>
            <p className="text-xs text-slate-500">
              Agentes Inteligentes para RH &amp; TOTVS RM
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg mb-6">
          <button
            type="button"
            onClick={() => setMode("login")}
            className={`py-2 text-sm font-medium rounded-md transition ${
              mode === "login"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Entrar
          </button>
          <button
            type="button"
            onClick={() => setMode("signup")}
            className={`py-2 text-sm font-medium rounded-md transition ${
              mode === "signup"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            Criar Empresa
          </button>
        </div>

        {errorMsg && (
          <div className="mb-4 rounded-lg bg-red-50 border border-red-200 p-3 text-sm text-red-700">
            {errorMsg}
          </div>
        )}

        {infoMsg && (
          <div className="mb-4 rounded-lg bg-emerald-50 border border-emerald-200 p-3 text-sm text-emerald-700">
            {infoMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {mode === "signup" && (
            <>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome da Empresa
                </label>
                <div className="relative">
                  <Building2 className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    value={organizationName}
                    onChange={(e) => setOrganizationName(e.target.value)}
                    placeholder="Ex: Grupo Horizonte Ltda"
                    className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  CNPJ (opcional)
                </label>
                <input
                  type="text"
                  value={cnpj}
                  onChange={(e) => setCnpj(e.target.value)}
                  placeholder="00.000.000/0001-00"
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              E-mail corporativo
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nome@empresa.com.br"
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Senha
            </label>
            <div className="relative">
              <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-3" />
              <input
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition"
          >
            {loading
              ? "Processando..."
              : mode === "login"
                ? "Acessar Painel"
                : "Criar Conta e Configurar RM"}
          </button>
        </form>
      </div>
    </div>
  );
}