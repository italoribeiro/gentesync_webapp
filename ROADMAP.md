# Roadmap & Planejamento de Sprints — GenteSync Enterprise SaaS

> **Documento vivo de engenharia e produto.** Organiza as entregas do GenteSync em Sprints incrementais, com escopo técnico, regras de negócio e critérios de aceite claros para toda a equipe de desenvolvimento.

---

## Legenda de Status

- `[x]` Concluído e validado em produção
- `[ ]` Planejado / Backlog
- `[-]` Em andamento

---

## Sprint 0 — Fundação MVP, Segurança RBAC & SEO (Concluído)

**Objetivo:** Estabelecer a base multi-tenant segura (Next.js 16 + Supabase + Tailwind CSS v4), onboarding empresarial completo, bloqueio de assinatura e módulo inicial de Coparticipação Unimed.

- [x] Arquitetura modular (`src/modules/` para domínio `.ts` e `src/app/` para apresentação `.tsx`)
- [x] Engenharia de SEO avançada (`layout.tsx` pt-BR, `robots.ts`, `sitemap.ts`, `manifest.ts`, JSON-LD `Organization`, `SoftwareApplication` e `FAQPage`)
- [x] Fluxo automático `/login` (cadastro enxuto) → `/onboarding` (BrasilAPI CNPJ/CEP, máscaras numéricas, Módulo 11, Site obrigatório e qualificação de lead B2B)
- [x] Motor central de Entitlements (`src/modules/billing/entitlements.ts`) + bloqueio server-side de rotas pagas (`subscription-guard.ts`)
- [x] Segurança RBAC server-side (`rbac-guard.ts`), trilha de auditoria (`audit_logs`) e cadastro direto de equipe pelo Master (`/settings/team`)
- [x] Dashboard e Histórico alinhados ao schema real em português (`unimed_staging`) e ingestão Excel Unimed

---

## Sprint 1 — Monetização, Billing & Planos (G1, G2, G3)

**Objetivo:** Conectar o gateway de pagamento à tela `/billing`, automatizar a ativação/bloqueio de contas via webhook e suportar múltiplos níveis de plano no motor de Entitlements.

### Entregas Técnicas
- [ ] **Definição de Gateway & Planos:** Escolher gateway (Asaas, Stripe, Pagar.me ou Mercado Pago) e configurar produtos/assinaturas **G1**, **G2** e **G3**
- [ ] **Checkout & Portal de Faturas (`/billing`):** Substituir o placeholder visual por checkout real (Pix, Boleto e Cartão de Crédito recorrente)
- [ ] **Webhook de Assinatura (`/api/webhooks/billing`):** Atualizar automaticamente `organizations.subscription_status` (`active`, `past_due`, `canceled`) e gravar evento em `audit_logs`
- [ ] **Evolução de `entitlements.ts`:** Adicionar limites por plano (quantidade de coligadas, número de operadores/visualizadores e módulos contratados)

### Critérios de Aceite
- Pagamento confirmado libera imediatamente os módulos bloqueados sem intervenção manual no banco.
- Inadimplência após período de carência bloqueia os módulos operacionais mantendo acesso somente leitura ao Dashboard e `/billing`.

---

## Sprint 2 — Jurídico, Conformidade LGPD & Mensageria Transacional

**Objetivo:** Adequar o SaaS às exigências legais para tratamento de dados pessoais e sensíveis de saúde (LGPD) e habilitar comunicação oficial por e-mail.

### Entregas Técnicas
- [ ] **Documentação Legal Pública:** Criar páginas `/termos-de-uso`, `/privacidade` e aceite obrigatório com registro de timestamp/IP no `/onboarding`
- [ ] **DPA (Acordo de Processamento de Dados):** Disponibilizar contrato padrão definindo o Cliente como Controlador e o GenteSync como Operador
- [ ] **Política de Retenção & Expurgo (LGPD):** Rotina para anonimização ou exclusão automática de dados sensíveis de saúde (`unimed_staging`) após período configurável pós-integração
- [ ] **Mensageria Transacional (Resend + Custom SMTP Supabase):** Configurar domínio próprio para confirmação de conta, recuperação de senha, convites de equipe e alertas de fechamento

