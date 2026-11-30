/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/mfa/page.tsx
 * CAMADA:  Presentation / Painel de Administração (Confirmação com App Autenticador)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Etapa de MFA do painel. No servidor: sem sessão vai para `/login`; quem não é administrador
 * recebe 404; quem já confirmou o MFA nesta sessão vai direto ao `/admin`. Os demais veem o
 * `MfaGate` (código do autenticador ou cadastro do primeiro).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/admin/guard.ts`, `components/MfaGate.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { Suspense } from "react";
import { notFound, redirect } from "next/navigation";
import { evaluateAdminGate } from "@/lib/admin/guard";
import { MfaGate } from "./components/MfaGate";

async function MfaStep() {
  const gate = await evaluateAdminGate();
  if (gate.status === "anonymous") redirect("/login");
  if (gate.status === "not_admin") notFound();
  if (gate.status === "ok") redirect("/admin");
  return <MfaGate />;
}

export default function AdminMfaPage() {
  return (
    <Suspense fallback={<div className="p-8 text-sm text-slate-500">Carregando...</div>}>
      <MfaStep />
    </Suspense>
  );
}
