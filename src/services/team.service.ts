/**
 * =========================================================================================
 * ARQUIVO: src/services/team.service.ts
 * CAMADA:  Frontend Service (Gestão de Equipe)
 * PRODUTO: GenteSync Enterprise SaaS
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

export async function addTeamMember(email: string, role: string): Promise<void> {
  const res = await fetch("/api/settings/team", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, role }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || "Erro ao vincular usuário.");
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