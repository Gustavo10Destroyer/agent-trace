import type { Permission } from "../types";

/** Keep in sync with `server/permissions.ts`. */
export type Action =
  | "read"
  | "export"
  | "card:create"
  | "card:move"
  | "card:update"
  | "card:delete"
  | "list:create"
  | "list:update"
  | "list:delete"
  | "board:create"
  | "board:update"
  | "board:delete"
  | "archive:read"
  | "archive:write"
  | "archive:restore"
  | "workspace:create"
  | "workspace:update"
  | "question:answer"
  | "event:pin"
  | "agent:rename";

const GRANTS: Record<Permission, ReadonlySet<Action>> = {
  read: new Set<Action>(["read", "export", "archive:read"]),
  moderate: new Set<Action>([
    "read",
    "export",
    "card:create",
    "card:move",
    "list:create",
    "question:answer",
    "event:pin",
    "archive:read",
  ]),
  full: new Set<Action>([
    "read",
    "export",
    "card:create",
    "card:move",
    "card:update",
    "card:delete",
    "list:create",
    "list:update",
    "list:delete",
    "board:create",
    "board:update",
    "board:delete",
    "archive:read",
    "archive:write",
    "archive:restore",
    "workspace:create",
    "workspace:update",
    "question:answer",
    "event:pin",
    "agent:rename",
  ]),
};

export function can(permission: Permission, action: Action): boolean {
  return GRANTS[permission]?.has(action) ?? false;
}

/** Order used by the permission pickers (least to most powerful). */
export const REMOTE_PERMISSION_OPTIONS: readonly Permission[] = ["read", "moderate", "full"];

export const PERMISSION_META: Record<Permission, { label: string; short: string; description: string; color: string }> =
  {
    read: {
      label: "Somente leitura",
      short: "leitura",
      description: "Vê a timeline e os quadros, sem alterar nada.",
      color: "#94a3b8",
    },
    moderate: {
      label: "Acesso moderado",
      short: "moderado",
      description: "Cria e move cards, adiciona listas e responde perguntas.",
      color: "#60a5fa",
    },
    full: {
      label: "Acesso total",
      short: "total",
      description: "Edita e arquiva cards, quadros e listas.",
      color: "#34d399",
    },
  };
