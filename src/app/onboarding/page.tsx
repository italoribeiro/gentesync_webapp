"use client";

/**
 * =========================================================================================
 * ARQUIVO: src/app/onboarding/page.tsx
 * CAMADA:  Presentation / Onboarding Empresarial & Qualificação de Lead B2B
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    26/11/2026
 * VERSÃO:  1.1.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Coleta os dados cadastrais obrigatórios da empresa (incluindo Site), aplica máscaras
 * em tempo real em todos os campos numéricos (CNPJ, CEP, CPF, WhatsApp e Telefones),
 * consulta automaticamente CNPJ/CEP na BrasilAPI e envia para criação com status `inactive`.
 *
 * CORRELAÇÕES ARQUITETURAIS:
 * - Depende de:
 *     - `src/modules/onboarding/validators.ts` (máscaras, validadores de tipo e catálogos)
 *     - `src/modules/onboarding/lookup.service.ts` (consultas BrasilAPI)
 *     - `src/app/api/onboarding/register/route.ts` (persistência segura no servidor)
 *
 * CHANGELOG:
 * - [25/11/2026] v1.0.0: Criação do formulário completo de onboarding empresarial (Spec 1).
 * - [26/11/2026] v1.1.0: Site tornado obrigatório, máscaras numéricas em tempo real e
 *   validações por tipo antes do envio.
 * =========================================================================================
 */

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Loader2,
  Search,
  Sparkles,
  UserCheck,
} from "lucide-react";
import {
  EMPLOYEE_RANGES,
  formatCep,
  formatCnpj,
  formatCpf,
  formatPhone,
  HEALTH_OPERATORS,
  isValidCep,
  isValidCnpj,
  isValidCpf,
  isValidEmail,
  isValidPhone,
  isValidWebsiteUrl,
} from "@/modules/onboarding/validators";
import { lookupCep, lookupCnpj } from "@/modules/onboarding/lookup.service";

/**
 * Página de Onboarding Empresarial (`/onboarding`).
 */
