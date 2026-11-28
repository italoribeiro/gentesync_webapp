/**
 * =========================================================================================
 * ARQUIVO: src/lib/supabase/server.ts
 * CAMADA:  Core / Infrastructure (Supabase SSR & Multi-Tenant Context)
 * PRODUTO: GenteSync Enterprise SaaS
 * =========================================================================================
 * PROPÓSITO ARQUITETURAL:
 * Instancia o cliente Supabase para execução Server-Side (Route Handlers, Server Actions
 * e Server Components) utilizando cookies HTTP-only e fornece o resolvedor de contexto
 * multi-tenant (`getActiveOrgContext`).
 *
 * CHANGELOG:
 * - [28/11/2026] v1.1.0: `AuthRequiredError` (HTTP 401) para usuário sem sessão.
 * - [24/11/2026] v1.0.0: Criação inicial do cliente SSR e resolvedor de organização ativa.
 * - [28/11/2026] v1.0.1: `await io()` em `createClient` (leitura de hora na checagem de sessão).
 * =========================================================================================
 */

import { createServerClient } from "@supabase/ssr";
import { SupabaseClient, User } from "@supabase/supabase-js";
import { io } from "next/cache";
import { cookies } from "next/headers";

/**
 * Lançado quando não há sessão válida. As rotas de API o convertem em HTTP 401 (`guardErrorResponse`).
 */
export class AuthRequiredError extends Error {
  constructor(message = "Usuário não autenticado.") {
    super(message);
    this.name = "AuthRequiredError";
  }
}

/**
 * Contexto autenticado e isolado por organização retornado para as rotas do backend.
 */
export interface ActiveOrgContext {
  supabase: SupabaseClient;
  user: User;
  organizationId: string;
  role: string;
}

/**
 * Cria uma instância do Supabase Client vinculada aos cookies da requisição atual.
 *
 * @returns Instância autenticada do SupabaseClient
 */
export async function createClient(): Promise<SupabaseClient> {
  const cookieStore = await cookies();

  // Cache Components: a verificação de sessão (getUser) compara a validade do token com
  // `Date.now()`. Sinalizar I/O aqui mantém essa leitura fora de qualquer prerender.
  await io();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            );
          } catch {
            // Ignorado em Server Components onde cookies são somente leitura
          }
        },
      },
    }
  );
}

/**
 * Valida a sessão do usuário logado e resolve a organização ativa (Multi-Tenant).
 * Deve ser chamado no início de toda API Route protegida do GenteSync.
 *
 * @throws {Error} Caso o usuário não esteja autenticado ou não possua organização vinculada
 * @returns Contexto contendo cliente Supabase, usuário, organizationId e role
 */
export async function getActiveOrgContext(): Promise<ActiveOrgContext> {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    throw new AuthRequiredError();
  }

  const { data: membership, error: memberError } = await supabase
    .from("organization_members")
    .select("organization_id, role")
    .eq("user_id", user.id)
    .limit(1)
    .single();

  if (memberError || !membership) {
    throw new Error("Usuário sem organização vinculada no GenteSync.");
  }

  return {
    supabase,
    user,
    organizationId: membership.organization_id as string,
    role: membership.role as string,
  };
}