"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/settings/team/page.tsx
 * CAMADA:  Presentation / Gestão de Equipe & Vínculo RBAC
 * PRODUTO: GenteSync Enterprise SaaS
 * =========================================================================================
 */

import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import {
  addTeamMember,
  fetchTeamMembers,
  removeTeamMember,
  TeamMember,
} from "@/services/team.service";

const ROLE_LABELS: Record<string, string> = {
  owner: "Proprietário",
  admin: "Administrador",
  operator: "Operador DP",
  viewer: "Visualizador",
};

export default function TeamSettingsPage() {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>("");
  const [loading, setLoading] = useState(true);

  const [email, setEmail] = useState("");
  const [role, setRole] = useState("operator");
  const [submitting, setSubmitting] = useState(false);

  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function loadTeam() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchTeamMembers();
      setMembers(res.members);
      setCurrentUserId(res.currentUserId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao carregar equipe.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadTeam();
  }, []);

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      await addTeamMember(email, role);
      setSuccess(`Usuário ${email} vinculado com sucesso.`);
      setEmail("");
      await loadTeam();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao vincular usuário.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemove(member: TeamMember) {
    if (!confirm(`Remover o acesso de ${member.email}?`)) return;
    setError(null);
    setSuccess(null);

    try {
      await removeTeamMember(member.user_id);
      setSuccess(`Acesso de ${member.email} removido.`);
      await loadTeam();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao remover usuário.");
    }
  }

  return (
    <div className="space-y-8 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2.5">
          <Users className="h-6 w-6 text-violet-600" />
          Equipe &amp; Usuários
        </h1>
        <p className="text-sm text-slate-500 mt-1">
          Vincule outros membros da sua equipe de RH/DP à empresa e defina o nível de permissão (RBAC).
        </p>
      </div>

      {/* Formulário para vincular usuário */}
      <form
        onSubmit={handleAddMember}
        className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-4"
      >
        <div className="text-sm font-bold text-slate-800 flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-blue-600" />
          Vincular Usuário à Empresa
        </div>
        <p className="text-xs text-slate-500">
          O colaborador precisa ter criado uma conta no GenteSync antes de ser vinculado pelo e-mail.
        </p>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="email.colaborador@empresa.com.br"
            className="sm:col-span-2 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />

          <select
            value={role}
            onChange={(e) => setRole(e.target.value)}
            className="rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="admin">Administrador</option>
            <option value="operator">Operador DP</option>
            <option value="viewer">Visualizador</option>
          </select>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition"
          >
            <UserPlus className="h-4 w-4" />
            {submitting ? "Vinculando..." : "Vincular Usuário"}
          </button>
        </div>
      </form>

      {/* Alertas */}
      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}

      {/* Lista de Membros */}
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-2xs">
        <div className="px-6 py-4 border-b border-slate-200 text-sm font-bold text-slate-800">
          Membros Vinculados ({members.length})
        </div>

        {loading ? (
          <div className="p-6 text-sm text-slate-500">Carregando membros...</div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {members.map((member) => {
              const isSelf = member.user_id === currentUserId;
              const isOwner = member.role === "owner";

              return (
                <li
                  key={member.user_id}
                  className="px-6 py-4 flex items-center justify-between gap-4"
                >
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {member.email}{" "}
                      {isSelf && (
                        <span className="ml-1.5 text-[11px] font-medium text-blue-600 bg-blue-50 px-2 py-0.5 rounded-full">
                          Você
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-1.5">
                      <ShieldCheck className="h-3.5 w-3.5 text-slate-400" />
                      <span>{ROLE_LABELS[member.role] ?? member.role}</span>
                    </div>
                  </div>

                  {!isOwner && !isSelf && (
                    <button
                      type="button"
                      onClick={() => handleRemove(member)}
                      title="Remover acesso"
                      className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}