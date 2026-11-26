/**
 * =========================================================================================
 * ARQUIVO: src/app/api/onboarding/register/route.ts
 * CAMADA:  API Route (Onboarding Empresarial Multi-Tenant)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Valida no servidor os campos obrigatórios da empresa (incluindo CNPJ e CPF do contato
 * via Módulo 11), cria o registro em `public.organizations` com status inicial `inactive`
 * (bloqueado até aprovação/assinatura) e vincula o usuário autenticado como `owner`.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação do endpoint de onboarding empresarial completo.
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  isValidCnpj,
  isValidCpf,
  onlyDigits,
} from "@/modules/onboarding/validators";

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const body = await request.json();

    const cnpj = onlyDigits(String(body.cnpj ?? ""));
    const adminCpf = onlyDigits(String(body.adminCpf ?? ""));

    if (!isValidCnpj(cnpj)) {
      return NextResponse.json({ error: "CNPJ inválido." }, { status: 400 });
    }

    if (!isValidCpf(adminCpf)) {
      return NextResponse.json(
        { error: "CPF do contato administrativo inválido." },
        { status: 400 }
      );
    }

    const requiredFields: Array<[string, string]> = [
      ["name", "Nome da Empresa"],
      ["cep", "CEP"],
      ["logradouro", "Rua/Logradouro"],
      ["numero", "Número"],
      ["bairro", "Bairro"],
      ["cidade", "Cidade"],
      ["pais", "País"],
      ["whatsapp", "WhatsApp"],
      ["telefoneComercial", "Telefone Comercial"],
      ["emailCorporativo", "E-mail Corporativo"],
      ["adminNome", "Nome do Administrador"],
      ["adminEmail", "E-mail do Administrador"],
    ];

    for (const [key, label] of requiredFields) {
      if (!String(body[key] ?? "").trim()) {
        return NextResponse.json(
          { error: `O campo obrigatório '${label}' não foi preenchido.` },
          { status: 400 }
        );
      }
    }

    // Cria a organização iniciando como 'inactive' (aguardando assinatura/aprovação)
    const { data: org, error: orgError } = await supabase
      .from("organizations")
      .insert({
        name: String(body.name).trim(),
        cnpj,
        cep: onlyDigits(String(body.cep)),
        logradouro: String(body.logradouro).trim(),
        numero: String(body.numero).trim(),
        bairro: String(body.bairro).trim(),
        complemento: String(body.complemento ?? "").trim() || null,
        cidade: String(body.cidade).trim(),
        uf: String(body.uf ?? "").trim().toUpperCase() || null,
        pais: String(body.pais).trim(),
        whatsapp: String(body.whatsapp).trim(),
        telefone_comercial: String(body.telefoneComercial).trim(),
        email_corporativo: String(body.emailCorporativo).trim(),
        site: String(body.site ?? "").trim() || null,
        instagram: String(body.instagram ?? "").trim() || null,
        facebook: String(body.facebook ?? "").trim() || null,
        tiktok: String(body.tiktok ?? "").trim() || null,
        admin_nome: String(body.adminNome).trim(),
        admin_cpf: adminCpf,
        admin_email: String(body.adminEmail).trim(),
        admin_telefone: String(body.adminTelefone ?? "").trim() || null,
        admin_is_whatsapp: Boolean(body.adminIsWhatsapp),
        qtd_coligadas: Math.max(1, Number(body.qtdColigadas ?? 1)),
        operadoras: Array.isArray(body.operadoras) ? body.operadoras : [],
        faixa_funcionarios: String(body.faixaFuncionarios ?? "").trim() || null,
        subscription_status: "inactive",
      })
      .select("id")
      .single();

    if (orgError || !org) {
      return NextResponse.json(
        { error: orgError?.message ?? "Erro ao criar empresa." },
        { status: 500 }
      );
    }

    // Vincula o usuário autenticado como Master (owner) da organização
    const { error: memberError } = await supabase
      .from("organization_members")
      .insert({
        organization_id: org.id,
        user_id: user.id,
        role: "owner",
      });

    if (memberError) {
      return NextResponse.json(
        { error: memberError.message },
        { status: 500 }
      );
    }

    return NextResponse.json({ ok: true, organizationId: org.id });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro interno.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}