### Critérios de Aceite
- Nenhum novo cliente conclui `/onboarding` sem aceite explícito dos Termos e Política de Privacidade.
- E-mails transacionais disparados com domínio próprio e autenticação SPF/DKIM/DMARC.

---

## Sprint 3 — Refatoração Modular de Coparticipação & Blindagem de UX

**Objetivo:** Reorganizar o menu e o código para suportar múltiplas operadoras de saúde sob o módulo-pai **Coparticipação** e concluir a blindagem visual do perfil `viewer`.

### Entregas Técnicas
- [ ] **Menu Hierárquico Modular:** Criar pasta/grupo **Coparticipação** no `DashboardSidebar` contendo subitens para **Unimed**, **Hapvida** e espaço para **Bradesco Saúde**
- [ ] **Parser Hapvida (`src/modules/coparticipacao/hapvida/parser.ts`):** Implementar motor de Data Quality e leitura de layout da Hapvida isolado em `.ts`
- [ ] **Blindagem Total do Visualizador (`viewer`):** Consumir `/api/auth/permissions` em todas as telas de agentes para ocultar botões de mutação (*Upload*, *Auditoria*, *Enviar ao RM* e *Estorno*)
- [ ] **Normalização de Cabeçalhos TopSaúde:** Garantir `.trim().toUpperCase()` em todos os parsers para tolerar espaços invisíveis em planilhas de operadoras

### Critérios de Aceite
- Usuário `viewer` visualiza KPIs, lotes e detalhamento de coparticipação sem conseguir acionar nenhuma mutação (nem via UI, nem via API).
- Operadoras compartilham a mesma estrutura de auditoria e envio ao TOTVS RM sem duplicação de código.

---

## Sprint 4 — Motor ETL Self-Service v2 (Wizard De-Para & Versionamento)

**Objetivo:** Eliminar dependência de alterações de schema a cada mudança de planilha das operadoras, oferecendo mapeamento dinâmico e inteligente ao analista de DP.

### Entregas Técnicas
- [ ] **Banco Híbrido (Core + `JSONB`):** Nova estrutura de staging combinando colunas fixas de governança com `raw_payload` (`jsonb`) para absorver qualquer coluna nova sem `ALTER TABLE`
- [ ] **Versionamento de Layout (*Schema Drift Detection*):** Gerar hash dos cabeçalhos da planilha; pular o Wizard se o layout for conhecido ou destacar apenas colunas novas para criar a `v2`
- [ ] **Catálogo Dinâmico do TOTVS RM:** Introspecção via API do RM (`GetSchema` / metadados de DataServers como `FopHstAssistenciaSaudeData`) com cache por organização
- [ ] **Wizard Visual de De-Para:** Tabela interativa (`Coluna` | `Amostra` | `Tipo` | `Ligação RM` | `Papel` | `Transformação/Validação`) com motor de *Auto-Mapping* por sinônimos

### Critérios de Aceite
- Analista de DP importa uma planilha com colunas inéditas, mapeia no Wizard em menos de 3 minutos e salva como nova versão sem envolver a equipe de engenharia.

---

## Sprint 5 — Expansão do Ecossistema de Agentes de RH

**Objetivo:** Escalar o GenteSync como suíte completa de automação para TOTVS RM / RM Labore.

- [ ] **Módulo Férias:** Conferência automática de períodos aquisitivos, avisos e lançamentos de folha
- [ ] **Módulo Admissão Digital:** Validação de documentos e integração direta no cadastro de funcionários (`PFUNC` / `PPESSOA`)
- [ ] **Módulo Conferência de Folha:** Auditoria comparativa de variações entre competências antes do fechamento do RM Labore

---

---

## Sprint 6 — AI Core, Governança de Tokens & Privacidade (LGPD)

**Objetivo:** Construir a infraestrutura segura de IA do GenteSync antes de expor agentes autônomos em produção, garantindo conformidade com a LGPD e controle de custos por tenant.

