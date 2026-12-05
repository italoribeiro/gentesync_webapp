/**
 * =========================================================================================
 * ARQUIVO: vitest.config.mts
 * CAMADA:  Testes automatizados (configuração do Vitest)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    04/12/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * `npm test` roda os testes de `tests/` (regras puras e componentes de tela). Segue o guia do
 * Next.js desta versão (node_modules/next/dist/docs/01-app/02-guides/testing/vitest.md):
 * jsdom + Testing Library, `@/` resolvido pelo tsconfig (nativo do Vite). Nada aqui acessa o banco, o Asaas ou o
 * TOTVS RM: testes que dependem deles ficam como scripts manuais até existir o banco de dev.
 *
 * CHANGELOG:
 * - [04/12/2026] v1.0.0: Criação (Etapa 1 dos testes automatizados).
 * =========================================================================================
 */

import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // @/ resolvido pelo próprio Vite a partir do tsconfig (substitui o plugin vite-tsconfig-paths).
  resolve: { tsconfigPaths: true },
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.{ts,tsx}"],
    setupFiles: ["tests/setup.ts"],
    // Datas e moeda como no Brasil (formatação pt-BR e fuso de São Paulo).
    env: { TZ: "America/Sao_Paulo" },
    restoreMocks: true,
  },
});