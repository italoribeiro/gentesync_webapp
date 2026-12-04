"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/(dashboard)/settings/team/page.tsx
 * CAMADA:  Presentation / Gestão de Equipe & Cadastro Direto RBAC
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  2.0.1
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Permite ao usuário Master (`owner` ou `admin`) cadastrar diretamente Operadores DP,
 * Visualizadores ou Administradores com senha inicial, sem depender de SMTP externo.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Tela inicial de vínculo por e-mail.
 * - [25/11/2026] v2.0.0: Evoluída para cadastro direto (Nome, E-mail, Senha e Perfil).
 * - [02/12/2026] v2.0.1: Carga inicial sem setState síncrono no efeito (regra `react-hooks/set-state-in-effect`).
 * =========================================================================================
 */

import { useConfirm } from "@/components/confirm-dialog";
import { useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react";
import {
  createDirectTeamMember,
  fetchTeamMembers,
  removeTeamMember,
  TeamMember,
} from "@/services/team.service";

const ROLE_LABELS: Record<string, string> = {
  owner: "Proprietário (Master)",
  admin: "Administrador",
  operator: "Operador DP",
  viewer: "Visualizador (Somente Consulta)",
};

export default function TeamSettingsPage() {
  const confirm = useConfirm();
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string>("");
  const [loading, setLoading] = useState(true);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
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

  // Carga inicial: o estado só muda quando a resposta chega (`loading` já começa `true`).
  useEffect(() => {
    let active = true;
    fetchTeamMembers()
      .then((res) => {
        if (!active) return;
        setMembers(res.members);
        setCurrentUserId(res.currentUserId);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Erro ao carregar equipe.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  /**
   * Gera uma senha inicial segura de 10 caracteres para repassar ao colaborador.
   */
  function generateInitialPassword() {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789@#";
    let result = "";
    for (let i = 0; i < 10; i++) {
      result += chars[Math.floor(Math.random() * chars.length)];
    }
    setPassword(result);
  }

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      await createDirectTeamMember({ fullName, email, password, role });
      setSuccess(
        `Colaborador ${fullName} (${email}) cadastrado com sucesso. Repasse o e-mail e a senha inicial para o primeiro acesso.`
      );
      setFullName("");
      setEmail("");
      setPassword("");
      await loadTeam();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Erro ao cadastrar colaborador."
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleRemove(member: TeamMember) {
    if (!(await confirm({ title: "Remover o acesso?", message: `${member.email} deixa de entrar no GenteSync desta empresa.`, tone: "danger" }))) return;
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
          Cadastre diretamente Operadores DP e Visualizadores vinculados à sua empresa com controle RBAC.
        </p>
      </div>

      {/* Formulário de Cadastro Direto */}
      <form
        onSubmit={handleAddMember}
        className="bg-white rounded-2xl border border-slate-200 p-6 shadow-2xs space-y-4"
      >
        <div className="text-sm font-bold text-slate-800 flex items-center gap-2">
          <UserPlus className="h-4 w-4 text-blue-600" />
          Cadastrar Novo Colaborador
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Nome Completo *
            </label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Ex: Maria Souza"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              E-mail de Acesso *
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="maria.dp@empresa.com.br"
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Senha Inicial * (mín. 8 caracteres)
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Digite ou gere uma senha"
                className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                type="button"
                onClick={generateInitialPassword}
                title="Gerar senha segura"
                className="px-3 py-2 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1 shrink-0"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Gerar
              </button>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Perfil de Acesso (RBAC) *
            </label>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="operator">Operador DP (Executa cargas e envios)</option>
              <option value="viewer">Visualizador (Somente consulta)</option>
              <option value="admin">Administrador (Acesso total)</option>
            </select>
          </div>
        </div>

        <div className="flex justify-end pt-1">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition"
          >
            <UserPlus className="h-4 w-4" />
            {submitting ? "Cadastrando..." : "Cadastrar Colaborador"}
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