/**
 * =========================================================================================
 * ARQUIVO: src/app/api/support/exit/route.ts
 * CAMADA:  API Route Handler (Sair do Modo Suporte)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    30/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * POST: o administrador da plataforma sai do modo suporte da empresa ativa (apaga o vínculo de
 * suporte, limpa o cookie, registra na auditoria) e recebe para onde voltar no painel. Sair é
 * sempre permitido a um administrador, mesmo que o MFA da sessão tenha expirado; quem não é
 * administrador recebe 404.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de: `src/lib/admin/guard.ts`, `src/lib/admin/support.ts`
 * - Consumido por: `app/(dashboard)/components/SupportModeBanner.tsx`
 *
 * CHANGELOG:
 * - [30/11/2026] v1.0.0: Criação.
 * =========================================================================================
 */

import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { evaluateAdminGate } from "@/lib/admin/guard";
import { exitSupportMode } from "@/lib/admin/support";

export async function POST() {
  try {
    const gate = await evaluateAdminGate();
    if (gate.status === "anonymous") {
      return NextResponse.json({ status: "ERRO", mensagem: "Usuário não autenticado." }, { status: 401 });
    }
    if (gate.status === "not_admin") {
      return NextResponse.json({ status: "ERRO", mensagem: "Não encontrado." }, { status: 404 });
    }

    const data = await exitSupportMode(gate.admin);
    return NextResponse.json({ status: "SUCESSO", data });
  } catch (error) {
    unstable_rethrow(error);
    console.error("[GenteSync][Support] Falha ao sair do modo suporte:", error);
    return NextResponse.json({ status: "ERRO", mensagem: "Falha ao sair do modo suporte." }, { status: 500 });
  }
}
