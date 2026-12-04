"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/security/page.tsx
 * CAMADA:  Presentation / Painel de Administração (Autenticadores)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Autenticadores (TOTP) do usuário administrador: lista, cadastro de mais um (cada pessoa da
 * equipe cadastra o próprio, ex.: "Euder" e "Italo") e remoção. Não é possível remover o último
 * autenticador confirmado (o painel ficaria sem segunda etapa). Cadastro e remoção são
 * registrados na auditoria do painel.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/supabase/client.ts`, `admin/components/TotpEnrollment.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { useConfirm } from "@/components/confirm-dialog";
import { useEffect, useState } from "react";
import { AlertBanner } from "@/components/alert-banner";
import { DataTable } from "@/components/data-table";
import { PageHeader } from "@/components/page-header";
import { StatusPill } from "@/components/status-pill";
import { ViewCard } from "@/components/view-card";
import { createClient } from "@/lib/supabase/client";
import { formatDateTime } from "@/modules/admin/admin-labels";
import { TotpEnrollment } from "../../components/TotpEnrollment";

interface FactorRow {
  id: string;
  name: string;
  status: string;
  createdAt: string;
}

async function logSecurity(action: "mfa.enroll" | "mfa.unenroll", factorName: string) {
  await fetch("/api/admin/security-log", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action, factorName }),
  }).catch(() => undefined);
}

export default function AdminSecurityPage() {
  const confirm = useConfirm();
  const [factors, setFactors] = useState<FactorRow[] | null>(null);
  const [version, setVersion] = useState(0);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    createClient()
      .auth.mfa.listFactors()
      .then(({ data }) =>
        setFactors(
          (data?.all ?? [])
            .filter((factor) => factor.factor_type === "totp")
            .map((factor) => ({
              id: factor.id,
              name: factor.friendly_name || "Autenticador",
              status: factor.status,
              createdAt: factor.created_at,
            }))
        )
      );
  }, [version]);

  const verifiedCount = (factors ?? []).filter((factor) => factor.status === "verified").length;

  async function handleRemove(factor: FactorRow) {
    if (factor.status === "verified" && verifiedCount <= 1) {
      setNotice({ ok: false, text: "Cadastre outro autenticador antes de remover o último." });
      return;
    }
    if (!(await confirm({ title: `Remover o autenticador "${factor.name}"?`, message: "Quem usa este app deixa de conseguir entrar no painel com ele.", tone: "danger" }))) return;

    const { error } = await createClient().auth.mfa.unenroll({ factorId: factor.id });
    if (error) {
      setNotice({ ok: false, text: error.message });
      return;
    }
    await logSecurity("mfa.unenroll", factor.name);
    setNotice({ ok: true, text: `Autenticador "${factor.name}" removido.` });
    setVersion((value) => value + 1);
  }

  async function handleEnrolled(name: string) {
    await logSecurity("mfa.enroll", name);
    setAdding(false);
    setNotice({ ok: true, text: `Autenticador "${name}" cadastrado.` });
    setVersion((value) => value + 1);
  }

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="Autenticadores"
        description="Cada pessoa da equipe cadastra o próprio app autenticador neste usuário; qualquer um deles libera o painel."
        actions={
          !adding ? (
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold"
            >
              Adicionar autenticador
            </button>
          ) : undefined
        }
      />

      {notice && <AlertBanner variant={notice.ok ? "success" : "error"}>{notice.text}</AlertBanner>}

      {adding && (
        <ViewCard title="Novo autenticador" description="Faça isto com a pessoa que vai usar o autenticador, no celular dela.">
          <TotpEnrollment onEnrolled={handleEnrolled} />
        </ViewCard>
      )}

      <ViewCard title="Cadastrados" padding="none">
        {factors === null ? (
          <p className="px-5 py-6 text-sm text-slate-500">Carregando...</p>
        ) : (
          <DataTable
            columns={[
              { header: "Nome", render: (row) => row.name },
              {
                header: "Situação",
                render: (row) => (
                  <StatusPill tone={row.status === "verified" ? "success" : "warning"} size="sm">
                    {row.status === "verified" ? "Confirmado" : "Não confirmado"}
                  </StatusPill>
                ),
              },
              { header: "Cadastrado em", render: (row) => formatDateTime(row.createdAt) },
              {
                header: "",
                align: "right",
                render: (row) => (
                  <button type="button" onClick={() => handleRemove(row)} className="text-xs text-red-700 hover:underline">
                    Remover
                  </button>
                ),
              },
            ]}
            rows={factors}
            rowKey={(row) => row.id}
            emptyText="Nenhum autenticador."
          />
        )}
      </ViewCard>
    </div>
  );
}
