/**
 * =========================================================================================
 * ARQUIVO: src/modules/auth/account.service.ts
 * CAMADA:  Domain / Auth Service (Login & Criação de Conta)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    26/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Encapsula a autenticação (`signInWithEmail`) e a criação de conta inicial
 * (`signUpAccountOnly`) utilizando apenas E-mail e Senha.
 * - A criação da organização (CNPJ, endereço, contatos e qualificação de lead) ocorre
 *   exclusivamente na etapa seguinte (`/onboarding`), garantindo que contas novas nunca
 *   fiquem sem cadastro empresarial completo.
 *
 * CHANGELOG:
 * - [26/11/2026] v1.0.0: Criação do serviço modular de login e cadastro enxuto.
 * =========================================================================================
 */

import { createClient } from "@/lib/supabase/client";

export interface AuthActionResult {
  requiresEmailConfirmation: boolean;
}

/**
 * Autentica um usuário existente com e-mail e senha.
 */
export async function signInWithEmail(
  email: string,
  password: string
): Promise<void> {
  const supabase = createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email: email.trim().toLowerCase(),
    password,
  });

  if (error) {
    throw new Error(
      error.message === "Invalid login credentials"
        ? "E-mail ou senha inválidos."
        : error.message
    );
  }
}

/**
 * Cria uma conta de usuário apenas com e-mail e senha.
 * Retorna `requiresEmailConfirmation = true` caso o Supabase exija confirmação por e-mail
 * antes de liberar a sessão.
 */
export async function signUpAccountOnly(
  email: string,
  password: string
): Promise<AuthActionResult> {
  const cleanEmail = email.trim().toLowerCase();

  if (password.length < 8) {
    throw new Error("A senha deve ter no mínimo 8 caracteres.");
  }

  const supabase = createClient();
  const { data, error } = await supabase.auth.signUp({
    email: cleanEmail,
    password,
  });

  if (error) {
    throw new Error(error.message);
  }

  return {
    requiresEmailConfirmation: !data.session,
  };
}