### Entregas Técnicas
- [ ] **AI Gateway Modular (`src/modules/ai/gateway.ts`):** Abstração agnóstica de provedor (Gemini / OpenAI / Anthropic) com fallback e logs estruturados
- [ ] **Middleware de Anonimização (PII Masking):** Mascaramento automático de CPF, nomes e dados sensíveis de saúde antes do envio ao LLM, com reidratação segura no retorno
- [ ] **Controle de Quota por Plano (Entitlements):** Limite mensal de execuções/tokens de IA por organização vinculado aos pacotes **G1**, **G2** e **G3**
- [ ] **Trilha de Auditoria de IA (`audit_logs`):** Registro de toda decisão assistida por IA, modelo utilizado, custo estimado e aprovação humana (*Human-in-the-Loop*)

### Critérios de Aceite
- Nenhum CPF ou dado pessoal identificável trafega em texto puro para APIs externas de LLM.
- Organizações que atingirem a franquia de IA do plano recebem aviso claro de upgrade sem interromper os fluxos determinísticos.

---

## Sprint 7 — Agentes de IA Operacionais (Saneamento & Auditoria DP)

**Objetivo:** Embutir agentes especialistas nos fluxos de Coparticipação e Folha para detectar erros invisíveis a regras fixas e acelerar o mapeamento de layouts.

### Entregas Técnicas
- [ ] **Agente de Auto-Mapping & Extração (ETL + PDF/Excel):** Lê faturas despadronizadas ou PDFs de operadoras (Unimed, Hapvida, Bradesco) e sugere automaticamente o De-Para para os campos do TOTVS RM
- [ ] **Agente Auditor de Anomalias Financeiras:** Analisa o lote antes do envio à `PFMOVTEMP` (Envelope), sinalizando desvios fora da curva (ex.: desconto muito acima da média histórica do colaborador, risco de salário líquido negativo, cobrança de dependente inativo)
- [ ] **Resumo Executivo de Fechamento:** Gera parecer em linguagem natural explicando as divergências do lote e recomendando ações corretivas para aprovação do analista de DP

### Critérios de Aceite
- Redução de pelo menos 70% no tempo de conferência manual de divergências antes da integração com o RM Labore.
- Nenhuma gravação no TOTVS RM é executada pela IA sem confirmação explícita do Operador/Admin.

---

## Sprint 8 — Copiloto Conversacional RM & Novos Agentes de RH

**Objetivo:** Expandir o GenteSync para uma suíte completa de agentes autônomos e consulta inteligente em linguagem natural sobre o RH.

### Entregas Técnicas
- [ ] **Copiloto DP (Chat com Function Calling Seguro):** Permite ao gestor consultar indicadores em linguagem natural (ex.: *"Qual coligada teve maior sinistralidade nos últimos 3 meses?"*), respeitando estritamente RLS e RBAC da sessão
- [ ] **Agente de Admissão Digital (Multimodal / OCR):** Extrai e valida dados de documentos admissionais (RG, CPF, comprovante de residência, certidões) e prepara o cadastro direto para o TOTVS RM (`PPESSOA` / `PFUNC`)
- [ ] **Agente de Conferência de Folha:** Compara automaticamente a folha atual com a competência anterior, destacando variações de eventos, férias, horas extras e encargos
- [ ] **Agente de Autoatendimento ao Colaborador (Plano G3 / Enterprise):** Canal opcional (Portal/WhatsApp) para esclarecer dúvidas de coparticipação e holerite sem sobrecarregar o DP

### Critérios de Aceite
- O Copiloto responde apenas com dados da organização autenticada e bloqueia consultas fora do escopo RBAC do usuário.

## Governança de Contribuição

1. **Separação de Camadas:** Regras de negócio exclusivamente em `.ts` (`src/modules/` ou `src/lib/`); UI exclusivamente em `.tsx`.
2. **JSDoc Obrigatório:** Todo arquivo criado ou alterado deve manter cabeçalho completo com versão, regra de negócio, correlações arquiteturais e changelog.
3. **Tailwind CSS v4:** Utilizar apenas classes canônicas da v4 (sem sintaxes legadas da v3).
4. **Build Gate:** Nenhum commit deve ser enviado à branch principal sem aprovação limpa em `npm run build`.



## rascunho TO DO LIST
1. GlbConsSqlData - Inserir as consultas SQL de forma dinamica no RM no setup 28-11-2026
## CURL para cadastrar a consulta

