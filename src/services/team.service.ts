/**
 * =========================================================================================
 * ARQUIVO: src/services/team.service.ts
 * CAMADA:  Frontend Service (Gestão de Equipe)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  2.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Encapsula as chamadas HTTP para listagem, cadastro direto e remoção de membros da
 * organização.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação inicial do serviço de equipe.
 * - [25/11/2026] v2.0.0: Adicionado envio de nome completo e senha inicial para cadastro
 *   direto pelo Master.
 * =========================================================================================
 */

export interface TeamMember {
  user_id: string;
  email: string;
  role: "owner" | "admin" | "operator" | "viewer";
  created_at: string;
}

export interface TeamListResponse {
  currentUserId: string;
  members: TeamMember[];
}

export async function fetchTeamMembers(): Promise<TeamListResponse> {
  const res = await fetch("/api/settings/team", { cache: "no-store" });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Erro ao carregar equipe.");
  return data as TeamListResponse;
}

export async function createDirectTeamMember(payload: {
  fullName: string;
  email: string;
  password: string;
  role: string;
}): Promise<void> {
  const res = await fetch("/api/settings/team", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Erro ao cadastrar colaborador.");
}

export async function removeTeamMember(userId: string): Promise<void> {
  const res = await fetch("/api/settings/team", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ userId }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Erro ao remover usuário.");
}