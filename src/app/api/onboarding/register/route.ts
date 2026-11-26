/**
 * =========================================================================================
 * ARQUIVO: src/app/api/onboarding/register/route.ts
 * CAMADA:  API Route (Onboarding Empresarial Multi-Tenant)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    26/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Valida no servidor os campos obrigatórios e tipos da empresa (CNPJ, CPF, CEP, telefones,
 * e-mails e Site obrigatório). Utiliza o cliente administrativo (`createAdminClient`) após
 * confirmar a sessão do usuário para criar a organização (`subscription_status: 'inactive'`)
 * e vincular o usuário como `owner` sem violar políticas RLS de leitura.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de:
 *     - `src/lib/supabase/server.ts` (autenticação do usuário da sessão)
 *     - `src/lib/supabase/admin.ts` (escrita atômica segura em `organizations` e `organization_members`)
 *     - `src/modules/onboarding/validators.ts` (validações de tipo e Módulo 11)
 * - Consumido por:
 *     - `src/app/onboarding/page.tsx`
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação do endpoint de onboarding empresarial completo.
 * - [26/11/2026] v1.1.0: Correção de violação RLS via `createAdminClient()`, Site tornado
 *   obrigatório e validação estrita de CEP, telefones, e-mails e URL.
 * =========================================================================================
 */

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  isValidCep,
  isValidCnpj,
  isValidCpf,
  isValidEmail,
  isValidPhone,
  isValidWebsiteUrl,
  onlyDigits,
} from "@/modules/onboarding/validators";

/**
 * POST /api/onboarding/register
 * Cadastra a organização com status `inactive` e vincula o usuário autenticado como `owner`.
 */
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
    const cep = onlyDigits(String(body.cep ?? ""));
    const whatsapp = onlyDigits(String(body.whatsapp ?? ""));
    const telefoneComercial = onlyDigits(String(body.telefoneComercial ?? ""));
    const adminTelefone = onlyDigits(String(body.adminTelefone ?? ""));
    const emailCorporativo = String(body.emailCorporativo ?? "").trim();
    const adminEmail = String(body.adminEmail ?? "").trim();
    const site = String(body.site ?? "").trim();

    // Validações de tipo e documentos
    if (!isValidCnpj(cnpj)) {
      return NextResponse.json({ error: "CNPJ inválido." }, { status: 400 });
    }

    if (!isValidCep(cep)) {
      return NextResponse.json(
        { error: "CEP inválido. Informe 8 dígitos numéricos." },
        { status: 400 }
      );
    }

    if (!isValidPhone(whatsapp)) {
      return NextResponse.json(
        { error: "WhatsApp da empresa inválido. Informe DDD + número (10 ou 11 dígitos)." },
        { status: 400 }
      );
    }

    if (!isValidPhone(telefoneComercial)) {
      return NextResponse.json(
        { error: "Telefone comercial inválido. Informe DDD + número (10 ou 11 dígitos)." },
        { status: 400 }
      );
    }

    if (!isValidEmail(emailCorporativo)) {
      return NextResponse.json(
        { error: "E-mail corporativo inválido." },
        { status: 400 }
      );
    }

    if (!isValidWebsiteUrl(site)) {
      return NextResponse.json(
        { error: "Site da empresa é obrigatório e deve ser uma URL válida (ex: https://empresa.com.br)." },
        { status: 400 }
      );
    }

    if (!isValidCpf(adminCpf)) {
      return NextResponse.json(
        { error: "CPF do contato administrativo inválido." },
        { status: 400 }
      );
    }

    if (!isValidEmail(adminEmail)) {
      return NextResponse.json(
        { error: "E-mail do administrador inválido." },
        { status: 400 }
      );
    }

    if (adminTelefone && !isValidPhone(adminTelefone)) {
      return NextResponse.json(
        { error: "Telefone do contato administrativo inválido (10 ou 11 dígitos)." },
        { status: 400 }
      );
    }

    const requiredFields: Array<[string, string]> = [
      ["name", "Nome da Empresa"],
      ["logradouro", "Rua/Logradouro"],
      ["numero", "Número"],
      ["bairro", "Bairro"],
      ["cidade", "Cidade"],
      ["pais", "País"],
      ["adminNome", "Nome do Administrador"],
    ];

    for (const [key, label] of requiredFields) {
      if (!String(body[key] ?? "").trim()) {
        return NextResponse.json(
          { error: `O campo obrigatório '${label}' não foi preenchido.` },
          { status: 400 }
        );
      }
    }

    // Usa cliente admin no servidor para criar organização + vínculo owner sem violar RLS
    const adminSupabase = createAdminClient();

    const { data: org, error: orgError } = await adminSupabase
      .from("organizations")
      .insert({
        name: String(body.name).trim(),
        cnpj,
        cep,
        logradouro: String(body.logradouro).trim(),
        numero: String(body.numero).trim(),
        bairro: String(body.bairro).trim(),
        complemento: String(body.complemento ?? "").trim() || null,
        cidade: String(body.cidade).trim(),
        uf: String(body.uf ?? "").trim().toUpperCase() || null,
        pais: String(body.pais).trim(),
        whatsapp,
        telefone_comercial: telefoneComercial,
        email_corporativo: emailCorporativo,
        site,
        instagram: String(body.instagram ?? "").trim() || null,
        facebook: String(body.facebook ?? "").trim() || null,
        tiktok: String(body.tiktok ?? "").trim() || null,
        admin_nome: String(body.adminNome).trim(),
        admin_cpf: adminCpf,
        admin_email: adminEmail,
        admin_telefone: adminTelefone || null,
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
    const { error: memberError } = await adminSupabase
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