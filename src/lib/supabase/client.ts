/**
 * =========================================================================================
 * ARQUIVO: src/lib/supabase/client.ts
 * CAMADA:  Core / Infrastructure (Supabase Browser Client)
 * PRODUTO: GenteSync Enterprise SaaS
 * =========================================================================================
 * PROPÓSITO ARQUITETURAL:
 * Instancia o cliente Supabase para uso exclusivo em Client Components (`"use client"`).
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação inicial do cliente browser.
 * =========================================================================================
 */

import { createBrowserClient } from "@supabase/ssr";

/**
 * Cria uma instância do Supabase Client para execução no navegador.
 */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}