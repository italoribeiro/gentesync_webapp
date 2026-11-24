/**
 * =========================================================================================
 * ARQUIVO: src/services/auth.service.ts
 * CAMADA:  Client Service (Autenticação & Sessão SaaS)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    24/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Isola todas as operações de autenticação (Supabase Auth) e vinculação inicial de tenant
 * (Onboarding), garantindo que os componentes `.tsx` não acessem diretamente o SDK de auth.
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação dos métodos signInWithEmail, signUpAndOnboard e signOut.
 * =========================================================================================
 */

import { createClient } from "@/lib/supabase/client";
import { completeTenantOnboarding } from "@/services/rm-settings.service";

/**
 * Credenciais de acesso para login no GenteSync.
 */
export interface SignInInput {
  email: string;
  password: string;
}

/**
 * Dados completos para criação de conta + organização (Onboarding).
 */
export interface SignUpInput {
  email: string;
  password: string;
  organizationName: string;
  cnpj?: string;
}

/**
 * Autentica um usuário existente com e-mail e senha.
 *
 * @param input E-mail e senha do usuário
 * @throws {Error} Caso as credenciais sejam inválidas
 */
export async function signInWithEmail(input: SignInInput): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: input.email.trim(),
    password: input.password,
  });

  if (error) {
    throw new Error(error.message || "Falha ao autenticar. Verifique e-mail e senha.");
  }
}

/**
 * Cria um novo usuário no Supabase Auth e, se a sessão for iniciada imediatamente,
 * executa o onboarding atômico criando a organização como `owner`.
 *
 * @param input Dados de cadastro e nome da empresa
 * @returns Indica se o usuário precisa confirmar o e-mail antes de acessar o painel
 */
export async function signUpAndOnboard(
  input: SignUpInput
): Promise<{ requiresEmailConfirmation: boolean }> {
  const supabase = createClient();

  const { data, error } = await supabase.auth.signUp({
    email: input.email.trim(),
    password: input.password,
  });

  if (error) {
    throw new Error(error.message || "Não foi possível criar a conta.");
  }

  // Se o projeto Supabase estiver com confirmação de e-mail desligada, a sessão já vem ativa
  if (data.session) {
    await completeTenantOnboarding({
      organizationName: input.organizationName,
      cnpj: input.cnpj,
    });
    return { requiresEmailConfirmation: false };
  }

  return { requiresEmailConfirmation: true };
}

/**
 * Encerra a sessão ativa do usuário no navegador.
 */
export async function signOutUser(): Promise<void> {
  const supabase = createClient();
  await supabase.auth.signOut();
}