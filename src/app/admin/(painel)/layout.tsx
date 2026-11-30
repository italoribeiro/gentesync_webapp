/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/layout.tsx
 * CAMADA:  Presentation / Painel de Administração (Moldura e Guarda)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Todas as telas do painel passam por aqui: exige administrador da plataforma com MFA concluído
 * (`requirePlatformAdminPage`): sem sessão → `/login`; não administrador → 404; sem MFA →
 * `/admin/mfa`. As rotas de API do painel fazem a mesma verificação (defesa em profundidade).
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/admin/guard.ts`, `components/AdminShell.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { Suspense } from "react";
import { requirePlatformAdminPage } from "@/lib/admin/guard";
import { AdminShell } from "./components/AdminShell";

async function GuardedShell({ children }: { children: React.ReactNode }) {
  const admin = await requirePlatformAdminPage();
  return (
    <AdminShell adminLabel={admin.label} adminEmail={admin.email}>
      {children}
    </AdminShell>
  );
}

export default function AdminPanelLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-50 text-sm text-slate-500">
          Carregando painel...
        </div>
      }
    >
      <GuardedShell>{children}</GuardedShell>
    </Suspense>
  );
}
