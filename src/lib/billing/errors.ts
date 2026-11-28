/**
 * =========================================================================================
 * ARQUIVO: src/lib/billing/errors.ts
 * CAMADA:  Core / Billing (Erros de Regra de Negócio)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    28/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Erro lançado pelas regras de cobrança quando a operação não pode prosseguir por um motivo de
 * negócio (plano indisponível, assinatura já existente etc.). As rotas de API o convertem em
 * resposta HTTP 4xx com a mensagem ao usuário. Fica em arquivo próprio para evitar dependência
 * circular entre `checkout.ts` e `sync.ts`.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Consumido por: `checkout.ts`, `sync.ts` e rotas `src/app/api/billing/*`
 *
 * CHANGELOG:
 * - [28/11/2026] v1.0.0: Extraído de `checkout.ts`.
 * =========================================================================================
 */

/**
 * Erro de regra de negócio do billing (HTTP 4xx).
 */
export class BillingError extends Error {
  constructor(
    message: string,
    public readonly httpStatus: number
  ) {
    super(message);
    this.name = "BillingError";
  }
}
