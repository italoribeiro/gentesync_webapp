/**
 * =========================================================================================
 * ARQUIVO: src/lib/rbac.ts
 * CAMADA:  Core / Security (Role-Based Access Control - RBAC)
 * PRODUTO: GenteSync Enterprise SaaS
 * AUTOR:   GenteSync Engineering
 * DATA:    24/11/2026
 * VERSÃO:  1.0.0
 * =========================================================================================
 * REGRA DE NEGÓCIO:
 * Define a matriz oficial de permissões multi-tenant do GenteSync:
 * - `owner`:    Acesso irrestrito (configuração RM, equipe, assinatura, operação e pânico).
 * - `admin`:    Gestor de RH/TI (configura RM, opera agentes e aciona botão de pânico).
 * - `operator`: Analista de DP (executa upload, auditoria e envios ao RM; sem acesso a
 *               credenciais RM nem ao botão de pânico/estorno destrutivo).
 * - `viewer`:   Diretoria/Auditoria (somente leitura de KPIs, Raio-X e grids).
 *
 * CHANGELOG:
 * - [24/11/2026] v1.0.0: Criação da matriz RBAC, validadores de permissão e metadados de UI.
 * =========================================================================================
 */

/**
 * Papéis válidos atribuídos na tabela `organization_members.role`.
 */
export type OrganizationRole = "owner" | "admin" | "operator" | "viewer";

/**
 * Ações granulares controladas pelo motor de RBAC do GenteSync.
 */
export type PermissionAction =
  | "rm:configure"   // Cadastrar/alterar URL, usuário, senha e rotas do TOTVS RM
  | "team:manage"    // Convidar/remover membros e alterar papéis
  | "billing:manage" // Gerenciar assinatura e pagamentos (Onda 2)
  | "agent:execute"  // Upload de planilhas, auditoria e sincronização com RM
  | "agent:panic"    // Reversão transacional (DELETE no RM) e exclusão de lote
  | "agent:view";    // Visualização de KPIs, Raio-X, Tabela Analítica e Kanban

/**
 * Metadados descritivos de cada papel para exibição consistente na interface.
 */
export interface RoleMetadata {
  role: OrganizationRole;
  label: string;
  description: string;
}

/**
 * Matriz estática de permissões por papel (Fonte única da verdade).
 */
const ROLE_PERMISSIONS_MAP: Record<OrganizationRole, readonly PermissionAction[]> = {
  owner: [
    "rm:configure",
    "team:manage",
    "billing:manage",
    "agent:execute",
    "agent:panic",
    "agent:view",
  ],
  admin: [
    "rm:configure",
    "team:manage",
    "agent:execute",
    "agent:panic",
    "agent:view",
  ],
  operator: [
    "agent:execute",
    "agent:view",
  ],
  viewer: [
    "agent:view",
  ],
};

/**
 * Metadados amigáveis para exibição em badges e seletores de equipe.
 */
const ROLE_METADATA_MAP: Record<OrganizationRole, RoleMetadata> = {
  owner: {
    role: "owner",
    label: "Proprietário",
    description: "Controle total da organização, credenciais RM, equipe e assinatura.",
  },
  admin: {
    role: "admin",
    label: "Administrador",
    description: "Configura integrações RM, gerencia equipe e executa estornos.",
  },
  operator: {
    role: "operator",
    label: "Operador DP",
    description: "Importa planilhas, realiza auditorias e sincroniza dados com o RM.",
  },
  viewer: {
    role: "viewer",
    label: "Visualizador",
    description: "Acesso somente leitura aos painéis, KPIs e relatórios financeiros.",
  },
};

/**
 * Verifica se uma string arbitrária vinda do banco corresponde a um papel RBAC válido.
 *
 * @param role Valor textual da coluna `organization_members.role`
 * @returns true se o papel existir na matriz oficial
 */
export function isValidRole(role: string): role is OrganizationRole {
  return role in ROLE_PERMISSIONS_MAP;
}

/**
 * Avalia se um papel possui autorização para executar determinada ação no sistema.
 *
 * @param role Papel do usuário na organização ativa
 * @param action Ação granular solicitada
 * @returns true se autorizado, false caso contrário
 */
export function hasPermission(
  role: string | null | undefined,
  action: PermissionAction
): boolean {
  if (!role || !isValidRole(role)) {
    return false;
  }
  return ROLE_PERMISSIONS_MAP[role].includes(action);
}

/**
 * Trava de segurança (Guard) para uso em API Route Handlers e Server Actions.
 * Lança exceção imediatamente caso o usuário não tenha a permissão exigida.
 *
 * @param role Papel do usuário autenticado
 * @param action Ação exigida pelo endpoint
 * @throws {Error} Erro de permissão negada pronto para resposta HTTP 403
 */
export function assertPermission(
  role: string | null | undefined,
  action: PermissionAction
): void {
  if (!hasPermission(role, action)) {
    throw new Error(
      `Acesso negado (RBAC): seu perfil '${role ?? "desconhecido"}' não possui permissão para '${action}'.`
    );
  }
}

/**
 * Retorna a lista completa de permissões atribuídas a um papel.
 *
 * @param role Papel da organização
 * @returns Array somente leitura com as ações permitidas
 */
export function getRolePermissions(
  role: string | null | undefined
): readonly PermissionAction[] {
  if (!role || !isValidRole(role)) {
    return [];
  }
  return ROLE_PERMISSIONS_MAP[role];
}

/**
 * Retorna os metadados de exibição (título e descrição) de um papel.
 *
 * @param role Papel da organização
 * @returns Objeto RoleMetadata (faz fallback seguro para 'viewer')
 */
export function getRoleMetadata(role: string | null | undefined): RoleMetadata {
  if (role && isValidRole(role)) {
    return ROLE_METADATA_MAP[role];
  }
  return ROLE_METADATA_MAP.viewer;
}