curl --location 'https://rm.cloudtotvs.com.br:8051/rmsrestdataserver/rest/GlbConsSqlData' \
--header 'CODCOLIGADA: 7' \
--header 'CODSISTEMA: P' \
--header 'CODUSUARIO: webservice.FLUIG.CE' \
--data '
{
       
        "CODCOLIGADA": 7,
        "APLICACAO": "G",
        "CODSENTENCA": "IR_SAU_3",
        "TITULO": "DEPENDENTES E FUNCIONARIOS COPARTICIPACAO",
        "SENTENCA": "SELECT TOP 1 \n       CODCOLIGADA,\n       CHAPA,\n       NRODEPEND,\n       NOME,\n       CPF,\n       CODSITUACAO,\n       TIPO_BENEFICIARIO\nFROM   (\n        SELECT PFUNC.CODCOLIGADA,\n               PFUNC.CHAPA,\n               0 AS NRODEPEND,\n               SUBSTRING(PPESSOA.NOME, 1, 100) AS NOME,\n               PPESSOA.CPF,\n               PFUNC.CODSITUACAO,\n               '\''T'\'' AS TIPO_BENEFICIARIO,\n               PFUNC.DATAADMISSAO\n        FROM   PFUNC (NOLOCK)\n        INNER JOIN PPESSOA (NOLOCK) ON PFUNC.CODPESSOA = PPESSOA.CODIGO\n        \n        UNION ALL\n        \n        -- 2. DEPENDENTES: Busca na PFDEPEND e herda situação da PFUNC\n        SELECT PFDEPEND.CODCOLIGADA,\n               PFDEPEND.CHAPA,\n               PFDEPEND.NRODEPEND,\n               SUBSTRING(PFDEPEND.NOME, 1, 100) AS NOME,\n               PFDEPEND.CPF,\n               PFUNC.CODSITUACAO,\n               '\''D'\'' AS TIPO_BENEFICIARIO,\n               PFUNC.DATAADMISSAO\n        FROM   PFDEPEND (NOLOCK)\n        INNER JOIN PFUNC (NOLOCK) \n                ON PFDEPEND.CODCOLIGADA = PFUNC.CODCOLIGADA \n               AND PFDEPEND.CHAPA = PFUNC.CHAPA\n       ) AS TB_LOOKUP\nWHERE  (\n   \n         :CHAPA IS NOT NULL \n         AND :CHAPA <> '\'''\'' \n         AND :CHAPA <> '\''%'\''\n         AND TB_LOOKUP.CHAPA = :CHAPA\n         AND :NOME IS NOT NULL \n         AND :NOME <> '\'''\'' \n         AND :NOME <> '\''%'\''\n         AND TB_LOOKUP.NOME LIKE '\''%'\'' + REPLACE(:NOME, '\''%'\'', '\'''\'') + '\''%'\''\n       )\n       OR \n       (\n  \n         :CHAPA IS NOT NULL \n         AND :CHAPA <> '\'''\'' \n         AND :CHAPA <> '\''%'\''\n         AND TB_LOOKUP.CHAPA = :CHAPA\n         AND (:NOME IS NULL OR :NOME = '\'''\'' OR :NOME = '\''%'\'')\n         AND TB_LOOKUP.NRODEPEND = 0\n       )\n\nORDER BY \n       CASE WHEN TB_LOOKUP.CODSITUACAO = '\''D'\'' THEN 2 ELSE 1 END ASC,\n       TB_LOOKUP.DATAADMISSAO DESC,\n       TB_LOOKUP.NRODEPEND ASC",
       
        "DISPONIVELFILTRO": 1,
        "DISPONIVELRELATORIO": 1,
        "DISPONIVELVISAO": 1,
        "DISPONIVELMENU": 0,
        "SEMSEGCOLUNAS": 0,
        "SEMSEGESTENDIDA": 0,
       
        "VERSAO": null,
        "NOMESISTEMA": null,
        "GConsSqlCampos": [],
		"GConsSqlStoredProcs": [],
        "GConsSqlParams": []
}'

2. Mudar o setup do app para lista dinamica ou retornar a lista de servicos disponiveis