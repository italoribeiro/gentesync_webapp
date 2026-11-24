/**
 * =========================================================================================
 * ARQUIVO: src/lib/crypto.ts
 * CAMADA:  Core / Security (Symmetric Encryption - AES-256-GCM)
 * PRODUTO: GenteSync Enterprise SaaS
 * =========================================================================================
 * PROPÓSITO ARQUITETURAL:
 * Prover criptografia autenticada (AEAD) em nível de aplicação para proteção de segredos
 * multi-tenant (senhas de integração do TOTVS RM, tokens de APIs externas, etc.) antes da
 * persistência no Supabase.
 *
 * SEGURANÇA:
 * - Algoritmo: AES-256-GCM (garante confidencialidade e integridade via AuthTag).
 * - IV único e aleatório de 12 bytes (96 bits) gerado por operação.
 * - Execução estritamente Server-Side (nunca importar em Client Components).
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Implementação inicial AES-256-GCM com formato iv:authTag:ciphertext.
 * =========================================================================================
 */

import crypto from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH_BYTES = 12;
const EXPECTED_HEX_KEY_LENGTH = 64; // 32 bytes = 256 bits

/**
 * Obtém e valida a chave mestra de criptografia a partir das variáveis de ambiente.
 *
 * @throws {Error} Caso ENCRYPTION_KEY não esteja definida ou não possua 64 caracteres hex.
 * @returns Buffer de 32 bytes pronto para o algoritmo AES-256-GCM.
 */
function getMasterKey(): Buffer {
  const hexKey = process.env.ENCRYPTION_KEY?.trim();

  if (!hexKey || hexKey.length !== EXPECTED_HEX_KEY_LENGTH || !/^[0-9a-fA-F]+$/.test(hexKey)) {
    throw new Error(
      "[GENTESYNC SECURITY] ENCRYPTION_KEY inválida ou ausente no ambiente. " +
        "Configure uma chave hexadecimal de 64 caracteres (32 bytes)."
    );
  }

  return Buffer.from(hexKey, "hex");
}

/**
 * Criptografa um texto plano (ex: senha do TOTVS RM) utilizando AES-256-GCM.
 *
 * @param plainText Segredo em texto plano a ser protegido.
 * @throws {Error} Caso o texto seja vazio ou a chave mestra seja inválida.
 * @returns String serializada no formato `ivBase64:authTagBase64:cipherTextBase64`.
 */
export function encryptSecret(plainText: string): string {
  if (!plainText) {
    throw new Error("[GENTESYNC SECURITY] Não é permitido criptografar um segredo vazio.");
  }

  const key = getMasterKey();
  const iv = crypto.randomBytes(IV_LENGTH_BYTES);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plainText, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    iv.toString("base64"),
    authTag.toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

/**
 * Descriptografa um segredo previamente protegido por `encryptSecret`.
 * Valida automaticamente a AuthTag (GCM) contra adulteração de dados no banco.
 *
 * @param payload String no formato `ivBase64:authTagBase64:cipherTextBase64`.
 * @throws {Error} Caso o formato seja inválido, a chave esteja incorreta ou o dado tenha sido adulterado.
 * @returns Segredo original em texto plano (UTF-8).
 */
export function decryptSecret(payload: string): string {
  if (!payload || !payload.includes(":")) {
    throw new Error("[GENTESYNC SECURITY] Formato de segredo criptografado inválido.");
  }

  const parts = payload.split(":");
  if (parts.length !== 3) {
    throw new Error("[GENTESYNC SECURITY] Payload criptografado corrompido (esperado 3 segmentos).");
  }

  const [ivB64, authTagB64, encryptedB64] = parts;
  const key = getMasterKey();

  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(authTagB64, "base64");
  const encrypted = Buffer.from(encryptedB64, "base64");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(encrypted),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
}