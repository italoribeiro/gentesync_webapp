"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/admin/(painel)/components/AdminShell.tsx
 * CAMADA:  Presentation / UI Component
 * PRODUTO: GenteSync Enterprise SaaS - Painel de Administração
 * AUTOR:   GenteSync Engineering
 * DATA:    29/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Moldura do painel de administração: menu lateral (itens de `ADMIN_NAV`), identificação do
 * administrador e saída. Visual escuro para não confundir com o sistema dos clientes.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/modules/admin/admin-labels.ts`, `src/services/auth.service.ts`
 * - Consumido por: `admin/(painel)/layout.tsx`
 *
 * CHANGELOG:
 * - [29/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { LogOut, ShieldCheck } from "lucide-react";
import { ADMIN_NAV } from "@/modules/admin/admin-labels";
import { signOutUser } from "@/services/auth.service";

interface AdminShellProps {
  adminLabel: string;
  adminEmail: string | null;
  children: ReactNode;
}

function isActive(pathname: string, href: string): boolean {
  return href === "/admin" ? pathname === "/admin" : pathname === href || pathname.startsWith(`${href}/`);
}

export function AdminShell({ adminLabel, adminEmail, children }: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  async function handleSignOut() {
    await signOutUser();
    router.push("/login");
  }

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900">
      <aside className="w-60 shrink-0 bg-slate-900 text-slate-200 flex flex-col">
        <div className="px-5 py-5 border-b border-slate-800 flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-400" />
          <div>
            <p className="text-sm font-semibold text-white">GenteSync Admin</p>
            <p className="text-[11px] text-slate-400">Painel da plataforma</p>
          </div>
        </div>
        <nav className="flex-1 p-3 space-y-1">
          {ADMIN_NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`block rounded-lg px-3 py-2 text-sm transition ${
                isActive(pathname, item.href)
                  ? "bg-slate-800 text-white font-semibold"
                  : "text-slate-300 hover:bg-slate-800/60 hover:text-white"
              }`}
            >
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="p-4 border-t border-slate-800 space-y-2">
          <p className="text-xs text-slate-300 truncate">{adminLabel}</p>
          {adminEmail && <p className="text-[11px] text-slate-500 truncate">{adminEmail}</p>}
          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center gap-2 text-xs text-slate-300 hover:text-white"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sair
          </button>
        </div>
      </aside>
      <main className="flex-1 overflow-y-auto p-6 md:p-8">{children}</main>
    </div>
  );
}
