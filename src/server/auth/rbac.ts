import type { Role } from "@prisma/client";

/**
 * Permission matrix. Authorization is enforced inside server-side services via assertCan();
 * the UI only uses can() to hide controls a user cannot use.
 */
export const PERMISSIONS = {
  "org:manage": ["ADMIN"],
  "team:manage": ["ADMIN"],
  "audit:read": ["ADMIN"],
  "opportunity:write": ["ADMIN", "ESTIMATOR"],
  "opportunity:sync": ["ADMIN", "ESTIMATOR"],
  "bid:write": ["ADMIN", "ESTIMATOR", "PROJECT_MANAGER"],
  "estimate:write": ["ADMIN", "ESTIMATOR"],
  "estimate:approve": ["ADMIN", "FINANCE"],
  "crm:write": ["ADMIN", "ESTIMATOR", "PROJECT_MANAGER"],
  "quote:write": ["ADMIN", "ESTIMATOR"],
  "project:write": ["ADMIN", "PROJECT_MANAGER"],
  "project:convert": ["ADMIN", "PROJECT_MANAGER", "ESTIMATOR"],
  "project:publish": ["ADMIN"],
  "cost:write": ["ADMIN", "PROJECT_MANAGER", "FINANCE"],
  "changeorder:write": ["ADMIN", "PROJECT_MANAGER"],
  "changeorder:approve": ["ADMIN", "FINANCE"],
  "submittal:write": ["ADMIN", "PROJECT_MANAGER"],
  "closeout:write": ["ADMIN", "PROJECT_MANAGER"],
  "compliance:write": ["ADMIN", "ESTIMATOR", "PROJECT_MANAGER"],
  "compliance:verify": ["ADMIN"],
  "document:write": ["ADMIN", "ESTIMATOR", "PROJECT_MANAGER", "FINANCE"],
  "document:generate": ["ADMIN", "ESTIMATOR", "PROJECT_MANAGER", "FINANCE"],
  "integration:manage": ["ADMIN"],
  "accounting:request": ["ADMIN", "FINANCE", "PROJECT_MANAGER"],
  "accounting:approve": ["ADMIN", "FINANCE"],
  "automation:manage": ["ADMIN"],
  "import:run": ["ADMIN", "ESTIMATOR", "FINANCE"],
  "task:write": ["ADMIN", "ESTIMATOR", "PROJECT_MANAGER", "FINANCE"],
  "analytics:export": ["ADMIN", "ESTIMATOR", "PROJECT_MANAGER", "FINANCE"],
} as const satisfies Record<string, readonly Role[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: Role, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly Role[]).includes(role);
}

export const ROLE_LABELS: Record<Role, string> = {
  ADMIN: "Admin",
  ESTIMATOR: "Estimator",
  PROJECT_MANAGER: "Project manager",
  FINANCE: "Finance",
  VIEWER: "Viewer",
};
