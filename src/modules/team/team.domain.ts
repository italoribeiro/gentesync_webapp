/**
 * =========================================================================================
 * ARQUIVO: src/modules/team/team.domain.ts
 * CAMADA:  Domain / Business Rules (Módulo Gestão de Equipe & RBAC)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Valida e sanitiza os dados de cadastro direto de colaboradores (Operador DP,
 * Visualizador ou Administrador) realizados pelo usuário Master da organização:
 * - Impede atribuição direta do papel `owner`.
 * - Exige e-mail válido, nome completo e senha inicial com mínimo de 8 caracteres.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação das regras de validação para cadastro direto de equipe.
 * =========================================================================================
 */

export type AssignableTeamRole = "admin" | "operator" | "viewer";

export interface DirectMemberInput {
  fullName: string;
  email: string;
  password: string;
  role: AssignableTeamRole;
}

const ALLOWED_ROLES: AssignableTeamRole[] = ["admin", "operator", "viewer"];

/**
 * Valida e normaliza os dados para criação direta de um membro da equipe.
 */
export function validateDirectMemberInput(raw: {
  fullName?: unknown;
  email?: unknown;
  password?: unknown;
  role?: unknown;
}): { ok: true; data: DirectMemberInput } | { ok: false; error: string } {
  const fullName = String(raw.fullName ?? "").trim();
  const email = String(raw.email ?? "").trim().toLowerCase();
  const password = String(raw.password ?? "");
  const role = String(raw.role ?? "operator").trim() as AssignableTeamRole;

  if (fullName.length < 3) {
    return { ok: false, error: "Informe o nome completo do colaborador." };
  }

  if (!email || !email.includes("@")) {
    return { ok: false, error: "Informe um e-mail válido." };
  }

  if (password.length < 8) {
    return {
      ok: false,
      error: "A senha inicial deve ter no mínimo 8 caracteres.",
    };
  }

  if (!ALLOWED_ROLES.includes(role)) {
    return {
      ok: false,
      error: "Perfil inválido. Escolha Administrador, Operador DP ou Visualizador.",
    };
  }

  return {
    ok: true,
    data: { fullName, email, password, role },
  };
}