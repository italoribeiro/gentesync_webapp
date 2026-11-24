/**
 * =========================================================================================
 * ARQUIVO: src/app/api/onboarding/route.ts
 * CAMADA:  API Route Handler (Onboarding Multi-Tenant)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    24/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Permite que um usuário recém-autenticado sem organização vinculada crie sua empresa
 * (tenant) no GenteSync e receba automaticamente o papel `owner` via RPC atômica
 * `create_tenant_for_user` (SECURITY DEFINER).
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação do endpoint POST /api/onboarding com validação Zod.
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const onboardingSchema = z.object({
  organizationName: z
    .string()
    .min(2, "O nome da empresa deve ter pelo menos 2 caracteres.")
    .max(120),
  cnpj: z
    .string()
    .max(20)
    .optional()
    .or(z.literal("")),
});

/**
 * POST /api/onboarding
 * Cria a organização do usuário autenticado e retorna o organizationId gerado.
 */
export async function POST(request: NextRequest) {
  try {
    const body = onboardingSchema.parse(await request.json());
    const supabase = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { status: "ERRO", mensagem: "Usuário não autenticado." },
        { status: 401 }
      );
    }

    const { data: organizationId, error: rpcError } = await supabase.rpc(
      "create_tenant_for_user",
      {
        p_org_name: body.organizationName.trim(),
        p_org_cnpj: body.cnpj?.trim() || null,
      }
    );

    if (rpcError) {
      return NextResponse.json(
        {
          status: "ERRO",
          mensagem: `Falha ao criar organização: ${rpcError.message}`,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      status: "SUCESSO",
      organizationId,
      mensagem: "Organização criada com sucesso.",
    });
  } catch (error) {
    const message =
      error instanceof z.ZodError
        ? error.issues[0]?.message ?? "Dados inválidos."
        : error instanceof Error
          ? error.message
          : "Erro interno no onboarding.";

    return NextResponse.json(
      { status: "ERRO", mensagem: message },
      { status: 400 }
    );
  }
}