export default function OnboardingPage() {
  const router = useRouter();

  // Dados da Empresa
  const [cnpj, setCnpj] = useState("");
  const [name, setName] = useState("");
  const [cep, setCep] = useState("");
  const [logradouro, setLogradouro] = useState("");
  const [numero, setNumero] = useState("");
  const [bairro, setBairro] = useState("");
  const [complemento, setComplemento] = useState("");
  const [cidade, setCidade] = useState("");
  const [uf, setUf] = useState("");
  const [pais, setPais] = useState("Brasil");

  // Contatos & Redes Sociais
  const [whatsapp, setWhatsapp] = useState("");
  const [telefoneComercial, setTelefoneComercial] = useState("");
  const [emailCorporativo, setEmailCorporativo] = useState("");
  const [site, setSite] = useState("");
  const [instagram, setInstagram] = useState("");
  const [facebook, setFacebook] = useState("");
  const [tiktok, setTiktok] = useState("");

  // Administrador da Conta (Master)
  const [adminNome, setAdminNome] = useState("");
  const [adminCpf, setAdminCpf] = useState("");
  const [adminEmail, setAdminEmail] = useState("");
  const [adminTelefone, setAdminTelefone] = useState("");
  const [adminIsWhatsapp, setAdminIsWhatsapp] = useState(true);

  // Qualificação de Lead B2B
  const [qtdColigadas, setQtdColigadas] = useState(1);
  const [operadoras, setOperadoras] = useState<string[]>(["Unimed"]);
  const [faixaFuncionarios, setFaixaFuncionarios] = useState<string>(
    EMPLOYEE_RANGES[1]
  );

  // Estados de UI
  const [loadingCnpj, setLoadingCnpj] = useState(false);
  const [loadingCep, setLoadingCep] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lookupFeedback, setLookupFeedback] = useState<string | null>(null);

  /**
   * Busca dados da empresa na BrasilAPI via CNPJ e auto-preenche os campos já mascarados.
   */
  async function handleSearchCnpj() {
    setError(null);
    setLookupFeedback(null);

    if (!isValidCnpj(cnpj)) {
      setError("CNPJ inválido. Verifique os 14 dígitos informados.");
      return;
    }

    setLoadingCnpj(true);
    try {
      const data = await lookupCnpj(cnpj);
      if (data.nomeFantasia) setName(data.nomeFantasia);
      if (data.cep) setCep(formatCep(data.cep));
      if (data.logradouro) setLogradouro(data.logradouro);
      if (data.numero) setNumero(data.numero);
      if (data.bairro) setBairro(data.bairro);
      if (data.complemento) setComplemento(data.complemento);
      if (data.cidade) setCidade(data.cidade);
      if (data.uf) setUf(data.uf);
      if (data.telefone && !telefoneComercial) {
        setTelefoneComercial(formatPhone(data.telefone));
      }
      if (data.email && !emailCorporativo) {
        setEmailCorporativo(data.email);
      }

      setLookupFeedback(
        "Dados carregados da Receita Federal. Confira os campos antes de salvar."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao consultar CNPJ.");
    } finally {
      setLoadingCnpj(false);
    }
  }

  /**
   * Busca endereço na BrasilAPI via CEP (fallback caso o CNPJ não tenha retornado).
   */
  async function handleSearchCep() {
    setError(null);
    if (!isValidCep(cep)) {
      setError("CEP inválido. Informe 8 dígitos numéricos.");
      return;
    }

    setLoadingCep(true);
    try {
      const data = await lookupCep(cep);
      if (data.logradouro) setLogradouro(data.logradouro);
      if (data.bairro) setBairro(data.bairro);
      if (data.cidade) setCidade(data.cidade);
      if (data.uf) setUf(data.uf);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao consultar CEP.");
    } finally {
      setLoadingCep(false);
    }
  }

  /**
   * Alterna a seleção de uma operadora de saúde na qualificação de lead.
   */
  function toggleOperator(op: string) {
    setOperadoras((prev) =>
      prev.includes(op) ? prev.filter((item) => item !== op) : [...prev, op]
    );
  }

  /**
   * Valida todos os campos por tipo no cliente e envia o cadastro completo para o backend.
   */
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!isValidCnpj(cnpj)) {
      setError("Informe um CNPJ válido.");
      return;
    }
    if (!isValidCep(cep)) {
      setError("Informe um CEP válido com 8 dígitos.");
      return;
    }
    if (!isValidPhone(whatsapp)) {
      setError("WhatsApp da empresa inválido. Informe DDD + número.");
      return;
    }
    if (!isValidPhone(telefoneComercial)) {
      setError("Telefone comercial inválido. Informe DDD + número.");
      return;
    }
    if (!isValidEmail(emailCorporativo)) {
      setError("E-mail corporativo inválido.");
      return;
    }
    if (!isValidWebsiteUrl(site)) {
      setError("Informe um Site válido para a empresa (ex: https://empresa.com.br).");
      return;
    }
    if (!isValidCpf(adminCpf)) {
      setError("CPF do Administrador inválido. Verifique os dígitos.");
      return;
    }
    if (!isValidEmail(adminEmail)) {
      setError("E-mail do Administrador inválido.");
      return;
    }
    if (adminTelefone && !isValidPhone(adminTelefone)) {
      setError("Telefone do contato administrativo inválido.");
      return;
    }
    if (operadoras.length === 0) {
      setError("Selecione ao menos uma operadora de saúde.");
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/onboarding/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cnpj,
          name,
          cep,
          logradouro,
          numero,
          bairro,
          complemento,
          cidade,
          uf,
          pais,
          whatsapp,
          telefoneComercial,
          emailCorporativo,
          site,
          instagram,
          facebook,
          tiktok,
          adminNome,
          adminCpf,
          adminEmail,
          adminTelefone,
          adminIsWhatsapp,
          qtdColigadas,
          operadoras,
          faixaFuncionarios,
        }),
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "Não foi possível concluir o cadastro.");
      }

      router.push("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro inesperado.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-6">
        {/* Cabeçalho */}
        <div className="flex items-center gap-3">
          <div className="h-11 w-11 rounded-xl bg-blue-600 text-white flex items-center justify-center">
            <Sparkles className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-slate-900">
              Cadastro Empresarial — GenteSync
            </h1>
            <p className="text-sm text-slate-500">
              Complete os dados da sua empresa para criar o ambiente multi-tenant.
            </p>
          </div>
        </div>

        {/* Alertas */}
        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700 flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {lookupFeedback && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{lookupFeedback}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Seção 1: Dados da Empresa e Endereço */}
          <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-2xs">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-800 border-b border-slate-100 pb-3">
              <Building2 className="h-4 w-4 text-blue-600" />
              1. Dados da Empresa e Endereço
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  CNPJ *
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={cnpj}
                    onChange={(e) => setCnpj(formatCnpj(e.target.value))}
                    placeholder="00.000.000/0001-00"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={handleSearchCnpj}
                    disabled={loadingCnpj}
                    title="Buscar CNPJ na Receita"
                    className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1 shrink-0"
                  >
                    {loadingCnpj ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Search className="h-4 w-4" />
                    )}
                    Buscar
                  </button>
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Razão Social / Nome da Empresa *
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Nome oficial da empresa"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  CEP *
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    value={cep}
                    onChange={(e) => setCep(formatCep(e.target.value))}
                    placeholder="00000-000"
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="button"
                    onClick={handleSearchCep}
                    disabled={loadingCep}
                    title="Buscar endereço pelo CEP"
                    className="px-2.5 py-2 rounded-xl border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-semibold shrink-0"
                  >
                    {loadingCep ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Search className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Rua / Logradouro *
                </label>
                <input
                  type="text"
                  required
                  value={logradouro}
                  onChange={(e) => setLogradouro(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Número *
                </label>
                <input
                  type="text"
                  required
                  value={numero}
                  onChange={(e) => setNumero(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Bairro *
                </label>
                <input
                  type="text"
                  required
                  value={bairro}
                  onChange={(e) => setBairro(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Complemento
                </label>
                <input
                  type="text"
                  value={complemento}
                  onChange={(e) => setComplemento(e.target.value)}
                  placeholder="Sala, bloco, andar..."
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Cidade *
                </label>
                <input
                  type="text"
                  required
                  value={cidade}
                  onChange={(e) => setCidade(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  País *
                </label>
                <input
                  type="text"
                  required
                  value={pais}
                  onChange={(e) => setPais(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Contatos Corporativos */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  WhatsApp da Empresa *
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  required
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(formatPhone(e.target.value))}
                  placeholder="(85) 99999-9999"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Telefone Comercial *
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  required
                  value={telefoneComercial}
                  onChange={(e) =>
                    setTelefoneComercial(formatPhone(e.target.value))
                  }
                  placeholder="(85) 3333-3333"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  E-mail Corporativo *
                </label>
                <input
                  type="email"
                  required
                  value={emailCorporativo}
                  onChange={(e) => setEmailCorporativo(e.target.value)}
                  placeholder="rh@empresa.com.br"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            {/* Site (Obrigatório) & Redes Sociais (Opcionais) */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Site *
                </label>
                <input
                  type="url"
                  required
                  value={site}
                  onChange={(e) => setSite(e.target.value)}
                  placeholder="https://empresa.com.br"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Instagram (opcional)
                </label>
                <input
                  type="text"
                  value={instagram}
                  onChange={(e) => setInstagram(e.target.value)}
                  placeholder="@empresa"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Facebook (opcional)
                </label>
                <input
                  type="text"
                  value={facebook}
                  onChange={(e) => setFacebook(e.target.value)}
                  placeholder="facebook.com/empresa"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  TikTok (opcional)
                </label>
                <input
                  type="text"
                  value={tiktok}
                  onChange={(e) => setTiktok(e.target.value)}
                  placeholder="@empresa"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
          </section>

          {/* Seção 2: Administrador da Conta */}
          <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-2xs">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-800 border-b border-slate-100 pb-3">
              <UserCheck className="h-4 w-4 text-violet-600" />
              2. Responsável / Administrador da Conta (Master)
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nome Completo do Admin *
                </label>
                <input
                  type="text"
                  required
                  value={adminNome}
                  onChange={(e) => setAdminNome(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  CPF do Contato * (validado)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  value={adminCpf}
                  onChange={(e) => setAdminCpf(formatCpf(e.target.value))}
                  placeholder="000.000.000-00"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  E-mail do Admin *
                </label>
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Telefone do Contato
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  value={adminTelefone}
                  onChange={(e) =>
                    setAdminTelefone(formatPhone(e.target.value))
                  }
                  placeholder="(85) 99999-9999"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="flex items-center gap-4 pb-2">
                <span className="text-xs font-semibold text-slate-700">
                  Este número é WhatsApp?
                </span>
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="radio"
                    checked={adminIsWhatsapp}
                    onChange={() => setAdminIsWhatsapp(true)}
                  />
                  Sim
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="radio"
                    checked={!adminIsWhatsapp}
                    onChange={() => setAdminIsWhatsapp(false)}
                  />
                  Não
                </label>
              </div>
            </div>
          </section>

          {/* Seção 3: Qualificação de Operação (Lead B2B) */}
          <section className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 shadow-2xs">
            <div className="text-sm font-bold text-slate-800 border-b border-slate-100 pb-3">
              3. Perfil da Operação de RH / DP
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Quantas coligadas/empresas pretende tratar coparticipação?
                </label>
                <input
                  type="number"
                  min={1}
                  value={qtdColigadas}
                  onChange={(e) => setQtdColigadas(Number(e.target.value))}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Quantidade aproximada de funcionários
                </label>
                <select
                  value={faixaFuncionarios}
                  onChange={(e) => setFaixaFuncionarios(e.target.value)}
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  {EMPLOYEE_RANGES.map((range) => (
                    <option key={range} value={range}>
                      {range}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-2">
                Qual(ais) operadoras de saúde sua empresa trabalha?
              </label>
              <div className="flex flex-wrap gap-2">
                {HEALTH_OPERATORS.map((op) => {
                  const selected = operadoras.includes(op);
                  return (
                    <button
                      key={op}
                      type="button"
                      onClick={() => toggleOperator(op)}
                      className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition ${
                        selected
                          ? "bg-blue-600 text-white border-blue-600"
                          : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
                      }`}
                    >
                      {op}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold transition shadow-xs"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Finalizando Cadastro...
                </>
              ) : (
                "Concluir Cadastro Empresarial"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}