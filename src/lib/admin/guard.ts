/**
 * =========================================================================================
 * ARQUIVO: src/lib/admin/guard.ts
 * CAMADA:  Core / Segurança (Guarda do Painel de Administração)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Somente administradores da plataforma (`platform_admins`) acessam o `/admin`, e somente com
 * MFA concluído na sessão (claim `aal = aal2`, verificada por `getClaims()`). Etapas:
 * - sem sessão: 401 / redireciona para `/login`;
 * - sessão de quem não é administrador: 404 (não revela que o painel existe);
 * - administrador sem MFA nesta sessão: 403 / redireciona para `/admin/mfa`.
 * As consultas do painel usam a `service_role` (enxergam todas as empresas); por isso esta
 * guarda é obrigatória em toda página e rota do painel.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Tabela: `platform_admins` (migration 007)
 * - Consumido por: `src/app/admin/**`, `src/app/api/admin/**`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { notFound, redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export interface PlatformAdminContext {
  userId: string;
  email: string | null;
  label: string;
}

export type AdminGateResult =
  | { status: "anonymous" }
  | { status: "not_admin" }
  | { status: "needs_mfa"; admin: PlatformAdminContext }
  | { status: "ok"; admin: PlatformAdminContext };

/**
 * Erro do painel convertido em resposta HTTP por `adminErrorResponse`.
 */
export class AdminAccessError extends Error {
  constructor(
    message: string,
    public readonly httpStatus: number
  ) {
    super(message);
    this.name = "AdminAccessError";
  }
}

/**
 * Avalia a sessão atual: anônimo, não administrador, administrador sem MFA ou liberado.
 */
export async function evaluateAdminGate(): Promise<AdminGateResult> {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;

  if (error || !claims?.sub) return { status: "anonymous" };

  const { data: row, error: adminError } = await createAdminClient()
    .from("platform_admins")
    .select("label")
    .eq("user_id", claims.sub)
    .maybeSingle();

  if (adminError) throw adminError;
  if (!row) return { status: "not_admin" };

  const admin: PlatformAdminContext = {
    userId: claims.sub,
    email: typeof claims.email === "string" ? claims.email : null,
    label: row.label as string,
  };

  return claims.aal === "aal2" ? { status: "ok", admin } : { status: "needs_mfa", admin };
}

/**
 * Indica se o usuário é administrador da plataforma (sem exigir MFA). Usado para desviar o
 * administrador do fluxo de onboarding das empresas.
 */
export async function isPlatformAdmin(userId: string): Promise<boolean> {
  const { data } = await createAdminClient()
    .from("platform_admins")
    .select("user_id")
    .eq("user_id", userId)
    .maybeSingle();
  return Boolean(data);
}

/**
 * Guarda das páginas do painel (exceto a de MFA).
 */
export async function requirePlatformAdminPage(): Promise<PlatformAdminContext> {
  const gate = await evaluateAdminGate();
  if (gate.status === "anonymous") redirect("/login");
  if (gate.status === "not_admin") notFound();
  if (gate.status === "needs_mfa") redirect("/admin/mfa");
  return gate.admin;
}

/**
 * Guarda das rotas de API do painel.
 *
 * @throws {AdminAccessError} 401, 404 ou 403 (MFA pendente)
 */
export async function requirePlatformAdminApi(): Promise<PlatformAdminContext> {
  const gate = await evaluateAdminGate();
  if (gate.status === "anonymous") throw new AdminAccessError("Usuário não autenticado.", 401);
  if (gate.status === "not_admin") throw new AdminAccessError("Não encontrado.", 404);
  if (gate.status === "needs_mfa") {
    throw new AdminAccessError("Confirme o acesso com o app autenticador.", 403);
  }
  return gate.admin;
}

/**
 * Converte erros conhecidos do painel em resposta HTTP (nulo para os demais).
 */
export function adminErrorResponse(error: unknown): NextResponse | null {
  if (error instanceof AdminAccessError) {
    return NextResponse.json({ status: "ERRO", mensagem: error.message }, { status: error.httpStatus });
  }
  if (error instanceof ZodError) {
    const detail = error.issues
      .map((issue) => `${issue.path.join(".") || "corpo"}: ${issue.message}`)
      .join("; ");
    return NextResponse.json(
      { status: "ERRO", mensagem: `Requisição inválida (${detail}).` },
      { status: 400 }
    );
  }
  return null;
}
