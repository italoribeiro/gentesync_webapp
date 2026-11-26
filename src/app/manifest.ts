/**
 * =========================================================================================
 * ARQUIVO: src/app/manifest.ts
 * CAMADA:  SEO & Web App Manifest (PWA Identity)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    25/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Define nome, descrição, cores corporativas e modo de exibição do GenteSync para
 * navegadores modernos e indexação mobile-first.
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação do manifesto Web App do GenteSync.
 * =========================================================================================
 */

import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "GenteSync — Automação de RH para TOTVS RM",
    short_name: "GenteSync",
    description:
      "Plataforma modular de agentes inteligentes para Departamento Pessoal e integração nativa com TOTVS RM (RM Labore).",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#2563eb",
    lang: "pt-BR",
  };
}